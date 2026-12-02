/**
 * Lógica pura da Ronda v3 ("o instrumento"): sem React, sem rede, sem banco. Só LÊ dados que o Dashboard já carrega e os transforma
 * em texto e em posições. Nada aqui muda operação, stop, alvo ou nota: o motor nunca importa este arquivo.
 *
 * (É `.jsx` e não `.js` de propósito: um `.js` que importa `priceProximity` muda a ordem em que o tsc lê os arquivos e a catraca
 * de tipos acusa erro antigo como novo. Ver `scripts/typecheck-ratchet.mjs`.)
 */
import { SIGNAL_PHASE } from '@/lib/signalStatus';
import { usablePrice, stopPosture } from '@/lib/priceProximity';
import { isClosedOp, getClosedAt, classifyOutcome } from '@/lib/tradeMetrics';
import {
  curto, fmtPctComSinal, fmtPct, fmtPreco, resultadoEmAberto, distanciaAoStop, haQuanto,
} from './ronda';
import { EVENT_META } from '@/lib/marketContextBand';

/** Variáveis CSS inline (`--p`, `--q`) para o React: o tipo `CSSProperties` não conhece chaves que começam com `--`. */
export const cssVars = (obj) => /** @type {import('react').CSSProperties} */ (/** @type {any} */ (obj));

const ehNumero = (v) => typeof v === 'number' && Number.isFinite(v);
const msDe = (iso) => {
  const t = typeof iso === 'number' ? iso : new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
};
const plural = (n, um, varios) => (n === 1 ? um : varios);

/* ───────────────────────────── a lente: Simples ⇄ Completo ───────────────────────────── */

export const LENTES = Object.freeze({ SIMPLES: 'simples', COMPLETO: 'completo' });
export const CHAVE_LENTE = 'sentinel-ronda-lente';
export const lenteValida = (v) => (v === LENTES.SIMPLES || v === LENTES.COMPLETO ? v : null);

/**
 * O vocabulário das duas lentes. A MESMA tela fala duas línguas: a de quem quer só saber se está tudo bem ("Proteção", "1ª meta")
 * e a de quem opera ("Stop", "TP1"). Mudar de lente só troca estas palavras e mostra ou esconde linhas técnicas.
 */
export const VOCAB = Object.freeze({
  simples: {
    resultado: 'Resultado', stop: 'Proteção', tp1: '1ª meta', tp2: '2ª meta', aberta: 'Aberta há',
    ganhando: 'Ganhando', perdendo: 'Perdendo', zero: 'No zero a zero', nota: 'Força do aviso',
    risco: 'Onde perde', ganho: 'Onde ganha',
  },
  completo: {
    resultado: 'Resultado', stop: 'Stop', tp1: 'TP1', tp2: 'TP2', aberta: 'Aberta há',
    ganhando: 'Ganhando', perdendo: 'Perdendo', zero: 'Zero a zero', nota: 'Nota',
    risco: 'Risco', ganho: 'Alvos',
  },
});

/* ───────────────────────────── números em pt-BR: um formato só ───────────────────────────── */

/** Preço em dólar no formato único da tela: "US$ 3.288,00" (mesma função do resto da tela; ver `fmtPreco`). */
export const fmtUsd = fmtPreco;

/* ───────────────────────────── a régua comum do "Fio" (múltiplos de R) ───────────────────────────── */

/**
 * Onde um preço está em MÚLTIPLOS DE R (1 R = a distância da entrada ao stop inicial). A compra ganha para cima e a venda para baixo,
 * mas aqui o GANHO é sempre positivo: assim compra e venda crescem para o MESMO lado do desenho.
 * `null` sem entrada, stop inicial ou preço válidos.
 */
export function rMultiplo(op, preco) {
  const p = usablePrice(preco);
  const entrada = usablePrice(op?.entry_price);
  const inicial = usablePrice(op?.initial_stop);
  if (p === null || entrada === null || inicial === null) return null;
  const risco = Math.abs(entrada - inicial);
  if (risco === 0) return null;
  return (op.side === 'SELL' ? entrada - p : p - entrada) / risco;
}

