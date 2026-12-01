import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronRight, Ban, Minus, X } from 'lucide-react';
import { distribuirEmLinhas, empilharIntervalos, marcasDeHora, relogioBrt, haQuanto, dataHoraBrt } from './ronda';
import { formatCountdown } from '@/lib/marketContextBand';

/**
 * A FAIXA DA VIGÍLIA — o elemento marcante da tela. Uma linha do tempo de 48 horas (24 h para trás, 24 h para a frente),
 * com "agora" no centro. Só desenha dados que o sistema já tem: avisos (triângulos), operações abertas (barras da abertura até agora),
 * operações ENCERRADAS na janela (barras que terminam com a marca do desfecho), "alvo 1 realizado" (marca na barra), eventos da agenda dos
 * EUA (losangos) e o último scan (anel na régua).
 * Cor nunca é a única pista: compra = triângulo para cima, venda = triângulo para baixo, evento = losango, desfecho = ícone + texto,
 * e cada marca traz o nome por escrito. Para quem não enxerga a faixa, `faixa.resumoTexto` diz tudo por extenso.
 *
 * No celular (`celular`) a faixa é outra, compacta: a trilha mostra só as marcas (sem rótulo dentro), cabe na tela sem rolar, e embaixo uma
 * lista em texto corrido diz o que cada marca é — nenhum rótulo é cortado.
 */

const LARGURA_MINIMA_TRILHO = 640;
const MARGEM = 22;
const ALTURA_BARRA = 22;
const ALTURA_LINHA_MARCA = 20;
const PX_POR_LETRA = 7.3;

/** Largura em px de um elemento observado (a trilha precisa saber seu tamanho real para posicionar rótulos sem sobrepor). */
function useLargura(ref, padrao = 900) {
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

/** @param {{ lado: string, alta?: boolean }} props */
export function Triangulo({ lado, alta = false }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="vigilia-marca-svg" data-lado={lado} data-alta={alta ? 'sim' : 'nao'}>
      {lado === 'compra'
        ? <path d="M8 2.5 14 13H2z" />
        : <path d="M8 13.5 2 3h12z" />}
    </svg>
  );
}

export function Losango() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="vigilia-marca-svg" data-lado="evento">
      <path d="M8 1.5 14.5 8 8 14.5 1.5 8z" />
    </svg>
  );
}

const ICONE_DESFECHO = { stop: X, alvo: Check, invalidada: Ban, mao: Minus, motor: Minus };

/** O texto de uma barra de operação (aberta ou encerrada). */
function textoDaBarra(b) {
  const base = `${b.simbolo}, ${b.lado}`;
  if (b.desfecho) return `${base}, ${b.desfecho.texto}`;
  return b.cortaEsquerda ? `${base}, aberta desde ${dataHoraBrt(b.abertaEm)}` : base;
}

function tituloDaBarra(b, agoraMs) {
  if (b.desfecho) return `${b.simbolo}: operação de ${b.lado} aberta ${dataHoraBrt(b.abertaEm)} e encerrada ${haQuanto(b.fimMs, agoraMs)} (${b.desfecho.texto})${b.tp1 ? '; o alvo 1 já tinha saído' : ''}`;
  return `${b.simbolo}: operação de ${b.lado} aberta ${haQuanto(b.abertaEm, agoraMs)} (${dataHoraBrt(b.abertaEm)} em Brasília)${b.tp1 ? '; alvo 1 já realizado' : ''}`;
}

