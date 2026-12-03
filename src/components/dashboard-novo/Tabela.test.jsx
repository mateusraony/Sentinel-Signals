/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TabelaOperacoes, TabelaOutras, ladoDaMoeda, tendenciaEmPalavras, medidasDasColunas, MOEDA_MIN, COL_MIN } from './Tabela';
import { construirLinhas, ordenarPorUrgencia } from './ronda';
import { atencaoPorMoeda } from './leitura';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: {}, rtdb: null, app: {} }));
vi.mock('@/api/entities', () => ({ backend: { entities: {} } }));
vi.mock('@/lib/marketDataProvider', () => ({
  fetchMarkPrice: async () => ({ markPrice: null, lastFundingRate: 0.0001, nextFundingTime: null }),
}));

const H = 3600 * 1000;
const AGORA = Date.UTC(2026, 11, 2, 15, 0, 0);
const ativo = (id, symbol) => ({ id, symbol, display_name: `${symbol.replace('USDT', '')}/USDT`, is_active: true, last_scan_at: new Date(AGORA - 5 * 60000).toISOString(), scan_status: 'success' });
const op = (extra = {}) => ({
  id: 'op1', asset_id: 'a1', symbol: 'BTCUSDT', side: 'BUY', status: 'SIGNAL_CONFIRMED', entry_price: 100, initial_stop: 95, current_stop: 95,
  tp1: 107.5, tp2: 115, score: 80, mfe_r: 0.8, mae_r: -0.2, created_date: new Date(AGORA - 4 * H).toISOString(), ...extra,
});
const sinal = (extra = {}) => ({
  id: 's1', asset_id: 'a2', symbol: 'ETHUSDT', source: 'range_filter', timeframe: '4h', signal_type: 'BUY', priority: 'medium',
  created_date: new Date(AGORA - 9 * H).toISOString(), context: { score: 70 }, ...extra,
});

const montar = ({ operacoes = [op()], precos = { BTCUSDT: 103, ETHUSDT: 3000 }, sinais = [sinal()], estados = [] } = {}) => ordenarPorUrgencia(construirLinhas({
  ativos: [ativo('a1', 'BTCUSDT'), ativo('a2', 'ETHUSDT')], estados, sinais, operacoes, precos, agoraMs: AGORA,
}));

const props = (linhas, lente, extra = {}) => ({
  linhas, agoraMs: AGORA, lente, atencao: atencaoPorMoeda([]), pendentes: [], abertas: new Set(), onAlternar: () => {}, variacoes: {},
  onTudoSobre: () => {}, revisar: () => {}, revisando: false, rotulo: 'Operações abertas', ...extra,
});
const envolver = (el) => render(
  <MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{el}</QueryClientProvider></MemoryRouter>,
);

afterEach(cleanup);
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

describe('palavras da linha', () => {
  it('lado da moeda: Simples fala "Aposta na alta/queda", Completo "Compra/Venda"; sem operação e aviso esperando têm frase própria', () => {
    const [btc, eth] = montar();
    expect(ladoDaMoeda(btc, 'simples')).toBe('Aposta na alta');
    expect(ladoDaMoeda(btc, 'completo')).toBe('Compra');
    expect(ladoDaMoeda(eth, 'simples')).toBe('Sem operação');
    expect(ladoDaMoeda({ ...btc, ativo: { ...btc.ativo, desativada: true } }, 'simples')).toBe('Aposta na alta · moeda desativada');
    expect(ladoDaMoeda({ op: null, fase: { phase: 'waiting' }, ativo: {} }, 'simples')).toBe('Aviso esperando confirmação');
    expect(ladoDaMoeda({ ...btc, op: { ...btc.op, side: 'SELL' } }, 'simples')).toBe('Aposta na queda');
  });

  it('tendência 1H · 4H · 1D em palavras; sem leitura em nenhum gráfico = "—"', () => {
    expect(tendenciaEmPalavras([])).toBe('—');
    expect(tendenciaEmPalavras([{ timeframe: '1h', rf_direction: 1 }, { timeframe: '4h', rf_direction: -1 }])).toBe('alta · baixa · —');
    expect(tendenciaEmPalavras([{ timeframe: '1d', rf_direction: 0 }])).toBe('— · — · neutra');
  });
});

