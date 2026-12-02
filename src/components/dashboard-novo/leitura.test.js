import { describe, it, expect } from 'vitest';
import {
  LENTES, VOCAB, lenteValida, fmtUsd, rMultiplo, escalaR, posicaoNoFio, fioDaOperacao, marcasDaReguaR, veredito, resumoDasOperacoes,
  atencaoPorMoeda, lembretesPendentes, avisoTemLembrete, resumoDesdeUltimaVisita, podeGravarVisita, AUSENCIA_MINIMA_MS,
  resultadoEmPalavras, notaDaProtecao, resumoDoCapituloAconteceu, textoSemOperacao, melhorEPior, nomeDoEvento, distanciaAteOStop, JANELA_SEM_AVISO_MS,
} from './leitura';
import { opsSemLinha, cotacaoVigente, itensDeAtencao, montarFaixa } from './ronda';

const H = 3600 * 1000;
const MIN = 60 * 1000;
const AGORA = Date.UTC(2026, 11, 2, 15, 0, 0);

const opBuy = (extra = {}) => ({
  id: 'op1', asset_id: 'a1', symbol: 'BTCUSDT', side: 'BUY', status: 'SIGNAL_CONFIRMED', entry_price: 100, initial_stop: 95, current_stop: 95,
  tp1: 107.5, tp2: 115, score: 80, created_date: new Date(AGORA - 4 * H).toISOString(), ...extra,
});
const opSell = (extra = {}) => opBuy({ id: 'op2', symbol: 'ETHUSDT', asset_id: 'a2', side: 'SELL', entry_price: 100, initial_stop: 105, current_stop: 105, tp1: 92.5, tp2: 85, ...extra });
const linhaOp = (extra = {}) => ({ op: opBuy(), perto: false, preco: 103, simbolo: 'BTC', ...extra });

describe('lente: vocabulário e valores válidos', () => {
  it('só "simples" e "completo" valem; o resto vira nulo (e a tela cai no padrão Simples)', () => {
    expect(lenteValida('simples')).toBe('simples');
    expect(lenteValida('completo')).toBe('completo');
    expect(lenteValida('avancado')).toBeNull();
    expect(lenteValida(null)).toBeNull();
    expect(LENTES.SIMPLES).toBe('simples');
  });

  it('o Simples fala "Proteção" e "1ª meta"; o Completo fala "Stop" e "TP1"', () => {
    expect(VOCAB.simples).toMatchObject({ stop: 'Proteção', tp1: '1ª meta', tp2: '2ª meta' });
    expect(VOCAB.completo).toMatchObject({ stop: 'Stop', tp1: 'TP1', tp2: 'TP2' });
    expect(Object.keys(VOCAB.simples).sort()).toEqual(Object.keys(VOCAB.completo).sort());
  });

  it('resultado em palavras: "Ganhando +1,25%", "Perdendo −0,31%" (sinal explícito e menos de verdade) e zero a zero', () => {
    expect(resultadoEmPalavras(1.25, 'simples')).toBe('Ganhando +1,25%');
    expect(resultadoEmPalavras(-0.31, 'simples')).toBe('Perdendo −0,31%');
    expect(resultadoEmPalavras(0.001, 'simples')).toBe('No zero a zero');
    expect(resultadoEmPalavras(null, 'simples')).toBe('—');
  });

  it('o que a proteção faz, nas duas lentes', () => {
    expect(notaDaProtecao(opBuy(), 'simples')).toBe('limita a perda');
    expect(notaDaProtecao(opBuy({ current_stop: 100 }), 'simples')).toBe('na entrada, sem perda');
    expect(notaDaProtecao(opBuy({ current_stop: 102 }), 'simples')).toBe('já trava lucro');
    expect(notaDaProtecao(opBuy({ current_stop: 102 }), 'completo')).toBe('lucro protegido');
  });
});

