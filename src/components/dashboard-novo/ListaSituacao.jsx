import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown, TrendingUp, TrendingDown, TriangleAlert, Hourglass, Minus, CircleHelp, Check, ArrowUp, ArrowDown,
} from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import AssetCard from '@/components/dashboard/AssetCard';
import { useFundingRate } from '@/hooks/useFundingRate';
import { phaseCopy, rejectionCopy } from '@/lib/signalStatus';
import { signalCardStyle } from '@/lib/assetCardSignalStyle';
import { rrGeometry, stopPosture } from '@/lib/priceProximity';
import {
  fmtPreco, fmtPctComSinal, fmtR, fmtDecimal, rotuloDoStop, dataHoraBrt,
  distribuirEmLinhas, colunasDaOperacao, tresFrasesDaOperacao,
} from './ronda';

const ICONE_DO_TOM = {
  compra: TrendingUp,
  venda: TrendingDown,
  atencao: TriangleAlert,
  aguardando: Hourglass,
  neutro: Minus,
};
const PRIORIDADE_TEXTO = { high: 'Alta', medium: 'Média', low: 'Baixa' };
const TEXTO_DO_TOM = {
  compra: 'Operação de compra aberta',
  venda: 'Operação de venda aberta',
  atencao: 'Atenção',
  aguardando: 'Aviso esperando confirmação',
  neutro: 'Sem operação',
};

/** "Nota 88 de 100" + o "?" que explica o que a nota significa. O texto abre embaixo (funciona igual no toque e no teclado). */
export function NotaComAjuda({ nota }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();
  if (!nota) return <span>—</span>;
  return (
    <span className="ronda-nota-ajuda">
      <span className="ronda-nota-linha">
        <span className="ronda-numero">{nota}/100</span>
        <button type="button" className="ronda-ajuda" aria-expanded={aberta} aria-controls={id} aria-label="O que significa a nota de 0 a 100?" onClick={() => setAberta((v) => !v)}>
          <CircleHelp size={16} aria-hidden="true" />
        </button>
      </span>
      <span id={id} hidden={!aberta} className="ronda-nota ronda-ajuda-texto">
        Quantas regras do app estão a favor do aviso. Não é a chance de ganhar: um aviso com nota alta também pode dar errado.
      </span>
    </span>
  );
}

/** O "R" explicado em uma frase (usado onde o R aparece). */
export const TEXTO_DO_R = 'R é quantas vezes o risco inicial da operação: +1 R quer dizer que ganhou o mesmo que arriscava; −1 R, que perdeu o que arriscava. Conta bruta, sem taxas.';

function SetaDoTimeframe({ estados, tf }) {
  const s = estados.find((e) => e.timeframe === tf);
  if (!s) return <li className="ronda-tf" data-dir="nenhum"><span className="ronda-tf-nome">{tf.toUpperCase()}</span> sem leitura</li>;
  const dir = s.rf_direction;
  const Seta = dir === 1 ? ArrowUp : dir === -1 ? ArrowDown : Minus;
  const texto = dir === 1 ? 'alta' : dir === -1 ? 'baixa' : 'neutro';
  return (
    <li className="ronda-tf" data-dir={dir === 1 ? 'alta' : dir === -1 ? 'baixa' : 'neutro'}>
      <span className="ronda-tf-nome">{tf.toUpperCase()}</span>
      <Seta size={14} aria-hidden="true" />
      {texto}
    </li>
  );
}

function Timeframes({ estados }) {
  return (
    <ul className="ronda-tfs" aria-label="Tendência por gráfico (1 hora, 4 horas e 1 dia)">
      {['1h', '4h', '1d'].map((tf) => <SetaDoTimeframe key={tf} estados={estados} tf={tf} />)}
    </ul>
  );
}

