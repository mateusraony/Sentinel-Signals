import { describe, it, expect } from 'vitest';
import {
  fraseDeEstado, posicaoNaFaixa, marcasDeHora, distribuirEmLinhas, montarFaixa, construirLinhas, ordenarPorUrgencia, ordenarLinhas,
  filtrarLinhas, resumoNumerico, textoDoResumo, partesDoResumo, operacaoPertoDoStop, distanciaAoStop, resultadoEmAberto, fraseDaMoeda,
  cotacaoVigente, opsSemLinha, COTACAO_VELHA_MS,
  URGENCIA, JANELA, LIMIAR_PERTO_DO_STOP, fmtPct, fmtPctComSinal, fmtR, haQuanto, duracao, resumoDaFaixa, resumoDaAgenda, resumoDoDesempenho,
} from './ronda';

const H = 3600 * 1000;
const AGORA = Date.UTC(2026, 10, 30, 17, 50, 0); // 14:50 em Brasília

const ativo = (id, symbol, extra = {}) => ({ id, symbol, display_name: `${symbol.replace('USDT', '')}/USDT`, is_active: true, last_scan_at: new Date(AGORA - 6 * 60000).toISOString(), scan_status: 'success', ...extra });
const opBuy = (extra = {}) => ({
  id: 'op1', asset_id: 'a1', symbol: 'BTCUSDT', side: 'BUY', status: 'SIGNAL_CONFIRMED', entry_price: 100, initial_stop: 95, current_stop: 95,
  tp1: 107.5, tp2: 115, score: 80, created_date: new Date(AGORA - 4 * H).toISOString(), ...extra,
});
const sinal = (extra = {}) => ({
  id: 's1', asset_id: 'a2', symbol: 'ETHUSDT', source: 'range_filter', timeframe: '4h', signal_type: 'BUY', priority: 'medium',
  created_date: new Date(AGORA - 1 * H).toISOString(), context: { score: 70 }, ...extra,
});

describe('posicaoNaFaixa', () => {
  it('põe "agora" no centro, 24 h atrás na ponta esquerda e 24 h à frente na direita', () => {
    expect(posicaoNaFaixa(AGORA, AGORA).pct).toBeCloseTo(50);
    expect(posicaoNaFaixa(AGORA - 24 * H, AGORA).pct).toBeCloseTo(0);
    expect(posicaoNaFaixa(AGORA + 24 * H, AGORA).pct).toBeCloseTo(100);
    expect(posicaoNaFaixa(AGORA - 12 * H, AGORA).pct).toBeCloseTo(25);
    expect(posicaoNaFaixa(AGORA + 6 * H, AGORA).pct).toBeCloseTo(62.5);
  });
  it('marca o que cai fora da janela, com o lado', () => {
    expect(posicaoNaFaixa(AGORA - 30 * H, AGORA)).toEqual({ pct: 0, dentro: false, lado: 'antes' });
    expect(posicaoNaFaixa(AGORA + 44 * H, AGORA)).toEqual({ pct: 100, dentro: false, lado: 'depois' });
    expect(posicaoNaFaixa(NaN, AGORA).dentro).toBe(false);
  });
  it('respeita uma janela diferente', () => {
    expect(posicaoNaFaixa(AGORA + 6 * H, AGORA, { antesH: 6, depoisH: 6 }).pct).toBeCloseTo(100);
  });
});

describe('marcasDeHora', () => {
  it('gera marcas de 6 em 6 h no horário de Brasília e acha a virada do dia', () => {
    const marcas = marcasDeHora(AGORA);
    expect(marcas.map((m) => m.rotulo)).toEqual(['18h', '00h', '06h', '12h', '18h', '00h', '06h', '12h']);
    expect(marcas.filter((m) => m.dia).length).toBe(2);
    expect(marcas[0].diaTexto).toBeNull();
    expect(marcas[1].diaTexto).toMatch(/30\/11/);
    expect(marcas.every((m) => m.pct >= 0 && m.pct <= 100)).toBe(true);
  });
});

