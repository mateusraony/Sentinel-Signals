// Contexto de Mercado V2 (item 285, addendum 46) — JANELAS DOS BOLETINS e VARIAÇÃO DE PREÇO COM VELAS FECHADAS.
// Módulo PURO (sem rede, sem relógio global). Usa o fuso America/Sao_Paulo pelo `Intl` (contextTime.mjs), nunca um deslocamento fixo.
//
// Janelas (pedido do proprietário), SEM sobreposição e SEM buraco, cobrindo as 24 h:
//   boletim 07h: 21h do dia anterior → 07h          (10 h)
//   boletim 12h: 07h → 12h                           ( 5 h)
//   boletim 21h: 12h → 21h                           ( 9 h)
// Limites são [início, fim): a vela das 07h pertence à janela seguinte. Cada instante do dia cai em UMA janela só.
//
// Variação da janela = fechamento da última vela FECHADA até o fim da janela contra o fechamento da última vela FECHADA até o início da janela.
// Isto NÃO é a "variação móvel das últimas 24 h" do ticker da exchange (outra janela, que termina agora e se mexe a cada segundo).
// Vela ainda aberta nunca entra. Vela faltando no meio da janela = resumo recusado (nunca "interpola").
import { wallTimeToUtc, BRT_ZONE } from './contextTime.mjs';

export const SLOTS = Object.freeze(['07', '12', '21']);
/** [início, fim] em horário de Brasília; `startPrevDay` = o início é na véspera. */
const SLOT_DEF = Object.freeze({
  '07': { start: '21:00', end: '07:00', startPrevDay: true },
  '12': { start: '07:00', end: '12:00', startPrevDay: false },
  '21': { start: '12:00', end: '21:00', startPrevDay: false },
});
const HOUR_MS = 3_600_000;
const addDays = (dateStr, n) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
// Ida e volta: `2026-02-30` é aceito pelo `Date.parse` (vira 1º de março), então só vale a data que volta igual.
export const isDateStr = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

/**
 * Janela do boletim `slot` ('07' | '12' | '21') do dia `day` (AAAA-MM-DD, em Brasília). Devolve `{ slot, day, startMs, endMs }` ou `null` se a entrada é inválida.
 * Se o horário de parede não existir/for ambíguo (não ocorre em Brasília hoje: sem horário de verão), devolve `null` em vez de chutar.
 */
export function bulletinWindow(slot, day) {
  const def = SLOT_DEF[slot];
  if (!def || !isDateStr(day)) return null;
  const start = wallTimeToUtc(BRT_ZONE, def.startPrevDay ? addDays(day, -1) : day, def.start);
  const end = wallTimeToUtc(BRT_ZONE, day, def.end);
  if (!start || !end || start.ambiguous || end.ambiguous || end.ms <= start.ms) return null;
  return { slot, day, startMs: start.ms, endMs: end.ms };
}

/** O boletim "devido" agora: o último horário de boletim (07h/12h/21h BRT) já passado hoje (ou o de 21h de ontem). Devolve `{ slot, day }`. */
export function latestDueSlot(nowMs) {
  const dayStr = (ms) => {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: BRT_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
    return p; // AAAA-MM-DD
  };
  const today = dayStr(nowMs);
  for (const slot of ['21', '12', '07']) {
    const w = bulletinWindow(slot, today);
    if (w && nowMs >= w.endMs) return { slot, day: today };
  }
  return { slot: '21', day: addDays(today, -1) };
}

/** O fechamento da última vela FECHADA (closeTime < limite) até `boundaryMs`. A vela precisa terminar exatamente em `boundaryMs` ou antes; `null` se não houver. */
function closeAt(candles, boundaryMs, nowMs) {
  let best = null;
  for (const c of candles) {
    if (c.closeTime + 1 > boundaryMs) continue; // esta vela termina depois do limite
    if (c.closeTime >= nowMs) continue; // ainda aberta: nunca entra
    if (!best || c.closeTime > best.closeTime) best = c;
  }
  return best;
}

/**
 * Resumo da janela a partir de velas de 1 h FECHADAS. Exige cobertura COMPLETA (uma vela por hora, sem buraco) e que a janela já tenha terminado.
 * Devolve `{ ok:true, changePct, takerBuyRatio, quoteVolume, candles, startClose, endClose }` ou `{ ok:false, reason }`:
 * 'window_open' (a janela ainda não acabou), 'no_candles', 'gap' (faltou vela), 'misaligned' (as velas não batem com os limites).
 * @param {{openTime:number, closeTime:number, open:number, close:number, quoteVolume:number, takerBuyQuote:number}[]} candles
 */
export function summarizeWindow(candles, window, nowMs) {
  if (!Array.isArray(candles) || !candles.length) return { ok: false, reason: 'no_candles' };
  if (nowMs < window.endMs) return { ok: false, reason: 'window_open' };
  const inside = candles.filter((c) => c.openTime >= window.startMs && c.closeTime + 1 <= window.endMs && c.closeTime < nowMs).sort((a, b) => a.openTime - b.openTime);
  const expected = (window.endMs - window.startMs) / HOUR_MS;
  if (!Number.isInteger(expected)) return { ok: false, reason: 'misaligned' };
  if (!inside.length) return { ok: false, reason: 'no_candles' };
  for (let i = 0; i < inside.length; i += 1) {
    if (inside[i].openTime !== window.startMs + i * HOUR_MS || inside[i].closeTime + 1 !== inside[i].openTime + HOUR_MS) return { ok: false, reason: i === 0 && inside[0].openTime !== window.startMs ? 'misaligned' : 'gap' };
  }
  if (inside.length !== expected) return { ok: false, reason: 'gap' };
  const first = inside[0];
  const last = inside[inside.length - 1];
  // Referência de partida = fechamento da vela imediatamente ANTERIOR à janela (último fechamento até o início). Sem ela, usa a abertura da 1ª vela da janela.
  const prev = closeAt(candles, window.startMs, nowMs);
  const startPrice = prev && prev.closeTime + 1 === window.startMs ? prev.close : first.open;
  const endPrice = last.close;
  const quoteVolume = inside.reduce((s, c) => s + c.quoteVolume, 0);
  const takerBuy = inside.reduce((s, c) => s + c.takerBuyQuote, 0);
  return {
    ok: true,
    changePct: ((endPrice - startPrice) / startPrice) * 100,
    takerBuyRatio: quoteVolume > 0 ? takerBuy / quoteVolume : null,
    quoteVolume,
    candles: inside.length,
    startPrice,
    endPrice,
    startClose: prev && prev.closeTime + 1 === window.startMs ? 'previous_candle_close' : 'first_candle_open',
  };
}

/** Converte o resumo em leituras brutas (`spot_window_*`) para `normalizeRecord`; o horário do evento é o FIM da janela. */
export function windowSummaryReadings(summary, window, coin) {
  if (!summary?.ok) return [];
  const base = { provider: 'binance', subject: coin, instrument: `${coin}USDT`, eventTimeMs: window.endMs - 1, eventTimeKind: 'provider' };
  const out = [{ ...base, metric: 'spot_window_change_pct', value: Math.round(summary.changePct * 10_000) / 10_000 }];
  if (summary.takerBuyRatio !== null) out.push({ ...base, metric: 'spot_window_taker_buy_ratio', value: Math.round(summary.takerBuyRatio * 1e6) / 1e6 });
  out.push({ ...base, metric: 'spot_window_quote_volume', value: Math.round(summary.quoteVolume) });
  return out;
}
