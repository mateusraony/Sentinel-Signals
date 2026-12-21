// Contexto V2 (item 285, addendum 46) — boletim determinístico: 7 partes, rótulos, sem causa, sem inventar, limite do Telegram.
import { describe, it, expect } from 'vitest';
import { normalizeRecord } from './contextV2Records.mjs';
import { buildBulletin, LABELS, TELEGRAM_LIMIT, HONESTY } from './contextV2Bulletin.mjs';
import { bulletinWindow } from './contextV2Windows.mjs';
import { toNewsRecord, NEWS_SOURCES } from './contextV2News.mjs';
import { FEAR_GREED_ATTRIBUTION } from './contextV2Sources.mjs';

const DAY = '2026-12-20';
const H = 3_600_000;
const W = bulletinWindow('12', DAY); // 07h → 12h BRT
const NOW = W.endMs + 5 * 60_000;
const PREV = bulletinWindow('07', DAY);
const FED = NEWS_SOURCES.find((s) => s.id === 'fed-press');
const mk = (over, collected) => normalizeRecord({ provider: 'okx', subject: 'BTC', instrument: 'BTC-USDT-SWAP', eventTimeMs: W.endMs - 10 * 60_000, ...over }, { collectedAtMs: collected ?? W.endMs - 5 * 60_000 });
const market = (coin, pct = 1.25, at = W.endMs - 1) => [
  mk({ provider: 'binance', metric: 'spot_window_change_pct', subject: coin, instrument: `${coin}USDT`, value: pct, eventTimeMs: at }, W.endMs + 60_000),
  mk({ provider: 'binance', metric: 'spot_window_taker_buy_ratio', subject: coin, instrument: `${coin}USDT`, value: 0.52, eventTimeMs: at }, W.endMs + 60_000),
  mk({ provider: 'binance', metric: 'spot_window_quote_volume', subject: coin, instrument: `${coin}USDT`, value: 250_000_000, eventTimeMs: at }, W.endMs + 60_000),
  mk({ metric: 'funding_rate_current', subject: coin, instrument: `${coin}-USDT-SWAP`, value: 0.0001 }),
  mk({ metric: 'open_interest_usd', subject: coin, instrument: `${coin}-USDT-SWAP`, value: 5e9 }),
];
const fng = (v, at = W.endMs - 60_000) => mk({ provider: 'alternative_me', metric: 'fear_greed_index', subject: 'CRYPTO', instrument: null, value: v, eventTimeMs: at });
const allRecords = () => [...market('BTC'), ...market('ETH', -0.4), ...market('SOL', 2.1), fng(35)];
const news = (title, at = W.startMs + 2 * H) => toNewsRecord({ title, publishedMs: at, link: 'https://www.federalreserve.gov/a.htm', guid: title }, FED, W.endMs);
const base = (over = {}) => buildBulletin({ slot: '12', window: W, prevWindow: PREV, nowMs: NOW, records: allRecords(), news: [], events: [], runStatus: {}, simulation: true, ...over });

describe('estrutura', () => {
  it('SEMPRE as 7 partes, nesta ordem, mesmo sem nenhum dado e sem nenhuma notícia', () => {
    for (const b of [base(), base({ records: [], news: [], events: [], runStatus: {} })]) {
      expect(b.sections.map((s) => s.slice(0, 2))).toEqual(['1)', '2)', '3)', '4)', '5)', '6)', '7)']);
    }
  });
  it('dia vazio ainda produz resumo útil: diz o que não houve e o que ficou sem dado', () => {
    const b = base({ records: [] });
    expect(b.text).toContain('nenhum comunicado oficial relevante');
    expect(b.missing).toEqual(expect.arrayContaining(['Medo e Ganância', 'Variação do BTC na janela']));
    expect(b.text).toContain('sem dado: Medo e Ganância');
  });
  it('simulação é declarada no topo; sem a flag não aparece', () => {
    expect(base().text).toContain('SIMULAÇÃO');
    expect(base({ simulation: false }).text).not.toContain('SIMULAÇÃO');
  });
  it('toda linha de conteúdo leva um dos 4 rótulos (ou é bullet de lista); honestidade fixa no fim', () => {
    const b = base({ news: [news('Federal Reserve issues FOMC statement')] });
    expect(b.text).toContain(HONESTY[0]);
    const labels = Object.values(LABELS);
    const lines = b.text.split('\n').filter((l) => /^(✅|📊|🤔|❔)/.test(l));
    expect(lines.length).toBeGreaterThan(5);
    for (const l of lines) expect(labels.some((x) => l.startsWith(x))).toBe(true);
  });
});