describe('distribuirEmLinhas', () => {
  it('põe itens que se sobrepõem em linhas diferentes e reaproveita a linha de cima quando há espaço', () => {
    const itens = [{ id: 'a', pct: 10 }, { id: 'b', pct: 12 }, { id: 'c', pct: 40 }];
    const r = distribuirEmLinhas(itens, 10);
    expect(r.find((i) => i.id === 'a').linha).toBe(0);
    expect(r.find((i) => i.id === 'b').linha).toBe(1);
    expect(r.find((i) => i.id === 'c').linha).toBe(0);
  });
  it('nunca passa do máximo de linhas', () => {
    const itens = Array.from({ length: 10 }, (_, i) => ({ id: i, pct: 5 + i * 0.1 }));
    const r = distribuirEmLinhas(itens, 20, 3);
    expect(Math.max(...r.map((i) => i.linha))).toBeLessThanOrEqual(2);
  });
});

describe('montarFaixa', () => {
  const eventos = [
    { id: 'CPI', kind: 'CPI', status: 'oficial', startMs: AGORA + 44 * H, startsAtUtc: new Date(AGORA + 44 * H).toISOString() },
    { id: 'FOMC', kind: 'FOMC', status: 'a_confirmar', startMs: AGORA + 5 * H },
    { id: 'NFP', kind: 'NFP', status: 'oficial', startMs: AGORA - 3 * 24 * H },
  ];
  const faixa = montarFaixa({
    agoraMs: AGORA,
    sinais: [
      sinal({ id: 'novo', created_date: new Date(AGORA - 2 * H).toISOString() }),
      sinal({ id: 'velho', created_date: new Date(AGORA - 30 * H).toISOString() }),
      sinal({ id: 'smc', source: 'smc_structure' }),
      sinal({ id: 'venda', signal_type: 'SELL', priority: 'high', created_date: new Date(AGORA - 10 * H).toISOString() }),
    ],
    operacoes: [opBuy({ created_date: new Date(AGORA - 50 * H).toISOString() }), opBuy({ id: 'op2', status: 'STOP_HIT' })],
    eventos,
    ativos: [ativo('a1', 'BTCUSDT')],
  });

  it('só desenha avisos do Range Filter dentro das últimas 24 h', () => {
    expect(faixa.avisos.map((a) => a.id)).toEqual(['venda', 'novo']);
    expect(faixa.avisos[0]).toMatchObject({ lado: 'venda', alta: true, simbolo: 'ETH' });
    expect(faixa.avisos[1].pct).toBeGreaterThan(faixa.avisos[0].pct);
  });
  it('desenha só operações abertas, da abertura até agora (50%), cortando à esquerda quando abriu antes da janela', () => {
    expect(faixa.barras).toHaveLength(1);
    expect(faixa.barras[0]).toMatchObject({ dePct: 0, atePct: 50, cortaEsquerda: true, simbolo: 'BTC', lado: 'compra' });
  });
  it('põe os eventos da janela e manda o próximo evento de fora para a ponta', () => {
    expect(faixa.eventos.map((e) => e.id)).toEqual(['FOMC']);
    expect(faixa.eventos[0].aConfirmar).toBe(true);
    expect(faixa.proximoFora.id).toBe('CPI');
  });
  it('acha o horário do último scan', () => {
    expect(faixa.ultimoScan.ms).toBe(AGORA - 6 * 60000);
  });
  it('agenda indisponível (null) não inventa evento e diz isso por escrito', () => {
    const f = montarFaixa({ agoraMs: AGORA, eventos: null });
    expect(f.eventos).toEqual([]);
    expect(f.agendaDisponivel).toBe(false);
    expect(f.resumoTexto).toMatch(/não está disponível/);
  });
  it('o resumo em texto descreve avisos, operações e eventos por extenso', () => {
    expect(faixa.resumoTexto).toMatch(/2 avisos nas últimas 24 horas \(1 de compra, 1 de venda\)/);
    expect(faixa.resumoTexto).toMatch(/1 operação aberta: BTC/);
    expect(faixa.resumoTexto).toMatch(/Eventos nesta janela: FOMC/);
    expect(resumoDaFaixa(montarFaixa({ agoraMs: AGORA, eventos: [] }), AGORA)).toMatch(/Nenhum aviso.*Nenhuma operação aberta/);
  });
  it('a janela padrão é de 24 h para cada lado', () => {
    expect(JANELA).toEqual({ antesH: 24, depoisH: 24 });
  });
});