describe('fmtUsd: um formato só (US$ 3.288,00)', () => {
  it('duas casas a partir de 10, quatro abaixo de 10, seis abaixo de 0,01, vírgula decimal e ponto de milhar', () => {
    expect(fmtUsd(3288)).toBe('US$ 3.288,00');
    expect(fmtUsd(94465.5)).toBe('US$ 94.465,50');
    expect(fmtUsd(0.6112)).toBe('US$ 0,6112');
    expect(fmtUsd(9.5)).toBe('US$ 9,5000');
    expect(fmtUsd(0.00001234)).toBe('US$ 0,000012');
  });
  it('sem preço válido: "—", nunca "US$ NaN"', () => {
    for (const v of [null, undefined, 0, -1, 'abc', NaN]) expect(fmtUsd(v)).toBe('—');
  });
});

describe('rMultiplo e a régua comum do Fio', () => {
  it('compra: R positivo para cima; venda: o GANHO também é positivo (para o mesmo lado do desenho)', () => {
    expect(rMultiplo(opBuy(), 107.5)).toBeCloseTo(1.5, 6);
    expect(rMultiplo(opBuy(), 95)).toBeCloseTo(-1, 6);
    expect(rMultiplo(opSell(), 92.5)).toBeCloseTo(1.5, 6);
    expect(rMultiplo(opSell(), 105)).toBeCloseTo(-1, 6);
  });

  it('sem preço, entrada ou stop inicial válidos: nulo (nunca inventa)', () => {
    expect(rMultiplo(opBuy(), null)).toBeNull();
    expect(rMultiplo(opBuy({ entry_price: null }), 100)).toBeNull();
    expect(rMultiplo(opBuy({ initial_stop: 100 }), 103)).toBeNull();
  });

  it('a régua começa em [−1,5 R ; +3,25 R] e só cresce quando algum nível sai disso, em passos de 0,25', () => {
    expect(escalaR([])).toEqual({ min: -1.5, max: 3.25 });
    expect(escalaR([{ op: opBuy(), preco: 103 }])).toEqual({ min: -1.5, max: 3.25 });
    // TP2 em +6 R e preço em −2,3 R: a régua abre para caber os dois
    const larga = escalaR([{ op: opBuy({ tp2: 130 }), preco: 88.5 }]);
    expect(larga.max).toBe(6);
    expect(larga.min).toBe(-2.5);
    expect(Math.abs(larga.min % 0.25)).toBe(0);
  });

  it('posição na régua: mesmo R = mesma posição em QUALQUER moeda (é a régua comum), preso entre 0 e 100', () => {
    const escala = escalaR([]);
    const a = fioDaOperacao(opBuy(), 107.5, escala);
    const b = fioDaOperacao(opSell({ entry_price: 2000, initial_stop: 2100, current_stop: 2100, tp1: 1850, tp2: 1700 }), 1850, escala);
    expect(a.atualPct).toBeCloseTo(b.atualPct, 6);
    expect(a.entradaPct).toBeCloseTo(b.entradaPct, 6);
    expect(posicaoNoFio(99, escala)).toBe(100);
    expect(posicaoNoFio(-99, escala)).toBe(0);
    expect(posicaoNoFio(null, escala)).toBeNull();
  });

  it('o Fio de uma operação: entrada (zero), proteção, 1ª e 2ª metas e o preço agora, na ordem certa', () => {
    const escala = escalaR([]);
    const f = fioDaOperacao(opBuy(), 103, escala);
    expect(f.stopPct).toBeLessThan(f.entradaPct);
    expect(f.entradaPct).toBeLessThan(f.atualPct);
    expect(f.atualPct).toBeLessThan(f.tp1Pct);
    expect(f.tp1Pct).toBeLessThan(f.tp2Pct);
    expect(f.ganhando).toBe(true);
    expect(f.perdendo).toBe(false);
    expect(f.postura).toBe('risk');
  });

  it('sem cotação vigente: o preço não é desenhado, mas os níveis continuam; nível ausente vira nulo', () => {
    const escala = escalaR([]);
    const f = fioDaOperacao(opBuy({ tp2: null }), null, escala);
    expect(f.atualPct).toBeNull();
    expect(f.semPreco).toBe(true);
    expect(f.tp2Pct).toBeNull();
    expect(f.tp1Pct).not.toBeNull();
  });

  it('1ª meta já realizada e proteção que trava lucro aparecem no Fio', () => {
    const f = fioDaOperacao(opBuy({ tp1_hit: true, current_stop: 103 }), 110, escalaR([]));
    expect(f.tp1Feito).toBe(true);
    expect(f.postura).toBe('locked');
    expect(f.stopR).toBeGreaterThan(0);
  });

  it('marcas da régua em R: só os inteiros dentro da escala', () => {
    expect(marcasDaReguaR({ min: -1.5, max: 3.25 }).map((m) => m.r)).toEqual([-1, 0, 1, 2, 3]);
  });
});

