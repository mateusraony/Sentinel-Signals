// Contexto de Mercado V2 (item 285, addendum 46) — GOVERNADOR DE CONSUMO.
// Tudo que o Contexto V2 pede à internet passa por aqui. Faz cinco coisas, todas testáveis sem rede:
//  1. TETO MENSAL e DIÁRIO de requisições (contando tentativas e retentativas, não só pedidos): `MONTHLY_CAP` = 1.500 (proposta do proprietário);
//  2. TETO por provedor e PESO por chamada (requisição ponderada);
//  3. retentativas LIMITADAS (`MAX_RETRIES`), com espera crescente, respeitando `Retry-After` (e desistindo se a espera for longa demais);
//  4. DISJUNTOR (circuit breaker) por provedor: falhas seguidas abrem o disjuntor e o provedor não é chamado de novo até o prazo;
//  5. nunca contornar bloqueio: 403/451 (geografia/IP) NÃO é repetido e abre o disjuntor na hora — o projeto aceita a limitação (known-risks item 4).
// Prioridade: a chamada de prioridade 'low' (notícia, hashrate) é a primeira a ser dispensada quando o dia aperta; a 'high' (funding, OI, velas) guarda reserva.
// O ledger (`usage`) é um objeto JSON pequeno que o chamador grava (v2/usage.json na branch pública): só contagens por dia e estado dos disjuntores.

export const MONTHLY_CAP = 1500;
export const DAYS_FOR_DAILY_CAP = 31;
/** Teto diário: 1.500 / 31 = 48,4 → 49. Sem isto um dia ruim (muitas retentativas) comeria o mês inteiro. */
export const DAILY_CAP = Math.ceil(MONTHLY_CAP / DAYS_FOR_DAILY_CAP);
/** Reserva do dia para retentativas das chamadas 'high': 'low' só passa enquanto sobrar mais que isto. */
export const LOW_PRIORITY_RESERVE = 8;
export const MAX_RETRIES = 2;
export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_RETRY_AFTER_MS = 10_000;
export const MAX_RESPONSE_CHARS = 512 * 1024;
export const BREAKER_FAILURES = 3;
export const BREAKER_COOLDOWN_MS = 6 * 60 * 60 * 1000;
// Identificador GENÉRICO de propósito: não leva nome de pessoa, de projeto nem e-mail (as requisições vão a serviços de terceiros).
export const USER_AGENT = 'context-reader/1.0 (read-only public data)';

/**
 * Limites por provedor. `perDay` é NOSSO teto (fração do limite do provedor, quando ele publica um); `weight` é o peso padrão de uma chamada.
 * Os limites publicados pelos provedores variam e mudam: os números abaixo são tetos internos conservadores, não a cota oficial.
 */
export const PROVIDER_LIMITS = Object.freeze({
  okx: { perDay: 30, weight: 1 },
  binance: { perDay: 12, weight: 1 },
  alternative_me: { perDay: 3, weight: 1 },
  mempool: { perDay: 10, weight: 1 },
  defillama: { perDay: 4, weight: 1 },
  coinpaprika: { perDay: 4, weight: 1 },
  fed: { perDay: 6, weight: 1 },
  sec: { perDay: 6, weight: 1 },
});

export const emptyUsage = () => ({ version: 1, month: null, monthTotal: 0, days: {}, breakers: {} });

const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
const monthKey = (ms) => new Date(ms).toISOString().slice(0, 7);

