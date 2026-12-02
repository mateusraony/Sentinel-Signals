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
const SINAIS = ['r-ganho', 'r-perda', 'r-atencao', 'r-info'];
// Grafite e escuro são os temas do seletor: texto pequeno ali exige 7:1. O claro é experimental (4,5:1).
const MINIMO_TEXTO = { grafite: 7, escuro: 7, claro: 4.5 };

describe('contraste dos tokens da Ronda (WCAG)', () => {
  it('a razão de contraste calculada bate com valores conhecidos', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contraste('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
  });

  for (const [tema, t] of Object.entries(TEMAS)) {
    const minimo = MINIMO_TEXTO[tema];
    describe(`tema ${tema}`, () => {
      it('define todos os tokens de cor esperados', () => {
        for (const k of ['r-fundo', 'r-superficie', 'r-superficie-alta', 'r-faixa-passado', 'r-borda', 'r-linha', 'r-trilho', 'r-texto', 'r-texto-suave', 'r-controle', 'r-foco', 'r-agora', ...SINAIS, ...SINAIS.map((s) => `${s}-fundo`)]) {
          expect(t[k], `${tema}: falta ${k}`).toMatch(/^#[0-9a-f]{6}$/i);
        }
      });

      it.each(['r-texto', 'r-texto-suave'])(`%s tem >= ${minimo}:1 sobre fundo, superfície, superfície alta e faixa do passado`, (texto) => {
        for (const s of SUPERFICIES) expect(contraste(t[texto], t[s]), `${tema}: ${texto} sobre ${s}`).toBeGreaterThanOrEqual(minimo);
      });

      it.each(SINAIS)(`%s usado como texto tem >= ${minimo}:1 sobre fundo e superfície`, (sinal) => {
        for (const s of ['r-fundo', 'r-superficie']) expect(contraste(t[sinal], t[s]), `${tema}: ${sinal} sobre ${s}`).toBeGreaterThanOrEqual(minimo);
      });

      it.each(SINAIS)('%s: sobre a superfície alta (só ícone e traço, nunca texto pequeno) tem >= 3:1', (sinal) => {
        expect(contraste(t[sinal], t['r-superficie-alta']), `${tema}: ${sinal} sobre superfície alta`).toBeGreaterThanOrEqual(3);
      });

      it.each(SINAIS)(`texto principal sobre o fundo tingido de %s tem >= ${minimo}:1, o suave >= 4,5:1, e o ícone/borda do sinal >= 3:1`, (sinal) => {
        const tingido = t[`${sinal}-fundo`];
        expect(contraste(t['r-texto'], tingido), `${tema}: texto sobre ${sinal}-fundo`).toBeGreaterThanOrEqual(minimo);
        expect(contraste(t['r-texto-suave'], tingido), `${tema}: texto suave sobre ${sinal}-fundo`).toBeGreaterThanOrEqual(4.5);
        expect(contraste(t[sinal], tingido), `${tema}: ${sinal} sobre ${sinal}-fundo`).toBeGreaterThanOrEqual(3);
      });

      it('borda de controle (botões e campos) tem >= 3:1 sobre fundo e superfície', () => {
        for (const s of ['r-fundo', 'r-superficie']) expect(contraste(t['r-controle'], t[s]), `${tema}: controle sobre ${s}`).toBeGreaterThanOrEqual(3);
      });

      it('o painel se separa do fundo: a borda de painel tem >= 3:1 sobre o fundo E sobre a superfície', () => {
        for (const s of ['r-fundo', 'r-superficie']) expect(contraste(t['r-borda'], t[s]), `${tema}: borda sobre ${s}`).toBeGreaterThanOrEqual(3);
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


  const matiz = (hex) => {
    const [r, g, b] = rgb(hex).map((v) => v / 255);
    const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min;
    if (d === 0) return 0;
    let h;
    if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };

  for (const [tema, t] of Object.entries(TEMAS)) {
    describe(`tema ${tema}: regras da paleta v3`, () => {
      it('o cinza secundário (notas e rótulos pequenos) é mais claro que o mínimo: >= 9:1 sobre fundo, superfície e passado e >= 8:1 sobre a superfície alta (grafite e escuro)', () => {
        if (tema === 'claro') return;
        for (const s of ['r-fundo', 'r-superficie', 'r-faixa-passado']) expect(contraste(t['r-texto-suave'], t[s]), `${tema}: suave sobre ${s}`).toBeGreaterThanOrEqual(9);
        expect(contraste(t['r-texto-suave'], t['r-superficie-alta']), `${tema}: suave sobre superfície alta`).toBeGreaterThanOrEqual(8);
      });

      it('o trilho (réguas e marcas neutras) tem >= 3:1 sobre fundo, superfície e o passado da faixa', () => {
        for (const s of ['r-fundo', 'r-superficie', 'r-faixa-passado']) expect(contraste(t['r-trilho'], t[s]), `${tema}: trilho sobre ${s}`).toBeGreaterThanOrEqual(3);
      });

      it('o ponteiro "agora" e o foco usam o âmbar (no claro o foco é azul, para não sumir no fundo claro) e o âmbar tem >= 3:1', () => {
        if (tema !== 'claro') expect(t['r-foco']).toBe(t['r-agora']);
        for (const s of ['r-fundo', 'r-faixa-passado']) expect(contraste(t['r-agora'], t[s]), `${tema}: agora sobre ${s}`).toBeGreaterThanOrEqual(3);
      });

      it('ATENÇÃO nunca usa o âmbar do agora: o tom é diferente (matiz a pelo menos 60 graus) e nenhum resultado (ganho/perda) usa o âmbar', () => {
        const dist = (a, b) => { const d = Math.abs(matiz(a) - matiz(b)); return Math.min(d, 360 - d); };
        expect(dist(t['r-atencao'], t['r-agora']), `${tema}: atenção × agora`).toBeGreaterThanOrEqual(60);
        expect(dist(t['r-ganho'], t['r-agora'])).toBeGreaterThanOrEqual(60);
        expect(dist(t['r-perda'], t['r-agora'])).toBeGreaterThanOrEqual(25);
      });

      it('ganho e perda são distinguíveis entre si (matiz) e do atenção', () => {
        const dist = (a, b) => { const d = Math.abs(matiz(a) - matiz(b)); return Math.min(d, 360 - d); };
        expect(dist(t['r-ganho'], t['r-perda'])).toBeGreaterThanOrEqual(90);
        expect(dist(t['r-atencao'], t['r-perda'])).toBeGreaterThanOrEqual(25);
      });
    });
  }

  it('o seletor Simples/Completo e os chips ativos NÃO usam branco sólido: preenchimento sutil (superfície alta) + texto Giz + contorno (e o contraste disso é medido acima)', () => {
    const css2 = readFileSync(join(dir, 'ronda.css'), 'utf8');
    for (const seletor of ['.lente-opcao[aria-pressed=\'true\']', '.chip[aria-pressed=\'true\']']) {
      const i = css2.indexOf(seletor); expect(i, seletor).toBeGreaterThan(-1);
      const regra = css2.slice(css2.indexOf('{', i), css2.indexOf('}', i));
      expect(regra, seletor).toMatch(/background:\s*var\(--r-superficie-alta\)/);
      expect(regra, seletor).toMatch(/color:\s*var\(--r-texto\)/);
      expect(regra, seletor).not.toMatch(/background:\s*var\(--r-texto\)/);
    }
  });

  it('há uma família de texto só (Atkinson Hyperlegible Next), sem serifa; só os dígitos vêm de um arquivo pequeno (zero sem barra) por unicode-range', () => {
    const bruto = readFileSync(join(dir, 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(bruto).toMatch(/--r-fonte:\s*'Ronda Digitos',\s*'Atkinson Hyperlegible Next Variable'/);
    expect(bruto).not.toMatch(/serif'|Plex Serif|Georgia/);
    expect((bruto.match(/--r-fonte[\w-]*:/g) ?? []).length).toBe(1);
    const face = bruto.match(/@font-face\s*\{[^}]*'Ronda Digitos'[^}]*\}/)?.[0] ?? '';
    expect(face).toMatch(/unicode-range:\s*U\+0030-0039\s*;/);
    expect(face).toMatch(/fonts\/ronda-digitos-wght\.woff2/);
    const arq = readFileSync(join(dir, 'fonts', 'ronda-digitos-wght.woff2'));
    expect(arq.length).toBeLessThan(10 * 1024); // fonte leve: custo no pacote < 10 KB
    expect(readFileSync(join(dir, 'fonts', 'LICENSE-Inter-OFL.txt'), 'utf8')).toMatch(/SIL Open Font License/);
  });

  it('o tema claro está marcado como experimental no tokens.css e o seletor só mostra grafite e escuro', () => {
    const bruto = readFileSync(join(dir, 'tokens.css'), 'utf8');
    expect(bruto).toMatch(/CLARO SUAVE \(EXPERIMENTAL/);
    expect(bruto).toMatch(/\?tema=claro/);
  });
});
