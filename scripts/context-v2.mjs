#!/usr/bin/env node
// CLI do Contexto de Mercado V2 (item 285, addendum 46). A lógica mora nos módulos `scripts/contextV2*.mjs` (testáveis sem rede); aqui só se lê, busca e imprime.
//
// Comandos:
//   simular  --slot 07|12|21|auto [--dir <pasta context-data>] [--agora <ISO>] --live
//            Coleta AO VIVO (read-only, GET público, pelo governador de consumo), monta o boletim e IMPRIME. NADA é gravado e NADA é enviado.
//            Sem `--live` não faz rede: só relê o que já está em `--dir`. É o que roda o workflow `context-v2.yml` (manual).
//   boletim  --slot 07|12|21|auto --dir <pasta> [--agora <ISO>]
//            Monta o boletim SÓ do que já está guardado (sem rede) e imprime. Nunca envia.
//   gravar   --slot 07|12|21|auto --dir <pasta> --live --gravar
//            Coleta ao vivo e GRAVA `v2/records-AAAA-MM.json`, `v2/news-AAAA-MM.json` e `v2/usage.json` em `--dir`. Exige a flag `CONTEXT_V2_COLLECT=on`
//            (desligada por padrão) — sem ela recusa. Nenhum workflow chama este comando nesta entrega (Fase F, depende de aprovação do proprietário).
// Não existe comando de envio: o Telegram do boletim (flag `CONTEXT_V2_TELEGRAM`) é a Fase F e depende de aprovação; o registro de envio e a
// reserva já existem em `contextV2Store.mjs` e são testados com um remetente falso.
// Sem banco, sem Telegram, sem segredo. A saída vai para um log PÚBLICO: só dados de mercado públicos, contagens e códigos.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createGovernor, sanitizeUsage } from './contextV2Limits.mjs';
import { collectSlot, resolveV2Flags } from './contextV2Collect.mjs';
import { bulletinWindow, latestDueSlot, SLOTS, isDateStr } from './contextV2Windows.mjs';
import { buildBulletin } from './contextV2Bulletin.mjs';
import { parseMonth, appendRecords, emptyMonth, serializeMonth, recordsFile, groupByMonth, pruneMonths, monthOf } from './contextV2Store.mjs';
import { parseNewsMonth, appendNews, emptyNewsMonth, newsFile } from './contextV2News.mjs';
import { parseEvents } from '../src/lib/marketContextBand.js';

const V2_DIR = 'v2';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) { args._ = [...(args._ ?? []), argv[i]]; continue; }
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { args[key] = next; i += 1; } else args[key] = true;
  }
  return args;
}

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

/** Lê os meses pedidos (records e notícias) de `<dir>/v2`. Arquivo ausente/ilegível = mês vazio. */
export function readStore(dir, months) {
  const records = [];
  const news = [];
  for (const m of months) {
    records.push(...parseMonth(readJson(path.join(dir, V2_DIR, recordsFile(m))), m).month.records);
    news.push(...parseNewsMonth(readJson(path.join(dir, V2_DIR, newsFile(m))), m).items);
  }
  return { records, news };
}

/** Os meses (AAAA-MM) tocados por [fromMs, toMs]. */
export function monthsBetween(fromMs, toMs) {
  const out = new Set();
  for (let t = fromMs; t <= toMs; t += 20 * 86_400_000) out.add(monthOf(t));
  out.add(monthOf(toMs));
  return [...out].sort();
}

function resolveSlot(slotArg, nowMs) {
  if (slotArg === 'auto' || slotArg === undefined) return latestDueSlot(nowMs);
  if (!SLOTS.includes(String(slotArg))) return null;
  // O dia do boletim é o dia de Brasília de `agora` (se o horário do boletim ainda não passou, vale o de ontem para 21h).
  const due = latestDueSlot(nowMs);
  const day = due.day;
  const w = bulletinWindow(String(slotArg), day);
  if (w && nowMs >= w.endMs) return { slot: String(slotArg), day };
  const prev = new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return { slot: String(slotArg), day: prev };
}

const prevSlot = (slot, day) => {
  if (slot === '21') return { slot: '12', day };
  if (slot === '12') return { slot: '07', day };
  return { slot: '21', day: new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) };
};

