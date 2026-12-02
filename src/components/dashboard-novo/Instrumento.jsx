import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, CircleAlert, ArrowUpRight, ArrowDownRight, CircleHelp } from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import { formatCountdown } from '@/lib/marketContextBand';
import {
  marcasDeHora, distribuirEmLinhas, relogioBrt, haQuanto, dataHoraBrt, fmtPctComSinal, fmtR, fmtPreco, colunasDaOperacao, JANELA, TEXTO_DO_R,
} from './ronda';
import {
  VOCAB, LENTES, cssVars, fioDaOperacao, marcasDaReguaR, avisoTemLembrete, notaDaProtecao, resultadoEmPalavras,
  textoSemOperacao, melhorEPior, nomeDoEvento, distanciaAteOStop,
} from './leitura';
import { Triangulo, Losango, Prumo, Bola, Bandeira, Desfecho, Corte, Entrada } from './Marcas';
import DetalheDaLinha from './DetalheDaLinha';
import { useFundingRate } from '@/hooks/useFundingRate';

/**
 * O INSTRUMENTO — a assinatura da tela. Um eixo de tempo comum a todas as moedas, com o ponteiro AGORA no meio.
 * Cada moeda é uma TIRA (uma linha sobre o fundo, separada por um fio fino, sem cartão dentro de cartão), alinhada a esse eixo:
 *   ATRÁS do ponteiro, o que aconteceu: avisos (▲ compra, ▼ venda), a operação como barra desde a abertura, a 1ª meta já realizada (◇ cheio),
 *     e o fim das operações encerradas nas últimas 24 h (✓ ganho, ✕ perda, – zero a zero).
 *   À FRENTE do ponteiro, o que falta: o "Fio" da operação aberta, uma régua de ganho e perda em múltiplos de R, a MESMA para todas as moedas
 *     (a perda à esquerda, a entrada no zero, o ganho à direita; a venda também ganha para a direita): ┃ proteção, ◇ 1ª meta, ◆ 2ª meta, ● preço agora.
 * Largura total: sem coluna lateral. Nenhuma marca depende só de cor.
 */

/** Largura em px de um elemento observado (para espaçar rótulos sem sobrepor). Sem ResizeObserver (testes), usa o padrão. */
function useLargura(ref, padrao = 560) {
  const [largura, setLargura] = useState(padrao);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ler = () => setLargura(el.clientWidth || padrao);
    ler();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(ler);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, padrao]);
  return largura;
}


/* ───────────────────────────── a tira de UMA moeda ───────────────────────────── */

/** O que cada moeda diz de si na primeira linha (curto, na lente certa). */
function ladoDaMoeda(linha, lente) {
  const simples = lente === LENTES.SIMPLES;
  if (linha.op) {
    const compra = linha.op.side !== 'SELL';
    const lado = simples ? (compra ? 'Apostando na alta' : 'Apostando na queda') : (compra ? 'Compra' : 'Venda');
    return linha.ativo.desativada ? `${lado}, moeda desativada` : lado;
  }
  if (linha.fase?.phase === 'waiting') return simples ? 'Aviso esperando' : 'Aviso em espera';
  return 'Sem operação';
}

/** Frase única, para o leitor de tela: tudo que a tira desenha, por extenso. */
function descricaoDaTira(linha, agoraMs, lente, marcas) {
  const partes = [`${linha.simbolo}, ${ladoDaMoeda(linha, lente).toLowerCase()}.`];
  if (linha.op) {
    const c = colunasDaOperacao(linha.op, linha.preco, agoraMs);
    const v = VOCAB[lente];
    partes.push(`${resultadoEmPalavras(c.pct, lente)}.`);
    partes.push(`${v.stop} ${fmtPreco(c.stop.preco)}, ${notaDaProtecao(linha.op, lente)}.`);
    partes.push(`${v.tp1} ${fmtPreco(c.alvo1.preco)}, ${c.alvo1.saiu ? 'já saiu' : 'ainda não saiu'}.`);
    if (c.aberta) partes.push(`Aberta há ${c.aberta}.`);
  }
  if (marcas.avisos.length > 0) {
    partes.push(`${marcas.avisos.length} ${marcas.avisos.length === 1 ? 'aviso' : 'avisos'} nas últimas 24 horas: ${marcas.avisos.map((a) => `${a.lado} ${haQuanto(a.ms, agoraMs)}`).join(', ')}.`);
  }
  for (const e of marcas.encerradas) partes.push(`Operação de ${e.lado} encerrada ${haQuanto(e.fimMs, agoraMs)}: ${e.desfecho.texto}.`);
  return partes.join(' ');
}

