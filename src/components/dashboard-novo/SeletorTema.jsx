import React from 'react';
import { Moon, Monitor, Sun } from 'lucide-react';

/** Todos os temas que existem. O `claro` é EXPERIMENTAL: só abre por `?tema=claro` e não aparece no seletor (ver tokens.css). */
export const TEMAS = [
  { id: 'grafite', nome: 'Grafite', Icone: Monitor },
  { id: 'escuro', nome: 'Escuro', Icone: Moon },
  { id: 'claro', nome: 'Claro suave (experimental)', Icone: Sun },
];

/** Os temas do seletor: grafite e escuro. O claro só entra aqui quando já está ativo (por URL), para o estado aparecer. */
export const temasVisiveis = (atual) => TEMAS.filter((t) => t.id !== 'claro' || atual === 'claro');

/** Troca o tema só desta página (muda o atributo `data-tema` do elemento raiz; o resto do app não é afetado). O nome aparece sempre, também no celular. */
export default function SeletorTema({ tema, onMudar }) {
  return (
    <div role="group" aria-label="Tema da tela" className="ronda-seletor">
      {temasVisiveis(tema).map(({ id, nome, Icone }) => (
        <button
          key={id}
          type="button"
          className="ronda-seletor-opcao"
          aria-pressed={tema === id}
          onClick={() => onMudar(id)}
        >
          <Icone size={16} aria-hidden="true" />
          <span>{nome}</span>
        </button>
      ))}
    </div>
  );
}
