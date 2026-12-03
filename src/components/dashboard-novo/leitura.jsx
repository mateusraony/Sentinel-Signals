/**
 * Lógica pura da Ronda v4 (tabela de operações): sem React, sem rede, sem banco. Só LÊ dados que o Dashboard já carrega e os transforma
 * em texto e em posições. Nada aqui muda operação, stop, alvo ou nota: o motor nunca importa este arquivo.
 *
 * (É `.jsx` e não `.js` de propósito: um `.js` que importa `priceProximity` muda a ordem em que o tsc lê os arquivos e a catraca
 * de tipos acusa erro antigo como novo. Ver `scripts/typecheck-ratchet.mjs`.)
 */
import { SIGNAL_PHASE } from '@/lib/signalStatus';
import { stopPosture } from '@/lib/priceProximity';
import { isClosedOp, getClosedAt, classifyOutcome } from '@/lib/tradeMetrics';
import {
  curto, fmtPctComSinal, fmtPct, fmtPreco, resultadoEmAberto, distanciaAoStop, haQuanto,
} from './ronda';
import { EVENT_META, JUST_RELEASED_MS, formatCountdown } from '@/lib/marketContextBand';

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
 * ATENÇÃO, para quem for remover: tudo que é "desde a sua última visita" vive neste bloco, na frase de `DashboardNovo.jsx` (`ausencia-frase`),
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

/**
 * O relógio do CABEÇALHO: quando a TELA leu o banco pela última vez ("Tela atualizada às 14:00"; de outro dia: "Tela atualizada 11/11 às 23:10").
 * É diferente do "Último scan do sistema há N min" (linha do veredito), que é quando o robô leu os preços. Sem leitura ainda: "Aguardando dados".
 * @param {number|null|undefined} ts @param {number} agoraMs @param {string} [timeZone]
 */
export function textoTelaAtualizada(ts, agoraMs, timeZone) {
  if (!Number.isFinite(ts) || /** @type {number} */ (ts) <= 0) return 'Aguardando dados';
  const d = new Date(/** @type {number} */ (ts));
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone });
  const dia = (/** @type {Date} */ x) => x.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone });
  if (dia(d) === dia(new Date(agoraMs))) return `Tela atualizada às ${hora}`;
  return `Tela atualizada ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone })} às ${hora}`;
}

/**
 * O próximo evento importante que ainda NÃO aconteceu (o mais cedo entre os desta janela de 24 h e o primeiro de fora dela), para a linha
 * "Próximo evento importante: Inflação dos EUA (CPI) em 2d 6h". `null` sem agenda ou sem evento futuro.
 * @param {{ eventos?: any[], proximoFora?: any }} faixa saída de `montarFaixa`
 * @returns {null | { kind: string, nome: string, ms: number, aConfirmar: boolean }}
 */
export function proximoEvento(faixa, agoraMs) {
  const candidatos = [
    ...(faixa?.eventos ?? []).filter((e) => !e.passado && ehNumero(e.ms) && e.ms > agoraMs),
    ...(faixa?.proximoFora && ehNumero(faixa.proximoFora.ms) ? [faixa.proximoFora] : []),
  ].sort((a, b) => a.ms - b.ms);
  const e = candidatos[0];
  return e ? { kind: e.kind, nome: nomeDoEvento(e.kind), ms: e.ms, aConfirmar: e.aConfirmar === true } : null;
}

/** Quanto tempo antes do horário o evento "sobe de destaque" na linha do próximo evento (2 h). */
export const EVENTO_IMINENTE_MS = 2 * 3600 * 1000;

/**
 * O estado da linha "Próximo evento importante", só pelo relógio (`agoraMs` entra por parâmetro, então é testável com relógio mockado):
 *  - `durante`: um evento da agenda começou há menos de 30 min (a mesma janela de "acabou de sair" do resto do app, `JUST_RELEASED_MS`);
 *  - `iminente`: o próximo evento é daqui a 2 h ou menos (e a data está confirmada: evento "a confirmar" nunca sobe de destaque);
 *  - `normal`: qualquer outro caso, inclusive sem agenda (`evento` nulo).
 * @param {{ eventos?: any[], proximoFora?: any }} faixa saída de `montarFaixa`
 * @returns {{ modo: 'normal'|'iminente'|'durante', evento: null | { kind: string, nome: string, ms: number, aConfirmar: boolean } }}
 */
export function estadoDoEvento(faixa, agoraMs) {
  const andando = (faixa?.eventos ?? [])
    .filter((e) => ehNumero(e?.ms) && e.aConfirmar !== true && e.ms <= agoraMs && agoraMs - e.ms < JUST_RELEASED_MS)
    .sort((a, b) => b.ms - a.ms)[0];
  if (andando) return { modo: 'durante', evento: { kind: andando.kind, nome: nomeDoEvento(andando.kind), ms: andando.ms, aConfirmar: false } };
  const prox = proximoEvento(faixa, agoraMs);
  if (prox && !prox.aConfirmar && prox.ms - agoraMs <= EVENTO_IMINENTE_MS) return { modo: 'iminente', evento: prox };
  return { modo: 'normal', evento: prox };
}

/**
 * O resumo de uma linha do capítulo "Mais análises" (2 números vivos + o próximo evento): "27 encerradas, acerto 63%; próximo evento: CPI em 2d 10h".
 * "—" enquanto carrega, "não foi possível carregar" quando a carga falhou (nunca um "0" inventado).
 */
export function resumoMaisAnalises({ carregando = false, indisponivel = false, agendaCarregando = false, operacoes = [], evento = null, agendaDisponivel = true, agoraMs = Date.now() } = {}) {
  if (indisponivel) return 'não foi possível carregar';
  if (carregando) return '—';
  const fechadas = operacoes.filter((o) => isClosedOp(o));
  const r = { WIN: 0, LOSS: 0, BE: 0 };
  for (const o of fechadas) { const c = classifyOutcome(o); if (c in r) r[c] += 1; }
  const medidas = r.WIN + r.LOSS + r.BE;
  const taxa = medidas > 0 ? `acerto ${Math.round((r.WIN / medidas) * 100)}%` : 'sem acerto medido ainda';
  const agenda = agendaCarregando ? '—' : !agendaDisponivel ? 'agenda indisponível' : evento ? `${EVENT_META[evento.kind]?.short ?? evento.nome} ${formatCountdown(evento.ms - agoraMs)}` : 'nenhum à vista';
  return `${fechadas.length} ${plural(fechadas.length, 'encerrada', 'encerradas')}, ${taxa}; próximo evento: ${agenda}`;
}

/** Lista de colunas da tabela, por lente (a MESMA tela: o Completo só acrescenta colunas à direita). */
export const COLUNAS_EXTRA = Object.freeze(['Entrada', 'Preço', 'Até o stop', 'Em R', 'TP2', 'Nota', 'Melhor ponto', 'Pior ponto', '24 h', 'Tendência', 'Funding']);
