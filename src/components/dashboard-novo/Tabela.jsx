import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, CircleAlert } from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import { fmtPctComSinal, fmtR, fmtPreco, colunasDaOperacao } from './ronda';
import {
  VOCAB, LENTES, notaDaProtecao, textoSemOperacao, melhorEPior, distanciaAteOStop,
} from './leitura';
import DetalheDaLinha from './DetalheDaLinha';
import { useFundingRate } from '@/hooks/useFundingRate';

/**
 * AS TABELAS DA RONDA v4 — o padrão de quem acompanha posições: uma linha por moeda, colunas com cabeçalho em PALAVRAS, números alinhados à
 * direita, verde/coral só para ganho/perda (e sempre com o sinal e a palavra "ganhando"/"perdendo"). Nenhum símbolo que precise de legenda,
 * nenhum eixo de tempo, nenhum mini-gráfico.
 *
 *  - "Operações abertas": Moeda · Resultado · Proteção · Alvo · Aberta há. A lente Completa é a MESMA tabela com mais colunas à direita
 *    (Entrada, Preço, Até o stop, Em R, TP2, Nota, Melhor/Pior ponto, 24 h, Tendência, Funding), com cabeçalho fixo e rolagem horizontal interna.
 *  - "Outras moedas vigiadas": Moeda · Último aviso (texto simples). O Completo acrescenta Nota, 24 h e Tendência.
 *  - Clicar na linha (ou Enter no nome da moeda) abre as 3 frases e o botão "Tudo sobre X" (a gaveta).
 *  - Estreito (celular): cada linha vira um cartão com 3 números grandes (Resultado, Proteção, Alvo) e "Aberta há"; no Completo os outros
 *    números ficam recolhidos em "Mais números". É o MESMO HTML: só o CSS muda (`@container lista`).
 */

/** O que a moeda diz de si (curto, na lente certa). */
export function ladoDaMoeda(linha, lente) {
  const simples = lente === LENTES.SIMPLES;
  if (linha.op) {
    const compra = linha.op.side !== 'SELL';
    const lado = simples ? (compra ? 'Aposta na alta' : 'Aposta na queda') : (compra ? 'Compra' : 'Venda');
    return linha.ativo.desativada ? `${lado} · moeda desativada` : lado;
  }
  if (linha.fase?.phase === 'waiting') return 'Aviso esperando confirmação';
  return 'Sem operação';
}

/**
 * Colunas do Completo (tabela larga com rolagem interna): largura IGUAL para todas as colunas depois da moeda, e a borda direita SEMPRE entre duas colunas.
 * `n` = quantas colunas existem depois da moeda. Cabem `k` colunas de pelo menos `COL_MIN` px ao lado de uma moeda de pelo menos `MOEDA_MIN` px; a largura
 * de cada uma cresce um pouco para ocupar o espaço (`--w-col`) e o que sobrar vai para a moeda (`--w-moeda`). O CSS (`ronda.css`) usa as duas variáveis.
 * Também diz se há mais colunas escondidas à direita (para o degradê de "role para o lado"). Sem ResizeObserver (testes) ou sem largura, não faz nada.
 */
export const MOEDA_MIN = 230;
export const COL_MIN = 148;
export function medidasDasColunas(largura, n) {
  if (!(largura > 0) || !(n > 0)) return null;
  const k = Math.max(1, Math.min(n, Math.floor((largura - MOEDA_MIN) / COL_MIN)));
  const col = Math.max(COL_MIN, Math.floor((largura - MOEDA_MIN) / k));
  return { k, col, moeda: Math.max(MOEDA_MIN, largura - k * col) };
}

function useRola(ref, ativo, n) {
  const [rola, setRola] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!ativo || !el) return undefined;
    const medir = () => {
      const m = medidasDasColunas(el.clientWidth, n);
      if (m) {
        el.style.setProperty('--w-col', `${m.col}px`);
        el.style.setProperty('--w-moeda', `${m.moeda}px`);
        el.style.setProperty('--n-col', String(n));
      }
    };
    const ler = () => setRola(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    const tudo = () => { medir(); ler(); };
    tudo();
    el.addEventListener('scroll', ler, { passive: true });
    if (typeof ResizeObserver === 'undefined') return () => el.removeEventListener('scroll', ler);
    const ro = new ResizeObserver(tudo);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', ler); ro.disconnect(); };
  }, [ref, ativo, n]);
  return rola;
}

