// Contexto de Mercado V2 (item 285, addendum 46) — BOLETIM DE CONTEXTO 07h / 12h / 21h (Brasília), por REGRAS DETERMINÍSTICAS.
// Módulo PURO: recebe dados já lidos e devolve texto. Sem rede, sem relógio global, sem IA (custo R$ 0: o texto é montado por regras fixas).
// Nada aqui importa motor, scanner, banco ou Telegram; o ENVIO fica em outro lugar e, nesta entrega, só existe a SIMULAÇÃO.
//
// Estrutura (pedido do proprietário), sempre as 7 partes, mesmo em dia sem acontecimento (o resumo diz o que ficou estável e o que foi consultado):
//   1 O que aconteceu · 2 O que mudou desde o boletim anterior · 3 Ativos potencialmente afetados · 4 Como o mercado se movimentou
//   5 Próximos acontecimentos · 6 Dados indisponíveis ou desatualizados · 7 Fontes e horários.
// Cada linha leva UM rótulo: ✅ Fato confirmado · 📊 Movimento observado · 🤔 Hipótese de associação · ❔ Informação insuficiente.
// "Hipótese de associação" é COINCIDÊNCIA DE HORÁRIO e o texto diz isso: correlação nunca é apresentada como causa.
import { createHash } from 'node:crypto';
import { formatBrt } from './contextTime.mjs';
import { escapeHtml, NEUTRAL_NOTE } from './contextMessages.mjs';
import { upcomingEvents, EVENT_LABELS } from '../src/lib/marketContextBand.js';
import { FEAR_GREED_ATTRIBUTION, DEFAULT_COINS } from './contextV2Sources.mjs';
import { latestBySeries } from './contextV2Store.mjs';
import { NEWS_SOURCES } from './contextV2News.mjs';

export const TELEGRAM_LIMIT = 4096;
export const LABELS = Object.freeze({
  fact: '✅ <b>Fato confirmado</b>',
  observed: '📊 <b>Movimento observado</b>',
  hypothesis: '🤔 <b>Hipótese de associação</b>',
  insufficient: '❔ <b>Informação insuficiente</b>',
});
export const SLOT_TITLE = Object.freeze({ '07': 'Boletim das 07h', '12': 'Boletim das 12h', '21': 'Boletim das 21h' });
/** Linhas fixas de honestidade: aparecem SEMPRE no fim. */
export const HONESTY = Object.freeze([
  'Coincidência de horário não prova causa. Funding previsto não é o liquidado. TVL não é entrada em corretoras. Taxa de rede não prevê preço.',
]);