const R_PADRAO = Object.freeze({ min: -1.5, max: 3.25 });

/**
 * A régua COMUM a todas as moedas: o mesmo intervalo de R para todas, para o tamanho do ganho ou da perda poder ser comparado a olho.
 * Começa em [−1,5 R ; +3,25 R] e só cresce, em passos de 0,25, se alguma operação tiver alvo, stop ou preço fora disso.
 * @returns {{ min: number, max: number }}
 */
export function escalaR(itens = []) {
  /** @type {number} */
  let min = R_PADRAO.min;
  /** @type {number} */
  let max = R_PADRAO.max;
  for (const { op, preco } of itens) {
    if (!op) continue;
    for (const p of [op.current_stop, op.initial_stop, op.tp1, op.tp2, preco]) {
      const r = rMultiplo(op, p);
      if (r === null) continue;
      if (r < min) min = r;
      if (r > max) max = r;
    }
  }
  return { min: Math.floor(min * 4) / 4, max: Math.ceil(max * 4) / 4 };
}

/** Posição (0 a 100) de um valor em R dentro da régua; preso às pontas quando sai dela. */
export function posicaoNoFio(r, escala) {
  if (!ehNumero(r)) return null;
  const pct = ((r - escala.min) / (escala.max - escala.min)) * 100;
  return Math.min(100, Math.max(0, pct));
}

/**
 * Tudo que o Fio desenha para UMA operação aberta: a entrada (zero), a proteção atual, a 1ª e a 2ª metas e o preço de agora, todos em
 * posição (0 a 100) da régua comum. Nível ausente = `null` (a tela não desenha nada no lugar: nunca inventa).
 */
export function fioDaOperacao(op, preco, escala) {
  const atual = rMultiplo(op, preco);
  const stopR = rMultiplo(op, op?.current_stop);
  const tp1R = rMultiplo(op, op?.tp1);
  const tp2R = rMultiplo(op, op?.tp2);
  const pos = (r) => posicaoNoFio(r, escala);
  return {
    entradaPct: pos(0),
    atualPct: pos(atual),
    stopPct: pos(stopR),
    tp1Pct: pos(tp1R),
    tp2Pct: pos(tp2R),
    atualR: atual, stopR, tp1R, tp2R,
    ganhando: atual !== null && atual > 0,
    perdendo: atual !== null && atual < 0,
    tp1Feito: op?.tp1_hit === true,
    tp2Feito: op?.tp2_hit === true,
    postura: stopPosture(op),
    semPreco: atual === null,
  };
}

/** Posição de um R nos rótulos do cabeçalho da régua: [{ r, pct }] só para os inteiros dentro da escala. */
export function marcasDaReguaR(escala) {
  const out = [];
  for (let r = Math.ceil(escala.min); r <= Math.floor(escala.max); r += 1) out.push({ r, pct: posicaoNoFio(r, escala) });
  return out;
}

/* ───────────────────────────── o veredito: UMA frase e UM número ───────────────────────────── */

const listaE = (itens, max = 4) => {
  const l = itens.length > max ? [...itens.slice(0, max), `mais ${itens.length - max}`] : itens;
  if (l.length <= 1) return l.join('');
  return `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`;
};

/**
 * A segunda linha do veredito: o número que o leigo entende, "2 operações abertas, as duas no lucro (+1,25% e +3,33%)".
 * `ops` = [{ pct }] (pct em % desde a entrada, `null` sem cotação vigente). Sem operação: `null`.
 */