export default function Vigilia({ faixa, agoraMs, carregando = false, erro = false, celular = false }) {
  const rolagemRef = useRef(null);
  const trilhoRef = useRef(null);
  const larguraTrilho = useLargura(trilhoRef);
  const descId = useId();

  // Em telas médias onde a trilha não cabe (menos de 640 px), abre centrada em "agora" e vira uma região que o teclado alcança (para rolar).
  // Quando a trilha cabe inteira, não há o que rolar e a região NÃO entra na ordem do Tab.
  const jaCentrou = useRef(false);
  const [precisaRolar, setPrecisaRolar] = useState(false);
  useEffect(() => {
    const el = rolagemRef.current;
    if (!el || carregando || celular) return;
    const rola = el.scrollWidth > el.clientWidth + 1;
    setPrecisaRolar(rola);
    if (rola && !jaCentrou.current) {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      jaCentrou.current = true;
    }
  }, [carregando, larguraTrilho, celular]);

  const titulo = (
    <div className="vigilia-cabeca">
      <div className="vigilia-titulos">
        <h2 className="ronda-secao-titulo">Vigília das 48 horas</h2>
        <p className="ronda-nota">Últimas 24 h à esquerda, próximas 24 h à direita; o traço claro é agora.</p>
      </div>
    </div>
  );

  if (carregando) {
    return (
      <>
        {titulo}
        <div className="vigilia-esqueleto" role="status" aria-label="Carregando a faixa da vigília" />
      </>
    );
  }
  if (erro) {
    return (
      <>
        {titulo}
        <p className="ronda-vazio">Não foi possível montar a faixa agora porque os dados não carregaram.</p>
      </>
    );
  }

  const marcasEixo = marcasDeHora(agoraMs, undefined, celular ? 12 : 6);
  const todasBarras = [...faixa.barras, ...faixa.encerradas];

  if (celular) {
    return (
      <>
        {titulo}
        <p id={descId} className="ronda-so-leitor">{faixa.resumoTexto}</p>
        <VigiliaCelular faixa={faixa} agoraMs={agoraMs} marcasEixo={marcasEixo} barras={todasBarras} descId={descId} />
      </>
    );
  }

  const util = Math.max(120, larguraTrilho - 2 * MARGEM);
  const px = (pct) => (pct / 100) * util;

  // 1) Barras de operação: abertas e encerradas na mesma faixa, empilhadas só quando se sobrepõem. O rótulo vai DENTRO da barra se couber;
  //    senão fica ao lado (à esquerda da barra aberta, à direita da encerrada) e entra na conta da sobreposição.
  const itensBarra = todasBarras.map((b) => {
    const x0 = px(b.dePct);
    const x1 = Math.max(px(b.atePct), x0 + 18);
    const texto = textoDaBarra(b);
    const larguraRotulo = texto.length * PX_POR_LETRA + 52;
    const cabe = x1 - x0 >= larguraRotulo;
    let ladoRotulo = 'dentro';
    if (!cabe) ladoRotulo = b.desfecho ? (x1 + 8 + larguraRotulo <= util ? 'direita' : 'esquerda') : (x0 - 8 - larguraRotulo >= 0 ? 'esquerda' : 'direita');
    const ini = ladoRotulo === 'esquerda' ? x0 - 8 - larguraRotulo : x0;
    const fim = ladoRotulo === 'direita' ? x1 + 8 + larguraRotulo : x1;
    return { ...b, x0, x1, texto, ladoRotulo, ini, fim };
  });
  const barrasEmpilhadas = empilharIntervalos(itensBarra, 8);
  const linhasBarras = barrasEmpilhadas.length ? Math.max(...barrasEmpilhadas.map((b) => b.linha)) + 1 : 1;
  const alturaBarras = linhasBarras * (ALTURA_BARRA + 4) + 4;

  // 2) Avisos e eventos na MESMA faixa (os avisos só existem à esquerda de "agora"; os eventos, quase sempre à direita).
  const marcas = [
    ...faixa.avisos.map((a) => ({ ...a, tipo: 'aviso', largura: 16 + 6 + a.simbolo.length * PX_POR_LETRA + 4 })),
    ...faixa.eventos.map((e) => ({ ...e, tipo: 'evento', largura: 16 + 6 + `${e.curto} ${relogioBrt(e.ms)}`.length * PX_POR_LETRA + 4 })),
  ].map((m) => ({ ...m, pctRotulo: m.pct }));
  const marcasEmLinhas = distribuirEmLinhas(marcas, (m) => (m.largura / util) * 100, 3);
  const linhasMarcas = marcasEmLinhas.length ? Math.max(...marcasEmLinhas.map((m) => m.linha)) + 1 : 1;
  // A seta do próximo evento (fora da janela) fica na ponta direita da 1ª linha; só ganha linha própria se algum evento da janela estiver perto da ponta.
  const setaEmLinhaPropria = Boolean(faixa.proximoFora) && faixa.eventos.some((e) => e.pct > 66);
  const alturaMarcas = linhasMarcas * ALTURA_LINHA_MARCA + 8 + (setaEmLinhaPropria ? ALTURA_LINHA_MARCA : 0);

  return (
    <>
      {titulo}
      <p id={descId} className="ronda-so-leitor">{faixa.resumoTexto}</p>
      <div
        ref={rolagemRef}
        className="vigilia-rolagem"
        role="region"
        aria-label={precisaRolar ? 'Faixa da vigília. Use as setas do teclado para andar para os lados.' : 'Faixa da vigília'}
        aria-describedby={descId}
        tabIndex={precisaRolar ? 0 : undefined}
      >
        <div ref={trilhoRef} className="vigilia-trilho" style={{ minWidth: LARGURA_MINIMA_TRILHO }} aria-hidden="true">
          <div className="vigilia-conteudo">
            <div className="vigilia-passado" aria-hidden="true" />

            {/* Operações abertas e encerradas */}
            <div className="vigilia-faixa-linha" style={{ height: alturaBarras }}>
              {todasBarras.length === 0 && <span className="vigilia-vazio">Nenhuma operação aberta</span>}
              {barrasEmpilhadas.map((b) => {
                const Fim = b.desfecho ? ICONE_DESFECHO[b.desfecho.chave] : null;
                return (
                  <div
                    key={b.id}
                    className="vigilia-barra"
                    data-lado={b.lado}
                    data-estado={b.desfecho ? 'encerrada' : 'aberta'}
                    data-rotulo={b.ladoRotulo === 'dentro' ? 'dentro' : 'fora'}
                    title={tituloDaBarra(b, agoraMs)}
                    style={{ left: b.x0, width: b.x1 - b.x0, top: 2 + b.linha * (ALTURA_BARRA + 4), height: ALTURA_BARRA }}
                  >
                    {b.cortaEsquerda && <span className="vigilia-corte" aria-hidden="true">◂</span>}
                    <Triangulo lado={b.lado === 'venda' ? 'venda' : 'compra'} />
                    <span className={`vigilia-barra-texto${b.ladoRotulo === 'dentro' ? '' : ' vigilia-barra-fora'}`} data-lado-rotulo={b.ladoRotulo}>{b.texto}</span>
                    {b.tp1Pct !== null && b.tp1Pct !== undefined && (
                      <span className="vigilia-tp1" style={{ left: px(b.tp1Pct) - b.x0 - 8 }} title="Alvo 1 realizado">
                        <Check size={11} aria-hidden="true" strokeWidth={3} />
                      </span>
                    )}
                    {Fim && <span className="vigilia-fim" data-desfecho={b.desfecho.chave} aria-hidden="true"><Fim size={13} strokeWidth={3} /></span>}
                  </div>
                );
              })}
            </div>

            {/* Avisos e eventos */}
            <div className="vigilia-faixa-linha" style={{ height: alturaMarcas }}>
              {marcas.length === 0 && (
                <span className="vigilia-vazio">
                  {faixa.agendaDisponivel ? 'Nenhum aviso nem evento nesta janela' : 'Nenhum aviso; agenda dos EUA indisponível'}
                </span>
              )}
              {marcasEmLinhas.map((m) => (m.tipo === 'aviso' ? (
                <div
                  key={`a-${m.id}`}
                  className="vigilia-aviso"
                  data-lado={m.lado}
                  title={`${m.simbolo}: aviso de ${m.lado}${m.timeframe ? ` no gráfico de ${String(m.timeframe).toUpperCase()}` : ''}, ${haQuanto(m.ms, agoraMs)}${m.alta ? ', prioridade alta' : ''}`}
                  style={{ left: `${m.pct}%`, top: 5 + m.linha * ALTURA_LINHA_MARCA }}
                >
                  <Triangulo lado={m.lado} alta={m.alta} />
                  <span className="vigilia-aviso-texto">{m.simbolo}</span>
                </div>
              ) : (
                <div
                  key={`e-${m.id}`}
                  className="vigilia-evento"
                  data-aconfirmar={m.aConfirmar ? 'sim' : 'nao'}
                  data-vira={m.pct > 78 ? 'sim' : 'nao'}
                  title={`${m.titulo} (${m.curto}), ${m.passado ? haQuanto(m.ms, agoraMs) : formatCountdown(m.ms - agoraMs)}`}
                  style={{ left: `${m.pct}%`, top: 5 + m.linha * ALTURA_LINHA_MARCA }}
                >
                  <Losango />
                  <span className="vigilia-aviso-texto">{m.curto} {relogioBrt(m.ms)}</span>
                </div>
              )))}
              {faixa.proximoFora && (
                <div className="vigilia-seta" style={{ top: 4 + (setaEmLinhaPropria ? linhasMarcas * ALTURA_LINHA_MARCA : 0) }} title={`${faixa.proximoFora.titulo}, ${formatCountdown(faixa.proximoFora.ms - agoraMs)}`}>
                  {faixa.proximoFora.curto} {formatCountdown(faixa.proximoFora.ms - agoraMs)}
                  <ChevronRight size={14} aria-hidden="true" />
                </div>
              )}
            </div>

            {/* Régua de horas */}
            <div className="vigilia-regua" aria-hidden="true">
              {marcasEixo.map((m) => (
                <span key={m.ms} className="vigilia-tick" data-dia={m.dia ? 'sim' : 'nao'} style={{ left: `${m.pct}%` }}>
                  <span className="vigilia-tick-texto">{m.rotulo}{m.dia && <span className="vigilia-tick-dia">{m.diaTexto}</span>}</span>
                </span>
              ))}
              {faixa.ultimoScan && (
                <span className="vigilia-scan" style={{ left: `${faixa.ultimoScan.pct}%` }} title={`Último scan ${haQuanto(faixa.ultimoScan.ms, agoraMs)}`} />
              )}
            </div>

            <div className="vigilia-agora" aria-hidden="true">
              <span className="vigilia-agora-selo">Agora {relogioBrt(agoraMs)}</span>
            </div>
          </div>
        </div>
      </div>
      <Legenda />
    </>
  );
}

