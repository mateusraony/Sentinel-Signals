// @vitest-environment jsdom
//
// A tira por moeda (v3.1): moeda sem operação com informação real, linha técnica do Completo em no máximo duas linhas
// (preço agora, distância até o stop, "melhor ponto" nunca menor que o resultado de agora) e "Mais números" no celular.
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Instrumento from './Instrumento';
import { escalaR } from './leitura';
import { montarFaixa } from './ronda';

vi.mock('@/hooks/useFundingRate', () => ({ useFundingRate: () => ({ fundingRate: 0.0001 }) }));

const AGORA = Date.UTC(2026, 11, 2, 15, 0, 0);
const H = 3600 * 1000;
const op = { id: 'o1', asset_id: 'a1', symbol: 'ETHUSDT', side: 'BUY', status: 'SIGNAL_CONFIRMED', entry_price: 100, initial_stop: 95, current_stop: 95, tp1: 107.5, tp2: 115, score: 80, mfe_r: 0.45, mae_r: -0.12, created_date: new Date(AGORA - 4 * H).toISOString() };
const sinal = (h, tipo = 'BUY') => ({ id: `s${h}`, asset_id: 'a2', symbol: 'ARBUSDT', source: 'range_filter', timeframe: '4h', signal_type: tipo, created_date: new Date(AGORA - h * H).toISOString() });
const linhaOp = { id: 'a1', simbolo: 'ETH', ativo: { id: 'a1', symbol: 'ETHUSDT' }, op, preco: 103, nota: 80, estados: [{ timeframe: '1h', rf_direction: 1 }, { timeframe: '4h', rf_direction: -1 }], urgencia: 1, sinal: null, fase: null };
const semOp = (id, s) => ({ id, simbolo: id.toUpperCase(), ativo: { id, symbol: `${id.toUpperCase()}USDT` }, op: null, preco: null, nota: null, estados: [], urgencia: 3, sinal: s, fase: null });

function desenha(lente, linhas) {
  const faixa = montarFaixa({ agoraMs: AGORA, sinais: [], operacoes: [op], eventos: [], ativos: [] });
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Instrumento linhas={linhas} faixa={faixa} agoraMs={AGORA} lente={lente} escala={escalaR([{ op, preco: 103 }])} atencao={new Map()} pendentes={[]} abertas={new Set()} onAlternar={() => {}} ausencia={null} variacoes={{ ETHUSDT: { available: true, pct: 2.17, tone: 'up' } }} onTudoSobre={() => {}} revisar={() => {}} revisando={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => { globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }; });
afterEach(cleanup);

describe('moeda sem operação: informação real, nada inventado', () => {
  it('diz o último aviso (lado e quando) ou "Sem aviso nas últimas 48 h"', () => {
    const { container } = desenha('simples', [linhaOp, semOp('arb', sinal(3)), semOp('link', null), semOp('sol', sinal(70, 'SELL'))]);
    const texto = (s) => container.querySelector(`.tira[data-simbolo="${s}"] .tira-livre`).textContent;
    expect(texto('ARB')).toBe('Último aviso: compra, há 3 h');
    expect(texto('LINK')).toBe('Sem aviso nas últimas 48 h');
    expect(texto('SOL')).toBe('Sem aviso nas últimas 48 h');
    expect(container.querySelector('.tira[data-simbolo="ETH"] .tira-livre')).toBeNull();
  });

  it('a tira mais baixa existe só para quem não tem operação (altura própria via data-op)', () => {
    const { container } = desenha('simples', [linhaOp, semOp('arb', sinal(3))]);
    expect(container.querySelector('.tira[data-simbolo="ARB"]').getAttribute('data-op')).toBe('nao');
    expect(container.querySelector('.tira[data-simbolo="ETH"]').getAttribute('data-op')).toBe('sim');
  });
});