export function resumoDasOperacoes(ops) {
  const n = ops.length;
  if (n === 0) return null;
  const abertas = `${n} ${plural(n, 'operação aberta', 'operações abertas')}`;
  const com = ops.filter((o) => ehNumero(o.pct));
  const sem = n - com.length;
  const lucro = com.filter((o) => o.pct >= 0.005);
  const prejuizo = com.filter((o) => o.pct <= -0.005);
  const zero = com.length - lucro.length - prejuizo.length;
  const lst = (arr) => listaE(arr.map((o) => fmtPctComSinal(o.pct)));
  const partes = [];
  if (sem === 0 && com.length === lucro.length) {
    const quant = n === 1 ? '' : n === 2 ? 'as duas ' : 'todas ';
    return `${abertas}, ${quant}no lucro (${lst(lucro)}).`;
  }
  if (sem === 0 && com.length === prejuizo.length) {
    const quant = n === 1 ? '' : n === 2 ? 'as duas ' : 'todas ';
    return `${abertas}, ${quant}no prejuízo (${lst(prejuizo)}).`;
  }
  if (lucro.length) partes.push(`${lucro.length} no lucro (${lst(lucro)})`);
  if (prejuizo.length) partes.push(`${prejuizo.length} no prejuízo (${lst(prejuizo)})`);
  if (zero) partes.push(`${zero} no zero a zero`);
  if (sem) partes.push(`${sem} sem cotação ao vivo`);
  return `${abertas}: ${listaE(partes)}.`;
}

/**
 * O veredito da tela: a frase grande (`titulo`) e a linha do número (`apoio`). Gerado dos dados reais.
 *  - carregando / erro: nunca afirma nada ("—" no apoio).
 *  - `linhas`: as linhas já montadas (`construirLinhas`); `opsExtras`: operações abertas de moeda desativada (contam também).
 * Ordem de gravidade: erro > carregando > sem moedas > operação perto do stop > dados atrasados > operação sem cotação > nada a fazer.
 * "Nada a fazer" aparece UMA vez, aqui; as tiras só falam quando há exceção.
 * @returns {{ tom: 'carregando'|'erro'|'atencao'|'ok'|'calmo', titulo: string, apoio: string }}
 */
export function veredito({ carregando = false, erro = false, monitoradas = 0, linhas = [], dadosAtrasados = 0, opsExtras = [] } = {}) {
  if (erro) return { tom: 'erro', titulo: 'Não consegui carregar os dados agora.', apoio: 'Por isso não dá para dizer se algo exige atenção.' };
  if (carregando) return { tom: 'carregando', titulo: 'Conferindo a ronda…', apoio: '—' };
  if (monitoradas === 0) {
    return { tom: 'calmo', titulo: 'Nenhuma moeda vigiada ainda.', apoio: 'Adicione moedas em Ativos para o app começar a ronda.' };
  }
  const ops = [...linhas.filter((l) => l.op), ...opsExtras];
  const comPct = ops.map((l) => ({ pct: resultadoEmAberto(l.op, l.preco).pct }));
  const resumo = resumoDasOperacoes(comPct);
  const perto = ops.filter((l) => l.perto);
  const semCotacao = ops.filter((l) => l.preco === null);
  const esperando = linhas.filter((l) => !l.op && l.fase?.phase === SIGNAL_PHASE.WAITING).length;

  if (perto.length > 0) {
    return {
      tom: 'atencao',
      titulo: perto.length === 1 ? `Atenção: ${perto[0].simbolo} está perto do stop.` : `Atenção: ${perto.length} operações perto do stop (${perto.map((l) => l.simbolo).join(', ')}).`,
      apoio: `${resumo} O app registra o stop sozinho.`,
    };
  }
  if (dadosAtrasados > 0) {
    return {
      tom: 'atencao',
      titulo: `Atenção: os dados de ${dadosAtrasados} ${plural(dadosAtrasados, 'moeda estão', 'moedas estão')} atrasados.`,
      apoio: `Confira antes de confiar no que a tela mostra.${resumo ? ` ${resumo}` : ''}`,
    };
  }
  if (ops.length > 0) {
    if (semCotacao.length > 0) {
      return {
        tom: 'atencao',
        titulo: `Atenção: sem cotação ao vivo de ${semCotacao.map((l) => l.simbolo).join(', ')}.`,
        apoio: `Não dá para conferir o stop agora. ${resumo}`,
      };
    }
    const desativada = opsExtras.length > 0
      ? ` ${opsExtras.length === 1 ? '1 delas é' : `${opsExtras.length} delas são`} de ${opsExtras.length === 1 ? 'uma moeda desativada' : 'moedas desativadas'} em Ativos.`
      : '';
    return { tom: 'ok', titulo: 'Nada a fazer agora.', apoio: `${resumo}${desativada}` };
  }
  if (esperando > 0) {
    return { tom: 'calmo', titulo: 'Nada a fazer agora.', apoio: `Sem operação aberta. ${esperando} ${plural(esperando, 'aviso esperando', 'avisos esperando')} confirmação do app.` };
  }
  return { tom: 'calmo', titulo: 'Nada a fazer agora.', apoio: `Sem operação aberta e nenhum aviso esperando. O app segue vigiando ${monitoradas} ${plural(monitoradas, 'moeda', 'moedas')}.` };
}

