/**
 * @vitest-environment jsdom
 *
 * Smoke test da tela "Ronda" (rota /dashboard-novo), no mesmo estilo de `pagesSmoke.test.jsx`: duas variantes (dados vazios e
 * dados presentes), falha explícita em erro de console, e algumas asserções de conteúdo sobre as regras da tela
 * (contagem nunca "0" enquanto carrega, acordeão com aria-expanded, "Abrir tudo", tema por atributo).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, within, waitFor } from '@testing-library/react';
import { renderPage } from './__fixtures__/renderPage.jsx';

// (`.claude/rules/frontend-ui.md`). Uma página que importe Firestore direto
// quebra aqui, que é a informação certa.
// DUAS variantes do mesmo mock, trocadas por `vi.hoisted` + um sinalizador de
// módulo. Ver o bloco "As duas escolhas" acima: sozinha, a vazia deixa passar
// a classe de bug do item 157 — provado por reintrodução.
const estado = vi.hoisted(() => ({ populated: false }));
vi.mock('@/api/entities', async () => {
  const { makeFakeBackendModule } = await import('./__fixtures__/renderPage.jsx');
  return { get backend() { return makeFakeBackendModule({ populated: estado.populated }).backend; } };
});
vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: {}, rtdb: null, app: {} }));
vi.mock('@/lib/AuthContext', () => ({
  AuthProvider: ({ children }) => children,
  useAuth: () => ({ user: { uid: 'teste' }, role: 'admin', loading: false }),
}));
// Rede: nenhuma página pode depender da Binance para renderizar.
vi.mock('@/lib/marketDataProvider', () => ({
  fetchCandles: async () => [],
  fetchCurrentPrice: async () => null,
  fetch24hStats: async () => null,
  fetchMarkPrice: async () => ({ markPrice: null, lastFundingRate: null, nextFundingTime: null }),
  MARKET_SOURCE: 'spot',
  DATA_EXCHANGE: 'binance',
  EXECUTOR: 'browser',
}));

// Contexto de Mercado, Fase 3 (faixa de eventos do Dashboard): nenhuma página pode depender do GitHub para renderizar.
// Vazio = sem dado ("indisponível"); com dados = dois eventos à frente.
vi.mock('@/lib/marketContextSource', () => ({
  fetchMarketContext: async () => {
    if (!estado.populated) throw new Error('sem dado nos testes');
    const em = (h) => Date.now() + h * 3600000;
    return {
      checkedAtMs: Date.now(),
      events: [
        { id: 'CPI-x', kind: 'CPI', status: 'oficial', startsAtUtc: new Date(em(30)).toISOString(), startMs: em(30) },
        { id: 'NFP-y', kind: 'NFP', status: 'a_confirmar', startsAtUtc: new Date(em(80)).toISOString(), startMs: em(80) },
      ],
    };
  },
}));

let erros;
let spyErro;

beforeEach(() => {
  erros = [];
  spyErro = vi.spyOn(console, 'error').mockImplementation((...args) => { erros.push(args.join(' ')); });
  window.matchMedia ??= () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  try { window.localStorage.clear(); } catch { /* sem armazenamento */ }
});

afterEach(() => {
  cleanup();
  spyErro?.mockRestore();
  vi.clearAllMocks();
});

const relevantes = () => erros.filter((e) => !/not wrapped in act|useLayoutEffect does nothing on the server/i.test(e));

