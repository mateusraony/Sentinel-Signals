// Contexto V2 (item 285, addendum 46) — janelas dos boletins (07h/12h/21h BRT) e variação por velas FECHADAS (nunca "24 h móveis").
import { describe, it, expect } from 'vitest';
import { bulletinWindow, latestDueSlot, summarizeWindow, windowSummaryReadings, SLOTS, isDateStr } from './contextV2Windows.mjs';

const H = 3_600_000;
const DAY = '2026-12-20';
// Brasília = UTC-3 (sem horário de verão): 07h BRT = 10:00Z, 12h = 15:00Z, 21h = 00:00Z, 21h da véspera = 00:00Z do dia.
const utc = (d, h) => Date.UTC(...d.split('-').map((x, i) => (i === 1 ? Number(x) - 1 : Number(x))), h);
const candle = (openMs, close, over = {}) => ({ openTime: openMs, closeTime: openMs + H - 1, open: close - 1, close, quoteVolume: 1000, takerBuyQuote: 600, ...over });
const hourly = (fromMs, toMs, closeOf = (i) => 100 + i) => { const out = []; for (let t = fromMs, i = 0; t < toMs; t += H, i += 1) out.push(candle(t, closeOf(i))); return out; };

describe('janelas dos boletins', () => {
  it('07h = 21h da véspera → 07h (10 h); 12h = 07h → 12h (5 h); 21h = 12h → 21h (9 h)', () => {
    const w07 = bulletinWindow('07', DAY); const w12 = bulletinWindow('12', DAY); const w21 = bulletinWindow('21', DAY);
    expect((w07.endMs - w07.startMs) / H).toBe(10);
    expect((w12.endMs - w12.startMs) / H).toBe(5);
    expect((w21.endMs - w21.startMs) / H).toBe(9);
    expect(w07.endMs).toBe(utc(DAY, 10));
    expect(w12.endMs).toBe(utc(DAY, 15));
    expect(w21.endMs).toBe(utc('2026-12-21', 0));
  });
  it('sem sobreposição e sem buraco: o fim de uma é o início da seguinte e as 3 cobrem 24 h', () => {
    const [a, b, c] = SLOTS.map((s) => bulletinWindow(s, DAY));
    expect(a.endMs).toBe(b.startMs);
    expect(b.endMs).toBe(c.startMs);
    expect((c.endMs - a.startMs) / H).toBe(24);
    // e o 07h do dia seguinte começa onde o 21h termina
    expect(bulletinWindow('07', '2026-12-21').startMs).toBe(c.endMs);
  });
  it('vira de mês e de ano sem errar', () => {
    const w = bulletinWindow('07', '2027-01-01');
    expect(w.startMs).toBe(Date.UTC(2027, 0, 1, 0));
    expect(bulletinWindow('07', '2026-03-01').startMs).toBe(Date.UTC(2026, 2, 1, 0));
  });
  it('entrada inválida devolve null', () => {
    for (const [s, d] of [['08', DAY], ['07', '2026-13-01'], ['07', 'ontem'], ['07', null], [undefined, DAY]]) expect(bulletinWindow(s, d)).toBeNull();
    expect(isDateStr('2026-02-30')).toBe(false);
  });
  it('latestDueSlot: o último horário já passado', () => {
    expect(latestDueSlot(utc(DAY, 10) + 5 * 60_000)).toEqual({ slot: '07', day: DAY }); // 07:05 BRT
    expect(latestDueSlot(utc(DAY, 15) + 5 * 60_000)).toEqual({ slot: '12', day: DAY });
    expect(latestDueSlot(utc('2026-12-21', 0) + 5 * 60_000)).toEqual({ slot: '21', day: DAY }); // 21:05 BRT = 00:05Z do dia seguinte
    expect(latestDueSlot(utc(DAY, 8))).toEqual({ slot: '21', day: '2026-12-19' }); // 05h BRT: ainda vale o das 21h de ontem
  });
});