/* ───────────────────────────── a exceção na tira: o selo "Atenção" ───────────────────────────── */

const MOTIVO_CURTO = { stop: 'perto do stop', cotacao: 'sem cotação ao vivo', dados: 'dados atrasados' };

/**
 * Agrupa os itens de `itensDeAtencao` por moeda: a tira de cada moeda só "fala" quando tem exceção, com o selo "Atenção" e o motivo curto.
 * @returns {Map<string, { motivos: string[], textos: string[], curto: string }>}
 */
export function atencaoPorMoeda(itens = []) {
  const mapa = new Map();
  for (const i of itens) {
    const atual = mapa.get(i.simbolo) ?? { motivos: [], textos: [], curto: '' };
    atual.motivos.push(i.tipo);
    atual.textos.push(i.texto);
    mapa.set(i.simbolo, atual);
  }
  for (const v of mapa.values()) v.curto = [...new Set(v.motivos)].map((m) => MOTIVO_CURTO[m] ?? m).join(' e ');
  return mapa;
}

/* ───────────────────────────── "para você conferir": lembretes e a marca do anel ───────────────────────────── */

/**
 * Os lembretes (VerificationTask pendentes) agrupados por moeda e a regra de ligação com os avisos do eixo: um aviso do Range Filter ganha o
 * ANEL VAZIO quando existe uma tarefa pendente ligada a ele (mesmo id do evento, ou mesma moeda, lado e gráfico em até 5 minutos).
 * Só organiza a lista: marcar "visto" ou "ignorar" nunca muda uma operação.
 */
export function lembretesPendentes(tarefas = []) {
  return tarefas.filter((t) => t?.status === 'pending');
}

export function avisoTemLembrete(aviso, pendentes = []) {
  return pendentes.some((t) => {
    if (t.signal_event_id && t.signal_event_id === aviso.id) return true;
    const mesmaMoeda = curto(t.symbol) === aviso.simbolo;
    const lado = t.signal_type === 'SELL' ? 'venda' : 'compra';
    const tt = msDe(t.created_date);
    return mesmaMoeda && lado === aviso.lado && (t.timeframe ?? null) === (aviso.timeframe ?? null) && tt !== null && Math.abs(tt - aviso.ms) <= 5 * 60000;
  });
}

/* ───────────────────────────── "desde a sua última visita" (a ÚNICA invenção além da apresentação) ───────────────────────────── */

/*
 * ATENÇÃO, para quem for remover: tudo que é "desde a sua última visita" vive neste bloco, em `FaixaDeAusencia` (`Instrumento.jsx`),
 * em `useUltimaVisita` (`useLente.jsx`) e na chave `sentinel-ronda-ultima-visita` do localStorage. Usa SÓ dados que já existem
 * (avisos, operações) e o relógio do navegador; não grava nada no banco. Apagar este bloco e as 3 referências remove o recurso inteiro.
 */
export const CHAVE_ULTIMA_VISITA = 'sentinel-ronda-ultima-visita';
export const AUSENCIA_MINIMA_MS = 30 * 60 * 1000;

/**
 * O que mudou desde que o usuário saiu. `null` quando não saiu por tempo suficiente (menos de 30 min) ou na primeira visita (sem registro).
 * @returns {null | { desdeMs: number, ausencia: string, avisos: number, metas: string[], encerradas: {simbolo: string, resultado: string}[], vazio: boolean, frase: string }}
 */