/** Escreve o que mudou (arquivos de mês + ledger). Devolve um resumo só com contagens. Nunca apaga mês sem `pruneMonths`. */
export function writeStore(dir, { records, news, usage, nowMs }) {
  const v2 = path.join(dir, V2_DIR);
  fs.mkdirSync(v2, { recursive: true });
  const summary = { added: 0, duplicates: 0, quarantined: 0, rejected: 0, newsAdded: 0, filesWritten: 0, pruned: 0 };
  for (const [m, recs] of groupByMonth(records)) {
    const file = path.join(v2, recordsFile(m));
    const cur = parseMonth(readJson(file), m).month;
    const r = appendRecords(cur ?? emptyMonth(m), recs);
    for (const k of ['added', 'duplicates', 'quarantined', 'rejected']) summary[k] += r[k];
    if (r.changed) { fs.writeFileSync(file, serializeMonth(r.month)); summary.filesWritten += 1; }
  }
  const nByMonth = new Map();
  for (const n of news) { const m = n.publishedAt.slice(0, 7); if (!nByMonth.has(m)) nByMonth.set(m, []); nByMonth.get(m).push(n); }
  for (const [m, items] of nByMonth) {
    const file = path.join(v2, newsFile(m));
    const cur = parseNewsMonth(readJson(file), m);
    const r = appendNews(cur ?? emptyNewsMonth(m), items);
    summary.newsAdded += r.added;
    if (r.changed) { fs.writeFileSync(file, `${JSON.stringify(r.month, null, 1)}\n`); summary.filesWritten += 1; }
  }
  fs.writeFileSync(path.join(v2, 'usage.json'), `${JSON.stringify(usage, null, 1)}\n`);
  const existing = fs.readdirSync(v2).map((n) => n.match(/^records-(\d{4}-\d{2})\.json$/)?.[1]).filter(Boolean);
  for (const old of pruneMonths(existing, nowMs)) { fs.rmSync(path.join(v2, recordsFile(old))); summary.pruned += 1; }
  return summary;
}

