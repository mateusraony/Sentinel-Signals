// Contexto de Mercado V2 (docs/known-risks.md item 285, addendum 46; CTX-V2-03…07) — REGISTRO NORMALIZADO.
// Módulo PURO (só `node:crypto`; sem rede, sem relógio global, sem banco). Responde: "o que é UMA leitura de uma fonte e como saber se ela presta?"
//
// Regras que este arquivo trava:
//  - o catálogo de métricas é FECHADO e cada métrica já nasce com mercado e unidade (`METRICS`): não existe "open_interest" genérico, existem
//    `open_interest_contracts`, `open_interest_base` e `open_interest_usd` — contratos, moeda e dólar nunca se misturam;
//  - funding PREVISTO (`funding_rate_current`/`funding_rate_next`) e funding LIQUIDADO (`funding_rate_settled`) são métricas diferentes;
//  - Spot (USDT) e perpétuos (USDT-margined) são mercados diferentes (`market`): a mesma moeda tem registros separados;
//  - "ausente" nunca vira zero: `null`, `''`, `undefined`, texto e NaN são REJEITADOS; o zero verdadeiro é aceito;
//  - horários chegam em segundos, milissegundos ou microssegundos e saem sempre em ISO UTC (`parseEpoch`);
//  - horário do evento, da coleta e de disponibilidade são três campos;
//  - o hash do conteúdo NÃO inclui o horário da coleta (mesma leitura coletada duas vezes = mesmo hash = não é novidade).
// Nada daqui toca motor, scanner, banco ou Telegram (tripwire: scripts/contextIsolationTripwire.test.js).
import { createHash } from 'node:crypto';

export const V2_VERSION = 1;

/** Mercados fechados. `global` = números do mercado todo (dominância); `news` não entra aqui (notícia não é leitura numérica). */
export const MARKETS = Object.freeze(['spot', 'perp', 'onchain', 'defi', 'sentiment', 'global']);

/** Estados gravados. "desatualizado" (stale) NÃO é gravado: é calculado na leitura pela idade (`ageOf`). */
export const VALIDITIES = Object.freeze(['valid', 'quarantined']);

/**
 * Catálogo FECHADO de métricas: mercado + unidade são parte da identidade da métrica.
 * `kind`: 'level' (foto do momento), 'window' (resumo de uma janela de boletim).
 */
export const METRICS = Object.freeze({
  // Spot (Binance, USDT) — resumos de janela calculados de velas FECHADAS (scripts/contextV2Windows.mjs); a vela crua não é guardada.
  spot_window_change_pct: { market: 'spot', unit: 'percent', kind: 'window' },
  spot_window_taker_buy_ratio: { market: 'spot', unit: 'ratio', kind: 'window' },
  spot_window_quote_volume: { market: 'spot', unit: 'usdt', kind: 'window' },
  // Perpétuos (OKX, USDT-margined). Previsto × liquidado: métricas separadas.
  funding_rate_current: { market: 'perp', unit: 'fraction', kind: 'level' }, // taxa do período corrente, ainda NÃO liquidada
  funding_rate_next: { market: 'perp', unit: 'fraction', kind: 'level' }, // taxa PREVISTA do próximo período (pode ser ausente)
  funding_rate_settled: { market: 'perp', unit: 'fraction', kind: 'level' }, // taxa efetivamente liquidada (histórico)
  open_interest_contracts: { market: 'perp', unit: 'contracts', kind: 'level' },
  open_interest_base: { market: 'perp', unit: 'base_coin', kind: 'level' },
  open_interest_usd: { market: 'perp', unit: 'usd', kind: 'level' },
  // Sentimento
  fear_greed_index: { market: 'sentiment', unit: 'index_0_100', kind: 'level' },
  // Mercado global (condicionado à licença: ver contextV2Sources — desligado por padrão)
  btc_dominance_pct: { market: 'global', unit: 'percent', kind: 'level' },
  // On-chain Bitcoin (mempool.space)
  btc_fee_fastest_sat_vb: { market: 'onchain', unit: 'sat_per_vb', kind: 'level' },
  btc_fee_half_hour_sat_vb: { market: 'onchain', unit: 'sat_per_vb', kind: 'level' },
  btc_fee_hour_sat_vb: { market: 'onchain', unit: 'sat_per_vb', kind: 'level' },
  btc_hashrate_hps: { market: 'onchain', unit: 'hash_per_s', kind: 'level' },
  btc_difficulty: { market: 'onchain', unit: 'difficulty', kind: 'level' },
  // DeFi (DefiLlama): TVL NÃO é fluxo de corretora e taxa de rede NÃO é previsão de preço (texto do boletim repete isso).
  tvl_usd: { market: 'defi', unit: 'usd', kind: 'level' },
});