describe('perto do stop', () => {
  it('mede a distância ao stop como fração do risco inicial', () => {
    const op = opBuy(); // risco = 5
    expect(distanciaAoStop(op, 96).fracaoDoRisco).toBeCloseTo(0.2);
    expect(distanciaAoStop(op, 96).pctDoPreco).toBeCloseTo((1 / 96) * 100);
    expect(distanciaAoStop(op, null)).toBeNull();
  });
  it('compra: perto quando o preço está colado no stop; longe quando passou da entrada', () => {
    expect(operacaoPertoDoStop(opBuy(), 96)).toBe(true);
    expect(operacaoPertoDoStop(opBuy(), 101)).toBe(false);
    expect(LIMIAR_PERTO_DO_STOP).toBeGreaterThan(0);
  });
  it('venda: o lado se inverte', () => {
    const venda = opBuy({ side: 'SELL', entry_price: 100, initial_stop: 105, current_stop: 105, tp1: 92.5, tp2: 85 });
    expect(operacaoPertoDoStop(venda, 104)).toBe(true);
    expect(operacaoPertoDoStop(venda, 98)).toBe(false);
  });
  it('sem cotação nunca diz que está perto', () => {
    expect(operacaoPertoDoStop(opBuy(), null)).toBe(false);
  });
});

describe('construirLinhas e ordenação por urgência', () => {
  const ativos = [ativo('a1', 'BTCUSDT'), ativo('a2', 'ETHUSDT'), ativo('a3', 'SOLUSDT'), ativo('a4', 'LINKUSDT'), ativo('a5', 'ARBUSDT')];
  const sinais = [
    sinal({ id: 'eth', asset_id: 'a2', symbol: 'ETHUSDT', created_date: new Date(AGORA - 2 * H).toISOString() }),
    sinal({ id: 'link', asset_id: 'a4', symbol: 'LINKUSDT', created_date: new Date(AGORA - 40 * H).toISOString() }),
  ];
  const operacoes = [opBuy(), opBuy({ id: 'op-sol', asset_id: 'a3', symbol: 'SOLUSDT', entry_price: 200, initial_stop: 190, current_stop: 190, tp1: 215, tp2: 230, created_date: new Date(AGORA - 2 * H).toISOString(), score: 70 })];
  const precos = { BTCUSDT: 103, SOLUSDT: 191 }; // SOL colada no stop
  const linhas = construirLinhas({ ativos, sinais, operacoes, precos, agoraMs: AGORA });

  it('operações primeiro (a perto do stop no topo), depois aviso recente, depois sem aviso recente', () => {
    const ordem = ordenarPorUrgencia(linhas).map((l) => l.simbolo);
    expect(ordem.slice(0, 3)).toEqual(['SOL', 'BTC', 'ETH']);
    expect(linhas.find((l) => l.simbolo === 'SOL').urgencia).toBe(URGENCIA.OPERACAO_PERTO_DO_STOP);
    expect(linhas.find((l) => l.simbolo === 'BTC').urgencia).toBe(URGENCIA.OPERACAO_ABERTA);
    expect(linhas.find((l) => l.simbolo === 'ETH').urgencia).toBe(URGENCIA.AVISO_RECENTE);
    // aviso de 40 h atrás já não é "recente" e fica junto das moedas sem aviso
    expect(linhas.find((l) => l.simbolo === 'LINK').urgencia).toBe(URGENCIA.SEM_AVISO);
    expect(linhas.find((l) => l.simbolo === 'ARB').urgencia).toBe(URGENCIA.SEM_AVISO);
  });
  it('desempata pelo mais recente e depois por ordem alfabética', () => {
    const ordem = ordenarPorUrgencia(linhas).map((l) => l.simbolo);
    expect(ordem.indexOf('LINK')).toBeLessThan(ordem.indexOf('ARB')); // LINK tem aviso (recência > 0)
  });
  it('não muda o vetor original', () => {
    const copia = [...linhas];
    ordenarPorUrgencia(linhas);
    expect(linhas).toEqual(copia);
  });
  it('a frase da operação diz em linguagem simples o estado e termina com a ação', () => {
    const btc = linhas.find((l) => l.simbolo === 'BTC');
    expect(btc.frase).toMatch(/^BTC — comprado \(aposta na alta\), ganhando 3,00% desde a entrada/);
    expect(btc.frase).toMatch(/Nada a fazer\.$/);
    const sol = linhas.find((l) => l.simbolo === 'SOL');
    expect(sol.frase).toMatch(/perto do stop/);
    expect(sol.tom).toBe('atencao');
  });
  it('a frase do aviso esperando confirmação diz o que o app faz e que não há nada a fazer', () => {
    const eth = linhas.find((l) => l.simbolo === 'ETH');
    expect(eth.frase).toMatch(/esperando confirmação do app \(restam 2 h\)/);
    expect(eth.frase).toMatch(/Nada a fazer/);
    expect(eth.tom).toBe('aguardando');
  });
  it('sem aviso nem operação, diz que segue vigiando', () => {
    expect(linhas.find((l) => l.simbolo === 'ARB').frase).toBe('ARB — sem aviso recente. O app segue vigiando.');
  });
  it('sem cotação ao vivo a frase não inventa ganho nem perda', () => {
    const l = construirLinhas({ ativos: [ativos[0]], operacoes: [opBuy()], precos: {}, agoraMs: AGORA })[0];
    expect(l.frase).toMatch(/sem cotação ao vivo/);
    expect(l.frase).not.toMatch(/ganhando|perdendo/);
  });
  it('dado atrasado aparece na frase', () => {
    const velho = ativo('a1', 'BTCUSDT', { last_scan_at: new Date(AGORA - 5 * H).toISOString() });
    const l = construirLinhas({ ativos: [velho], precos: {}, agoraMs: AGORA })[0];
    expect(l.frase).toMatch(/dados desta moeda estão atrasados/);
  });
  it('ordenarLinhas por nota e por prioridade', () => {
    const porNota = ordenarLinhas(linhas, 'nota').map((l) => l.simbolo);
    expect(porNota[0]).toBe('BTC'); // nota 80 da operação
    const alta = construirLinhas({ ativos, sinais: [sinal({ asset_id: 'a5', symbol: 'ARBUSDT', priority: 'high' }), ...sinais], operacoes: [], precos: {}, agoraMs: AGORA });
    expect(ordenarLinhas(alta, 'prioridade')[0].simbolo).toBe('ARB');
  });
  it('filtrarLinhas: busca, lado e prioridade alta', () => {
    expect(filtrarLinhas(linhas, { busca: 'eth' }).map((l) => l.simbolo)).toEqual(['ETH']);
    expect(filtrarLinhas(linhas, { lado: 'BUY' }).map((l) => l.simbolo).sort()).toEqual(['BTC', 'ETH', 'LINK', 'SOL']);
    expect(filtrarLinhas(linhas, { lado: 'high' })).toEqual([]);
  });
});

