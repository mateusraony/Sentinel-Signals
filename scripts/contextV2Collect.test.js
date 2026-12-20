// Contexto V2 (item 285, addendum 46) — coleta e CLI com `fetch` FALSO (nenhuma rede), diretórios temporários e relógio fixo.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { collectSlot, resolveV2Flags, dueSources } from './contextV2Collect.mjs';
import { createGovernor, emptyUsage } from './contextV2Limits.mjs';
import { normalizeRecord } from './contextV2Records.mjs';
import { emptyMonth, serializeMonth, RECORDS_MAX_PER_MONTH } from './contextV2Store.mjs';
import { bulletinWindow } from './contextV2Windows.mjs';
import { main, readStore } from './context-v2.mjs';
import { sendBulletinOnce } from './contextV2Send.mjs';
import { emptySent, sentKey, parseSent, serializeSent } from './contextV2Store.mjs';
import { buildBulletin } from './contextV2Bulletin.mjs';
import { SOURCES } from './contextV2Sources.mjs';

const H = 3_600_000;
const DAY = '2026-12-20';
const W = bulletinWindow('12', DAY); // 10:00Z → 15:00Z
const NOW = W.endMs + 5 * 60_000;
const res = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const kline = (open, close) => [open, String(close - 1), String(close + 1), String(close - 2), String(close), '5', open + H - 1, '1000', 10, '2', '600', '0'];
// velas de 1 h fechadas cobrindo a janela das 07h (21h→07h) e a das 12h (07h→12h) ao mesmo tempo
const klines = () => { const out = []; for (let t = bulletinWindow('07', DAY).startMs - 2 * H; t < W.endMs; t += H) out.push(kline(t, 100 + (t - W.startMs) / H)); return out; };
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Federal Reserve issues FOMC statement</title><link>https://www.federalreserve.gov/a.htm</link><pubDate>${new Date(W.startMs + 2 * H).toUTCString()}</pubDate></item></channel></rss>`;

/** `fetch` falso por host/caminho. `override(url)` pode devolver outra resposta (ou lançar). */
function fakeFetch(override = () => undefined) {
  const calls = [];
  const f = async (url) => {
    calls.push(url);
    const o = override(url);
    if (o !== undefined) { if (o instanceof Error) throw o; return o; }
    const u = new URL(url);
    if (u.hostname === 'www.okx.com') {
      const inst = u.searchParams.get('instId');
      if (u.pathname.endsWith('funding-rate')) return res(200, { code: '0', msg: '', data: [{ instId: inst, instType: 'SWAP', fundingRate: '0.0001', nextFundingRate: '0.00005', fundingTime: String(NOW + 3 * H), nextFundingTime: String(NOW + 11 * H), ts: String(NOW - 60_000) }] });
      if (u.pathname.endsWith('open-interest')) return res(200, { code: '0', msg: '', data: [{ instType: 'SWAP', instId: inst, oi: '1500000', oiCcy: '15000', oiUsd: '5000000000', ts: String(NOW - 60_000) }] });
    }
    if (u.hostname === 'data-api.binance.vision') return res(200, klines());
    if (u.hostname === 'api.alternative.me') return res(200, { data: [{ value: '35', value_classification: 'Fear', timestamp: String(Math.floor((NOW - 60_000) / 1000)), time_until_update: '3600' }] });
    if (u.hostname === 'mempool.space' && u.pathname.includes('fees')) return res(200, { fastestFee: 12, halfHourFee: 9, hourFee: 6, economyFee: 3, minimumFee: 1 });
    if (u.hostname === 'mempool.space') return res(200, { currentHashrate: 7.5e20, currentDifficulty: 1.1e14, hashrates: [{ timestamp: Math.floor((NOW - H) / 1000), avgHashrate: 7.5e20 }], difficulty: [] });
    if (u.hostname === 'api.llama.fi') return res(200, [{ name: 'Ethereum', tvl: 6e10 }, { name: 'Solana', tvl: 8e9 }, { name: 'Bitcoin', tvl: 5e9 }]);
    if (u.hostname === 'www.federalreserve.gov') return res(200, RSS);
    return res(404, 'x');
  };
  f.calls = calls;
  return f;
}
const gov = (usage = emptyUsage()) => createGovernor({ usage, now: () => NOW });
const run = (fetchImpl, over = {}) => collectSlot({ slot: '07', day: DAY, nowMs: NOW, governor: gov(), fetchImpl, sleep: async () => {}, random: () => 0, now: () => NOW, ...over });
// 07h coleta as de 1×/dia também (TVL, hashrate, F&G...). Para a janela de 12h usamos slot '12' nas leituras de mercado.
const run12 = (fetchImpl, over = {}) => run(fetchImpl, { slot: '12', ...over });