function renderReport({ slot, window, bulletin, runStatus, rejected, usage, newsStats, mode, nowMs, asOfMs }) {
  const lines = [`## Contexto V2 — ${mode} — boletim ${slot} (${window.day})`, ''];
  if (asOfMs > window.endMs + 3 * 3_600_000) {
    lines.push(
      '> Atenção: esta rodada foi feita mais de 3 h DEPOIS do fim da janela deste boletim. Pela regra "só o que já era conhecido" (corte = fim da janela + 3 h), NADA coletado agora entra nele: mercado, funding, posições em aberto, sentimento, on-chain e TVL aparecem como "sem dado". Isso é a regra funcionando, não uma falha das fontes.',
      '> Para ver um boletim COM dados, rode dentro da janela de coleta do horário (Brasília): 07h → de 07h às 10h · 12h → de 12h às 15h · 21h → de 21h às 00h. A opção `auto` apenas escolhe o último horário já vencido: fora dessas janelas ela cai neste caso.',
      '> A tabela de fontes abaixo continua valendo como teste de que as fontes respondem.',
      '',
    );
  }
  lines.push('| Fonte | Estado |', '|---|---|');
  for (const [id, st] of Object.entries(runStatus)) lines.push(`| ${id} | ${st} |`);
  if (!Object.keys(runStatus).length) lines.push('| (nenhuma consulta feita) | — |');
  const rej = Object.entries(rejected ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ');
  if (rej) lines.push('', `Leituras recusadas pela validação: ${rej}.`);
  if (newsStats) lines.push('', `Notícias: ${newsStats.kept} mantidas · descartadas: rumor ${newsStats.dropped.rumor}, sensacionalista ${newsStats.dropped.sensacionalista}, duplicada ${newsStats.dropped.duplicada}.`);
  if (usage) lines.push('', `Consumo (governador): ${usage.monthTotal} requisições no mês · hoje ${usage.days[new Date(nowMs).toISOString().slice(0, 10)]?.total ?? 0}.`);
  lines.push('', '### Boletim (texto que iria ao Telegram, em HTML)', '', '```html', bulletin.text, '```', '', `Tamanho: ${bulletin.text.length} caracteres (limite 4096) · seções: ${bulletin.sections.length}${bulletin.truncated ? ' · ABREVIADO' : ''}.`);
  lines.push('', '**Nada foi enviado ao Telegram e nada foi gravado.**');
  return lines.join('\n');
}

export async function main(argv = process.argv.slice(2), env = process.env, { fetchImpl = globalThis.fetch, now = Date.now, out = console.log, err = console.error } = {}) {
  const args = parseArgs(argv);
  const cmd = args._?.[0];
  if (!['simular', 'boletim', 'gravar'].includes(cmd)) { err('[context-v2] comando: simular | boletim | gravar'); return 2; }
  const nowMs = typeof args.agora === 'string' ? Date.parse(args.agora) : now();
  if (!Number.isFinite(nowMs)) { err('[context-v2] --agora inválido'); return 2; }
  const resolved = resolveSlot(args.slot, nowMs);
  if (!resolved || !isDateStr(resolved.day)) { err('[context-v2] --slot deve ser 07, 12, 21 ou auto'); return 2; }
  const { slot, day } = resolved;
  const window = bulletinWindow(slot, day);
  if (!window) { err('[context-v2] janela inválida'); return 2; }
  const prev = prevSlot(slot, day);
  const prevWindow = bulletinWindow(prev.slot, prev.day);
  const dir = typeof args.dir === 'string' ? args.dir : null;
  const flags = resolveV2Flags(env);

  if (cmd === 'gravar' && !(flags.collect && args.gravar === true && args.live === true && dir)) {
    err('[context-v2] gravar exige CONTEXT_V2_COLLECT=on, --live, --gravar e --dir. Nada foi feito.');
    return 3;
  }
  if (cmd === 'boletim' && !dir) { err('[context-v2] boletim exige --dir'); return 2; }

  const months = monthsBetween(prevWindow.startMs - 86_400_000, nowMs);
  const stored = dir ? readStore(dir, months) : { records: [], news: [] };
  const usage = sanitizeUsage(dir ? readJson(path.join(dir, V2_DIR, 'usage.json')) : null);
  const eventsRaw = dir ? readJson(path.join(dir, 'events.json')) : null;
  // null = agenda NÃO carregada (sem --dir, arquivo ausente ou ilegível): o boletim então diz "informação insuficiente" em vez de afirmar "nenhum evento".
  let events = null;
  try { events = eventsRaw ? parseEvents(eventsRaw) : null; } catch { events = null; }

  let collected = { records: [], news: [], runStatus: {}, rejected: {}, newsStats: null };
  const governor = createGovernor({ usage, now: () => nowMs });
  if (cmd !== 'boletim' && args.live === true) {
    collected = await collectSlot({ slot, day, nowMs, governor, fetchImpl });
  }
  const records = [...stored.records, ...collected.records];
  const news = [...stored.news, ...collected.news];
  // Ao vivo, a coleta leva segundos e os horários do provedor (`ts`) podem ser MAIS NOVOS que o `nowMs` do início: o boletim usa o relógio
  // de DEPOIS da coleta (achado na validação ao vivo: o open interest, com `ts` posterior ao início, ficava de fora). Com `--agora` fixo, vale o fixo.
  const asOfMs = typeof args.agora === 'string' || args.live !== true ? nowMs : Math.max(nowMs, now());
  const bulletin = buildBulletin({ slot, window, prevWindow, nowMs: asOfMs, records, news, events, runStatus: collected.runStatus, simulation: cmd !== 'gravar' });
  out(renderReport({ slot, window, bulletin, runStatus: collected.runStatus, rejected: collected.rejected, usage: governor.usage, newsStats: collected.newsStats, mode: cmd, nowMs, asOfMs }));

  if (cmd === 'gravar') {
    let s;
    try {
      s = writeStore(dir, { records: collected.records, news: collected.news, usage: governor.snapshot(), nowMs });
    } catch {
      // Teto de crescimento do mês (ou disco): falha FECHADA e sem texto de erro (o log é público). O que já estava gravado fica como estava.
      err('[context-v2] gravação interrompida: o mês passou do teto de registros (proteção contra crescimento descontrolado) ou o disco recusou. Nada novo foi confirmado.');
      return 4;
    }
    out(`\nGravado em ${V2_DIR}/: ${s.added} leituras novas · ${s.duplicates} repetidas · ${s.quarantined} em quarentena · ${s.rejected} recusadas · ${s.newsAdded} notícias novas · ${s.filesWritten} arquivo(s) · ${s.pruned} mês(es) antigo(s) removido(s).`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => { process.exitCode = code; });
}
