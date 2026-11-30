import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { distribuirEmLinhas, marcasDeHora, relogioBrt, haQuanto, dataHoraBrt } from './ronda';
import { formatCountdown } from '@/lib/marketContextBand';

/**
 * A FAIXA DA VIGÍLIA — o elemento marcante da tela. Uma linha do tempo de 48 horas (24 h para trás, 24 h para a frente),
 * com "agora" no centro. Só desenha dados que o sistema já tem: avisos (triângulos), operações abertas (barras do horário
 * de abertura até agora), eventos da agenda dos EUA (losangos) e o último scan (anel na régua).
 * Cor nunca é a única pista: compra = triângulo para cima, venda = triângulo para baixo, evento = losango, e cada marca
 * traz o nome por escrito. Para quem não enxerga a faixa, `faixa.resumoTexto` diz tudo por extenso.
 */

const LARGURA_MINIMA_TRILHO = 780;
const ALTURA_LINHA_AVISO = 22;
const ALTURA_BARRA = 28;

function useLarguraDoTrilho(ref) {
  const [largura, setLargura] = useState(900);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ler = () => setLargura(Math.max(LARGURA_MINIMA_TRILHO, el.clientWidth));
    ler();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(ler);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return largura;
}

/** @param {{ lado: string, alta?: boolean }} props */
function Triangulo({ lado, alta = false }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="vigilia-marca-svg" data-lado={lado} data-alta={alta ? 'sim' : 'nao'}>
      {lado === 'compra'
        ? <path d="M8 2.5 14 13H2z" />
        : <path d="M8 13.5 2 3h12z" />}
    </svg>
  );
}

function Losango() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="vigilia-marca-svg" data-lado="evento">
      <path d="M8 1.5 14.5 8 8 14.5 1.5 8z" />
    </svg>
  );
}