const tomDe = (pct) => (pct === null ? 'neutro' : pct > 0 ? 'ganho' : pct < 0 ? 'perda' : 'neutro');

/** Tendência 1H · 4H · 1D em palavras ("alta · alta · baixa"); gráfico sem leitura = "—". */
export function tendenciaEmPalavras(estados) {
  const dir = (tf) => {
    const s = estados.find((e) => e.timeframe === tf);
    if (!s) return '—';
    return s.rf_direction === 1 ? 'alta' : s.rf_direction === -1 ? 'baixa' : 'neutra';
  };
  const partes = ['1h', '4h', '1d'].map(dir);
  return partes.every((p) => p === '—') ? '—' : partes.join(' · ');
}

/** A ponte entre os dois vocabulários: no Completo o cabeçalho técnico traz a palavra simples ao lado (e a explicação no title). */
const PONTE = {
  stop: 'Stop (proteção): o preço em que a operação é encerrada para limitar a perda; depois da 1ª meta, passa a travar lucro.',
  tp1: 'TP1 (1º alvo): a primeira meta de lucro; ao chegar nela, parte da operação é realizada.',
};

const DICAS = {
  'Até o stop': 'Distância entre o preço de agora e o stop atual, em % do PREÇO ATUAL (a perda máxima, no texto da linha, é em % da ENTRADA).',
  'Em R': 'R = quantas vezes o risco inicial da operação (conta bruta, sem taxas).',
  Nota: 'Quantas regras do app estão a favor do aviso, de 0 a 100. Não é a chance de ganhar.',
  'Melhor ponto': 'Maior ganho, em R, desde a abertura (nunca menor que o resultado de agora).',
  'Pior ponto': 'Pior perda, em R, desde a abertura.',
  '24 h': 'Variação do preço da moeda nas últimas 24 horas (Futures).',
  'Tendência 1H · 4H · 1D': 'Direção do filtro de tendência nos gráficos de 1 hora, 4 horas e 1 dia.',
  Funding: 'Taxa periódica entre compradores e vendedores (Futures); só informação.',
};

/** Funding (Futures): só existe no Completo (o hook só roda aqui) e só se o dado existir; sem dado, "—". */
function CelulaFunding({ symbol, desativada }) {
  const { fundingRate } = useFundingRate(desativada ? null : symbol);
  const tem = fundingRate !== null && fundingRate !== undefined;
  return (
    <td className="c-extra c-num" data-rotulo="Funding">
      <span className="v">{tem ? fmtPctComSinal(fundingRate * 100, 4) : '—'}</span>
    </td>
  );
}

/** @param {{ children: any, dica?: string, cls?: string }} props */
function Cab({ children, dica, cls = '' }) {
  return <th scope="col" className={cls} title={dica}>{children}</th>;
}

function CelulaMoeda({ linha, lente, atencao, aberta, idDetalhe, onAlternar }) {
  const fala = atencao?.curto;
  return (
    <th scope="row" className="c-moeda" data-rotulo="Moeda">
      <button type="button" className="linha-botao" aria-expanded={aberta} aria-controls={idDetalhe} onClick={onAlternar}>
        <TokenIcon symbol={linha.ativo.symbol} size={28} />
        <span className="m-nome">
          <span className="m-simbolo">{linha.simbolo}</span>
          <span className="m-lado" title={linha.op ? (linha.op.side === 'SELL' ? 'Venda simulada: o painel aposta na queda do preço.' : 'Compra simulada: o painel aposta na alta do preço.') : undefined}>{ladoDaMoeda(linha, lente)}</span>
          {fala && (
            <span className="m-selo">
              <CircleAlert size={15} aria-hidden="true" />
              <span>Atenção: {fala}</span>
            </span>
          )}
        </span>
        <ChevronDown size={18} aria-hidden="true" className="linha-seta" />
      </button>
    </th>
  );
}

