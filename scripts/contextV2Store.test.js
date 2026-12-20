// Contexto V2 (item 285, addendum 46) — armazenamento: dedup, quarentena, segmentação mensal, retenção, as-of, e o registro de envio (3 estados).
import { describe, it, expect } from 'vitest';
import { normalizeRecord } from './contextV2Records.mjs';
import {
  emptyMonth, parseMonth, appendRecords, groupByMonth, serializeMonth, pruneMonths, latestBySeries, monthOf, recordsFile, RECORDS_MAX_PER_MONTH, QUARANTINE_MAX,
  emptySent, parseSent, canSend, reserveSend, confirmSent, failSend, serializeSent, sentKey, SENT_KEEP,
} from './contextV2Store.mjs';

const T = Date.UTC(2026, 11, 20, 10, 0, 0);
const COLLECT = T + 60_000;
const rec = (over = {}, collected = COLLECT) => normalizeRecord({ provider: 'okx', metric: 'funding_rate_current', subject: 'BTC', instrument: 'BTC-USDT-SWAP', value: 0.0001, eventTimeMs: T, ...over }, { collectedAtMs: collected });

describe('appendRecords', () => {
  it('acrescenta, e a MESMA leitura de novo é duplicata (sem mudança = sem commit)', () => {
    const m = emptyMonth('2026-12');
    const a = appendRecords(m, [rec()]);
    expect(a).toMatchObject({ added: 1, duplicates: 0, changed: true });
    const b = appendRecords(a.month, [rec({}, COLLECT + 999)]); // coletada de novo, mesmo conteúdo
    expect(b).toMatchObject({ added: 0, duplicates: 1, changed: false });
    expect(serializeMonth(b.month)).toBe(serializeMonth(a.month));
  });
  it('mesma série e horário com valor DIFERENTE vai para a quarentena; o 1º valor fica', () => {
    const a = appendRecords(emptyMonth('2026-12'), [rec()]);
    const b = appendRecords(a.month, [rec({ value: 0.0002 })]);
    expect(b).toMatchObject({ added: 0, quarantined: 1, changed: true });
    expect(b.month.records).toHaveLength(1);
    expect(b.month.records[0].value).toBe(0.0001);
    expect(b.month.quarantine[0]).toMatchObject({ value: 0.0002, validity: 'quarantined' });
    // o conflito repetido não cresce a quarentena
    expect(appendRecords(b.month, [rec({ value: 0.0002 })]).quarantined).toBe(0);
  });
  it('mercados diferentes NUNCA colidem (perpétuo OKX × spot Binance, mesmo horário)', () => {
    const spot = rec({ provider: 'binance', metric: 'spot_window_quote_volume', instrument: 'BTCUSDT', value: 5 });
    const open = rec({ metric: 'open_interest_usd', value: 5 });
    const r = appendRecords(emptyMonth('2026-12'), [spot, open]);
    expect(r.added).toBe(2);
    expect(r.quarantined).toBe(0);
  });
  it('leitura de outro mês é recusada (o chamador agrupa por mês); registro fora da trava pública também', () => {
    const jan = rec({ eventTimeMs: Date.UTC(2026, 10, 30, 23) });
    const r = appendRecords(emptyMonth('2026-12'), [jan, { ...rec(), url: 'https://x' }, { ...rec(), apiKey: 'segredo' }, null]);
    expect(r.added).toBe(0);
    expect(r.rejected).toBe(4);
  });
  it('determinismo: a ordem de entrada não muda o arquivo, byte a byte', () => {
    const rs = [rec({ subject: 'ETH', instrument: 'ETH-USDT-SWAP' }), rec(), rec({ subject: 'SOL', instrument: 'SOL-USDT-SWAP' }), rec({ eventTimeMs: T - H8 })];
    const a = serializeMonth(appendRecords(emptyMonth('2026-12'), rs).month);
    const b = serializeMonth(appendRecords(emptyMonth('2026-12'), [...rs].reverse()).month);
    expect(a).toBe(b);
  });
  it('teto de crescimento: passar do máximo mensal lança (proteção contra crescimento descontrolado)', () => {
    const many = Array.from({ length: RECORDS_MAX_PER_MONTH + 1 }, (_, i) => rec({ value: 0.00001 + i * 1e-9, eventTimeMs: T - i * 1000 }));
    expect(() => appendRecords(emptyMonth('2026-12'), many)).toThrow(/teto/);
  });
  it('a quarentena tem teto próprio', () => {
    let m = appendRecords(emptyMonth('2026-12'), [rec()]).month;
    for (let i = 0; i < QUARANTINE_MAX + 20; i += 1) m = appendRecords(m, [rec({ value: 0.0002 + i * 1e-8 })]).month;
    expect(m.quarantine.length).toBeLessThanOrEqual(QUARANTINE_MAX);
  });
});
const H8 = 8 * 3_600_000;

