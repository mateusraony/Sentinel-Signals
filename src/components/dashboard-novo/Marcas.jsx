import React from 'react';

/**
 * AS MARCAS DO INSTRUMENTO — todas desenhadas em SVG (a fonte da tela não tem estes símbolos), cada uma com UMA forma própria.
 * A cor nunca é a única pista: a forma já diz o que a marca é, e o texto (título, lista, leitor de tela) diz o mesmo por escrito.
 *
 *   ▲ / ▼        aviso de compra / aviso de venda (cheio = prioridade alta; vazado = normal; com anel = há um lembrete pendente)
 *   ◇            1ª meta (vazado = ainda não saiu; cheio com visto = saiu)
 *   ◆            2ª meta
 *   ┃            proteção atual (o stop)
 *   ●            preço agora
 *   ⚑            evento dos EUA
 *   ✓ / ✕ / –    como uma operação encerrada terminou (ganho / perda / zero a zero)
 */

const base = { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: false };

/** Aviso: triângulo para cima (compra) ou para baixo (venda). `alta` = cheio; senão só o contorno. `lembrete` = anel vazio em volta. */
export function Triangulo({ lado = 'compra', alta = false, lembrete = false, tamanho = 16 }) {
  const caminho = lado === 'venda' ? 'M8 12.6 2.9 4.2h10.2z' : 'M8 3.4 13.1 11.8H2.9z';
  return (
    <svg {...base} width={tamanho} height={tamanho} className="marca marca-aviso" data-lado={lado} data-alta={alta ? 'sim' : 'nao'}>
      <path d={caminho} fill={alta ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      {lembrete && <circle cx="8" cy="8" r="7.1" fill="none" stroke="currentColor" strokeWidth="1.2" className="marca-anel" />}
    </svg>
  );
}

/** Metas: losango. `cheio` = 2ª meta; `vazado` = 1ª meta pendente; `feito` = 1ª meta já realizada (cheio, com visto). */
export function Losango({ cheio = false, feito = false, tamanho = 16 }) {
  return (
    <svg {...base} width={tamanho} height={tamanho} className="marca marca-meta" data-feito={feito ? 'sim' : 'nao'}>
      <path d="M8 1.8 14.2 8 8 14.2 1.8 8z" fill={cheio || feito ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      {feito && <path d="m5.2 8.1 1.9 1.9 3.7-3.9" fill="none" stroke="var(--r-fundo)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

/** Proteção atual (o stop): barra grossa com uma TAMPA em cima (um "T" invertido), bem diferente do tracinho vazado da entrada. */
export function Prumo({ tamanho = 16 }) {
  return (
    <svg {...base} width={tamanho} height={tamanho} className="marca marca-prumo">
      <rect x="2.4" y="0.8" width="11.2" height="3" rx="1.2" fill="currentColor" />
      <rect x="5.6" y="2" width="4.8" height="13.2" rx="1.4" fill="currentColor" />
    </svg>
  );
}

/** Entrada (o zero do Fio): um tracinho fino VAZADO (só o contorno), sempre acompanhado do texto "entrada". */
export function Entrada({ tamanho = 16 }) {
  return (
    <svg {...base} width={tamanho} height={tamanho} className="marca marca-entrada">
      <rect x="6.4" y="1.8" width="3.2" height="12.4" rx="0.8" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

/** Preço agora: bola com um anel de respiro. */
export function Bola({ tamanho = 16 }) {
  return (
    <svg {...base} width={tamanho} height={tamanho} className="marca marca-agora-preco">
      <circle cx="8" cy="8" r="4.6" fill="currentColor" />
      <circle cx="8" cy="8" r="6.9" fill="none" stroke="var(--r-fundo)" strokeWidth="1.6" />
    </svg>
  );
}

/** Evento dos EUA: uma bandeirinha (mastro e pano). */
export function Bandeira({ tamanho = 16 }) {
  return (
    <svg {...base} width={tamanho} height={tamanho} className="marca marca-evento">
      <path d="M3.8 14.5V1.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M4.6 2.4h8.2L10.6 5.6l2.2 3.2H4.6z" fill="currentColor" strokeLinejoin="round" />
    </svg>
  );
}

/** Fim de uma operação encerrada: ✓ (ganho), ✕ (perda) ou – (zero a zero ou sem resultado medido). Círculo com o símbolo dentro. */
export function Desfecho({ resultado = 'zero', tamanho = 16 }) {
  const simbolo = resultado === 'ganho'
    ? <path d="m4.9 8.3 2.2 2.2 4-4.6" fill="none" stroke="var(--r-fundo)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    : resultado === 'perda'
      ? <path d="m5.3 5.3 5.4 5.4m0-5.4-5.4 5.4" fill="none" stroke="var(--r-fundo)" strokeWidth="1.9" strokeLinecap="round" />
      : <path d="M5 8h6" fill="none" stroke="var(--r-fundo)" strokeWidth="1.9" strokeLinecap="round" />;
  return (
    <svg {...base} width={tamanho} height={tamanho} className="marca marca-desfecho" data-resultado={resultado}>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      {simbolo}
    </svg>
  );
}

/** Seta do "corte": a operação abriu antes da janela de 24 h. */
export function Corte({ tamanho = 12 }) {
  return (
    <svg {...base} width={tamanho} height={tamanho} className="marca marca-corte">
      <path d="M10.5 2.5 4.5 8l6 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
