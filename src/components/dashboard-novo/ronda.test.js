import { describe, it, expect } from 'vitest';
import {
  fraseDeEstado, posicaoNaFaixa, marcasDeHora, distribuirEmLinhas, montarFaixa, construirLinhas, ordenarPorUrgencia, ordenarLinhas,
  filtrarLinhas, resumoNumerico, textoDoResumo, operacaoPertoDoStop, distanciaAoStop, resultadoEmAberto, fraseDaMoeda,
  cotacaoVigente, opsSemLinha, COTACAO_VELHA_MS,
  empilharIntervalos, desfechoDaOperacao, itensDeAtencao, contadoresDoTopo, linhasDosNumeros, riscoDaCarteira, textoRiscoDaCarteira,
  colunasDaOperacao, tresFrasesDaOperacao, frasePraConferir, duracaoCurta, linhasDeOpsSemMoeda,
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
    // Os números (resultado, stop, alvo) ficam nas colunas da linha; a frase só conta o estado em palavras.
    expect(btc.frase).toBe('BTC — comprado (aposta na alta), ganhando. O stop limita a perda. Nada a fazer.');
    expect(btc.frase).not.toMatch(/\d/);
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
    expect(fraseDeEstado({ carregando: true })).toEqual({ tom: 'carregando', texto: 'Conferindo a ronda…', lembrete: null });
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
    expect(r).toEqual({ tom: 'ok', texto: 'Tudo em ordem. 2 operações abertas, nenhuma exige ação.', lembrete: null });
  });
  it('singular: 1 operação aberta', () => {
    expect(fraseDeEstado({ monitoradas: 6, linhas: [linhaOp()] }).texto).toBe('Tudo em ordem. 1 operação aberta, nenhuma exige ação.');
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
    expect(t).toMatch(/Avisos novos hoje \(.*\): 4\./);
    expect(t).toMatch(/Para você conferir \(.*\): 4\./);
    expect(t).toMatch(/Histórico de avisos \(.*\): 4 de compra e 1 de venda\./);
    expect(t).toMatch(/Prioridade alta \(aviso forte ou operação com nota 85 ou mais\): 4 \(BTC, SOL, LINK, \+1\)\./);
    expect(t).toMatch(/Aguardando \(tem aviso, mas ainda não tem operação aberta\): 4 \(ETH, SOL, LINK, \+1\)\./);
    const termos = linhasDosNumeros(r).map((l) => l.termo);
    expect(new Set(termos).size).toBe(termos.length);
  });
  it('as operações abertas entram com o lado e o "alvo 1 já realizado" do runner', () => {
    const rr = resumoNumerico({ ativos, sinais, operacoes: [opBuy({ status: 'RUNNER_ACTIVE' }), opBuy({ id: 'o2', asset_id: 'a2', symbol: 'ETHUSDT', side: 'SELL' })], pendentes: 0, agoraMs: AGORA });
    expect(rr.opsAbertas.n).toBe(2);
    expect(rr.opsAbertas.texto).toBe('BTC (compra, alvo 1 já realizado), ETH (venda)');
  });
  it('moedas vigiadas diz quantas estão com dado em dia', () => {
    const linha = linhasDosNumeros(resumoNumerico({ ativos, sinais, operacoes, pendentes: 4, agoraMs: AGORA, ativosEmDia: 5 })).find((l) => l.id === 'moedas');
    expect(linha.valor).toBe('6');
    expect(linha.explicacao).toMatch(/5 com dado em dia/);
  });
  it('carregando ou com falha: todas as contagens viram "—", nunca "0"', () => {
    const nulo = resumoNumerico({ ativos: [], sinais: [], operacoes: [], pendentes: null, agoraMs: AGORA, nulos: true });
    const t = textoDoResumo(nulo);
    expect(t).not.toMatch(/\b0\b/);
    expect(t).toMatch(/Moedas vigiadas \(.*\): —\./);
    expect(t).toMatch(/Para você conferir \(.*\): —\./);
    expect(linhasDosNumeros(nulo).every((l) => l.valor === '—')).toBe(true);
  });
  it('pendentes nulos (falha ao carregar a verificação) viram "—" mesmo com o resto carregado', () => {
    expect(textoDoResumo(resumoNumerico({ ativos, sinais, operacoes, pendentes: null, agoraMs: AGORA }))).toMatch(/Para você conferir \(.*\): —\./);
  });
});