describe('arquivo do mês', () => {
  it('ida e volta: serializa e lê de volta igual', () => {
    const m = appendRecords(emptyMonth('2026-12'), [rec(), rec({ subject: 'ETH', instrument: 'ETH-USDT-SWAP' })]).month;
    const back = parseMonth(JSON.parse(serializeMonth(m)), '2026-12');
    expect(back.dropped).toBe(0);
    expect(back.month).toEqual(m);
  });
  it('arquivo estranho vira mês vazio e nunca lança; registro adulterado é descartado e contado', () => {
    for (const bad of [null, 'x', 5, [], {}, { version: 99, month: '2026-12' }, { version: 1, month: '2025-01', records: [] }]) expect(() => parseMonth(bad, '2026-12')).not.toThrow();
    expect(parseMonth({ version: 99, month: '2026-12' }, '2026-12').month.records).toEqual([]);
    const m = appendRecords(emptyMonth('2026-12'), [rec()]).month;
    const evil = JSON.parse(serializeMonth(m));
    evil.records.push({ ...evil.records[0], token: 'segredo' });
    const r = parseMonth(evil, '2026-12');
    expect(r.dropped).toBe(1);
    expect(r.month.records).toHaveLength(1);
  });
  it('nome do arquivo e agrupamento por mês', () => {
    expect(recordsFile('2026-12')).toBe('records-2026-12.json');
    const g = groupByMonth([rec(), rec({ eventTimeMs: Date.UTC(2026, 10, 30, 12) })]);
    expect([...g.keys()].sort()).toEqual(['2026-11', '2026-12']);
    expect(monthOf(T)).toBe('2026-12');
  });
  it('retenção: mantém os 13 meses mais recentes e remove só os mais velhos', () => {
    const months = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-12'];
    expect(pruneMonths(months, T)).toEqual(['2025-10', '2025-11']); // corte = 2026-12 menos 12 meses = 2025-12
    expect(pruneMonths(['lixo', '../x', '2025-01'], T)).toEqual(['2025-01']); // nome inesperado nunca vira caminho a apagar
  });
});

describe('latestBySeries: "as-of" e validade', () => {
  it('usa só o que já era conhecido (availableAt ≤ as-of) e pega o evento mais recente da série', () => {
    const a = rec({ eventTimeMs: T - H8, value: 0.0001 });
    const b = rec({ eventTimeMs: T, value: 0.0003 });
    const asOf = COLLECT + 1000;
    expect([...latestBySeries([a, b], asOf).values()][0].record.value).toBe(0.0003);
    expect([...latestBySeries([a, b], T - 1).values()]).toHaveLength(0); // antes de existir para nós: nada
  });
  it('marca velha (stale) sem esconder nem inventar, e ignora quarentena', () => {
    const a = rec();
    const q = { ...rec({ value: 0.0009 }), validity: 'quarantined' };
    const r = [...latestBySeries([a, q], T + 20 * 3_600_000, () => 8 * 3_600_000).values()][0];
    expect(r.record.value).toBe(0.0001);
    expect(r.stale).toBe(true);
    expect(r.ageMs).toBe(20 * 3_600_000);
  });
});

describe('registro de envio dos boletins (3 estados)', () => {
  const K = sentKey('2026-12-20', '07');
  it('sem registro pode enviar; reservar grava pending; confirmar vira sent; depois não envia mais', () => {
    let s = emptySent();
    expect(canSend(s, K)).toEqual({ ok: true, reason: null });
    s = reserveSend(s, K, T, 'abcdef0123456789');
    expect(s.items[K]).toMatchObject({ state: 'pending', hash: 'abcdef0123456789' });
    expect(canSend(s, K)).toEqual({ ok: false, reason: 'uncertain_pending' });
    s = confirmSent(s, K, T + 1000);
    expect(s.items[K].state).toBe('sent');
    expect(canSend(s, K)).toEqual({ ok: false, reason: 'already_sent' });
    expect(() => reserveSend(s, K, T, null)).toThrow();
  });
  it('queda entre a reserva e a confirmação: continua pending = estado incerto, NUNCA reenvia sozinho', () => {
    const s = reserveSend(emptySent(), K, T, null);
    const reloaded = parseSent(JSON.parse(serializeSent(s)));
    expect(canSend(reloaded, K).ok).toBe(false);
    expect(() => reserveSend(reloaded, K, T + 5000, null)).toThrow(/uncertain_pending/);
  });
  it('falha COMPROVADA vira failed e permite nova tentativa', () => {
    let s = reserveSend(emptySent(), K, T, null);
    s = failSend(s, K, T + 10);
    expect(canSend(s, K)).toEqual({ ok: true, reason: 'retry_after_failure' });
    s = reserveSend(s, K, T + 20, null);
    expect(s.items[K].state).toBe('pending');
  });
  it('não confirma nem falha o que nunca foi reservado', () => {
    expect(() => confirmSent(emptySent(), K, T)).toThrow();
    expect(() => failSend(emptySent(), K, T)).toThrow();
  });
  it('chave fora do formato é recusada e arquivo adulterado é filtrado (lista fechada de campos)', () => {
    expect(() => reserveSend(emptySent(), 'BOL-x', T, null)).toThrow();
    const dirty = parseSent({ version: 1, items: { [K]: { state: 'sent', at: '2026-12-20T10:00:00.000Z', chatId: '123', hash: 'zz' }, 'qualquer': { state: 'sent', at: '2026-12-20T10:00:00.000Z' } } });
    expect(dirty.items).toEqual({ [K]: { state: 'sent', at: '2026-12-20T10:00:00.000Z' } });
    for (const bad of [null, 'x', { version: 2 }, { version: 1, items: 5 }]) expect(parseSent(bad)).toEqual(emptySent());
  });
  it('o registro tem teto de itens (descarta os mais antigos)', () => {
    let s = emptySent();
    for (let i = 0; i < SENT_KEEP + 30; i += 1) {
      const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
      s = reserveSend(s, sentKey(d, '07'), T, null);
    }
    expect(Object.keys(s.items)).toHaveLength(SENT_KEEP);
    expect(s.items[sentKey('2026-01-01', '07')]).toBeUndefined();
  });
});