export function resumoDesdeUltimaVisita({ ultimaMs, agoraMs, sinais = [], operacoes = [] }) {
  if (!ehNumero(ultimaMs) || !ehNumero(agoraMs) || ultimaMs > agoraMs || agoraMs - ultimaMs < AUSENCIA_MINIMA_MS) return null;
  const depois = (ms) => ms !== null && ms > ultimaMs && ms <= agoraMs;
  const avisos = sinais.filter((s) => s?.source === 'range_filter' && depois(msDe(s.created_date))).length;
  const metas = operacoes
    .filter((o) => (o?.tp1_hit === true || o?.tp1_hit_at) && depois(msDe(o.tp1_hit_real_time) ?? msDe(o.tp1_hit_at)))
    .map((o) => curto(o.symbol));
  const encerradas = operacoes
    .filter((o) => isClosedOp(o) && depois(msDe(getClosedAt(o))))
    .map((o) => {
      const c = classifyOutcome(o);
      return { simbolo: curto(o.symbol), resultado: c === 'WIN' ? 'ganho' : c === 'LOSS' ? 'perda' : c === 'BE' ? 'zero a zero' : 'sem resultado medido' };
    });
  const ausencia = haQuanto(ultimaMs, agoraMs);
  const partes = [];
  if (avisos > 0) partes.push(`${avisos} ${plural(avisos, 'aviso novo', 'avisos novos')}`);
  if (metas.length > 0) partes.push(`${plural(metas.length, '1ª meta', '1ªs metas')} de ${listaE([...new Set(metas)])} ${plural(metas.length, 'atingida', 'atingidas')}`);
  for (const e of encerradas) partes.push(`${e.simbolo} encerrou ${e.resultado === 'ganho' ? 'com ganho' : e.resultado === 'perda' ? 'com perda' : e.resultado === 'zero a zero' ? 'no zero a zero' : 'sem resultado medido'}`);
  const vazio = partes.length === 0;
  const frase = vazio
    ? `Desde a sua última visita (${ausencia}): nada de novo.`
    : `Desde a sua última visita (${ausencia}): ${listaE(partes, 5)}.`;
  return { desdeMs: ultimaMs, ausencia, avisos, metas, encerradas, vazio, frase };
}

/**
 * Decide se o relógio da "última visita" pode andar para a frente. Enquanto há um resumo pendente (o usuário ainda não clicou
 * "Marcar como visto"), o registro NÃO avança — senão recarregar a página apagaria o resumo sem ninguém ter lido.
 */
export function podeGravarVisita({ resumoPendente, marcouComoVisto }) {
  return marcouComoVisto || !resumoPendente;
}

/* ───────────────────────────── as palavras da tira, na lente certa ───────────────────────────── */

/** "Ganhando +1,25%" / "Perdendo −0,31%" (Simples) — o resultado em palavras, com o sinal explícito. */
export function resultadoEmPalavras(pct, lente = LENTES.SIMPLES) {
  const v = VOCAB[lente] ?? VOCAB.simples;
  if (!ehNumero(pct)) return '—';
  if (Math.abs(pct) < 0.005) return v.zero;
  return `${pct > 0 ? v.ganhando : v.perdendo} ${fmtPctComSinal(pct)}`;
}

/** O que a proteção (stop atual) faz, em uma frase curta que cabe na coluna. */
export function notaDaProtecao(op, lente = LENTES.SIMPLES) {
  const postura = stopPosture(op);
  const simples = lente === LENTES.SIMPLES;
  if (postura === 'locked') return simples ? 'já trava lucro' : 'lucro protegido';
  if (postura === 'breakeven') return simples ? 'na entrada, sem perda' : 'na entrada (breakeven)';
  return simples ? 'limita a perda' : 'stop inicial';
}

/** "Aberta há 3 h" curto e o texto de "perto do stop" para a coluna. */
export function distanciaTexto(op, preco) {
  const d = distanciaAoStop(op, preco);
  return d ? `a ${fmtPct(d.pctDoPreco, 1)} do stop` : null;
}

/* ───────────────────────────── resumos de uma linha dos capítulos (ao vivo, no cabeçalho de cada um) ───────────────────────────── */