/** As marcas do PASSADO de uma moeda: avisos (com anel se houver lembrete), barras das abertas e encerradas. */
function PassadoDaTira({ marcas, agoraMs, larguraPx, pendentes }) {
  // Avisos muito próximos (a menos de 15 px um do outro) sobem para uma segunda linha, para os triângulos não se atropelarem.
  const largPct = (15 / Math.max(larguraPx, 200)) * 100;
  const avisos = distribuirEmLinhas(marcas.avisos, largPct, 2);
  return (
    <>
      {[...marcas.encerradas, ...marcas.barras].map((b) => {
        const aberta = !b.desfecho;
        const tom = aberta ? b.tomAberta : b.resultado === 'WIN' ? 'ganho' : b.resultado === 'LOSS' ? 'perda' : 'neutro';
        const resultado = b.resultado === 'WIN' ? 'ganho' : b.resultado === 'LOSS' ? 'perda' : 'zero';
        const largura = Math.max(b.atePct - b.dePct, 1.2);
        return (
          <span
            key={b.id}
            className="tira-barra"
            data-tom={tom}
            data-estado={aberta ? 'aberta' : 'encerrada'}
            title={b.desfecho
              ? `${b.simbolo}: operação de ${b.lado} aberta ${dataHoraBrt(b.abertaEm)} e encerrada ${haQuanto(b.fimMs, agoraMs)} (${b.desfecho.texto})`
              : `${b.simbolo}: operação de ${b.lado} aberta ${haQuanto(b.abertaEm, agoraMs)} (${dataHoraBrt(b.abertaEm)} em Brasília)`}
            style={{ left: `${b.dePct}%`, width: `${largura}%` }}
          >
            {b.cortaEsquerda && <span className="tira-corte"><Corte /></span>}
            {b.tp1Pct !== null && b.tp1Pct !== undefined && (
              <span className="tira-meta-feita" style={{ left: `${((b.tp1Pct - b.dePct) / largura) * 100}%` }} title="1ª meta realizada"><Losango feito tamanho={16} /></span>
            )}
            {b.desfecho && <span className="tira-fim" data-resultado={resultado} title={`Encerrada: ${b.desfecho.texto}`}><Desfecho resultado={resultado} tamanho={16} /></span>}
          </span>
        );
      })}
      {avisos.map((a) => (
        <span
          key={a.id}
          className="tira-aviso"
          data-linha={a.linha}
          title={`${a.simbolo}: aviso de ${a.lado}${a.timeframe ? ` no gráfico de ${String(a.timeframe).toUpperCase()}` : ''}, ${haQuanto(a.ms, agoraMs)}${a.alta ? ', prioridade alta' : ''}${avisoTemLembrete(a, pendentes) ? ', com lembrete para você conferir' : ''}`}
          style={{ left: `${a.pct}%` }}
        >
          <Triangulo lado={a.lado === 'venda' ? 'venda' : 'compra'} alta={a.alta} lembrete={avisoTemLembrete(a, pendentes)} />
        </span>
      ))}
    </>
  );
}

