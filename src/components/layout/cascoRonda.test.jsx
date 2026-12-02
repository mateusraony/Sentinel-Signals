// @vitest-environment jsdom
//
// O casco do app muda SÓ na tela Ronda (`/dashboard-novo`). Este teste prova as duas metades da regra:
//  1. na Ronda: menu com rótulos, sem faixa de preços, sem chip flutuante de "Atualizado", sem botão flutuante de depuração, espaço de 76 px;
//  2. em QUALQUER outra rota: o casco é exatamente o de antes (a mesma classe de espaçamento, a faixa, o chip, o botão e o menu só de ícones).
// (Prova visual por pixel: ver docs/registro-de-testes.md, teste de casco da Ronda v3.)
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { emRonda, ROTA_RONDA, EVENTO_ABRIR_DEPURACAO } from './cascoRonda';

vi.mock('./TopBar', () => ({ default: () => <div data-stub="topbar" /> }));
vi.mock('./TickerBar', () => ({ default: () => <div data-stub="ticker" /> }));
vi.mock('./DbQuotaBanner', () => ({ default: () => null }));
vi.mock('./LastUpdateChip', () => ({ default: () => <div data-stub="chip" /> }));
vi.mock('./DataHealthChip', () => ({ default: () => null }));
vi.mock('@/hooks/useAutoScan', () => ({ useAutoScan: () => {} }));
vi.mock('@/hooks/useAllMonitoredAssets', () => ({ useAllMonitoredAssets: () => ({ data: [], isLoading: false, isError: false }) }));
vi.mock('@/components/ui/use-toast', () => ({ toast: () => {} }));
vi.mock('@/api/entities', () => ({ backend: { entities: { SystemLog: { list: async () => [], delete: async () => {}, deleteMany: async () => {} } } } }));
vi.mock('@tanstack/react-query', async (importar) => {
  const real = await importar();
  return { ...real, useQueryClient: () => ({}), useQuery: () => ({ data: [] }), useMutation: () => ({ mutate: () => {} }) };
});

afterEach(cleanup);

async function renderEm(rota) {
  window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const { default: AppLayout } = await import('./AppLayout.jsx');
  return render(
    <TooltipProvider>
      <MemoryRouter initialEntries={[rota]}>
        <Routes><Route element={<AppLayout />}><Route path="*" element={<p>conteúdo</p>} /></Route></Routes>
      </MemoryRouter>
    </TooltipProvider>,
  );
}

describe('casco por rota: emRonda', () => {
  it('só a rota exata /dashboard-novo conta', () => {
    expect(ROTA_RONDA).toBe('/dashboard-novo');
    expect(emRonda('/dashboard-novo')).toBe(true);
    for (const p of ['/', '/trades', '/history', '/assets', '/alerts', '/verification', '/logs', '/settings', '/dashboard-novo/x', '/dashboard', '', undefined, null]) expect(emRonda(p), String(p)).toBe(false);
  });
});

describe('casco por rota: AppLayout', () => {
  it('na Ronda: espaço de 76 px, sem faixa de preços, sem chip flutuante e com o marcador de rota', async () => {
    const { container } = await renderEm('/dashboard-novo');
    expect(container.querySelector('[data-rota="inicio"]')).toBeTruthy();
    expect(container.querySelector('[data-stub="ticker"]')).toBeNull();
    expect(container.querySelector('[data-stub="chip"]')).toBeNull();
    expect(container.querySelector('.md\\:pl-\\[76px\\]')).toBeTruthy();
    expect(container.querySelector('button[aria-label="Debug Log"]')).toBeNull();
  });

  it.each(['/', '/trades', '/history', '/assets', '/alerts', '/verification', '/logs', '/settings'])('em %s: o casco é o de antes (faixa, chip, botão de depuração, espaço de 56 px e nenhum marcador de rota)', async (rota) => {
    const { container } = await renderEm(rota);
    expect(container.querySelector('[data-rota]')).toBeNull();
    expect(container.querySelector('[data-stub="ticker"]')).toBeTruthy();
    expect(container.querySelector('[data-stub="chip"]')).toBeTruthy();
    expect(container.querySelector('.md\\:pl-14')).toBeTruthy();
    expect(container.querySelector('.md\\:pl-\\[76px\\]')).toBeNull();
    expect(container.querySelector('button[aria-label="Debug Log"]')).toBeTruthy();
  });
});

