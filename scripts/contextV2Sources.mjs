// Contexto de Mercado V2 (item 285, addendum 46) — CATÁLOGO DE FONTES e PARSERS ESTRITOS.
// Módulo PURO: monta URLs e converte a resposta JSON de cada provedor em leituras brutas (`{ metric, subject, instrument, value, eventTimeMs, eventTimeKind }`).
// Sem rede aqui (quem busca é contextV2Limits.governedGetJson) e sem relógio global.
//
// FORMATOS: os parsers seguem a DOCUMENTAÇÃO pública de cada provedor. Os testes usam respostas SINTÉTICAS montadas a partir dessa documentação (nunca
// uma resposta real copiada: payload de terceiro não vai para o repositório público). A prova contra a resposta REAL é a execução do workflow
// `context-v2.yml` (modo simulação, manual) — enquanto ela não rodar, a fonte consta como "formato conforme a documentação, NÃO validada ao vivo".
//
// Parser rigoroso: HTML no lugar de JSON, JSON incompleto, campo ausente, texto no lugar de número e mudança de formato LANÇAM `SourceError(código)`.
// Nunca devolvem zero no lugar de "ausente" (parseNumber devolve null e o campo é descartado/recusado).
import { parseEpoch, parseNumber } from './contextV2Records.mjs';

export class SourceError extends Error {
  constructor(code) {
    super(code);
    this.name = 'SourceError';
    this.code = code;
  }
}

/** Moedas acompanhadas inicialmente (proposta do proprietário; o universo NÃO fica limitado a isto: é só a lista inicial). */
export const DEFAULT_COINS = Object.freeze(['BTC', 'ETH', 'SOL']);

const COIN = /^[A-Z0-9]{2,10}$/;
const needCoin = (c) => { if (!COIN.test(c)) throw new SourceError('coin_invalid'); return c; };

/** Perpétuo linear USDT-margined da OKX para a moeda (ex.: BTC → BTC-USDT-SWAP). */
export const okxSwap = (coin) => `${needCoin(coin)}-USDT-SWAP`;
/** Par Spot da Binance (USDT). NÃO é o mesmo mercado do perpétuo da OKX. */
export const binanceSpot = (coin) => `${needCoin(coin)}USDT`;

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

function okxData(json) {
  if (!isObj(json) || typeof json.code !== 'string') throw new SourceError('schema');
  if (json.code !== '0') throw new SourceError('api_error'); // nunca repassa `msg`
  if (!Array.isArray(json.data) || json.data.length === 0) throw new SourceError('empty');
  return json.data;
}

// ---------------------------------------------------------------- OKX — funding
/**
 * GET /api/v5/public/funding-rate?instId=BTC-USDT-SWAP — `fundingRate` = taxa do período CORRENTE (ainda não liquidada);
 * `nextFundingRate` = PREVISÃO do período seguinte (a OKX pode devolver '' — é ausência, não zero). `fundingTime` (ms) = quando o período corrente liquida.
 * Previsto ≠ liquidado: o liquidado vem do histórico (`parseOkxFundingHistory`).
 */
export function parseOkxFundingRate(json, { coin }) {
  const [d] = okxData(json);
  if (!isObj(d) || d.instId !== okxSwap(coin)) throw new SourceError('schema');
  const out = [];
  const cur = parseNumber(d.fundingRate);
  if (cur === null) throw new SourceError('schema');
  // O horário do evento é o da FOTO (campo `ts` quando existe); sem ele, a leitura vale como "da coleta".
  const ts = parseEpoch(d.ts, 'ms');
  const kind = ts === null ? 'collection' : 'provider';
  out.push({ metric: 'funding_rate_current', subject: coin, instrument: d.instId, value: cur, eventTimeMs: ts, eventTimeKind: kind });
  const nxt = parseNumber(d.nextFundingRate);
  if (nxt !== null) out.push({ metric: 'funding_rate_next', subject: coin, instrument: d.instId, value: nxt, eventTimeMs: ts, eventTimeKind: kind });
  return out;
}

/** GET /api/v5/public/funding-rate-history?instId=...&limit=1 — `realizedRate` é a taxa EFETIVAMENTE liquidada em `fundingTime`. Sem `realizedRate` não há liquidado. */
export function parseOkxFundingHistory(json, { coin }) {
  const [d] = okxData(json);
  if (!isObj(d) || d.instId !== okxSwap(coin)) throw new SourceError('schema');
  const real = parseNumber(d.realizedRate);
  const t = parseEpoch(d.fundingTime, 'ms');
  if (real === null || t === null) throw new SourceError('schema');
  return [{ metric: 'funding_rate_settled', subject: coin, instrument: d.instId, value: real, eventTimeMs: t, eventTimeKind: 'provider' }];
}