describe('resumoDasOperacoes (a segunda linha do veredito)', () => {
  it('uma, duas e várias operações, todas no lucro', () => {
    expect(resumoDasOperacoes([{ pct: 1.25 }])).toBe('1 operação aberta, no lucro (+1,25%).');
    expect(resumoDasOperacoes([{ pct: 1.25 }, { pct: 3.33 }])).toBe('2 operações abertas, as duas no lucro (+1,25% e +3,33%).');
    expect(resumoDasOperacoes([{ pct: 1 }, { pct: 2 }, { pct: 3 }])).toBe('3 operações abertas, todas no lucro (+1,00%, +2,00% e +3,00%).');
  });
  it('no prejuízo, misto, zero a zero e sem cotação', () => {
    expect(resumoDasOperacoes([{ pct: -0.8 }])).toBe('1 operação aberta, no prejuízo (−0,80%).');
    expect(resumoDasOperacoes([{ pct: 1.5 }, { pct: -0.8 }])).toBe('2 operações abertas: 1 no lucro (+1,50%) e 1 no prejuízo (−0,80%).');
    expect(resumoDasOperacoes([{ pct: 0.001 }, { pct: 2 }])).toBe('2 operações abertas: 1 no lucro (+2,00%) e 1 no zero a zero.');
    expect(resumoDasOperacoes([{ pct: null }, { pct: 2 }])).toBe('2 operações abertas: 1 no lucro (+2,00%) e 1 sem cotação ao vivo.');
  });
  it('sem operação: nulo', () => {
    expect(resumoDasOperacoes([])).toBeNull();
  });
});