describe('fraseDeEstado', () => {
  const linhaOp = (extra = {}) => ({ op: opBuy(), perto: false, preco: 103, simbolo: 'BTC', ...extra });
  it('carregando: nunca afirma nada', () => {
    expect(fraseDeEstado({ carregando: true })).toEqual({ tom: 'carregando', texto: 'Conferindo a ronda…' });
  });
  it('erro de carga: avisa que não dá para dizer, mesmo que haja linhas', () => {
    const r = fraseDeEstado({ erro: true, monitoradas: 3, linhas: [linhaOp()] });
    expect(r.tom).toBe('erro');
    expect(r.texto).toMatch(/Não consegui carregar/);
    expect(r.texto).not.toMatch(/Tudo em ordem/);
  });
  it('erro vence carregando', () => {
    expect(fraseDeEstado({ erro: true, carregando: true }).tom).toBe('erro');
  });
  it('tudo em ordem com 2 operações abertas', () => {
    const r = fraseDeEstado({ monitoradas: 6, linhas: [linhaOp(), linhaOp()] });
    expect(r).toEqual({ tom: 'ok', texto: 'Tudo em ordem. 2 operações abertas, nenhuma exige ação sua.' });
  });
  it('singular: 1 operação aberta', () => {
    expect(fraseDeEstado({ monitoradas: 6, linhas: [linhaOp()] }).texto).toBe('Tudo em ordem. 1 operação aberta, nenhuma exige ação sua.');
  });
  it('operação perto do stop vira atenção, com o nome e a distância', () => {
    const r = fraseDeEstado({ monitoradas: 6, linhas: [linhaOp({ perto: true, preco: 96 })] });
    expect(r.tom).toBe('atencao');
    expect(r.texto).toMatch(/^Atenção: BTC está perto do stop \(a 1,0% do preço\)/);
  });
  it('várias perto do stop', () => {
    const r = fraseDeEstado({ monitoradas: 6, linhas: [linhaOp({ perto: true }), linhaOp({ perto: true, simbolo: 'ETH' })] });
    expect(r.texto).toMatch(/^Atenção: 2 operações perto do stop \(BTC, ETH\)/);
  });
  it('dados atrasados viram atenção e não "tudo em ordem"', () => {
    const r = fraseDeEstado({ monitoradas: 6, linhas: [linhaOp()], dadosAtrasados: 2 });
    expect(r.tom).toBe('atencao');
    expect(r.texto).toMatch(/dados de 2 moedas estão atrasados/);
    expect(fraseDeEstado({ monitoradas: 6, linhas: [], dadosAtrasados: 1 }).texto).toMatch(/dados de 1 moeda estão atrasados/);
  });
  it('operação sem cotação ao vivo não diz "tudo em ordem"', () => {
    const r = fraseDeEstado({ monitoradas: 6, linhas: [linhaOp({ preco: null })] });
    expect(r.texto).not.toMatch(/Tudo em ordem/);
    expect(r.texto).toMatch(/cotação ao vivo de BTC/);
  });
  it('sem operação: com aviso esperando e sem nada', () => {
    const esperando = { op: null, fase: { phase: 'waiting' }, simbolo: 'ETH' };
    expect(fraseDeEstado({ monitoradas: 6, linhas: [esperando] }).texto).toMatch(/^Sem operação aberta\. 1 aviso esperando confirmação do app/);
    expect(fraseDeEstado({ monitoradas: 6, linhas: [] }).texto).toBe('Sem operação aberta e nenhum aviso esperando. O app segue vigiando 6 moedas.');
  });
  it('sem moedas monitoradas', () => {
    expect(fraseDeEstado({ monitoradas: 0 }).texto).toMatch(/Nenhuma moeda está sendo vigiada/);
  });
});

