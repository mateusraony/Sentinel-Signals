import React, { useEffect, useRef, useState } from 'react';
import { rrGeometry, stopPosture } from '@/lib/priceProximity';
import { fmtPreco, rotuloDoStop, distribuirEmLinhas } from './ronda';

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
export function BarraDaOperacao({ op, preco, lente = 'completo' }) {
  const figRef = useRef(null);
  const larguraFig = useLarguraDoElemento(figRef);
  const simples = lente === 'simples';
  const geo = rrGeometry(op, preco);
  if (!geo) return <p className="ronda-nota" ref={figRef}>Sem os níveis completos para desenhar a barra.</p>;
  // Compra: risco à esquerda e alvos à direita. Venda: inverte para manter a mesma leitura (o risco sempre à esquerda).
  const pos = (v) => (geo.isBuy ? v : 100 - v);
  const marcas = [
    { chave: 'stop', rotulo: simples ? 'Proteção' : rotuloDoStop(op), preco: op.current_stop, pct: pos(geo.positions.stop) },
    { chave: 'entrada', rotulo: 'Entrada', preco: op.entry_price, pct: pos(geo.positions.entry) },
    { chave: 'tp1', rotulo: `${simples ? '1ª meta' : 'TP1'}${op.tp1_hit ? ' (saiu)' : ''}`, preco: op.tp1, pct: pos(geo.positions.tp1), feito: op.tp1_hit === true },
    { chave: 'tp2', rotulo: `${simples ? '2ª meta' : 'TP2'}${op.tp2_hit ? ' (saiu)' : ''}`, preco: op.tp2, pct: pos(geo.positions.tp2), feito: op.tp2_hit === true },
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
            <span className="ronda-barra-valor numero">{fmtPreco(m.preco)}</span>
          </span>
        ))}
      </div>
    </figure>
  );
}

