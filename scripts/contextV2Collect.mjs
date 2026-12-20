// Contexto de Mercado V2 (item 285, addendum 46) — ORQUESTRADOR da coleta de UM boletim (07h, 12h ou 21h).
// Recebe tudo por injeção (fetch, governador, relógio): os testes rodam sem rede. NUNCA lança por falha de fonte: cada fonte vira um estado
// (`ok` ou um código) em `runStatus` e a coleta segue com as outras — o boletim sabe dizer "indisponível" (e o Sentinel nem fica sabendo).
// Nada aqui toca motor, scanner, banco ou Telegram.
import { normalizeRecord, RecordError } from './contextV2Records.mjs';
import { governedGet } from './contextV2Limits.mjs';
import { activeSources, SourceError, DEFAULT_COINS } from './contextV2Sources.mjs';
import { bulletinWindow, summarizeWindow, windowSummaryReadings } from './contextV2Windows.mjs';
import { NEWS_SOURCES, parseFeed, buildNewsRecords, NewsError } from './contextV2News.mjs';

/** Flags INDEPENDENTES, todas desligadas por padrão: só o valor exato `on` liga (maiúscula, espaço, "true", "1" = desligado). */
export function resolveV2Flags(env = {}) {
  const on = (v) => v === 'on';
  return { collect: on(env.CONTEXT_V2_COLLECT), bulletins: on(env.CONTEXT_V2_BULLETINS), telegram: on(env.CONTEXT_V2_TELEGRAM) };
}

/** As fontes devidas neste boletim: as de 3/dia em todos; as de 1/dia só no das 07h (a leitura do dia chega pela manhã). */
export function dueSources(slot, catalog) {
  return activeSources(catalog).filter((s) => s.perDay >= 3 || slot === '07');
}

/**
 * @param {{ slot:'07'|'12'|'21', day:string, nowMs:number, governor: object, fetchImpl: typeof fetch, coins?: string[], catalog?: object[],
 *   newsSources?: object[], sleep?: (ms:number)=>Promise<void>, random?: ()=>number, now?: ()=>number }} p
 */
export async function collectSlot({ slot, day, nowMs, governor, fetchImpl, coins = DEFAULT_COINS, catalog, newsSources = NEWS_SOURCES.filter((s) => s.enabled), sleep, random, now }) {
  const window = bulletinWindow(slot, day);
  const runStatus = {};
  const records = [];
  const rejected = {};
  const note = (code) => { rejected[code] = (rejected[code] ?? 0) + 1; };
  const push = (raw) => {
    try {
      const filled = raw.eventTimeMs == null ? { ...raw, eventTimeMs: nowMs, eventTimeKind: 'collection' } : raw;
      records.push(normalizeRecord(filled, { collectedAtMs: nowMs }));
    } catch (err) {
      note(err instanceof RecordError ? err.code : 'record_error');
    }
  };
  const opts = { governor, fetchImpl, sleep, random, now };

  for (const src of dueSources(slot, catalog)) {
    const subjects = src.perCoin ? coins : [null];
    let okCount = 0;
    let firstErr = null; // o PRIMEIRO erro é o que explica (os seguintes costumam ser só "disjuntor aberto")
    for (const coin of subjects) {
      const r = await governedGet({ ...opts, provider: src.provider, url: src.url({ coin }), priority: src.priority });
      if (!r.ok) { firstErr ??= r.error; continue; }
      try {
        const parsed = src.parse(r.json, { coin, nowMs });
        if (src.kind === 'candles') {
          const s = window ? summarizeWindow(parsed, window, nowMs) : { ok: false, reason: 'no_window' };
          if (!s.ok) { firstErr ??= `janela:${s.reason}`; continue; }
          for (const x of windowSummaryReadings(s, window, coin)) push(x);
        } else {
          for (const x of parsed) push({ ...x, provider: src.provider });
        }
        okCount += 1;
      } catch (err) {
        firstErr ??= err instanceof SourceError ? `formato:${err.code}` : 'erro_interno';
      }
    }
    runStatus[src.id] = okCount === subjects.length ? 'ok' : okCount > 0 ? `parcial (${okCount}/${subjects.length}; primeiro erro: ${firstErr})` : `indisponível (${firstErr})`;
  }

  // Notícias oficiais (RSS): 1 consulta por fonte por boletim.
  const feeds = [];
  for (const ns of newsSources) {
    const r = await governedGet({ ...opts, provider: ns.provider, url: ns.url, priority: 'low', as: 'text' });
    if (!r.ok) { runStatus[ns.id] = `indisponível (${r.error})`; continue; }
    try {
      feeds.push({ source: ns, items: parseFeed(r.text, { linkHosts: ns.linkHosts, nowMs }) });
      runStatus[ns.id] = 'ok';
    } catch (err) {
      runStatus[ns.id] = `indisponível (formato:${err instanceof NewsError ? err.code : 'erro_interno'})`;
    }
  }
  const news = buildNewsRecords(feeds, nowMs);
  return { window, records, news: news.records, newsStats: news.stats, runStatus, rejected };
}