describe('resumo numérico', () => {
  const ativos = [ativo('a1', 'BTCUSDT'), ativo('a2', 'ETHUSDT'), ativo('a3', 'SOLUSDT'), ativo('a4', 'LINKUSDT'), ativo('a5', 'ARBUSDT'), ativo('a6', 'FETUSDT')];
  const sinais = [
    sinal({ id: '1', asset_id: 'a1', symbol: 'BTCUSDT', priority: 'high' }),
    sinal({ id: '2', asset_id: 'a2', symbol: 'ETHUSDT' }),
    sinal({ id: '3', asset_id: 'a3', symbol: 'SOLUSDT', priority: 'high', signal_type: 'SELL', created_date: new Date(AGORA - 30 * H).toISOString() }),
    sinal({ id: '4', asset_id: 'a4', symbol: 'LINKUSDT', priority: 'high' }),
    sinal({ id: '5', asset_id: 'a5', symbol: 'ARBUSDT', priority: 'high' }),
    sinal({ id: '6', asset_id: 'a6', symbol: 'FETUSDT', source: 'smc_structure' }),
  ];
  const operacoes = [opBuy({ score: 90 })];
  const r = resumoNumerico({ ativos, sinais, operacoes, pendentes: 4, agoraMs: AGORA });

  it('usa as mesmas definições do Dashboard atual', () => {
    // alta prioridade: sinais RF high (BTC, SOL, LINK, ARB) + operação ativa com nota >= 85 (BTC, já contado) = 4
    expect(r.prioridadeAlta.n).toBe(4);
    // aguardando: tem sinal RF e não tem operação ativa: ETH, SOL, LINK, ARB = 4 (BTC tem operação; FET só tem SMC)
    expect(r.aguardando.n).toBe(4);
    expect(r.historico).toEqual({ compra: 4, venda: 1 });
  });
  it('corta a lista de nomes em 3 e MOSTRA o "+N"', () => {
    expect(r.prioridadeAlta.texto).toBe('BTC, SOL, LINK, +1');
    expect(r.aguardando.texto).toBe('ETH, SOL, LINK, +1');
  });
  it('conta "avisos novos hoje" a partir da meia-noite de Brasília', () => {
    expect(r.avisosHoje).toBe(4); // 1, 2, 4, 5 (às 16:50 UTC-menos-1h etc.); o de SOL é de 30 h atrás
  });
  it('usa palavras diferentes para contagens diferentes', () => {
    const t = textoDoResumo(r);
    expect(t).toMatch(/Avisos novos hoje: 4\./);
    expect(t).toMatch(/Para você conferir: 4\./);
    expect(t).toMatch(/No histórico de avisos: 4 de compra e 1 de venda\./);
    expect(t).toMatch(/Prioridade alta \(aviso forte ou operação com nota 85 ou mais\)/);
  });
  it('carregando ou com falha: todas as contagens viram "—", nunca "0"', () => {
    const nulo = resumoNumerico({ ativos: [], sinais: [], operacoes: [], pendentes: null, agoraMs: AGORA, nulos: true });
    const t = textoDoResumo(nulo);
    expect(t).not.toMatch(/\b0\b/);
    expect(t).toMatch(/Vigiando — moedas/);
    expect(t).toMatch(/Para você conferir: —\./);
    expect(partesDoResumo(nulo).flat().filter((p) => typeof p !== 'string').every((p) => p.v === '—')).toBe(true);
  });
  it('pendentes nulos (falha ao carregar a verificação) viram "—" mesmo com o resto carregado', () => {
    expect(textoDoResumo(resumoNumerico({ ativos, sinais, operacoes, pendentes: null, agoraMs: AGORA }))).toMatch(/Para você conferir: —\./);
  });
});