describe('flags: independentes e DESLIGADAS por padrão', () => {
  it('só o valor exato "on" liga; qualquer outra coisa desliga', () => {
    expect(resolveV2Flags({})).toEqual({ collect: false, bulletins: false, telegram: false });
    expect(resolveV2Flags({ CONTEXT_V2_COLLECT: 'on' })).toEqual({ collect: true, bulletins: false, telegram: false });
    for (const v of ['ON', 'On', 'true', '1', 'yes', ' on', 'on ', '', 'off', undefined]) expect(resolveV2Flags({ CONTEXT_V2_COLLECT: v, CONTEXT_V2_BULLETINS: v, CONTEXT_V2_TELEGRAM: v }), String(v)).toEqual({ collect: false, bulletins: false, telegram: false });
    expect(resolveV2Flags(undefined)).toEqual({ collect: false, bulletins: false, telegram: false });
  });
});

describe('collectSlot', () => {
  it('tudo no ar: todas as fontes "ok" e leituras de cada tipo, com o mercado correto', async () => {
    const r = await run(fakeFetch());
    expect(Object.values(r.runStatus).every((v) => v === 'ok')).toBe(true);
    const metrics = new Set(r.records.map((x) => x.metric));
    for (const m of ['funding_rate_current', 'open_interest_usd', 'open_interest_contracts', 'open_interest_base', 'spot_window_change_pct', 'fear_greed_index', 'btc_fee_fastest_sat_vb', 'btc_hashrate_hps', 'tvl_usd']) expect(metrics.has(m), m).toBe(true);
    expect(new Set(r.records.filter((x) => x.metric === 'spot_window_change_pct').map((x) => x.market))).toEqual(new Set(['spot']));
    expect(r.news).toHaveLength(1);
    expect(r.rejected).toEqual({});
  });
  it('só as fontes devidas: 07h pega as de 1×/dia; 12h só as de 3×/dia', () => {
    expect(dueSources('07').map((s) => s.id)).toEqual(expect.arrayContaining(['alternative-me-fng', 'defillama-chains', 'mempool-hashrate']));
    expect(dueSources('12').map((s) => s.id)).not.toContain('alternative-me-fng');
    expect(dueSources('12').map((s) => s.id)).toEqual(expect.arrayContaining(['okx-funding-current', 'okx-open-interest', 'binance-spot-klines-1h']));
  });
  it('UMA fonte quebra (503): as outras seguem e o estado diz qual caiu', async () => {
    const f = fakeFetch((u) => (u.includes('okx.com') ? res(503, 'x') : undefined));
    const r = await run12(f);
    expect(r.runStatus['okx-funding-current']).toBe('indisponível (http_503)');
    expect(r.runStatus['binance-spot-klines-1h']).toBe('ok');
    expect(r.records.some((x) => x.metric === 'spot_window_change_pct')).toBe(true);
    expect(r.records.some((x) => x.provider === 'okx')).toBe(false);
  });
  it('TODAS caem (403): nenhuma exceção, nenhuma leitura, UMA chamada por fonte+moeda (não insiste nem contorna)', async () => {
    const f = fakeFetch(() => res(403, 'Forbidden'));
    const r = await run(f);
    expect(r.records).toEqual([]);
    expect(Object.values(r.runStatus).every((v) => v.startsWith('indisponível'))).toBe(true);
    // 403 abre o disjuntor do provedor NA HORA: a OKX recebe UM pedido só (funding BTC); OI, ETH e SOL nem saem
    expect(f.calls.filter((u) => u.includes('okx.com'))).toHaveLength(1);
    const hosts = f.calls.map((u) => new URL(u).hostname);
    for (const h of new Set(hosts)) expect(hosts.filter((x) => x === h).length, h).toBe(1);
  });
  it('HTML em vez de JSON, JSON incompleto, formato mudado, valores absurdos: viram estados, nunca leituras', async () => {
    for (const bad of [res(200, '<!DOCTYPE html><html>captcha</html>'), res(200, '{"data":['), res(200, { totalmente: 'outro formato' }), res(200, [])]) {
      const r = await run12(fakeFetch((u) => (u.includes('okx.com') ? bad : undefined)));
      expect(r.records.some((x) => x.provider === 'okx')).toBe(false);
      expect(r.runStatus['okx-funding-current']).toMatch(/^indisponível/);
    }
    const absurd = fakeFetch((u) => (u.includes('okx.com/api/v5/public/funding-rate?') ? res(200, { code: '0', msg: '', data: [{ instId: new URL(u).searchParams.get('instId'), fundingRate: '5', nextFundingRate: '', fundingTime: String(NOW), ts: String(NOW - 60_000) }] }) : undefined));
    const r = await run12(absurd);
    expect(r.rejected.value_out_of_range).toBeGreaterThan(0); // 500% de funding = unidade errada: recusado pela validação
    expect(r.records.some((x) => x.metric === 'funding_rate_current')).toBe(false);
  });
  it('velas com buraco: a variação NÃO é calculada (nunca interpola) e o motivo aparece', async () => {
    const f = fakeFetch((u) => (u.includes('binance.vision') ? res(200, klines().filter((k) => k[0] !== W.startMs + 2 * H)) : undefined));
    const r = await run12(f);
    expect(r.records.some((x) => x.metric === 'spot_window_change_pct')).toBe(false);
    expect(r.runStatus['binance-spot-klines-1h']).toMatch(/janela:gap/);
  });
  it('feed de notícia em HTML/DOCTYPE: indisponível, nunca notícia', async () => {
    for (const body of ['<!doctype html><html>x</html>', '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><rss><channel/></rss>']) {
      const r = await run12(fakeFetch((u) => (u.includes('federalreserve.gov') ? res(200, body) : undefined)));
      expect(r.news).toEqual([]);
      expect(r.runStatus['fed-press']).toMatch(/^indisponível/);
    }
  });
  it('teto diário zerado: nada é pedido e tudo vira "denied" (consumo nunca ultrapassa)', async () => {
    const g = createGovernor({ usage: emptyUsage(), now: () => NOW, dailyCap: 0 });
    const f = fakeFetch();
    const r = await run12(f, { governor: g });
    expect(f.calls).toHaveLength(0);
    expect(Object.values(r.runStatus).every((v) => v.includes('denied:'))).toBe(true);
  });
  it('mercados ficam separados nas leituras (nada de misturar Spot, perpétuo e USD/moeda/contrato)', async () => {
    const r = await run(fakeFetch());
    const units = new Set(r.records.filter((x) => x.metric.startsWith('open_interest')).map((x) => x.unit));
    expect(units).toEqual(new Set(['contracts', 'base_coin', 'usd']));
    expect(new Set(r.records.filter((x) => x.provider === 'okx').map((x) => x.market)).size).toBe(1);
    expect(r.records.filter((x) => x.provider === 'binance').every((x) => x.market === 'spot')).toBe(true);
  });
});

