/**
 * Lógica pura da tela "Ronda" (rota /dashboard-novo) — sem React, sem rede, sem banco.
 *
 * Tudo aqui só LÊ dados que o Dashboard atual já carrega (ativos, estados, avisos, operações, agenda de eventos) e os
 * transforma em texto e em posições para a tela. Nada aqui muda operação, stop, alvo ou nota: o motor nunca importa este
 * arquivo. Regras de negócio que já existem (fase do aviso, postura do stop, resultado se bater no stop) são REUSADAS dos
 * módulos de `src/lib`, não reescritas.
 */
import { classifySignal, SIGNAL_PHASE } from '@/lib/signalStatus';
import { stopPosture, usablePrice, describeProximity } from '@/lib/priceProximity';
import { stopOutcomeIfHit } from '@/lib/stopGuarantee';
import { assetDataQuality } from '@/lib/assetDataQuality';
import { EVENT_META, formatCountdown } from '@/lib/marketContextBand';
import { isClosedOp, getClosedAt } from '@/lib/tradeMetrics';
import { closesFullyAtTp1 } from '@/lib/opExitRules';
import { closedReasonLabel } from '@/lib/eventTimeline';

export const STATUS_ATIVOS = Object.freeze(['SIGNAL_CONFIRMED', 'RUNNER_ACTIVE']);

/** A faixa da vigília: 24 h para trás e 24 h para a frente, com "agora" no centro. */
export const JANELA = Object.freeze({ antesH: 24, depoisH: 24 });

/**
 * "Perto do stop" = o preço está a menos desta fração do risco inicial (distância entrada → stop inicial) do stop atual.
 * Só serve para o texto da tela ("Atenção: BTC está perto do stop"); não decide nada no motor. Para mudar a sensibilidade,
 * troque só este número (0,3 = a menos de 30% do risco inicial).
 */
export const LIMIAR_PERTO_DO_STOP = 0.3;

/** A partir desta nota a operação (ou o aviso forte) conta como "prioridade alta" — mesma regra do Dashboard atual. */
export const NOTA_PRIORIDADE_ALTA = 85;

const HORA_MS = 3600 * 1000;
const BRT_OFFSET_MS = -3 * HORA_MS;

/* ───────────────────────────── pequenos formatadores (pt-BR) ───────────────────────────── */

export const curto = (symbol) => String(symbol ?? '').replace(/USDT$/, '');

const ehNumero = (v) => typeof v === 'number' && Number.isFinite(v);

/** Número em pt-BR com casas fixas: 0,76 */
export function fmtDecimal(n, casas = 2) {
  if (!ehNumero(n)) return '—';
  return n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

/** Percentual SEM sinal forçado: "0,76%" */
export function fmtPct(n, casas = 2) {
  return ehNumero(n) ? `${fmtDecimal(Math.abs(n), casas)}%` : '—';
}

/** Percentual COM sinal: "+0,76%" / "−0,31%" (menos de verdade, não hífen, para alinhar e ler melhor). */
export function fmtPctComSinal(n, casas = 2) {
  if (!ehNumero(n)) return '—';
  const sinal = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sinal}${fmtDecimal(Math.abs(n), casas)}%`;
}

/** R com sinal: "+0,48R" (ou "+0,48 R" com `espaco`, que é como a frase da carteira escreve). */
export function fmtR(r, casas = 2, espaco = false) {
  if (!ehNumero(r)) return '—';
  const sinal = r > 0 ? '+' : r < 0 ? '−' : '';
  return `${sinal}${fmtDecimal(Math.abs(r), casas)}${espaco ? ' ' : ''}R`;
}

/** Preço com casas pela grandeza (mesma escala do painel, mas com vírgula decimal). */
export function fmtPreco(valor) {
  const n = usablePrice(valor);
  if (n === null) return '—';
  const casas = n >= 100 ? 2 : n >= 1 ? 4 : n >= 0.01 ? 5 : 6;
  return `$${n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}`;
}

/** "há 7 h", "há 2 dias", "há 12 min" — idade curta. */
export function haQuanto(ms, agoraMs) {
  if (!ehNumero(ms) || !ehNumero(agoraMs)) return null;
  const min = Math.max(0, Math.floor((agoraMs - ms) / 60000));
  if (min < 1) return 'agora há pouco';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} dias`;
}