describe('formatadores e detalhes', () => {
  it('formata em pt-BR', () => {
    expect(fmtPct(0.756)).toBe('0,76%');
    expect(fmtPctComSinal(0.756)).toBe('+0,76%');
    expect(fmtPctComSinal(-0.31)).toBe('−0,31%');
    expect(fmtR(1.5)).toBe('+1,50R');
    expect(fmtPct(null)).toBe('—');
  });
  it('idade e duração em texto', () => {
    expect(haQuanto(AGORA - 7 * H, AGORA)).toBe('há 7 h');
    expect(haQuanto(AGORA - 3 * 24 * H, AGORA)).toBe('há 3 dias');
    expect(haQuanto(AGORA - 5 * 60000, AGORA)).toBe('há 5 min');
    expect(duracao(26 * H)).toBe('1 dia e 2 h');
    expect(duracao(4 * H)).toBe('4 h');
  });
  it('resultado em aberto em % e em R', () => {
    const { pct, r } = resultadoEmAberto(opBuy(), 105); // entrada 100, risco 5%
    expect(pct).toBeCloseTo(5);
    expect(r).toBeCloseTo(1);
    expect(resultadoEmAberto(opBuy(), null)).toEqual({ pct: null, r: null });
  });
  it('frase de operação de venda perdendo', () => {
    const venda = opBuy({ side: 'SELL', entry_price: 100, initial_stop: 105, current_stop: 105, tp1: 92.5, tp2: 85 });
    const { frase } = fraseDaMoeda({ simbolo: 'BTC', op: venda, preco: 101, perto: false, qualidade: { status: 'ok' } }, AGORA);
    expect(frase).toMatch(/vendido \(aposta na queda\), perdendo 1,00% desde a entrada/);
  });
  it('resumos de uma linha das barras recolhidas', () => {
    expect(resumoDaAgenda(null, AGORA)).toMatch(/indisponível/);
    expect(resumoDaAgenda([{ id: 'c', kind: 'CPI', startMs: AGORA + 44 * H }, { id: 'n', kind: 'NFP', startMs: AGORA - 72 * H }], AGORA)).toBe('Próximo: CPI em 1d 20h. Última divulgação: Payroll há 3 dias.');
    expect(resumoDoDesempenho([opBuy({ status: 'STOP_HIT' })], () => 'LOSS')).toMatch(/1 operação encerrada: 0 com ganho, 1 com perda/);
    expect(resumoDoDesempenho([], () => 'WIN')).toMatch(/Nenhuma operação encerrada/);
  });
});

