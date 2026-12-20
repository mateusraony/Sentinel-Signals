// Contexto V2 (item 285, addendum 46) — parsers e catálogo de fontes. As respostas abaixo são SINTÉTICAS, montadas a partir da documentação
// pública de cada provedor (nunca uma resposta real copiada). A prova contra a resposta real é o workflow `context-v2.yml` (manual).
import { describe, it, expect } from 'vitest';
import {
  parseOkxFundingRate, parseOkxFundingHistory, parseOkxOpenInterest, parseBinanceKlines, parseFearGreed, parseMempoolFees, parseMempoolHashrate,
  parseDefillamaChains, parseCoinpaprikaGlobal, SOURCES, activeSources, dailyPlan, SourceError, okxSwap, binanceSpot, FEAR_GREED_ATTRIBUTION, DEFAULT_COINS,
} from './contextV2Sources.mjs';
import { normalizeRecord } from './contextV2Records.mjs';

const T = Date.UTC(2026, 11, 20, 10, 0, 0);
const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const code = (fn) => { try { fn(); return null; } catch (e) { return e instanceof SourceError ? e.code : `OUTRO:${e.message}`; } };
const okx = (data, c = '0') => ({ code: c, msg: '', data });

describe('OKX — funding (previsto × liquidado)', () => {
  const cur = { instId: 'BTC-USDT-SWAP', instType: 'SWAP', fundingRate: '0.0001', nextFundingRate: '0.00005', fundingTime: String(T + 8 * 3600_000), nextFundingTime: String(T + 16 * 3600_000), ts: String(T) };
  it('lê o funding do período corrente e a previsão do próximo como métricas separadas', () => {
    const r = parseOkxFundingRate(okx([cur]), { coin: 'BTC' });
    expect(r.map((x) => x.metric)).toEqual(['funding_rate_current', 'funding_rate_next']);
    expect(r.map((x) => x.value)).toEqual([0.0001, 0.00005]);
    expect(r.every((x) => x.instrument === 'BTC-USDT-SWAP' && x.eventTimeMs === T)).toBe(true);
    for (const x of r) expect(() => normalizeRecord({ ...x, provider: 'okx' }, { collectedAtMs: NOW })).not.toThrow();
  });
  it('previsão vazia ("") é AUSENTE: não vira zero e não gera registro', () => {
    const r = parseOkxFundingRate(okx([{ ...cur, nextFundingRate: '' }]), { coin: 'BTC' });
    expect(r.map((x) => x.metric)).toEqual(['funding_rate_current']);
  });
  it('funding zero verdadeiro é aceito', () => {
    const r = parseOkxFundingRate(okx([{ ...cur, fundingRate: '0', nextFundingRate: '0' }]), { coin: 'BTC' });
    expect(r.map((x) => x.value)).toEqual([0, 0]);
  });
  it('sem `ts` a leitura vale como "da coleta" (nunca inventa um horário do provedor)', () => {
    const r = parseOkxFundingRate(okx([{ ...cur, ts: undefined }]), { coin: 'BTC' });
    expect(r[0].eventTimeKind).toBe('collection');
    expect(r[0].eventTimeMs).toBeNull();
  });
  it('o liquidado vem do histórico (realizedRate) e é outra métrica', () => {
    const h = parseOkxFundingHistory(okx([{ instId: 'BTC-USDT-SWAP', fundingRate: '0.0001', realizedRate: '0.00009', fundingTime: String(T) }]), { coin: 'BTC' });
    expect(h).toEqual([{ metric: 'funding_rate_settled', subject: 'BTC', instrument: 'BTC-USDT-SWAP', value: 0.00009, eventTimeMs: T, eventTimeKind: 'provider' }]);
    expect(code(() => parseOkxFundingHistory(okx([{ instId: 'BTC-USDT-SWAP', fundingRate: '0.0001', fundingTime: String(T) }]), { coin: 'BTC' }))).toBe('schema'); // sem realizedRate não há liquidado
  });
  it('instrumento de OUTRA moeda, código de erro, lista vazia e formato mudado são recusados', () => {
    expect(code(() => parseOkxFundingRate(okx([{ ...cur, instId: 'ETH-USDT-SWAP' }]), { coin: 'BTC' }))).toBe('schema');
    expect(code(() => parseOkxFundingRate(okx([], '0'), { coin: 'BTC' }))).toBe('empty');
    expect(code(() => parseOkxFundingRate({ code: '50011', msg: 'Rate limit reached', data: [] }, { coin: 'BTC' }))).toBe('api_error');
    expect(code(() => parseOkxFundingRate({ data: [cur] }, { coin: 'BTC' }))).toBe('schema'); // sem `code`
    expect(code(() => parseOkxFundingRate([cur], { coin: 'BTC' }))).toBe('schema');
    expect(code(() => parseOkxFundingRate(okx([{ ...cur, fundingRate: 'abc' }]), { coin: 'BTC' }))).toBe('schema');
    expect(code(() => parseOkxFundingRate(okx([{ ...cur, fundingRate: null }]), { coin: 'BTC' }))).toBe('schema');
    expect(code(() => parseOkxFundingRate(null, { coin: 'BTC' }))).toBe('schema');
  });
  it('o erro NUNCA carrega o texto de `msg` do provedor', () => {
    try { parseOkxFundingRate({ code: '1', msg: 'segredo-do-provedor', data: [] }, { coin: 'BTC' }); } catch (e) { expect(e.message).toBe('api_error'); }
  });
});

