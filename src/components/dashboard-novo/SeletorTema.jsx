import React from 'react';
import { Moon, Sun, Monitor } from 'lucide-react';

export const TEMAS = [
  { id: 'grafite', nome: 'Grafite', Icone: Monitor },
  { id: 'claro', nome: 'Claro suave', Icone: Sun },
  { id: 'escuro', nome: 'Escuro', Icone: Moon },
];

/** Troca o tema só desta página (muda o atributo `data-tema` do elemento raiz; o resto do app não é afetado). */
export default function SeletorTema({ tema, onMudar }) {
  return (
    <div role="group" aria-label="Tema da tela" className="ronda-seletor">
      {TEMAS.map(({ id, nome, Icone }) => (
        <button
          key={id}
          type="button"
          aria-pressed={tema === id}
          aria-label={nome}
          title={nome}
          className="ronda-seletor-opcao"
          onClick={() => onMudar(id)}
        >
          <Icone size={16} aria-hidden="true" />
          <span className="ronda-seletor-nome" aria-hidden="true">{nome}</span>
        </button>
      ))}
    </div>
  );
}