// ---------------------------------------------------------------- OKX — open interest
/**
 * GET /api/v5/public/open-interest?instType=SWAP&instId=BTC-USDT-SWAP — `oi` = CONTRATOS, `oiCcy` = moeda-base (ex.: BTC), `oiUsd` = dólares.
 * Três unidades diferentes → três métricas diferentes. Falta de qualquer uma das três = mudança de formato (recusa tudo: leitura parcial confunde).
 */
export function parseOkxOpenInterest(json, { coin }) {
  const [d] = okxData(json);
  if (!isObj(d) || d.instId !== okxSwap(coin)) throw new SourceError('schema');
  const c = parseNumber(d.oi);
  const b = parseNumber(d.oiCcy);
  const u = parseNumber(d.oiUsd);
  const t = parseEpoch(d.ts, 'ms');
  if (c === null || b === null || u === null || t === null) throw new SourceError('schema');
  const base = { subject: coin, instrument: d.instId, eventTimeMs: t, eventTimeKind: 'provider' };
  return [
    { ...base, metric: 'open_interest_contracts', value: c },
    { ...base, metric: 'open_interest_base', value: b },
    { ...base, metric: 'open_interest_usd', value: u },
  ];
}

// ---------------------------------------------------------------- Binance Spot — velas
/**
 * GET /api/v3/klines?symbol=BTCUSDT&interval=1h&limit=N (Spot, USDT). Cada linha: [openTime ms, open, high, low, close, volume, closeTime ms,
 * quoteVolume, trades, takerBuyBase, takerBuyQuote, ignore]. Devolve velas normalizadas (números) — a vela crua NÃO é guardada;
 * `contextV2Windows.summarizeWindow` cria o resumo de janela com velas FECHADAS.
 */
export function parseBinanceKlines(json, { nowMs = Date.now() } = {}) {
  if (!Array.isArray(json) || json.length === 0) throw new SourceError('empty');
  const out = [];
  for (const row of json) {
    if (!Array.isArray(row) || row.length < 11) throw new SourceError('schema');
    const openTime = parseEpoch(row[0], 'ms', nowMs);
    // A ÚLTIMA vela da resposta costuma estar ABERTA (o `closeTime` dela é no futuro): lê-se com folga de 2 h e ela é descartada abaixo.
    // (Achado na 1ª validação ao vivo: sem esta folga a vela aberta derrubava a resposta inteira como "schema".)
    const closeTime = parseEpoch(row[6], 'ms', nowMs + 2 * 3_600_000);
    const close = parseNumber(row[4]);
    const quoteVolume = parseNumber(row[7]);
    const takerBuyQuote = parseNumber(row[10]);
    const open = parseNumber(row[1]);
    if ([openTime, closeTime, close, quoteVolume, takerBuyQuote, open].some((x) => x === null)) throw new SourceError('schema');
    if (closeTime <= openTime || close <= 0 || open <= 0 || quoteVolume < 0 || takerBuyQuote < 0 || takerBuyQuote > quoteVolume * 1.000001) throw new SourceError('schema');
    if (closeTime >= nowMs) continue; // vela ainda aberta: nunca entra
    out.push({ openTime, closeTime, open, close, quoteVolume, takerBuyQuote });
  }
  if (!out.length) throw new SourceError('empty');
  return out;
}

// ---------------------------------------------------------------- Alternative.me — Medo e Ganância
/**
 * GET https://api.alternative.me/fng/?limit=1 — { data: [{ value: "55", value_classification, timestamp: "1700000000", time_until_update }] }.
 * ATRIBUIÇÃO OBRIGATÓRIA: o boletim cita "Alternative.me" ao usar este índice (`FEAR_GREED_ATTRIBUTION`).
 */
export const FEAR_GREED_ATTRIBUTION = 'Índice Medo e Ganância: Alternative.me';
export function parseFearGreed(json) {
  if (!isObj(json) || !Array.isArray(json.data) || json.data.length === 0) throw new SourceError('schema');
  const d = json.data[0];
  if (!isObj(d)) throw new SourceError('schema');
  const v = parseNumber(d.value);
  const t = parseEpoch(d.timestamp, 's');
  if (v === null || t === null) throw new SourceError('schema');
  return [{ metric: 'fear_greed_index', subject: 'CRYPTO', instrument: null, value: v, eventTimeMs: t, eventTimeKind: 'provider' }];
}