describe('os 3 contadores grandes do topo', () => {
  const ativos = [ativo('a1', 'BTCUSDT'), ativo('a2', 'ETHUSDT')];
  const sinais = [sinal({ id: '1', asset_id: 'a1', symbol: 'BTCUSDT' }), sinal({ id: '2', asset_id: 'a2', symbol: 'ETHUSDT', created_date: new Date(AGORA - 30 * H).toISOString() })];
  it('operações abertas, avisos novos hoje e moedas vigiadas', () => {
    const resumo = resumoNumerico({ ativos, sinais, operacoes: [opBuy()], pendentes: 0, agoraMs: AGORA });
    expect(contadoresDoTopo({ resumo })).toEqual([
      { id: 'ops', valor: '1', rotulo: 'operação aberta' },
      { id: 'hoje', valor: '1', rotulo: 'aviso novo hoje' },
      { id: 'moedas', valor: '2', rotulo: 'moedas vigiadas' },
    ]);
    // `opsAbertas` de fora inclui a operação de moeda desativada, que não tem linha
    expect(contadoresDoTopo({ resumo, opsAbertas: 2 })[0]).toEqual({ id: 'ops', valor: '2', rotulo: 'operações abertas' });
  });
  it('carregando ou com falha de carga: "—" nos três, nunca "0"', () => {
    const resumo = resumoNumerico({ ativos: [], sinais: [], operacoes: [], pendentes: null, agoraMs: AGORA, nulos: true });
    expect(contadoresDoTopo({ resumo, opsAbertas: null }).map((c) => c.valor)).toEqual(['—', '—', '—']);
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
    expect(duracaoCurta(26 * H)).toBe('1d 2h');
    expect(duracaoCurta(48 * H)).toBe('2d');
    expect(duracaoCurta(35 * 60000)).toBe('35 min');
    expect(duracaoCurta(null)).toBeNull();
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
    expect(frase).toMatch(/vendido \(aposta na queda\), perdendo\./);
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

// ───────────────────────── Ronda v2 ─────────────────────────

describe('lembrete (sinais para conferir) × atenção: nunca se misturam', () => {
  const linhaOp = (extra = {}) => ({ op: opBuy(), perto: false, preco: 103, simbolo: 'BTC', ...extra });
  it('a frase de estado fica "Tudo em ordem" e o lembrete vai numa frase à parte, sem alarme', () => {
    const r = fraseDeEstado({ monitoradas: 6, linhas: [linhaOp(), linhaOp()], paraConferir: 4 });
    expect(r.tom).toBe('ok');
    expect(r.texto).toBe('Tudo em ordem. 2 operações abertas, nenhuma exige ação.');
    expect(r.lembrete).toBe('4 sinais esperam a sua conferência (só lembrete).');
    expect(r.texto).not.toMatch(/conferência|conferir/);
  });
  it('singular, zero e desconhecido', () => {
    expect(frasePraConferir(1)).toMatch(/^1 sinal espera a sua conferência/);
    expect(frasePraConferir(0)).toBeNull();
    expect(frasePraConferir(null)).toBeNull();
    expect(fraseDeEstado({ monitoradas: 6, linhas: [linhaOp()], paraConferir: null }).lembrete).toBeNull();
  });
  it('o lembrete nunca vira atenção: com operação perto do stop, o tom é de atenção só por causa do stop', () => {
    const r = fraseDeEstado({ monitoradas: 6, linhas: [linhaOp({ perto: true, preco: 96 })], paraConferir: 4 });
    expect(r.tom).toBe('atencao');
    expect(r.texto).not.toMatch(/conferência/);
    expect(r.lembrete).toMatch(/4 sinais/);
  });
  it('com erro de carga ou carregando não diz nada sobre lembretes', () => {
    expect(fraseDeEstado({ erro: true, paraConferir: 4 }).lembrete).toBeNull();
    expect(fraseDeEstado({ carregando: true, paraConferir: 4 }).lembrete).toBeNull();
  });
  it('sinais para conferir NÃO entram na lista de atenção', () => {
    const itens = itensDeAtencao({ linhas: [], opsExtras: [], ativos: [ativo('a1', 'BTCUSDT')], agoraMs: AGORA });
    expect(itens).toEqual([]);
  });
});

describe('itensDeAtencao (só o que exige olhar)', () => {
  const ativos = [ativo('a1', 'BTCUSDT'), ativo('a2', 'ETHUSDT', { last_scan_at: new Date(AGORA - 5 * H).toISOString() }), ativo('a3', 'SOLUSDT', { scan_status: 'error', scan_error_since: new Date(AGORA - 10 * 60000).toISOString() }), ativo('a4', 'LINKUSDT', { last_scan_at: null })];
  it('lista: operação perto do stop, operação sem cotação, dado atrasado, scan falhando e moeda sem leitura (nessa ordem)', () => {
    const linhas = [
      { op: opBuy({ id: 'o1' }), perto: true, preco: 95.5, simbolo: 'BTC' },
      { op: opBuy({ id: 'o2', symbol: 'XRPUSDT' }), perto: false, preco: null, simbolo: 'XRP' },
    ];
    const itens = itensDeAtencao({ linhas, opsExtras: [], ativos, agoraMs: AGORA });
    expect(itens.map((i) => i.tipo)).toEqual(['stop', 'cotacao', 'dados', 'dados', 'dados']);
    expect(itens[0].texto).toMatch(/^BTC: o preço está perto do stop \(\$95,0000\), a 0,5% do preço/);
    expect(itens[1].texto).toBe('XRP: sem cotação ao vivo agora, então não dá para conferir o stop.');
    expect(itens[2].texto).toMatch(/^ETH: dados atrasados \(último scan há 5 h\)/);
    expect(itens[3].texto).toMatch(/^SOL: o scan está falhando/);
    expect(itens[4].texto).toBe('LINK: ainda sem nenhuma leitura.');
  });
  it('conta também a operação de moeda desativada (opsExtras)', () => {
    const extras = opsSemLinha({ opsAtivas: [opBuy()], ativos: [], precos: { BTCUSDT: 95.5 } });
    expect(itensDeAtencao({ linhas: [], opsExtras: extras, ativos: [], agoraMs: AGORA }).map((i) => i.tipo)).toEqual(['stop']);
  });
  it('tudo em dia e longe do stop: lista vazia (o painel nem aparece)', () => {
    expect(itensDeAtencao({ linhas: [{ op: opBuy(), perto: false, preco: 103, simbolo: 'BTC' }], opsExtras: [], ativos: [ativo('a1', 'BTCUSDT')], agoraMs: AGORA })).toEqual([]);
  });
});

describe('risco da carteira (uma linha)', () => {
  const venda = (extra = {}) => opBuy({ id: 'v', side: 'SELL', symbol: 'ETHUSDT', entry_price: 100, initial_stop: 105, current_stop: 105, tp1: 92.5, tp2: 85, ...extra });
  it('soma o R em aberto de cada operação (compra e venda), com cotação vigente de todas', () => {
    const c = riscoDaCarteira({ ops: [opBuy(), venda()], precos: { BTCUSDT: 105, ETHUSDT: 97.5 } }); // +1 R e +0,5 R
    expect(c.n).toBe(2);
    expect(c.somaR).toBeCloseTo(1.5);
    expect(c.faltam).toEqual([]);
    expect(textoRiscoDaCarteira(c)).toBe('Em aberto: +1,5 R em 2 operações (soma do R de cada uma; R = quantas vezes o risco inicial; bruto, sem taxas).');
  });
  it('R negativo usa o sinal de menos de verdade', () => {
    const c = riscoDaCarteira({ ops: [opBuy()], precos: { BTCUSDT: 97.5 } });
    expect(textoRiscoDaCarteira(c)).toMatch(/^Em aberto: −0,5 R em 1 operação /);
  });
  it('faltando a cotação de UMA operação, a soma vira "—" e a frase diz de quem falta', () => {
    const c = riscoDaCarteira({ ops: [opBuy(), venda()], precos: { BTCUSDT: 105, ETHUSDT: null } });
    expect(c.somaR).toBeNull();
    expect(c.faltam).toEqual(['ETH']);
    expect(textoRiscoDaCarteira(c)).toBe('Em aberto: — em 2 operações (falta a cotação ao vivo de ETH para somar).');
  });
  it('sem operação aberta não há linha; operação encerrada não conta', () => {
    expect(textoRiscoDaCarteira(riscoDaCarteira({ ops: [], precos: {} }))).toBeNull();
    expect(riscoDaCarteira({ ops: [opBuy({ status: 'STOP_HIT' })], precos: { BTCUSDT: 100 } }).n).toBe(0);
  });
});

describe('colunasDaOperacao e as 3 frases da linha aberta', () => {
  it('resultado, stop, alvo 1 e tempo aberta', () => {
    const c = colunasDaOperacao(opBuy(), 103, AGORA);
    expect(c.pct).toBeCloseTo(3);
    expect(c.r).toBeCloseTo(0.6);
    expect(c.tom).toBe('ganho');
    expect(c.stop).toMatchObject({ preco: 95, postura: 'risk', nota: 'perda máx. 5,00%' });
    expect(c.alvo1).toMatchObject({ preco: 107.5, saiu: false });
    expect(c.aberta).toBe('4 h');
  });
  it('stop que já protege lucro e alvo 1 que já saiu', () => {
    const op = opBuy({ status: 'RUNNER_ACTIVE', current_stop: 102, tp1_hit: true });
    const c = colunasDaOperacao(op, 108, AGORA);
    expect(c.stop.postura).toBe('locked');
    expect(c.stop.nota).toMatch(/^protege \+/);
    expect(c.alvo1.saiu).toBe(true);
  });
  it('sem cotação vigente, resultado e R viram nulos (a tela mostra "—")', () => {
    const c = colunasDaOperacao(opBuy(), null, AGORA);
    expect(c.pct).toBeNull();
    expect(c.r).toBeNull();
    expect(c.tom).toBe('neutro');
  });
  it('as 3 frases: ganhando/perdendo, onde encerra com perda e onde realiza lucro — sem "R"', () => {
    const f = tresFrasesDaOperacao(opBuy(), 103);
    expect(f.map((x) => x.chave)).toEqual(['resultado', 'perda', 'lucro']);
    expect(f[0].texto).toBe('Está ganhando 3,00% desde a entrada ($100,00 → $103,00).');
    expect(f[1].texto).toBe('Se o preço cair até o stop ($95,0000), a perda fica em 5,00%.');
    expect(f[2].texto).toBe('O alvo 1 está em $107,50 (realiza parte do lucro) e o alvo 2 em $115,00.');
    expect(f.every((x) => !/\bR\b/.test(x.texto))).toBe(true);
  });
  it('venda: o preço "sobe" até o stop; alvo 1 que já saiu; sem cotação não inventa ganho', () => {
    const venda = opBuy({ side: 'SELL', entry_price: 100, initial_stop: 105, current_stop: 105, tp1: 92.5, tp2: 85, tp1_hit: true, status: 'RUNNER_ACTIVE' });
    const f = tresFrasesDaOperacao(venda, null);
    expect(f[0].texto).toMatch(/Sem cotação ao vivo/);
    expect(tresFrasesDaOperacao(venda, 98)[1].texto).toMatch(/Se o preço subir até o stop/);
    expect(f[2].texto).toBe('O alvo 1 ($92,5000) já saiu: 50% da posição foi realizada e 50% segue aberta (runner). O alvo 2 está em $85,0000.');
    expect(tresFrasesDaOperacao({ ...venda, partial_percent: 100, runner_percent: 0 }, 98)[2].texto).toMatch(/fechou a operação inteira/);
  });
  it('stop na entrada e stop que protege lucro', () => {
    expect(tresFrasesDaOperacao(opBuy({ current_stop: 100 }), 102)[1].texto).toBe('O stop ($100,00) está na entrada: se o preço voltar até ele, a operação fecha sem perda.');
    expect(tresFrasesDaOperacao(opBuy({ current_stop: 102 }), 106)[1].texto).toMatch(/já protege o lucro.*fecha com \+2,00%/);
  });
});

describe('empilharIntervalos e desfechoDaOperacao', () => {
  it('reaproveita a linha quando não há sobreposição e abre outra quando há', () => {
    const r = empilharIntervalos([{ id: 'a', ini: 0, fim: 100 }, { id: 'b', ini: 50, fim: 120 }, { id: 'c', ini: 130, fim: 200 }], 8);
    expect(r.find((i) => i.id === 'a').linha).toBe(0);
    expect(r.find((i) => i.id === 'b').linha).toBe(1);
    expect(r.find((i) => i.id === 'c').linha).toBe(0);
  });
  it('respeita a folga entre dois itens da mesma linha', () => {
    const r = empilharIntervalos([{ id: 'a', ini: 0, fim: 100 }, { id: 'b', ini: 104, fim: 150 }], 8);
    expect(r.find((i) => i.id === 'b').linha).toBe(1);
  });
  it('desfecho em palavras: stop, alvo, invalidada, à mão e pelo motor', () => {
    expect(desfechoDaOperacao({ status: 'STOP_HIT' })).toEqual({ chave: 'stop', texto: 'stop' });
    expect(desfechoDaOperacao({ status: 'STOP_HIT', tp1_hit: true }).texto).toBe('stop (depois do alvo 1)');
    expect(desfechoDaOperacao({ status: 'TP2_HIT' })).toEqual({ chave: 'alvo', texto: 'alvo 2' });
    expect(desfechoDaOperacao({ status: 'INVALIDATED' })).toEqual({ chave: 'invalidada', texto: 'invalidada' });
    expect(desfechoDaOperacao({ status: 'CLOSED' })).toEqual({ chave: 'mao', texto: 'encerrada à mão' });
    expect(desfechoDaOperacao({ status: 'CLOSED', closed_reason: 'TIME_STOP' }).chave).toBe('motor');
    expect(desfechoDaOperacao({ status: 'CLOSED', closed_reason: 'TP1_FULL' }).chave).toBe('alvo');
  });
});

describe('faixa da vigília com operações encerradas e "alvo 1 realizado"', () => {
  const enc = (extra = {}) => opBuy({ id: 'e1', symbol: 'SOLUSDT', status: 'STOP_HIT', side: 'SELL', created_date: new Date(AGORA - 10 * H).toISOString(), closed_at: new Date(AGORA - 4 * H).toISOString(), ...extra });
  const faixa = montarFaixa({
    agoraMs: AGORA,
    operacoes: [
      opBuy({ status: 'RUNNER_ACTIVE', created_date: new Date(AGORA - 8 * H).toISOString(), tp1_hit: true, tp1_hit_real_time: new Date(AGORA - 3 * H).toISOString() }),
      enc(),
      enc({ id: 'e2', closed_at: new Date(AGORA - 30 * H).toISOString(), created_date: new Date(AGORA - 40 * H).toISOString() }), // terminou fora da janela
      enc({ id: 'e3', status: 'TP2_HIT', tp1_hit: true, tp1_hit_at: new Date(AGORA - 8 * H).toISOString() }),
    ],
  });
  it('as encerradas dentro da janela viram barra que termina no instante do encerramento, com o desfecho', () => {
    expect(faixa.encerradas.map((b) => b.id)).toEqual(['e1', 'e3']);
    const e1 = faixa.encerradas[0];
    expect(e1.desfecho).toEqual({ chave: 'stop', texto: 'stop' });
    expect(e1.atePct).toBeCloseTo(50 - (4 / 48) * 100);
    expect(e1.dePct).toBeCloseTo(50 - (10 / 48) * 100);
    expect(e1.lado).toBe('venda');
    expect(faixa.encerradas[1].desfecho.chave).toBe('alvo');
  });
  it('a que terminou antes da janela não é desenhada; a aberta não entra em "encerradas"', () => {
    expect(faixa.encerradas.some((b) => b.id === 'e2')).toBe(false);
    expect(faixa.barras).toHaveLength(1);
    expect(faixa.barras[0].desfecho).toBeUndefined();
  });
  it('"alvo 1 realizado" vira marca na barra, na hora real do alvo, só dentro da barra', () => {
    const b = faixa.barras[0];
    expect(b.tp1).toBe(true);
    expect(b.tp1Ms).toBe(AGORA - 3 * H);
    expect(b.tp1Pct).toBeCloseTo(50 - (3 / 48) * 100);
    // sem hora, o alvo 1 conta como realizado mas não ganha posição inventada
    const sem = montarFaixa({ agoraMs: AGORA, operacoes: [opBuy({ tp1_hit: true })] }).barras[0];
    expect(sem.tp1).toBe(true);
    expect(sem.tp1Pct).toBeNull();
    // alvo 1 anterior à abertura da operação não é desenhado
    expect(montarFaixa({ agoraMs: AGORA, operacoes: [opBuy({ tp1_hit: true, tp1_hit_at: new Date(AGORA - 9 * H).toISOString() })] }).barras[0].tp1Pct).toBeNull();
  });
  it('o resumo em texto cita as encerradas e o alvo 1 realizado', () => {
    expect(faixa.resumoTexto).toMatch(/alvo 1 já realizado/);
    expect(faixa.resumoTexto).toMatch(/2 operações encerradas nas últimas 24 horas: SOL \(venda, terminou em stop há 4 h\), SOL \(venda, terminou em alvo 2/);
    expect(faixa.resumoCurto).toMatch(/2 encerradas/);
  });
});

describe('operação aberta de moeda desativada ganha linha (o risco dela não some da lista)', () => {
  const extras = opsSemLinha({ opsAtivas: [opBuy()], ativos: [ativo('a2', 'ETHUSDT')], precos: { BTCUSDT: 103 } });
  const linhas = linhasDeOpsSemMoeda({ opsExtras: extras, precos: { BTCUSDT: 103 }, agoraMs: AGORA });
  it('uma linha por operação sem moeda, com a moeda marcada como desativada e a frase dizendo isso', () => {
    expect(linhas).toHaveLength(1);
    expect(linhas[0].ativo).toMatchObject({ symbol: 'BTCUSDT', is_active: false, desativada: true });
    expect(linhas[0].op).toBeTruthy();
    expect(linhas[0].frase).toMatch(/^BTC — comprado \(aposta na alta\), ganhando\..*Moeda desativada em Ativos\.$/);
    expect(linhas[0].urgencia).toBe(URGENCIA.OPERACAO_ABERTA);
  });
  it('perto do stop também vale para essa linha, e moeda desativada nunca vira "dado atrasado"', () => {
    const perto = linhasDeOpsSemMoeda({ opsExtras: opsSemLinha({ opsAtivas: [opBuy()], ativos: [], precos: { BTCUSDT: 95.5 } }), precos: { BTCUSDT: 95.5 }, agoraMs: AGORA });
    expect(perto[0].perto).toBe(true);
    expect(perto[0].frase).not.toMatch(/dados desta moeda/);
  });
  it('sem operação sem moeda, não há linha extra', () => {
    expect(linhasDeOpsSemMoeda({ opsExtras: [], agoraMs: AGORA })).toEqual([]);
  });
});
