// Medição do crescimento do Git do Contexto V2 (item 285, addendum 46). Rodar: `node docs/experiments/context-v2-growth-sim.mjs [dias] [multiplicador]`.
// Simula N dias de coleta (3 boletins/dia = 3 commits/dia, como o coletor faria), grava `v2/records-AAAA-MM.json` e `v2/news-AAAA-MM.json` num repositório Git
// TEMPORÁRIO, faz um commit por boletim e mede o `.git` (solto, e depois de `git gc`). Os valores são sintéticos (semente fixa); o FORMATO e a QUANTIDADE
// de leituras por boletim são os medidos ao vivo em 2026-12-20 (30 no boletim das 07h, 21 nos das 12h e 21h). Não grava nada no repositório do projeto.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { normalizeRecord } from '../../scripts/contextV2Records.mjs';
import { appendRecords, emptyMonth, serializeMonth, monthOf } from '../../scripts/contextV2Store.mjs';

const DAYS = Number(process.argv[2] ?? 31);
const MULT = Number(process.argv[3] ?? 1);
let seed = 12345;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const H = 3_600_000;
const COINS = ['BTC', 'ETH', 'SOL'];
const start = Date.UTC(2026, 11, 1);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctxv2-growth-'));
const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
git('init', '-q');
git('config', 'user.email', 'x@example.invalid');
git('config', 'user.name', 'x');
fs.mkdirSync(path.join(dir, 'v2'));

const months = new Map();
const mk = (raw, at) => normalizeRecord(raw, { collectedAtMs: at });
function slotRecords(slotIdx, at) {
  const out = [];
  for (const c of COINS) {
    out.push(mk({ provider: 'okx', metric: 'funding_rate_current', subject: c, instrument: `${c}-USDT-SWAP`, value: (rnd() - 0.4) * 0.0002, eventTimeMs: at - 60_000 }, at));
    const oi = 1e9 * (1 + rnd());
    out.push(mk({ provider: 'okx', metric: 'open_interest_contracts', subject: c, instrument: `${c}-USDT-SWAP`, value: oi / 100, eventTimeMs: at - 30_000 }, at));
    out.push(mk({ provider: 'okx', metric: 'open_interest_base', subject: c, instrument: `${c}-USDT-SWAP`, value: oi / 5e4, eventTimeMs: at - 30_000 }, at));
    out.push(mk({ provider: 'okx', metric: 'open_interest_usd', subject: c, instrument: `${c}-USDT-SWAP`, value: oi, eventTimeMs: at - 30_000 }, at));
    out.push(mk({ provider: 'binance', metric: 'spot_window_change_pct', subject: c, instrument: `${c}USDT`, value: (rnd() - 0.5) * 3, eventTimeMs: at - 5 * 60_000 }, at));
    out.push(mk({ provider: 'binance', metric: 'spot_window_taker_buy_ratio', subject: c, instrument: `${c}USDT`, value: 0.45 + rnd() * 0.1, eventTimeMs: at - 5 * 60_000 }, at));
    out.push(mk({ provider: 'binance', metric: 'spot_window_quote_volume', subject: c, instrument: `${c}USDT`, value: Math.round(1e8 * (1 + rnd())), eventTimeMs: at - 5 * 60_000 }, at));
  }
  for (const m of ['btc_fee_fastest_sat_vb', 'btc_fee_half_hour_sat_vb', 'btc_fee_hour_sat_vb']) out.push(mk({ provider: 'mempool', metric: m, subject: 'BTC', instrument: null, value: Math.round(1 + rnd() * 20), eventTimeMs: at }, at));
  if (slotIdx === 0) {
    out.push(mk({ provider: 'alternative_me', metric: 'fear_greed_index', subject: 'CRYPTO', instrument: null, value: Math.round(rnd() * 100), eventTimeMs: at - H }, at));
    out.push(mk({ provider: 'mempool', metric: 'btc_hashrate_hps', subject: 'BTC', instrument: null, value: 9e20 * (1 + rnd() * 0.02), eventTimeMs: at - H }, at));
    out.push(mk({ provider: 'mempool', metric: 'btc_difficulty', subject: 'BTC', instrument: null, value: 1.3e14 * (1 + rnd() * 0.01), eventTimeMs: at - H }, at));
    for (const c of ['ETH', 'SOL', 'BTC']) out.push(mk({ provider: 'defillama', metric: 'tvl_usd', subject: c, instrument: null, value: 1e9 * (1 + rnd() * 30), eventTimeMs: at }, at));
  }
  return out;
}
let commits = 0;
for (let d = 0; d < DAYS; d += 1) {
  for (let s = 0; s < 3; s += 1) {
    const at = start + d * 24 * H + [10, 15, 24][s] * H + 5 * 60_000;
    // multiplicador > 1 = mais ativos (moedas) por boletim, aproximado repetindo as leituras com assunto distinto não é possível: escala o NÚMERO de moedas.
    let recs = slotRecords(s, at);
    for (let k = 1; k < MULT; k += 1) recs = recs.concat(slotRecords(s, at).map((r) => mk({ ...r, value: r.value, subject: `${r.subject}${k}`, instrument: r.instrument ? `${r.instrument}${k}`.replace(/[^A-Za-z0-9_.-]/g, '') : null, eventTimeMs: Date.parse(r.eventTime) }, at)));
    const byMonth = new Map();
    for (const r of recs) { const m = monthOf(r.eventTime); byMonth.set(m, [...(byMonth.get(m) ?? []), r]); }
    for (const [m, rs] of byMonth) {
      const cur = months.get(m) ?? emptyMonth(m);
      const res = appendRecords(cur, rs);
      months.set(m, res.month);
      fs.writeFileSync(path.join(dir, 'v2', `records-${m}.json`), serializeMonth(res.month));
    }
    git('add', '-A');
    git('-c', 'commit.gpgsign=false', 'commit', '-q', '-m', `v2 ${d}-${s}`);
    commits += 1;
  }
}
const du = () => Number(execFileSync('du', ['-sk', path.join(dir, '.git')]).toString().split('\t')[0]);
const loose = du();
git('gc', '-q');
const packed = du();
const files = fs.readdirSync(path.join(dir, 'v2')).map((n) => `${n}: ${fs.statSync(path.join(dir, 'v2', n)).size} B`);
console.log(JSON.stringify({ dias: DAYS, multiplicador: MULT, commits, arquivos: files, gitSoltoKB: loose, gitAposGcKB: packed }, null, 1));
fs.rmSync(dir, { recursive: true, force: true });
