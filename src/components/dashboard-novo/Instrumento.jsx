import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, CircleAlert, ArrowUpRight, ArrowDownRight, CircleHelp } from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import { formatCountdown } from '@/lib/marketContextBand';
import {
  marcasDeHora, distribuirEmLinhas, relogioBrt, haQuanto, dataHoraBrt, fmtPctComSinal, fmtR, fmtPreco, colunasDaOperacao, JANELA, TEXTO_DO_R,
} from './ronda';
import {
  VOCAB, LENTES, cssVars, fioDaOperacao, marcasDaReguaR, avisoTemLembrete, notaDaProtecao, resultadoEmPalavras,
} from './leitura';
import { Triangulo, Losango, Prumo, Bola, Bandeira, Desfecho, Corte } from './Marcas';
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

const msDe = (iso) => { const t = new Date(iso).getTime(); return Number.isFinite(t) ? t : null; };

/* ───────────────────────────── a tira de UMA moeda ───────────────────────────── */

/** O que cada moeda diz de si na primeira linha (curto, na lente certa). */
function ladoDaMoeda(linha, lente) {
  const simples = lente === LENTES.SIMPLES;
  if (linha.op) {
    const compra = linha.op.side !== 'SELL';
    const lado = simples ? (compra ? 'Comprado' : 'Vendido') : (compra ? 'Compra' : 'Venda');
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
export function Fio({ op, preco, escala, lente }) {
  const f = fioDaOperacao(op, preco, escala);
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
      <span className="fio-zero" style={ex(f.entradaPct)} title="Entrada (zero)" />
      {f.stopPct !== null && <span className="fio-marca fio-stop" style={ex(f.stopPct)} title={`${v.stop}: ${fmtPreco(op.current_stop)}`}><Prumo /></span>}
      {f.tp1Pct !== null && <span className="fio-marca fio-tp1" data-feito={f.tp1Feito ? 'sim' : 'nao'} style={ex(f.tp1Pct)} title={`${v.tp1}: ${fmtPreco(op.tp1)}${f.tp1Feito ? ' (já saiu)' : ''}`}><Losango feito={f.tp1Feito} /></span>}
      {f.tp2Pct !== null && <span className="fio-marca fio-tp2" data-feito={f.tp2Feito ? 'sim' : 'nao'} style={ex(f.tp2Pct)} title={`${v.tp2}: ${fmtPreco(op.tp2)}${f.tp2Feito ? ' (já saiu)' : ''}`}><Losango cheio /></span>}
      {f.atualPct !== null && <span className="fio-marca fio-agora" data-tom={f.ganhando ? 'ganho' : f.perdendo ? 'perda' : 'neutro'} style={ex(f.atualPct)} title={`Preço agora: ${fmtPreco(preco)}`}><Bola /></span>}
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
        <span className="num-sub">
          {c.pct === null ? 'sem cotação ao vivo' : simples ? (c.tom === 'ganho' ? v.ganhando.toLowerCase() : c.tom === 'perda' ? v.perdendo.toLowerCase() : v.zero.toLowerCase()) : (c.r !== null ? fmtR(c.r, 2, true) : '—')}
        </span>
      </span>
      <span className="num num-stop">
        <span className="num-valor">{fmtPreco(protecao)}</span>
        <span className="num-sub">{notaDaProtecao(linha.op, lente)}</span>
      </span>
      <span className="num num-tp1">
        <span className="num-valor">{fmtPreco(c.alvo1.preco)}</span>
        <span className="num-sub">{c.alvo1.saiu ? 'já saiu' : 'ainda não saiu'}</span>
      </span>
      <span className="num num-tempo">
        <span className="num-valor">{c.aberta ?? '—'}</span>
        <span className="num-sub num-sub-celular">{v.aberta.toLowerCase()}</span>
      </span>
    </span>
  );
}

/** Para a moeda SEM operação aberta: só o que há de relevante em uma frase curta (aviso esperando confirmação); sem nada a dizer, não escreve nada. */
function TextoSemOperacao({ linha, agoraMs }) {
  if (linha.fase?.phase === 'waiting' && linha.sinal) {
    const tipo = linha.sinal.signal_type === 'SELL' ? 'venda' : 'compra';
    return <span className="tira-livre">Aviso de {tipo} {haQuanto(msDe(linha.sinal.created_date), agoraMs)}, esperando confirmação do app.</span>;
  }
  return null;
}

function Tira({
  linha, marcas, aberta, onAlternar, agoraMs, lente, escala, atencao, pendentes, larguraPx, variacao, onTudoSobre, revisar, revisando,
}) {
  const idCab = useId();
  const idCorpo = useId();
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
    >
      <h3 className="tira-titulo">
        <button type="button" id={idCab} className="tira-botao" aria-expanded={aberta} aria-controls={idCorpo} onClick={onAlternar}>
          <span className="tira-moeda">
            <TokenIcon symbol={linha.ativo.symbol} size={24} />
            <span className="tira-nome">
              <span className="tira-simbolo">{linha.simbolo}</span>
              <span className="tira-lado">{ladoDaMoeda(linha, lente)}</span>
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
            {op && <Fio op={op} preco={linha.preco} escala={escala} lente={lente} />}
            {!op && <TextoSemOperacao linha={linha} agoraMs={agoraMs} />}
          </span>
          {op ? <NumerosDaTira linha={linha} agoraMs={agoraMs} lente={lente} /> : <span className="tira-nums tira-nums-vazio" />}
          <ChevronDown size={20} aria-hidden="true" className="tira-chevron" />
          <span className="so-leitor">{descricaoDaTira(linha, agoraMs, lente, marcas)}{fala ? ` Atenção: ${fala}.` : ''}</span>
        </button>
      </h3>
      <TecnicoDaTira linha={linha} lente={lente} agoraMs={agoraMs} variacao={variacao} />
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
      <dt>Funding</dt>
      <dd>{fmtPctComSinal(fundingRate * 100, 4)}</dd>
    </div>
  );
}