export const METRIC_IDS = Object.freeze(Object.keys(METRICS));

/** Chaves públicas do registro, na ordem de gravação. Qualquer outra chave é recusada por `assertPublicRecord`. */
export const RECORD_KEYS = Object.freeze([
  'v', 'provider', 'metric', 'subject', 'instrument', 'market', 'unit', 'value',
  'eventTime', 'eventTimeKind', 'collectedAt', 'availableAt', 'validity', 'hash',
]);

const SAFE_TOKEN = /^[A-Za-z0-9][A-Za-z0-9_.\-]{0,47}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
/** 2009-01-03 (bloco gênesis do Bitcoin): nada anterior a isto é horário de mercado cripto. */
const MIN_EPOCH_MS = Date.UTC(2009, 0, 3);
/** Tolerância de relógio: horário do evento até 5 min no futuro é aceito (relógios diferentes); além disso é recusado. */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

export class RecordError extends Error {
  constructor(code) {
    super(code);
    this.name = 'RecordError';
    this.code = code;
  }
}

/**
 * Converte um horário de época (segundos, milissegundos ou microssegundos) em milissegundos.
 * `unit`: 's' | 'ms' | 'us' | 'auto'. O padrão 'auto' decide pelo TAMANHO do número (<= 11 dígitos = s; 12–14 = ms; 15–17 = µs) —
 * a Binance Spot publica microssegundos nos arquivos de 2025 em diante, o REST pode divergir (docs/claude/opentape-contexto-v2-2026-12-20.md §3).
 * Quando a fonte diz a unidade, passe a unidade: o 'auto' é só rede de segurança. Nunca lança por entrada ruim: devolve `null`.
 */
export function parseEpoch(value, unit = 'auto', nowMs = Date.now()) {
  let n;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^\d{1,17}$/.test(value.trim())) n = Number(value.trim());
  else return null;
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return null;
  let u = unit;
  if (u === 'auto') {
    const digits = String(n).length;
    if (digits <= 11) u = 's';
    else if (digits <= 14) u = 'ms';
    else if (digits <= 17) u = 'us';
    else return null;
  }
  let ms;
  if (u === 's') ms = n * 1000;
  else if (u === 'ms') ms = n;
  else if (u === 'us') ms = Math.floor(n / 1000);
  else return null;
  if (ms < MIN_EPOCH_MS || ms > nowMs + FUTURE_TOLERANCE_MS) return null;
  return ms;
}

/**
 * Número válido de uma fonte: finito; texto numérico decimal aceito; `null`/`''`/`undefined`/texto livre/NaN/Infinity viram `null` (AUSENTE).
 * O zero é um valor válido (funding 0, TVL 0 de uma rede nova): só "vazio" é ausência.
 */
export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const iso = (ms) => new Date(ms).toISOString();

/** Hash do CONTEÚDO (identidade da leitura): não inclui coleta nem disponibilidade, de propósito (deduplicação). 32 hex. */
export function contentHash(r) {
  const canon = JSON.stringify([r.provider, r.metric, r.subject, r.instrument ?? null, r.market, r.unit, r.value, r.eventTime]);
  return createHash('sha256').update(canon).digest('hex').slice(0, 32);
}

/** Chave canônica da SÉRIE (sem valor nem horário): serve para achar a última leitura e para detectar conflito. */
export const seriesKey = (r) => [r.provider, r.metric, r.subject, r.instrument ?? '-', r.market].join('|');

/**
 * Normaliza uma leitura bruta. Devolve o registro pronto ou lança `RecordError(code)`.
 * @param {{provider:string, metric:string, subject:string, instrument?:string, value:unknown, eventTimeMs:number, eventTimeKind?:'provider'|'collection'}} raw
 * @param {{collectedAtMs:number}} ctx
 */
