// Contexto de Mercado V2 (item 285, addendum 46) — ARMAZENAMENTO na branch pública `context-data`.
// Parte PURA (as funções recebem e devolvem objetos; a CLI é quem lê/grava arquivo). Decisões:
//  - arquivos SEGMENTADOS POR MÊS (`v2/records-AAAA-MM.json`): o histórico cresce em arquivos separados e o mês antigo deixa de ser reescrito;
//  - DEDUPLICAÇÃO pelo hash do conteúdo: a mesma leitura coletada duas vezes não vira registro novo (nem commit novo: `appendRecords` devolve `changed:false`);
//  - QUARENTENA: mesma série + mesmo horário de evento com VALOR DIFERENTE = conflito. O primeiro valor fica; o segundo vai para `quarantine` (nunca sobrescreve);
//  - RETENÇÃO: `pruneMonths` mantém os últimos N meses (padrão 13); o corte é por mês inteiro, nunca no meio de um arquivo;
//  - DOIS escritores, DOIS arquivos: o coletor grava `records-*.json`/`usage.json`; o enviador de boletim grava SÓ `bulletins-sent.json`. Nenhum arquivo tem dois
//    escritores, então coletor e alerta não se atropelam (e o push de cada um faz fetch+rebase, sem --force, como o context-alert.yml);
//  - REGISTRO DE ENVIO com 3 estados (`reserveSend` → `confirmSent` | `failSend`): a reserva é gravada ANTES do envio. Se o processo morrer entre a reserva e a
//    confirmação, o estado fica `pending` = "estado incerto": NÃO reenvia sozinho (poderia duplicar) e o relatório avisa. Falha comprovada (`failed`) pode tentar de novo.
// Público: lista FECHADA de campos (`assertPublicRecord`), sem payload cru, sem chat, sem segredo, sem dado de operação.
import { assertPublicRecord, seriesKey, ageOf, V2_VERSION } from './contextV2Records.mjs';

export const RECORDS_RETENTION_MONTHS = 13;
export const QUARANTINE_MAX = 200;
export const RECORDS_MAX_PER_MONTH = 6000;

export const monthOf = (isoOrMs) => new Date(isoOrMs).toISOString().slice(0, 7);
export const recordsFile = (month) => `records-${month}.json`;
export const emptyMonth = (month) => ({ version: V2_VERSION, month, records: [], quarantine: [] });

/** Lê um arquivo de mês: formato inesperado = mês vazio (nunca lança). Registro que não passa na trava pública é DESCARTADO (e contado). */
export function parseMonth(json, month) {
  const out = emptyMonth(month);
  if (!json || typeof json !== 'object' || json.version !== V2_VERSION || json.month !== month) return { month: out, dropped: json ? 1 : 0 };
  let dropped = 0;
  for (const k of ['records', 'quarantine']) {
    for (const r of Array.isArray(json[k]) ? json[k] : []) {
      try { out[k].push(assertPublicRecord(r)); } catch { dropped += 1; }
    }
  }
  return { month: out, dropped };
}

/**
 * Acrescenta leituras a um mês. Devolve `{ month, added, duplicates, quarantined, changed, rejected }`.
 *  - mesmo hash já gravado → duplicata (ignora);
 *  - mesma série e MESMO horário de evento, valor diferente → quarentena (o gravado fica; o novo vai para `quarantine` com `validity: 'quarantined'`);
 *  - registro fora da trava pública → rejeitado (contado, nunca gravado).
 * O resultado é ordenado (série, horário) para que a mesma entrada gere o MESMO arquivo byte a byte.
 */
export function appendRecords(month, records) {
  const next = { ...month, records: [...month.records], quarantine: [...month.quarantine] };
  const byHash = new Set(next.records.map((r) => r.hash));
  const byEvent = new Map(next.records.map((r) => [`${seriesKey(r)}|${r.eventTime}`, r]));
  const qHashes = new Set(next.quarantine.map((r) => `${r.hash}|${r.collectedAt}`));
  const stats = { added: 0, duplicates: 0, quarantined: 0, rejected: 0 };
  for (const r of records) {
    try { assertPublicRecord(r); } catch { stats.rejected += 1; continue; }
    if (monthOf(r.eventTime) !== month.month) { stats.rejected += 1; continue; } // leitura de outro mês vai para o arquivo do mês dela (o chamador agrupa)
    if (byHash.has(r.hash)) { stats.duplicates += 1; continue; }
    const key = `${seriesKey(r)}|${r.eventTime}`;
    const existing = byEvent.get(key);
    if (existing && existing.value !== r.value) {
      const q = { ...r, validity: 'quarantined' };
      if (!qHashes.has(`${q.hash}|${q.collectedAt}`)) { next.quarantine.push(q); qHashes.add(`${q.hash}|${q.collectedAt}`); stats.quarantined += 1; }
      continue;
    }
    next.records.push(r);
    byHash.add(r.hash);
    byEvent.set(key, r);
    stats.added += 1;
  }
  const order = (a, b) => (seriesKey(a) < seriesKey(b) ? -1 : seriesKey(a) > seriesKey(b) ? 1 : a.eventTime < b.eventTime ? -1 : a.eventTime > b.eventTime ? 1 : 0);
  next.records.sort(order);
  next.quarantine.sort(order);
  if (next.quarantine.length > QUARANTINE_MAX) next.quarantine = next.quarantine.slice(-QUARANTINE_MAX);
  if (next.records.length > RECORDS_MAX_PER_MONTH) throw new Error('v2: mês acima do teto de registros (crescimento descontrolado)');
  return { month: next, ...stats, changed: stats.added > 0 || stats.quarantined > 0 };
}

