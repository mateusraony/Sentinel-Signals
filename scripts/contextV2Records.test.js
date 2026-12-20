// Contexto V2 (item 285, addendum 46) — registro normalizado: horários (s/ms/µs), zero válido × ausente, unidades, hash, trava pública.
import { describe, it, expect } from 'vitest';
import {
  parseEpoch, parseNumber, normalizeRecord, assertPublicRecord, contentHash, seriesKey, ageOf, METRICS, RECORD_KEYS, RecordError,
} from './contextV2Records.mjs';

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const T = Date.UTC(2026, 11, 20, 10, 0, 0);
const raw = (over = {}) => ({ provider: 'okx', metric: 'funding_rate_current', subject: 'BTC', instrument: 'BTC-USDT-SWAP', value: 0.0001, eventTimeMs: T, ...over });
const norm = (over, collected = NOW) => normalizeRecord(raw(over), { collectedAtMs: collected });
const code = (fn) => { try { fn(); return null; } catch (e) { return e.code ?? e.message; } };

describe('parseEpoch: segundos, milissegundos e microssegundos', () => {
  const ms = T;
  it('o mesmo instante em s, ms e µs dá o mesmo resultado (dica explícita)', () => {
    expect(parseEpoch(ms / 1000, 's', NOW)).toBe(ms);
    expect(parseEpoch(ms, 'ms', NOW)).toBe(ms);
    expect(parseEpoch(ms * 1000, 'us', NOW)).toBe(ms);
  });
  it('"auto" decide pelo tamanho do número (e aceita texto numérico, como a OKX e a Binance enviam)', () => {
    expect(parseEpoch(String(ms / 1000), 'auto', NOW)).toBe(ms);
    expect(parseEpoch(String(ms), 'auto', NOW)).toBe(ms);
    expect(parseEpoch(String(ms * 1000), 'auto', NOW)).toBe(ms);
  });
  it('a unidade ERRADA é pega pelo intervalo válido, não vira data absurda', () => {
    expect(parseEpoch(ms, 's', NOW)).toBeNull(); // ms lido como s = ano 58000
    expect(parseEpoch(ms / 1000, 'ms', NOW)).toBeNull(); // s lido como ms = 1970
    expect(parseEpoch(ms * 1000, 'ms', NOW)).toBeNull(); // µs lido como ms = futuro distante
  });
  it('recusa negativo, fracionário, texto livre, vazio, nulo e futuro além da tolerância', () => {
    for (const bad of [-1, 1.5, 'abc', '', null, undefined, NaN, Infinity, {}, [], '12e3']) expect(parseEpoch(bad, 'auto', NOW), String(bad)).toBeNull();
    expect(parseEpoch(NOW + 60 * 60 * 1000, 'ms', NOW)).toBeNull();
    expect(parseEpoch(NOW + 60 * 1000, 'ms', NOW)).toBe(NOW + 60 * 1000); // dentro dos 5 min de tolerância de relógio
    expect(parseEpoch(0, 's', NOW)).toBeNull(); // 1970 não é mercado cripto
  });
});

describe('parseNumber / zero válido × ausente', () => {
  it('zero verdadeiro é aceito; vazio, nulo, texto livre e NaN são AUSENTES (null), nunca 0', () => {
    expect(parseNumber(0)).toBe(0);
    expect(parseNumber('0')).toBe(0);
    expect(parseNumber('0.0000')).toBe(0);
    expect(parseNumber(-0.0001)).toBe(-0.0001);
    for (const bad of ['', '  ', null, undefined, 'n/a', 'NaN', 'Infinity', NaN, Infinity, {}, [], true]) expect(parseNumber(bad), String(bad)).toBeNull();
  });
  it('um registro com funding 0 é válido; sem valor é recusado', () => {
    expect(norm({ value: 0 }).value).toBe(0);
    for (const bad of [null, undefined, '', 'abc', NaN]) expect(code(() => norm({ value: bad })), String(bad)).toBe('value_missing');
  });
});