export function normalizeRecord(raw, { collectedAtMs }) {
  if (!raw || typeof raw !== 'object') throw new RecordError('record_shape');
  const def = METRICS[raw.metric];
  if (!def) throw new RecordError('metric_unknown');
  if (!SAFE_TOKEN.test(String(raw.provider ?? ''))) throw new RecordError('provider_invalid');
  if (!SAFE_TOKEN.test(String(raw.subject ?? ''))) throw new RecordError('subject_invalid');
  if (raw.instrument != null && !SAFE_TOKEN.test(String(raw.instrument))) throw new RecordError('instrument_invalid');
  const value = parseNumber(raw.value);
  if (value === null) throw new RecordError('value_missing');
  if (value < 0 && !/^(funding_rate_|spot_window_change_pct)/.test(raw.metric)) throw new RecordError('value_negative');
  if (def.unit === 'index_0_100' && (value < 0 || value > 100)) throw new RecordError('value_out_of_range');
  if (def.unit === 'ratio' && (value < 0 || value > 1)) throw new RecordError('value_out_of_range');
  if (def.unit === 'fraction' && Math.abs(value) > 0.1) throw new RecordError('value_out_of_range'); // funding de 10% por período = unidade errada (provável % no lugar de fração)
  if (!Number.isFinite(raw.eventTimeMs) || raw.eventTimeMs < MIN_EPOCH_MS || raw.eventTimeMs > collectedAtMs + FUTURE_TOLERANCE_MS) throw new RecordError('event_time_invalid');
  const kind = raw.eventTimeKind === 'collection' ? 'collection' : 'provider';
  const record = {
    v: V2_VERSION,
    provider: String(raw.provider),
    metric: raw.metric,
    subject: String(raw.subject),
    instrument: raw.instrument == null ? null : String(raw.instrument),
    market: def.market,
    unit: def.unit,
    value,
    eventTime: iso(raw.eventTimeMs),
    eventTimeKind: kind,
    collectedAt: iso(collectedAtMs),
    // `availableAt`: quando passamos a SABER disso (o que vale para "só usar o que já era conhecido"). Hoje = coleta; fica separado
    // do evento para o laboratório (CTX-V2-11…13) nunca usar uma leitura antes de ela existir para nós.
    availableAt: iso(Math.max(collectedAtMs, raw.eventTimeMs)),
    validity: 'valid',
    hash: '',
  };
  record.hash = contentHash(record);
  return record;
}

/** Idade da leitura em ms (a partir do horário do evento; para eventTimeKind 'collection' vale a coleta). Nunca negativa. */
export function ageOf(record, nowMs) {
  const base = Date.parse(record.eventTimeKind === 'collection' ? record.collectedAt : record.eventTime);
  return Math.max(0, nowMs - base);
}

/** Registro público: lista FECHADA de chaves, sem URL, sem chave de API, sem e-mail, valores finitos. Lança Error com o motivo (nunca o conteúdo). */
export function assertPublicRecord(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('registro V2 inválido');
  const keys = Object.keys(r);
  for (const k of keys) if (!RECORD_KEYS.includes(k)) throw new Error(`registro V2: campo fora da lista fechada (${k.slice(0, 20)})`);
  for (const k of RECORD_KEYS) if (!(k in r)) throw new Error(`registro V2: falta o campo ${k}`);
  if (r.v !== V2_VERSION) throw new Error('registro V2: versão desconhecida');
  const def = METRICS[r.metric];
  if (!def || def.market !== r.market || def.unit !== r.unit) throw new Error('registro V2: métrica, mercado e unidade não batem com o catálogo');
  for (const k of ['provider', 'subject']) if (!SAFE_TOKEN.test(String(r[k]))) throw new Error(`registro V2: ${k} fora do formato`);
  if (r.instrument !== null && !SAFE_TOKEN.test(String(r.instrument))) throw new Error('registro V2: instrumento fora do formato');
  if (typeof r.value !== 'number' || !Number.isFinite(r.value)) throw new Error('registro V2: valor não finito');
  for (const k of ['eventTime', 'collectedAt', 'availableAt']) if (!ISO_UTC.test(String(r[k]))) throw new Error(`registro V2: ${k} não é ISO UTC`);
  if (!VALIDITIES.includes(r.validity)) throw new Error('registro V2: estado de validade desconhecido');
  if (!['provider', 'collection'].includes(r.eventTimeKind)) throw new Error('registro V2: tipo de horário desconhecido');
  if (!/^[0-9a-f]{32}$/.test(r.hash)) throw new Error('registro V2: hash fora do formato');
  if (r.hash !== contentHash(r)) throw new Error('registro V2: hash não confere com o conteúdo');
  return r;
}