describe('veredito: UMA frase grande e UM número', () => {
  it('carregando: nunca afirma nada, e o número é "—"', () => {
    expect(veredito({ carregando: true })).toEqual({ tom: 'carregando', titulo: 'Conferindo a ronda…', apoio: '—' });
  });
  it('erro de carga: avisa que não dá para dizer, mesmo que haja linhas; o erro vence o carregando', () => {
    const r = veredito({ erro: true, monitoradas: 3, linhas: [linhaOp()] });
    expect(r.tom).toBe('erro');
    expect(r.titulo).toBe('Não consegui carregar os dados agora.');
    expect(r.apoio).toMatch(/não dá para dizer se algo exige atenção/);
    expect(veredito({ erro: true, carregando: true }).tom).toBe('erro');
  });
  it('sem moedas vigiadas', () => {
    expect(veredito({ monitoradas: 0 })).toMatchObject({ tom: 'calmo', titulo: 'Nenhuma moeda vigiada ainda.' });
  });
  it('"Nada a fazer agora." com o número que o leigo entende logo abaixo', () => {
    const r = veredito({ monitoradas: 6, linhas: [linhaOp({ preco: 101.25 }), linhaOp({ preco: 103.33 })] });
    expect(r).toEqual({ tom: 'ok', titulo: 'Nada a fazer agora.', apoio: '2 operações abertas, as duas no lucro (+1,25% e +3,33%).' });
  });
  it('sem operação: com aviso esperando e sem nada', () => {
    const esperando = { op: null, fase: { phase: 'waiting' }, simbolo: 'ETH' };
    expect(veredito({ monitoradas: 6, linhas: [esperando] })).toEqual({ tom: 'calmo', titulo: 'Nada a fazer agora.', apoio: 'Sem operação aberta. 1 aviso esperando confirmação do app.' });
    expect(veredito({ monitoradas: 6, linhas: [] }).apoio).toBe('Sem operação aberta e nenhum aviso esperando. O app segue vigiando 6 moedas.');
  });
  it('operação perto do stop vira Atenção com o nome da moeda; várias, no plural', () => {
    const um = veredito({ monitoradas: 6, linhas: [linhaOp({ perto: true, preco: 96 })] });
    expect(um.tom).toBe('atencao');
    expect(um.titulo).toBe('Atenção: BTC está perto do stop.');
    expect(um.apoio).toMatch(/O app registra o stop sozinho\.$/);
    const varios = veredito({ monitoradas: 6, linhas: [linhaOp({ perto: true }), linhaOp({ perto: true, simbolo: 'ETH' })] });
    expect(varios.titulo).toBe('Atenção: 2 operações perto do stop (BTC, ETH).');
  });
  it('dados atrasados viram Atenção e não "Nada a fazer"', () => {
    const r = veredito({ monitoradas: 6, linhas: [linhaOp()], dadosAtrasados: 2 });
    expect(r.tom).toBe('atencao');
    expect(r.titulo).toBe('Atenção: os dados de 2 moedas estão atrasados.');
    expect(veredito({ monitoradas: 6, linhas: [], dadosAtrasados: 1 }).titulo).toBe('Atenção: os dados de 1 moeda estão atrasados.');
  });
  it('operação sem cotação ao vivo não diz "Nada a fazer"', () => {
    const r = veredito({ monitoradas: 6, linhas: [linhaOp({ preco: null })] });
    expect(r.titulo).toBe('Atenção: sem cotação ao vivo de BTC.');
    expect(r.titulo).not.toMatch(/Nada a fazer/);
  });
  it('preço velho some do veredito: operação aberta sem cotação vigente não vira "Nada a fazer"', () => {
    const preco = cotacaoVigente({ data: 103, isError: true, dataUpdatedAt: AGORA - 5 * MIN }, AGORA);
    const r = veredito({ monitoradas: 1, linhas: [{ op: opBuy(), perto: false, preco, simbolo: 'BTC' }] });
    expect(r.titulo).not.toMatch(/Nada a fazer/);
    expect(r.titulo).toMatch(/sem cotação ao vivo de BTC/);
  });
  it('operação em moeda desativada conta (senão diria "sem operação aberta" com uma posição aberta)', () => {
    const ativos = [{ id: 'a2' }];
    const extras = opsSemLinha({ opsAtivas: [opBuy()], ativos, precos: { BTCUSDT: 103 } });
    const r = veredito({ monitoradas: 1, linhas: [{ op: null, fase: null, simbolo: 'ETH', preco: null }], opsExtras: extras });
    expect(r.apoio).not.toMatch(/Sem operação aberta/);
    expect(r.apoio).toMatch(/1 operação aberta/);
    expect(r.apoio).toMatch(/uma moeda desativada em Ativos/);
    const perto = opsSemLinha({ opsAtivas: [opBuy()], ativos, precos: { BTCUSDT: 95.5 } });
    expect(veredito({ monitoradas: 1, linhas: [], opsExtras: perto }).titulo).toBe('Atenção: BTC está perto do stop.');
    const duas = opsSemLinha({ opsAtivas: [opBuy(), opBuy({ id: 'o9', asset_id: 'a8', symbol: 'SOLUSDT' })], ativos, precos: { BTCUSDT: 103, SOLUSDT: 103 } });
    expect(veredito({ monitoradas: 1, linhas: [], opsExtras: duas }).apoio).toMatch(/2 delas são de moedas desativadas em Ativos/);
  });
  it('"Nada a fazer" aparece UMA vez: nenhuma outra frase da lista usa essas palavras (a tira só fala quando há exceção)', () => {
    const itens = itensDeAtencao({ linhas: [linhaOp({ perto: true, preco: 96, op: opBuy() })], opsExtras: [], ativos: [], agoraMs: AGORA });
    for (const i of itens) expect(i.texto).not.toMatch(/Nada a fazer/);
  });
});

describe('atencaoPorMoeda (a exceção vira selo na tira da moeda)', () => {
  it('agrupa por moeda, com o motivo curto e o texto completo', () => {
    const m = atencaoPorMoeda([
      { id: 'stop-1', tipo: 'stop', simbolo: 'BTC', texto: 'BTC: perto do stop.' },
      { id: 'dados-1', tipo: 'dados', simbolo: 'BTC', texto: 'BTC: dados atrasados.' },
      { id: 'cot-2', tipo: 'cotacao', simbolo: 'ETH', texto: 'ETH: sem cotação.' },
    ]);
    expect(m.get('BTC').curto).toBe('perto do stop e dados atrasados');
    expect(m.get('BTC').textos).toHaveLength(2);
    expect(m.get('ETH').curto).toBe('sem cotação ao vivo');
    expect(m.get('SOL')).toBeUndefined();
  });
});