const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const f0 = nf(0);
const f1 = nf(1);
const f2 = nf(2);
const f4 = nf(4);
const signed = (n, fmt) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt.format(Math.abs(n))}`;
const hhmm = (ms) => formatBrt(ms).slice(-5);
const brt = (ms) => formatBrt(ms).slice(0, 16);

/** Nome em português + formatador de cada métrica + o que conta como "estável" (abs = pontos/unidades; rel = fração). */
export const METRIC_VIEW = Object.freeze({
  fear_greed_index: { label: 'Medo e Ganância', fmt: (v) => f0.format(v), stable: { abs: 2 } },
  funding_rate_current: { label: 'Funding (previsto, perpétuo OKX)', fmt: (v) => `${signed(v * 100, f4)}%`, stable: { abs: 0.00005 } },
  funding_rate_next: { label: 'Funding próximo (previsão)', fmt: (v) => `${signed(v * 100, f4)}%`, stable: { abs: 0.00005 } },
  funding_rate_settled: { label: 'Funding liquidado', fmt: (v) => `${signed(v * 100, f4)}%`, stable: { abs: 0.00005 } },
  open_interest_usd: { label: 'Posições em aberto (US$)', fmt: (v) => `US$ ${f1.format(v / 1e9)} bi`, stable: { rel: 0.02 } },
  btc_fee_fastest_sat_vb: { label: 'Taxa de rede Bitcoin (mais rápida)', fmt: (v) => `${f0.format(v)} sat/vB`, stable: { rel: 0.25 } },
  btc_hashrate_hps: { label: 'Hashrate do Bitcoin', fmt: (v) => `${f0.format(v / 1e18)} EH/s`, stable: { rel: 0.05 } },
  tvl_usd: { label: 'TVL (DeFi)', fmt: (v) => `US$ ${f1.format(v / 1e9)} bi`, stable: { rel: 0.02 } },
});

/** Frescor máximo por métrica (depois disso a leitura vira "desatualizada"). */
export const TTL_MS = Object.freeze({
  fear_greed_index: 30 * 3600_000, tvl_usd: 30 * 3600_000, btc_hashrate_hps: 30 * 3600_000, btc_difficulty: 30 * 3600_000,
  default: 9 * 3600_000,
});
const ttlOf = (r) => TTL_MS[r.metric] ?? TTL_MS.default;

const dur = (ms) => (ms < 3600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : ms < 48 * 3600_000 ? `${f1.format(ms / 3600_000)} h` : `${f0.format(ms / 86_400_000)} dias`);

function changeLine(label, prev, cur, view) {
  const d = cur.record.value - prev.record.value;
  const rel = prev.record.value !== 0 ? Math.abs(d) / Math.abs(prev.record.value) : (d === 0 ? 0 : Infinity);
  const st = view.stable ?? {};
  const stable = (st.abs !== undefined && Math.abs(d) <= st.abs) || (st.rel !== undefined && rel <= st.rel);
  return stable
    ? `• ${escapeHtml(label)}: estável (${escapeHtml(view.fmt(prev.record.value))} → ${escapeHtml(view.fmt(cur.record.value))})`
    : `• ${escapeHtml(label)}: ${escapeHtml(view.fmt(prev.record.value))} → ${escapeHtml(view.fmt(cur.record.value))}`;
}

// Menção a ativo no título: só nomes explícitos (lista fixa).
const COIN_WORDS = Object.freeze({ BTC: /\b(bitcoin|btc)\b/i, ETH: /\b(ether(?:eum)?|eth)\b/i, SOL: /\b(solana|sol)\b/i });
const BROAD = /\b(crypto(?:currency|currencies| assets?)?|digital assets?|stablecoins?|exchange[- ]traded)\b/i;

/**
 * Monta o boletim. Entradas (todas já lidas; `records` e `news` são os registros públicos dos meses que cobrem a janela e o boletim anterior):
 * @param {{ slot:'07'|'12'|'21', window:{startMs:number,endMs:number,day:string}, prevWindow?:{startMs:number,endMs:number}|null, nowMs:number,
 *   records: object[], news?: object[], events?: object[]|null, runStatus?: Record<string,string>, coins?: string[], simulation?: boolean, compact?: boolean }} p
 * @returns {{ text:string, hash:string, sections:string[], missing:string[], stale:string[], truncated:boolean }}
 */
export function buildBulletin({ slot, window, prevWindow = null, nowMs, records, news = [], events = [], runStatus = {}, coins = DEFAULT_COINS, simulation = false, compact = false }) {
  const asOfEnd = Math.min(nowMs, window.endMs + 3 * 3600_000); // boletim "as-of": nunca usa leitura que só chegou depois dele
  const cur = latestBySeries(records, asOfEnd, ttlOf);
  const prev = prevWindow ? latestBySeries(records, prevWindow.endMs + 3 * 3600_000, ttlOf) : new Map();
  // A chave de série inclui provedor e mercado: aqui busca-se por métrica + ativo varrendo (o catálogo é pequeno).
  const find = (m, metric, subject) => { for (const [, v] of m) if (v.record.metric === metric && v.record.subject === subject) return v; return null; };

  const inWin = (iso) => { const t = Date.parse(iso); return t >= window.startMs && t < window.endMs; };
  // Mesma notícia vinda do armazenamento e da coleta do dia: UMA vez, guardando a PRIMEIRA em que foi vista (`collectedAt` mais antigo).
  const firstSeen = new Map();
  for (const n of news) { const cur0 = firstSeen.get(n.id); if (!cur0 || Date.parse(n.collectedAt) < Date.parse(cur0.collectedAt)) firstSeen.set(n.id, n); }
  // As-of: notícia só vale se já tinha sido COLETADA até o corte (mesma regra das leituras numéricas); sem isso uma simulação de ontem enxergaria o que chegou hoje.
  const newsIn = [...firstSeen.values()].filter((n) => inWin(n.publishedAt) && Date.parse(n.collectedAt) <= asOfEnd).sort((a, b) => (a.relevance === b.relevance ? (a.publishedAt < b.publishedAt ? -1 : 1) : a.relevance === 'alta' ? -1 : b.relevance === 'alta' ? 1 : a.relevance === 'media' ? -1 : 1));
  // Só data firme conta como "aconteceu": evento com data a confirmar nunca vira "divulgado".
  // events === null = a agenda NÃO foi carregada nesta execução (≠ lista vazia): nunca se afirma "nenhum evento" sem ter lido a agenda.
  const agendaLoaded = Array.isArray(events);
  if (!agendaLoaded) events = [];
  const eventsIn = events.filter((e) => e.status !== 'a_confirmar' && e.startMs >= window.startMs && e.startMs < window.endMs && e.startMs <= nowMs);
  const missing = [];
  const stale = [];
  if (!agendaLoaded) missing.push('Agenda de eventos dos EUA (não carregada nesta execução)');

  const out = [];
  const sections = [];
  const sec = (title, lines) => { sections.push(title); out.push('', `<b>${title}</b>`, ...lines); };

  out.push(`🗞️ <b>${SLOT_TITLE[slot]}</b> — ${escapeHtml(brt(window.startMs))} → ${escapeHtml(brt(window.endMs))} (Brasília)`);
  if (simulation) out.push('🧪 <b>SIMULAÇÃO</b> — prévia: nada foi enviado nem gravado.');

  // Comparação com o boletim anterior (usada na seção 1, no dia sem acontecimento, e na seção 2).
  const fng = find(cur, 'fear_greed_index', 'CRYPTO');
  const trackers = [['fear_greed_index', 'CRYPTO'], ...coins.flatMap((c) => [['funding_rate_current', c], ['open_interest_usd', c]]), ['btc_fee_fastest_sat_vb', 'BTC'], ['btc_hashrate_hps', 'BTC'], ['tvl_usd', 'ETH'], ['tvl_usd', 'SOL']];
  const comparisons = [];
  for (const [metric, subject] of trackers) {
    const c = find(cur, metric, subject);
    const p = find(prev, metric, subject);
    const view = METRIC_VIEW[metric];
    if (!c || !p || !view) continue;
    const label = subject === 'CRYPTO' ? view.label : `${view.label} — ${subject}`;
    const line = changeLine(label, p, c, view).replace(/^• /, '');
    comparisons.push({ line, stable: / estável \(/.test(line) });
  }

  // 1 ---------------------------------------------------------------- o que aconteceu
  const l1 = [];
  for (const e of eventsIn) {
    const v = e.values?.actual ? ` · atual ${escapeHtml(e.values.actual)}${e.values.previous ? ` × anterior ${escapeHtml(e.values.previous)}` : ''}` : '';
    l1.push(`${LABELS.fact}: ${escapeHtml(EVENT_LABELS[e.kind])} divulgado às ${hhmm(e.startMs)}${v} <i>(fonte oficial, horário ${escapeHtml(hhmm(e.startMs))})</i>`);
  }
  const shownNews = newsIn.slice(0, compact ? 2 : 4);
  for (const n of shownNews) {
    const src = NEWS_SOURCES.find((s) => s.id === n.source)?.label ?? n.source;
    l1.push(`${LABELS.fact}: ${escapeHtml(src)} publicou "${escapeHtml(n.title)}" às ${hhmm(Date.parse(n.publishedAt))} (${n.relevance === 'alta' ? 'relevância alta' : n.relevance === 'media' ? 'relevância média' : 'relevância baixa'})`);
  }
  if (newsIn.length > shownNews.length) l1.push(`… e mais ${newsIn.length - shownNews.length} comunicado(s) oficial(is) na janela.`);
  if (!l1.length) {
    l1.push(agendaLoaded
      ? `${LABELS.fact}: nenhum comunicado oficial relevante nem divulgação monitorada na janela, nas fontes consultadas.`
      : `${LABELS.insufficient}: agenda de eventos indisponível nesta execução — não dá para afirmar se houve divulgação macro na janela; nenhum comunicado oficial relevante nas fontes de notícia consultadas.`);
    // Dia sem acontecimento: o resumo ainda diz o que ficou estável e o que foi consultado (pedido do proprietário).
    const stableN = comparisons.filter((c) => c.stable).length;
    l1.push(comparisons.length
      ? `${LABELS.observed}: ${stableN} de ${comparisons.length} indicadores comparados com o boletim anterior ficaram estáveis (detalhe no item 2).`
      : `${LABELS.insufficient}: sem boletim anterior para dizer o que ficou estável.`);
  }
  sec('1) O que aconteceu', l1);

  // 2 ----------------------------------------------------------------
  const l2 = comparisons.map((c) => `${LABELS.observed}: ${c.line}`);
  if (!l2.length) l2.push(`${LABELS.insufficient}: sem leitura do boletim anterior para comparar (primeira execução ou fonte indisponível).`);
  sec('2) O que mudou desde o boletim anterior', compact ? l2.slice(0, 6) : l2);

  // 3 ---------------------------------------------------------------- ativos potencialmente afetados
  const l3 = [];
  const affected = new Map();
  for (const n of newsIn) {
    const hit = coins.filter((c) => COIN_WORDS[c]?.test(n.title));
    const targets = hit.length ? hit : BROAD.test(n.title) ? coins : [];
    for (const c of targets) if (!affected.has(c)) affected.set(c, n.title);
  }
  if (affected.size) {
    for (const [c, title] of affected) l3.push(`${LABELS.hypothesis}: ${escapeHtml(c)} — o título "${escapeHtml(title)}" cita o ativo/o setor na janela. É associação de assunto e horário, não efeito comprovado.`);
  }
  if (eventsIn.length) l3.push(`${LABELS.hypothesis}: divulgações macro dos EUA (${escapeHtml(eventsIn.map((e) => EVENT_LABELS[e.kind]).join(', '))}) costumam ser acompanhadas por todo o mercado cripto; o movimento do item 4 ocorreu na MESMA janela, o que não prova causa.`);
  if (!l3.length) l3.push(`${LABELS.insufficient}: nenhum ativo específico foi citado nas fontes oficiais desta janela.`);
  sec('3) Ativos potencialmente afetados', l3);

  // 4 ---------------------------------------------------------------- como o mercado se movimentou
  const l4 = [];
  for (const c of coins) {
    const ch = find(cur, 'spot_window_change_pct', c);
    const inside = ch && Date.parse(ch.record.eventTime) >= window.startMs && Date.parse(ch.record.eventTime) < window.endMs;
    if (!inside) {
      missing.push(`Variação do ${c} na janela`);
      l4.push(`${LABELS.insufficient}: ${escapeHtml(c)} — sem variação calculada com velas fechadas desta janela.`);
    } else {
      const tk = find(cur, 'spot_window_taker_buy_ratio', c);
      const vol = find(cur, 'spot_window_quote_volume', c);
      const parts = [`${signed(ch.record.value, f2)}%`];
      if (tk) parts.push(`compras agressoras ${f0.format(tk.record.value * 100)}% do volume`);
      if (vol) parts.push(`volume US$ ${f1.format(vol.record.value / 1e6)} mi`);
      l4.push(`${LABELS.observed}: ${escapeHtml(c)} (Spot USDT, Binance) ${parts.join(' · ')} <i>(velas de 1 h fechadas, fechamento a fechamento)</i>`);
    }
    // Perpétuo é outro mercado e independe da variação do Spot: aparece mesmo quando as velas faltam.
    const fu = find(cur, 'funding_rate_current', c);
    const oi = find(cur, 'open_interest_usd', c);
    if (!compact && (fu || oi)) {
      const bits = [];
      if (fu) bits.push(`funding previsto ${METRIC_VIEW.funding_rate_current.fmt(fu.record.value)}${fu.stale ? ' (desatualizado)' : ''}`);
      if (oi) bits.push(`posições em aberto ${METRIC_VIEW.open_interest_usd.fmt(oi.record.value)}${oi.stale ? ' (desatualizado)' : ''}`);
      l4.push(`   ↳ ${escapeHtml(c)} · Perpétuo USDT (OKX): ${escapeHtml(bits.join(' · '))}${inside ? ' — mercado diferente do Spot acima' : ' — mercado diferente do Spot'}`);
    }
    for (const x of [fu, oi]) if (x?.stale) stale.push(`${METRIC_VIEW[x.record.metric].label} ${c}`);
  }
  if (fng) {
    l4.push(`${LABELS.observed}: Medo e Ganância ${f0.format(fng.record.value)}/100${fng.stale ? ' (desatualizado)' : ''} — ${escapeHtml(FEAR_GREED_ATTRIBUTION)}`);
    if (fng.stale) stale.push('Medo e Ganância');
  } else missing.push('Medo e Ganância');
  const fee = find(cur, 'btc_fee_fastest_sat_vb', 'BTC');
  const hr = find(cur, 'btc_hashrate_hps', 'BTC');
  if (!compact && (fee || hr)) {
    const bits = [];
    if (fee) bits.push(`taxa de rede ${METRIC_VIEW.btc_fee_fastest_sat_vb.fmt(fee.record.value)}${fee.stale ? ' (desatualizado)' : ''}`);
    if (hr) bits.push(`hashrate ${METRIC_VIEW.btc_hashrate_hps.fmt(hr.record.value)}${hr.stale ? ' (desatualizado)' : ''}`);
    for (const x of [fee, hr]) if (x?.stale) stale.push(`${METRIC_VIEW[x.record.metric].label} BTC`);
    l4.push(`${LABELS.observed}: Bitcoin on-chain — ${escapeHtml(bits.join(' · '))}`);
  } else if (!fee && !hr) missing.push('On-chain do Bitcoin');
  for (const ch of ['ETH', 'SOL']) {
    const t = find(cur, 'tvl_usd', ch);
    if (t && !compact) l4.push(`${LABELS.observed}: TVL em ${ch} ${METRIC_VIEW.tvl_usd.fmt(t.record.value)}${t.stale ? ' (desatualizado)' : ''} — valor depositado em protocolos, não fluxo para corretoras`);
    if (!t) missing.push(`TVL ${ch}`);
  }
  sec('4) Como o mercado se movimentou', l4);

  // 5 ---------------------------------------------------------------- próximos acontecimentos
  const l5 = [];
  // Só o que ainda VAI acontecer (o que acabou de sair já está na seção 1) e dentro de 72 h; data a confirmar não é fato.
  const next = upcomingEvents(events, nowMs, 12).filter((e) => e.startMs > nowMs && e.startMs - nowMs <= 72 * 3600_000).slice(0, compact ? 2 : 4);
  for (const e of next) {
    l5.push(e.status === 'a_confirmar'
      ? `${LABELS.insufficient}: ${escapeHtml(EVENT_LABELS[e.kind])} previsto para ${escapeHtml(brt(e.startMs))} (Brasília), data ainda a confirmar`
      : `${LABELS.fact}: ${escapeHtml(EVENT_LABELS[e.kind])} em ${escapeHtml(brt(e.startMs))} (Brasília)`);
  }
  if (!l5.length) l5.push(agendaLoaded
    ? `${LABELS.insufficient}: nenhuma divulgação macro monitorada nas próximas 72 h.`
    : `${LABELS.insufficient}: agenda de eventos indisponível nesta execução — não dá para dizer o que vem nas próximas 72 h.`);
  sec('5) Próximos acontecimentos', l5);

  // 6 ---------------------------------------------------------------- indisponível ou desatualizado
  const l6 = [];
  const failed = Object.entries(runStatus).filter(([, v]) => v !== 'ok');
  for (const [id, v] of failed) l6.push(`• ${escapeHtml(id)}: ${escapeHtml(v)}`);
  // Medo e Ganância, TVL e hashrate só são coletados no boletim das 07h (orçamento de requisições): dizer isso evita ler a ausência como falha.
  const ONLY_07 = /^(Medo e Ganância|TVL )/;
  for (const m of [...new Set(missing)]) l6.push(`• sem dado: ${escapeHtml(m)}${slot !== '07' && ONLY_07.test(m) ? ' — coletado só no boletim das 07h' : ''}`);
  for (const s of [...new Set(stale)]) l6.push(`• desatualizado: ${escapeHtml(s)}`);
  if (!l6.length) l6.push('• nenhuma fonte indisponível ou desatualizada nesta consulta.');
  sec('6) Dados indisponíveis ou desatualizados', l6);

  // 7 ---------------------------------------------------------------- fontes e horários
  const l7 = [];
  const bySource = new Map();
  for (const [, v] of cur) { const p = v.record.provider; const t = Date.parse(v.record.eventTimeKind === 'collection' ? v.record.collectedAt : v.record.eventTime); if (!bySource.has(p) || t > bySource.get(p)) bySource.set(p, t); }
  const names = { okx: 'OKX', binance: 'Binance Spot', alternative_me: 'Alternative.me', mempool: 'mempool.space', defillama: 'DefiLlama', coinpaprika: 'CoinPaprika' };
  for (const [p, t] of bySource) l7.push(`• ${escapeHtml(names[p] ?? p)}: leitura de ${escapeHtml(brt(t))} (há ${dur(Math.max(0, nowMs - t))})`);
  if (newsIn.length || news.length) l7.push(`• Comunicados oficiais: ${escapeHtml(NEWS_SOURCES.filter((s) => s.enabled).map((s) => s.label).join(', '))}`);
  if (eventsIn.length || next.length) l7.push('• Calendário e números macro: BLS, BEA e Federal Reserve (fontes oficiais)');
  if (!l7.length) l7.push('• nenhuma leitura disponível.');
  sec('7) Fontes e horários', compact ? [l7.slice(0, 3).join('\n')] : l7);

  out.push('', ...HONESTY, NEUTRAL_NOTE);
  let text = out.join('\n');
  let truncated = false;
  if (text.length > TELEGRAM_LIMIT) {
    if (!compact) return buildBulletin({ slot, window, prevWindow, nowMs, records, news, events: agendaLoaded ? events : null, runStatus, coins, simulation, compact: true });
    const cut = text.slice(0, TELEGRAM_LIMIT - 60);
    text = `${cut.slice(0, cut.lastIndexOf('\n'))}\n… (boletim abreviado)`;
    truncated = true;
  }
  return { text, hash: createHash('sha256').update(text).digest('hex').slice(0, 16), sections, missing: [...new Set(missing)], stale: [...new Set(stale)], truncated };
}