describe('OKX — open interest em contratos, moeda e dólar', () => {
  const oi = { instType: 'SWAP', instId: 'ETH-USDT-SWAP', oi: '1500000', oiCcy: '15000', oiUsd: '60000000', ts: String(T) };
  it('gera TRÊS métricas, uma por unidade, com os valores certos', () => {
    const r = parseOkxOpenInterest(okx([oi]), { coin: 'ETH' });
    expect(Object.fromEntries(r.map((x) => [x.metric, x.value]))).toEqual({ open_interest_contracts: 1500000, open_interest_base: 15000, open_interest_usd: 60000000 });
    const recs = r.map((x) => normalizeRecord({ ...x, provider: 'okx' }, { collectedAtMs: NOW }));
    expect(recs.map((x) => x.unit)).toEqual(['contracts', 'base_coin', 'usd']);
  });
  it('falta de QUALQUER das três unidades = mudança de formato: recusa tudo (não entrega leitura parcial)', () => {
    for (const k of ['oi', 'oiCcy', 'oiUsd', 'ts']) {
      const { [k]: _omit, ...rest } = oi;
      void _omit;
      expect(code(() => parseOkxOpenInterest(okx([rest]), { coin: 'ETH' })), k).toBe('schema');
    }
    expect(code(() => parseOkxOpenInterest(okx([{ ...oi, oiUsd: '' }]), { coin: 'ETH' }))).toBe('schema');
  });
});