describe('lembretes (Para você conferir) e o anel vazio no aviso', () => {
  const tarefa = (extra = {}) => ({ id: 't1', status: 'pending', symbol: 'ETHUSDT', signal_type: 'BUY', timeframe: '4h', signal_event_id: 's1', created_date: new Date(AGORA - 3 * H).toISOString(), ...extra });
  const aviso = (extra = {}) => ({ id: 's1', ms: AGORA - 3 * H, simbolo: 'ETH', lado: 'compra', timeframe: '4h', ...extra });

  it('só os pendentes contam', () => {
    expect(lembretesPendentes([tarefa(), tarefa({ id: 't2', status: 'reviewed' }), tarefa({ id: 't3', status: 'skipped' })])).toHaveLength(1);
    expect(lembretesPendentes([])).toEqual([]);
  });
  it('o aviso ganha o anel quando há tarefa pendente ligada a ele (mesmo id do evento)', () => {
    expect(avisoTemLembrete(aviso(), [tarefa()])).toBe(true);
    expect(avisoTemLembrete(aviso({ id: 'outro' }), [tarefa({ signal_event_id: 'x', symbol: 'BTCUSDT' })])).toBe(false);
  });
  it('sem o id, liga por moeda, lado e gráfico em até 5 minutos', () => {
    const t = tarefa({ signal_event_id: undefined, created_date: new Date(AGORA - 3 * H + 2 * MIN).toISOString() });
    expect(avisoTemLembrete(aviso({ id: 'sX' }), [t])).toBe(true);
    expect(avisoTemLembrete(aviso({ id: 'sX', ms: AGORA - 3 * H - 10 * MIN }), [t])).toBe(false);
    expect(avisoTemLembrete(aviso({ id: 'sX', lado: 'venda' }), [t])).toBe(false);
  });
});