describe('casco por rota: menu lateral e barra de baixo', () => {
  const rotulosVisiveis = (container) => [...container.querySelectorAll('aside a, nav a')].filter((a) => a.querySelector('span.text-\\[11px\\]')).length;

  it('na Ronda: faixa de 76 px e o NOME de cada tela escrito sob o ícone (menu lateral e barra de baixo)', async () => {
    const { container } = await renderEm('/dashboard-novo');
    const aside = container.querySelector('aside');
    expect(aside.className).toMatch(/w-\[76px\]/);
    expect(aside.className).not.toMatch(/\bw-14\b/);
    expect(aside.querySelectorAll('a span.text-\\[11px\\]').length).toBe(12);
    expect(aside.querySelector('a[href="/trades"]').textContent).toBe('Trades');
    const barra = container.querySelector('nav.md\\:hidden');
    expect(barra.querySelectorAll('a span.text-\\[11px\\]').length).toBe(5);
    expect(barra.textContent).toMatch(/Mais/);
    // a barra de baixo é OPACA na Ronda (o texto da página não vaza por baixo dela)
    expect(barra.style.background).toBe('rgb(24, 23, 21)');
    expect(barra.style.borderTop).toMatch(/0\.22/);
    // a barra de baixo é OPACA na Ronda (o texto da página não vaza por baixo dela)
    expect(barra.style.background).toBe('rgb(24, 23, 21)');
    expect(barra.style.borderTop).toMatch(/0\.22/);
    expect(rotulosVisiveis(container)).toBeGreaterThan(0);
  });

  it('nas outras rotas: só ícones, 56 px, sem nenhum rótulo escrito (idêntico ao de antes)', async () => {
    const { container } = await renderEm('/trades');
    const aside = container.querySelector('aside');
    expect(aside.className).toMatch(/\bw-14\b/);
    expect(aside.className).not.toMatch(/w-\[76px\]/);
    expect(container.querySelectorAll('span.text-\\[11px\\]').length).toBe(0);
    expect(container.querySelector('nav.md\\:hidden').textContent).toBe('');
    // nas outras rotas a barra continua translúcida, como antes
    expect(container.querySelector('nav.md\\:hidden').style.background).toMatch(/0\.92/);
    // nas outras rotas a barra continua translúcida, como antes
    expect(container.querySelector('nav.md\\:hidden').style.background).toMatch(/0\.92/);
  });
});

describe('casco por rota: botão de depuração', () => {
  it('o painel abre pelo evento "app-open-debug-log" (o link "Reportar problema" da Ronda), mesmo com o botão flutuante escondido', async () => {
    const { default: DebugLogButton } = await import('./DebugLogButton.jsx');
    const { container, findByText } = render(<TooltipProvider><DebugLogButton ocultarBotao /></TooltipProvider>);
    expect(container.querySelector('button[aria-label="Debug Log"]')).toBeNull();
    window.dispatchEvent(new Event(EVENTO_ABRIR_DEPURACAO));
    expect(await findByText('Debug Log')).toBeTruthy();
  });

  it('por padrão (todas as outras telas) o botão flutuante continua lá', async () => {
    const { default: DebugLogButton } = await import('./DebugLogButton.jsx');
    const { container } = render(<TooltipProvider><DebugLogButton /></TooltipProvider>);
    expect(container.querySelector('button[aria-label="Debug Log"]')).toBeTruthy();
  });
});