/** Sanitiza o ledger lido do disco: formato inesperado = ledger vazio (nunca lança, nunca confia no arquivo). */
export function sanitizeUsage(raw) {
  const out = emptyUsage();
  if (!raw || typeof raw !== 'object') return out;
  if (typeof raw.month === 'string' && /^\d{4}-\d{2}$/.test(raw.month)) out.month = raw.month;
  if (Number.isInteger(raw.monthTotal) && raw.monthTotal >= 0) out.monthTotal = raw.monthTotal;
  if (raw.days && typeof raw.days === 'object') {
    for (const [d, v] of Object.entries(raw.days).slice(-40)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !v || typeof v !== 'object') continue;
      const total = Number.isInteger(v.total) && v.total >= 0 ? v.total : 0;
      const byProvider = {};
      for (const [p, n] of Object.entries(v.byProvider ?? {})) if (/^[a-z_]{2,20}$/.test(p) && Number.isInteger(n) && n >= 0) byProvider[p] = n;
      out.days[d] = { total, byProvider };
    }
  }
  if (raw.breakers && typeof raw.breakers === 'object') {
    for (const [p, b] of Object.entries(raw.breakers)) {
      if (!/^[a-z_]{2,20}$/.test(p) || !b || typeof b !== 'object') continue;
      out.breakers[p] = { fails: Number.isInteger(b.fails) && b.fails >= 0 ? b.fails : 0, openUntil: Number.isFinite(b.openUntil) ? b.openUntil : 0 };
    }
  }
  return out;
}

/**
 * Governador. `usage` é mutado (o chamador grava depois). Mês novo zera o total do mês; dias antigos (> 40) são podados.
 * @param {{ usage?: object, limits?: object, monthlyCap?: number, dailyCap?: number, now?: () => number }} opts
 */
export function createGovernor({ usage = emptyUsage(), limits = PROVIDER_LIMITS, monthlyCap = MONTHLY_CAP, dailyCap = DAILY_CAP, now = Date.now } = {}) {
  const state = sanitizeUsage(usage);
  const rollMonth = () => {
    const m = monthKey(now());
    if (state.month !== m) {
      state.month = m;
      state.monthTotal = 0;
      // O total do mês recomeça, mas o dia corrente pode já ter contagem de outra execução: reconta pelo ledger dos dias do MÊS.
      state.monthTotal = Object.entries(state.days).filter(([d]) => d.startsWith(m)).reduce((s, [, v]) => s + v.total, 0);
    }
    const keys = Object.keys(state.days).sort();
    while (keys.length > 40) delete state.days[keys.shift()];
  };
  const today = () => {
    rollMonth();
    const d = dayKey(now());
    if (!state.days[d]) state.days[d] = { total: 0, byProvider: {} };
    return state.days[d];
  };

  /** Pede licença para UMA tentativa. Se negar, o motivo é um código curto (nunca texto livre). */
  function tryAcquire(provider, { weight, priority = 'high' } = {}) {
    const lim = limits[provider];
    if (!lim) return { ok: false, reason: 'provider_unknown' };
    const w = Math.max(1, Math.floor(weight ?? lim.weight ?? 1));
    const day = today();
    const b = state.breakers[provider];
    if (b && b.openUntil > now()) return { ok: false, reason: 'breaker_open' };
    if (state.monthTotal + w > monthlyCap) return { ok: false, reason: 'monthly_cap' };
    if (day.total + w > dailyCap) return { ok: false, reason: 'daily_cap' };
    if ((day.byProvider[provider] ?? 0) + w > lim.perDay) return { ok: false, reason: 'provider_cap' };
    if (priority === 'low' && day.total + w > dailyCap - LOW_PRIORITY_RESERVE) return { ok: false, reason: 'low_priority_reserved' };
    day.total += w;
    day.byProvider[provider] = (day.byProvider[provider] ?? 0) + w;
    state.monthTotal += w;
    return { ok: true };
  }

  /** Registra o resultado de uma tentativa. `blocked` (403/451) abre o disjuntor na hora; falhas seguidas abrem após `BREAKER_FAILURES`. */
  function record(provider, { ok, blocked = false }) {
    const b = state.breakers[provider] ?? { fails: 0, openUntil: 0 };
    if (ok) {
      b.fails = 0;
      b.openUntil = 0;
    } else {
      b.fails += 1;
      if (blocked || b.fails >= BREAKER_FAILURES) b.openUntil = now() + BREAKER_COOLDOWN_MS;
    }
    state.breakers[provider] = b;
  }

  return { tryAcquire, record, usage: state, snapshot: () => JSON.parse(JSON.stringify(state)) };
}