/** Largura em px de um elemento (para decidir quantas linhas de rótulos a barra precisa). Sem ResizeObserver (testes), usa um valor padrão. */
function useLarguraDoElemento(ref, padrao = 420) {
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

/**
 * Barra Perda máx. → Entrada → Alvo 1 → Alvo 2 com o preço atual. Cada nome e cada preço aparecem UMA vez só, embaixo da marca
 * (escalonados quando ficam perto); "Agora $X" fica em cima, no ponto onde o preço está. A conta de posição reaproveita `rrGeometry`.
 */
export function BarraDaOperacao({ op, preco }) {
  const figRef = useRef(null);
  const larguraFig = useLarguraDoElemento(figRef);
  const geo = rrGeometry(op, preco);
  if (!geo) return <p className="ronda-nota" ref={figRef}>Sem os níveis completos para desenhar a barra.</p>;
  // Compra: risco à esquerda e alvos à direita. Venda: inverte para manter a mesma leitura (o risco sempre à esquerda).
  const pos = (v) => (geo.isBuy ? v : 100 - v);
  const marcas = [
    { chave: 'stop', rotulo: rotuloDoStop(op), preco: op.current_stop, pct: pos(geo.positions.stop) },
    { chave: 'entrada', rotulo: 'Entrada', preco: op.entry_price, pct: pos(geo.positions.entry) },
    { chave: 'tp1', rotulo: op.tp1_hit ? 'Alvo 1 (saiu)' : 'Alvo 1', preco: op.tp1, pct: pos(geo.positions.tp1), feito: op.tp1_hit === true },
    { chave: 'tp2', rotulo: op.tp2_hit ? 'Alvo 2 (saiu)' : 'Alvo 2', preco: op.tp2, pct: pos(geo.positions.tp2), feito: op.tp2_hit === true },
  ];
  const larguraUtil = Math.max(120, larguraFig - (larguraFig < 480 ? 56 : 88));
  const largura = (m) => (Math.max(m.rotulo.length, fmtPreco(m.preco).length) * 7.4 + 14);
  const ordenadas = distribuirEmLinhas(marcas, (m) => (largura(m) / larguraUtil) * 100, 3);
  const linhas = Math.max(...ordenadas.map((m) => m.linha)) + 1;
  const pe = pos(geo.positions.entry);
  const pn = geo.currentPct === null ? null : pos(geo.currentPct);
  const ganhando = pn !== null && pn >= pe;
  const [de, ate] = pn === null ? [pe, pe] : [Math.min(pe, pn), Math.max(pe, pn)];
  const stopPct = pos(geo.positions.stop);
  const [riscoDe, riscoAte] = [Math.min(stopPct, pe), Math.max(stopPct, pe)];

  return (
    <figure ref={figRef} className="ronda-barra-op" aria-label={`Barra da operação: ${marcas.map((m) => `${m.rotulo} ${fmtPreco(m.preco)}`).join(', ')}${preco ? `, preço agora ${fmtPreco(preco)}` : ''}`}>
      <div className="ronda-barra-preco" aria-hidden="true">
        {pn !== null && <span style={{ left: `${Math.min(Math.max(pn, 14), 86)}%` }}>Agora {fmtPreco(preco)}</span>}
      </div>
      <div className="ronda-barra-trilho" aria-hidden="true">
        {stopPosture(op) === 'risk' && <span className="ronda-barra-risco" style={{ left: `${riscoDe}%`, width: `${riscoAte - riscoDe}%` }} />}
        {pn !== null && (
          <span className="ronda-barra-avanco" data-ganhando={ganhando ? 'sim' : 'nao'} style={{ left: `${de}%`, width: `${ate - de}%` }} />
        )}
        {marcas.map((m) => (
          <span key={m.chave} className="ronda-barra-tick" data-feito={m.feito ? 'sim' : 'nao'} style={{ left: `${m.pct}%` }} />
        ))}
        {pn !== null && <span className="ronda-barra-agora" style={{ left: `${pn}%` }} />}
      </div>
      <div className="ronda-barra-rotulos" style={{ height: linhas * 40 }} aria-hidden="true">
        {ordenadas.map((m) => (
          <span key={m.chave} className="ronda-barra-rotulo" data-chave={m.chave} data-feito={m.feito ? 'sim' : 'nao'} style={{ left: `${m.pct}%`, top: m.linha * 40 }}>
            <span className="ronda-barra-nome">{m.rotulo}</span>
            <span className="ronda-barra-valor ronda-numero">{fmtPreco(m.preco)}</span>
          </span>
        ))}
      </div>
    </figure>
  );
}

function Dado({ rotulo, children }) {
  return (
    <div className="ronda-dado">
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Funding rate (Futures), só enquanto "Mais detalhes" está aberto (o hook só roda aqui). */
function FundingDado({ symbol }) {
  const { fundingRate } = useFundingRate(symbol);
  if (fundingRate === null || fundingRate === undefined) return null;
  return (
    <Dado rotulo="Funding (Futures)">
      <span className="ronda-numero">{fmtPctComSinal(fundingRate * 100, 4)}</span>
      <span className="ronda-nota">taxa entre compradores e vendedores a cada 8 h; só informação</span>
    </Dado>
  );
}

function VariacaoDado({ variacao }) {
  if (!variacao?.available) return null;
  return (
    <Dado rotulo="Variação em 24 h">
      <span className="ronda-numero ronda-resultado" data-tom={variacao.tone === 'up' ? 'ganho' : variacao.tone === 'down' ? 'perda' : 'neutro'}>
        {variacao.tone === 'up' && <ArrowUp size={14} aria-hidden="true" />}
        {variacao.tone === 'down' && <ArrowDown size={14} aria-hidden="true" />}
        {variacao.signed}
      </span>
      <span className="ronda-nota">{variacao.stale ? 'dado desatualizado' : 'preço da moeda nas últimas 24 h (Futures)'}</span>
    </Dado>
  );
}

/** "Mais detalhes": o que o profissional quer conferir e que não precisa estar no primeiro nível (R, nota, funding, variação, gráficos, cartão completo). */
function MaisDetalhes({ linha, agoraMs, variacao, onAbrirTecnico, operacoesIndisponiveis }) {
  const [classico, setClassico] = useState(false);
  const idClassico = useId();
  const { op, sinal, estados, nota } = linha;
  const col = op ? colunasDaOperacao(op, linha.preco, agoraMs) : null;
  const ultimo = estados.find((e) => e.timeframe === '1h') ?? estados[0];
  return (
    <div className="ronda-mais">
      <dl className="ronda-dados">
        {col && (
          <Dado rotulo="Resultado em R">
            <span className="ronda-numero">{fmtR(col.r, 2, true)}</span>
            <span className="ronda-nota">{TEXTO_DO_R}</span>
          </Dado>
        )}
        <Dado rotulo="Nota do aviso"><NotaComAjuda nota={nota} /></Dado>
        {op && op.created_date && (
          <Dado rotulo="Aberta desde">
            <span className="ronda-numero">{dataHoraBrt(new Date(op.created_date).getTime())}</span>
            <span className="ronda-nota">horário de Brasília</span>
          </Dado>
        )}
        {col && (
          <Dado rotulo="Alvo 2">
            <span className="ronda-numero">{fmtPreco(col.alvo2.preco)}</span>
            <span className="ronda-nota">{col.alvo2.saiu ? 'já saiu' : 'ainda não saiu'}</span>
          </Dado>
        )}
        {!op && sinal && (
          <Dado rotulo="Preço no aviso"><span className="ronda-numero">{fmtPreco(sinal.price_at_signal)}</span></Dado>
        )}
        {!op && ultimo && (
          <Dado rotulo="Último fechamento">
            <span className="ronda-numero">{fmtPreco(ultimo.last_close)}</span>
            <span className="ronda-nota">vela de {String(ultimo.timeframe).toUpperCase()}{Number.isFinite(ultimo.rsi_value) ? `; RSI ${fmtDecimal(ultimo.rsi_value, 0)}` : ''}</span>
          </Dado>
        )}
        <VariacaoDado variacao={variacao} />
        <FundingDado symbol={linha.ativo.symbol} />
      </dl>
      <Timeframes estados={estados} />
      <button type="button" className="ronda-botao" aria-expanded={classico} aria-controls={idClassico} onClick={() => setClassico((v) => !v)}>
        {classico ? 'Esconder o cartão completo' : 'Cartão completo (indicadores, distância até a linha, simular entrada)'}
      </button>
      <div id={idClassico} hidden={!classico}>
        {classico && (
          <div className="ronda-legado ronda-cartao-classico">
            <AssetCard
              asset={linha.ativo}
              states={linha.estados}
              latestSignal={linha.sinal ?? undefined}
              tradeOp={linha.op ?? undefined}
              tradeOpsUnavailable={operacoesIndisponiveis}
              onClick={() => onAbrirTecnico(linha.ativo)}
              expandAll
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** Primeiro nível de uma operação aberta: 3 frases simples e a barra. */
function PrimeiroNivelOperacao({ linha }) {
  const { op, preco } = linha;
  const frases = tresFrasesDaOperacao(op, preco);
  return (
    <>
      <ul className="ronda-tres">
        {frases.map((f) => (
          <li key={f.chave} className="ronda-tres-item" data-chave={f.chave}>
            <span className="ronda-tres-titulo">{f.titulo}</span>
            <span className="ronda-tres-texto">{f.texto}</span>
          </li>
        ))}
      </ul>
      <BarraDaOperacao op={op} preco={preco} />
    </>
  );
}

function PrimeiroNivelAviso({ linha }) {
  const { sinal, fase } = linha;
  const tf = sinal.timeframe ? String(sinal.timeframe).toUpperCase() : '—';
  const copia = fase ? phaseCopy(fase.phase) : null;
  // Por que o aviso ainda não virou operação (o mesmo texto do cartão do Dashboard atual e do painel de detalhes).
  const motivo = fase && signalCardStyle(fase.phase)?.showReason ? rejectionCopy(sinal, fase.phase) : null;
  return (
    <>
      <dl className="ronda-dados">
        <Dado rotulo="Aviso">
          <span>{sinal.signal_type === 'SELL' ? 'Venda' : 'Compra'} no gráfico de {tf}</span>
          {sinal.reason && <span className="ronda-nota">{sinal.reason}</span>}
        </Dado>
        <Dado rotulo="Prioridade"><span>{PRIORIDADE_TEXTO[sinal.priority] ?? 'Baixa'}</span></Dado>
        {motivo && (
          <Dado rotulo="Por que ainda não virou operação">
            <span>{motivo.chip}</span>
            <span className="ronda-nota">{motivo.detail}</span>
          </Dado>
        )}
      </dl>
      {copia && <p className="ronda-nota ronda-tranquilizar">{copia.reassurance}</p>}
    </>
  );
}

function PrimeiroNivelSemAviso() {
  return <p className="ronda-nota ronda-tranquilizar">Nenhum aviso recente nesta moeda. O app segue vigiando e avisa quando surgir um sinal.</p>;
}

/** O conteúdo aberto de uma linha. Um só conjunto de ações por moeda (só aparece com a linha aberta). */
function Detalhe({ linha, agoraMs, variacao, onAbrirTecnico, operacoesIndisponiveis }) {
  const [mais, setMais] = useState(false);
  const idMais = useId();
  return (
    <div className="ronda-detalhe">
      {linha.op ? <PrimeiroNivelOperacao linha={linha} /> : linha.sinal ? <PrimeiroNivelAviso linha={linha} /> : <PrimeiroNivelSemAviso />}
      <div className="ronda-acoes">
        {linha.ativo.desativada ? (
          <p className="ronda-nota ronda-desativada">Esta moeda está desativada em Ativos. <Link to="/assets" className="ronda-link">Reativar em Ativos</Link> para ver os detalhes técnicos e o cartão completo.</p>
        ) : (
          <>
            <button type="button" className="ronda-botao ronda-botao-forte" onClick={() => onAbrirTecnico(linha.ativo)}>
              Detalhes técnicos
            </button>
            <button type="button" className="ronda-botao" aria-expanded={mais} aria-controls={idMais} onClick={() => setMais((v) => !v)}>
              {mais ? 'Menos detalhes' : 'Mais detalhes'}
            </button>
          </>
        )}
        {linha.op && <Link to="/trades" className="ronda-link">Ver em Operações</Link>}
      </div>
      <div id={idMais} hidden={!mais}>
        {mais && <MaisDetalhes linha={linha} agoraMs={agoraMs} variacao={variacao} onAbrirTecnico={onAbrirTecnico} operacoesIndisponiveis={operacoesIndisponiveis} />}
      </div>
    </div>
  );
}

/** As colunas da linha fechada de uma operação aberta: resultado, stop, alvo 1 e há quanto tempo. No computador ficam alinhadas à direita; no celular viram uma 2ª linha. */
function ColunasDaOperacao({ linha, agoraMs }) {
  const c = colunasDaOperacao(linha.op, linha.preco, agoraMs);
  return (
    <>
      <span className="ronda-cols">
      <span className="ronda-col ronda-col-res" data-tom={c.tom}>
        <span className="ronda-col-rotulo">Resultado</span>
        <span className="ronda-col-valor ronda-numero ronda-resultado" data-tom={c.tom}>
          {c.tom === 'ganho' && <ArrowUp size={15} aria-hidden="true" />}
          {c.tom === 'perda' && <ArrowDown size={15} aria-hidden="true" />}
          {c.pct === null ? '—' : fmtPctComSinal(c.pct)}
        </span>
        {c.r !== null && <span className="ronda-col-sub ronda-col-r ronda-numero">{fmtR(c.r, 2, true)}</span>}
      </span>
      <span className="ronda-col ronda-col-stop">
        <span className="ronda-col-rotulo">Stop</span>
        <span className="ronda-col-valor ronda-numero">{fmtPreco(c.stop.preco)}</span>
        <span className="ronda-col-sub">{c.stop.nota}</span>
      </span>
      <span className="ronda-col ronda-col-alvo">
        <span className="ronda-col-rotulo">Alvo 1</span>
        <span className="ronda-col-valor ronda-numero">{fmtPreco(c.alvo1.preco)}</span>
        <span className="ronda-col-sub">
          {c.alvo1.saiu ? <><Check size={13} aria-hidden="true" />saiu</> : 'ainda não saiu'}
        </span>
      </span>
      <span className="ronda-col ronda-col-tempo">
        <span className="ronda-col-rotulo">Aberta há</span>
        <span className="ronda-col-valor ronda-numero">{c.aberta ?? '—'}</span>
      </span>
      </span>
    </>
  );
}

function Linha({ linha, aberta, onAlternar, agoraMs, variacao, onAbrirTecnico, operacoesIndisponiveis }) {
  const idCab = useId();
  const idCorpo = useId();
  const Icone = ICONE_DO_TOM[linha.tom] ?? Minus;
  const { op } = linha;
  return (
    <li className="ronda-linha" data-tom={linha.tom} data-aberta={aberta ? 'sim' : 'nao'} data-simbolo={linha.simbolo} data-op={op ? 'sim' : 'nao'}>
      <h3 className="ronda-linha-titulo">
        <button
          type="button"
          id={idCab}
          className="ronda-linha-botao"
          aria-expanded={aberta}
          aria-controls={idCorpo}
          onClick={onAlternar}
        >
          <span className="ronda-linha-selo" title={TEXTO_DO_TOM[linha.tom]}>
            <TokenIcon symbol={linha.ativo.symbol} size={22} />
            <Icone size={15} aria-hidden="true" className="ronda-linha-icone" />
            <span className="ronda-so-leitor">{TEXTO_DO_TOM[linha.tom]}.</span>
          </span>
          <span className="ronda-linha-frase">{linha.frase}</span>
          {op && <ColunasDaOperacao linha={linha} agoraMs={agoraMs} />}
          <ChevronDown size={20} aria-hidden="true" className="ronda-chevron" />
        </button>
      </h3>
      <div id={idCorpo} role="region" aria-labelledby={idCab} hidden={!aberta} className="ronda-linha-corpo">
        {aberta && <Detalhe linha={linha} agoraMs={agoraMs} variacao={variacao} onAbrirTecnico={onAbrirTecnico} operacoesIndisponiveis={operacoesIndisponiveis} />}
      </div>
    </li>
  );
}

/** Cabeçalho das colunas (só no computador, e só quando há operação aberta). O "?" explica o R, que aparece pequeno sob o resultado. */
function CabecalhoDasColunas() {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  return (
    <div className="ronda-colunas-cab">
      <div className="ronda-colunas-linha" aria-hidden={false}>
        <span className="ronda-col-cab ronda-col-cab-res">
          Resultado
          <button type="button" className="ronda-ajuda ronda-ajuda-pequena" aria-expanded={aberto} aria-controls={id} aria-label="O que é o R que aparece sob o resultado?" onClick={() => setAberto((v) => !v)}>
            <CircleHelp size={15} aria-hidden="true" />
          </button>
        </span>
        <span className="ronda-col-cab ronda-col-cab-stop">Stop atual</span>
        <span className="ronda-col-cab ronda-col-cab-alvo">Alvo 1</span>
        <span className="ronda-col-cab ronda-col-cab-tempo">Aberta há</span>
      </div>
      <p id={id} hidden={!aberto} className="ronda-nota ronda-colunas-ajuda">
        O número grande é quanto a operação ganha ou perde desde a entrada, sem contar taxas. {TEXTO_DO_R}
      </p>
    </div>
  );
}

export default function ListaSituacao({ linhas, abertas, onAlternar, agoraMs, variacoes = {}, onAbrirTecnico, operacoesIndisponiveis }) {
  const haOperacao = linhas.some((l) => l.op);
  return (
    <div className="ronda-lista-conteiner">
      {haOperacao && <CabecalhoDasColunas />}
      <ul className="ronda-linhas" aria-label="Moedas vigiadas, da mais urgente para a menos urgente">
        {linhas.map((l) => (
          <Linha
            key={l.id}
            linha={l}
            aberta={abertas.has(l.id)}
            onAlternar={() => onAlternar(l.id)}
            agoraMs={agoraMs}
            variacao={variacoes[l.ativo.symbol]}
            onAbrirTecnico={onAbrirTecnico}
            operacoesIndisponiveis={operacoesIndisponiveis}
          />
        ))}
      </ul>
    </div>
  );
}
