// Contexto V2 (item 285, addendum 46) — governador de consumo: tetos, prioridade, retentativas, Retry-After, disjuntor, bloqueio sem contorno,
// simulação de 30 dias e de carga 10×. Nenhum teste faz requisição real: o `fetch` é falso e o relógio é injetado.
import { describe, it, expect } from 'vitest';
import {
  createGovernor, governedGet, parseRetryAfter, sanitizeUsage, simulateConsumption, backoff,
  MONTHLY_CAP, DAILY_CAP, LOW_PRIORITY_RESERVE, MAX_RETRIES, BREAKER_FAILURES, PROVIDER_LIMITS, emptyUsage,
} from './contextV2Limits.mjs';
import { dailyPlan } from './contextV2Sources.mjs';

const T0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const mkClock = (start = T0) => { const c = { t: start }; c.now = () => c.t; return c; };
const res = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const seq = (...items) => { let i = 0; const calls = []; const f = async (url, init) => { calls.push({ url, init }); const it = items[Math.min(i, items.length - 1)]; i += 1; if (it instanceof Error) throw it; return typeof it === 'function' ? it(init) : it; }; f.calls = calls; return f; };
const noSleep = () => { const waits = []; const f = async (ms) => { waits.push(ms); }; f.waits = waits; return f; };

describe('constantes do orçamento', () => {
  it('teto mensal 1.500; diário 49 (1.500/31 arredondado para cima); reserva e retentativas pequenas e fixas', () => {
    expect(MONTHLY_CAP).toBe(1500);
    expect(DAILY_CAP).toBe(49);
    expect(MAX_RETRIES).toBe(2);
    expect(LOW_PRIORITY_RESERVE).toBeLessThan(DAILY_CAP);
    for (const [, l] of Object.entries(PROVIDER_LIMITS)) expect(l.perDay).toBeLessThanOrEqual(DAILY_CAP);
  });
});