/** Agrupa leituras por mês do evento: `Map<'AAAA-MM', registro[]>`. */
export function groupByMonth(records) {
  const m = new Map();
  for (const r of records) {
    const k = monthOf(r.eventTime);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}

export const serializeMonth = (month) => `${JSON.stringify(month, null, 1)}\n`;

/** Quais arquivos de mês manter (os `keep` meses mais recentes, contando do mês de `nowMs`). Devolve a lista a REMOVER. */
export function pruneMonths(existingMonths, nowMs, keep = RECORDS_RETENTION_MONTHS) {
  const [y, m] = monthOf(nowMs).split('-').map(Number);
  const cutoff = new Date(Date.UTC(y, m - 1 - (keep - 1), 1)).toISOString().slice(0, 7);
  return existingMonths.filter((mo) => /^\d{4}-\d{2}$/.test(mo) && mo < cutoff);
}

/**
 * Última leitura VÁLIDA de cada série dentro de um conjunto (a de maior `availableAt` ≤ `asOfMs`; "as-of": nunca usa o que ainda não era conhecido).
 * `ttlOf(record)` → ms de validade da métrica; leitura mais velha que isso sai marcada `stale: true` e com a idade — nunca escondida nem inventada.
 */
export function latestBySeries(records, asOfMs, ttlOf = () => Infinity) {
  const best = new Map();
  for (const r of records) {
    if (r.validity !== 'valid') continue;
    if (Date.parse(r.availableAt) > asOfMs) continue;
    const k = seriesKey(r);
    const cur = best.get(k);
    if (!cur || Date.parse(r.eventTime) > Date.parse(cur.eventTime) || (r.eventTime === cur.eventTime && r.availableAt > cur.availableAt)) best.set(k, r);
  }
  const out = new Map();
  for (const [k, r] of best) {
    const age = ageOf(r, asOfMs);
    out.set(k, { record: r, ageMs: age, stale: age > ttlOf(r) });
  }
  return out;
}

// ------------------------------------------------------------------ registro de boletins enviados
export const SENT_FILE = 'bulletins-sent.json';
export const SENT_KEEP = 120;
const SENT_KEY = /^BOL-\d{4}-\d{2}-\d{2}-(07|12|21)$/;
export const sentKey = (day, slot) => `BOL-${day}-${slot}`;
export const emptySent = () => ({ version: 1, items: {} });

/** Lê o registro; formato inesperado = vazio (e isso é SEGURO: sem registro o boletim não sai sozinho, ver `canSend`). */
export function parseSent(json) {
  const out = emptySent();
  if (!json || typeof json !== 'object' || json.version !== 1 || !json.items || typeof json.items !== 'object') return out;
  for (const [k, v] of Object.entries(json.items)) {
    if (SENT_KEY.test(k) && v && ['pending', 'sent', 'failed'].includes(v.state) && typeof v.at === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v.at)) {
      out.items[k] = { state: v.state, at: v.at, ...(typeof v.hash === 'string' && /^[0-9a-f]{16}$/.test(v.hash) ? { hash: v.hash } : {}) };
    }
  }
  return out;
}

/** Pode enviar este boletim? Só se NÃO há registro, ou o registro é `failed` (falha comprovada). `pending` = incerto → não envia; `sent` → não envia. */
export function canSend(sent, key) {
  const it = sent.items[key];
  if (!it) return { ok: true, reason: null };
  if (it.state === 'failed') return { ok: true, reason: 'retry_after_failure' };
  return { ok: false, reason: it.state === 'pending' ? 'uncertain_pending' : 'already_sent' };
}

const trimSent = (items) => {
  const keys = Object.keys(items).sort();
  while (keys.length > SENT_KEEP) delete items[keys.shift()];
  return items;
};

/** 1º passo: reserva (grava `pending` ANTES de enviar). Devolve o novo estado; lança se não pode enviar (nunca reserva por cima de `sent`/`pending`). */
export function reserveSend(sent, key, nowMs, hash) {
  if (!SENT_KEY.test(key)) throw new Error('chave de boletim inválida');
  const c = canSend(sent, key);
  if (!c.ok) throw new Error(`boletim não pode ser reservado (${c.reason})`);
  return { version: 1, items: trimSent({ ...sent.items, [key]: { state: 'pending', at: new Date(nowMs).toISOString(), ...(hash ? { hash } : {}) } }) };
}
/** 2º passo (envio CONFIRMADO pelo Telegram): `pending` → `sent`. */
export function confirmSent(sent, key, nowMs) {
  const it = sent.items[key];
  if (!it || it.state !== 'pending') throw new Error('só se confirma o que foi reservado');
  return { version: 1, items: { ...sent.items, [key]: { ...it, state: 'sent', at: new Date(nowMs).toISOString() } } };
}
/** Alternativa ao 2º passo (falha COMPROVADA: o Telegram recusou/o pedido nem saiu): `pending` → `failed` (pode tentar de novo). Timeout/queda = continua `pending`. */
export function failSend(sent, key, nowMs) {
  const it = sent.items[key];
  if (!it || it.state !== 'pending') throw new Error('só se marca falha no que foi reservado');
  return { version: 1, items: { ...sent.items, [key]: { ...it, state: 'failed', at: new Date(nowMs).toISOString() } } };
}
export const serializeSent = (sent) => `${JSON.stringify(sent, null, 1)}\n`;