/** Uma linha da tabela "Operações abertas" (mais a linha escondida do detalhe logo abaixo). */
function LinhaOperacao({ linha, agoraMs, lente, atencao, pendentes, aberta, onAlternar, variacao, onTudoSobre, revisar, revisando, colunas }) {
  const idDetalhe = useId();
  const [mais, setMais] = useState(false);
  const { op } = linha;
  const completo = lente === LENTES.COMPLETO;
  const v = VOCAB[lente];
  const c = colunasDaOperacao(op, linha.preco, agoraMs);
  const tom = tomDe(c.pct);
  const { melhor, pior } = melhorEPior(op, c.r);
  const ate = distanciaAteOStop(op, linha.preco);
  const aoClicar = (e) => { if (!e.target.closest('button, a')) onAlternar(); };
  return (
    <>
      <tr
        className="op"
        data-simbolo={linha.simbolo}
        data-aberta={aberta ? 'sim' : 'nao'}
        data-atencao={atencao ? 'sim' : 'nao'}
        data-desativada={linha.ativo.desativada ? 'sim' : 'nao'}
        data-mais={mais ? 'sim' : 'nao'}
        onClick={aoClicar}
      >
        <CelulaMoeda linha={linha} lente={lente} atencao={atencao} aberta={aberta} idDetalhe={idDetalhe} onAlternar={onAlternar} />
        <td className="c-res c-num" data-rotulo={v.resultado}>
          <span className="v v-grande" data-tom={tom}>{c.pct === null ? '—' : fmtPctComSinal(c.pct)}</span>
          <span className="sub" title={c.alvo1.saiu ? 'A 1ª meta já saiu e parte da posição foi realizada: este resultado é o do restante, ainda aberto.' : undefined}>
            {c.pct === null ? 'sem cotação ao vivo' : (tom === 'ganho' ? v.ganhando : tom === 'perda' ? v.perdendo : v.zero).toLowerCase()}
            {c.alvo1.saiu && c.pct !== null ? ' no restante' : ''}
          </span>
        </td>
        <td className="c-prot c-num" data-rotulo={v.stop}>
          <span className="v v-medio">{fmtPreco(c.stop.preco)}</span>
          <span className="sub">{notaDaProtecao(op, lente)}</span>
        </td>
        <td className="c-alvo c-num" data-rotulo={completo ? v.tp1 : 'Alvo'}>
          <span className="v v-medio">{fmtPreco(c.alvo1.preco)}</span>
          <span className="sub">
            {c.alvo1.saiu
              ? (completo ? `${v.tp1} feita${Number.isFinite(op.partial_percent) ? ` · ${op.partial_percent}% realizado` : ''}` : `${v.tp1} atingida`)
              : (completo ? 'ainda não saiu' : 'ainda não chegou')}
          </span>
        </td>
        <td className="c-tempo c-num" data-rotulo={v.aberta}>
          <span className="v v-medio">{c.aberta ?? '—'}</span>
        </td>
        {completo && (
          <>
            <td className="c-extra c-num" data-rotulo="Entrada"><span className="v">{fmtPreco(op.entry_price)}</span></td>
            <td className="c-extra c-num" data-rotulo="Preço"><span className="v">{linha.preco === null ? '—' : fmtPreco(linha.preco)}</span></td>
            <td className="c-extra c-num" data-rotulo="Até o stop"><span className="v">{ate ?? '—'}</span>{ate && <span className="sub">do preço</span>}</td>
            <td className="c-extra c-num" data-rotulo="Em R"><span className="v" data-tom={tom}>{c.r === null ? '—' : fmtR(c.r, 2, true)}</span></td>
            <td className="c-extra c-num" data-rotulo="TP2"><span className="v">{fmtPreco(c.alvo2.preco)}</span>{c.alvo2.saiu && <span className="sub">feita</span>}</td>
            <td className="c-extra c-num" data-rotulo="Nota"><span className="v">{linha.nota ? `${linha.nota}/100` : '—'}</span></td>
            <td className="c-extra c-num" data-rotulo="Melhor ponto"><span className="v">{melhor === null ? '—' : fmtR(melhor, 2, true)}</span></td>
            <td className="c-extra c-num" data-rotulo="Pior ponto"><span className="v">{pior === null ? '—' : fmtR(pior, 2, true)}</span></td>
            <td className="c-extra c-num" data-rotulo="24 h">
              <span className="v" data-tom={variacao?.available ? (variacao.pct > 0 ? 'ganho' : variacao.pct < 0 ? 'perda' : 'neutro') : undefined}>{variacao?.available ? fmtPctComSinal(variacao.pct) : '—'}</span>
            </td>
            <td className="c-extra c-num c-tend" data-rotulo="Tendência 1H · 4H · 1D"><span className="v">{tendenciaEmPalavras(linha.estados)}</span></td>
            <CelulaFunding symbol={linha.ativo.symbol} desativada={linha.ativo.desativada} />
            <td className="c-mais">
              <button type="button" className="botao botao-texto" aria-expanded={mais} onClick={() => setMais((x) => !x)}>{mais ? 'Menos números' : 'Mais números'}</button>
            </td>
          </>
        )}
      </tr>
      <tr id={idDetalhe} className="detalhe-linha" hidden={!aberta} data-simbolo={linha.simbolo}>
        <td colSpan={colunas}>
          {aberta && (
            <div className="detalhe-sticky">
              <DetalheDaLinha
                linha={linha}
                agoraMs={agoraMs}
                lente={lente}
                atencao={atencao}
                pendentes={pendentes.filter((t) => t.symbol === linha.ativo.symbol)}
                onTudoSobre={onTudoSobre}
                revisar={revisar}
                revisando={revisando}
              />
            </div>
          )}
        </td>
      </tr>
    </>
  );
}