describe('Binance Spot — velas', () => {
  const row = (open, close, vol, buy, o = 100, c = 101) => [open, String(o), '110', '90', String(c), '5', open + 3_600_000 - 1, String(vol), 10, '2', String(buy), '0'];
  it('a última vela, ainda ABERTA (fecha no futuro), é descartada sem derrubar a resposta (achado da 1ª validação ao vivo)', () => {
    const open = row(NOW - 30 * 60_000, 0, 5, 3); // abriu há 30 min: o closeTime é daqui a 30 min
    const k = parseBinanceKlines([row(T - 3_600_000, 0, 1000, 600), open], { nowMs: NOW });
    expect(k).toHaveLength(1);
    expect(k[0].openTime).toBe(T - 3_600_000);
    expect(() => parseBinanceKlines([open], { nowMs: NOW })).toThrow(SourceError); // só havia a aberta = sem dado
  });
  it('lê velas de 1 h e normaliza números', () => {
    const k = parseBinanceKlines([row(T - 3_600_000, 0, 1000, 600)], { nowMs: NOW });
    expect(k).toEqual([{ openTime: T - 3_600_000, closeTime: T - 1, open: 100, close: 101, quoteVolume: 1000, takerBuyQuote: 600 }]);
  });
  it('formato diferente, campo vazio, preço zero e compra agressora maior que o volume são recusados', () => {
    expect(code(() => parseBinanceKlines({ code: -1121, msg: 'Invalid symbol.' }))).toBe('empty'); // objeto de erro no lugar da lista
    expect(code(() => parseBinanceKlines([]))).toBe('empty');
    expect(code(() => parseBinanceKlines([[1, 2, 3]], { nowMs: NOW }))).toBe('schema');
    expect(code(() => parseBinanceKlines([row(T, 0, '', 600)], { nowMs: NOW }))).toBe('schema');
    expect(code(() => parseBinanceKlines([row(T, 0, 1000, 600, 100, 0)], { nowMs: NOW }))).toBe('schema');
    expect(code(() => parseBinanceKlines([row(T, 0, 1000, 5000)], { nowMs: NOW }))).toBe('schema');
  });
  it('aceita microssegundos? NÃO: o REST usa ms (a unidade é dada, não adivinhada) — µs em ms vira horário inválido', () => {
    expect(code(() => parseBinanceKlines([row(T * 1000, 0, 1000, 600)], { nowMs: NOW }))).toBe('schema');
  });
});

describe('Alternative.me — Medo e Ganância', () => {
  it('lê valor e horário em segundos e a atribuição é obrigatória', () => {
    const r = parseFearGreed({ name: 'Fear and Greed Index', data: [{ value: '55', value_classification: 'Greed', timestamp: String(T / 1000), time_until_update: '3600' }] });
    expect(r).toEqual([{ metric: 'fear_greed_index', subject: 'CRYPTO', instrument: null, value: 55, eventTimeMs: T, eventTimeKind: 'provider' }]);
    expect(FEAR_GREED_ATTRIBUTION).toMatch(/Alternative\.me/);
  });
  it('valor 0 é válido; vazio, texto e lista vazia são recusados', () => {
    expect(parseFearGreed({ data: [{ value: '0', timestamp: String(T / 1000) }] })[0].value).toBe(0);
    expect(code(() => parseFearGreed({ data: [{ value: '', timestamp: String(T / 1000) }] }))).toBe('schema');
    expect(code(() => parseFearGreed({ data: [{ value: 'Greed', timestamp: String(T / 1000) }] }))).toBe('schema');
    expect(code(() => parseFearGreed({ data: [] }))).toBe('schema');
    expect(code(() => parseFearGreed({ metadata: { error: 'x' } }))).toBe('schema');
  });
});

describe('mempool.space — Bitcoin on-chain', () => {
  it('taxas: 3 métricas em sat/vB, sem horário do provedor (vale a coleta)', () => {
    const r = parseMempoolFees({ fastestFee: 12, halfHourFee: 9, hourFee: 6, economyFee: 3, minimumFee: 1 });
    expect(r.map((x) => [x.metric, x.value, x.eventTimeKind])).toEqual([['btc_fee_fastest_sat_vb', 12, 'collection'], ['btc_fee_half_hour_sat_vb', 9, 'collection'], ['btc_fee_hour_sat_vb', 6, 'collection']]);
    expect(code(() => parseMempoolFees({ fastestFee: 12 }))).toBe('schema');
    expect(code(() => parseMempoolFees('Service Unavailable'))).toBe('schema');
  });
  it('hashrate e dificuldade; o horário é o da última amostra quando existe', () => {
    const r = parseMempoolHashrate({ currentHashrate: 7.5e20, currentDifficulty: 1.1e14, hashrates: [{ timestamp: T / 1000 - 86400, avgHashrate: 7e20 }, { timestamp: T / 1000, avgHashrate: 7.5e20 }], difficulty: [] });
    expect(r.map((x) => [x.metric, x.eventTimeKind, x.eventTimeMs])).toEqual([['btc_hashrate_hps', 'provider', T], ['btc_difficulty', 'provider', T]]);
    expect(code(() => parseMempoolHashrate({ currentHashrate: 0, currentDifficulty: 1 }))).toBe('schema'); // hashrate zero = dado quebrado, não "rede parada"
  });
});