describe('createGovernor', () => {
  it('conta cada tentativa e nega acima do teto por provedor, por dia e por mês', () => {
    const c = mkClock();
    const g = createGovernor({ now: c.now });
    let ok = 0;
    for (let i = 0; i < 50; i += 1) if (g.tryAcquire('alternative_me').ok) ok += 1;
    expect(ok).toBe(PROVIDER_LIMITS.alternative_me.perDay);
    expect(g.tryAcquire('alternative_me')).toEqual({ ok: false, reason: 'provider_cap' });
    expect(g.tryAcquire('provedor_novo')).toEqual({ ok: false, reason: 'provider_unknown' });

    const g2 = createGovernor({ now: c.now, dailyCap: 5 });
    const rs = Array.from({ length: 7 }, () => g2.tryAcquire('okx'));
    expect(rs.filter((r) => r.ok)).toHaveLength(5);
    expect(rs[5]).toEqual({ ok: false, reason: 'daily_cap' });

    const g3 = createGovernor({ now: c.now, monthlyCap: 3 });
    expect([1, 2, 3, 4].map(() => g3.tryAcquire('okx').ok)).toEqual([true, true, true, false]);
    expect(g3.tryAcquire('okx').reason).toBe('monthly_cap');
  });
  it('peso: uma chamada de peso 3 gasta 3 do teto', () => {
    const g = createGovernor({ now: mkClock().now, dailyCap: 10 });
    expect(g.tryAcquire('okx', { weight: 3 }).ok).toBe(true);
    expect(g.usage.monthTotal).toBe(3);
    expect(g.tryAcquire('okx', { weight: 8 }).reason).toBe('daily_cap');
  });
  it('prioridade: a "baixa" é a primeira a ser dispensada (guarda a reserva das retentativas da "alta")', () => {
    const g = createGovernor({ now: mkClock().now, dailyCap: 20, limits: { okx: { perDay: 99, weight: 1 }, fed: { perDay: 99, weight: 1 } } });
    for (let i = 0; i < 20 - LOW_PRIORITY_RESERVE; i += 1) expect(g.tryAcquire('fed', { priority: 'low' }).ok).toBe(true);
    expect(g.tryAcquire('fed', { priority: 'low' }).reason).toBe('low_priority_reserved');
    for (let i = 0; i < LOW_PRIORITY_RESERVE; i += 1) expect(g.tryAcquire('okx', { priority: 'high' }).ok).toBe(true);
    expect(g.tryAcquire('okx', { priority: 'high' }).reason).toBe('daily_cap');
  });
  it('virar o dia zera o contador diário; virar o mês zera o do mês (sem perder o que já foi gasto no mês novo)', () => {
    const c = mkClock(Date.UTC(2026, 11, 31, 10));
    const g = createGovernor({ now: c.now, dailyCap: 2 });
    g.tryAcquire('okx'); g.tryAcquire('okx');
    expect(g.tryAcquire('okx').ok).toBe(false);
    c.t = Date.UTC(2027, 0, 1, 10);
    expect(g.tryAcquire('okx').ok).toBe(true);
    expect(g.usage.month).toBe('2027-01');
    expect(g.usage.monthTotal).toBe(1);
  });
  it('disjuntor: 3 falhas seguidas abrem; sucesso zera; passado o prazo fecha de novo; bloqueio (403/451) abre na hora', () => {
    const c = mkClock();
    const g = createGovernor({ now: c.now });
    for (let i = 0; i < BREAKER_FAILURES - 1; i += 1) g.record('okx', { ok: false });
    expect(g.tryAcquire('okx').ok).toBe(true);
    g.record('okx', { ok: true });
    for (let i = 0; i < BREAKER_FAILURES; i += 1) g.record('okx', { ok: false });
    expect(g.tryAcquire('okx')).toEqual({ ok: false, reason: 'breaker_open' });
    c.t += 7 * 3600_000;
    expect(g.tryAcquire('okx').ok).toBe(true);
    g.record('mempool', { ok: false, blocked: true });
    expect(g.tryAcquire('mempool').reason).toBe('breaker_open');
  });
  it('sanitizeUsage: arquivo com lixo vira ledger vazio (nunca lança, nunca confia)', () => {
    for (const bad of [null, undefined, 'x', 5, [], { days: 'x' }, { monthTotal: -3, days: { '2026-12-01': { total: 'a' } } }]) expect(() => sanitizeUsage(bad)).not.toThrow();
    expect(sanitizeUsage({ monthTotal: -3 }).monthTotal).toBe(0);
    expect(sanitizeUsage({ breakers: { 'x y': { fails: 1, openUntil: 1 } } }).breakers).toEqual({});
    expect(sanitizeUsage({ days: { '2026-12-01': { total: 4, byProvider: { okx: 4, 'a b': 9 } } } }).days['2026-12-01']).toEqual({ total: 4, byProvider: { okx: 4 } });
  });
  it('o ledger persistido continua contando na execução seguinte', () => {
    const c = mkClock();
    const g1 = createGovernor({ now: c.now });
    for (let i = 0; i < 4; i += 1) g1.tryAcquire('okx');
    const g2 = createGovernor({ usage: JSON.parse(JSON.stringify(g1.snapshot())), now: c.now });
    expect(g2.usage.monthTotal).toBe(4);
    expect(g2.usage.days['2026-12-01'].byProvider.okx).toBe(4);
  });
});

