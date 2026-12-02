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
 * A LENTE, sempre visível no cabeçalho (também no celular): um seletor segmentado "Simples | Completo". A tecla V alterna de qualquer lugar da tela
 * (a dica está no título dos botões e no menu "Opções"). Simples = vocabulário de gente ("Proteção", "1ª meta"); Completo = vocabulário de quem opera
 * ("Stop", "TP1", R, nota, gráficos, funding).
 */
export function LenteSwitch({ lente, onDefinir }) {
  return (
    <div role="group" aria-label="Escolher a lente da tela: Simples (palavras de gente) ou Completo (termos técnicos). Atalho: tecla V." className="lente">
      <div className="lente-opcoes">
        {[
          { id: LENTES.SIMPLES, nome: 'Simples' },
          { id: LENTES.COMPLETO, nome: 'Completo' },
        ].map((o) => (
          <button key={o.id} type="button" className="lente-opcao" aria-pressed={lente === o.id} onClick={() => onDefinir(o.id)} title="Atalho: tecla V troca entre Simples e Completo">
            {lente === o.id && <Check size={15} aria-hidden="true" />}
            {o.nome}
          </button>
        ))}
      </div>
    </div>
  );
}

/** O botão "Sinais para conferir (N)": o único botão de peso médio do cabeçalho; abre a gaveta de lembretes. Sem contagem enquanto carrega ou quando a carga falhou ("—"). */
export function BotaoConferir({ contagem, onAbrir }) {
  const n = contagem === null ? '—' : contagem;
  return (
    <button type="button" className="botao botao-conferir" aria-haspopup="dialog" aria-label={`Sinais para conferir (${n})`} title="Só lembrete: nada é obrigatório. O veredito da tela não depende deles." onClick={onAbrir}>
      <ClipboardCheck size={17} aria-hidden="true" />
      <span className="rot-longo" aria-hidden="true">Sinais para conferir</span>
      <span className="rot-curto" aria-hidden="true">Conferir</span>
      <span aria-hidden="true">({n})</span>
    </button>
  );
}

/** Um grupo de chips de escolha única (no lugar do select nativo): botões de 44 px com aria-pressed, alcançáveis pelo teclado. */
export function GrupoChips({ nome, opcoes, valor, onMudar }) {
  return (
    <div role="group" aria-label={nome} className="chips-grupo">
      <span className="chips-nome" aria-hidden="true">{nome}</span>
      <div className="chips">
        {opcoes.map((o) => (
          <button key={o.id} type="button" className="chip" aria-pressed={valor === o.id} onClick={() => onMudar(o.id)}>
            {valor === o.id && <Check size={14} aria-hidden="true" />}
            {o.nome}
          </button>
        ))}
      </div>
    </div>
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
      <button ref={botao} type="button" className="botao botao-opcoes" aria-expanded={aberto} aria-controls={id} aria-label="Opções da tela: aparência e comparar moedas" title="Opções" onClick={() => setAberto((v) => !v)}>
        <Ellipsis size={20} aria-hidden="true" />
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
        <div className="menu-separador" />
        <p className="menu-dica">Dica: a tecla V troca a lente entre Simples e Completo, de qualquer lugar da tela.</p>
      </div>
    </div>
  );
}