/** O FIO: o que falta, na régua comum de R. Só desenha o nível que existe; sem cotação, não desenha o preço. */
export function Fio({ op, preco, escala, lente, larguraPx = 560 }) {
  const f = fioDaOperacao(op, preco, escala);
  // Marcas a menos de 15 px uma da outra se escondem: o ● do preço sobe para uma linha de cima (o ◇/◆ fica inteiro) e, com a proteção na entrada, o tracinho da entrada desce.
  const px = (a, b) => (a === null || b === null ? Infinity : (Math.abs(a - b) * 0.42 / 100) * larguraPx);
  const precoAlto = f.atualPct !== null && [f.stopPct, f.entradaPct, f.tp1Pct, f.tp2Pct].some((m) => px(f.atualPct, m) < 15);
  const zeroBaixo = px(f.stopPct, f.entradaPct) < 10;
  const ex = (pct) => cssVars({ '--p': pct });
  const segDe = Math.min(f.entradaPct, f.atualPct ?? f.entradaPct);
  const segAte = Math.max(f.entradaPct, f.atualPct ?? f.entradaPct);
  const v = VOCAB[lente];
  return (
    <span className="fio" data-postura={f.postura} aria-hidden="true">
      <span className="fio-trilho" />
      {f.atualPct !== null && (
        <span className="fio-trecho" data-tom={f.ganhando ? 'ganho' : f.perdendo ? 'perda' : 'neutro'} style={cssVars({ '--p': segDe, '--q': segAte - segDe })} />
      )}
      <span className="fio-zero" data-baixo={zeroBaixo ? 'sim' : 'nao'} style={ex(f.entradaPct)} title={`Entrada: ${fmtPreco(op.entry_price)}`} />
      {f.stopPct !== null && <span className="fio-marca fio-stop" style={ex(f.stopPct)} title={`${v.stop}: ${fmtPreco(op.current_stop)}`}><Prumo /></span>}
      {f.tp1Pct !== null && <span className="fio-marca fio-tp1" data-feito={f.tp1Feito ? 'sim' : 'nao'} style={ex(f.tp1Pct)} title={`${v.tp1}: ${fmtPreco(op.tp1)}${f.tp1Feito ? ' (já saiu)' : ''}`}><Losango feito={f.tp1Feito} /></span>}
      {f.tp2Pct !== null && <span className="fio-marca fio-tp2" data-feito={f.tp2Feito ? 'sim' : 'nao'} style={ex(f.tp2Pct)} title={`${v.tp2}: ${fmtPreco(op.tp2)}${f.tp2Feito ? ' (já saiu)' : ''}`}><Losango cheio /></span>}
      {f.atualPct !== null && <span className="fio-marca fio-agora" data-alto={precoAlto ? 'sim' : 'nao'} data-tom={f.ganhando ? 'ganho' : f.perdendo ? 'perda' : 'neutro'} style={ex(f.atualPct)} title={`Preço agora: ${fmtPreco(preco)}`}><Bola tamanho={precoAlto ? 13 : 16} /></span>}
    </span>
  );
}

/** Os números da operação aberta: Agora, Proteção, 1ª meta, Aberta há (Simples) ou Resultado, Stop, TP1, Aberta há (Completo). */
function NumerosDaTira({ linha, agoraMs, lente }) {
  const c = colunasDaOperacao(linha.op, linha.preco, agoraMs);
  const v = VOCAB[lente];
  const simples = lente === LENTES.SIMPLES;
  const protecao = c.stop.preco;
  return (
    <span className="tira-nums">
      <span className="num num-res" data-tom={c.tom}>
        <span className="num-valor" data-tom={c.tom}>
          {c.tom === 'ganho' && <ArrowUpRight size={17} aria-hidden="true" />}
          {c.tom === 'perda' && <ArrowDownRight size={17} aria-hidden="true" />}
          {c.pct === null ? '—' : fmtPctComSinal(c.pct)}
        </span>
        <span className="num-sub" title={c.alvo1.saiu ? 'A 1ª meta já saiu e parte da posição foi realizada: este resultado é o do restante, ainda aberto.' : undefined}>
          {c.pct === null ? 'sem cotação ao vivo' : simples ? (c.tom === 'ganho' ? v.ganhando.toLowerCase() : c.tom === 'perda' ? v.perdendo.toLowerCase() : v.zero.toLowerCase()) : (c.r !== null ? fmtR(c.r, 2, true) : '—')}
          {c.alvo1.saiu && c.pct !== null ? ' no restante' : ''}
        </span>
      </span>
      <span className="num num-stop">
        <span className="num-valor">{fmtPreco(protecao)}</span>
        <span className="num-sub">{notaDaProtecao(linha.op, lente)}</span>
      </span>
      <span className="num num-tp1">
        <span className="num-valor">{fmtPreco(c.alvo1.preco)}</span>
        <span className="num-sub" title={c.alvo1.saiu ? 'Parte da posição foi realizada quando a 1ª meta saiu; o resultado ao lado é o do restante.' : undefined}>
          {c.alvo1.saiu ? `${v.tp1} feita${!simples && Number.isFinite(linha.op.partial_percent) ? ` · ${linha.op.partial_percent}% realizado` : ''}` : 'ainda não saiu'}
        </span>
      </span>
      <span className="num num-tempo">
        <span className="num-valor">{c.aberta ?? '—'}</span>
        <span className="num-sub num-sub-celular">{v.aberta.toLowerCase()}</span>
      </span>
    </span>
  );
}