// ---------------------------------------------------------------- mempool.space — Bitcoin on-chain
/** GET /api/v1/fees/recommended — { fastestFee, halfHourFee, hourFee, economyFee, minimumFee } em sat/vB, SEM horário: vale como "da coleta". */
export function parseMempoolFees(json) {
  if (!isObj(json)) throw new SourceError('schema');
  const f = parseNumber(json.fastestFee);
  const h = parseNumber(json.halfHourFee);
  const o = parseNumber(json.hourFee);
  if (f === null || h === null || o === null) throw new SourceError('schema');
  const base = { subject: 'BTC', instrument: null, eventTimeMs: null, eventTimeKind: 'collection' };
  return [
    { ...base, metric: 'btc_fee_fastest_sat_vb', value: f },
    { ...base, metric: 'btc_fee_half_hour_sat_vb', value: h },
    { ...base, metric: 'btc_fee_hour_sat_vb', value: o },
  ];
}

/**
 * GET /api/v1/mining/hashrate/3d — { currentHashrate (H/s), currentDifficulty, hashrates: [{ timestamp (s), avgHashrate }], difficulty: [...] }.
 * Hashrate e dificuldade mudam devagar (a dificuldade a cada ~2 semanas): 1 consulta por dia basta. O horário do evento é o da última
 * amostra de `hashrates` (quando existe); senão, o da coleta.
 */
export function parseMempoolHashrate(json) {
  if (!isObj(json)) throw new SourceError('schema');
  const hr = parseNumber(json.currentHashrate);
  const diff = parseNumber(json.currentDifficulty);
  if (hr === null || diff === null || hr <= 0 || diff <= 0) throw new SourceError('schema');
  let t = null;
  if (Array.isArray(json.hashrates) && json.hashrates.length) t = parseEpoch(json.hashrates[json.hashrates.length - 1]?.timestamp, 's');
  const kind = t === null ? 'collection' : 'provider';
  const base = { subject: 'BTC', instrument: null, eventTimeMs: t, eventTimeKind: kind };
  return [
    { ...base, metric: 'btc_hashrate_hps', value: hr },
    { ...base, metric: 'btc_difficulty', value: diff },
  ];
}

// ---------------------------------------------------------------- DefiLlama — TVL por rede
/** Redes acompanhadas: nome DefiLlama → rótulo curto. TVL é "valor depositado em protocolos", NÃO é fluxo para corretoras. */
export const DEFI_CHAINS = Object.freeze({ Ethereum: 'ETH', Solana: 'SOL', Bitcoin: 'BTC' });
/** GET https://api.llama.fi/v2/chains — [{ name, tvl, tokenSymbol, ... }]. Sem horário próprio: vale como "da coleta". */
export function parseDefillamaChains(json) {
  if (!Array.isArray(json) || json.length === 0) throw new SourceError('schema');
  const out = [];
  for (const row of json) {
    if (!isObj(row) || typeof row.name !== 'string' || !(row.name in DEFI_CHAINS)) continue;
    const tvl = parseNumber(row.tvl);
    if (tvl === null || tvl < 0) throw new SourceError('schema');
    out.push({ metric: 'tvl_usd', subject: DEFI_CHAINS[row.name], instrument: null, value: tvl, eventTimeMs: null, eventTimeKind: 'collection' });
  }
  if (!out.length) throw new SourceError('empty');
  return out;
}

// ---------------------------------------------------------------- CoinPaprika — dominância (DESLIGADA: licença não comprovada)
/** GET https://api.coinpaprika.com/v1/global — { bitcoin_dominance_percentage, last_updated (s), ... }. Só roda com `enabled` + confirmação de licença. */
export function parseCoinpaprikaGlobal(json) {
  if (!isObj(json)) throw new SourceError('schema');
  const dom = parseNumber(json.bitcoin_dominance_percentage);
  const t = parseEpoch(json.last_updated, 's');
  if (dom === null || dom < 0 || dom > 100 || t === null) throw new SourceError('schema');
  return [{ metric: 'btc_dominance_pct', subject: 'BTC', instrument: null, value: dom, eventTimeMs: t, eventTimeKind: 'provider' }];
}

// ---------------------------------------------------------------- Catálogo
/**
 * `license`: 'public-ok' = dado público/uso e guarda do VALOR derivado permitidos; 'attribution' = precisa citar a fonte; 'unverified' = termos NÃO confirmados
 * (a fonte fica DESLIGADA até confirmar; ausência de permissão comprovada = excluir). `enabled`: o padrão do catálogo (a ativação real é por flag, fora daqui).
 * `perDay`: quantas consultas por dia o PLANO inicial faz (soma = orçamento; ver `planSummary`).
 * `host`: único host que a rota pode chamar (o teste confere que nenhuma URL sai dele).
 */
