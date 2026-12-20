// Contexto de Mercado V2 (item 285, addendum 46) — NOTÍCIAS OFICIAIS por RSS/Atom, com SANEAMENTO do conteúdo externo.
// Módulo PURO (sem rede, sem relógio global). Só fontes OFICIAIS e de uso público (comunicados do Fed e da SEC dos EUA, obras do governo dos EUA).
// Não é "notícia de portal": sem rumor, sem manchete sensacionalista, sem republicação.
//
// O texto de um feed é entrada NÃO CONFIÁVEL. Regras travadas por teste:
//  - XML com DOCTYPE/ENTITY é recusado (expansão de entidade); só as 5 entidades básicas e as numéricas são decodificadas;
//  - o texto sai SEM marcação (tags removidas), sem caracteres de controle/bidi/largura-zero, com espaços colapsados e tamanho máximo;
//  - nada do feed vira instrução, HTML ou comando: o boletim só mostra o título ESCAPADO; a relevância vem de uma lista FIXA de palavras daqui;
//  - o link só é guardado se for `https` de um host da lista da fonte, sem query/âncora; o resto do feed é descartado;
//  - o que foi guardado é só: id (hash), fonte, horário de publicação, título (≤ 160), link, relevância — nunca o corpo do comunicado.
import { createHash } from 'node:crypto';

export class NewsError extends Error {
  constructor(code) {
    super(code);
    this.name = 'NewsError';
    this.code = code;
  }
}

export const NEWS_SOURCES = Object.freeze([
  // Fed: já validada na sonda (context-probe `fed-rss-press-all`, obrigatória). Obra do governo dos EUA (domínio público).
  { id: 'fed-press', provider: 'fed', host: 'www.federalreserve.gov', url: 'https://www.federalreserve.gov/feeds/press_all.xml', linkHosts: ['www.federalreserve.gov'], license: 'public-ok', enabled: true, perDay: 3, label: 'Federal Reserve' },
  // SEC: obra do governo dos EUA; o RSS exige User-Agent identificado (o governador já envia). NÃO validada ao vivo → desligada até a 1ª execução do workflow.
  { id: 'sec-press', provider: 'sec', host: 'www.sec.gov', url: 'https://www.sec.gov/news/pressreleases.rss', linkHosts: ['www.sec.gov'], license: 'public-ok', enabled: false, perDay: 3, label: 'SEC' },
]);

export const TITLE_MAX = 160;
export const ITEMS_MAX_PER_FEED = 40;
export const NEWS_MAX_PER_MONTH = 600;
const FEED_MAX_CHARS = 512 * 1024;

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" };
/** Decodifica as 5 entidades básicas e as numéricas válidas (≤ U+FFFF e não-controle). Qualquer outra permanece como texto. */
function decodeEntities(s) {
  return s
    .replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (m) => ENTITIES[m])
    .replace(/&#(\d{1,5});/g, (m, n) => { const c = Number(n); return c >= 32 && c <= 0xffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCharCode(c) : ' '; })
    .replace(/&#x([0-9a-fA-F]{1,4});/g, (m, h) => { const c = parseInt(h, 16); return c >= 32 && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCharCode(c) : ' '; });
}

// Controle C0/C1, bidi (LRE..RLO, LRI..PDI), largura zero, marcador de ordem de bytes.
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/** Versão SEM a bandeira `g` para `.test()` (com `g` o regex guarda estado entre chamadas). */
const HAS_INVISIBLE = new RegExp(INVISIBLE.source);

/** Texto limpo: CDATA aberto, tags removidas, entidades decodificadas UMA vez, invisíveis fora, espaços colapsados, tamanho máximo (com reticências). */
export function cleanText(raw, max = TITLE_MAX) {
  let s = String(raw ?? '');
  s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = decodeEntities(s);
  s = s.replace(/<[^>]*>/g, ' '); // depois de decodificar: `&lt;script&gt;` também vira tag e sai
  s = s.replace(/[<>]/g, ' ').replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : null;
}
function atomLink(block) {
  const m = block.match(/<link\b[^>]*\bhref\s*=\s*"([^"]{1,300})"[^>]*>/i);
  return m ? m[1] : null;
}