describe('CLI (com diretório temporário e fetch falso)', () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ctxv2-'));
  const listAll = (dir) => { const out = []; const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else out.push(path.relative(dir, p)); } }; walk(dir); return out.sort(); };
  const run$ = (argv, env = {}, f = fakeFetch()) => { const out = []; const err = []; return main(argv, env, { fetchImpl: f, now: () => NOW, out: (x) => out.push(x), err: (x) => err.push(x) }).then((code) => ({ code, out: out.join('\n'), err: err.join('\n'), f })); };
  const AG = ['--agora', new Date(NOW).toISOString()];

  it('simular --live imprime o boletim e NÃO grava nada, nem com a flag de coleta ligada', async () => {
    const dir = tmp();
    const r = await run$(['simular', '--slot', '12', '--live', '--dir', dir, ...AG], { CONTEXT_V2_COLLECT: 'on' });
    expect(r.code).toBe(0);
    expect(r.out).toContain('SIMULAÇÃO');
    expect(r.out).toContain('Nada foi enviado ao Telegram e nada foi gravado');
    expect(listAll(dir)).toEqual([]);
    expect(r.f.calls.length).toBeGreaterThan(0);
  });
  it('rodada fora da janela de coleta: o aviso diz a causa REAL (nada coletado agora entra) e as janelas certas, sem sugerir `auto` como cura', async () => {
    const tarde = ['--agora', new Date(W.endMs + 4 * 3_600_000).toISOString()];
    const r = await run$(['simular', '--slot', '12', '--live', '--dir', tmp(), ...tarde]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('Atenção');
    expect(r.out).toMatch(/NADA coletado agora entra/);
    expect(r.out).toMatch(/07h → de 07h às 10h[\s\S]*12h → de 12h às 15h[\s\S]*21h → de 21h às 00h/);
    expect(r.out).toContain('as fontes respondem'); // a tabela segue valendo como teste das fontes
    expect(r.out).not.toMatch(/Simule o boletim mais recente/);
    const dentro = await run$(['simular', '--slot', '12', '--live', '--dir', tmp(), ...AG]); // 5 min depois do fim: dentro da janela
    expect(dentro.out).not.toContain('Atenção');
  });
  it('simular sem --live NÃO faz rede', async () => {
    const r = await run$(['simular', '--slot', '12', '--dir', tmp(), ...AG]);
    expect(r.code).toBe(0);
    expect(r.f.calls).toHaveLength(0);
  });
  it('gravar é RECUSADO sem a flag, sem --gravar, sem --live ou sem --dir (exit 3, zero rede, zero arquivo)', async () => {
    const dir = tmp();
    for (const [argv, env] of [
      [['gravar', '--slot', '12', '--live', '--gravar', '--dir', dir, ...AG], {}],
      [['gravar', '--slot', '12', '--live', '--gravar', '--dir', dir, ...AG], { CONTEXT_V2_COLLECT: 'true' }],
      [['gravar', '--slot', '12', '--live', '--dir', dir, ...AG], { CONTEXT_V2_COLLECT: 'on' }],
      [['gravar', '--slot', '12', '--gravar', '--dir', dir, ...AG], { CONTEXT_V2_COLLECT: 'on' }],
      [['gravar', '--slot', '12', '--live', '--gravar', ...AG], { CONTEXT_V2_COLLECT: 'on' }],
    ]) {
      const r = await run$(argv, env);
      expect(r.code).toBe(3);
      expect(r.f.calls).toHaveLength(0);
    }
    expect(listAll(dir)).toEqual([]);
  });
  it('gravar com tudo ligado grava só dentro de v2/, em arquivos mensais, sem segredo; a 2ª execução é idempotente', async () => {
    const dir = tmp();
    const argv = ['gravar', '--slot', '12', '--live', '--gravar', '--dir', dir, ...AG];
    const a = await run$(argv, { CONTEXT_V2_COLLECT: 'on' });
    expect(a.code).toBe(0);
    const files = listAll(dir);
    expect(files).toEqual(['v2/news-2026-12.json', 'v2/records-2026-12.json', 'v2/usage.json']);
    const snap = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
    for (const body of Object.values(snap)) expect(body).not.toMatch(/token|secret|chat_?id|api[_-]?key|DATABASE|https?:\/\/(?!www\.federalreserve\.gov)/i);
    const b = await run$(argv, { CONTEXT_V2_COLLECT: 'on' });
    expect(b.out).toMatch(/0 leituras novas/);
    for (const f of ['v2/records-2026-12.json', 'v2/news-2026-12.json']) expect(fs.readFileSync(path.join(dir, f), 'utf8')).toBe(snap[f]); // mesmos bytes
    // o consumo foi contado e persistiu entre as execuções
    const usage = JSON.parse(fs.readFileSync(path.join(dir, 'v2/usage.json'), 'utf8'));
    expect(usage.monthTotal).toBe(a.f.calls.length + b.f.calls.length);
  });
  it('mês no teto de crescimento: a gravação falha FECHADA (exit 4, sem texto de erro) e o arquivo do mês fica como estava', async () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, 'v2'));
    const month = emptyMonth('2026-12');
    for (let i = 0; i < RECORDS_MAX_PER_MONTH; i += 1) month.records.push(normalizeRecord({ provider: 'okx', metric: 'funding_rate_current', subject: 'BTC', instrument: 'BTC-USDT-SWAP', value: 0.00001 + i * 1e-9, eventTimeMs: NOW - 3 * 86_400_000 - i * 1000 }, { collectedAtMs: NOW }));
    const file = path.join(dir, 'v2/records-2026-12.json');
    fs.writeFileSync(file, serializeMonth(month));
    const before = fs.readFileSync(file, 'utf8');
    const r = await run$(['gravar', '--slot', '12', '--live', '--gravar', '--dir', dir, ...AG], { CONTEXT_V2_COLLECT: 'on' });
    expect(r.code).toBe(4);
    expect(r.err).toContain('gravação interrompida');
    expect(r.err).not.toMatch(/at |Error:|\/tmp/); // sem pilha nem caminho
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  });
  it('boletim offline lê só o que está guardado (nenhuma rede) e traz os números gravados', async () => {
    const dir = tmp();
    await run$(['gravar', '--slot', '12', '--live', '--gravar', '--dir', dir, ...AG], { CONTEXT_V2_COLLECT: 'on' });
    const r = await run$(['boletim', '--slot', '12', '--dir', dir, ...AG]);
    expect(r.f.calls).toHaveLength(0);
    expect(r.out).toMatch(/BTC \(Spot USDT, Binance\)/);
    expect(r.out).toContain('Medo e Ganância');
  });
  it('arquivo de mês corrompido na pasta não derruba nada (vira mês vazio)', async () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, 'v2'));
    fs.writeFileSync(path.join(dir, 'v2/records-2026-12.json'), '{"version":1,"month":"2026-12","records":[{"lixo":true}');
    fs.writeFileSync(path.join(dir, 'v2/usage.json'), 'não é json');
    fs.writeFileSync(path.join(dir, 'events.json'), '{{');
    const r = await run$(['boletim', '--slot', '12', '--dir', dir, ...AG]);
    expect(r.code).toBe(0);
    expect(readStore(dir, ['2026-12']).records).toEqual([]);
  });
  it('argumentos inválidos: exit 2, sem rede', async () => {
    for (const argv of [[], ['x'], ['simular', '--slot', '99'], ['simular', '--agora', 'ontem'], ['boletim', '--slot', '12']]) {
      const r = await run$(argv);
      expect(r.code, argv.join(' ')).toBe(2);
      expect(r.f.calls).toHaveLength(0);
    }
  });
  it('todas as fontes fora no CLI: ainda sai um boletim de 7 partes, código 0', async () => {
    const r = await run$(['simular', '--slot', '12', '--live', '--dir', tmp(), ...AG], {}, fakeFetch(() => res(451, 'blocked')));
    expect(r.code).toBe(0);
    expect((r.out.match(/<b>\d\) /g) ?? []).length).toBe(7);
    expect(r.out).toContain('indisponível (blocked)');
  });
});