/** A legenda da faixa (só no computador; no celular a lista em texto faz esse papel). */
function Legenda() {
  return (
    <ul className="vigilia-legenda" aria-hidden="true">
      <li><Triangulo lado="compra" /><Triangulo lado="venda" />Aviso de compra ou de venda</li>
      <li><span className="vigilia-legenda-barra" />Operação aberta ou encerrada</li>
      <li><span className="vigilia-legenda-tp1"><Check size={10} strokeWidth={3} /></span>Alvo 1 realizado</li>
      <li><Losango />Evento dos EUA</li>
      <li><span className="vigilia-legenda-scan" />Último scan</li>
    </ul>
  );
}

/**
 * Versão do celular: sem rolagem e sem texto dentro da trilha. As barras de operação ganham só o nome da moeda numa "calha" à esquerda
 * (3 letras, nunca cortadas); os avisos viram triângulos e os eventos, losangos. O que cada marca é vem escrito, por extenso, na lista abaixo.
 */
function VigiliaCelular({ faixa, agoraMs, marcasEixo, barras, descId }) {
  const marcas = [
    ...faixa.avisos.map((a) => ({ ...a, tipo: 'aviso', largura: 18 })),
    ...faixa.eventos.map((e) => ({ ...e, tipo: 'evento', largura: 18 })),
  ];
  const trilhoRef = useRef(null);
  const larguraTrilho = useLargura(trilhoRef, 330);
  const emLinhas = distribuirEmLinhas(marcas, (m) => (m.largura / Math.max(120, larguraTrilho)) * 100, 3);
  const nLinhasMarcas = emLinhas.length ? Math.max(...emLinhas.map((m) => m.linha)) + 1 : 1;
  const nBarras = Math.max(1, barras.length);
  // A calha com o nome da moeda à esquerda cresce com o maior nome (nunca corta "1000PEPE").
  const gutter = Math.round(Math.max(3, ...barras.map((b) => b.simbolo.length)) * 8.2 + 8);

  return (
    <div className="vigilia-celular" aria-describedby={descId}>
      <div ref={trilhoRef} className="vigilia-c-trilho" aria-hidden="true">
        <div className="vigilia-c-calha" style={{ marginLeft: gutter + 10 }}>
          <div className="vigilia-c-passado" />
          <div className="vigilia-c-lane" style={{ height: nBarras * 22 + 4 }}>
            {barras.length === 0 && <span className="vigilia-vazio vigilia-c-vazio">Nenhuma operação aberta</span>}
            {barras.map((b, i) => {
              const Fim = b.desfecho ? ICONE_DESFECHO[b.desfecho.chave] : null;
              return (
                <div key={b.id} className="vigilia-c-linha-op" style={{ top: 2 + i * 22 }}>
                  <span className="vigilia-c-nome" style={{ left: -(gutter + 6), width: gutter }}>{b.simbolo}</span>
                  <div className="vigilia-c-area">
                    <span
                      className="vigilia-c-barra"
                      data-lado={b.lado}
                      data-estado={b.desfecho ? 'encerrada' : 'aberta'}
                      style={{ left: `${b.dePct}%`, width: `${Math.max(b.atePct - b.dePct, 1.5)}%` }}
                    >
                      {b.tp1Pct !== null && b.tp1Pct !== undefined && (
                        <span className="vigilia-c-tp1" style={{ left: `${((b.tp1Pct - b.dePct) / Math.max(b.atePct - b.dePct, 1.5)) * 100}%` }}><Check size={9} strokeWidth={3} /></span>
                      )}
                      {Fim && <span className="vigilia-fim" data-desfecho={b.desfecho.chave}><Fim size={11} strokeWidth={3} /></span>}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="vigilia-c-lane" style={{ height: nLinhasMarcas * 20 + 8 }}>
            {emLinhas.map((m) => (
              <span key={`${m.tipo}-${m.id}`} className="vigilia-c-marca" style={{ left: `${m.pct}%`, top: 4 + m.linha * 20 }}>
                {m.tipo === 'aviso' ? <Triangulo lado={m.lado} alta={m.alta} /> : <Losango />}
              </span>
            ))}
          </div>
          <div className="vigilia-c-regua">
            {marcasEixo.map((m) => (
              <span key={m.ms} className="vigilia-tick" data-dia={m.dia ? 'sim' : 'nao'} style={{ left: `${m.pct}%` }}>
                <span className="vigilia-tick-texto">{m.rotulo}{m.dia && <span className="vigilia-tick-dia">{m.diaTexto}</span>}</span>
              </span>
            ))}
            {faixa.ultimoScan && <span className="vigilia-scan" style={{ left: `${faixa.ultimoScan.pct}%` }} />}
          </div>
          <div className="vigilia-agora" aria-hidden="true"><span className="vigilia-agora-selo">Agora {relogioBrt(agoraMs)}</span></div>
        </div>
      </div>

      <ul className="vigilia-lista">
        {barras.map((b) => (
          <li key={b.id}>
            <Triangulo lado={b.lado === 'venda' ? 'venda' : 'compra'} />
            <span>
              <strong>{b.simbolo}</strong>, operação de {b.lado}{' '}
              {b.desfecho ? `encerrada ${haQuanto(b.fimMs, agoraMs)} (${b.desfecho.texto})` : `aberta ${haQuanto(b.abertaEm, agoraMs)}`}
              {b.tp1 ? ', alvo 1 realizado' : ''}.
            </span>
          </li>
        ))}
        {faixa.avisos.length > 0 && (
          <li className="vigilia-lista-avisos">
            <span className="vigilia-lista-titulo">Avisos nas últimas 24 h:</span>
            <span className="vigilia-chips">
              {[...faixa.avisos].reverse().map((a) => (
                <span key={a.id} className="vigilia-chip">
                  <Triangulo lado={a.lado} alta={a.alta} />
                  {a.simbolo} {a.lado}, {haQuanto(a.ms, agoraMs)}
                </span>
              ))}
            </span>
          </li>
        )}
        <li className="vigilia-lista-eventos">
          <Losango />
          <span>
            {!faixa.agendaDisponivel && 'Agenda dos EUA indisponível agora.'}
            {faixa.agendaDisponivel && faixa.eventos.length > 0 && faixa.eventos.map((e) => `${e.curto} (${e.titulo}) ${e.passado ? haQuanto(e.ms, agoraMs) : formatCountdown(e.ms - agoraMs)}`).join('; ')}
            {faixa.agendaDisponivel && faixa.eventos.length === 0 && (faixa.proximoFora
              ? `Nenhum evento dos EUA nesta janela; o próximo é ${faixa.proximoFora.curto} (${faixa.proximoFora.titulo}), ${formatCountdown(faixa.proximoFora.ms - agoraMs)}.`
              : 'Nenhum evento dos EUA nesta janela.')}
          </span>
        </li>
      </ul>
    </div>
  );
}