/** Uma linha da tabela "Outras moedas vigiadas": só o que já existe (último aviso, em texto simples). */
function LinhaOutra({ linha, agoraMs, lente, atencao, pendentes, aberta, onAlternar, variacao, onTudoSobre, revisar, revisando, colunas }) {
  const idDetalhe = useId();
  const completo = lente === LENTES.COMPLETO;
  const aoClicar = (e) => { if (!e.target.closest('button, a')) onAlternar(); };
  return (
    <>
      <tr
        className="outra"
        data-simbolo={linha.simbolo}
        data-aberta={aberta ? 'sim' : 'nao'}
        data-atencao={atencao ? 'sim' : 'nao'}
        data-espera={linha.fase?.phase === 'waiting' ? 'sim' : 'nao'}
        onClick={aoClicar}
      >
        <CelulaMoeda linha={linha} lente={lente} atencao={atencao} aberta={aberta} idDetalhe={idDetalhe} onAlternar={onAlternar} />
        <td className="c-aviso" data-rotulo="Último aviso"><span className="v-texto">{textoSemOperacao(linha, agoraMs)}</span></td>
        {completo && (
          <>
            <td className="c-extra c-num" data-rotulo="Nota"><span className="v">{linha.nota ? `${linha.nota}/100` : '—'}</span></td>
            <td className="c-extra c-num" data-rotulo="24 h">
              <span className="v" data-tom={variacao?.available ? (variacao.pct > 0 ? 'ganho' : variacao.pct < 0 ? 'perda' : 'neutro') : undefined}>{variacao?.available ? fmtPctComSinal(variacao.pct) : '—'}</span>
            </td>
            <td className="c-extra c-num c-tend" data-rotulo="Tendência 1H · 4H · 1D"><span className="v">{tendenciaEmPalavras(linha.estados)}</span></td>
          </>
        )}
      </tr>
      <tr id={idDetalhe} className="detalhe-linha" hidden={!aberta} data-simbolo={linha.simbolo}>
        <td colSpan={colunas}>
          {aberta && (
            <div className="detalhe-sticky">
              <DetalheDaLinha
                linha={linha}
                agoraMs={agoraMs}
                lente={lente}
                atencao={atencao}
                pendentes={pendentes.filter((t) => t.symbol === linha.ativo.symbol)}
                onTudoSobre={onTudoSobre}
                revisar={revisar}
                revisando={revisando}
              />
            </div>
          )}
        </td>
      </tr>
    </>
  );
}

