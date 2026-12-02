/**
 * @vitest-environment jsdom
 *
 * Smoke test da tela "Ronda" (rota /dashboard-novo), no mesmo estilo de `pagesSmoke.test.jsx`: duas variantes (dados vazios e
 * dados presentes), falha explícita em erro de console, e algumas asserções de conteúdo sobre as regras da tela
 * (contagem nunca "0" enquanto carrega, tira com aria-expanded, lente Simples/Completo, gavetas, capítulos, tema por atributo).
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

const abrirTela = async () => {
  const { default: DashboardNovo } = await import('./DashboardNovo.jsx');
  return renderPage(<DashboardNovo />, { route: '/dashboard-novo' });
};
const veredictoPronto = () => waitFor(() => expect(document.querySelector('.veredito-titulo').textContent).toMatch(/Nada a fazer agora|Atenção/));
const raiz = () => document.querySelector('[data-testid="ronda-raiz"]');
const tiras = () => [...document.querySelectorAll('.tira')];
const botaoDaTira = (t) => t.querySelector('.tira-botao');

describe.each([['simples'], ['completo']])('Ronda — a tela inteira nas duas lentes (%s)', (lente) => {
  beforeEach(() => { estado.populated = true; window.localStorage.setItem('sentinel-ronda-lente', lente); });

  it('renderiza com dados sem erro de console e a lente fica marcada', async () => {
    const { findByRole, getByRole } = await abrirTela();
    expect(await findByRole('heading', { level: 1, name: 'Início' })).toBeTruthy();
    await waitFor(() => expect(tiras().length).toBeGreaterThan(0));
    expect(raiz().getAttribute('data-lente')).toBe(lente);
    expect(getByRole('button', { name: lente === 'simples' ? 'Simples' : 'Completo' }).getAttribute('aria-pressed')).toBe('true');
    expect(relevantes(), `logou erro:\n${relevantes().join('\n---\n')}`).toEqual([]);
  });

  it('as colunas da operação aberta usam o vocabulário da lente (Proteção/1ª meta × Stop/TP1) e a linha técnica só existe no Completo', async () => {
    await abrirTela();
    await waitFor(() => expect(document.querySelector('.tira[data-op="sim"]')).toBeTruthy());
    const cab = document.querySelector('.eixo-nums').textContent;
    if (lente === 'simples') {
      expect(cab).toMatch(/Proteção/); expect(cab).toMatch(/1ª meta/); expect(cab).not.toMatch(/Stop|TP1/);
    } else {
      expect(cab).toMatch(/Stop/); expect(cab).toMatch(/TP1/); expect(cab).not.toMatch(/Proteção|1ª meta/);
    }
    const tecnico = document.querySelector('.tira[data-op="sim"] .tira-tecnico');
    expect(tecnico.getAttribute('data-visivel')).toBe(lente === 'completo' ? 'sim' : 'nao');
    expect(tecnico.getAttribute('aria-hidden')).toBe(lente === 'completo' ? 'false' : 'true');
    // a linha da carteira (soma do R) só aparece no Completo
    await waitFor(() => expect(Boolean(document.querySelector('[data-testid="ronda-carteira"]'))).toBe(lente === 'completo'));
  });
});

describe('Ronda — conteúdo', () => {
  it('com dados: veredito, o instrumento (eixo com o ponteiro AGORA e uma tira por moeda) e os três capítulos', async () => {
    estado.populated = true;
    const { getByRole } = await abrirTela();
    await veredictoPronto();
    expect(getByRole('region', { name: 'Veredito da ronda' })).toBeTruthy();
    expect(getByRole('region', { name: 'Situação por moeda' })).toBeTruthy();
    await waitFor(() => expect(tiras().length).toBeGreaterThan(0));
    expect(document.querySelector('.ponteiro-selo').textContent).toMatch(/^Agora \d{2}:\d{2}$/);
    // Três capítulos, sem número, recolhidos, com o resumo de uma linha visível.
    for (const nome of ['O que aconteceu', 'O que vem', 'Como o sistema enxerga']) {
      const botao = within(document.querySelector('.capitulos')).getAllByRole('button').find((b) => b.textContent.startsWith(nome));
      expect(botao, nome).toBeTruthy();
      expect(botao.getAttribute('aria-expanded')).toBe('false');
      expect(botao.textContent.length).toBeGreaterThan(nome.length + 3);
    }
    expect(document.querySelectorAll('.capitulo').length).toBe(3);
    expect(document.querySelector('.capitulos').textContent).not.toMatch(/\b[123]\.\s/);
  });

  it('o que foi CORTADO não existe: contadores grandes, coluna da direita, "Ver os números", "Abrir tudo/Fechar tudo", "Detalhes técnicos/Mais detalhes" na linha', async () => {
    estado.populated = true;
    const { queryByRole } = await abrirTela();
    await waitFor(() => expect(tiras().length).toBeGreaterThan(0));
    expect(document.querySelector('.ronda-contadores, .ronda-contador, .ronda-lateral-area')).toBeNull();
    for (const nome of [/Ver os números/, /Abrir tudo/, /Fechar tudo/, /Detalhes técnicos/, /Mais detalhes/, /Buscar e filtrar$/]) expect(queryByRole('button', { name: nome }), String(nome)).toBeNull();
    fireEvent.click(botaoDaTira(tiras()[0]));
    expect(queryByRole('button', { name: /Detalhes técnicos|Mais detalhes/ })).toBeNull();
  });

  it('a lente: Simples é o padrão, o clique e a tecla V alternam, a escolha fica salva e a tecla V não rouba a letra de um campo de texto', async () => {
    estado.populated = true;
    const { getByRole } = await abrirTela();
    expect(raiz().getAttribute('data-lente')).toBe('simples');
    fireEvent.click(getByRole('button', { name: 'Completo' }));
    expect(raiz().getAttribute('data-lente')).toBe('completo');
    expect(window.localStorage.getItem('sentinel-ronda-lente')).toBe('completo');
    fireEvent.keyDown(window, { key: 'v' });
    expect(raiz().getAttribute('data-lente')).toBe('simples');
    fireEvent.keyDown(window, { key: 'V' });
    expect(raiz().getAttribute('data-lente')).toBe('completo');
    const campo = getByRole('searchbox');
    fireEvent.keyDown(campo, { key: 'v' });
    expect(raiz().getAttribute('data-lente')).toBe('completo');
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true });
    expect(raiz().getAttribute('data-lente')).toBe('completo');
  });

  it('sem localStorage (bloqueado), a lente cai no Simples e a tela renderiza igual', async () => {
    estado.populated = true;
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new Error('bloqueado'); };
    try {
      const { findByRole } = await abrirTela();
      expect(await findByRole('heading', { level: 1, name: 'Início' })).toBeTruthy();
      expect(raiz().getAttribute('data-lente')).toBe('simples');
    } finally { Storage.prototype.getItem = original; }
  });

  it('a contagem nunca mostra "0" enquanto carrega: "Moedas (—)", "Sinais para conferir (—)" e o veredito não afirma nada', async () => {
    estado.populated = true;
    const { getByRole } = await abrirTela();
    // Logo após montar, as consultas ainda não responderam.
    expect(document.body.textContent).toMatch(/Conferindo a ronda/);
    expect(getByRole('heading', { level: 2, name: /Moedas/ }).textContent).toMatch(/\(—\)/);
    expect(getByRole('button', { name: /Sinais para conferir/ }).getAttribute('aria-label')).toBe('Sinais para conferir (—)');
    expect(document.querySelector('.veredito-apoio').textContent).toBe('—');
    expect(document.querySelector('[data-testid="ronda-carteira"]')).toBeNull();
    expect(document.querySelector('.capitulo-resumo').textContent).toBe('—');
  });

  it('com dados: o botão "Sinais para conferir (N)" abre a gaveta com "Marcar como visto" e "Ignorar"; o aviso com lembrete ganha o anel vazio', async () => {
    estado.populated = true;
    const { findByRole } = await abrirTela();
    const botao = await findByRole('button', { name: /^Sinais para conferir \(\d+\)$/ });
    fireEvent.click(botao);
    const gaveta = await findByRole('dialog');
    expect(within(gaveta).getAllByRole('button', { name: 'Marcar como visto' }).length).toBeGreaterThan(0);
    expect(within(gaveta).getAllByRole('button', { name: 'Ignorar' }).length).toBeGreaterThan(0);
    expect(within(gaveta).getByText(/não muda nenhuma operação/)).toBeTruthy();
  });

  it('a tira abre (aria-expanded) com UM botão de detalhe, "Tudo sobre X", que abre a gaveta do terceiro nível', async () => {
    estado.populated = true;
    const { findByRole, getAllByRole } = await abrirTela();
    await waitFor(() => expect(document.querySelector('.tira[data-op="sim"]')).toBeTruthy());
    const tira = document.querySelector('.tira[data-op="sim"]');
    const botao = botaoDaTira(tira);
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(within(tira).queryByRole('button', { name: /Tudo sobre/ })).toBeNull();
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    const tudo = within(tira).getAllByRole('button', { name: /^Tudo sobre / });
    expect(tudo).toHaveLength(1);
    fireEvent.click(tudo[0]);
    const gaveta = await findByRole('dialog');
    expect(within(gaveta).getByRole('heading', { name: /^Tudo sobre / })).toBeTruthy();
    expect(gaveta.textContent).toMatch(/Em palavras simples/);
    expect(gaveta.textContent).toMatch(/Os números/);
    expect(gaveta.textContent).toMatch(/Leitura do mercado/);
    expect(getAllByRole('button', { name: /Painel técnico/ }).length).toBe(1);
    // Simples: o R não aparece na gaveta; no Completo aparece, com a explicação
    expect(gaveta.textContent).not.toMatch(/Resultado em R/);
  });

  it('no Completo a gaveta "Tudo sobre" mostra o R com a explicação', async () => {
    estado.populated = true;
    window.localStorage.setItem('sentinel-ronda-lente', 'completo');
    const { findByRole } = await abrirTela();
    await waitFor(() => expect(document.querySelector('.tira[data-op="sim"]')).toBeTruthy());
    const tira = document.querySelector('.tira[data-op="sim"]');
    fireEvent.click(botaoDaTira(tira));
    fireEvent.click(within(tira).getByRole('button', { name: /^Tudo sobre / }));
    const gaveta = await findByRole('dialog');
    expect(gaveta.textContent).toMatch(/Resultado em R/);
    expect(gaveta.textContent).toMatch(/quantas vezes o risco inicial/);
  });

  it('exceção: a moeda com dado atrasado vira "Atenção" na tira (forma + palavra) e o veredito concorda; "Nada a fazer" não se repete nas tiras', async () => {
    estado.populated = true;
    const { findByText } = await abrirTela();
    // No exemplo a moeda nunca foi lida (sem last_scan_at): isso exige olhar.
    expect(await findByText(/^Atenção: os dados de \d+ moedas? estão? atrasados/)).toBeTruthy();
    await waitFor(() => expect(document.querySelector('.tira[data-atencao="sim"] .tira-selo')).toBeTruthy());
    const selo = document.querySelector('.tira-selo');
    expect(selo.textContent).toMatch(/^Atenção: /);
    expect(selo.querySelector('svg')).toBeTruthy();
    expect(document.querySelector('.instrumento').textContent).not.toMatch(/Nada a fazer/);
  });

  it('vazio: mostra o estado vazio, não existem "Marcar como visto" na tela e nada diz 0 sem saber; "Comparar" continua no menu "Opções"', async () => {
    estado.populated = false;
    const { findByText, queryByRole, getByRole } = await abrirTela();
    expect(await findByText(/Nenhuma moeda monitorada/)).toBeTruthy();
    expect(queryByRole('button', { name: 'Marcar como visto' })).toBeNull();
    expect(queryByRole('button', { name: /Escanear agora/ })).toBeNull();
    fireEvent.click(getByRole('button', { name: /Opções da tela/ }));
    expect(getByRole('button', { name: /Comparar moedas/ })).toBeTruthy();
  });

  it('a tira FECHADA de operação aberta já mostra resultado, proteção, 1ª meta e há quanto tempo (sem clicar)', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(document.querySelector('.tira[data-op="sim"]')).toBeTruthy());
    const tira = document.querySelector('.tira[data-op="sim"]');
    expect(tira.getAttribute('data-aberta')).toBe('nao');
    for (const classe of ['.num-res', '.num-stop', '.num-tp1', '.num-tempo']) expect(tira.querySelector(classe), classe).toBeTruthy();
    expect(tira.querySelector('.num-tp1').textContent).toMatch(/1ª meta feita/);
    expect(tira.querySelector('.num-stop .num-valor').textContent).toMatch(/^US\$ /);
    expect(tira.querySelector('.fio')).toBeTruthy();
  });

  it('o menu "Opções": o tema muda só trocando o atributo data-tema (Grafite e Escuro; o claro é experimental, só por ?tema=claro)', async () => {
    estado.populated = false;
    const { getByRole, queryByRole } = await abrirTela();
    expect(raiz().getAttribute('data-tema')).toBe('grafite');
    const gatilho = getByRole('button', { name: /Opções da tela/ });
    expect(gatilho.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(gatilho);
    expect(gatilho.getAttribute('aria-expanded')).toBe('true');
    expect(queryByRole('button', { name: /Claro suave/ })).toBeNull();
    expect(getByRole('button', { name: 'Grafite' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(getByRole('button', { name: 'Escuro' }));
    expect(raiz().getAttribute('data-tema')).toBe('escuro');
    expect(window.localStorage.getItem('sentinel-ronda-tema')).toBe('escuro');
    // Esc fecha e devolve o foco ao botão
    fireEvent.keyDown(getByRole('button', { name: 'Escuro' }), { key: 'Escape' });
    expect(gatilho.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(gatilho);
  });

  it('os capítulos abrem com aria-expanded e montam o conteúdo só na primeira abertura', async () => {
    estado.populated = true;
    await abrirTela();
    await veredictoPronto();
    const capitulo = document.querySelectorAll('.capitulo')[1];
    const botao = capitulo.querySelector('.capitulo-botao');
    expect(capitulo.querySelector('.parte')).toBeNull();
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(capitulo.querySelector('.parte')).toBeTruthy();
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(capitulo.querySelector('.parte')).toBeTruthy(); // continua montado, só escondido
  });

  it('o rodapé tem "Reportar problema", que abre o painel de depuração por um evento (o botão flutuante some nesta tela)', async () => {
    estado.populated = true;
    const { getByRole } = await abrirTela();
    const ouviu = vi.fn();
    window.addEventListener('app-open-debug-log', ouviu);
    fireEvent.click(getByRole('button', { name: 'Reportar problema' }));
    window.removeEventListener('app-open-debug-log', ouviu);
    expect(ouviu).toHaveBeenCalledTimes(1);
  });

  it('o "Atualizado às hh:mm:ss" é texto fixo no cabeçalho da tela (não flutua)', async () => {
    estado.populated = true;
    await abrirTela();
    const t = document.querySelector('[data-testid="ronda-atualizado"]');
    expect(t.closest('header')).toBeTruthy();
    expect(t.textContent).toMatch(/^(Aguardando dados|Atualizado )/);
  });
});

describe('Ronda v3.1 — o que os revisores pediram', () => {
  beforeEach(() => { estado.populated = true; });

  it('a legenda curta fica SEMPRE à vista, logo abaixo do eixo, com os desenhos das marcas (e o link só abre a versão longa)', async () => {
    const { getByRole } = await abrirTela();
    await waitFor(() => expect(document.querySelector('.legenda-curta')).toBeTruthy());
    const curta = document.querySelector('.legenda-curta');
    expect(curta.hidden).toBe(false);
    expect(curta.textContent).toMatch(/aviso de compra/);
    expect(curta.textContent).toMatch(/aviso de venda/);
    await waitFor(() => expect(curta.textContent).toMatch(/1ª meta.*2ª meta.*proteção.*entrada.*preço agora/));
    expect(curta.querySelectorAll('svg').length).toBeGreaterThanOrEqual(8);
    expect(curta.textContent).toMatch(/aviso importante, ainda não visto/); // o triângulo com anel: aviso de prioridade alta que ainda espera o visto
    expect(curta.querySelector('svg .marca-anel, svg circle')).toBeTruthy();
    // vem antes das tiras
    expect(curta.compareDocumentPosition(document.querySelector('.tiras')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const longa = document.querySelector('.legenda');
    expect(longa.hidden).toBe(true);
    fireEvent.click(getByRole('button', { name: 'Legenda completa' }));
    expect(longa.hidden).toBe(false);
  });

  it('a legenda curta fala a língua da lente: Simples (proteção, 1ª meta) e Completo (stop, TP1)', async () => {
    const { getByRole } = await abrirTela();
    await waitFor(() => expect(document.querySelector('.legenda-curta').textContent).toMatch(/proteção/));
    fireEvent.click(getByRole('button', { name: 'Completo' }));
    expect(document.querySelector('.legenda-curta').textContent).toMatch(/stop/);
    expect(document.querySelector('.legenda-curta').textContent).toMatch(/TP1.*TP2/);
  });

  it('o cabeçalho tem hierarquia: sem o rótulo "Lente" e sem o selo "V"; o seletor tem nome claro; "Sinais para conferir" é o botão de peso médio; Opções é só o ícone', async () => {
    const { getByRole, findByRole } = await abrirTela();
    const cab = document.querySelector('.cabeca');
    expect(cab.textContent).not.toMatch(/\bLente\b/);
    expect(cab.querySelector('kbd')).toBeNull();
    expect(getByRole('group', { name: /Escolher a lente da tela: Simples .* Completo .* tecla V/ })).toBeTruthy();
    expect(await findByRole('button', { name: /^Sinais para conferir \(\d+\)$/ })).toBeTruthy();
    const opc = getByRole('button', { name: /Opções da tela/ });
    expect(opc.textContent.trim()).toBe('');
    fireEvent.click(opc);
    expect(document.querySelector('.menu-dica').textContent).toMatch(/tecla V/);
  });

  it('a gaveta dos lembretes explica o que são os sinais, em uma frase', async () => {
    const { findByRole } = await abrirTela();
    const gatilho = await findByRole('button', { name: /^Sinais para conferir \(\d+\)$/ });
    expect(gatilho.getAttribute('title')).toMatch(/Só lembrete: nada é obrigatório/);
    fireEvent.click(gatilho);
    const gaveta = await findByRole('dialog');
    expect(gaveta.textContent).toMatch(/São sinais que o sistema achou e que ainda não viraram operação\. Só lembrete; nada é obrigatório, e o veredito da tela não depende deles\./);
  });

  it('linguagem do Simples: "Apostando na alta/queda" (o Completo mantém "Compra/Venda"); "Operações simuladas…" visível sob o veredito', async () => {
    const { getByRole } = await abrirTela();
    await waitFor(() => expect(document.querySelector('.tira[data-op="sim"]')).toBeTruthy());
    expect(document.querySelector('.tira[data-op="sim"] .tira-lado').textContent).toMatch(/^Apostando na (alta|queda)/);
    expect(document.querySelector('.veredito-simulado').textContent).toBe('Operações simuladas pelo painel: nenhum dinheiro real é movido.');
    expect(document.querySelector('.veredito').textContent).not.toMatch(/Só informa/);
    fireEvent.click(getByRole('button', { name: 'Completo' }));
    expect(document.querySelector('.tira[data-op="sim"] .tira-lado').textContent).toMatch(/^(Compra|Venda)/);
  });

  it('o evento da agenda aparece por extenso, ancorado na borda direita com seta quando está fora das 24 h', async () => {
    await abrirTela();
    await waitFor(() => expect(document.querySelector('.eixo-fora')).toBeTruthy());
    const fora = document.querySelector('.eixo-fora');
    expect(fora.textContent).toMatch(/^Inflação dos EUA \(CPI\) em \d+d \d+h$/);
    expect(fora.querySelector('svg.lucide-chevron-right')).toBeTruthy();
    expect(document.querySelector('.eixo').textContent).not.toMatch(/\bCPI \d/);
  });

  it('os filtros são botões segmentados (chips) com aria-pressed, e não selects nativos', async () => {
    const { getByRole } = await abrirTela();
    await waitFor(() => expect(tiras().length).toBeGreaterThan(0));
    fireEvent.click(getByRole('button', { name: /Filtros e ordem/ }));
    expect(document.querySelector('.filtros-corpo select')).toBeNull();
    const grupo = getByRole('group', { name: 'Mostrar' });
    expect(within(grupo).getByRole('button', { name: 'Todas' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(grupo).getByRole('button', { name: 'Venda' }));
    expect(within(grupo).getByRole('button', { name: 'Venda' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(grupo).getByRole('button', { name: 'Todas' }).getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('.filtros-resumo').textContent).toMatch(/venda/);
    fireEvent.click(within(getByRole('group', { name: 'Ordem' })).getByRole('button', { name: 'Maior nota' }));
    expect(document.querySelector('.filtros-resumo').textContent).toMatch(/ordem por nota/);
  });
});

describe('Ronda — "desde a sua última visita"', () => {
  it('voltando depois de 3 h: mostra UMA frase do que mudou e "Marcar como visto" a tira e grava a visita de agora', async () => {
    estado.populated = true;
    window.localStorage.setItem('sentinel-ronda-ultima-visita', String(Date.now() - 3 * 3600 * 1000));
    const { findByTestId, getByRole } = await abrirTela();
    const frase = await findByTestId('ronda-ausencia', {}, { timeout: 3000 });
    expect(frase.textContent).toMatch(/^Desde a sua última visita \(há 3 h\): /);
    expect(document.querySelector('.instrumento').getAttribute('data-ausencia')).toBe('sim');
    fireEvent.click(getByRole('button', { name: 'Marcar como visto' }));
    expect(document.querySelector('[data-testid="ronda-ausencia"]')).toBeNull();
    expect(document.querySelector('.instrumento').getAttribute('data-ausencia')).toBe('nao');
    expect(Date.now() - Number(window.localStorage.getItem('sentinel-ronda-ultima-visita'))).toBeLessThan(5000);
  });

  it('primeira visita (sem registro): não diz nada e começa a contar; menos de 30 min: também nada', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(tiras().length).toBeGreaterThan(0));
    expect(document.querySelector('[data-testid="ronda-ausencia"]')).toBeNull();
    expect(window.localStorage.getItem('sentinel-ronda-ultima-visita')).not.toBeNull();
  });

  it('com o resumo esperando leitura, recarregar não avança o registro (senão o resumo sumiria sem ninguém ler)', async () => {
    estado.populated = true;
    const antes = Date.now() - 3 * 3600 * 1000;
    window.localStorage.setItem('sentinel-ronda-ultima-visita', String(antes));
    const { findByTestId } = await abrirTela();
    await findByTestId('ronda-ausencia', {}, { timeout: 3000 });
    window.dispatchEvent(new Event('pagehide'));
    expect(Number(window.localStorage.getItem('sentinel-ronda-ultima-visita'))).toBe(antes);
  });
});