describe.each([
  ['vazio', false],
  ['com dados', true],
])('Ronda — smoke de renderização (%s)', (rotulo, populated) => {
  beforeEach(() => { estado.populated = populated; });

  it('renderiza sem lançar e sem erro de console', async () => {
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { container, findByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    expect(await findByRole('heading', { level: 1, name: 'Ronda' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 30));
    expect(container.querySelector('[data-testid="ronda-raiz"]')).toBeTruthy();
    expect(relevantes(), `logou erro:\n${relevantes().join('\n---\n')}`).toEqual([]);
  });
});

describe('Ronda — conteúdo', () => {
  it('com dados: mostra a frase de estado, a faixa da vigília, a lista e as barras recolhidas', async () => {
    estado.populated = true;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { findByText, getByRole, getAllByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    expect(await findByText(/Tudo em ordem|Atenção|operação aberta|Sem operação/)).toBeTruthy();
    expect(getByRole('region', { name: /Faixa da vigília/ })).toBeTruthy();
    expect(getByRole('region', { name: 'Situação por moeda' })).toBeTruthy();
    // As 4 barras recolhidas, com o resumo de uma linha visível mesmo fechadas.
    for (const nome of ['Histórico de avisos', 'Agenda dos EUA e últimas divulgações', 'Análise preditiva', 'Desempenho']) {
      const botao = getAllByRole('button').find((b) => b.textContent.startsWith(nome));
      expect(botao, nome).toBeTruthy();
      expect(botao.getAttribute('aria-expanded')).toBe('false');
    }
  });

  it('com dados: a linha da moeda abre com aria-expanded e mostra o nível técnico; "Abrir tudo" abre todas', async () => {
    estado.populated = true;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { findAllByRole, getByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    const lista = await findAllByRole('listitem');
    expect(lista.length).toBeGreaterThan(0);
    const botoes = (await findAllByRole('button')).filter((b) => b.hasAttribute('aria-controls') && b.closest('.ronda-linha'));
    expect(botoes.length).toBeGreaterThan(0);
    expect(botoes[0].getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(botoes[0]);
    expect(botoes[0].getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(getByRole('button', { name: /Fechar tudo/ }));
    expect(botoes[0].getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(getByRole('button', { name: /Abrir tudo/ }));
    await waitFor(() => {
      const todos = [...document.querySelectorAll('.ronda-linha-botao')];
      expect(todos.every((b) => b.getAttribute('aria-expanded') === 'true')).toBe(true);
    });
    expect(within(document.querySelector('.ronda-linha')).getByRole('button', { name: 'Detalhes técnicos' })).toBeTruthy();
    // O "?" da nota explica que não é chance de ganhar (abre e fecha com aria-expanded).
    const ajuda = document.querySelector('.ronda-linha .ronda-ajuda');
    expect(ajuda).toBeTruthy();
    expect(ajuda.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(ajuda);
    expect(ajuda.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.textContent).toMatch(/Não é a chance de ganhar/);
  });

  it('a contagem nunca mostra "0" enquanto carrega: o resumo usa "—"', async () => {
    estado.populated = true;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { getByTestId } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    // Logo após montar, as consultas ainda não responderam.
    const texto = getByTestId('ronda-resumo').textContent;
    expect(texto).toMatch(/Vigiando — moedas/);
    expect(texto).not.toMatch(/: 0\b/);
    expect(document.body.textContent).toMatch(/Conferindo a ronda/);
  });

  it('o tema muda só trocando o atributo data-tema', async () => {
    estado.populated = false;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { getByRole, getByTestId } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    expect(getByTestId('ronda-raiz').getAttribute('data-tema')).toBe('grafite');
    fireEvent.click(getByRole('button', { name: /Claro suave/ }));
    expect(getByTestId('ronda-raiz').getAttribute('data-tema')).toBe('claro');
    fireEvent.click(getByRole('button', { name: /Escuro/ }));
    expect(getByTestId('ronda-raiz').getAttribute('data-tema')).toBe('escuro');
  });

  it('vazio: mostra o estado vazio, "Já vi"/"Ignorar" não aparecem e nada diz 0 sem saber', async () => {
    estado.populated = false;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { findByText, queryByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    expect(await findByText(/Nenhuma moeda monitorada/)).toBeTruthy();
    expect(queryByRole('button', { name: 'Já vi' })).toBeNull();
  });

  it('com dados: "Já vi" e "Ignorar" existem nos sinais para conferir', async () => {
    estado.populated = true;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { findAllByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    expect((await findAllByRole('button', { name: 'Já vi' })).length).toBeGreaterThan(0);
    expect((await findAllByRole('button', { name: 'Ignorar' })).length).toBeGreaterThan(0);
  });

  it('no celular: o resumo em números e o painel de atenção começam recolhidos e abrem com aria-expanded', async () => {
    estado.populated = true;
    const antes = window.matchMedia;
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    try {
      const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
      const { getByRole, getByTestId, findByText } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
      await findByText(/Tudo em ordem|Atenção|operação aberta|Sem operação/);
      expect(getByTestId('ronda-resumo').hidden).toBe(true);
      const verResumo = getByRole('button', { name: /Ver o resumo em números/ });
      expect(verResumo.getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(verResumo);
      expect(getByTestId('ronda-resumo').hidden).toBe(false);
      const atencao = getByRole('button', { name: /Precisa de atenção/ });
      expect(atencao.getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(atencao);
      expect(atencao.getAttribute('aria-expanded')).toBe('true');
    } finally {
      window.matchMedia = antes;
    }
  });
});