describe('envio do boletim (remetente FALSO): falhas antes e depois do envio', () => {
  const base = () => ({ sent: emptySent(), day: DAY, slot: '12', text: 'texto', hash: 'abcdef0123456789', nowMs: NOW, telegramOn: true });
  const okSender = () => { const calls = []; const f = async (t) => { calls.push(t); return { ok: true }; }; f.calls = calls; return f; };
  const store = () => { const writes = []; const f = async (s) => { writes.push(JSON.parse(JSON.stringify(s))); }; f.writes = writes; return f; };

  it('flag desligada: nada é reservado, gravado nem enviado', async () => {
    const send = okSender(); const persist = store();
    const r = await sendBulletinOnce({ ...base(), telegramOn: false, send, persist });
    expect(r.outcome).toBe('flag_off');
    expect(send.calls).toHaveLength(0);
    expect(persist.writes).toHaveLength(0);
  });
  it('caminho feliz: reserva gravada ANTES do envio, depois confirmação; segunda tentativa não reenvia', async () => {
    const order = [];
    const send = async () => { order.push('envio'); return { ok: true }; };
    const persist = async (s) => { order.push(`grava:${s.items[sentKey(DAY, '12')].state}`); };
    const r = await sendBulletinOnce({ ...base(), send, persist });
    expect(r.outcome).toBe('sent');
    expect(order).toEqual(['grava:pending', 'envio', 'grava:sent']);
    const again = await sendBulletinOnce({ ...base(), sent: r.sent, send, persist });
    expect(again.outcome).toBe('skipped:already_sent');
    expect(order).toHaveLength(3);
  });
  it('conflito de publicação ANTES do envio (não conseguiu gravar a reserva): NÃO envia', async () => {
    const send = okSender();
    const r = await sendBulletinOnce({ ...base(), send, persist: async () => { throw new Error('non-fast-forward'); } });
    expect(r.outcome).toBe('ledger_failed_before_send');
    expect(send.calls).toHaveLength(0);
    expect(r.sent).toEqual(emptySent());
  });
  it('enviou, mas a confirmação não pôde ser gravada: o registro remoto segue pending e o próximo ciclo NÃO reenvia', async () => {
    const send = okSender();
    let n = 0;
    const persist = async () => { n += 1; if (n === 2) throw new Error('push rejeitado'); };
    const r = await sendBulletinOnce({ ...base(), send, persist });
    expect(r.outcome).toBe('sent_unrecorded');
    expect(send.calls).toHaveLength(1);
    const next = await sendBulletinOnce({ ...base(), sent: r.sent, send, persist: store() });
    expect(next.outcome).toBe('skipped:uncertain_pending');
    expect(send.calls).toHaveLength(1);
  });
  it('queda de rede/tempo esgotado no envio: estado incerto (pending), sem reenvio automático', async () => {
    const r = await sendBulletinOnce({ ...base(), send: async () => { throw new Error('ECONNRESET'); }, persist: store() });
    expect(r.outcome).toBe('uncertain');
    const send = okSender();
    expect((await sendBulletinOnce({ ...base(), sent: r.sent, send, persist: store() })).outcome).toBe('skipped:uncertain_pending');
    expect(send.calls).toHaveLength(0);
  });
  it('recusa COMPROVADA (o Telegram respondeu que não): failed e o próximo ciclo pode tentar de novo', async () => {
    const r = await sendBulletinOnce({ ...base(), send: async () => ({ ok: false, definitive: true }), persist: store() });
    expect(r.outcome).toBe('failed');
    const send = okSender();
    const again = await sendBulletinOnce({ ...base(), sent: r.sent, send, persist: store() });
    expect(again.outcome).toBe('sent');
    expect(send.calls).toHaveLength(1);
  });
  it('resposta ambígua (sem ok e sem recusa definitiva) conta como incerta', async () => {
    expect((await sendBulletinOnce({ ...base(), send: async () => ({}), persist: store() })).outcome).toBe('uncertain');
    expect((await sendBulletinOnce({ ...base(), send: async () => undefined, persist: store() })).outcome).toBe('uncertain');
  });
  it('processo morto entre a reserva e o envio: o arquivo gravado diz pending e não reenvia sozinho', async () => {
    const file = serializeSent((await sendBulletinOnce({ ...base(), send: async () => { throw new Error('kill'); }, persist: store() })).sent);
    const reloaded = parseSent(JSON.parse(file));
    const send = okSender();
    expect((await sendBulletinOnce({ ...base(), sent: reloaded, send, persist: store() })).outcome).toBe('skipped:uncertain_pending');
    expect(send.calls).toHaveLength(0);
  });
  it('Telegram fora do ar não afeta o resto: o boletim continua sendo montado normalmente', () => {
    const b = buildBulletin({ slot: '12', window: W, nowMs: NOW, records: [], simulation: true });
    expect(b.sections).toHaveLength(7);
  });
});

describe('catálogo ativo', () => {
  it('nenhuma fonte ativa tem licença não verificada', () => {
    for (const s of SOURCES.filter((x) => x.enabled)) expect(s.license, s.id).not.toBe('unverified');
  });
});