describe('lente Completo: linha técnica', () => {
  it('no máximo duas linhas; a 1ª traz preço agora, distância até o stop e R; a 2ª, o resto; todo rótulo tem explicação (title)', () => {
    const { container } = desenha('completo', [linhaOp]);
    const tira = container.querySelector('.tira[data-simbolo="ETH"]');
    expect(tira.querySelectorAll('.tira-tecnico-lista').length).toBe(2);
    expect(tira.querySelector('.tira-tecnico-a').textContent).toBe('EntradaUS$ 100,00PreçoUS$ 103,00Até o stop7,8% do preçoEm R+0,60 RTP2US$ 115,00');
    const b = tira.querySelector('.tira-tecnico-b').textContent;
    for (const parte of ['Nota80/100', 'TP2US$ 115,00', 'Melhor ponto', 'Pior ponto', '24 h+2,17%', 'Tendência1H alta · 4H baixa', 'Funding+0,0100%']) expect(b).toContain(parte);
    for (const dt of tira.querySelectorAll('dt')) expect(dt.getAttribute('title'), dt.textContent).toBeTruthy();
  });

  it('Completo: depois do parcial da 1ª meta, o resultado diz que é o do restante e a coluna da 1ª meta mostra quanto já foi realizado (só com o dado real)', () => {
    const feita = { ...linhaOp, op: { ...op, tp1_hit: true, partial_percent: 50, current_stop: 101 } };
    const { container } = desenha('completo', [feita]);
    const tira = container.querySelector('.tira[data-simbolo="ETH"]');
    expect(tira.querySelector('.num-res .num-sub').textContent).toMatch(/no restante$/);
    expect(tira.querySelector('.num-tp1 .num-sub').textContent).toBe('TP1 feita · 50% realizado');
    // sem partial_percent no dado, não inventa o percentual
    const sem = { ...linhaOp, op: { ...op, tp1_hit: true, current_stop: 101 } };
    const { container: c2 } = desenha('completo', [sem]);
    expect(c2.querySelector('.num-tp1 .num-sub').textContent).toBe('TP1 feita');
  });

  it('o ● do preço sobe para uma linha de cima quando cobriria uma meta (e o tracinho da entrada desce quando a proteção está na entrada)', () => {
    // preço colado na 1ª meta (107,5)
    const colado = { ...linhaOp, preco: 107.4 };
    const { container } = desenha('simples', [colado]);
    expect(container.querySelector('.fio-agora').getAttribute('data-alto')).toBe('sim');
    cleanup();
    const longe = { ...linhaOp, preco: 102 };
    const { container: c2 } = desenha('simples', [longe]);
    expect(c2.querySelector('.fio-agora').getAttribute('data-alto')).toBe('nao');
    cleanup();
    const naEntrada = { ...linhaOp, op: { ...op, current_stop: 100 }, preco: 103 };
    const { container: c3 } = desenha('simples', [naEntrada]);
    expect(c3.querySelector('.fio-zero').getAttribute('data-baixo')).toBe('sim');
  });

  it('o melhor ponto nunca é menor que o resultado de agora (mfe_r gravado no scan: 0,45; resultado vivo: 0,60)', () => {
    const { container } = desenha('completo', [linhaOp]);
    const dd = (rot) => [...container.querySelectorAll('dt')].find((d) => d.textContent === rot).nextElementSibling.textContent;
    expect(dd('Em R')).toBe('+0,60 R');
    expect(dd('Melhor ponto')).toBe('+0,60 R');
    expect(dd('Pior ponto')).toBe('−0,12 R');
  });

  it('operação sem mfe_r/mae_r: a tela não desenha "melhor/pior ponto"', () => {
    const linha = { ...linhaOp, op: { ...op, mfe_r: undefined, mae_r: undefined } };
    const { container } = desenha('completo', [linha]);
    expect([...container.querySelectorAll('dt')].map((d) => d.textContent)).not.toContain('Melhor ponto');
    expect([...container.querySelectorAll('dt')].map((d) => d.textContent)).not.toContain('Pior ponto');
  });

  it('"Mais números" (celular) abre e fecha a 2ª linha com aria-expanded', () => {
    const { container } = desenha('completo', [linhaOp]);
    const tira = container.querySelector('.tira[data-simbolo="ETH"]');
    const botao = within(tira).getByRole('button', { name: 'Mais números' });
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(tira.getAttribute('data-mais')).toBe('nao');
    fireEvent.click(botao);
    expect(tira.getAttribute('data-mais')).toBe('sim');
    expect(within(tira).getByRole('button', { name: 'Menos números' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('no Simples a linha técnica fica escondida e sem "Mais números"', () => {
    const { container } = desenha('simples', [linhaOp]);
    const tec = container.querySelector('.tira[data-simbolo="ETH"] .tira-tecnico');
    expect(tec.getAttribute('data-visivel')).toBe('nao');
    expect(tec.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('o eixo: rótulos longe da linha do agora', () => {
  it('um rótulo a menos de 28 px do ponteiro é empurrado para fora da linha (nunca em cima dela)', () => {
    // 6 h para frente em um eixo de 560 px: 70 px do ponteiro (sem empurrão); 00h a 1,4 h (~16 px) tem empurrão
    const { container } = desenha('simples', [linhaOp]);
    const perto = [...container.querySelectorAll('.eixo-tick')].filter((t) => t.getAttribute('data-perto') !== 'nao');
    for (const t of perto) {
      const dx = parseFloat(t.style.getPropertyValue('--desloca'));
      expect(Number.isFinite(dx)).toBe(true);
    }
    for (const t of container.querySelectorAll('.eixo-tick:not([data-perto="esq"]):not([data-perto="dir"])')) expect(t.getAttribute('data-perto')).toBe('nao');
  });
});