/** Link seguro: https, host da lista, sem credencial/query/âncora, ≤ 200 caracteres. Senão `null`. */
export function safeLink(raw, allowedHosts) {
  try {
    const u = new URL(decodeEntities(String(raw ?? '').trim()));
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (!allowedHosts.includes(u.hostname.toLowerCase())) return null;
    const out = `https://${u.hostname.toLowerCase()}${u.pathname}`;
    return out.length <= 200 && /^[\x21-\x7e]+$/.test(out) ? out : null;
  } catch {
    return null;
  }
}

/**
 * Lê RSS 2.0 ou Atom. Lança `NewsError`: 'not_feed' (não é feed: HTML/JSON/texto), 'entity' (DOCTYPE/ENTITY), 'too_large', 'empty' (feed sem itens).
 * Item sem título ou sem horário válido é DESCARTADO (não vira "agora"). Devolve `{ title, publishedMs, link, guid }[]`.
 */
export function parseFeed(xml, { linkHosts, nowMs }) {
  const text = String(xml ?? '');
  if (text.length > FEED_MAX_CHARS) throw new NewsError('too_large');
  if (/^\s*<!doctype\s+html\b/i.test(text)) throw new NewsError('not_feed'); // página HTML (captcha/bloqueio), não um feed
  if (/<!(?:DOCTYPE|ENTITY)/i.test(text)) throw new NewsError('entity');
  if (!/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<(?:rss|feed|rdf:RDF)\b/i.test(text)) throw new NewsError('not_feed');
  const blocks = [...text.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].slice(0, ITEMS_MAX_PER_FEED).map((m) => m[2]);
  const items = [];
  for (const b of blocks) {
    const title = cleanText(tag(b, 'title'));
    const when = tag(b, 'pubDate') ?? tag(b, 'published') ?? tag(b, 'updated') ?? tag(b, 'dc:date');
    const publishedMs = when ? Date.parse(cleanText(when, 60)) : NaN;
    if (!title || !Number.isFinite(publishedMs) || publishedMs < Date.UTC(2009, 0, 3) || publishedMs > nowMs + 5 * 60_000) continue;
    const link = safeLink(tag(b, 'link') ? cleanText(tag(b, 'link'), 300) : atomLink(b), linkHosts);
    const guid = cleanText(tag(b, 'guid') ?? tag(b, 'id') ?? '', 120) || null;
    items.push({ title, publishedMs, link, guid });
  }
  if (!items.length) throw new NewsError('empty');
  return items;
}

// ------------------------------------------------------------------ filtros e relevância (listas FIXAS, em inglês: os comunicados oficiais são em inglês)
const SENSATIONAL = /(!{2,}|\b(shocking|explod(?:e|es|ing)|bombshell|panic|urgent|plunge|soar(?:s|ing)?)\b)/i;
const RUMOR = /\b(rumou?rs?|allegedly|reportedly|unconfirmed|sources? say|insiders?)\b/i;
const HIGH = /\b(fomc|federal open market committee|federal funds rate|monetary policy|interest rates?|bitcoin|crypto(?:currency|currencies| assets?)?|digital assets?|stablecoins?|exchange[- ]traded (?:products?|funds?)|tokeni[sz]ation)\b/i;
const MEDIUM = /\b(enforcement|charges?|settle(?:s|d|ment)?|bank(?:s|ing)?|capital requirements?|stress tests?|inflation|employment|balance sheet|discount rate|payment systems?|custody|market structure)\b/i;

const upperRatio = (s) => {
  const letters = s.replace(/[^A-Za-z]/g, '');
  return letters.length < 8 ? 0 : letters.replace(/[^A-Z]/g, '').length / letters.length;
};

/** Classificação determinística: `{ keep, reason, relevance }`. Descarta rumor/sensacionalismo; relevância alta/média/baixa por palavras fixas. */
export function classifyNews(title) {
  if (RUMOR.test(title)) return { keep: false, reason: 'rumor', relevance: null };
  if (SENSATIONAL.test(title) || upperRatio(title) > 0.6) return { keep: false, reason: 'sensacionalista', relevance: null };
  if (HIGH.test(title)) return { keep: true, reason: null, relevance: 'alta' };
  if (MEDIUM.test(title)) return { keep: true, reason: null, relevance: 'media' };
  return { keep: true, reason: null, relevance: 'baixa' };
}