describe('summarizeWindow: velas fechadas, cobertura completa', () => {
  const w = bulletinWindow('12', DAY); // 07h → 12h BRT, 5 velas
  const now = w.endMs + 10 * 60_000;
  const full = hourly(w.startMs - 2 * H, w.endMs); // 2 velas antes + 5 dentro

  it('calcula variação close-a-close usando o fechamento da vela imediatamente anterior à janela', () => {
    const r = summarizeWindow(full, w, now);
    expect(r.ok).toBe(true);
    expect(r.candles).toBe(5);
    expect(r.startClose).toBe('previous_candle_close');
    const prevClose = full.find((c) => c.closeTime + 1 === w.startMs).close;
    const lastClose = full[full.length - 1].close;
    expect(r.changePct).toBeCloseTo(((lastClose - prevClose) / prevClose) * 100, 10);
    expect(r.takerBuyRatio).toBeCloseTo(0.6, 10);
    expect(r.quoteVolume).toBe(5000);
  });
  it('sem a vela anterior usa a abertura da 1ª vela, e diz isso', () => {
    const r = summarizeWindow(hourly(w.startMs, w.endMs), w, now);
    expect(r.ok).toBe(true);
    expect(r.startClose).toBe('first_candle_open');
  });
  it('NÃO é a variação móvel de 24 h: velas fora da janela não mudam o resultado', () => {
    const a = summarizeWindow(full, w, now);
    const extra = [...hourly(w.startMs - 30 * H, w.startMs - 2 * H, () => 9999), ...full];
    expect(summarizeWindow(extra, w, now).changePct).toBe(a.changePct);
  });
  it('vela ainda ABERTA nunca entra (janela já acabou mas a última vela fechou depois de "agora")', () => {
    const r = summarizeWindow(full, w, w.endMs - 1);
    expect(r).toEqual({ ok: false, reason: 'window_open' });
  });
  it('vela faltando no meio = recusa (nunca interpola)', () => {
    const gap = full.filter((c) => c.openTime !== w.startMs + 2 * H);
    expect(summarizeWindow(gap, w, now)).toEqual({ ok: false, reason: 'gap' });
  });
  it('sem velas, ou só velas de outra janela', () => {
    expect(summarizeWindow([], w, now).reason).toBe('no_candles');
    expect(summarizeWindow(null, w, now).reason).toBe('no_candles');
    expect(summarizeWindow(hourly(w.startMs - 10 * H, w.startMs - 5 * H), w, now).reason).toBe('no_candles');
  });
  it('a 1ª vela da janela começando depois do início = desalinhada', () => {
    expect(summarizeWindow(hourly(w.startMs + H, w.endMs), w, now).reason).toBe('misaligned');
  });
  it('a vela das 12h (abre no fim da janela) pertence à janela SEGUINTE', () => {
    const withNext = [...full, candle(w.endMs, 5000)];
    expect(summarizeWindow(withNext, w, now + 2 * H)).toEqual(summarizeWindow(full, w, now + 2 * H));
  });
  it('janela de 10 h (21h→07h) exige as 10 velas', () => {
    const w07 = bulletinWindow('07', DAY);
    const n = w07.endMs + H;
    expect(summarizeWindow(hourly(w07.startMs, w07.endMs), w07, n).candles).toBe(10);
    expect(summarizeWindow(hourly(w07.startMs, w07.endMs - H), w07, n).ok).toBe(false);
  });
  it('volume zero não gera razão (null), nunca 0/0', () => {
    const zero = hourly(w.startMs, w.endMs).map((c) => ({ ...c, quoteVolume: 0, takerBuyQuote: 0 }));
    expect(summarizeWindow(zero, w, now).takerBuyRatio).toBeNull();
  });
  it('windowSummaryReadings: 3 leituras, evento = fim da janela; recusa vira lista vazia', () => {
    const r = windowSummaryReadings(summarizeWindow(full, w, now), w, 'BTC');
    expect(r.map((x) => x.metric)).toEqual(['spot_window_change_pct', 'spot_window_taker_buy_ratio', 'spot_window_quote_volume']);
    expect(new Set(r.map((x) => x.eventTimeMs))).toEqual(new Set([w.endMs - 1]));
    expect(windowSummaryReadings({ ok: false, reason: 'gap' }, w, 'BTC')).toEqual([]);
  });
});