describe('DefiLlama — TVL', () => {
  it('pega só as redes acompanhadas; TVL zero é válido; ignora o resto', () => {
    const r = parseDefillamaChains([{ name: 'Ethereum', tvl: 6.1e10 }, { name: 'Solana', tvl: 0 }, { name: 'Bitcoin', tvl: 5e9 }, { name: 'Outra', tvl: 1 }]);
    expect(r.map((x) => [x.subject, x.value])).toEqual([['ETH', 6.1e10], ['SOL', 0], ['BTC', 5e9]]);
  });
  it('lista sem nenhuma rede acompanhada, TVL ausente e formato de objeto são recusados', () => {
    expect(code(() => parseDefillamaChains([{ name: 'Outra', tvl: 1 }]))).toBe('empty');
    expect(code(() => parseDefillamaChains([{ name: 'Ethereum', tvl: '' }]))).toBe('schema');
    expect(code(() => parseDefillamaChains({ error: 'x' }))).toBe('schema');
  });
});

describe('CoinPaprika — dominância (licença não comprovada)', () => {
  it('o parser existe, mas a fonte fica DESLIGADA e fora do plano', () => {
    expect(parseCoinpaprikaGlobal({ bitcoin_dominance_percentage: 54.2, last_updated: T / 1000 })[0].value).toBe(54.2);
    const s = SOURCES.find((x) => x.id === 'coinpaprika-global');
    expect(s.license).toBe('unverified');
    expect(s.enabled).toBe(false);
    expect(activeSources().map((x) => x.id)).not.toContain('coinpaprika-global');
  });
  it('mesmo LIGADA no catálogo, licença `unverified` nunca entra no plano', () => {
    const forced = SOURCES.map((x) => (x.id === 'coinpaprika-global' ? { ...x, enabled: true, perDay: 3 } : x));
    expect(activeSources(forced).map((x) => x.id)).not.toContain('coinpaprika-global');
  });
});

describe('catálogo: hosts, https, segredos e orçamento', () => {
  it('toda URL é https, do host declarado da fonte, e não leva chave nem credencial', () => {
    for (const s of SOURCES) {
      const u = new URL(s.url({ coin: 'BTC' }));
      expect(u.protocol, s.id).toBe('https:');
      expect(u.hostname, s.id).toBe(s.host);
      expect(u.username + u.password, s.id).toBe('');
      expect(u.search, s.id).not.toMatch(/key|token|secret|auth/i);
    }
  });
  it('moeda fora do padrão (injeção) é recusada antes de virar URL', () => {
    for (const bad of ['BTC&x=1', 'btc', '../x', 'BTC/USDT', '']) {
      expect(code(() => okxSwap(bad)), bad).toBe('coin_invalid');
      expect(code(() => binanceSpot(bad)), bad).toBe('coin_invalid');
    }
  });
  it('plano diário dos coletores: BTC, ETH e SOL somam 33 consultas/dia (27 de mercado + 6 de rede/sentimento/TVL); com as notícias do Fed (3) são 36 = 1.116 em 31 dias, abaixo do teto de 1.500', () => {
    const plan = dailyPlan();
    const total = plan.reduce((s, p) => s + p.perDay, 0);
    expect(DEFAULT_COINS).toEqual(['BTC', 'ETH', 'SOL']);
    expect(plan.filter((p) => ['okx-funding-current', 'okx-open-interest', 'binance-spot-klines-1h'].includes(p.id)).map((p) => p.perDay)).toEqual([9, 9, 9]);
    expect(total).toBe(27 + 3 + 1 + 1 + 1); // funding/OI/velas + taxas + hashrate + F&G + TVL
    expect((total + 3) * 31).toBe(1116);
    expect((total + 3) * 31).toBeLessThan(1500);
  });
});