describe('normalizeRecord', () => {
  it('preenche mercado e unidade a partir do catálogo e separa evento, coleta e disponibilidade', () => {
    const r = norm({});
    expect(r).toMatchObject({ v: 1, provider: 'okx', metric: 'funding_rate_current', subject: 'BTC', instrument: 'BTC-USDT-SWAP', market: 'perp', unit: 'fraction', eventTimeKind: 'provider', validity: 'valid' });
    expect(r.eventTime).toBe('2026-12-20T10:00:00.000Z');
    expect(r.collectedAt).toBe('2026-12-20T12:00:00.000Z');
    expect(r.availableAt).toBe('2026-12-20T12:00:00.000Z');
    expect(Object.keys(r)).toEqual([...RECORD_KEYS]);
    expect(() => assertPublicRecord(r)).not.toThrow();
  });
  it('mercado/unidade vêm SÓ do catálogo: quem tenta impor outro é ignorado', () => {
    const r = normalizeRecord({ ...raw(), market: 'spot', unit: 'usd' }, { collectedAtMs: NOW });
    expect(r.market).toBe('perp');
    expect(r.unit).toBe('fraction');
  });
  it('métrica fora do catálogo, provedor/ativo inseguro e horário inválido são recusados', () => {
    expect(code(() => norm({ metric: 'open_interest' }))).toBe('metric_unknown'); // genérico não existe: tem de dizer a unidade
    expect(code(() => norm({ provider: 'okx/../x' }))).toBe('provider_invalid');
    expect(code(() => norm({ subject: 'BTC USDT' }))).toBe('subject_invalid');
    expect(code(() => norm({ subject: 'https://x.com' }))).toBe('subject_invalid');
    expect(code(() => norm({ eventTimeMs: NOW + 3_600_000 }))).toBe('event_time_invalid');
    expect(code(() => norm({ eventTimeMs: null }))).toBe('event_time_invalid');
    expect(code(() => norm({ eventTimeMs: 1000 }))).toBe('event_time_invalid');
  });
  it('funding em % no lugar de fração (unidade errada) é recusado; negativo vale só onde faz sentido', () => {
    expect(code(() => norm({ value: 0.5 }))).toBe('value_out_of_range'); // 0,5 = 50% por período: é "0,5%" mal convertido
    expect(norm({ value: -0.0003 }).value).toBe(-0.0003); // funding negativo é normal
    expect(code(() => norm({ metric: 'open_interest_usd', value: -5 }))).toBe('value_negative');
    expect(code(() => norm({ metric: 'fear_greed_index', subject: 'CRYPTO', instrument: null, provider: 'alternative_me', value: 101 }))).toBe('value_out_of_range');
    expect(norm({ metric: 'fear_greed_index', subject: 'CRYPTO', instrument: null, provider: 'alternative_me', value: 0 }).value).toBe(0); // zero válido
    expect(code(() => norm({ metric: 'spot_window_taker_buy_ratio', provider: 'binance', value: 1.2 }))).toBe('value_out_of_range');
  });
});

describe('unidades e mercados nunca se misturam', () => {
  it('open interest em contratos, moeda e dólar são 3 métricas com 3 unidades e 3 hashes', () => {
    const base = { provider: 'okx', subject: 'BTC', instrument: 'BTC-USDT-SWAP' };
    const c = norm({ ...base, metric: 'open_interest_contracts', value: 100 });
    const b = norm({ ...base, metric: 'open_interest_base', value: 100 });
    const u = norm({ ...base, metric: 'open_interest_usd', value: 100 });
    expect([c.unit, b.unit, u.unit]).toEqual(['contracts', 'base_coin', 'usd']);
    expect(new Set([c.hash, b.hash, u.hash]).size).toBe(3);
    expect(new Set([seriesKey(c), seriesKey(b), seriesKey(u)]).size).toBe(3);
  });
  it('funding previsto e liquidado são métricas distintas, com a mesma unidade e séries distintas', () => {
    const cur = norm({ metric: 'funding_rate_current', value: 0.0001 });
    const set = norm({ metric: 'funding_rate_settled', value: 0.0001 });
    expect(cur.unit).toBe(set.unit);
    expect(seriesKey(cur)).not.toBe(seriesKey(set));
    expect(cur.hash).not.toBe(set.hash);
  });
  it('Spot (Binance, USDT) e perpétuo (OKX, USDT-margined) da mesma moeda ficam em séries separadas', () => {
    const spot = norm({ provider: 'binance', metric: 'spot_window_change_pct', instrument: 'BTCUSDT', value: 1.2 });
    const perp = norm({ metric: 'funding_rate_current' });
    expect(spot.market).toBe('spot');
    expect(perp.market).toBe('perp');
    expect(seriesKey(spot)).not.toBe(seriesKey(perp));
  });
  it('todo registro do catálogo tem mercado e unidade fechados e nenhum nome é "genérico"', () => {
    for (const [id, def] of Object.entries(METRICS)) {
      expect(def.market, id).toBeTruthy();
      expect(def.unit, id).toBeTruthy();
    }
    expect(Object.keys(METRICS)).not.toContain('open_interest');
    expect(Object.keys(METRICS)).not.toContain('funding_rate');
  });
});