// Achados da revisão automática do PR #638 (Codex): a frase não pode afirmar "tudo em ordem" sem preço fresco
// nem ignorar uma operação aberta cuja moeda foi desativada.
describe('cotacaoVigente (preço só vale se for recente e sem erro)', () => {
  const ok = (extra = {}) => ({ data: 100, isError: false, dataUpdatedAt: AGORA - 10_000, ...extra });
  it('cotação recente e sem erro vale', () => {
    expect(cotacaoVigente(ok(), AGORA)).toBe(100);
  });
  it('erro na última atualização invalida, mesmo com dado antigo em cache', () => {
    expect(cotacaoVigente(ok({ isError: true }), AGORA)).toBeNull();
  });
  it('mais de 90 s sem atualizar invalida (a atualização seguinte falhou e o cache seguia entregando o preço velho)', () => {
    expect(cotacaoVigente(ok({ dataUpdatedAt: AGORA - COTACAO_VELHA_MS - 1 }), AGORA)).toBeNull();
    expect(cotacaoVigente(ok({ dataUpdatedAt: AGORA - COTACAO_VELHA_MS }), AGORA)).toBe(100);
  });
  it('sem dado, preço inválido ou consulta ausente: nulo', () => {
    expect(cotacaoVigente(undefined, AGORA)).toBeNull();
    expect(cotacaoVigente(ok({ data: null }), AGORA)).toBeNull();
    expect(cotacaoVigente(ok({ data: 0 }), AGORA)).toBeNull();
    expect(cotacaoVigente(ok({ data: 'abc' }), AGORA)).toBeNull();
  });
  it('preço velho some da frase: operação aberta sem cotação vigente não vira "tudo em ordem"', () => {
    const preco = cotacaoVigente({ data: 103, isError: true, dataUpdatedAt: AGORA - 5 * 60_000 }, AGORA);
    const r = fraseDeEstado({ monitoradas: 1, linhas: [{ op: opBuy(), perto: false, preco, simbolo: 'BTC' }] });
    expect(r.texto).not.toMatch(/Tudo em ordem/);
    expect(r.texto).toMatch(/Não consegui a cotação ao vivo de BTC/);
  });
});

describe('opsSemLinha e a frase de estado (operação aberta em moeda desativada)', () => {
  const ativosAtivos = [ativo('a2', 'ETHUSDT')];
  it('devolve só as operações abertas cuja moeda não está na lista', () => {
    const naLista = opBuy({ id: 'o2', asset_id: 'a2', symbol: 'ETHUSDT' });
    const foraDaLista = opBuy({ id: 'o1', asset_id: 'a1', symbol: 'BTCUSDT' });
    const encerrada = opBuy({ id: 'o3', asset_id: 'a9', symbol: 'SOLUSDT', status: 'STOP_HIT' });
    const r = opsSemLinha({ opsAtivas: [naLista, foraDaLista, encerrada], ativos: ativosAtivos, precos: { BTCUSDT: 103 } });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ simbolo: 'BTC', preco: 103, perto: false });
  });
  it('marca "perto do stop" também para a operação sem linha', () => {
    const r = opsSemLinha({ opsAtivas: [opBuy()], ativos: ativosAtivos, precos: { BTCUSDT: 95.5 } });
    expect(r[0].perto).toBe(true);
  });
  it('sem preço vigente, o preço da operação sem linha é nulo', () => {
    expect(opsSemLinha({ opsAtivas: [opBuy()], ativos: ativosAtivos, precos: { BTCUSDT: null } })[0].preco).toBeNull();
  });
  it('a frase NÃO diz "Sem operação aberta" quando só existe operação em moeda desativada', () => {
    const extras = opsSemLinha({ opsAtivas: [opBuy()], ativos: ativosAtivos, precos: { BTCUSDT: 103 } });
    const r = fraseDeEstado({ monitoradas: 1, linhas: [{ op: null, fase: null, simbolo: 'ETH', preco: null }], opsExtras: extras });
    expect(r.texto).not.toMatch(/Sem operação aberta/);
    expect(r.texto).toMatch(/1 operação aberta/);
    expect(r.texto).toMatch(/uma moeda desativada em Ativos/);
  });
  it('a frase avisa "perto do stop" mesmo quando a operação é de moeda desativada', () => {
    const extras = opsSemLinha({ opsAtivas: [opBuy()], ativos: ativosAtivos, precos: { BTCUSDT: 95.5 } });
    const r = fraseDeEstado({ monitoradas: 1, linhas: [{ op: null, fase: null, simbolo: 'ETH', preco: null }], opsExtras: extras });
    expect(r.tom).toBe('atencao');
    expect(r.texto).toMatch(/BTC está perto do stop/);
  });
  it('plural: mais de uma operação em moeda desativada', () => {
    const extras = opsSemLinha({ opsAtivas: [opBuy(), opBuy({ id: 'o9', asset_id: 'a8', symbol: 'SOLUSDT' })], ativos: ativosAtivos, precos: { BTCUSDT: 103, SOLUSDT: 103 } });
    const r = fraseDeEstado({ monitoradas: 1, linhas: [], opsExtras: extras });
    expect(r.texto).toMatch(/2 operações abertas/);
    expect(r.texto).toMatch(/2 delas são de moedas desativadas em Ativos/);
  });
});