describe('governedGet — falhas, retentativas e respeito aos provedores', () => {
  const run = (fetchImpl, extra = {}) => {
    const c = mkClock();
    const g = createGovernor({ now: c.now });
    const sleep = noSleep();
    return governedGet({ governor: g, provider: 'okx', url: 'https://www.okx.com/x', fetchImpl, sleep, random: () => 0, now: c.now, ...extra }).then((r) => ({ r, g, sleep, fetchImpl }));
  };
  it('sucesso: devolve o JSON, 1 tentativa, envia User-Agent próprio e não segue redirecionamento', async () => {
    const f = seq(res(200, { a: 1 }));
    const { r } = await run(f);
    expect(r).toMatchObject({ ok: true, json: { a: 1 }, attempts: 1, error: null });
    expect(f.calls[0].init.headers['User-Agent']).toMatch(/^context-reader\/1\.0/);
    expect(f.calls[0].init.headers['User-Agent']).not.toMatch(/sentinel|github|@/i);
    expect(f.calls[0].init.redirect).toBe('error');
  });
  it('500 uma vez e depois 200: retenta (2 tentativas, as duas contadas no teto)', async () => {
    const { r, g, sleep } = await run(seq(res(500, 'x'), res(200, { a: 1 })));
    expect(r.ok).toBe(true);
    expect(r.attempts).toBe(2);
    expect(g.usage.monthTotal).toBe(2);
    expect(sleep.waits).toEqual([backoff(0, () => 0)]);
  });
  it('falha persistente: no máximo 1 + 2 retentativas e devolve só um CÓDIGO', async () => {
    const f = seq(res(503, 'x'));
    const { r } = await run(f);
    expect(f.calls).toHaveLength(1 + MAX_RETRIES);
    expect(r).toMatchObject({ ok: false, error: 'http_503', attempts: 3 });
  });
  it('429 com Retry-After curto é respeitado; longo demais = desiste sem esperar', async () => {
    const a = await run(seq(res(429, 'x', { 'retry-after': '2' }), res(200, { a: 1 })));
    expect(a.r.ok).toBe(true);
    expect(a.sleep.waits).toEqual([2000]);
    const b = await run(seq(res(429, 'x', { 'retry-after': '3600' })));
    expect(b.r).toMatchObject({ ok: false, error: 'retry_after_too_long', attempts: 1 });
    expect(b.sleep.waits).toEqual([]);
  });
  it('403/451 (bloqueio de IP/geografia): NÃO repete, NÃO contorna e abre o disjuntor', async () => {
    for (const st of [403, 451]) {
      const f = seq(res(st, 'blocked'));
      const { r, g } = await run(f);
      expect(f.calls).toHaveLength(1);
      expect(r).toMatchObject({ ok: false, error: 'blocked' });
      expect(g.tryAcquire('okx').reason).toBe('breaker_open');
    }
  });
  it('4xx comum (404) não é retentado', async () => {
    const f = seq(res(404, 'x'));
    const { r } = await run(f);
    expect(f.calls).toHaveLength(1);
    expect(r.error).toBe('http_404');
  });
  it('HTML no lugar do JSON, JSON incompleto e resposta enorme viram códigos e não são retentados', async () => {
    expect((await run(seq(res(200, '<!DOCTYPE html><html>Access denied</html>')))).r.error).toBe('html');
    expect((await run(seq(res(200, '{"data":[{"a":')))).r.error).toBe('json');
    expect((await run(seq(res(200, `[${'1,'.repeat(300_000)}1]`)))).r.error).toBe('too_large');
  });
  it('rede caída e tempo esgotado: retentam e acabam em código `network`/`timeout`', async () => {
    const down = await run(seq(new Error('ECONNRESET segredo.example')));
    expect(down.r).toMatchObject({ ok: false, error: 'network', attempts: 3 });
    expect(JSON.stringify(down.r)).not.toMatch(/ECONNRESET|segredo/); // nunca devolve a mensagem do erro
    const hang = (init) => new Promise((_, rej) => { init.signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))); });
    const t = await run(seq(hang), { timeoutMs: 5 });
    expect(t.r).toMatchObject({ ok: false, error: 'timeout' });
  });
  it('o governador NEGA a retentativa quando o teto acaba: a conta inclui as retentativas', async () => {
    const c = mkClock();
    const g = createGovernor({ now: c.now, dailyCap: 2 });
    const f = seq(res(500, 'x'));
    const r = await governedGet({ governor: g, provider: 'okx', url: 'https://www.okx.com/x', fetchImpl: f, sleep: noSleep(), random: () => 0, now: c.now });
    expect(f.calls).toHaveLength(2);
    expect(r.error).toBe('denied:daily_cap');
  });
  it('modo texto (RSS): XML começa com "<" e NÃO é tratado como HTML; página HTML é', async () => {
    const ok = await run(seq(res(200, '<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>')), { as: 'text' });
    expect(ok.r).toMatchObject({ ok: true, error: null });
    expect(ok.r.text).toContain('<rss');
    const html = await run(seq(res(200, '<!doctype html><html>captcha</html>')), { as: 'text' });
    expect(html.r.error).toBe('html');
  });
  it('parseRetryAfter: segundos, data HTTP e lixo', () => {
    expect(parseRetryAfter('5')).toBe(5000);
    expect(parseRetryAfter(new Date(1_000_000 + 7000).toUTCString(), 1_000_000)).toBe(7000);
    expect(parseRetryAfter('abc')).toBeNull();
    expect(parseRetryAfter(null)).toBeNull();
  });
});

