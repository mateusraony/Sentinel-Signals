import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown, TrendingUp, TrendingDown, TriangleAlert, Hourglass, Minus, CircleHelp, Check, ArrowUp, ArrowDown,
} from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import AssetCard from '@/components/dashboard/AssetCard';
import { phaseCopy } from '@/lib/signalStatus';
import { rrGeometry } from '@/lib/priceProximity';
import { stopOutcomeIfHit } from '@/lib/stopGuarantee';
import {
  fmtPreco, fmtPct, fmtPctComSinal, fmtR, fmtDecimal, resultadoEmAberto, rotuloDoStop, ROTULO_PERDA_MAX, stopPosture, tempoAberta, dataHoraBrt,
  distribuirEmLinhas, distanciaAoStop,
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

/** Barra Perda máx. → Entrada → Alvo 1 → Alvo 2 com o preço atual. A conta de posição reaproveita `rrGeometry`. */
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
    { chave: 'tp1', rotulo: op.tp1_hit ? 'Alvo 1 ✓' : 'Alvo 1', preco: op.tp1, pct: pos(geo.positions.tp1), feito: op.tp1_hit === true },
    { chave: 'tp2', rotulo: op.tp2_hit ? 'Alvo 2 ✓' : 'Alvo 2', preco: op.tp2, pct: pos(geo.positions.tp2), feito: op.tp2_hit === true },
  ];
  const larguraUtil = Math.max(120, larguraFig - (larguraFig < 480 ? 56 : 88));
  const ordenadas = distribuirEmLinhas(marcas, (m) => ((m.rotulo.length * 7.4 + 12) / larguraUtil) * 100, 4);
  const linhas = Math.max(...ordenadas.map((m) => m.linha)) + 1;
  const pe = pos(geo.positions.entry);
  const pn = geo.currentPct === null ? null : pos(geo.currentPct);
  const ganhando = pn !== null && pn >= pe;
  const [de, ate] = pn === null ? [pe, pe] : [Math.min(pe, pn), Math.max(pe, pn)];
  const stopPct = pos(geo.positions.stop);
  const [riscoDe, riscoAte] = [Math.min(stopPct, pe), Math.max(stopPct, pe)];

  return (
    <figure ref={figRef} className="ronda-barra-op" aria-label={`Barra da operação: ${marcas.map((m) => `${m.rotulo} ${fmtPreco(m.preco)}`).join(', ')}${preco ? `, preço agora ${fmtPreco(preco)}` : ''}`}>
      <div className="ronda-barra-rotulos" style={{ height: linhas * 20 }} aria-hidden="true">
        {ordenadas.map((m) => (
          <span key={m.chave} className="ronda-barra-rotulo" data-chave={m.chave} style={{ left: `${m.pct}%`, top: m.linha * 20 }}>{m.rotulo}</span>
        ))}
      </div>
      <div className="ronda-barra-trilho" aria-hidden="true">
        {rotuloDoStop(op) === ROTULO_PERDA_MAX && <span className="ronda-barra-risco" style={{ left: `${riscoDe}%`, width: `${riscoAte - riscoDe}%` }} />}
        {pn !== null && (
          <span className="ronda-barra-avanco" data-ganhando={ganhando ? 'sim' : 'nao'} style={{ left: `${de}%`, width: `${ate - de}%` }} />
        )}
        {marcas.map((m) => (
          <span key={m.chave} className="ronda-barra-tick" data-feito={m.feito ? 'sim' : 'nao'} style={{ left: `${m.pct}%` }} />
        ))}
        {pn !== null && <span className="ronda-barra-agora" style={{ left: `${pn}%` }} />}
      </div>
      {pn !== null && (
        <div className="ronda-barra-preco" aria-hidden="true">
          <span style={{ left: `${Math.min(Math.max(pn, 12), 88)}%` }}>Agora {fmtPreco(preco)}</span>
        </div>
      )}
      <figcaption className="ronda-barra-precos">
        {marcas.map((m) => (
          <span key={m.chave}><span className="ronda-nota">{m.rotulo}</span> <span className="ronda-numero">{fmtPreco(m.preco)}</span></span>
        ))}
      </figcaption>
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

function DetalheDaOperacao({ linha, agoraMs }) {
  const { op, preco, estados, nota } = linha;
  const { pct, r } = resultadoEmAberto(op, preco);
  const saida = stopOutcomeIfHit(op);
  const postura = stopPosture(op);
  const dist = distanciaAoStop(op, preco);
  const tom = pct === null ? 'neutro' : pct > 0 ? 'ganho' : pct < 0 ? 'perda' : 'neutro';
  return (
    <>
      <dl className="ronda-dados">
        <Dado rotulo="Resultado agora (bruto)">
          <span className="ronda-numero ronda-resultado" data-tom={tom}>
            {tom === 'ganho' && <ArrowUp size={15} aria-hidden="true" />}
            {tom === 'perda' && <ArrowDown size={15} aria-hidden="true" />}
            {pct === null ? '—' : `${fmtPctComSinal(pct)} · ${fmtR(r)}`}
          </span>
          <span className="ronda-nota">sem taxas; R = quantas vezes o risco inicial</span>
        </Dado>
        <Dado rotulo="Stop atual">
          <span className="ronda-numero">{fmtPreco(op.current_stop)}</span>
          <span className="ronda-nota">
            {postura === 'locked' ? 'lucro protegido' : postura === 'breakeven' ? 'na entrada' : 'ainda limita a perda'}
            {saida && saida.kind !== 'zero' ? `, fecharia com ${fmtPctComSinal(saida.pct)}` : ''}
            {dist ? `; faltam ${fmtPct(dist.pctDoPreco, 1)} do preço` : ''}
          </span>
        </Dado>
        <Dado rotulo="Alvo 1">
          <span className="ronda-numero">{fmtPreco(op.tp1)}</span>
          <span className="ronda-nota">
            {op.tp1_hit ? <><Check size={13} aria-hidden="true" /> já saiu (parte do lucro realizada)</> : 'ainda não saiu'}
          </span>
        </Dado>
        <Dado rotulo="Alvo 2">
          <span className="ronda-numero">{fmtPreco(op.tp2)}</span>
          <span className="ronda-nota">{op.tp2_hit ? 'já saiu' : 'ainda não saiu'}</span>
        </Dado>
        <Dado rotulo="Aberta há">
          <span className="ronda-numero">{tempoAberta(op, agoraMs) ?? '—'}</span>
          {op.created_date && <span className="ronda-nota">desde {dataHoraBrt(new Date(op.created_date).getTime())} em Brasília</span>}
        </Dado>
        <Dado rotulo="Nota do aviso"><NotaComAjuda nota={nota} /></Dado>
      </dl>
      <BarraDaOperacao op={op} preco={preco} />
      <ul className="ronda-tfs" aria-label="Tendência por timeframe">
        {['1h', '4h', '1d'].map((tf) => <SetaDoTimeframe key={tf} estados={estados} tf={tf} />)}
      </ul>
    </>
  );
}

function DetalheDoAviso({ linha }) {
  const { sinal, fase, estados, nota } = linha;
  const tf = sinal.timeframe ? String(sinal.timeframe).toUpperCase() : '—';
  const copia = fase ? phaseCopy(fase.phase) : null;
  return (
    <>
      <dl className="ronda-dados">
        <Dado rotulo="Aviso">
          <span>{sinal.signal_type === 'SELL' ? 'Venda' : 'Compra'} no gráfico de {tf}</span>
          {sinal.reason && <span className="ronda-nota">{sinal.reason}</span>}
        </Dado>
        <Dado rotulo="Prioridade"><span>{PRIORIDADE_TEXTO[sinal.priority] ?? 'Baixa'}</span></Dado>
        <Dado rotulo="Nota do aviso"><NotaComAjuda nota={nota} /></Dado>
        <Dado rotulo="Preço no aviso"><span className="ronda-numero">{fmtPreco(sinal.price_at_signal)}</span></Dado>
      </dl>
      {copia && <p className="ronda-nota ronda-tranquilizar">{copia.reassurance}</p>}
      <ul className="ronda-tfs" aria-label="Tendência por timeframe">
        {['1h', '4h', '1d'].map((t) => <SetaDoTimeframe key={t} estados={estados} tf={t} />)}
      </ul>
    </>
  );
}

function DetalheSemAviso({ linha }) {
  const ultimo = linha.estados.find((e) => e.timeframe === '1h') ?? linha.estados[0];
  return (
    <>
      <dl className="ronda-dados">
        <Dado rotulo="Último fechamento">
          <span className="ronda-numero">{ultimo ? fmtPreco(ultimo.last_close) : '—'}</span>
          {ultimo && <span className="ronda-nota">vela de {String(ultimo.timeframe).toUpperCase()}</span>}
        </Dado>
        <Dado rotulo="RSI">
          <span className="ronda-numero">{ultimo && Number.isFinite(ultimo.rsi_value) ? fmtDecimal(ultimo.rsi_value, 0) : '—'}</span>
        </Dado>
      </dl>
      <ul className="ronda-tfs" aria-label="Tendência por timeframe">
        {['1h', '4h', '1d'].map((t) => <SetaDoTimeframe key={t} estados={linha.estados} tf={t} />)}
      </ul>
    </>
  );
}

/** O conteúdo aberto de uma linha: o nível profissional completo. */
function Detalhe({ linha, agoraMs, onAbrirTecnico, operacoesIndisponiveis }) {
  const [classico, setClassico] = useState(false);
  const idClassico = useId();
  return (
    <div className="ronda-detalhe">
      {linha.op ? <DetalheDaOperacao linha={linha} agoraMs={agoraMs} /> : linha.sinal ? <DetalheDoAviso linha={linha} /> : <DetalheSemAviso linha={linha} />}
      <div className="ronda-acoes">
        <button type="button" className="ronda-botao ronda-botao-forte" onClick={() => onAbrirTecnico(linha.ativo)}>
          Detalhes técnicos
        </button>
        <button type="button" className="ronda-botao" aria-expanded={classico} aria-controls={idClassico} onClick={() => setClassico((v) => !v)}>
          {classico ? 'Esconder o cartão completo' : 'Cartão completo (24 h, funding, simular entrada)'}
        </button>
        {linha.op && <Link to="/trades" className="ronda-botao">Ver em Operações</Link>}
      </div>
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

function Linha({ linha, aberta, onAlternar, agoraMs, onAbrirTecnico, operacoesIndisponiveis }) {
  const idCab = useId();
  const idCorpo = useId();
  const Icone = ICONE_DO_TOM[linha.tom] ?? Minus;
  const { op, preco } = linha;
  const { pct } = op ? resultadoEmAberto(op, preco) : { pct: null };
  return (
    <li className="ronda-linha" data-tom={linha.tom} data-aberta={aberta ? 'sim' : 'nao'} data-simbolo={linha.simbolo}>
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
          {op && (
            <span className="ronda-linha-numeros">
              <span className="ronda-numero">{fmtPreco(preco)}</span>
              {pct !== null && <span className="ronda-numero ronda-resultado" data-tom={pct > 0 ? 'ganho' : pct < 0 ? 'perda' : 'neutro'}>{fmtPctComSinal(pct)}</span>}
            </span>
          )}
          <ChevronDown size={20} aria-hidden="true" className="ronda-chevron" />
        </button>
      </h3>
      <div id={idCorpo} role="region" aria-labelledby={idCab} hidden={!aberta} className="ronda-linha-corpo">
        {aberta && <Detalhe linha={linha} agoraMs={agoraMs} onAbrirTecnico={onAbrirTecnico} operacoesIndisponiveis={operacoesIndisponiveis} />}
      </div>
    </li>
  );
}

export default function ListaSituacao({ linhas, abertas, onAlternar, agoraMs, onAbrirTecnico, operacoesIndisponiveis }) {
  return (
    <ul className="ronda-linhas" aria-label="Moedas vigiadas, da mais urgente para a menos urgente">
      {linhas.map((l) => (
        <Linha
          key={l.id}
          linha={l}
          aberta={abertas.has(l.id)}
          onAlternar={() => onAlternar(l.id)}
          agoraMs={agoraMs}
          onAbrirTecnico={onAbrirTecnico}
          operacoesIndisponiveis={operacoesIndisponiveis}
        />
      ))}
    </ul>
  );
}