export const SOURCES = Object.freeze([
  { id: 'okx-funding-current', provider: 'okx', host: 'www.okx.com', priority: 'high', perCoin: true, perDay: 3, license: 'attribution', enabled: true, ttlMs: 9 * 3600_000,
    url: ({ coin }) => `https://www.okx.com/api/v5/public/funding-rate?instId=${okxSwap(coin)}`, parse: parseOkxFundingRate },
  { id: 'okx-open-interest', provider: 'okx', host: 'www.okx.com', priority: 'high', perCoin: true, perDay: 3, license: 'attribution', enabled: true, ttlMs: 9 * 3600_000,
    url: ({ coin }) => `https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=${okxSwap(coin)}`, parse: parseOkxOpenInterest },
  // Liquidado: reserva (não está no plano de 38/dia; ligar só se o boletim precisar do histórico liquidado — custa 3 consultas/dia a mais).
  { id: 'okx-funding-settled', provider: 'okx', host: 'www.okx.com', priority: 'low', perCoin: true, perDay: 0, license: 'attribution', enabled: false, ttlMs: 9 * 3600_000,
    url: ({ coin }) => `https://www.okx.com/api/v5/public/funding-rate-history?instId=${okxSwap(coin)}&limit=1`, parse: parseOkxFundingHistory },
  { id: 'binance-spot-klines-1h', provider: 'binance', host: 'data-api.binance.vision', priority: 'high', perCoin: true, perDay: 3, license: 'attribution', enabled: true, ttlMs: 9 * 3600_000, kind: 'candles',
    url: ({ coin }) => `https://data-api.binance.vision/api/v3/klines?symbol=${binanceSpot(coin)}&interval=1h&limit=30`, parse: parseBinanceKlines },
  { id: 'alternative-me-fng', provider: 'alternative_me', host: 'api.alternative.me', priority: 'high', perCoin: false, perDay: 1, license: 'attribution', enabled: true, ttlMs: 30 * 3600_000,
    url: () => 'https://api.alternative.me/fng/?limit=1', parse: parseFearGreed },
  { id: 'mempool-fees', provider: 'mempool', host: 'mempool.space', priority: 'high', perCoin: false, perDay: 3, license: 'public-ok', enabled: true, ttlMs: 9 * 3600_000,
    url: () => 'https://mempool.space/api/v1/fees/recommended', parse: parseMempoolFees },
  { id: 'mempool-hashrate', provider: 'mempool', host: 'mempool.space', priority: 'low', perCoin: false, perDay: 1, license: 'public-ok', enabled: true, ttlMs: 30 * 3600_000,
    url: () => 'https://mempool.space/api/v1/mining/hashrate/3d', parse: parseMempoolHashrate },
  { id: 'defillama-chains', provider: 'defillama', host: 'api.llama.fi', priority: 'high', perCoin: false, perDay: 1, license: 'attribution', enabled: true, ttlMs: 30 * 3600_000,
    url: () => 'https://api.llama.fi/v2/chains', parse: parseDefillamaChains },
  // Dominância: CoinPaprika (plano grátis limitado a uso pessoal/atribuição: publicação NÃO confirmada) → desligada. Alternativa gratuita autorizada: a
  // chave Demo do CoinGecko (já sondada em context-probe.yml) — decisão do proprietário (exige criar uma chave).
  { id: 'coinpaprika-global', provider: 'coinpaprika', host: 'api.coinpaprika.com', priority: 'low', perCoin: false, perDay: 0, license: 'unverified', enabled: false, ttlMs: 9 * 3600_000,
    url: () => 'https://api.coinpaprika.com/v1/global', parse: parseCoinpaprikaGlobal },
]);

export const sourceById = (id) => SOURCES.find((s) => s.id === id) ?? null;

/** Fontes que o plano usa de fato: ligadas no catálogo E com licença conferida (`unverified` NUNCA entra, mesmo "enabled"). */
export const activeSources = (catalog = SOURCES) => catalog.filter((s) => s.enabled && s.license !== 'unverified' && s.perDay > 0);

/** O plano diário de consultas (sem notícia RSS, que tem módulo próprio): quantas por dia por provedor/prioridade. Entrada do simulador de orçamento. */
export function dailyPlan({ coins = DEFAULT_COINS, catalog = SOURCES } = {}) {
  return activeSources(catalog).map((s) => ({ id: s.id, provider: s.provider, priority: s.priority, perDay: s.perDay * (s.perCoin ? coins.length : 1) }));
}