/** Para a moeda SEM operação aberta: a informação real que já existe (último aviso, há quanto tempo; ou "sem aviso nas últimas 48 h"). */
function TextoSemOperacao({ linha, agoraMs }) {
  return <span className="tira-livre">{textoSemOperacao(linha, agoraMs)}</span>;
}

function Tira({
  linha, marcas, aberta, onAlternar, agoraMs, lente, escala, atencao, pendentes, larguraPx, variacao, onTudoSobre, revisar, revisando,
}) {
  const idCab = useId();
  const idCorpo = useId();
  const [mais, setMais] = useState(false);
  const { op } = linha;
  const tomAberta = op ? (marcas.tomAberta) : null;
  const fala = atencao?.curto;
  const minhasBarras = marcas.barras.map((b) => ({ ...b, tomAberta }));
  return (
    <li
      className="tira"
      data-simbolo={linha.simbolo}
      data-op={op ? 'sim' : 'nao'}
      data-aberta={aberta ? 'sim' : 'nao'}
      data-atencao={atencao ? 'sim' : 'nao'}
      data-desativada={linha.ativo.desativada ? 'sim' : 'nao'}
      data-mais={mais ? 'sim' : 'nao'}
      data-espera={!op && linha.fase?.phase === 'waiting' ? 'sim' : 'nao'}
    >
      <h3 className="tira-titulo">
        <button type="button" id={idCab} className="tira-botao" aria-expanded={aberta} aria-controls={idCorpo} onClick={onAlternar}>
          <span className="tira-moeda">
            <TokenIcon symbol={linha.ativo.symbol} size={24} />
            <span className="tira-nome">
              <span className="tira-simbolo">{linha.simbolo}</span>
              <span className="tira-lado" title={op ? (op.side === 'SELL' ? 'Venda simulada: o painel aposta na queda do preço.' : 'Compra simulada: o painel aposta na alta do preço.') : undefined}>{ladoDaMoeda(linha, lente)}</span>
              {fala && (
                <span className="tira-selo" data-selo="atencao">
                  <CircleAlert size={15} aria-hidden="true" />
                  <span>Atenção: {fala}</span>
                </span>
              )}
            </span>
          </span>
          <span className="tira-tempo">
            <PassadoDaTira marcas={{ ...marcas, barras: minhasBarras }} agoraMs={agoraMs} larguraPx={larguraPx} pendentes={pendentes} />
            {op && <Fio op={op} preco={linha.preco} escala={escala} lente={lente} larguraPx={larguraPx} />}
            {!op && <TextoSemOperacao linha={linha} agoraMs={agoraMs} />}
          </span>
          {op ? <NumerosDaTira linha={linha} agoraMs={agoraMs} lente={lente} /> : <span className="tira-nums tira-nums-vazio" />}
          <ChevronDown size={20} aria-hidden="true" className="tira-chevron" />
          <span className="so-leitor">{descricaoDaTira(linha, agoraMs, lente, marcas)}{fala ? ` Atenção: ${fala}.` : ''}</span>
        </button>
      </h3>
      <TecnicoDaTira linha={linha} lente={lente} agoraMs={agoraMs} variacao={variacao} mais={mais} onMais={() => setMais((v) => !v)} />
      <div id={idCorpo} role="region" aria-labelledby={idCab} hidden={!aberta} className="tira-corpo">
        {aberta && (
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
        )}
      </div>
    </li>
  );
}

/** Funding (Futures) na linha técnica: só existe com a lente Completa (o hook só roda aqui) e só se o dado existir; sem dado não desenha nada. */
function FundingItem({ symbol }) {
  const { fundingRate } = useFundingRate(symbol);
  if (fundingRate === null || fundingRate === undefined) return null;
  return (
    <div className="tira-tecnico-item">
      <dt title={DICAS.Funding}>Funding</dt>
      <dd>{fmtPctComSinal(fundingRate * 100, 4)}</dd>
    </div>
  );
}