describe('simulação de consumo: 30 dias e carga 10×', () => {
  const plan = dailyPlan().map((p) => ({ provider: p.provider, priority: p.priority, perDay: p.perDay }));
  // O plano dos coletores (33/dia) + as notícias do Fed (3/dia, prioridade baixa).
  const full = [...plan, { provider: 'fed', priority: 'low', perDay: 3 }];
  const perDay = full.reduce((s, p) => s + p.perDay, 0);

  it('carga prevista, sem falhas: 36/dia × 30 dias = 1.080, tudo executado, nada negado', () => {
    const r = simulateConsumption({ plan: full, days: 30 });
    expect(perDay).toBe(36);
    expect(r.attempted).toBe(1080);
    expect(r.denied).toBe(0);
    expect(r.capViolated).toBe(false);
  });
  it('carga prevista com 30% de falha por tentativa e retentativas: cabe nos tetos (nunca passa de 1.500 no mês nem de 49 no dia)', () => {
    const r = simulateConsumption({ plan: full, days: 31, failureRate: 0.3, seed: 7 });
    expect(r.monthTotal).toBeLessThanOrEqual(MONTHLY_CAP);
    expect(r.perDayMax).toBeLessThanOrEqual(DAILY_CAP);
    expect(r.capViolated).toBe(false);
    // cada consulta prevista ou foi tentada ou foi negada (disjuntor/teto): nada some em silêncio
    expect(r.attempted + r.denied).toBeGreaterThanOrEqual(36 * 31);
    expect(Object.values(r.perProvider).reduce((a, b) => a + b, 0)).toBe(r.attempted);
  });
  it('carga 10× (360/dia): o governador segura nos tetos, e a prioridade baixa (notícias, hashrate) é a que sobra de fora primeiro', () => {
    const r = simulateConsumption({ plan: full, days: 31, multiplier: 10, failureRate: 0.2, seed: 11 });
    expect(r.attempted).toBeLessThanOrEqual(MONTHLY_CAP);
    expect(r.perDayMax).toBeLessThanOrEqual(DAILY_CAP);
    expect(r.capViolated).toBe(false);
    expect(r.denied).toBeGreaterThan(0);
    expect(r.lowDenied).toBeGreaterThan(0);
    expect(r.deniedBy.provider_cap ?? 0 + (r.deniedBy.daily_cap ?? 0)).toBeGreaterThan(0);
  });
  it('provedor fora do ar o mês todo (100% de falha): o disjuntor limita o desperdício (poucas tentativas por dia)', () => {
    const r = simulateConsumption({ plan: [{ provider: 'okx', priority: 'high', perDay: 9 }], days: 30, failureRate: 1, seed: 3 });
    expect(r.attempted).toBeLessThanOrEqual(30 * 4); // 3 falhas abrem o disjuntor; no dia seguinte (6 h de espera) tenta de novo
    expect(r.deniedBy.breaker_open).toBeGreaterThan(0);
  });
  it('a simulação é determinística (mesma semente, mesmo resultado)', () => {
    const a = simulateConsumption({ plan: full, days: 31, multiplier: 3, failureRate: 0.25, seed: 5 });
    const b = simulateConsumption({ plan: full, days: 31, multiplier: 3, failureRate: 0.25, seed: 5 });
    expect(a).toEqual(b);
  });
  it('ledger vazio de partida é o `emptyUsage`', () => {
    expect(emptyUsage()).toEqual({ version: 1, month: null, monthTotal: 0, days: {}, breakers: {} });
  });
});