/** A linha técnica que só a lente COMPLETA mostra (e só com o que existe): R, nota, 2ª meta, mfe/mae, funding, variação 24 h, gráficos. */
function TecnicoDaTira({ linha, lente, agoraMs, variacao }) {
  const completo = lente === LENTES.COMPLETO;
  const { op } = linha;
  if (!op) return <div className="tira-tecnico" data-visivel={completo ? 'sim' : 'nao'} aria-hidden={!completo} />;
  const c = colunasDaOperacao(op, linha.preco, agoraMs);
  const dir = (tf) => {
    const s = linha.estados.find((e) => e.timeframe === tf);
    if (!s) return null;
    return s.rf_direction === 1 ? 'alta' : s.rf_direction === -1 ? 'baixa' : 'neutro';
  };
  const itens = [
    c.r !== null && { k: 'Em R', v: fmtR(c.r, 2, true) },
    linha.nota && { k: 'Nota', v: `${linha.nota}/100` },
    { k: 'TP2', v: `${fmtPreco(c.alvo2.preco)}${c.alvo2.saiu ? ' (saiu)' : ''}` },
    Number.isFinite(op.mfe_r) && { k: 'Melhor ponto', v: fmtR(op.mfe_r, 2, true) },
    Number.isFinite(op.mae_r) && { k: 'Pior ponto', v: fmtR(op.mae_r, 2, true) },
    variacao?.available && { k: '24 h', v: fmtPctComSinal(variacao.pct) },
    ...['1h', '4h', '1d'].map((tf) => (dir(tf) ? { k: tf.toUpperCase(), v: dir(tf) } : null)),
  ].filter(Boolean);
  return (
    <div className="tira-tecnico" data-visivel={completo ? 'sim' : 'nao'} aria-hidden={!completo}>
      <dl className="tira-tecnico-lista">
        {itens.map((i) => (
          <div key={i.k} className="tira-tecnico-item">
            <dt>{i.k}</dt>
            <dd>{i.v}</dd>
          </div>
        ))}
        {completo && !linha.ativo.desativada && <FundingItem symbol={linha.ativo.symbol} />}
      </dl>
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
    faixa.eventos.map((e) => ({ ...e, rotulo: `${e.curto} ${e.passado ? haQuanto(e.ms, agoraMs) : formatCountdown(e.ms - agoraMs)}` })),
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
          <div className="eixo-evento-lane" style={{ height: eventos.length ? (Math.max(...eventos.map((e) => e.linha)) + 1) * 22 : 0 }} aria-hidden="true">
            {eventos.map((e) => (
              <span key={e.id} className="eixo-evento" style={{ left: `${e.pct}%`, top: e.linha * 22 }} title={`${e.titulo} (${e.curto}), ${e.passado ? haQuanto(e.ms, agoraMs) : formatCountdown(e.ms - agoraMs)}${e.aConfirmar ? ' — data a confirmar' : ''}`}>
                <Bandeira />
                <span>{e.rotulo}</span>
              </span>
            ))}
          </div>
          <div className="eixo-ticks" aria-hidden="true">
            {marcas.map((m) => (
              <span key={m.ms} className="eixo-tick" data-dia={m.dia ? 'sim' : 'nao'} data-lado-dia={m.pct > 38 && m.pct < 50 ? 'esq' : 'dir'} data-doze={horaDoze(m.rotulo) ? 'sim' : 'nao'} style={{ left: `${m.pct}%` }}>
                <span className="eixo-tick-texto">{m.rotulo}{m.dia && <span className="eixo-tick-dia">{m.diaTexto}</span>}</span>
              </span>
            ))}
            {faixa.ultimoScan && <span className="eixo-scan" style={{ left: `${faixa.ultimoScan.pct}%` }} title={`Último scan ${haQuanto(faixa.ultimoScan.ms, agoraMs)}`} />}
            {faixa.proximoFora && (
              <span className="eixo-seta" title={`${faixa.proximoFora.titulo}, ${formatCountdown(faixa.proximoFora.ms - agoraMs)}`}>
                <Bandeira />{faixa.proximoFora.curto} {formatCountdown(faixa.proximoFora.ms - agoraMs)}
              </span>
            )}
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
      <Legenda lente={lente} temOperacao={temOperacao} />
    </div>
  );
}