describe('o que é fato, o que é observado e o que é hipótese', () => {
  it('comunicado oficial = fato com fonte e horário; menção ao ativo = HIPÓTESE de associação, nunca causa', () => {
    const b = base({ news: [news('SEC statement on bitcoin exchange-traded products')] });
    expect(b.text).toMatch(/✅ <b>Fato confirmado<\/b>: Federal Reserve publicou "SEC statement on bitcoin/);
    expect(b.text).toMatch(/🤔 <b>Hipótese de associação<\/b>: BTC — o título/);
    expect(b.text).toContain('não efeito comprovado');
  });
  it('NUNCA usa linguagem de causa', () => {
    const b = base({ news: [news('Federal Reserve issues FOMC statement')], events: [{ kind: 'FOMC', startMs: W.startMs + 3 * H, values: { actual: '4,50%', previous: '4,75%' } }] });
    for (const bad of [/\bcausou\b/i, /\bprovocou\b/i, /\bderrubou\b/i, /por causa d/i, /devido a/i, /\bem razão d/i, /\bpor conta d/i]) expect(b.text).not.toMatch(bad);
    expect(b.text).toMatch(/não prova causa/);
  });
  it('variação vem das velas fechadas da janela e é rotulada como movimento observado, com o mercado (Spot USDT)', () => {
    const t = base().text;
    expect(t).toMatch(/📊 <b>Movimento observado<\/b>: BTC \(Spot USDT, Binance\) \+1,25%/);
    expect(t).toMatch(/ETH \(Spot USDT, Binance\) −0,40%/);
    expect(t).toContain('velas de 1 h fechadas, fechamento a fechamento');
  });
  it('Spot e perpétuo ficam em linhas separadas, com o mercado dito', () => {
    const t = base().text;
    expect(t).toMatch(/↳ BTC · Perpétuo USDT \(OKX\): funding previsto \+0,0100% · posições em aberto US\$ 5,0 bi — mercado diferente do Spot acima/);
  });
  it('o perpétuo aparece MESMO quando as velas do Spot faltam (achado da 1ª validação ao vivo)', () => {
    const semSpot = allRecords().filter((r) => r.provider !== 'binance');
    const t = base({ records: semSpot }).text;
    expect(t).toMatch(/BTC — sem variação calculada com velas fechadas/);
    expect(t).toMatch(/↳ BTC · Perpétuo USDT \(OKX\): funding previsto \+0,0100%/);
  });
  it('Medo e Ganância sempre com a atribuição obrigatória', () => {
    const t = base().text;
    expect(t).toContain('Medo e Ganância 35/100');
    expect(t).toContain(FEAR_GREED_ATTRIBUTION);
  });
  it('TVL e taxa de rede nunca são apresentadas como fluxo/previsão', () => {
    const recs = [...allRecords(),
      mk({ provider: 'defillama', metric: 'tvl_usd', subject: 'ETH', instrument: null, value: 60e9 }),
      mk({ provider: 'mempool', metric: 'btc_fee_fastest_sat_vb', subject: 'BTC', instrument: null, value: 12 })];
    const t = base({ records: recs }).text;
    expect(t).toContain('não fluxo para corretoras');
    expect(t).toMatch(/Taxa de rede não prevê preço/);
  });
});

describe('achados da revisão do PR #642 (reproduzidos antes da correção)', () => {
  const FEDNEWS = 'Federal Reserve issues FOMC statement';
  it('a mesma notícia vinda do armazenamento e da coleta aparece UMA vez (dedup por id)', () => {
    const n = news(FEDNEWS);
    const b = base({ news: [n, { ...n }] });
    expect(b.text.split('FOMC statement').length - 1).toBe(1);
  });
  it('duplicata guarda a PRIMEIRA vez em que foi vista (a janela as-of usa essa)', () => {
    const first = toNewsRecord({ title: FEDNEWS, publishedMs: W.startMs + 2 * H, link: 'https://www.federalreserve.gov/a.htm', guid: FEDNEWS }, FED, W.endMs);
    const later = { ...first, collectedAt: new Date(NOW + 24 * H).toISOString() };
    expect(base({ news: [later, first] }).text).toContain('FOMC statement');
  });
  it('notícia coletada DEPOIS do corte as-of não entra num boletim reconstruído para antes', () => {
    const futuro = toNewsRecord({ title: FEDNEWS, publishedMs: W.startMs + 2 * H, link: 'https://www.federalreserve.gov/a.htm', guid: FEDNEWS }, FED, NOW + 24 * H);
    expect(base({ news: [futuro] }).text).not.toContain('FOMC statement');
    // o corte é o menor entre o relógio e o fim da janela + 3 h: nem relógio tardio traz de volta o que chegou depois dele
    expect(base({ news: [futuro], nowMs: NOW + 25 * H }).text).not.toContain('FOMC statement');
    const aTempo = toNewsRecord({ title: FEDNEWS, publishedMs: W.startMs + 2 * H, link: 'https://www.federalreserve.gov/a.htm', guid: FEDNEWS }, FED, W.endMs + 2 * H);
    expect(base({ news: [aTempo], nowMs: NOW + 25 * H }).text).toContain('FOMC statement');
  });
  it('taxa de rede e hashrate velhos são ditos "desatualizados" e listados na seção 6', () => {
    const velhoEm = W.endMs - 40 * H;
    const recs = [...allRecords(),
      mk({ provider: 'mempool', metric: 'btc_fee_fastest_sat_vb', subject: 'BTC', instrument: null, value: 12, eventTimeMs: velhoEm }),
      mk({ provider: 'mempool', metric: 'btc_hashrate_hps', subject: 'BTC', instrument: null, value: 9e20, eventTimeMs: velhoEm })];
    const b = base({ records: recs });
    expect(b.text).toMatch(/taxa de rede[^\n]*\(desatualizado\)/);
    expect(b.text).toMatch(/hashrate[^\n]*\(desatualizado\)/);
    expect(b.stale.length).toBeGreaterThanOrEqual(2);
    // e a leitura FRESCA não leva o aviso
    const fresca = base({ records: [...allRecords(), mk({ provider: 'mempool', metric: 'btc_fee_fastest_sat_vb', subject: 'BTC', instrument: null, value: 12 })] });
    expect(fresca.text).not.toMatch(/taxa de rede[^\n]*desatualizado/);
  });
});

describe('dado ausente, velho, quebrado', () => {
  it('uma fonte caiu: o boletim sai mesmo assim e a seção 6 diz qual', () => {
    const recs = allRecords().filter((r) => r.provider !== 'okx');
    const b = base({ records: recs, runStatus: { 'okx-funding-current': 'http_503', 'okx-open-interest': 'denied:breaker_open' } });
    expect(b.sections).toHaveLength(7);
    expect(b.text).toContain('okx-funding-current: http_503');
    expect(b.text).toContain('okx-open-interest: denied:breaker_open');
    expect(b.text).not.toContain('Perpétuo USDT (OKX)'); // não inventa o que não leu
  });
  it('todas as fontes fora: nenhuma exceção, texto válido e ≤ limite', () => {
    const b = base({ records: [], runStatus: Object.fromEntries(['okx', 'binance', 'alt', 'mempool', 'llama', 'fed'].map((k) => [k, 'blocked'])) });
    expect(b.text.length).toBeLessThanOrEqual(TELEGRAM_LIMIT);
    expect(b.text).toContain('blocked');
  });
  it('leitura velha é dita "desatualizada" (e listada) em vez de escondida ou apresentada como nova', () => {
    const old = fng(35, W.endMs - 40 * H);
    const b = base({ records: [...market('BTC'), old] });
    expect(b.stale).toContain('Medo e Ganância');
    expect(b.text).toContain('desatualizado');
  });
  it('zero válido aparece como 0, não como "sem dado"', () => {
    const recs = [...market('BTC', 0), fng(35)];
    expect(base({ records: recs }).text).toMatch(/BTC \(Spot USDT, Binance\) 0,00%/);
  });
  it('as-of: leitura que só chegou DEPOIS do boletim não entra', () => {
    const late = mk({ metric: 'funding_rate_current', subject: 'BTC', value: 0.0009, eventTimeMs: NOW + 10 * 60_000 }, NOW + 20 * 60_000);
    const b = buildBulletin({ slot: '12', window: W, prevWindow: PREV, nowMs: NOW, records: [...market('BTC'), late], simulation: true });
    expect(b.text).not.toContain('0,0900%');
  });
  it('variação de OUTRA janela não é aceita como a desta', () => {
    const stale = market('BTC', 9.99, W.startMs - 2 * H);
    expect(base({ records: stale }).text).not.toContain('9,99');
  });
});

describe('o que mudou desde o anterior', () => {
  it('compara com o boletim anterior e separa "estável" de "mudou"', () => {
    const prev = [mk({ provider: 'alternative_me', metric: 'fear_greed_index', subject: 'CRYPTO', instrument: null, value: 20, eventTimeMs: PREV.endMs - 60_000 }, PREV.endMs),
      mk({ metric: 'funding_rate_current', subject: 'BTC', value: 0.0001, eventTimeMs: PREV.endMs - 60_000 }, PREV.endMs)];
    const b = base({ records: [...allRecords(), ...prev] });
    expect(b.text).toMatch(/Medo e Ganância: 20 → 35/);
    expect(b.text).toMatch(/Funding \(previsto, perpétuo OKX\) — BTC: estável/);
  });
  it('sem boletim anterior diz que não há como comparar; dia sem acontecimento ainda resume o que ficou estável', () => {
    expect(base({ prevWindow: null }).text).toContain('sem leitura do boletim anterior');
    const prev = [mk({ provider: 'alternative_me', metric: 'fear_greed_index', subject: 'CRYPTO', instrument: null, value: 34, eventTimeMs: PREV.endMs - 60_000 }, PREV.endMs)];
    expect(base({ records: [...allRecords(), ...prev] }).text).toMatch(/1 de 1 indicadores comparados com o boletim anterior ficaram estáveis/);
  });
});

describe('segurança do texto e do limite', () => {
  it('título de notícia é ESCAPADO: nenhuma tag chega ao Telegram', () => {
    const evil = { ...news('Federal Reserve issues statement'), title: 'Fed &amp; <b>x</b>' }; // simula registro adulterado
    const b = base({ news: [evil] });
    expect(b.text).not.toContain('<b>x</b>');
    expect(b.text).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
  it('nunca passa de 4096 caracteres, mesmo com notícia demais; cai para a versão compacta', () => {
    const many = Array.from({ length: 60 }, (_, i) => news(`Federal Reserve issues statement number ${i} ${'x'.repeat(100)}`, W.startMs + (i % 4) * H + i * 1000));
    const b = base({ news: many });
    expect(b.text.length).toBeLessThanOrEqual(TELEGRAM_LIMIT);
    expect(b.sections).toHaveLength(7);
  });
  it('determinístico: mesma entrada, mesmo texto e mesmo hash; entrada diferente, hash diferente', () => {
    const a = base();
    const b = base();
    expect(a.text).toBe(b.text);
    expect(a.hash).toBe(b.hash);
    expect(base({ records: allRecords().slice(0, 5) }).hash).not.toBe(a.hash);
  });
  it('só mostra o que veio nos registros públicos: nenhum chat, token ou dado de operação no texto', () => {
    const t = base().text;
    expect(t).not.toMatch(/chat_?id|token|TELEGRAM|DATABASE_URL|api[_-]?key|TradeOperation|operaç(ão|ões) (aberta|ativa)/i);
  });
  it('eventos macro entram como fato com o horário e "atual × anterior" só quando existem; próximos eventos listados', () => {
    const b = base({ events: [
      { id: 'a', kind: 'CPI', status: 'oficial', startMs: W.startMs + H, values: { actual: '3,1%', previous: '3,0%' } },
      { id: 'b', kind: 'NFP', status: 'oficial', startMs: NOW + 20 * H, values: {} },
    ] });
    expect(b.text).toMatch(/✅ <b>Fato confirmado<\/b>: .* divulgado às/);
    expect(b.text).toContain('atual 3,1% × anterior 3,0%');
    expect(b.text).toMatch(/5\) Próximos acontecimentos<\/b>\n✅ <b>Fato confirmado<\/b>: Payroll em /);
    expect(b.text).not.toMatch(/5\) Próximos acontecimentos<\/b>\n.*CPI/);
  });
  it('data a confirmar nunca vira "divulgado" nem "fato" de agenda', () => {
    const b = base({ events: [
      { id: 'a', kind: 'PPI', status: 'a_confirmar', startMs: W.startMs + H, values: {} },
      { id: 'b', kind: 'PCE', status: 'a_confirmar', startMs: NOW + 10 * H, values: {} },
    ] });
    expect(b.text).not.toContain('PPI divulgado');
    expect(b.text).toMatch(/PCE previsto para .* data ainda a confirmar/);
  });
});

describe('agenda não carregada ≠ agenda vazia (achado da rodada 2 de observação, 21/12/2026)', () => {
  const PCE = { id: 'p', kind: 'PCE', status: 'oficial', startMs: NOW + 20 * H, values: {} };
  it('events=null nunca afirma "nenhum evento" como fato confirmado (seções 1 e 5) e lista a agenda na seção 6', () => {
    const t = base({ events: null }).text;
    expect(t).not.toContain('nenhum comunicado oficial relevante nem divulgação monitorada');
    expect(t).not.toContain('nenhuma divulgação macro monitorada nas próximas 72 h');
    expect(t).toMatch(/agenda de eventos indisponível nesta execução[^\n]*janela/);
    expect(t).toMatch(/agenda de eventos indisponível nesta execução[^\n]*72 h/);
    expect(t).toContain('sem dado: Agenda de eventos dos EUA');
  });
  it('events=[] (agenda lida e vazia) continua afirmando o fato', () => {
    const t = base({ events: [] }).text;
    expect(t).toContain('nenhum comunicado oficial relevante nem divulgação monitorada');
    expect(t).not.toContain('sem dado: Agenda');
  });
  it('com a agenda carregada o evento das próximas 72 h aparece na seção 5', () => {
    expect(base({ events: [PCE] }).text).toMatch(/PCE[^\n]*em /);
  });
  it('a versão compacta (corte do Telegram) mantém a honestidade', () => {
    const many = Array.from({ length: 60 }, (_, i) => news(`Federal Reserve issues statement number ${i} ${'x'.repeat(100)}`, W.startMs + (i % 4) * H + i * 1000));
    const b = base({ events: null, news: many });
    expect(b.text).not.toContain('nenhuma divulgação macro monitorada nas próximas 72 h');
  });
  it('seção 6 explica que Medo e Ganância/TVL só entram no boletim das 07h', () => {
    const semFng = [...market('BTC'), ...market('ETH'), ...market('SOL')];
    expect(base({ records: semFng }).text).toMatch(/sem dado: Medo e Ganância — coletado só no boletim das 07h/);
    const w07 = bulletinWindow('07', DAY);
    const b07 = buildBulletin({ slot: '07', window: w07, prevWindow: null, nowMs: w07.endMs + 60_000, records: [], news: [], events: [], runStatus: {}, simulation: true });
    expect(b07.text).not.toContain('coletado só no boletim das 07h');
  });
});