/**
 * "O que aconteceu · 3 encerradas, 38 avisos, acerto 63%". Sem dado: "—" (nunca "0" enquanto carrega ou quando a carga falhou).
 * @param {{ carregando?: boolean, indisponivel?: boolean, operacoes?: any[], sinais?: any[] }} e
 */
export function resumoDoCapituloAconteceu({ carregando = false, indisponivel = false, operacoes = [], sinais = [] } = {}) {
  if (indisponivel) return 'não foi possível carregar';
  if (carregando) return '—';
  const fechadas = operacoes.filter((o) => isClosedOp(o));
  const r = { WIN: 0, LOSS: 0, BE: 0 };
  for (const o of fechadas) { const c = classifyOutcome(o); if (c in r) r[c] += 1; }
  const medidas = r.WIN + r.LOSS + r.BE;
  const taxa = medidas > 0 ? `acerto ${Math.round((r.WIN / medidas) * 100)}%` : 'sem acerto medido ainda';
  const avisos = sinais.filter((s) => s?.source === 'range_filter').length;
  return `${fechadas.length} ${plural(fechadas.length, 'encerrada', 'encerradas')}, ${avisos} ${plural(avisos, 'aviso', 'avisos')}, ${taxa}`;
}

/* ───────────────────────────── v3.1: moeda sem operação, melhor/pior ponto, nome do evento ───────────────────────────── */

export const JANELA_SEM_AVISO_MS = 48 * 3600 * 1000;

/**
 * O que a tira de uma moeda SEM operação aberta diz (só dado que já existe): "Último aviso: compra, há 3 h" (até 48 h),
 * "Sem aviso nas últimas 48 h" (nenhum aviso, ou o último é mais velho) ou, se o aviso espera confirmação, que o app abre a operação sozinho se confirmar.
 * @param {{ sinal?: any, fase?: any }} linha
 */
export function textoSemOperacao(linha, agoraMs) {
  const sinal = linha?.sinal ?? null;
  const ms = sinal ? msDe(sinal.created_date) : null;
  if (!sinal || ms === null || agoraMs - ms > JANELA_SEM_AVISO_MS) return 'Sem aviso nas últimas 48 h';
  const lado = sinal.signal_type === 'SELL' ? 'venda' : 'compra';
  if (linha.fase?.phase === SIGNAL_PHASE.WAITING) return `Aviso de ${lado}, ${haQuanto(ms, agoraMs)}, esperando confirmação do app`;
  return `Último aviso: ${lado}, ${haQuanto(ms, agoraMs)}`;
}

/**
 * "Melhor ponto" e "Pior ponto" em R, que o motor grava a cada scan (`mfe_r`, `mae_r`). O preço de agora é mais novo que o último scan, então o
 * melhor ponto nunca pode ser MENOR que o resultado de agora (nem o pior ponto MAIOR). Regra defensiva: usa o máximo (e o mínimo) com o resultado vivo.
 * Sem o campo na operação, devolve nulo (a tela não desenha nada).
 * @returns {{ melhor: number | null, pior: number | null }}
 */
export function melhorEPior(op, atualR) {
  const vivo = ehNumero(atualR) ? atualR : null;
  const melhor = ehNumero(op?.mfe_r) ? (vivo === null ? op.mfe_r : Math.max(op.mfe_r, vivo)) : null;
  const pior = ehNumero(op?.mae_r) ? (vivo === null ? op.mae_r : Math.min(op.mae_r, vivo)) : null;
  return { melhor, pior };
}

/** Nome do evento por extenso, para quem não sabe a sigla: "Inflação dos EUA (CPI)", "Emprego dos EUA (Payroll)". */
export function nomeDoEvento(kind) {
  if (kind === 'CPI') return 'Inflação dos EUA (CPI)';
  const m = EVENT_META[kind];
  return m ? `${m.title} (${m.short})` : String(kind ?? '');
}

/** Distância do preço de agora até o stop atual, "2,5%" (ou nulo sem cotação). */
export function distanciaAteOStop(op, preco) {
  const d = distanciaAoStop(op, preco);
  return d ? fmtPct(d.pctDoPreco, 1) : null;
}