const sleepDefault = (ms) => new Promise((r) => setTimeout(r, ms));

/** `Retry-After`: segundos inteiros ou data HTTP. Devolve ms, ou `null` se ausente/ilegível. */
export function parseRetryAfter(value, nowMs = Date.now()) {
  if (value == null) return null;
  const s = String(value).trim();
  if (/^\d{1,6}$/.test(s)) return Number(s) * 1000;
  const t = Date.parse(s);
  return Number.isFinite(t) ? Math.max(0, t - nowMs) : null;
}

const isRetryableStatus = (st) => st === 429 || st === 408 || (st >= 500 && st <= 599);

/**
 * GET governado (JSON por padrão; `as: 'text'` para RSS/XML, que devolve `text`). Nunca lança. Devolve `{ ok, status, json, text?, error, attempts }`:
 *  - `error` é um CÓDIGO: 'denied:<motivo>' (governador negou), 'blocked' (403/451, não repete), 'http_<n>', 'timeout', 'network', 'too_large', 'html', 'json',
 *    'retry_after_too_long'. Nunca a URL, o corpo nem a mensagem do erro (o log do Actions é público).
 *  - cada tentativa (inclusive a retentativa) passa por `governor.tryAcquire`.
 * @param {{ governor: ReturnType<typeof createGovernor>, provider: string, url: string, priority?: 'high'|'low', weight?: number,
 *   fetchImpl?: typeof fetch, sleep?: (ms:number)=>Promise<void>, random?: ()=>number, now?: ()=>number, headers?: object, timeoutMs?: number, maxRetries?: number }} p
 */
export async function governedGet({ governor, provider, url, priority = 'high', weight, fetchImpl = globalThis.fetch, sleep = sleepDefault, random = Math.random, now = Date.now, headers = {}, timeoutMs = REQUEST_TIMEOUT_MS, maxRetries = MAX_RETRIES, as = 'json' }) {
  let attempts = 0;
  let lastError = 'network';
  let lastStatus = 0;
  for (let i = 0; i <= Math.min(maxRetries, MAX_RETRIES); i += 1) {
    const lic = governor.tryAcquire(provider, { weight, priority });
    if (!lic.ok) return { ok: false, status: lastStatus, json: null, error: `denied:${lic.reason}`, attempts };
    attempts += 1;
    let res;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: as === 'text' ? 'application/rss+xml, application/atom+xml, application/xml, text/xml' : 'application/json', ...headers }, signal: ctl.signal, redirect: 'error' });
    } catch (err) {
      clearTimeout(timer);
      lastError = err?.name === 'AbortError' ? 'timeout' : 'network';
      governor.record(provider, { ok: false });
      if (i < maxRetries) await sleep(backoff(i, random));
      continue;
    }
    lastStatus = res.status;
    if (res.status === 403 || res.status === 451) {
      clearTimeout(timer);
      governor.record(provider, { ok: false, blocked: true });
      return { ok: false, status: res.status, json: null, error: 'blocked', attempts }; // bloqueio de IP/geografia: não repete, não contorna
    }
    if (!res.ok) {
      clearTimeout(timer);
      governor.record(provider, { ok: false });
      lastError = `http_${res.status}`;
      if (!isRetryableStatus(res.status) || i >= maxRetries) break;
      const ra = parseRetryAfter(res.headers?.get?.('retry-after'), now());
      if (ra !== null && ra > MAX_RETRY_AFTER_MS) return { ok: false, status: res.status, json: null, error: 'retry_after_too_long', attempts };
      await sleep(ra ?? backoff(i, random));
      continue;
    }
    let text;
    try {
      text = await res.text();
    } catch (err) {
      clearTimeout(timer);
      lastError = err?.name === 'AbortError' ? 'timeout' : 'network';
      governor.record(provider, { ok: false });
      if (i < maxRetries) await sleep(backoff(i, random));
      continue;
    }
    clearTimeout(timer);
    if (text.length > MAX_RESPONSE_CHARS) { governor.record(provider, { ok: false }); return { ok: false, status: res.status, json: null, error: 'too_large', attempts }; }
    // Página HTML (erro, bloqueio, captcha) no lugar do que se pediu. No modo texto (RSS/XML) só o HTML de verdade conta: o próprio XML começa com `<`.
    const looksHtml = as === 'text' ? /^\s*(?:<!doctype\s+html|<html)/i.test(text) : /^\s*</.test(text);
    if (looksHtml) { governor.record(provider, { ok: false }); return { ok: false, status: res.status, json: null, error: 'html', attempts }; }
    if (as === 'text') { governor.record(provider, { ok: true }); return { ok: true, status: res.status, json: null, text, error: null, attempts }; }
    try {
      const json = JSON.parse(text);
      governor.record(provider, { ok: true });
      return { ok: true, status: res.status, json, error: null, attempts };
    } catch {
      governor.record(provider, { ok: false });
      return { ok: false, status: res.status, json: null, error: 'json', attempts };
    }
  }
  return { ok: false, status: lastStatus, json: null, error: lastError, attempts };
}