describe('desde a sua última visita', () => {
  const sinal = (ms, extra = {}) => ({ id: `s${ms}`, source: 'range_filter', symbol: 'ETHUSDT', signal_type: 'BUY', created_date: new Date(ms).toISOString(), ...extra });
  const encerrada = (ms, extra = {}) => opBuy({ id: `c${ms}`, status: 'TP2_HIT', exit_price: 115, closed_at: new Date(ms).toISOString(), ...extra });

  it('menos de 30 minutos fora, primeira visita (sem registro) ou relógio no futuro: nada', () => {
    expect(resumoDesdeUltimaVisita({ ultimaMs: AGORA - 29 * MIN, agoraMs: AGORA })).toBeNull();
    expect(resumoDesdeUltimaVisita({ ultimaMs: null, agoraMs: AGORA })).toBeNull();
    expect(resumoDesdeUltimaVisita({ ultimaMs: AGORA + H, agoraMs: AGORA })).toBeNull();
    expect(AUSENCIA_MINIMA_MS).toBe(30 * MIN);
  });

  it('exatamente 30 minutos já conta', () => {
    expect(resumoDesdeUltimaVisita({ ultimaMs: AGORA - 30 * MIN, agoraMs: AGORA })).not.toBeNull();
  });

  it('conta avisos novos, 1ª meta atingida e operações encerradas (com o resultado) desde que o usuário saiu', () => {
    const ultimaMs = AGORA - 3 * H;
    const r = resumoDesdeUltimaVisita({
      ultimaMs,
      agoraMs: AGORA,
      sinais: [sinal(AGORA - 1 * H), sinal(AGORA - 2 * H), sinal(AGORA - 5 * H), sinal(AGORA - 1 * H, { source: 'ema' })],
      operacoes: [
        opBuy({ id: 'a', symbol: 'ETHUSDT', tp1_hit: true, tp1_hit_at: new Date(AGORA - 2 * H).toISOString() }),
        opBuy({ id: 'b', symbol: 'SOLUSDT', tp1_hit: true, tp1_hit_at: new Date(AGORA - 6 * H).toISOString() }),
        encerrada(AGORA - 1 * H, { symbol: 'BTCUSDT' }),
        encerrada(AGORA - 8 * H, { symbol: 'LINKUSDT', id: 'velha' }),
      ],
    });
    expect(r.avisos).toBe(2);
    expect(r.metas).toEqual(['ETH']);
    expect(r.encerradas).toEqual([{ simbolo: 'BTC', resultado: 'ganho' }]);
    expect(r.vazio).toBe(false);
    expect(r.frase).toBe('Desde a sua última visita (há 3 h): 2 avisos novos, 1ª meta de ETH atingida e BTC encerrou com ganho.');
  });

  it('nada mudou: diz "nada de novo", em uma frase', () => {
    const r = resumoDesdeUltimaVisita({ ultimaMs: AGORA - 2 * H, agoraMs: AGORA, sinais: [], operacoes: [] });
    expect(r.vazio).toBe(true);
    expect(r.frase).toBe('Desde a sua última visita (há 2 h): nada de novo.');
  });

  it('operação encerrada com perda e a hora real da 1ª meta (tp1_hit_real_time) têm prioridade', () => {
    const r = resumoDesdeUltimaVisita({
      ultimaMs: AGORA - 3 * H,
      agoraMs: AGORA,
      operacoes: [
        opBuy({ id: 'x', status: 'STOP_HIT', exit_price: 95, closed_at: new Date(AGORA - 1 * H).toISOString(), symbol: 'ETHUSDT' }),
        opBuy({ id: 'y', symbol: 'SOLUSDT', tp1_hit: true, tp1_hit_at: new Date(AGORA - 10 * H).toISOString(), tp1_hit_real_time: new Date(AGORA - 1 * H).toISOString() }),
      ],
    });
    expect(r.encerradas).toEqual([{ simbolo: 'ETH', resultado: 'perda' }]);
    expect(r.metas).toEqual(['SOL']);
  });

  it('o registro da visita só anda para a frente quando não há resumo esperando leitura (ou depois de "Marcar como visto")', () => {
    expect(podeGravarVisita({ resumoPendente: false, marcouComoVisto: false })).toBe(true);
    expect(podeGravarVisita({ resumoPendente: true, marcouComoVisto: false })).toBe(false);
    expect(podeGravarVisita({ resumoPendente: true, marcouComoVisto: true })).toBe(true);
  });
});

describe('faixa: operações encerradas trazem o resultado (✓ ganho, ✕ perda)', () => {
  it('a barra encerrada carrega `resultado` medido pelo mesmo classificador do Desempenho', () => {
    const fim = (ms, extra) => opBuy({ id: `c${ms}`, created_date: new Date(AGORA - 10 * H).toISOString(), closed_at: new Date(ms).toISOString(), ...extra });
    const f = montarFaixa({
      agoraMs: AGORA,
      operacoes: [fim(AGORA - 2 * H, { status: 'TP2_HIT', exit_price: 115, id: 'w' }), fim(AGORA - 3 * H, { status: 'STOP_HIT', exit_price: 95, id: 'l' })],
    });
    const r = Object.fromEntries(f.encerradas.map((b) => [b.id, b.resultado]));
    expect(r).toEqual({ w: 'WIN', l: 'LOSS' });
  });
});

describe('resumo do capítulo "O que aconteceu"', () => {
  it('carregando: "—"; falha de carga: texto próprio; nunca "0" sem saber', () => {
    expect(resumoDoCapituloAconteceu({ carregando: true })).toBe('—');
    expect(resumoDoCapituloAconteceu({ indisponivel: true })).toBe('não foi possível carregar');
  });
  it('encerradas, avisos e a taxa de acerto', () => {
    const ops = [
      opBuy({ id: '1', status: 'TP2_HIT', exit_price: 115, closed_at: new Date(AGORA).toISOString() }),
      opBuy({ id: '2', status: 'TP2_HIT', exit_price: 115, closed_at: new Date(AGORA).toISOString() }),
      opBuy({ id: '3', status: 'STOP_HIT', exit_price: 95, closed_at: new Date(AGORA).toISOString() }),
      opBuy({ id: '4' }),
    ];
    const sinais = [{ source: 'range_filter' }, { source: 'range_filter' }, { source: 'ema' }];
    expect(resumoDoCapituloAconteceu({ operacoes: ops, sinais })).toBe('3 encerradas, 2 avisos, acerto 67%');
    expect(resumoDoCapituloAconteceu({ operacoes: [], sinais: [] })).toBe('0 encerradas, 0 avisos, sem acerto medido ainda');
  });
});

