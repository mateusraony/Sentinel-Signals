/**
 * @vitest-environment jsdom
 *
 * Smoke test da tela "Ronda" (rota /dashboard-novo), no mesmo estilo de `pagesSmoke.test.jsx`: duas variantes (dados vazios e
 * dados presentes), falha explícita em erro de console, e algumas asserções de conteúdo sobre as regras da tela
 * (contagem nunca "0" enquanto carrega, linha da tabela com aria-expanded, lente Simples/Completo, gavetas, capítulos, tema por atributo e o
 * ORÇAMENTO DE SIMPLICIDADE da v4: sem eixo, sem legenda, sem símbolos, frases curtas).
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
const estado = vi.hoisted(() => ({ populated: false, cpiEmMs: 30 * 3600000 }));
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
        { id: 'CPI-x', kind: 'CPI', status: 'oficial', startsAtUtc: new Date(Date.now() + estado.cpiEmMs).toISOString(), startMs: Date.now() + estado.cpiEmMs },
        { id: 'NFP-y', kind: 'NFP', status: 'a_confirmar', startsAtUtc: new Date(em(80)).toISOString(), startMs: em(80) },
      ],
    };
  },
}));

let erros;
let spyErro;

beforeEach(() => {
  estado.cpiEmMs = 30 * 3600000;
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
const linhasOp = () => [...document.querySelectorAll('tr.op')];
const linhasOutra = () => [...document.querySelectorAll('tr.outra')];
const botaoDaLinha = (tr) => tr.querySelector('.linha-botao');
const abrirFiltros = (getByRole) => fireEvent.click(getByRole('button', { name: /Buscar e filtrar/ }));

describe.each([['simples'], ['completo']])('Ronda — a tela inteira nas duas lentes (%s)', (lente) => {
  beforeEach(() => { estado.populated = true; window.localStorage.setItem('sentinel-ronda-lente', lente); });

  it('renderiza com dados sem erro de console e a lente fica marcada', async () => {
    const { findByRole, getByRole } = await abrirTela();
    expect(await findByRole('heading', { level: 1, name: 'Início' })).toBeTruthy();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    expect(raiz().getAttribute('data-lente')).toBe(lente);
    expect(getByRole('button', { name: lente === 'simples' ? 'Simples' : 'Completo' }).getAttribute('aria-pressed')).toBe('true');
    expect(relevantes(), `logou erro:\n${relevantes().join('\n---\n')}`).toEqual([]);
  });

  it('a tabela de operações usa o vocabulário da lente; o Completo é a MESMA tabela com mais colunas (e a carteira em R só nele)', async () => {
    await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const cab = [...document.querySelectorAll('.tabela[data-tipo="operacoes"] thead th')].map((th) => th.textContent);
    if (lente === 'simples') {
      expect(cab).toEqual(['Moeda', 'Resultado', 'Proteção', 'Alvo', 'Aberta há']);
    } else {
      expect(cab.slice(0, 5)).toEqual(['Moeda', 'Resultado', 'Stop (proteção)', 'TP1 (1º alvo)', 'Aberta há']);
      expect(cab.slice(5)).toEqual(['Entrada', 'Preço', 'Até o stop', 'Em R', 'TP2', 'Nota', 'Melhor ponto', 'Pior ponto', '24 h', 'Tendência 1H · 4H · 1D', 'Funding']);
      expect(document.querySelector('.tabela[data-tipo="operacoes"] .tabela-rolagem').getAttribute('role')).toBe('region'); // rolagem horizontal interna, com nome
    }
    expect(document.querySelectorAll('.tabela thead th[scope="col"]').length).toBeGreaterThan(0);
    await waitFor(() => expect(Boolean(document.querySelector('[data-testid="ronda-carteira"]'))).toBe(lente === 'completo'));
  });
});

describe('Ronda — conteúdo (v5: 4 blocos — veredito, operações abertas, moedas vigiadas, próximo evento — e 2 capítulos)', () => {
  it('com dados: veredito, "Operações abertas", a linha do próximo evento, "Moedas vigiadas" e os capítulos recolhidos, NESTA ordem', async () => {
    estado.populated = true;
    const { getByRole } = await abrirTela();
    await veredictoPronto();
    expect(getByRole('region', { name: 'Veredito da ronda' })).toBeTruthy();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const ordem = ['.veredito', '#ronda-t-ops', '[data-testid="ronda-proximo-evento"]', '#ronda-t-outras', '.capitulos'].map((q) => document.querySelector(q));
    ordem.forEach((el, i) => expect(el, String(i)).toBeTruthy());
    for (let i = 1; i < ordem.length; i += 1) expect(ordem[i - 1].compareDocumentPosition(ordem[i]) & Node.DOCUMENT_POSITION_FOLLOWING, `ordem ${i}`).toBeTruthy();
    expect(document.querySelector('#ronda-t-ops').textContent).toMatch(/^Operações abertas \(\d+\)$/);
    expect(document.querySelector('#ronda-t-outras')?.textContent ?? 'Moedas vigiadas (0)').toMatch(/^Moedas vigiadas \(\d+\)$/);
    for (const nome of ['Mais análises', 'Como o sistema enxerga']) {
      const botao = within(document.querySelector('.capitulos')).getAllByRole('button').find((b) => b.textContent.startsWith(nome));
      expect(botao, nome).toBeTruthy();
      expect(botao.getAttribute('aria-expanded')).toBe('false');
      expect(botao.textContent.length).toBeGreaterThan(nome.length + 3);
    }
    expect(document.querySelectorAll('.capitulo').length).toBe(2);
    expect(document.querySelector('.capitulos').textContent).not.toMatch(/\b[123]\.\s/);
  });

  it('ORÇAMENTO DE SIMPLICIDADE (Simples): nenhum eixo, ponteiro, legenda, Fio ou marca; só ícones de moeda e setas; nenhuma frase da lista com mais de 12 palavras', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    for (const q of ['.eixo', '.ponteiro', '.instrumento', '.tira', '.fio', '.legenda', '.legenda-curta', '.marca', '[class*="tira-"]', '.eixo-ticks']) {
      expect(document.querySelector(q), q).toBeNull();
    }
    expect(document.body.textContent).not.toMatch(/Legenda completa|O que já aconteceu|Você saiu às|perde.*entrada.*ganha/);
    // só 5 tipos de coisa na lista: veredito, seção de operações, seção de outras moedas, linha de evento, capítulos (a frase de ausência só existe quando há ausência)
    const filhos = [...document.querySelector('.pagina').children].map((e) => e.className.split(' ')[0]);
    expect(filhos.filter((c) => !['cabeca', 'ronda-legado', 'rodape'].includes(c))).toEqual(['veredito', 'lista', 'capitulos']);
    const secoes = [...document.querySelector('.lista').children].map((e) => e.tagName.toLowerCase() + (e.getAttribute('data-testid') ? ':evento' : ''));
    expect(secoes).toEqual(['section', 'button:evento', 'section']);
    // frases curtas na lista (as células de texto das duas tabelas)
    const frases = [...document.querySelectorAll('.tabela td .sub, .tabela td .v-texto, .tabela .m-lado, .tabela .m-selo')].map((e) => e.textContent.trim());
    expect(frases.length).toBeGreaterThan(2);
    for (const f of frases) expect(f.split(/\s+/).length, f).toBeLessThanOrEqual(12);
  });

  it('a lista fala em números, não em símbolos: nada na linha fechada usa triângulo, losango, bola ou prumo (só o ícone da moeda, a seta de abrir e o selo de atenção)', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const svgs = [...document.querySelectorAll('.tabela svg')];
    for (const svg of svgs) {
      const ok = svg.classList.contains('linha-seta') || svg.classList.contains('lucide-circle-alert') || svg.closest('img, [data-token-icon]') || svg.getAttribute('data-icone-moeda') !== null || svg.closest('.m-nome') || svg.parentElement?.className?.toString().includes('token') || svg.closest('.linha-botao');
      expect(ok, svg.outerHTML.slice(0, 120)).toBeTruthy();
    }
  });

  it('o que foi CORTADO não existe: contadores grandes, coluna da direita, "Ver os números", "Abrir tudo/Fechar tudo", "Detalhes técnicos/Mais detalhes" na linha', async () => {
    estado.populated = true;
    const { queryByRole } = await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    expect(document.querySelector('.ronda-contadores, .ronda-contador, .ronda-lateral-area')).toBeNull();
    for (const nome of [/Ver os números/, /Abrir tudo/, /Fechar tudo/, /Detalhes técnicos/, /Mais detalhes/]) expect(queryByRole('button', { name: nome }), String(nome)).toBeNull();
    fireEvent.click(botaoDaLinha(linhasOp()[0]));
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
    abrirFiltros(getByRole);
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

  it('a contagem nunca mostra "0" enquanto carrega: "Operações abertas (—)", "Outras moedas" ainda não existe, "Lembretes (—)" e o veredito não afirma nada', async () => {
    estado.populated = true;
    const { getByRole } = await abrirTela();
    // Logo após montar, as consultas ainda não responderam.
    expect(document.body.textContent).toMatch(/Conferindo a ronda/);
    expect(getByRole('heading', { level: 2, name: /Operações abertas/ }).textContent).toMatch(/\(—\)/);
    expect(document.querySelector('#ronda-t-outras')).toBeNull();
    expect(getByRole('button', { name: /Lembretes/ }).getAttribute('aria-label')).toBe('Lembretes (—)');
    expect(document.querySelector('.veredito-apoio').textContent).toBe('—');
    expect(document.querySelector('[data-testid="ronda-carteira"]')).toBeNull();
    expect(document.querySelector('.capitulo-resumo').textContent).toBe('—');
    expect(document.querySelector('[data-testid="ronda-proximo-evento"]').textContent).toMatch(/Próximo evento importante:\s*—/);
  });

  it('com dados: o botão "Lembretes (N)" abre a gaveta com "Marcar como visto" e "Ignorar"', async () => {
    estado.populated = true;
    const { findByRole } = await abrirTela();
    const botao = await findByRole('button', { name: /^Lembretes \(\d+\)$/ });
    fireEvent.click(botao);
    const gaveta = await findByRole('dialog');
    expect(within(gaveta).getAllByRole('button', { name: 'Marcar como visto' }).length).toBeGreaterThan(0);
    expect(within(gaveta).getAllByRole('button', { name: 'Ignorar' }).length).toBeGreaterThan(0);
    expect(within(gaveta).getByText(/Lembretes do sistema: avisos que ainda não viraram operação\. Não exigem ação\./)).toBeTruthy();
    expect(within(gaveta).getByRole('link', { name: 'Abrir Verificação' }).getAttribute('href')).toBe('/verification');
  });

  it('a linha abre (aria-expanded, por clique na linha ou no nome) com UM botão de detalhe, "Tudo sobre X", que abre a gaveta do terceiro nível', async () => {
    estado.populated = true;
    const { findByRole, getAllByRole } = await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const tr = linhasOp()[0];
    const botao = botaoDaLinha(tr);
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    const detalhe = document.getElementById(botao.getAttribute('aria-controls'));
    expect(detalhe.hidden).toBe(true);
    fireEvent.click(tr.querySelector('.c-res')); // clicar em qualquer ponto da linha abre
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(detalhe.hidden).toBe(false);
    expect(detalhe.textContent).toMatch(/Onde encerra com perda/);
    expect(detalhe.textContent).toMatch(/Onde realiza lucro/);
    fireEvent.click(botao); // o botão do nome fecha (sem abrir e fechar de novo pelo clique da linha)
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(botao);
    const tudo = within(detalhe).getAllByRole('button', { name: /^Tudo sobre / });
    expect(tudo).toHaveLength(1);
    fireEvent.click(tudo[0]);
    const gaveta = await findByRole('dialog');
    expect(within(gaveta).getByRole('heading', { name: /^Tudo sobre / })).toBeTruthy();
    expect(gaveta.textContent).toMatch(/Em palavras simples/);
    expect(gaveta.textContent).toMatch(/Os números/);
    expect(gaveta.textContent).toMatch(/Leitura do mercado/);
    expect(getAllByRole('button', { name: /Painel técnico/ }).length).toBe(1);
    expect(gaveta.textContent).not.toMatch(/Resultado em R/); // Simples: o R só na lente Completa
  });

  it('no Completo a gaveta "Tudo sobre" mostra o R com a explicação', async () => {
    estado.populated = true;
    window.localStorage.setItem('sentinel-ronda-lente', 'completo');
    const { findByRole } = await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const tr = linhasOp()[0];
    fireEvent.click(botaoDaLinha(tr));
    const detalhe = document.getElementById(botaoDaLinha(tr).getAttribute('aria-controls'));
    fireEvent.click(within(detalhe).getByRole('button', { name: /^Tudo sobre / }));
    const gaveta = await findByRole('dialog');
    expect(gaveta.textContent).toMatch(/Resultado em R/);
    expect(gaveta.textContent).toMatch(/quantas vezes o risco inicial/);
  });

  it('exceção: a moeda com dado atrasado vira "Atenção" na linha (selo com palavra) e o veredito concorda; "Nada a fazer" não se repete nas linhas', async () => {
    estado.populated = true;
    const { findByText } = await abrirTela();
    expect(await findByText(/^Atenção: os dados de \d+ moedas? estão? atrasados/)).toBeTruthy();
    await waitFor(() => expect(document.querySelector('tr[data-atencao="sim"] .m-selo')).toBeTruthy());
    const selo = document.querySelector('.m-selo');
    expect(selo.textContent).toMatch(/^Atenção: /);
    expect(selo.querySelector('svg')).toBeTruthy();
    expect(document.querySelector('.lista').textContent).not.toMatch(/Nada a fazer/);
  });

  it('vazio: mostra o estado vazio, não existem "Marcar como visto" na tela e nada diz 0 sem saber; "Comparar" continua no menu "Opções"', async () => {
    estado.populated = false;
    const { findByText, queryByRole, getByRole } = await abrirTela();
    expect(await findByText(/Nenhuma moeda monitorada/)).toBeTruthy();
    expect(queryByRole('button', { name: 'Marcar como visto' })).toBeNull();
    expect(queryByRole('button', { name: /Escanear agora/ })).toBeNull();
    expect(document.querySelector('#ronda-t-outras')).toBeNull();
    fireEvent.click(getByRole('button', { name: /Opções da tela/ }));
    expect(getByRole('button', { name: /Comparar moedas/ })).toBeTruthy();
  });

  it('a linha FECHADA de operação aberta já mostra resultado, proteção, alvo e há quanto tempo (sem clicar), cada coluna com palavra no rótulo', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const tr = linhasOp()[0];
    expect(tr.getAttribute('data-aberta')).toBe('nao');
    for (const classe of ['.c-res', '.c-prot', '.c-alvo', '.c-tempo']) expect(tr.querySelector(classe), classe).toBeTruthy();
    expect(tr.querySelector('.c-res .v-grande').textContent).toMatch(/^[+−–-]?\d+,\d{2}%$|^—$/);
    expect(tr.querySelector('.c-res .sub').textContent).toMatch(/ganhando|perdendo|zero a zero|sem cotação/);
    expect(tr.querySelector('.c-prot .v').textContent).toMatch(/^US\$ /);
    expect(tr.querySelector('.c-prot .sub').textContent).toMatch(/limita a perda|já trava lucro|na entrada, sem perda/);
    expect(tr.querySelector('.c-alvo .sub').textContent).toMatch(/ainda não chegou|1ª meta atingida|ainda não saiu|TP1 feita/);
    expect(tr.querySelector('.c-moeda .m-lado').textContent).toMatch(/^Aposta na (alta|queda)$/);
  });

  it('sem outras moedas (só há a moeda com operação), a seção diz isso em uma frase em vez de uma tabela vazia', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(document.querySelector('#ronda-t-outras')).toBeTruthy());
    expect(document.querySelector('#ronda-t-outras').textContent).toMatch(/\(0\)|\(—\)/);
    expect(document.querySelector('.tabela[data-tipo="outras"]')).toBeNull();
    expect(document.querySelector('.lista').textContent).toMatch(/Todas as moedas vigiadas têm operação aberta\./);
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
    fireEvent.keyDown(getByRole('button', { name: 'Escuro' }), { key: 'Escape' });
    expect(gatilho.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(gatilho);
  });

  it('os capítulos abrem com aria-expanded e montam o conteúdo só na primeira abertura', async () => {
    estado.populated = true;
    await abrirTela();
    await veredictoPronto();
    const capitulo = document.querySelectorAll('.capitulo')[0];
    const botao = capitulo.querySelector('.capitulo-botao');
    expect(capitulo.querySelector('.parte')).toBeNull();
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(capitulo.querySelector('.parte')).toBeTruthy();
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(capitulo.querySelector('.parte')).toBeTruthy(); // continua montado, só escondido
  });

  it('a linha "Próximo evento importante" mostra o evento por extenso e, ao clicar, abre "Mais análises" e leva o foco à agenda completa', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(document.querySelector('[data-testid="ronda-proximo-evento"] strong')).toBeTruthy());
    const linha = document.querySelector('[data-testid="ronda-proximo-evento"]');
    expect(linha.textContent).toMatch(/^Próximo evento importante: Inflação dos EUA \(CPI\) em \d+d \d+h$/);
    expect(linha.getAttribute('data-modo')).toBe('normal');
    const mais = document.getElementById('ronda-cap-mais');
    expect(mais.querySelector('.capitulo-botao').getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(linha);
    expect(mais.querySelector('.capitulo-botao').getAttribute('aria-expanded')).toBe('true');
    expect(linha.getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(document.activeElement?.id).toBe('ronda-agenda'));
    expect(document.getElementById('ronda-agenda').textContent).toMatch(/Agenda dos EUA/);
  });

  describe('a linha do evento sobe de destaque perto do horário (relógio mockado)', () => {
    const AGORA_FIXO = Date.UTC(2026, 11, 3, 12, 0, 0);
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(AGORA_FIXO); estado.populated = true; });
    afterEach(() => { vi.useRealTimers(); });
    const linhaDoEvento = async () => {
      await abrirTela();
      await waitFor(() => expect(document.querySelector('[data-testid="ronda-proximo-evento"] strong')).toBeTruthy());
      return document.querySelector('[data-testid="ronda-proximo-evento"]');
    };

    it('mais de 2 h antes: aparência normal ("Próximo evento importante")', async () => {
      estado.cpiEmMs = 5 * 3600000;
      const linha = await linhaDoEvento();
      expect(linha.getAttribute('data-modo')).toBe('normal');
      expect(linha.textContent).toMatch(/^Próximo evento importante: Inflação dos EUA \(CPI\) em 5h$/);
    });
    it('menos de 2 h antes: destaque, com a palavra "Evento em breve" e "em 1h 20min"', async () => {
      estado.cpiEmMs = 80 * 60000;
      const linha = await linhaDoEvento();
      expect(linha.getAttribute('data-modo')).toBe('iminente');
      expect(linha.textContent).toMatch(/^Evento em breve: Inflação dos EUA \(CPI\) em 1h 20min$/);
    });
    it('durante a janela do evento (saiu há 10 min): destaque, "Evento agora"', async () => {
      estado.cpiEmMs = -10 * 60000;
      const linha = await linhaDoEvento();
      expect(linha.getAttribute('data-modo')).toBe('durante');
      expect(linha.textContent).toMatch(/^Evento agora: Inflação dos EUA \(CPI\) saiu há 10 min$/);
    });
  });

  it('o que repete outras abas saiu do corpo e virou link claro: Trades, Alertas, Ativos; nada de "encerradas" nem "Histórico de avisos" à vista', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const href = (nome) => [...document.querySelectorAll('.lista a')].find((a) => a.textContent.trim() === nome)?.getAttribute('href');
    expect(href('Ver tudo em Trades')).toBe('/trades');
    expect(href('Ver todos os avisos')).toBe('/alerts');
    expect(href('Gerenciar em Ativos')).toBe('/assets');
    expect(document.querySelector('.pagina').textContent).not.toMatch(/Operações encerradas nas últimas|Histórico de avisos|O que aconteceu|O que vem/);
    expect(document.querySelector('.encerradas')).toBeNull();
  });

  it('"Mais análises" guarda o que só existe no Dashboard (agenda, desempenho, análise preditiva) e resume em uma linha com números vivos', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const mais = document.getElementById('ronda-cap-mais');
    expect(mais.querySelector('.capitulo-resumo').textContent).toMatch(/\d+ encerradas?, .*; próximo evento: CPI em \d+d \d+h/);
    fireEvent.click(mais.querySelector('.capitulo-botao'));
    for (const nome of ['Agenda dos EUA e últimas divulgações', 'Desempenho', 'Análise preditiva']) {
      expect(within(mais).getByRole('region', { name: nome }), nome).toBeTruthy();
    }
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

  it('o "Tela atualizada às hh:mm" é texto fixo no cabeçalho da tela (não flutua)', async () => {
    estado.populated = true;
    await abrirTela();
    const t = document.querySelector('[data-testid="ronda-atualizado"]');
    expect(t.closest('header')).toBeTruthy();
    expect(t.textContent).toMatch(/^(Aguardando dados|Tela atualizada )/);
  });
});

describe('Ronda v4 — topo, linguagem e filtros', () => {
  beforeEach(() => { estado.populated = true; });

  it('o cabeçalho tem hierarquia: sem rótulo "Lente" e sem selo "V"; o seletor tem nome claro; "Lembretes" é o botão de peso médio; Opções é só o ícone', async () => {
    const { getByRole, findByRole } = await abrirTela();
    const cab = document.querySelector('.cabeca');
    expect(cab.textContent).not.toMatch(/\bLente\b/);
    expect(cab.querySelector('kbd')).toBeNull();
    expect(getByRole('group', { name: /Escolher a lente da tela: Simples .* Completo .* tecla V/ })).toBeTruthy();
    expect(await findByRole('button', { name: /^Lembretes \(\d+\)$/ })).toBeTruthy();
    const opc = getByRole('button', { name: /Opções da tela/ });
    expect(opc.textContent.trim()).toBe('');
    fireEvent.click(opc);
    expect(document.querySelector('.menu-dica').textContent).toMatch(/tecla V/);
  });

  it('a gaveta dos lembretes explica o que são, em uma frase', async () => {
    const { findByRole } = await abrirTela();
    const gatilho = await findByRole('button', { name: /^Lembretes \(\d+\)$/ });
    expect(gatilho.getAttribute('title')).toMatch(/Lembretes do sistema: avisos que ainda não viraram operação\. Não exigem ação\./);
    fireEvent.click(gatilho);
    const gaveta = await findByRole('dialog');
    expect(gaveta.textContent).toMatch(/Lembretes do sistema: avisos que ainda não viraram operação\. Não exigem ação\./);
    expect(document.body.textContent).not.toMatch(/Sinais para conferir/);
  });

  it('linguagem: Simples diz "Aposta na alta/queda", o Completo "Compra/Venda"; a linha "Operações simuladas…" + último scan fica sob o veredito, numa frase só', async () => {
    const { getByRole } = await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    expect(document.querySelector('tr.op .m-lado').textContent).toMatch(/^Aposta na (alta|queda)$/);
    const simulado = document.querySelector('.veredito-simulado').textContent;
    expect(simulado).toMatch(/^Operações simuladas: nenhum dinheiro real é movido( · .+)?$/);
    expect(document.querySelector('.veredito').textContent).not.toMatch(/Só informa/);
    fireEvent.click(getByRole('button', { name: 'Completo' }));
    expect(document.querySelector('tr.op .m-lado').textContent).toMatch(/^(Compra|Venda)$/);
  });

  it('os filtros ficam atrás de "Buscar e filtrar" e são botões segmentados (chips) com aria-pressed, e não selects nativos', async () => {
    const { getByRole } = await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    expect(document.getElementById('ronda-filtros-corpo').hidden).toBe(true);
    abrirFiltros(getByRole);
    expect(document.getElementById('ronda-filtros-corpo').hidden).toBe(false);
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

  it('no Completo, no celular a linha ganha "Mais números" recolhido por padrão (o mesmo HTML; o CSS decide onde aparece)', async () => {
    window.localStorage.setItem('sentinel-ronda-lente', 'completo');
    await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
    const tr = linhasOp()[0];
    expect(tr.getAttribute('data-mais')).toBe('nao');
    const mais = within(tr).getByRole('button', { name: 'Mais números' });
    expect(mais.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(mais);
    expect(tr.getAttribute('data-mais')).toBe('sim');
    expect(within(tr).getByRole('button', { name: 'Menos números' })).toBeTruthy();
    // as colunas extras existem como células alinhadas (e não como linhas soltas de microdados)
    expect(tr.querySelectorAll('td.c-extra').length).toBe(11);
    expect(tr.querySelector('td[data-rotulo="Em R"]').textContent).toMatch(/R$|^—$/);
  });
});

describe('Ronda — "desde a sua última visita"', () => {
  it('voltando depois de 3 h: mostra UMA linha do que mudou, ACIMA de "Operações abertas", e "Marcar como visto" a tira e grava a visita de agora', async () => {
    estado.populated = true;
    window.localStorage.setItem('sentinel-ronda-ultima-visita', String(Date.now() - 3 * 3600 * 1000));
    const { findByTestId, getByRole } = await abrirTela();
    const frase = await findByTestId('ronda-ausencia', {}, { timeout: 3000 });
    expect(frase.textContent).toMatch(/^Desde a sua última visita \(há 3 h\): /);
    expect(frase.compareDocumentPosition(document.querySelector('#ronda-t-ops')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('.eixo, .eixo-ausencia-rotulo')).toBeNull(); // o eixo não existe mais
    fireEvent.click(getByRole('button', { name: 'Marcar como visto' }));
    expect(document.querySelector('[data-testid="ronda-ausencia"]')).toBeNull();
    expect(Date.now() - Number(window.localStorage.getItem('sentinel-ronda-ultima-visita'))).toBeLessThan(5000);
  });

  it('primeira visita (sem registro): não diz nada e começa a contar; menos de 30 min: também nada', async () => {
    estado.populated = true;
    await abrirTela();
    await waitFor(() => expect(linhasOp().length).toBeGreaterThan(0));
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