const DICAS = {
  'Preço': 'Preço de agora (cotação ao vivo).',
  'Entrada': 'Preço em que a operação virtual foi aberta.',
  'Até o stop': 'Distância entre o preço de agora e o stop atual, em % do PREÇO ATUAL (a perda máxima, no texto, é em % da ENTRADA).',
  'Em R': 'R = quantas vezes o risco inicial da operação (conta bruta, sem taxas).',
  Nota: 'Quantas regras do app estão a favor do aviso, de 0 a 100. Não é a chance de ganhar.',
  TP2: 'Segunda meta de lucro.',
  'Melhor ponto': 'Maior ganho, em R, desde a abertura (nunca menor que o resultado de agora).',
  'Pior ponto': 'Pior perda, em R, desde a abertura.',
  '24 h': 'Variação do preço da moeda nas últimas 24 horas (Futures).',
  'Tendência': 'Direção do filtro de tendência em cada gráfico: 1 hora, 4 horas e 1 dia.',
  Funding: 'Taxa periódica entre compradores e vendedores (Futures); só informação.',
};

/**
 * A parte técnica da lente COMPLETA, em NO MÁXIMO duas linhas por moeda e só com o que existe:
 *   linha 1: preço agora, distância até o stop, resultado em R;
 *   linha 2: nota, TP2, melhor e pior ponto, variação de 24 h, tendência 1H/4H/1D e funding.
 * Moeda sem operação: nota, 24 h e tendência. No celular a linha 2 fica recolhida em "Mais números".
 */