/** Espera crescente com folga aleatória (jitter): 500 ms, 1.500 ms... + até 250 ms. */
export const backoff = (i, random = Math.random) => 500 * (3 ** i) + Math.floor(random() * 250);

/**
 * SIMULAÇÃO de consumo (sem rede): passa o plano diário pelo governador REAL com falhas sorteadas (gerador determinístico).
 * `plan`: lista de `{ provider, priority, perDay }`. `failureRate`: chance de CADA tentativa falhar (com retentativa até MAX_RETRIES).
 * `multiplier`: carga (10 = dez vezes o previsto). Devolve o que foi tentado, o que o teto barrou e se algum teto foi violado.
 */
export function simulateConsumption({ plan, days = 30, multiplier = 1, failureRate = 0, seed = 1, startMs = Date.UTC(2026, 11, 1), monthlyCap = MONTHLY_CAP, dailyCap = DAILY_CAP }) {
  let s = seed >>> 0;
  const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
  let clock = startMs;
  const governor = createGovernor({ monthlyCap, dailyCap, now: () => clock });
  const out = { days, multiplier, attempted: 0, denied: 0, deniedBy: {}, perDayMax: 0, perProvider: {}, monthTotal: 0, lowDenied: 0, highDenied: 0 };
  for (let d = 0; d < days; d += 1) {
    clock = startMs + d * 86_400_000 + 3_600_000;
    for (const item of plan) {
      const calls = Math.round(item.perDay * multiplier);
      for (let c = 0; c < calls; c += 1) {
        for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
          const lic = governor.tryAcquire(item.provider, { priority: item.priority });
          if (!lic.ok) {
            out.denied += 1;
            out.deniedBy[lic.reason] = (out.deniedBy[lic.reason] ?? 0) + 1;
            if (item.priority === 'low') out.lowDenied += 1; else out.highDenied += 1;
            break;
          }
          out.attempted += 1;
          out.perProvider[item.provider] = (out.perProvider[item.provider] ?? 0) + 1;
          const failed = rand() < failureRate;
          governor.record(item.provider, { ok: !failed });
          if (!failed) break;
        }
      }
    }
    const total = governor.usage.days[new Date(clock).toISOString().slice(0, 10)]?.total ?? 0;
    out.perDayMax = Math.max(out.perDayMax, total);
  }
  out.monthTotal = governor.usage.monthTotal;
  out.capViolated = out.monthTotal > monthlyCap || out.perDayMax > dailyCap;
  return out;
}