describe('v3.1: moeda sem operação, melhor/pior ponto, evento por extenso, distância até o stop', () => {
  const sinal = (h, extra = {}) => ({ id: 's', source: 'range_filter', signal_type: 'BUY', created_date: new Date(AGORA - h * H).toISOString(), ...extra });

  it('moeda sem operação diz o último aviso (lado e há quanto tempo) quando ele tem até 48 h', () => {
    expect(textoSemOperacao({ sinal: sinal(3) }, AGORA)).toBe('Último aviso: compra, há 3 h');
    expect(textoSemOperacao({ sinal: sinal(20, { signal_type: 'SELL' }) }, AGORA)).toBe('Último aviso: venda, há 20 h');
    expect(textoSemOperacao({ sinal: sinal(47) }, AGORA)).toBe('Último aviso: compra, há 47 h');
  });
  it('sem aviso, ou com o último mais velho que 48 h: "Sem aviso nas últimas 48 h" (nada inventado)', () => {
    expect(textoSemOperacao({ sinal: null }, AGORA)).toBe('Sem aviso nas últimas 48 h');
    expect(textoSemOperacao({}, AGORA)).toBe('Sem aviso nas últimas 48 h');
    expect(textoSemOperacao({ sinal: sinal(49) }, AGORA)).toBe('Sem aviso nas últimas 48 h');
    expect(JANELA_SEM_AVISO_MS).toBe(48 * H);
  });
  it('aviso esperando confirmação diz que o app decide', () => {
    expect(textoSemOperacao({ sinal: sinal(2), fase: { phase: 'waiting' } }, AGORA)).toBe('Aviso de compra, há 2 h, esperando confirmação do app');
  });

  it('o "melhor ponto" nunca é menor que o resultado de agora e o "pior ponto" nunca é maior (o scan grava em intervalos; o preço vivo é mais novo)', () => {
    expect(melhorEPior({ mfe_r: 0.45, mae_r: -0.12 }, 0.47)).toEqual({ melhor: 0.47, pior: -0.12 });
    expect(melhorEPior({ mfe_r: 0.9, mae_r: -0.12 }, 0.47)).toEqual({ melhor: 0.9, pior: -0.12 });
    expect(melhorEPior({ mfe_r: 0.9, mae_r: -0.12 }, -0.5)).toEqual({ melhor: 0.9, pior: -0.5 });
    expect(melhorEPior({ mfe_r: 0.9, mae_r: -0.12 }, null)).toEqual({ melhor: 0.9, pior: -0.12 });
  });
  it('sem os campos na operação (mfe_r/mae_r ausentes), a tela não desenha nada', () => {
    expect(melhorEPior({}, 0.47)).toEqual({ melhor: null, pior: null });
    expect(melhorEPior({ mfe_r: 'x', mae_r: undefined }, 0.1)).toEqual({ melhor: null, pior: null });
  });

  it('o evento aparece por extenso, sem depender de o leigo saber a sigla', () => {
    expect(nomeDoEvento('CPI')).toBe('Inflação dos EUA (CPI)');
    expect(nomeDoEvento('NFP')).toBe('Emprego dos EUA (Payroll)');
    expect(nomeDoEvento('FOMC')).toBe('Decisão de juros do Fed (FOMC)');
    expect(nomeDoEvento('XYZ')).toBe('XYZ');
  });

  it('a distância até o stop, em % do preço, com vírgula; sem cotação, nulo', () => {
    expect(distanciaAteOStop(opBuy(), 100)).toBe('5,0%');
    expect(distanciaAteOStop(opBuy(), null)).toBeNull();
  });
});
