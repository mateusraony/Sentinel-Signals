import React, { useEffect, useId, useRef, useState } from 'react';
import { Ellipsis, Swords, Check, ClipboardCheck } from 'lucide-react';
import { LENTES } from './leitura';

/** Todos os temas que existem. O `claro` é EXPERIMENTAL: só abre por `?tema=claro` e não aparece no menu (ver tokens.css). */
export const TEMAS = [
  { id: 'grafite', nome: 'Grafite' },
  { id: 'escuro', nome: 'Escuro' },
  { id: 'claro', nome: 'Claro suave (experimental)' },
];

/** Os temas do menu: grafite e escuro. O claro só entra aqui quando já está ativo (por URL), para o estado aparecer. */
export const temasVisiveis = (atual) => TEMAS.filter((t) => t.id !== 'claro' || atual === 'claro');

/**
 * A LENTE, sempre visível no cabeçalho (também no celular), com texto: "Simples" ou "Completo". Atalho: tecla V.
 * Simples = vocabulário de gente ("Proteção", "1ª meta"); Completo = vocabulário de quem opera ("Stop", "TP1", R, nota, gráficos, funding).
 */
export function LenteSwitch({ lente, onDefinir }) {
  return (
    <div role="group" aria-label="Lente da tela: Simples ou Completo" className="lente">
      <span className="lente-rotulo" aria-hidden="true">Lente</span>
      <div className="lente-opcoes">
        {[
          { id: LENTES.SIMPLES, nome: 'Simples' },
          { id: LENTES.COMPLETO, nome: 'Completo' },
        ].map((o) => (
          <button key={o.id} type="button" className="lente-opcao" aria-pressed={lente === o.id} onClick={() => onDefinir(o.id)} title="Atalho: tecla V">
            {lente === o.id && <Check size={15} aria-hidden="true" />}
            {o.nome}
          </button>
        ))}
      </div>
      <kbd className="lente-tecla" aria-hidden="true">V</kbd>
    </div>
  );
}

/** O botão "Para você conferir (N)": abre a gaveta de lembretes. Sem contagem enquanto carrega ou quando a carga falhou ("—"). */
export function BotaoConferir({ contagem, onAbrir }) {
  return (
    <button type="button" className="botao botao-conferir" aria-haspopup="dialog" aria-label={`Para você conferir (${contagem === null ? '—' : contagem})`} onClick={onAbrir}>
      <ClipboardCheck size={17} aria-hidden="true" />
      <span className="rot-longo" aria-hidden="true">Para você conferir</span>
      <span className="rot-curto" aria-hidden="true">Conferir</span>
      <span aria-hidden="true">({contagem === null ? '—' : contagem})</span>
    </button>
  );
}

/**
 * O menu "⋯ Opções": a aparência da tela (Grafite ou Escuro) e o "Comparar moedas". Um botão que abre um painel (aria-expanded); Esc fecha e devolve o
 * foco ao botão; clicar fora ou sair dele com o Tab também fecha. Feito à mão (e não com um menu pronto) para herdar as cores do tema sem portal.
 */
export function MenuOpcoes({ tema, onTema, onComparar }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef(null);
  const botao = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!aberto) return undefined;
    raiz.current?.querySelector('.menu-item')?.focus();
    const fora = (e) => { if (raiz.current && !raiz.current.contains(e.target)) setAberto(false); };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [aberto]);

  const aoTeclar = (e) => {
    if (e.key === 'Escape') { setAberto(false); botao.current?.focus(); }
  };
  const aoSairDoFoco = (e) => {
    if (raiz.current && !raiz.current.contains(e.relatedTarget)) setAberto(false);
  };

  return (
    <div className="menu-raiz" ref={raiz} onKeyDown={aoTeclar} onBlur={aoSairDoFoco}>
      <button ref={botao} type="button" className="botao botao-opcoes" aria-expanded={aberto} aria-controls={id} aria-label="Opções da tela: aparência e comparar moedas" onClick={() => setAberto((v) => !v)}>
        <Ellipsis size={18} aria-hidden="true" />
        <span className="rot-opcoes" aria-hidden="true">Opções</span>
      </button>
      <div id={id} hidden={!aberto} className="menu" role="group" aria-label="Opções da tela">
        <p className="menu-rotulo">Aparência</p>
        {temasVisiveis(tema).map((t) => (
          <button key={t.id} type="button" className="menu-item" aria-pressed={tema === t.id} onClick={() => onTema(t.id)}>
            <span className="menu-marca" aria-hidden="true">{tema === t.id && <Check size={16} />}</span>
            {t.nome}
          </button>
        ))}
        <div className="menu-separador" />
        <button type="button" className="menu-item" onClick={() => { setAberto(false); onComparar(); }}>
          <span className="menu-marca" aria-hidden="true"><Swords size={16} /></span>
          Comparar moedas
        </button>
      </div>
    </div>
  );
}