function tomDaOperacao(linha, agoraMs) {
  const { pct } = colunasDaOperacao(linha.op, linha.preco, agoraMs);
  return pct === null ? 'neutro' : pct > 0 ? 'ganho' : pct < 0 ? 'perda' : 'neutro';
}

/** A legenda: recolhida por padrão (as formas se explicam por si e cada marca tem o nome por escrito ao passar o mouse e na leitura de tela). */
function Legenda({ lente, temOperacao }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();
  const v = VOCAB[lente];
  return (
    <div className="legenda-area">
      <button type="button" className="botao botao-texto" aria-expanded={aberta} aria-controls={id} onClick={() => setAberta((x) => !x)}>
        {aberta ? 'Esconder a legenda das marcas' : 'Como ler as marcas'}
      </button>
      <ul id={id} hidden={!aberta} className="legenda" aria-label="Legenda das marcas">
        <li><Triangulo lado="compra" alta /><Triangulo lado="venda" alta />aviso de compra e de venda</li>
        <li><Triangulo lado="compra" lembrete />com lembrete para conferir</li>
        {temOperacao && (
          <>
            <li><Prumo />{v.stop.toLowerCase()}</li>
            <li><Losango />{v.tp1}</li>
            <li><Losango cheio />{v.tp2}</li>
            <li><Bola />preço agora</li>
          </>
        )}
        <li><Desfecho resultado="ganho" />encerrou com ganho</li>
        <li><Desfecho resultado="perda" />encerrou com perda</li>
        <li><Bandeira />evento dos EUA</li>
      </ul>
    </div>
  );
}