/** Props comuns: linhas (já filtradas e ordenadas), atencao (`atencaoPorMoeda`), pendentes, abertas/onAlternar, variacoes, onTudoSobre, revisar. */
export function TabelaOperacoes({ linhas, agoraMs, lente, atencao, pendentes, abertas, onAlternar, variacoes = {}, onTudoSobre, revisar, revisando, rotulo }) {
  const completo = lente === LENTES.COMPLETO;
  const v = VOCAB[lente];
  const colunas = completo ? 16 : 5;
  const rolagemRef = useRef(null);
  const rola = useRola(rolagemRef, completo, 15);
  return (
    <div className="tabela" data-lente={lente} data-tipo="operacoes" data-rola={rola ? 'sim' : 'nao'}>
      <div ref={rolagemRef} className="tabela-rolagem" {...(completo ? { role: 'region', 'aria-label': `${rotulo}: tabela, role para o lado para ver mais colunas`, tabIndex: 0 } : {})}>
        <table>
          <caption className="so-leitor">{rotulo}</caption>
          <thead>
            <tr>
              <Cab cls="c-moeda">Moeda</Cab>
              <Cab cls="c-num">{v.resultado}</Cab>
              <Cab cls="c-num" dica={completo ? PONTE.stop : undefined}>{completo ? `${v.stop} (proteção)` : v.stop}</Cab>
              <Cab cls="c-num" dica={completo ? PONTE.tp1 : undefined}>{completo ? `${v.tp1} (1º alvo)` : 'Alvo'}</Cab>
              <Cab cls="c-num">{v.aberta}</Cab>
              {completo && (
                <>
                  {['Entrada', 'Preço', 'Até o stop', 'Em R', 'TP2', 'Nota', 'Melhor ponto', 'Pior ponto', '24 h', 'Tendência 1H · 4H · 1D', 'Funding'].map((t) => (
                    <Cab key={t} cls="c-num c-extra" dica={DICAS[t]}>{t}</Cab>
                  ))}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <LinhaOperacao
                key={l.id}
                linha={l}
                agoraMs={agoraMs}
                lente={lente}
                atencao={atencao.get(l.simbolo)}
                pendentes={pendentes}
                aberta={abertas.has(l.id)}
                onAlternar={() => onAlternar(l.id)}
                variacao={variacoes[l.ativo.symbol]}
                onTudoSobre={onTudoSobre}
                revisar={revisar}
                revisando={revisando}
                colunas={colunas}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function TabelaOutras({ linhas, agoraMs, lente, atencao, pendentes, abertas, onAlternar, variacoes = {}, onTudoSobre, revisar, revisando, rotulo }) {
  const completo = lente === LENTES.COMPLETO;
  const colunas = completo ? 5 : 2;
  const rolagemRef = useRef(null);
  const rola = useRola(rolagemRef, completo, 4);
  return (
    <div className="tabela" data-lente={lente} data-tipo="outras" data-rola={rola ? 'sim' : 'nao'}>
      <div ref={rolagemRef} className="tabela-rolagem" {...(completo ? { role: 'region', 'aria-label': `${rotulo}: tabela`, tabIndex: 0 } : {})}>
        <table>
          <caption className="so-leitor">{rotulo}</caption>
          <thead>
            <tr>
              <Cab cls="c-moeda">Moeda</Cab>
              <Cab cls="c-aviso">Último aviso</Cab>
              {completo && ['Nota', '24 h', 'Tendência 1H · 4H · 1D'].map((t) => <Cab key={t} cls="c-num c-extra" dica={DICAS[t]}>{t}</Cab>)}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <LinhaOutra
                key={l.id}
                linha={l}
                agoraMs={agoraMs}
                lente={lente}
                atencao={atencao.get(l.simbolo)}
                pendentes={pendentes}
                aberta={abertas.has(l.id)}
                onAlternar={() => onAlternar(l.id)}
                variacao={variacoes[l.ativo.symbol]}
                onTudoSobre={onTudoSobre}
                revisar={revisar}
                revisando={revisando}
                colunas={colunas}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
