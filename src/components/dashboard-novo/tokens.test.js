import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/**
 * Contraste (WCAG 2.1 AA) MEDIDO, não suposto: o teste lê `tokens.css`, monta a paleta de cada tema e calcula a razão de
 * contraste. Se alguém trocar uma cor e piorar a leitura, o teste falha dizendo qual par e quanto deu.
 *  - texto normal >= 4,5:1;
 *  - elementos de interface (bordas de botão/campo) e ícones de sinal >= 3:1.
 */
const dir = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(dir, 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function bloco(seletor) {
  const i = css.indexOf(seletor);
  if (i === -1) throw new Error(`bloco ${seletor} não encontrado em tokens.css`);
  const ini = css.indexOf('{', i);
  const fim = css.indexOf('}', ini);
  return css.slice(ini + 1, fim);
}
function variaveis(texto) {
  const out = {};
  for (const m of texto.matchAll(/--(r-[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2];
  return out;
}

const grafite = variaveis(bloco(".ronda,\n.ronda[data-tema='grafite']"));
const TEMAS = {
  grafite,
  claro: { ...grafite, ...variaveis(bloco(".ronda[data-tema='claro']")) },
  escuro: { ...grafite, ...variaveis(bloco(".ronda[data-tema='escuro']")) },
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const SUPERFICIES = ['r-fundo', 'r-superficie', 'r-superficie-alta', 'r-faixa-passado'];
const SINAIS = ['r-compra', 'r-venda', 'r-atencao', 'r-info'];

describe('contraste dos tokens da Ronda (WCAG AA)', () => {
  it('a razão de contraste calculada bate com valores conhecidos', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contraste('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
  });

  for (const [tema, t] of Object.entries(TEMAS)) {
    describe(`tema ${tema}`, () => {
      it('define todos os tokens de cor esperados', () => {
        for (const k of ['r-fundo', 'r-superficie', 'r-superficie-alta', 'r-faixa-passado', 'r-texto', 'r-texto-suave', 'r-controle', 'r-foco', 'r-agora', ...SINAIS, ...SINAIS.map((s) => `${s}-fundo`)]) {
          expect(t[k], `${tema}: falta ${k}`).toMatch(/^#[0-9a-f]{6}$/i);
        }
      });

      it.each(['r-texto', 'r-texto-suave'])('%s tem >= 4,5:1 sobre fundo, superfície, superfície alta e faixa do passado', (texto) => {
        for (const s of SUPERFICIES) expect(contraste(t[texto], t[s]), `${tema}: ${texto} sobre ${s}`).toBeGreaterThanOrEqual(4.5);
      });

      it.each(SINAIS)('%s usado como texto tem >= 4,5:1 sobre fundo, superfície e superfície alta', (sinal) => {
        for (const s of ['r-fundo', 'r-superficie', 'r-superficie-alta']) expect(contraste(t[sinal], t[s]), `${tema}: ${sinal} sobre ${s}`).toBeGreaterThanOrEqual(4.5);
      });

      it.each(SINAIS)('texto principal sobre o fundo tingido de %s tem >= 4,5:1, e o ícone/borda do sinal >= 3:1', (sinal) => {
        const tingido = t[`${sinal}-fundo`];
        expect(contraste(t['r-texto'], tingido), `${tema}: texto sobre ${sinal}-fundo`).toBeGreaterThanOrEqual(4.5);
        expect(contraste(t['r-texto-suave'], tingido), `${tema}: texto suave sobre ${sinal}-fundo`).toBeGreaterThanOrEqual(4.5);
        expect(contraste(t[sinal], tingido), `${tema}: ${sinal} sobre ${sinal}-fundo`).toBeGreaterThanOrEqual(3);
      });

      it('borda de controle (botões e campos) tem >= 3:1 sobre fundo e superfície', () => {
        for (const s of ['r-fundo', 'r-superficie']) expect(contraste(t['r-controle'], t[s]), `${tema}: controle sobre ${s}`).toBeGreaterThanOrEqual(3);
      });

      it('anel de foco e linha "agora" têm >= 3:1 sobre as superfícies', () => {
        for (const s of ['r-fundo', 'r-superficie', 'r-superficie-alta']) {
          expect(contraste(t['r-foco'], t[s]), `${tema}: foco sobre ${s}`).toBeGreaterThanOrEqual(3);
          expect(contraste(t['r-agora'], t[s]), `${tema}: agora sobre ${s}`).toBeGreaterThanOrEqual(3);
        }
      });

      it('o botão forte (texto do fundo sobre a cor do texto) tem >= 4,5:1', () => {
        expect(contraste(t['r-fundo'], t['r-texto'])).toBeGreaterThanOrEqual(4.5);
        expect(contraste(t['r-fundo'], t['r-texto-suave'])).toBeGreaterThanOrEqual(4.5); // hover do botão forte
      });
    });
  }
});