function TecnicoDaTira({ linha, lente, agoraMs, variacao, mais, onMais }) {
  const completo = lente === LENTES.COMPLETO;
  const { op } = linha;
  const dir = (tf) => {
    const s = linha.estados.find((e) => e.timeframe === tf);
    if (!s) return null;
    return s.rf_direction === 1 ? 'alta' : s.rf_direction === -1 ? 'baixa' : 'neutro';
  };
  const tendencia = ['1h', '4h', '1d'].map((tf) => (dir(tf) ? `${tf.toUpperCase()} ${dir(tf)}` : null)).filter(Boolean).join(' · ');
  let a = [];
  let b = [];
  if (op) {
    const c = colunasDaOperacao(op, linha.preco, agoraMs);
    const { melhor, pior } = melhorEPior(op, c.r);
    const ate = distanciaAteOStop(op, linha.preco);
    a = [
      { k: 'Entrada', v: fmtPreco(op.entry_price) },
      linha.preco !== null && { k: 'Preço', v: fmtPreco(linha.preco) },
      ate && { k: 'Até o stop', v: `${ate} do preço` },
      c.r !== null && { k: 'Em R', v: fmtR(c.r, 2, true), cls: 'item-largo' },
      { k: 'TP2', v: `${fmtPreco(c.alvo2.preco)}${c.alvo2.saiu ? ' (feita)' : ''}`, cls: 'item-largo' },
    ];
    b = [
      linha.nota && { k: 'Nota', v: `${linha.nota}/100` },
      { k: 'TP2', v: `${fmtPreco(c.alvo2.preco)}${c.alvo2.saiu ? ' (feita)' : ''}`, cls: 'item-estreito' },
      melhor !== null && { k: 'Melhor ponto', v: fmtR(melhor, 2, true) },
      pior !== null && { k: 'Pior ponto', v: fmtR(pior, 2, true) },
      variacao?.available && { k: '24 h', v: fmtPctComSinal(variacao.pct) },
      tendencia && { k: 'Tendência', v: tendencia },
    ];
  } else {
    b = [
      linha.nota && { k: 'Nota', v: `${linha.nota}/100` },
      variacao?.available && { k: '24 h', v: fmtPctComSinal(variacao.pct) },
      tendencia && { k: 'Tendência', v: tendencia },
    ];
  }
  a = a.filter(Boolean);
  b = b.filter(Boolean);
  const semFunding = !op || linha.ativo.desativada;
  const linhaDe = (itens) => itens.map((i) => (
    <div key={i.k} className={`tira-tecnico-item${i.cls ? ` ${i.cls}` : ''}`}>
      <dt title={DICAS[i.k]}>{i.k}</dt>
      <dd>{i.v}</dd>
    </div>
  ));
  const vazio = a.length === 0 && b.length === 0 && (semFunding || !completo);
  return (
    <div className="tira-tecnico" data-visivel={completo && !vazio ? 'sim' : 'nao'} aria-hidden={!completo}>
      <div className="tira-tecnico-miolo">
        {a.length > 0 && <dl className="tira-tecnico-lista tira-tecnico-a">{linhaDe(a)}</dl>}
        <dl className="tira-tecnico-lista tira-tecnico-b">
          {linhaDe(b)}
          {completo && !semFunding && <FundingItem symbol={linha.ativo.symbol} />}
        </dl>
        {completo && op && (
          <button type="button" className="botao botao-texto mais-numeros" aria-expanded={mais} aria-label={mais ? 'Menos números' : 'Mais números'} onClick={onMais}>
            <span aria-hidden="true">{mais ? 'Menos' : 'Mais'}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── o cabeçalho: eixo de tempo, ponteiro AGORA e régua do Fio ───────────────────────────── */

function CabecalhoDoEixo({ medidaRef, faixa, agoraMs, lente, escala, ausencia, larguraPx, temOperacao }) {
  const idLeitura = useId();
  const idR = useId();
  const [rAberto, setRAberto] = useState(false);
  const marcas = marcasDeHora(agoraMs, JANELA, 6);
  const completo = lente === LENTES.COMPLETO;
  const eventos = distribuirEmLinhas(
    faixa.eventos.map((e) => ({ ...e, rotulo: `${nomeDoEvento(e.kind)} ${e.passado ? haQuanto(e.ms, agoraMs) : formatCountdown(e.ms - agoraMs)}` })),
    (e) => ((e.rotulo.length * 7.2 + 28) / Math.max(larguraPx, 200)) * 100,
    2,
  );
  const reguaR = marcasDaReguaR(escala);
  const zero = reguaR.find((m) => m.r === 0);
  const ex = (pct) => cssVars({ '--p': pct });
  return (
    <div className="eixo" data-tem-op={temOperacao ? 'sim' : 'nao'}>
      <div className="eixo-moeda" aria-hidden="true" />
      <div className="eixo-tempo">
        <div ref={medidaRef} className="eixo-faixa">
          {ausencia && <span className="eixo-ausencia-rotulo">Você saiu às {relogioBrt(ausencia.desdeMs)}</span>}
          <div className="eixo-evento-lane" style={{ height: eventos.length || faixa.proximoFora ? ((eventos.length ? Math.max(...eventos.map((e) => e.linha)) + 1 : 0) + (faixa.proximoFora ? 1 : 0)) * 24 : 0 }} aria-hidden="true">
            {eventos.map((e) => (
              <span key={e.id} className="eixo-evento" style={{ left: `${e.pct}%`, top: e.linha * 24 }} title={`${e.titulo} (${e.curto}), ${e.passado ? haQuanto(e.ms, agoraMs) : formatCountdown(e.ms - agoraMs)}${e.aConfirmar ? ' — data a confirmar' : ''}`}>
                <Bandeira />
                <span>{e.rotulo}</span>
              </span>
            ))}
            {faixa.proximoFora && (
              <span
                className="eixo-fora"
                style={{ top: (eventos.length ? Math.max(...eventos.map((e) => e.linha)) + 1 : 0) * 24 }}
                title={`${faixa.proximoFora.titulo}, ${formatCountdown(faixa.proximoFora.ms - agoraMs)} — fora destas 24 horas`}
              >
                <Bandeira />
                <span>{nomeDoEvento(faixa.proximoFora.kind)} {formatCountdown(faixa.proximoFora.ms - agoraMs)}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="eixo-ticks" aria-hidden="true">
            {marcas.map((m) => {
              // O rótulo a menos de 28 px do ponteiro sai de cima da linha âmbar: é empurrado para o lado de fora dela.
              const dist = ((m.pct - 50) / 100) * larguraPx;
              const perto = Math.abs(dist) < 28;
              return (
              <span key={m.ms} className="eixo-tick" data-dia={m.dia ? 'sim' : 'nao'} data-perto={perto ? (dist < 0 ? 'esq' : 'dir') : 'nao'} data-lado-dia={(m.pct > 38 && m.pct < 50) || m.pct > 80 ? 'esq' : 'dir'} data-doze={horaDoze(m.rotulo) ? 'sim' : 'nao'} style={cssVars({ left: `${m.pct}%`, '--desloca': `${perto ? (dist < 0 ? -22 - dist : 22 - dist) : 0}px` })}>
                <span className="eixo-tick-texto">{m.rotulo}{m.dia && <span className="eixo-tick-dia">{m.diaTexto}</span>}</span>
              </span>
              );
            })}
            {faixa.ultimoScan && <span className="eixo-scan" style={{ left: `${faixa.ultimoScan.pct}%` }} title={`Último scan ${haQuanto(faixa.ultimoScan.ms, agoraMs)}`} />}
          </div>
          <span className="ponteiro-agua">
            <button type="button" className="ponteiro" aria-describedby={idLeitura} aria-label={`Agora, ${relogioBrt(agoraMs)}. Ler o resumo da faixa.`}>
              <span className="ponteiro-selo">Agora {relogioBrt(agoraMs)}</span>
            </button>
            <span id={idLeitura} role="tooltip" className="ponteiro-leitura">{faixa.resumoCurto}</span>
          </span>
        </div>
        <div className="eixo-legenda">
          <span className="eixo-legenda-passado">O que já aconteceu</span>
          <span className="eixo-legenda-fio">
            {temOperacao ? (
              completo ? (
                <>
                  <span className="fio-regua" aria-hidden="true">
                    {reguaR.map((m) => <span key={m.r} className="fio-regua-tick" style={ex(m.pct)}>{m.r === 0 ? '0' : `${m.r > 0 ? '+' : '−'}${Math.abs(m.r)}R`}</span>)}
                  </span>
                  <button type="button" className="ajuda ajuda-fio" aria-expanded={rAberto} aria-controls={idR} aria-label="O que significa o R?" onClick={() => setRAberto((v) => !v)}>
                    <CircleHelp size={16} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <span className="fio-palavras" aria-hidden="true">
                  <span className="fio-pal-perde">perde</span>
                  <span style={zero ? ex(zero.pct) : undefined} className="fio-pal-entrada">entrada</span>
                  <span className="fio-pal-ganha">ganha</span>
                </span>
              )
            ) : <span className="eixo-legenda-vazio">O que falta aparece aqui quando houver operação aberta</span>}
          </span>
        </div>
        {rAberto && completo && <p id={idR} className="nota eixo-ajuda-r">{TEXTO_DO_R}</p>}
      </div>
      <div className="eixo-nums" aria-hidden="true">
        {temOperacao && (
          <>
            <span>{VOCAB[lente].resultado}</span>
            <span>{VOCAB[lente].stop}</span>
            <span>{VOCAB[lente].tp1}</span>
            <span>{VOCAB[lente].aberta}</span>
          </>
        )}
      </div>
    </div>
  );
}

const horaDoze = (rotulo) => /^(00|12)h$/.test(rotulo);

/* ───────────────────────────── o instrumento inteiro ───────────────────────────── */

// Props: linhas (já ordenadas e filtradas), faixa (`montarFaixa`), atencao (`atencaoPorMoeda`), pendentes (lembretes pendentes),
// ausencia (resumo "desde a sua última visita"; aqui só a faixa no eixo, a frase fica no veredito).
export default function Instrumento({
  linhas, faixa, agoraMs, lente, escala, atencao, pendentes, abertas, onAlternar, ausencia, variacoes = {}, onTudoSobre, revisar, revisando,
}) {
  const medidaRef = useRef(null);
  const larguraPx = useLargura(medidaRef);
  const temOperacao = linhas.some((l) => l.op);
  const barrasPorMoeda = (simbolo) => ({
    avisos: faixa.avisos.filter((a) => a.simbolo === simbolo),
    barras: faixa.barras.filter((b) => b.simbolo === simbolo),
    encerradas: faixa.encerradas.filter((b) => b.simbolo === simbolo),
  });
  const ausenciaPct = ausencia ? Math.min(50, Math.max(0, ((ausencia.desdeMs - faixa.inicioMs) / (faixa.fimMs - faixa.inicioMs)) * 100)) : null;

  return (
    <div
      className="instrumento"
      data-lente={lente}
      data-ausencia={ausencia ? 'sim' : 'nao'}
      style={ausenciaPct === null ? undefined : cssVars({ '--ausencia-de': `${ausenciaPct}%` })}
    >
      <p className="so-leitor">{faixa.resumoTexto}</p>
      <CabecalhoDoEixo
        medidaRef={medidaRef}
        faixa={faixa}
        agoraMs={agoraMs}
        lente={lente}
        escala={escala}
        ausencia={ausencia ? { pct: ausenciaPct, desdeMs: ausencia.desdeMs } : null}
        larguraPx={larguraPx}
        temOperacao={temOperacao}
      />
      <LegendaCurta lente={lente} temOperacao={temOperacao} />
      <ul className="tiras" aria-label="Moedas vigiadas, da mais urgente para a menos urgente">
        {linhas.map((l) => {
          const m = barrasPorMoeda(l.simbolo);
          const tomAberta = l.op ? tomDaOperacao(l, agoraMs) : null;
          return (
            <Tira
              key={l.id}
              linha={l}
              marcas={{ ...m, tomAberta }}
              aberta={abertas.has(l.id)}
              onAlternar={() => onAlternar(l.id)}
              agoraMs={agoraMs}
              lente={lente}
              escala={escala}
              atencao={atencao.get(l.simbolo)}
              pendentes={pendentes}
              larguraPx={larguraPx}
              variacao={variacoes[l.ativo.symbol]}
              onTudoSobre={onTudoSobre}
              revisar={revisar}
              revisando={revisando}
            />
          );
        })}
      </ul>
      <LegendaLonga lente={lente} temOperacao={temOperacao} />
    </div>
  );
}

function tomDaOperacao(linha, agoraMs) {
  const { pct } = colunasDaOperacao(linha.op, linha.preco, agoraMs);
  return pct === null ? 'neutro' : pct > 0 ? 'ganho' : pct < 0 ? 'perda' : 'neutro';
}

/**
 * A legenda CURTA, sempre à vista logo abaixo do eixo (uma linha no computador, duas no celular), com os MESMOS desenhos das marcas reais.
 * Simples: palavras de gente; Completo: nomes técnicos (TP1, Stop). A versão longa fica atrás do link "Legenda completa".
 */
function LegendaCurta({ lente, temOperacao }) {
  const v = VOCAB[lente];
  return (
    <ul className="legenda-curta" aria-label="Legenda das marcas">
      <li><Triangulo lado="compra" /><span className="so-largo">aviso de </span>compra</li>
      <li><Triangulo lado="venda" /><span className="so-largo">aviso de </span>venda</li>
      <li><Triangulo lado="compra" lembrete /><span className="so-largo">aviso importante, ainda </span>não visto</li>
      {temOperacao && (
        <>
          <li><Losango />{v.tp1}</li>
          <li><Losango cheio />{v.tp2}</li>
          <li><Prumo />{v.stop.toLowerCase()}</li>
          <li><Entrada />entrada</li>
          <li><Bola />preço<span className="so-largo"> agora</span></li>
        </>
      )}
    </ul>
  );
}

/** A legenda longa (as outras marcas e o que cada uma quer dizer), atrás do link. */
function LegendaLonga({ lente, temOperacao }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();
  const v = VOCAB[lente];
  return (
    <div className="legenda-area">
      <button type="button" className="botao botao-texto" aria-expanded={aberta} aria-controls={id} onClick={() => setAberta((x) => !x)}>
        {aberta ? 'Esconder a legenda completa' : 'Legenda completa'}
      </button>
      <ul id={id} hidden={!aberta} className="legenda" aria-label="Legenda completa das marcas">
        <li><Triangulo lado="compra" alta /><Triangulo lado="venda" alta />aviso de prioridade alta (cheio); os normais são vazados</li>
        <li><Triangulo lado="compra" lembrete />aviso importante (prioridade alta) que ainda espera o seu "visto" em "Sinais para conferir"</li>
        {temOperacao && (
          <>
            <li><Losango feito />{v.tp1} feita (cheio, com visto)</li>
            <li><Bola />preço agora (verde no ganho, coral na perda)</li>
          </>
        )}
        <li><Desfecho resultado="ganho" />encerrou com ganho</li>
        <li><Desfecho resultado="perda" />encerrou com perda</li>
        <li><Bandeira />evento dos EUA (à direita do eixo, com seta: fora das próximas 24 h)</li>
      </ul>
    </div>
  );
}