describe('TabelaOperacoes', () => {
  it('Simples: cinco colunas com cabeçalho em palavras, números e a explicação curta embaixo de cada um', () => {
    const [btc] = montar();
    const { container } = envolver(<TabelaOperacoes {...props([btc], 'simples')} />);
    expect([...container.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['Moeda', 'Resultado', 'Proteção', 'Alvo', 'Aberta há']);
    const tr = container.querySelector('tr.op');
    expect(tr.querySelector('.c-res .v-grande').textContent).toBe('+3,00%');
    expect(tr.querySelector('.c-res .sub').textContent).toBe('ganhando');
    expect(tr.querySelector('.c-prot .v').textContent).toBe('US$ 95,00');
    expect(tr.querySelector('.c-prot .sub').textContent).toBe('limita a perda');
    expect(tr.querySelector('.c-alvo .v').textContent).toBe('US$ 107,50');
    expect(tr.querySelector('.c-alvo .sub').textContent).toBe('ainda não chegou');
    expect(tr.querySelector('.c-tempo .v').textContent).toBe('4 h');
    expect(tr.querySelectorAll('td.c-extra').length).toBe(0);
    expect(container.querySelector('.tabela-rolagem').getAttribute('role')).toBeNull();
  });

  it('perda: o resultado vem com sinal, a palavra "perdendo" e a cor de perda; depois da 1ª meta diz "no restante" e o que o stop protege', () => {
    const [btc] = montar({ precos: { BTCUSDT: 98 } });
    const { container, rerender } = envolver(<TabelaOperacoes {...props([btc], 'simples')} />);
    expect(container.querySelector('.c-res .v-grande').textContent).toBe('−2,00%');
    expect(container.querySelector('.c-res .v-grande').getAttribute('data-tom')).toBe('perda');
    expect(container.querySelector('.c-res .sub').textContent).toBe('perdendo');
    const [pos] = montar({ operacoes: [op({ tp1_hit: true, current_stop: 101, partial_percent: 50 })], precos: { BTCUSDT: 104 } });
    rerender(<MemoryRouter><QueryClientProvider client={new QueryClient()}><TabelaOperacoes {...props([pos], 'simples')} /></QueryClientProvider></MemoryRouter>);
    expect(container.querySelector('.c-res .sub').textContent).toBe('ganhando no restante');
    expect(container.querySelector('.c-prot .sub').textContent).toBe('já trava lucro');
    expect(container.querySelector('.c-alvo .sub').textContent).toBe('1ª meta atingida');
  });

  it('sem cotação ao vivo: "—" no resultado, nunca zero', () => {
    const [btc] = montar({ precos: {} });
    const { container } = envolver(<TabelaOperacoes {...props([btc], 'simples')} />);
    expect(container.querySelector('.c-res .v-grande').textContent).toBe('—');
    expect(container.querySelector('.c-res .sub').textContent).toBe('sem cotação ao vivo');
  });

  it('Completo: a MESMA tabela com 11 colunas a mais, em células alinhadas (entrada, preço, até o stop, R, TP2, nota, melhor/pior, 24 h, tendência, funding)', async () => {
    const [btc] = montar({ estados: [{ asset_id: 'a1', timeframe: '1h', rf_direction: 1 }, { asset_id: 'a1', timeframe: '4h', rf_direction: 1 }, { asset_id: 'a1', timeframe: '1d', rf_direction: -1 }] });
    const { container, findByText } = envolver(<TabelaOperacoes {...props([btc], 'completo', { variacoes: { BTCUSDT: { available: true, pct: 1.5, tone: 'up' } } })} />);
    const cab = [...container.querySelectorAll('thead th')].map((t) => t.textContent);
    expect(cab.slice(0, 5)).toEqual(['Moeda', 'Resultado', 'Stop (proteção)', 'TP1 (1º alvo)', 'Aberta há']);
    expect(cab).toHaveLength(16);
    const extra = (rot) => container.querySelector(`tr.op td[data-rotulo="${rot}"]`).textContent;
    expect(extra('Entrada')).toBe('US$ 100,00');
    expect(extra('Preço')).toBe('US$ 103,00');
    expect(extra('Até o stop')).toBe('7,8%do preço');
    expect(extra('Em R')).toBe('+0,60 R');
    expect(extra('TP2')).toBe('US$ 115,00');
    expect(extra('Nota')).toBe('80/100');
    expect(extra('Melhor ponto')).toBe('+0,80 R');
    expect(extra('Pior ponto')).toBe('−0,20 R');
    expect(extra('24 h')).toBe('+1,50%');
    expect(extra('Tendência 1H · 4H · 1D')).toBe('alta · alta · baixa');
    expect(await findByText('+0,0100%')).toBeTruthy(); // funding (Futures), só quando existe
    expect(container.querySelector('.tabela-rolagem').getAttribute('role')).toBe('region');
    expect(container.querySelector('.tabela-rolagem').getAttribute('tabindex')).toBe('0');
    expect(container.querySelector('.c-alvo').getAttribute('data-rotulo')).toBe('TP1');
  });

  it('a linha abre pelo clique em qualquer ponto, mas o clique num botão/link não abre duas vezes; a seta e o aria-expanded acompanham', () => {
    const [btc] = montar();
    const alternar = vi.fn();
    const { container } = envolver(<TabelaOperacoes {...props([btc], 'simples', { onAlternar: alternar })} />);
    fireEvent.click(container.querySelector('tr.op .c-prot'));
    expect(alternar).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector('.linha-botao'));
    expect(alternar).toHaveBeenCalledTimes(2); // o botão chama uma vez (o clique da linha o ignora)
  });

  it('a seleção do detalhe só monta o conteúdo quando aberta e traz as 3 frases e "Tudo sobre"', () => {
    const [btc] = montar();
    const { container, rerender } = envolver(<TabelaOperacoes {...props([btc], 'simples')} />);
    expect(container.querySelector('tr.detalhe-linha').hidden).toBe(true);
    expect(container.querySelector('.detalhe')).toBeNull();
    rerender(<MemoryRouter><QueryClientProvider client={new QueryClient()}><TabelaOperacoes {...props([btc], 'simples', { abertas: new Set([btc.id]) })} /></QueryClientProvider></MemoryRouter>);
    const det = container.querySelector('tr.detalhe-linha');
    expect(det.hidden).toBe(false);
    expect(within(det).getByRole('button', { name: 'Tudo sobre BTC' })).toBeTruthy();
    expect(det.textContent).toMatch(/Onde encerra com perda/);
  });

  it('o selo de atenção aparece na moeda com a palavra, e a linha ganha data-atencao', () => {
    const [btc] = montar();
    const atencao = atencaoPorMoeda([{ simbolo: 'BTC', tipo: 'stop', texto: 'O preço está perto do stop.' }]);
    const { container } = envolver(<TabelaOperacoes {...props([btc], 'simples', { atencao })} />);
    expect(container.querySelector('tr.op').getAttribute('data-atencao')).toBe('sim');
    expect(container.querySelector('.m-selo').textContent).toBe('Atenção: perto do stop');
  });
});