const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Registro público de um item (lista fechada). `collectedAtMs` = quando coletamos. */
export function toNewsRecord(item, source, collectedAtMs) {
  const c = classifyNews(item.title);
  if (!c.keep) return null;
  const idBase = `${source.id}|${item.guid ?? norm(item.title)}|${new Date(item.publishedMs).toISOString().slice(0, 10)}`;
  return {
    id: createHash('sha256').update(idBase).digest('hex').slice(0, 16),
    source: source.id,
    publishedAt: new Date(item.publishedMs).toISOString(),
    collectedAt: new Date(collectedAtMs).toISOString(),
    title: item.title,
    link: item.link,
    relevance: c.relevance,
  };
}

export const NEWS_KEYS = Object.freeze(['id', 'source', 'publishedAt', 'collectedAt', 'title', 'link', 'relevance']);
export function assertPublicNews(n) {
  if (!n || typeof n !== 'object') throw new Error('notícia V2 inválida');
  for (const k of Object.keys(n)) if (!NEWS_KEYS.includes(k)) throw new Error('notícia V2: campo fora da lista fechada');
  if (!/^[0-9a-f]{16}$/.test(n.id)) throw new Error('notícia V2: id fora do formato');
  if (!NEWS_SOURCES.some((s) => s.id === n.source)) throw new Error('notícia V2: fonte desconhecida');
  for (const k of ['publishedAt', 'collectedAt']) if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(String(n[k]))) throw new Error(`notícia V2: ${k} não é ISO UTC`);
  if (typeof n.title !== 'string' || !n.title || n.title.length > TITLE_MAX + 1 || /[<>]/.test(n.title) || HAS_INVISIBLE.test(n.title)) throw new Error('notícia V2: título inválido');
  const src = NEWS_SOURCES.find((s) => s.id === n.source);
  if (n.link !== null && (typeof n.link !== 'string' || safeLink(n.link, src.linkHosts) !== n.link)) throw new Error('notícia V2: link fora da regra');
  if (!['alta', 'media', 'baixa'].includes(n.relevance)) throw new Error('notícia V2: relevância inválida');
  return n;
}

/** Junta feeds já lidos em registros: filtra, remove duplicata (id e título normalizado, mesmo entre fontes), ordena por horário. */
export function buildNewsRecords(feeds, collectedAtMs) {
  const seenId = new Set();
  const seenTitle = new Set();
  const out = [];
  const stats = { kept: 0, dropped: { rumor: 0, sensacionalista: 0, duplicada: 0 } };
  for (const { source, items } of feeds) {
    for (const it of items) {
      const c = classifyNews(it.title);
      if (!c.keep) { stats.dropped[c.reason] += 1; continue; }
      const rec = toNewsRecord(it, source, collectedAtMs);
      const tkey = `${new Date(it.publishedMs).toISOString().slice(0, 10)}|${norm(it.title)}`;
      if (seenId.has(rec.id) || seenTitle.has(tkey)) { stats.dropped.duplicada += 1; continue; }
      seenId.add(rec.id);
      seenTitle.add(tkey);
      out.push(rec);
      stats.kept += 1;
    }
  }
  out.sort((a, b) => (a.publishedAt < b.publishedAt ? -1 : a.publishedAt > b.publishedAt ? 1 : a.id < b.id ? -1 : 1));
  return { records: out, stats };
}

export const newsFile = (month) => `news-${month}.json`;
export const emptyNewsMonth = (month) => ({ version: 1, month, items: [] });

/** Acrescenta notícias a um mês (dedup por id; fora da trava = rejeitada). Devolve `{ month, added, changed }`. */
export function appendNews(month, records) {
  const items = [...month.items];
  const ids = new Set(items.map((i) => i.id));
  let added = 0;
  for (const r of records) {
    try { assertPublicNews(r); } catch { continue; }
    if (r.publishedAt.slice(0, 7) !== month.month || ids.has(r.id)) continue;
    items.push(r);
    ids.add(r.id);
    added += 1;
  }
  items.sort((a, b) => (a.publishedAt < b.publishedAt ? -1 : a.publishedAt > b.publishedAt ? 1 : a.id < b.id ? -1 : 1));
  if (items.length > NEWS_MAX_PER_MONTH) throw new Error('v2: mês de notícias acima do teto');
  return { month: { ...month, items }, added, changed: added > 0 };
}

export function parseNewsMonth(json, month) {
  const out = emptyNewsMonth(month);
  if (!json || typeof json !== 'object' || json.version !== 1 || json.month !== month) return out;
  for (const r of Array.isArray(json.items) ? json.items : []) { try { out.items.push(assertPublicNews(r)); } catch { /* descarta */ } }
  return out;
}