/** "3 h", "1 dia e 4 h", "25 min" — duração. */
export function duracao(ms) {
  if (!ehNumero(ms) || ms < 0) return null;
  const min = Math.floor(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  const resto = h % 24;
  return resto ? `${d} ${d === 1 ? 'dia' : 'dias'} e ${resto} h` : `${d} ${d === 1 ? 'dia' : 'dias'}`;
}

/** Duração curta para colunas estreitas: "35 min", "4 h", "2d 4h". */
export function duracaoCurta(ms) {
  if (!ehNumero(ms) || ms < 0) return null;
  const min = Math.floor(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  const resto = h % 24;
  return resto ? `${d}d ${resto}h` : `${d}d`;
}

/** Hora cheia em Brasília (0–23) a partir de um instante. */
export function horaBrt(ms) {
  return new Date(ms + BRT_OFFSET_MS).getUTCHours();
}

/** "14:42" em Brasília. */
export function relogioBrt(ms) {
  const d = new Date(ms + BRT_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** "28/11 10:37" em Brasília. */
export function dataHoraBrt(ms) {
  const d = new Date(ms + BRT_OFFSET_MS);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm} ${relogioBrt(ms)}`;
}

const msDe = (iso) => {
  const t = typeof iso === 'number' ? iso : new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
};

/* ─────────────────────────────── posição na faixa da vigília ─────────────────────────────── */

/**
 * Onde um instante cai na faixa (0 = 24 h atrás, 50 = agora, 100 = 24 h à frente).
 * `dentro` é false fora da janela; nesse caso `pct` fica preso a 0 ou 100 e `lado` diz de que lado saiu.
 */
export function posicaoNaFaixa(ms, agoraMs, janela = JANELA) {
  const inicio = agoraMs - janela.antesH * HORA_MS;
  const total = (janela.antesH + janela.depoisH) * HORA_MS;
  if (!ehNumero(ms) || !ehNumero(agoraMs)) return { pct: null, dentro: false, lado: null };
  const bruto = ((ms - inicio) / total) * 100;
  if (bruto < 0) return { pct: 0, dentro: false, lado: 'antes' };
  if (bruto > 100) return { pct: 100, dentro: false, lado: 'depois' };
  return { pct: bruto, dentro: true, lado: null };
}

const DIA_FMT = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit' });
/** "ter 01/12" (dia da semana e data em Brasília). */
export function diaCurto(ms) {
  const p = Object.fromEntries(DIA_FMT.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${String(p.weekday).replace('.', '')} ${p.day}/${p.month}`;
}

/** Marcas do eixo: uma a cada 6 h (horário de Brasília). `dia: true` quando é a virada do dia (00h). */
export function marcasDeHora(agoraMs, janela = JANELA, passoH = 6) {
  const inicio = agoraMs - janela.antesH * HORA_MS;
  const fim = agoraMs + janela.depoisH * HORA_MS;
  // primeiro múltiplo de `passoH` (em hora de Brasília) depois do início
  const emBrt = inicio + BRT_OFFSET_MS;
  const passoMs = passoH * HORA_MS;
  let t = Math.ceil(emBrt / passoMs) * passoMs - BRT_OFFSET_MS;
  const marcas = [];
  while (t <= fim) {
    const h = horaBrt(t);
    marcas.push({ ms: t, pct: posicaoNaFaixa(t, agoraMs, janela).pct, rotulo: `${String(h).padStart(2, '0')}h`, dia: h === 0, diaTexto: h === 0 ? diaCurto(t) : null });
    t += passoMs;
  }
  return marcas;
}

/**
 * Distribui itens com rótulo em "linhas" para os rótulos não se sobreporem (guloso, da esquerda para a direita).
 * `larguraPct` = quanto do eixo o item ocupa (marca + rótulo). Devolve os mesmos itens com `linha` (0, 1, 2…).
 */
export function distribuirEmLinhas(itens, larguraPct, maxLinhas = 4) {
  const ordenados = [...itens].sort((a, b) => a.pct - b.pct);
  const fimPorLinha = [];
  return ordenados.map((item) => {
    const largura = typeof larguraPct === 'function' ? larguraPct(item) : larguraPct;
    let linha = fimPorLinha.findIndex((fim) => item.pct >= fim);
    if (linha === -1) linha = fimPorLinha.length < maxLinhas ? fimPorLinha.length : fimPorLinha.indexOf(Math.min(...fimPorLinha));
    fimPorLinha[linha] = item.pct + largura;
    return { ...item, linha };
  });
}

/**
 * Empilha intervalos (barras de operação) em linhas, reaproveitando a linha de cima quando não há sobreposição.
 * `ini`/`fim` na mesma unidade (px). Guloso, do que começa primeiro para o que começa depois; `folga` é o respiro mínimo entre dois itens na mesma linha.
 * Devolve os mesmos itens com `linha` (0, 1, 2…).
 */
export function empilharIntervalos(itens, folga = 6) {
  const ordenados = [...itens].sort((a, b) => a.ini - b.ini || a.fim - b.fim);
  const fimPorLinha = [];
  return ordenados.map((item) => {
    let linha = fimPorLinha.findIndex((fim) => item.ini >= fim + folga);
    if (linha === -1) { linha = fimPorLinha.length; fimPorLinha.push(0); }
    fimPorLinha[linha] = item.fim;
    return { ...item, linha };
  });
}

/**
 * Como uma operação terminou, em palavras: stop, alvo, invalidada, encerrada (à mão ou pelo motor). A chave serve para o ícone da ponta da barra.
 * @returns {{ chave: 'stop'|'alvo'|'invalidada'|'mao'|'motor', texto: string }}
 */
export function desfechoDaOperacao(op) {
  if (op?.status === 'TP2_HIT') return { chave: 'alvo', texto: 'alvo 2' };
  if (op?.status === 'STOP_HIT') return { chave: 'stop', texto: op.tp1_hit ? 'stop (depois do alvo 1)' : 'stop' };
  if (op?.status === 'INVALIDATED') return { chave: 'invalidada', texto: 'invalidada' };
  if (op?.closed_reason === 'TP1_FULL') return { chave: 'alvo', texto: 'alvo 1 (fechou tudo)' };
  const motivo = closedReasonLabel(op);
  if (motivo) return { chave: 'motor', texto: `encerrada (${motivo})` };
  return { chave: 'mao', texto: 'encerrada à mão' };
}

/**
 * Tudo que a faixa da vigília desenha, a partir dos dados reais. Só usa o que o Dashboard atual já carrega:
 * avisos (SignalEvent do Range Filter), operações (TradeOperation: as abertas e as encerradas dentro da janela, das 100 recentes que o
 * Dashboard já lê), "Alvo 1 realizado" (`tp1_hit_real_time`/`tp1_hit_at`), eventos da agenda (branch context-data) e o horário do último
 * scan (`last_scan_at` dos ativos). O que não existir simplesmente não entra.
 * `barras` = só as abertas (da abertura até agora); `encerradas` = as que terminaram dentro da janela (da abertura até o fim, com o desfecho).
 */
export function montarFaixa({ agoraMs, sinais = [], operacoes = [], eventos = null, ativos = [], janela = JANELA }) {
  const inicioMs = agoraMs - janela.antesH * HORA_MS;
  const fimMs = agoraMs + janela.depoisH * HORA_MS;

  const avisos = sinais
    .filter((s) => s?.source === 'range_filter')
    .map((s) => ({ s, ms: msDe(s.created_date) }))
    .filter(({ ms }) => ms !== null && ms >= inicioMs && ms <= agoraMs)
    .map(({ s, ms }) => ({
      id: s.id,
      ms,
      pct: posicaoNaFaixa(ms, agoraMs, janela).pct,
      lado: s.signal_type === 'SELL' ? 'venda' : 'compra',
      simbolo: curto(s.symbol),
      timeframe: s.timeframe ?? null,
      alta: s.priority === 'high',
    }))
    .sort((a, b) => a.ms - b.ms);

  // Alvo 1 realizado: a hora real (vela) do alvo, se houver; senão a hora em que o motor registrou. Só conta dentro da barra da operação.
  const tp1De = (o, abertaEm, fimOp) => {
    const feito = o.tp1_hit === true || Boolean(o.tp1_hit_at);
    const ms = msDe(o.tp1_hit_real_time) ?? msDe(o.tp1_hit_at);
    const dentro = ms !== null && ms >= abertaEm && ms <= fimOp && ms >= inicioMs;
    return { feito, ms: dentro ? ms : null, pct: dentro ? posicaoNaFaixa(ms, agoraMs, janela).pct : null };
  };

  const barra = (o, abertaEm, fimOp, extras = {}) => {
    const tp1 = tp1De(o, abertaEm, fimOp);
    return {
      id: o.id,
      simbolo: curto(o.symbol),
      lado: o.side === 'SELL' ? 'venda' : 'compra',
      abertaEm,
      fimMs: fimOp,
      dePct: posicaoNaFaixa(abertaEm, agoraMs, janela).pct,
      atePct: posicaoNaFaixa(fimOp, agoraMs, janela).pct,
      cortaEsquerda: abertaEm < inicioMs,
      tp1: tp1.feito,
      tp1Ms: tp1.ms,
      tp1Pct: tp1.pct,
      ...extras,
    };
  };

  const barras = operacoes
    .filter((o) => STATUS_ATIVOS.includes(o?.status))
    .map((o) => ({ o, abertaEm: msDe(o.created_date) }))
    .filter(({ abertaEm }) => abertaEm !== null && abertaEm <= agoraMs)
    .map(({ o, abertaEm }) => barra(o, abertaEm, agoraMs))
    .sort((a, b) => a.abertaEm - b.abertaEm);

  const encerradas = operacoes
    .filter((o) => isClosedOp(o))
    .map((o) => ({ o, abertaEm: msDe(o.created_date), fechouEm: msDe(getClosedAt(o)) }))
    .filter(({ abertaEm, fechouEm }) => abertaEm !== null && fechouEm !== null && fechouEm >= inicioMs && fechouEm <= agoraMs && abertaEm <= fechouEm)
    .map(({ o, abertaEm, fechouEm }) => barra(o, abertaEm, fechouEm, { desfecho: desfechoDaOperacao(o) }))
    .sort((a, b) => a.abertaEm - b.abertaEm);

  const lista = Array.isArray(eventos) ? eventos : [];
  const marcasEventos = lista
    .filter((e) => ehNumero(e?.startMs) && e.startMs >= inicioMs && e.startMs <= fimMs && EVENT_META[e.kind])
    .map((e) => ({
      id: e.id,
      kind: e.kind,
      ms: e.startMs,
      pct: posicaoNaFaixa(e.startMs, agoraMs, janela).pct,
      titulo: EVENT_META[e.kind].title,
      curto: EVENT_META[e.kind].short,
      passado: e.startMs <= agoraMs,
      aConfirmar: e.status === 'a_confirmar',
    }))
    .sort((a, b) => a.ms - b.ms);

  // O próximo evento que fica DEPOIS da janela (ex.: CPI daqui a 1d 19h): vira uma seta na ponta direita, não uma marca solta.
  const proximoFora = lista
    .filter((e) => ehNumero(e?.startMs) && e.startMs > fimMs && EVENT_META[e.kind])
    .sort((a, b) => a.startMs - b.startMs)[0] ?? null;

  const scans = ativos.map((a) => msDe(a?.last_scan_at)).filter((t) => t !== null && t <= agoraMs);
  const ultimoScanMs = scans.length ? Math.max(...scans) : null;

  const faixa = {
    inicioMs,
    fimMs,
    avisos,
    barras,
    encerradas,
    eventos: marcasEventos,
    proximoFora: proximoFora
      ? { id: proximoFora.id, kind: proximoFora.kind, titulo: EVENT_META[proximoFora.kind].title, curto: EVENT_META[proximoFora.kind].short, ms: proximoFora.startMs }
      : null,
    ultimoScan: ultimoScanMs === null ? null : { ms: ultimoScanMs, pct: posicaoNaFaixa(ultimoScanMs, agoraMs, janela).pct },
    agendaDisponivel: Array.isArray(eventos),
  };
  return { ...faixa, resumoTexto: resumoDaFaixa(faixa, agoraMs), resumoCurto: resumoCurtoDaFaixa(faixa, agoraMs) };
}

/** Uma frase curta, sempre visível sob a faixa. */
export function resumoCurtoDaFaixa(faixa, agoraMs) {
  const a = faixa.avisos.length;
  const o = faixa.barras.length;
  const e = faixa.encerradas?.length ?? 0;
  const partes = [
    a === 0 ? 'Nenhum aviso nas últimas 24 h' : `${a} ${a === 1 ? 'aviso' : 'avisos'} nas últimas 24 h`,
    o === 0 ? 'nenhuma operação aberta' : `${o} ${o === 1 ? 'operação aberta' : 'operações abertas'}`,
  ];
  if (e > 0) partes.push(`${e} ${e === 1 ? 'encerrada' : 'encerradas'}`);
  let evento;
  if (!faixa.agendaDisponivel) evento = 'agenda dos EUA indisponível';
  else if (faixa.eventos.length > 0) evento = `${faixa.eventos.length} ${faixa.eventos.length === 1 ? 'evento' : 'eventos'} dos EUA na janela`;
  else if (faixa.proximoFora) evento = `próximo evento: ${faixa.proximoFora.curto} ${formatCountdown(faixa.proximoFora.ms - agoraMs)}`;
  else evento = 'nenhum evento dos EUA à vista';
  return `${partes.join(', ')}; ${evento}.`;
}

/** Versão em texto da faixa (para leitor de tela e para quem não consegue usar a faixa): tudo que está desenhado, por extenso. */
export function resumoDaFaixa(faixa, agoraMs) {
  const partes = ['Faixa da vigília: as últimas 24 horas e as próximas 24 horas.'];

  const nCompra = faixa.avisos.filter((a) => a.lado === 'compra').length;
  const nVenda = faixa.avisos.length - nCompra;
  if (faixa.avisos.length === 0) {
    partes.push('Nenhum aviso nas últimas 24 horas.');
  } else {
    const lista = [...faixa.avisos].reverse().slice(0, 6)
      .map((a) => `${a.simbolo} ${a.lado} ${haQuanto(a.ms, agoraMs)}`).join(', ');
    const resto = faixa.avisos.length > 6 ? ` e mais ${faixa.avisos.length - 6}` : '';
    partes.push(`${faixa.avisos.length} ${faixa.avisos.length === 1 ? 'aviso' : 'avisos'} nas últimas 24 horas (${nCompra} de compra, ${nVenda} de venda): ${lista}${resto}.`);
  }

  if (faixa.barras.length === 0) {
    partes.push('Nenhuma operação aberta.');
  } else {
    const lista = faixa.barras
      .map((b) => `${b.simbolo} (${b.lado}, aberta ${haQuanto(b.abertaEm, agoraMs)}${b.tp1 ? ', alvo 1 já realizado' : ''})`).join(', ');
    partes.push(`${faixa.barras.length} ${faixa.barras.length === 1 ? 'operação aberta' : 'operações abertas'}: ${lista}.`);
  }

  const enc = faixa.encerradas ?? [];
  if (enc.length > 0) {
    const lista = enc.map((b) => `${b.simbolo} (${b.lado}, terminou em ${b.desfecho.texto} ${haQuanto(b.fimMs, agoraMs)})`).join(', ');
    partes.push(`${enc.length} ${enc.length === 1 ? 'operação encerrada' : 'operações encerradas'} nas últimas 24 horas: ${lista}.`);
  }

  if (!faixa.agendaDisponivel) {
    partes.push('A agenda de eventos dos EUA não está disponível agora.');
  } else if (faixa.eventos.length === 0) {
    partes.push(faixa.proximoFora
      ? `Nenhum evento nesta janela. O próximo é ${faixa.proximoFora.curto} (${faixa.proximoFora.titulo}), ${formatCountdown(faixa.proximoFora.ms - agoraMs)}.`
      : 'Nenhum evento da agenda dos EUA nesta janela.');
  } else {
    const lista = faixa.eventos
      .map((e) => `${e.curto} (${e.titulo}) ${e.passado ? haQuanto(e.ms, agoraMs) : formatCountdown(e.ms - agoraMs)}`).join(', ');
    partes.push(`Eventos nesta janela: ${lista}.`);
  }

  if (faixa.ultimoScan) partes.push(`Último scan ${haQuanto(faixa.ultimoScan.ms, agoraMs)}.`);
  return partes.join(' ');
}

/* ───────────────────────────── operação perto do stop ───────────────────────────── */

/**
 * Quão perto o preço está do stop atual, como fração do risco inicial e em % do preço.
 * `null` se faltar preço, stop ou risco inicial. Só olha o lado certo: preço já "do outro lado" do stop conta como 0.
 */
export function distanciaAoStop(op, preco) {
  const p = usablePrice(preco);
  const stop = usablePrice(op?.current_stop);
  const entrada = usablePrice(op?.entry_price);
  const inicial = usablePrice(op?.initial_stop);
  if (p === null || stop === null || entrada === null || inicial === null) return null;
  const risco = Math.abs(entrada - inicial);
  if (risco === 0) return null;
  const compra = op.side !== 'SELL';
  const falta = compra ? p - stop : stop - p;
  const distancia = Math.max(0, falta);
  return { fracaoDoRisco: distancia / risco, pctDoPreco: (distancia / p) * 100 };
}

export function operacaoPertoDoStop(op, preco) {
  const d = distanciaAoStop(op, preco);
  return d !== null && d.fracaoDoRisco <= LIMIAR_PERTO_DO_STOP;
}

/* ───────────────────────────── uma linha por moeda ───────────────────────────── */

/** Níveis de urgência da lista: quanto menor, mais acima. */
export const URGENCIA = Object.freeze({
  OPERACAO_PERTO_DO_STOP: 0,
  OPERACAO_ABERTA: 1,
  AVISO_RECENTE: 2,
  SEM_AVISO: 3,
});

const AVISO_RECENTE_MS = 24 * HORA_MS;

/**
 * Monta o "modelo" de cada moeda (a tela só desenha isto). Mesmas definições do Dashboard atual:
 * último aviso = o primeiro SignalEvent do Range Filter da moeda; operação = a ativa (SIGNAL_CONFIRMED / RUNNER_ACTIVE).
 */
export function construirLinhas({ ativos = [], estados = [], sinais = [], operacoes = [], precos = {}, agoraMs }) {
  return ativos.map((ativo) => {
    const estadosDoAtivo = estados.filter((s) => s.asset_id === ativo.id);
    const sinal = sinais.find((s) => s.asset_id === ativo.id && s.source === 'range_filter') ?? null;
    const op = operacoes.find((o) => o.asset_id === ativo.id && STATUS_ATIVOS.includes(o.status)) ?? null;
    const preco = usablePrice(precos[ativo.symbol]);
    const qualidade = assetDataQuality(ativo, agoraMs);
    const fase = sinal && !op ? classifySignal(sinal, agoraMs, ativo) : null;
    const perto = op ? operacaoPertoDoStop(op, preco) : false;
    const sinalMs = sinal ? msDe(sinal.created_date) : null;
    const sinalRecente = sinalMs !== null && agoraMs - sinalMs <= AVISO_RECENTE_MS;

    /** @type {number} */
    let urgencia = URGENCIA.SEM_AVISO;
    if (op) urgencia = perto ? URGENCIA.OPERACAO_PERTO_DO_STOP : URGENCIA.OPERACAO_ABERTA;
    else if (sinalRecente) urgencia = URGENCIA.AVISO_RECENTE;

    const nota = op?.score > 0 ? op.score : (sinal?.context?.score > 0 ? sinal.context.score : null);
    const linha = {
      id: ativo.id,
      ativo,
      simbolo: curto(ativo.symbol),
      nome: ativo.display_name || ativo.symbol,
      estados: estadosDoAtivo,
      sinal,
      op,
      preco,
      qualidade,
      fase,
      perto,
      urgencia,
      nota,
      recenciaMs: op ? (msDe(op.created_date) ?? 0) : (sinalMs ?? 0),
    };
    return { ...linha, ...fraseDaMoeda(linha, agoraMs) };
  });
}

/**
 * Uma linha também para a operação aberta de uma moeda DESATIVADA em Ativos (desligar só muda `is_active`; a operação continua aberta e o risco dela
 * não pode sumir da lista). Mesmo modelo de `construirLinhas`, com a moeda marcada como `desativada` e a frase avisando.
 */
export function linhasDeOpsSemMoeda({ opsExtras = [], estados = [], sinais = [], precos = {}, agoraMs }) {
  const moedas = opsExtras.map(({ op }) => ({ id: op.asset_id, symbol: op.symbol, display_name: `${curto(op.symbol)}/USDT`, is_active: false, desativada: true }));
  return construirLinhas({ ativos: moedas, estados, sinais, operacoes: opsExtras.map((e) => e.op), precos, agoraMs })
    .map((l) => ({ ...l, frase: `${l.frase} Moeda desativada em Ativos.` }));
}

/** Ordena do mais urgente ao menos: operação perto do stop → operação aberta → aviso recente → sem aviso. Empate: o mais recente primeiro, depois A–Z. */
export function ordenarPorUrgencia(linhas) {
  return [...linhas].sort((a, b) => (
    a.urgencia - b.urgencia
    || b.recenciaMs - a.recenciaMs
    || String(a.simbolo).localeCompare(String(b.simbolo))
  ));
}

const PRIORIDADE = { high: 0, medium: 1, low: 2 };

/** Ordem pedida pelo usuário no seletor: 'urgencia' (padrão), 'nota' ou 'prioridade'. */
export function ordenarLinhas(linhas, modo = 'urgencia') {
  if (modo === 'nota') {
    return [...linhas].sort((a, b) => (b.nota ?? 0) - (a.nota ?? 0) || a.urgencia - b.urgencia || String(a.simbolo).localeCompare(String(b.simbolo)));
  }
  if (modo === 'prioridade') {
    return [...linhas].sort((a, b) => (PRIORIDADE[a.sinal?.priority] ?? 3) - (PRIORIDADE[b.sinal?.priority] ?? 3) || a.urgencia - b.urgencia || String(a.simbolo).localeCompare(String(b.simbolo)));
  }
  return ordenarPorUrgencia(linhas);
}

/** Mesmo filtro do Dashboard atual (busca, lado/prioridade, timeframe) sobre as linhas já montadas. */
export function filtrarLinhas(linhas, { busca = '', lado = 'all', tf = 'all' } = {}) {
  const q = busca.trim().toLowerCase();
  return linhas.filter((l) => {
    if (q && !String(l.ativo.display_name || l.ativo.symbol || '').toLowerCase().includes(q)) return false;
    if (tf !== 'all' && !l.estados.some((s) => s.timeframe === tf)) return false;
    if (lado === 'all') return true;
    if (lado === 'high') return l.sinal?.priority === 'high' || (l.op?.score >= NOTA_PRIORIDADE_ALTA);
    return (l.op?.side || l.sinal?.signal_type) === lado;
  });
}

const ladoPalavra = (side) => (side === 'SELL' ? 'venda' : 'compra');

/** A frase de UMA moeda, em linguagem simples, mais o tom (para a cor/ícone da linha). */
export function fraseDaMoeda(linha, agoraMs) {
  const { simbolo, op, sinal, fase, preco, qualidade } = linha;
  const atrasado = ['stale', 'error', 'unknown'].includes(qualidade?.status);
  const avisoDados = atrasado ? ' Os dados desta moeda estão atrasados — confira antes de confiar.' : '';

  if (op) {
    const compra = op.side !== 'SELL';
    const posicao = compra ? 'comprado (aposta na alta)' : 'vendido (aposta na queda)';
    const entrada = usablePrice(op.entry_price);
    let pct = null;
    if (preco !== null && entrada !== null) pct = (compra ? (preco - entrada) / entrada : (entrada - preco) / entrada) * 100;

    let andamento;
    if (pct === null) andamento = 'sem cotação ao vivo agora para dizer como está';
    else if (Math.abs(pct) < 0.005) andamento = 'no zero a zero';
    else if (pct > 0) andamento = 'ganhando';
    else andamento = 'perdendo';

    // Os números (resultado, stop, alvo, tempo) ficam nas colunas da linha; a frase só conta o estado em palavras.
    const postura = stopPosture(op);
    let stop;
    if (postura === 'locked') stop = 'O stop já protege o lucro.';
    else if (postura === 'breakeven') stop = 'O stop está na entrada: se voltar, fecha sem perda.';
    else stop = 'O stop limita a perda.';

    const fecho = linha.perto
      ? 'Fique de olho: está perto do stop.'
      : 'Nada a fazer.';
    return {
      frase: `${simbolo} — ${posicao}, ${andamento}. ${stop} ${fecho}${avisoDados}`,
      tom: linha.perto ? 'atencao' : (compra ? 'compra' : 'venda'),
    };
  }

  if (sinal) {
    const tipo = ladoPalavra(sinal.signal_type);
    const quando = haQuanto(msDe(sinal.created_date), agoraMs);
    const tf = sinal.timeframe ? ` no gráfico de ${String(sinal.timeframe).toUpperCase()}` : '';
    if (fase?.phase === SIGNAL_PHASE.WAITING) {
      const resta = duracao(fase.msLeft);
      return {
        frase: `${simbolo} — aviso de ${tipo}${tf} ${quando}, esperando confirmação do app${resta ? ` (restam ${resta})` : ''}. Nada a fazer: se confirmar, o app abre a operação virtual sozinho.${avisoDados}`,
        tom: 'aguardando',
      };
    }
    if (fase?.phase === SIGNAL_PHASE.EXPIRED) {
      return { frase: `${simbolo} — aviso de ${tipo}${tf} ${quando} já passou sem virar operação. Nada a fazer.${avisoDados}`, tom: 'neutro' };
    }
    return { frase: `${simbolo} — aviso de ${tipo}${tf} ${quando}, só informação (não vira operação). Nada a fazer.${avisoDados}`, tom: 'neutro' };
  }

  return { frase: `${simbolo} — sem aviso recente. O app segue vigiando.${avisoDados}`, tom: 'neutro' };
}

/* ───────────────────────────── cotação vigente e operações sem linha ───────────────────────────── */

/** Mesma regra do `useLivePrice`: cotação com erro na última tentativa ou com mais de 90 s não vale como "preço de agora". */
export const COTACAO_VELHA_MS = 90_000;

/**
 * Devolve o preço da consulta só se ele ainda vale: sem erro na última atualização e lido há no máximo 90 s.
 * Sem isso o TanStack Query segue entregando a última cotação boa para sempre, e a tela afirmaria "tudo em ordem" sem preço fresco.
 * @param {{ data?: any, isError?: boolean, dataUpdatedAt?: number } | undefined} consulta
 * @param {number} agoraMs
 */
export function cotacaoVigente(consulta, agoraMs) {
  if (!consulta || consulta.isError) return null;
  const preco = usablePrice(consulta.data);
  if (preco === null) return null;
  const idade = consulta.dataUpdatedAt ? Math.max(0, agoraMs - consulta.dataUpdatedAt) : null;
  return idade !== null && idade > COTACAO_VELHA_MS ? null : preco;
}

/**
 * Operações abertas que NÃO têm linha na lista: a moeda foi desativada em Ativos (o desligar só muda `is_active`, a operação continua aberta).
 * A frase do topo precisa contá-las, senão diria "Sem operação aberta" com uma posição aberta.
 * @returns {{ simbolo: string, op: any, preco: number | null, perto: boolean }[]}
 */
export function opsSemLinha({ opsAtivas = [], ativos = [], precos = {} } = {}) {
  const ids = new Set(ativos.map((a) => a.id));
  return opsAtivas
    .filter((o) => STATUS_ATIVOS.includes(o.status) && !ids.has(o.asset_id))
    .map((op) => {
      const preco = usablePrice(precos[op.symbol]);
      return { simbolo: curto(op.symbol), op, preco, perto: operacaoPertoDoStop(op, preco) };
    });
}

/* ───────────────────────────── frase de estado (topo da tela) ───────────────────────────── */

const plural = (n, um, varios) => (n === 1 ? um : varios);

/**
 * "Para você conferir": os sinais de alta prioridade (VerificationTask pendentes) são só um LEMBRETE — não mudam nenhuma operação e nunca
 * competem com a frase de estado. Por isso vêm numa frase PRÓPRIA (`lembrete`), sem alarme, separada de `texto`.
 */
export function frasePraConferir(n) {
  if (!ehNumero(n) || n <= 0) return null;
  return `${n} ${n === 1 ? 'sinal espera' : 'sinais esperam'} a sua conferência (só lembrete).`;
}

/**
 * A frase do topo, gerada dos dados reais. `entrada`:
 *  - carregando / erro: estado da carga (erro = nada carregou e não sobrou cache).
 *  - monitoradas: quantas moedas.
 *  - linhas: as linhas já montadas (`construirLinhas`).
 *  - dadosAtrasados: quantas moedas estão com leitura atrasada/falha/sem leitura.
 *  - opsExtras: operações abertas sem linha (moeda desativada em Ativos), de `opsSemLinha`; contam na frase e no "perto do stop".
 *  - paraConferir: quantos sinais esperam conferência (só vira o `lembrete`; `null` = não sei, e nada é dito).
 * Ordem de gravidade: erro > carregando > operação perto do stop > dados atrasados > operação sem cotação > tudo em ordem.
 * @returns {{ tom: 'carregando'|'erro'|'atencao'|'ok'|'calmo', texto: string, lembrete: string | null }}
 */
export function fraseDeEstado({ carregando = false, erro = false, monitoradas = 0, linhas = [], dadosAtrasados = 0, opsExtras = [], paraConferir = null } = {}) {
  if (erro) {
    return { tom: 'erro', texto: 'Não consegui carregar os dados agora. Por isso não dá para dizer se algo exige atenção.', lembrete: null };
  }
  if (carregando) {
    return { tom: 'carregando', texto: 'Conferindo a ronda…', lembrete: null };
  }
  if (monitoradas === 0) {
    return { tom: 'calmo', texto: 'Nenhuma moeda está sendo vigiada ainda. Adicione moedas em Ativos para o app começar a ronda.', lembrete: null };
  }
  const lembrete = frasePraConferir(paraConferir);
  const ops = [...linhas.filter((l) => l.op), ...opsExtras];
  const perto = ops.filter((l) => l.perto);
  const semCotacao = ops.filter((l) => l.preco === null);
  const esperando = linhas.filter((l) => !l.op && l.fase?.phase === SIGNAL_PHASE.WAITING).length;

  if (perto.length > 0) {
    const nomes = perto.map((l) => l.simbolo).join(', ');
    const pct = distanciaAoStop(perto[0].op, perto[0].preco)?.pctDoPreco;
    return {
      tom: 'atencao',
      texto: perto.length === 1
        ? `Atenção: ${nomes} está perto do stop${pct !== undefined ? ` (a ${fmtPct(pct, 1)} do preço)` : ''}. O app registra o stop sozinho.`
        : `Atenção: ${perto.length} operações perto do stop (${nomes}). O app registra os stops sozinho.`,
      lembrete,
    };
  }
  if (dadosAtrasados > 0) {
    return {
      tom: 'atencao',
      texto: `Atenção: os dados de ${dadosAtrasados} ${plural(dadosAtrasados, 'moeda estão', 'moedas estão')} atrasados. Confira antes de confiar no que a tela mostra.`,
      lembrete,
    };
  }
  if (ops.length > 0) {
    const abertas = `${ops.length} ${plural(ops.length, 'operação aberta', 'operações abertas')}`;
    if (semCotacao.length > 0) {
      return {
        tom: 'atencao',
        texto: `Atenção: ${abertas}. Não consegui a cotação ao vivo de ${semCotacao.map((l) => l.simbolo).join(', ')}, então não dá para conferir o stop agora.`,
        lembrete,
      };
    }
    const desativada = opsExtras.length > 0
      ? ` ${opsExtras.length === 1 ? '1 delas é' : `${opsExtras.length} delas são`} de ${opsExtras.length === 1 ? 'uma moeda desativada' : 'moedas desativadas'} em Ativos.`
      : '';
    return { tom: 'ok', texto: `Tudo em ordem. ${abertas}, nenhuma exige ação.${desativada}`, lembrete };
  }
  if (esperando > 0) {
    return {
      tom: 'calmo',
      texto: `Sem operação aberta. ${esperando} ${plural(esperando, 'aviso esperando', 'avisos esperando')} confirmação do app — nada a fazer por enquanto.`,
      lembrete,
    };
  }
  return { tom: 'calmo', texto: `Sem operação aberta e nenhum aviso esperando. O app segue vigiando ${monitoradas} ${plural(monitoradas, 'moeda', 'moedas')}.`, lembrete };
}

/* ───────────────────────────── "Precisa de atenção": só o que exige olhar ───────────────────────────── */

/**
 * A lista de coisas que EXIGEM olhar agora: operação perto do stop, operação sem cotação vigente, moeda com dado atrasado/falha/sem leitura.
 * Lembretes (sinais para conferir), agenda e Telegram NÃO entram aqui: o painel só aparece quando esta lista não é vazia.
 * `tipo`: 'stop' | 'cotacao' | 'dados'.
 * @param {{ linhas?: any[], opsExtras?: any[], ativos?: any[], agoraMs: number }} entrada
 * @returns {{ id: string, tipo: 'stop'|'cotacao'|'dados', simbolo: string, texto: string }[]}
 */
export function itensDeAtencao({ linhas = [], opsExtras = [], ativos = [], agoraMs }) {
  /** @type {{ id: string, tipo: 'stop'|'cotacao'|'dados', simbolo: string, texto: string }[]} */
  const itens = [];
  const ops = [...linhas.filter((l) => l.op), ...opsExtras];
  for (const l of ops) {
    if (l.perto) {
      const d = distanciaAoStop(l.op, l.preco);
      const protege = stopPosture(l.op) === 'locked' ? ' O stop já protege lucro: se o preço tocar nele, a operação fecha com ganho.' : '';
      itens.push({
        id: `stop-${l.op.id}`, tipo: 'stop', simbolo: l.simbolo,
        texto: `${l.simbolo}: o preço está perto do stop (${fmtPreco(l.op.current_stop)})${d ? `, a ${fmtPct(d.pctDoPreco, 1)} do preço` : ''}.${protege || ' O app registra o stop sozinho.'}`,
      });
    }
  }
  for (const l of ops) {
    if (l.preco === null) {
      itens.push({ id: `cotacao-${l.op.id}`, tipo: 'cotacao', simbolo: l.simbolo, texto: `${l.simbolo}: sem cotação ao vivo agora, então não dá para conferir o stop.` });
    }
  }
  for (const a of ativos) {
    const q = assetDataQuality(a, agoraMs);
    if (!['stale', 'error', 'unknown'].includes(q.status)) continue;
    const nome = curto(a.symbol);
    const quando = ehNumero(q.ageMin) ? ` (último scan há ${duracao(q.ageMin * 60000)})` : '';
    const texto = q.status === 'stale'
      ? `${nome}: dados atrasados${quando}.`
      : q.status === 'error'
        ? `${nome}: o scan está falhando${quando}.`
        : `${nome}: ainda sem nenhuma leitura.`;
    itens.push({ id: `dados-${a.id}`, tipo: 'dados', simbolo: nome, texto });
  }
  return itens;
}

/* ───────────────────────────── números: 3 contadores grandes + "Ver os números" ───────────────────────────── */

const listaCortada = (nomes, max = 3) => {
  if (nomes.length <= max) return nomes.join(', ');
  return `${nomes.slice(0, max).join(', ')}, +${nomes.length - max}`;
};

/**
 * Os números do Dashboard atual, com os MESMOS critérios (src/pages/Dashboard.jsx):
 *  - prioridade alta: aviso do Range Filter com prioridade "high" OU operação ativa com nota ≥ 85;
 *  - aguardando: moeda com aviso do Range Filter (nos 50 mais recentes) que ainda não tem operação ativa.
 * Quando a lista de nomes passa de 3, mostra "+N" (o Dashboard atual corta sem avisar).
 * `nulos` = true devolve "—" nas contagens (carregando ou falha de carga: nunca "0" sem saber).
 * `ativosEmDia` = quantas moedas estão com dado em dia (o "monitorados" do Dashboard mostrava um ponto por moeda).
 */
export function resumoNumerico({ ativos = [], sinais = [], operacoes = [], pendentes = null, agoraMs, nulos = false, ativosEmDia = null }) {
  const rf = sinais.filter((s) => s.source === 'range_filter');
  const opsAtivas = operacoes.filter((o) => STATUS_ATIVOS.includes(o.status));
  /** @type {Array<[string, string]>} */
  const pares = [
    ...ativos.map((a) => /** @type {[string, string]} */ ([a.id, a.symbol])),
    ...sinais.map((s) => /** @type {[string, string]} */ ([s.asset_id, s.symbol])),
    ...operacoes.map((o) => /** @type {[string, string]} */ ([o.asset_id, o.symbol])),
  ].filter(([id, sym]) => id && sym);
  const nomePorId = new Map(pares);
  const nomes = (ids) => ids.map((id) => curto(nomePorId.get(id))).filter(Boolean);

  const idsAlta = [...new Set([
    ...rf.filter((s) => s.priority === 'high').map((s) => s.asset_id),
    ...opsAtivas.filter((o) => o.score >= NOTA_PRIORIDADE_ALTA).map((o) => o.asset_id),
  ])];
  const comOp = new Set(opsAtivas.map((o) => o.asset_id));
  const idsAguardando = [...new Set(rf.map((s) => s.asset_id))].filter((id) => !comOp.has(id));

  const inicioDoDia = (() => {
    const d = new Date(agoraMs + BRT_OFFSET_MS);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - BRT_OFFSET_MS;
  })();
  const hoje = rf.filter((s) => { const t = msDe(s.created_date); return t !== null && t >= inicioDoDia; }).length;

  const nomesOps = opsAtivas.map((o) => `${curto(o.symbol)} (${o.side === 'SELL' ? 'venda' : 'compra'}${o.status === 'RUNNER_ACTIVE' ? ', alvo 1 já realizado' : ''})`);

  return {
    nulos,
    monitoradas: ativos.length,
    opsAbertas: { n: opsAtivas.length, nomes: nomesOps, texto: listaCortada(nomesOps) },
    prioridadeAlta: { n: idsAlta.length, nomes: nomes(idsAlta), texto: listaCortada(nomes(idsAlta)) },
    aguardando: { n: idsAguardando.length, nomes: nomes(idsAguardando), texto: listaCortada(nomes(idsAguardando)) },
    avisosHoje: hoje,
    paraConferir: pendentes,
    ativosEmDia,
    historico: {
      compra: rf.filter((s) => s.signal_type === 'BUY').length,
      venda: rf.filter((s) => s.signal_type === 'SELL').length,
    },
  };
}

/**
 * Os 3 contadores grandes do topo: operações abertas, avisos novos hoje e moedas vigiadas. Com `nulos` (carregando ou falha de carga) viram "—".
 * `opsAbertas` vem de fora porque inclui a operação de moeda desativada (que não tem linha).
 * @returns {{ id: string, valor: string, rotulo: string }[]}
 */
export function contadoresDoTopo({ opsAbertas = null, resumo }) {
  const v = (n) => (resumo.nulos || n === null || n === undefined ? '—' : String(n));
  const ops = opsAbertas ?? resumo.opsAbertas.n;
  return [
    { id: 'ops', valor: v(ops), rotulo: ops === 1 ? 'operação aberta' : 'operações abertas' },
    { id: 'hoje', valor: v(resumo.avisosHoje), rotulo: resumo.avisosHoje === 1 ? 'aviso novo hoje' : 'avisos novos hoje' },
    { id: 'moedas', valor: v(resumo.monitoradas), rotulo: resumo.monitoradas === 1 ? 'moeda vigiada' : 'moedas vigiadas' },
  ];
}

/**
 * "Ver os números": cada número com o nome que o Dashboard atual usa, o valor e a explicação em linguagem simples. Palavras DIFERENTES para
 * contagens diferentes ("avisos novos hoje", "para você conferir", "histórico de avisos"). `nomes` já vem cortado em 3, com "+N".
 * @returns {{ id: string, termo: string, valor: string, nomes: string, explicacao: string }[]}
 */
export function linhasDosNumeros(r) {
  const n = (v) => (r.nulos || v === null || v === undefined ? '—' : String(v));
  const nomes = (bloco) => (!r.nulos && bloco.n > 0 && bloco.texto ? `(${bloco.texto})` : '');
  const em = r.ativosEmDia;
  return [
    { id: 'ops', termo: 'Operações abertas', valor: n(r.opsAbertas.n), nomes: nomes(r.opsAbertas), explicacao: 'posições virtuais que o app abriu e está acompanhando' },
    { id: 'alta', termo: 'Prioridade alta', valor: n(r.prioridadeAlta.n), nomes: nomes(r.prioridadeAlta), explicacao: 'aviso forte ou operação com nota 85 ou mais' },
    { id: 'aguardando', termo: 'Aguardando', valor: n(r.aguardando.n), nomes: nomes(r.aguardando), explicacao: 'tem aviso, mas ainda não tem operação aberta' },
    { id: 'hoje', termo: 'Avisos novos hoje', valor: n(r.avisosHoje), nomes: '', explicacao: 'avisos do Range Filter que chegaram desde a meia-noite de Brasília' },
    { id: 'conferir', termo: 'Para você conferir', valor: n(r.paraConferir), nomes: '', explicacao: 'sinais fortes esperando o seu “já vi” (só lembrete, não muda nenhuma operação)' },
    { id: 'historico', termo: 'Histórico de avisos', valor: r.nulos ? '—' : `${r.historico.compra} de compra e ${r.historico.venda} de venda`, nomes: '', explicacao: 'os 50 avisos mais recentes do Range Filter' },
    { id: 'moedas', termo: 'Moedas vigiadas', valor: n(r.monitoradas), nomes: '', explicacao: r.nulos || em === null || em === undefined ? 'moedas ligadas em Ativos' : `moedas ligadas em Ativos; ${em} com dado em dia` },
  ];
}

/** O mesmo resumo como texto corrido simples (testes e leitor de tela). */
export function textoDoResumo(r) {
  return linhasDosNumeros(r).map((l) => `${l.termo} (${l.explicacao}): ${l.valor}${l.nomes ? ` ${l.nomes}` : ''}.`).join(' ');
}

/* ───────────────────────────── risco da carteira: uma linha ───────────────────────────── */

/**
 * "Em aberto: +1,1 R em 2 operações": a soma do R em aberto de cada operação (a mesma conta de `resultadoEmAberto`, bruta, sem taxas).
 * Só se calcula com cotação vigente de TODAS as operações; faltando uma, `somaR` é nulo ("—") e `faltam` diz de quem.
 * @returns {{ n: number, somaR: number | null, faltam: string[] }}
 */
export function riscoDaCarteira({ ops = [], precos = {} } = {}) {
  const abertas = ops.filter((o) => STATUS_ATIVOS.includes(o?.status));
  const parcelas = abertas.map((op) => ({ simbolo: curto(op.symbol), r: resultadoEmAberto(op, usablePrice(precos[op.symbol])).r }));
  const faltam = parcelas.filter((p) => p.r === null).map((p) => p.simbolo);
  const somaR = abertas.length > 0 && faltam.length === 0 ? parcelas.reduce((t, p) => t + p.r, 0) : null;
  return { n: abertas.length, somaR, faltam };
}

/** A frase da carteira (ou `null` sem operação aberta). Explica o R na própria linha. */
export function textoRiscoDaCarteira(c) {
  if (!c || c.n === 0) return null;
  const quantas = `${c.n} ${c.n === 1 ? 'operação' : 'operações'}`;
  if (c.somaR === null) return `Em aberto: — em ${quantas} (falta a cotação ao vivo de ${c.faltam.join(', ')} para somar).`;
  return `Em aberto: ${fmtR(c.somaR, 1, true)} em ${quantas} (soma do R de cada uma; R = quantas vezes o risco inicial; bruto, sem taxas).`;
}

/* ───────────────────────────── detalhes de uma operação (nível profissional) ───────────────────────────── */

/** Resultado em aberto em % e em R (bruto, sem taxas) — mesma conta do cartão de operação (`describeProximity`). */
export function resultadoEmAberto(op, preco) {
  const { unrealizedPct } = describeProximity(op, preco);
  if (unrealizedPct === null) return { pct: null, r: null };
  const entrada = usablePrice(op?.entry_price);
  const inicial = usablePrice(op?.initial_stop);
  const riscoPct = entrada !== null && inicial !== null && entrada !== inicial ? (Math.abs(entrada - inicial) / entrada) * 100 : null;
  return { pct: unrealizedPct, r: riscoPct ? unrealizedPct / riscoPct : null };
}

/**
 * Os números da linha FECHADA de uma operação aberta (as colunas alinhadas à direita): resultado desde a entrada (% e R), stop atual com o que ele
 * protege ou limita, alvo 1 (saiu ou não) e há quanto tempo está aberta. Tudo reaproveita `resultadoEmAberto`, `stopPosture` e `stopOutcomeIfHit`.
 */
export function colunasDaOperacao(op, preco, agoraMs) {
  const { pct, r } = resultadoEmAberto(op, preco);
  const postura = stopPosture(op);
  const saida = stopOutcomeIfHit(op);
  const dist = distanciaAoStop(op, preco);
  let stopNota;
  if (postura === 'locked') stopNota = saida ? `protege ${fmtPctComSinal(saida.pct)}` : 'protege lucro';
  else if (postura === 'breakeven') stopNota = 'na entrada, sem perda';
  else stopNota = saida && saida.kind === 'loss' ? `perda máx. ${fmtPct(saida.pct)}` : 'limita a perda';
  return {
    pct,
    r,
    tom: pct === null ? 'neutro' : pct > 0 ? 'ganho' : pct < 0 ? 'perda' : 'neutro',
    stop: { preco: op.current_stop, postura, nota: stopNota, faltaPct: dist ? dist.pctDoPreco : null },
    alvo1: { preco: op.tp1, saiu: op.tp1_hit === true, fechaTudo: closesFullyAtTp1(op) },
    alvo2: { preco: op.tp2, saiu: op.tp2_hit === true },
    aberta: msDe(op?.created_date) === null ? null : duracaoCurta(agoraMs - msDe(op.created_date)),
  };
}

/**
 * O primeiro nível da linha aberta: 3 frases simples — quanto está ganhando ou perdendo, onde encerra com perda (ou com o lucro já protegido) e
 * onde realiza lucro. Sem "R" aqui: o R fica em "Mais detalhes", com explicação.
 * @returns {{ chave: 'resultado'|'perda'|'lucro', titulo: string, texto: string }[]}
 */
export function tresFrasesDaOperacao(op, preco) {
  const compra = op.side !== 'SELL';
  const entrada = usablePrice(op.entry_price);
  const p = usablePrice(preco);
  const { pct } = resultadoEmAberto(op, p);
  const postura = stopPosture(op);
  const saida = stopOutcomeIfHit(op);
  const stop = fmtPreco(op.current_stop);

  let resultado;
  if (pct === null) resultado = 'Sem cotação ao vivo agora para dizer quanto está ganhando ou perdendo.';
  else if (Math.abs(pct) < 0.005) resultado = `Está no zero a zero desde a entrada (${fmtPreco(entrada)}).`;
  else resultado = `Está ${pct > 0 ? 'ganhando' : 'perdendo'} ${fmtPct(pct)} desde a entrada (${fmtPreco(entrada)} → ${fmtPreco(p)}).`;

  let perda;
  const verbo = compra ? 'cair' : 'subir';
  if (postura === 'locked') perda = `O stop (${stop}) já protege o lucro: se o preço voltar até ele, a operação ainda fecha com ${saida ? fmtPctComSinal(saida.pct) : 'lucro'}.`;
  else if (postura === 'breakeven') perda = `O stop (${stop}) está na entrada: se o preço voltar até ele, a operação fecha sem perda.`;
  else perda = `Se o preço ${verbo} até o stop (${stop}), a perda fica em ${saida && saida.kind === 'loss' ? fmtPct(saida.pct) : 'o risco planejado'}.`;

  let lucro;
  if (op.tp1_hit === true) {
    const parcial = ehNumero(op.partial_percent) ? op.partial_percent : 50;
    const runner = ehNumero(op.runner_percent) ? op.runner_percent : 100 - parcial;
    lucro = closesFullyAtTp1(op)
      ? `O alvo 1 (${fmtPreco(op.tp1)}) já saiu e fechou a operação inteira.`
      : `O alvo 1 (${fmtPreco(op.tp1)}) já saiu: ${parcial}% da posição foi realizada e ${runner}% segue aberta (runner). O alvo 2 está em ${fmtPreco(op.tp2)}.`;
  }
  else if (closesFullyAtTp1(op)) lucro = `O alvo 1 (${fmtPreco(op.tp1)}) fecha a operação inteira com lucro.`;
  else lucro = `O alvo 1 está em ${fmtPreco(op.tp1)} (realiza parte do lucro) e o alvo 2 em ${fmtPreco(op.tp2)}.`;

  return [
    { chave: 'resultado', titulo: 'Agora', texto: resultado },
    { chave: 'perda', titulo: 'Onde encerra com perda', texto: perda },
    { chave: 'lucro', titulo: 'Onde realiza lucro', texto: lucro },
  ];
}

/** Rótulo do stop conforme o que ele protege hoje: "Perda máx." / "Stop na entrada" / "Stop protegido". */
export function rotuloDoStop(op) {
  const p = stopPosture(op);
  if (p === 'locked') return 'Stop protegido';
  if (p === 'breakeven') return 'Stop na entrada';
  return 'Perda máx.';
}

/** Duração de operação aberta, em texto. */
export function tempoAberta(op, agoraMs) {
  const t = msDe(op?.created_date);
  return t === null ? null : duracao(agoraMs - t);
}

/* ───────────────────────────── resumos de uma linha das barras recolhidas ───────────────────────────── */

export function resumoDosAvisos(sinais, agoraMs, indisponivel = false) {
  if (indisponivel) return 'Não foi possível carregar o histórico de avisos agora.';
  const rf = sinais.filter((s) => s.source === 'range_filter');
  if (rf.length === 0) return 'Nenhum aviso ainda. Rode um scan para começar.';
  const ultimo = rf[0];
  return `${rf.length} ${plural(rf.length, 'aviso', 'avisos')} no histórico; o último foi ${curto(ultimo.symbol)} (${ladoPalavra(ultimo.signal_type)}) ${haQuanto(msDe(ultimo.created_date), agoraMs)}.`;
}

export function resumoDaAgenda(eventos, agoraMs) {
  if (!Array.isArray(eventos)) return 'Agenda indisponível agora. Isso não afeta sinais nem operações.';
  const prox = eventos.filter((e) => ehNumero(e?.startMs) && e.startMs >= agoraMs && EVENT_META[e.kind]).sort((a, b) => a.startMs - b.startMs)[0];
  const ult = eventos.filter((e) => ehNumero(e?.startMs) && e.startMs < agoraMs && EVENT_META[e.kind]).sort((a, b) => b.startMs - a.startMs)[0];
  const partes = [];
  if (prox) partes.push(`Próximo: ${EVENT_META[prox.kind].short} ${formatCountdown(prox.startMs - agoraMs)}.`);
  if (ult) partes.push(`Última divulgação: ${EVENT_META[ult.kind].short} ${haQuanto(ult.startMs, agoraMs)}.`);
  return partes.length ? partes.join(' ') : 'Nenhum evento na agenda.';
}

export function resumoDoDesempenho(operacoes, classificar) {
  const fechadas = operacoes.filter((o) => !STATUS_ATIVOS.includes(o.status));
  if (fechadas.length === 0) return 'Nenhuma operação encerrada ainda.';
  const r = { WIN: 0, LOSS: 0, BE: 0 };
  for (const o of fechadas) { const c = classificar(o); if (c in r) r[c] += 1; }
  const medidas = r.WIN + r.LOSS + r.BE;
  const taxa = medidas > 0 ? Math.round((r.WIN / medidas) * 100) : null;
  return `Nas últimas ${fechadas.length} ${plural(fechadas.length, 'operação encerrada', 'operações encerradas')}: ${r.WIN} com ganho, ${r.LOSS} com perda${r.BE ? `, ${r.BE} no zero a zero` : ''}${taxa !== null ? ` (${taxa}% com ganho)` : ''}.`;
}