export default function Vigilia({ faixa, agoraMs, carregando = false, erro = false }) {
  const rolagemRef = useRef(null);
  const trilhoRef = useRef(null);
  const larguraPx = useLarguraDoTrilho(trilhoRef);
  const descId = useId();

  // No celular o trilho é mais largo que a tela: abre já centrado em "agora".
  const jaCentrou = useRef(false);
  useEffect(() => {
    const el = rolagemRef.current;
    if (!el || jaCentrou.current || carregando) return;
    if (el.scrollWidth > el.clientWidth) {
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      jaCentrou.current = true;
    }
  }, [carregando, larguraPx]);

  const titulo = (
    <div className="vigilia-cabeca">
      <h2 className="ronda-secao-titulo">Vigília das 48 horas</h2>
      <p className="ronda-nota">Últimas 24 h à esquerda, próximas 24 h à direita. O traço claro é agora, {relogioBrt(agoraMs)} em Brasília.</p>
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

  const px = (pct) => (pct / 100) * (larguraPx - 44);
  const marcasEixo = marcasDeHora(agoraMs);

  // Avisos: cada marca ocupa o triângulo + o nome da moeda (~64 px) — distribui em linhas para não sobrepor.
  const avisos = distribuirEmLinhas(faixa.avisos, (100 * 64) / (larguraPx - 44), 4);
  const linhasAvisos = avisos.length ? Math.max(...avisos.map((a) => a.linha)) + 1 : 1;
  const eventos = distribuirEmLinhas(faixa.eventos, (100 * 96) / (larguraPx - 44), 2);
  const linhasEventos = eventos.length ? Math.max(...eventos.map((e) => e.linha)) + 1 : 1;
  const linhasBarras = Math.max(1, faixa.barras.length);

  const alturaBarras = linhasBarras * (ALTURA_BARRA + 6) + 8;
  const alturaAvisos = linhasAvisos * ALTURA_LINHA_AVISO + 14;
  const alturaEventos = linhasEventos * ALTURA_LINHA_AVISO + 14 + (faixa.proximoFora ? ALTURA_LINHA_AVISO + 4 : 0);

  return (
    <>
      {titulo}
      <p id={descId} className="ronda-so-leitor">{faixa.resumoTexto}</p>
      <div
        ref={rolagemRef}
        className="vigilia-rolagem"
        role="region"
        aria-label="Faixa da vigília. Use as setas do teclado para andar para os lados."
        aria-describedby={descId}
        tabIndex={0}
      >
        <div ref={trilhoRef} className="vigilia-trilho" style={{ minWidth: LARGURA_MINIMA_TRILHO }} aria-hidden="true">
          <div className="vigilia-conteudo">
            <div className="vigilia-passado" aria-hidden="true" />
            {/* Operações abertas */}
            <div className="vigilia-faixa-linha" style={{ height: alturaBarras }}>
              {faixa.barras.length === 0 && <span className="vigilia-vazio">Nenhuma operação aberta</span>}
              {faixa.barras.map((b, i) => {
                const larguraBarra = px(b.atePct - b.dePct);
                const estreita = larguraBarra < 96;
                return (
                  <div
                    key={b.id}
                    className="vigilia-barra"
                    data-lado={b.lado}
                    title={`${b.simbolo}: operação de ${b.lado} aberta ${haQuanto(b.abertaEm, agoraMs)} (${dataHoraBrt(b.abertaEm)} em Brasília)`}
                    style={{ left: `${b.dePct}%`, width: `${b.atePct - b.dePct}%`, top: 4 + i * (ALTURA_BARRA + 6), height: ALTURA_BARRA }}
                  >
                    <Triangulo lado={b.lado} />
                    {!estreita && (
                      <span className="vigilia-barra-texto">
                        {b.simbolo}, {b.lado}{b.cortaEsquerda ? `, aberta desde ${dataHoraBrt(b.abertaEm)}` : ''}
                      </span>
                    )}
                    {b.cortaEsquerda && <span className="vigilia-corte" aria-hidden="true">◂</span>}
                    {estreita && <span className="vigilia-barra-texto vigilia-barra-fora">{b.simbolo}, {b.lado}</span>}
                  </div>
                );
              })}
            </div>

            {/* Avisos */}
            <div className="vigilia-faixa-linha" style={{ height: alturaAvisos }}>
              {faixa.avisos.length === 0 && <span className="vigilia-vazio">Nenhum aviso nas últimas 24 horas</span>}
              {avisos.map((a) => (
                <div
                  key={a.id}
                  className="vigilia-aviso"
                  data-lado={a.lado}
                  title={`${a.simbolo}: aviso de ${a.lado}${a.timeframe ? ` no gráfico de ${String(a.timeframe).toUpperCase()}` : ''}, ${haQuanto(a.ms, agoraMs)}${a.alta ? ', prioridade alta' : ''}`}
                  style={{ left: `${a.pct}%`, top: 6 + a.linha * ALTURA_LINHA_AVISO }}
                >
                  <Triangulo lado={a.lado} alta={a.alta} />
                  <span className="vigilia-aviso-texto">{a.simbolo}</span>
                </div>
              ))}
            </div>

            {/* Eventos da agenda dos EUA */}
            <div className="vigilia-faixa-linha" style={{ height: alturaEventos }}>
              {faixa.eventos.length === 0 && (
                <span className="vigilia-vazio">
                  {faixa.agendaDisponivel ? 'Nenhum evento dos EUA nesta janela' : 'Agenda dos EUA indisponível agora'}
                </span>
              )}
              {eventos.map((e) => (
                <div
                  key={e.id}
                  className="vigilia-evento"
                  data-aconfirmar={e.aConfirmar ? 'sim' : 'nao'}
                  data-vira={e.pct > 80 ? 'sim' : 'nao'}
                  title={`${e.titulo} (${e.curto}), ${e.passado ? haQuanto(e.ms, agoraMs) : formatCountdown(e.ms - agoraMs)}`}
                  style={{ left: `${e.pct}%`, top: 6 + e.linha * ALTURA_LINHA_AVISO }}
                >
                  <Losango />
                  <span className="vigilia-aviso-texto">{e.curto} {relogioBrt(e.ms)}</span>
                </div>
              ))}
              {faixa.proximoFora && (
                <div className="vigilia-seta" style={{ top: 6 + linhasEventos * ALTURA_LINHA_AVISO }} title={`${faixa.proximoFora.titulo}, ${formatCountdown(faixa.proximoFora.ms - agoraMs)}`}>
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

      <p className="ronda-nota vigilia-curto">{faixa.resumoCurto}</p>
      <ul className="vigilia-legenda" aria-hidden="true">
        <li><Triangulo lado="compra" />Aviso de compra</li>
        <li><Triangulo lado="venda" />Aviso de venda</li>
        <li><span className="vigilia-legenda-barra" />Operação aberta</li>
        <li><Losango />Evento dos EUA</li>
        <li><span className="vigilia-legenda-scan" />Último scan</li>
      </ul>
    </>
  );
}
