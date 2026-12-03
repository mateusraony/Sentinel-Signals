import React from 'react';

/**
 * A ÚNICA marca que sobrou da Ronda v3: o ✓ / ✕ / – de "como uma operação encerrada terminou", dentro do capítulo recolhido "O que aconteceu".
 * (A primeira tela da v4 não tem símbolos que precisem de legenda; as outras marcas — triângulos, losangos, prumo, bola, bandeira — saíram.)
 * A cor nunca é a única pista: a forma e a frase ao lado dizem o mesmo.
 */

const base = { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: false };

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