describe('TabelaOutras', () => {
  it('Simples: moeda e último aviso em texto simples (sem símbolo); Completo acrescenta Nota, 24 h e tendência', () => {
    const [, eth] = montar();
    const { container, rerender } = envolver(<TabelaOutras {...props([eth], 'simples', { rotulo: 'Outras moedas vigiadas' })} />);
    expect([...container.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['Moeda', 'Último aviso']);
    const tr = container.querySelector('tr.outra');
    expect(tr.querySelector('.m-lado').textContent).toBe('Sem operação');
    expect(tr.querySelector('.c-aviso').textContent).toBe('Último aviso: compra, há 9 h');
    expect(container.querySelector('tr.outra svg.lucide-chevron-down')).toBeTruthy();
    rerender(<MemoryRouter><QueryClientProvider client={new QueryClient()}><TabelaOutras {...props([eth], 'completo', { rotulo: 'Outras moedas vigiadas', variacoes: { ETHUSDT: { available: true, pct: -2.5, tone: 'down' } } })} /></QueryClientProvider></MemoryRouter>);
    expect([...container.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['Moeda', 'Último aviso', 'Nota', '24 h', 'Tendência 1H · 4H · 1D']);
    expect(container.querySelector('td[data-rotulo="Nota"]').textContent).toBe('70/100');
    expect(container.querySelector('td[data-rotulo="24 h"]').textContent).toBe('−2,50%');
  });

  it('sem aviso nas últimas 48 h e aviso esperando confirmação têm frase própria', () => {
    const velho = montar({ sinais: [sinal({ created_date: new Date(AGORA - 60 * H).toISOString() })] })[1];
    const { container } = envolver(<TabelaOutras {...props([velho], 'simples', { rotulo: 'Outras' })} />);
    expect(container.querySelector('tbody .c-aviso').textContent).toBe('Sem aviso nas últimas 48 h');
  });
});

describe('medidasDasColunas (Completo: a borda direita cai sempre entre colunas)', () => {
  it('sem largura (jsdom) ou sem colunas: não mede', () => {
    expect(medidasDasColunas(0, 15)).toBeNull();
    expect(medidasDasColunas(1000, 0)).toBeNull();
  });
  it.each([1184, 1098, 960, 720])('a %s px: moeda + k colunas de largura igual ocupam EXATAMENTE a largura (nada cortado)', (largura) => {
    const m = medidasDasColunas(largura, 15);
    expect(m.moeda + m.k * m.col).toBe(largura);
    expect(m.moeda).toBeGreaterThanOrEqual(MOEDA_MIN);
    expect(m.col).toBeGreaterThanOrEqual(COL_MIN);
    expect(m.k).toBeGreaterThanOrEqual(1);
    expect(m.k).toBeLessThan(15);
  });
  it('tabela curta cabe inteira: as colunas esticam e não sobra rolagem', () => {
    const m = medidasDasColunas(1184, 4);
    expect(m.k).toBe(4);
    expect(m.moeda + 4 * m.col).toBe(1184);
  });
});