describe('hash e idade', () => {
  it('o hash NÃO depende do horário da coleta (mesma leitura coletada 2x = mesmo hash = não é novidade)', () => {
    const a = norm({}, NOW);
    const b = norm({}, NOW + 2 * 3_600_000);
    expect(a.hash).toBe(b.hash);
    expect(a.collectedAt).not.toBe(b.collectedAt);
  });
  it('o hash muda com o valor e com o horário do evento', () => {
    const a = norm({});
    expect(norm({ value: 0.0002 }).hash).not.toBe(a.hash);
    expect(norm({ eventTimeMs: T - 8 * 3_600_000 }).hash).not.toBe(a.hash);
    expect(contentHash(a)).toBe(a.hash);
  });
  it('idade nunca é negativa; leitura "da coleta" envelhece pela coleta', () => {
    const r = norm({});
    expect(ageOf(r, NOW)).toBe(2 * 3_600_000);
    expect(ageOf(r, T - 1000)).toBe(0);
    const c = norm({ eventTimeKind: 'collection', eventTimeMs: NOW }, NOW);
    expect(ageOf(c, NOW + 1000)).toBe(1000);
  });
});

describe('assertPublicRecord: lista fechada, sem segredo, sem URL', () => {
  const good = () => norm({});
  it('aceita o registro bom e recusa campo extra, falta de campo e adulteração', () => {
    expect(() => assertPublicRecord(good())).not.toThrow();
    expect(() => assertPublicRecord({ ...good(), url: 'https://x' })).toThrow(/fora da lista fechada/);
    expect(() => assertPublicRecord({ ...good(), apiKey: 'abc' })).toThrow(/fora da lista fechada/);
    const { hash, ...semHash } = good();
    void hash;
    expect(() => assertPublicRecord(semHash)).toThrow(/falta o campo/);
    expect(() => assertPublicRecord({ ...good(), value: 9 })).toThrow(/hash não confere/); // valor adulterado depois de gravar
    expect(() => assertPublicRecord({ ...good(), unit: 'usd' })).toThrow(/catálogo/);
    expect(() => assertPublicRecord({ ...good(), validity: 'ok' })).toThrow(/validade/);
    expect(() => assertPublicRecord({ ...good(), value: NaN })).toThrow(/não finito/);
    expect(() => assertPublicRecord({ ...good(), eventTime: '2026-12-20' })).toThrow(/ISO UTC/);
  });
  it('texto com cara de URL, e-mail ou chave não passa pelos campos de texto (provider/subject/instrument)', () => {
    for (const bad of ['https://api.x.com/?key=abc', 'a@b.com', 'key=abc123', 'a b', '']) {
      expect(code(() => norm({ subject: bad })), bad).toBe('subject_invalid');
      expect(code(() => norm({ instrument: bad })), bad).toBe('instrument_invalid');
      expect(code(() => norm({ provider: bad })), bad).toBe('provider_invalid');
    }
  });
  it('o erro de recusa é um código e nunca devolve o conteúdo recusado', () => {
    try { norm({ subject: 'https://segredo.example/?token=ABC' }); } catch (e) { expect(e).toBeInstanceOf(RecordError); expect(String(e.message)).not.toMatch(/segredo|token|ABC/); }
  });
});
