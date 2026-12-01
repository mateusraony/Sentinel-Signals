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
  window.matchMedia ??= (q) => ({ matches: /min-width/.test(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    expect(await findByRole('heading', { level: 1, name: 'Início' })).toBeTruthy();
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
    await findAllByRole('listitem');
    await waitFor(() => expect(document.querySelectorAll('.ronda-linha-botao').length).toBeGreaterThan(0));
    const botoes = [...document.querySelectorAll('.ronda-linha-botao')];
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
    // "Mais detalhes" guarda R, nota, funding, variação e gráficos; o "?" da nota explica que não é chance de ganhar.
    const primeira = document.querySelector('.ronda-linha');
    fireEvent.click(within(primeira).getByRole('button', { name: 'Mais detalhes' }));
    const ajuda = primeira.querySelector('.ronda-mais .ronda-ajuda');
    expect(ajuda).toBeTruthy();
    expect(ajuda.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(ajuda);
    expect(ajuda.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.textContent).toMatch(/Não é a chance de ganhar/);
  });

  it('a contagem nunca mostra "0" enquanto carrega: contadores e "Ver os números" usam "—"', async () => {
    estado.populated = true;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { getByTestId } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    // Logo após montar, as consultas ainda não responderam.
    for (const id of ['ops', 'hoje', 'moedas']) expect(getByTestId(`ronda-contador-${id}`).textContent).toMatch(/^—/);
    const texto = getByTestId('ronda-resumo').textContent;
    expect(texto).toMatch(/Moedas vigiadas.*—/);
    expect(texto).not.toMatch(/\b0\b/);
    expect(document.body.textContent).toMatch(/Conferindo a ronda/);
    expect(document.querySelector('[data-testid="ronda-carteira"]')).toBeNull();
  });

  it('com dados: 3 contadores grandes, o resumo recolhido em "Ver os números" e a frase de estado sem o lembrete misturado', async () => {
    estado.populated = true;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { findByTestId, getByRole, getByTestId } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    const ops = await waitFor(() => { const el = getByTestId('ronda-contador-ops'); expect(el.textContent).not.toMatch(/^—/); return el; });
    expect(ops.textContent).toMatch(/operaç/);
    expect(getByTestId('ronda-contador-hoje')).toBeTruthy();
    expect(getByTestId('ronda-contador-moedas')).toBeTruthy();
    const verNumeros = getByRole('button', { name: /Ver os números/ });
    expect(verNumeros.getAttribute('aria-expanded')).toBe('false');
    expect(getByTestId('ronda-resumo').hidden).toBe(true);
    fireEvent.click(verNumeros);
    expect(getByTestId('ronda-resumo').hidden).toBe(false);
    for (const termo of ['Prioridade alta', 'Aguardando', 'Avisos novos hoje', 'Para você conferir', 'Histórico de avisos']) expect(getByTestId('ronda-resumo').textContent).toContain(termo);
    // O lembrete é uma frase PRÓPRIA, fora da frase de estado.
    const lembrete = await findByTestId('ronda-lembrete');
    expect(lembrete.textContent).toMatch(/esperam? a sua conferência \(só lembrete/);
    expect(lembrete.closest('.ronda-frase')).toBeNull();
  });

  it('"Precisa de atenção" só aparece quando há o que olhar, e nunca traz os sinais para conferir; o lembrete fica em "Lembretes e sistema"', async () => {
    estado.populated = true;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { findByTestId, getByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    // No exemplo a moeda nunca foi lida (sem last_scan_at): isso exige olhar.
    const atencao = await findByTestId('ronda-atencao');
    expect(atencao.textContent).toMatch(/ainda sem nenhuma leitura|dados atrasados/);
    expect(atencao.textContent).not.toMatch(/conferência|Já vi|Ignorar/);
    const lembretes = getByRole('region', { name: 'Lembretes e sistema' });
    expect(within(lembretes).getAllByRole('button', { name: 'Já vi' }).length).toBeGreaterThan(0);
  });

  it('vazio: não existe painel "Precisa de atenção" e não há botão "Escanear agora" (o app já tem o "Scan" no topo)', async () => {
    estado.populated = false;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { findByText, queryByTestId, queryByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    await findByText(/Nenhuma moeda monitorada/);
    expect(queryByTestId('ronda-atencao')).toBeNull();
    expect(queryByRole('button', { name: /Escanear agora/ })).toBeNull();
    expect(queryByRole('button', { name: 'Comparar' })).toBeTruthy();
  });

  it('a linha FECHADA de operação aberta já mostra resultado, stop, alvo 1 e há quanto tempo (sem clicar)', async () => {
    estado.populated = true;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { findByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    await findByRole('heading', { level: 3, name: /BTC — comprado/ });
    const linha = document.querySelector('.ronda-linha[data-op="sim"]');
    expect(linha.getAttribute('data-aberta')).toBe('nao');
    for (const classe of ['.ronda-col-res', '.ronda-col-stop', '.ronda-col-alvo', '.ronda-col-tempo']) expect(linha.querySelector(classe), classe).toBeTruthy();
    expect(linha.querySelector('.ronda-col-alvo').textContent).toMatch(/saiu/);
    // O cabeçalho das colunas explica o R (e o "?" é um botão fora das linhas clicáveis).
    const ajudaR = document.querySelector('.ronda-colunas-cab .ronda-ajuda');
    expect(ajudaR.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(ajudaR);
    expect(document.querySelector('.ronda-colunas-ajuda').textContent).toMatch(/quantas vezes o risco inicial/);
  });

  it('o tema muda só trocando o atributo data-tema; o seletor mostra só Grafite e Escuro (o claro é experimental, só por ?tema=claro)', async () => {
    estado.populated = false;
    const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
    const { getByRole, getByTestId, queryByRole } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
    expect(getByTestId('ronda-raiz').getAttribute('data-tema')).toBe('grafite');
    expect(queryByRole('button', { name: /Claro suave/ })).toBeNull();
    fireEvent.click(getByRole('button', { name: 'Escuro' }));
    expect(getByTestId('ronda-raiz').getAttribute('data-tema')).toBe('escuro');
    fireEvent.click(getByRole('button', { name: 'Grafite' }));
    expect(getByTestId('ronda-raiz').getAttribute('data-tema')).toBe('grafite');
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

  it('no celular: "Lembretes e sistema" começa recolhido (com resumo de uma linha) e abre com aria-expanded; a faixa vira a versão compacta', async () => {
    estado.populated = true;
    const antes = window.matchMedia;
    // celular: "max-width" vale; "min-width" (computador) não
    window.matchMedia = (q) => ({ matches: /max-width/.test(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    try {
      const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
      const { getByRole, findByText } = renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
      await findByText(/Tudo em ordem|Atenção|operação aberta|Sem operação/);
      const botao = getByRole('button', { name: /Lembretes e sistema/ });
      expect(botao.getAttribute('aria-expanded')).toBe('false');
      expect(document.querySelector('.ronda-lembretes-resumo').textContent).toMatch(/para conferir/);
      fireEvent.click(botao);
      expect(botao.getAttribute('aria-expanded')).toBe('true');
      // faixa do celular: sem rolagem lateral e com a lista em texto
      await waitFor(() => expect(document.querySelector('.vigilia-celular')).toBeTruthy());
      expect(document.querySelector('.vigilia-rolagem')).toBeNull();
      expect(document.querySelector('.vigilia-lista').textContent).toMatch(/Agenda dos EUA|Nenhum evento|CPI/);
    } finally {
      window.matchMedia = antes;
    }
  });
});
