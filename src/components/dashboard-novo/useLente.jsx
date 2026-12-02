import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CHAVE_LENTE, LENTES, lenteValida, CHAVE_ULTIMA_VISITA, resumoDesdeUltimaVisita, podeGravarVisita,
} from './leitura';

/** Lê do localStorage sem nunca lançar (aba anônima, armazenamento bloqueado ou cheio: segue sem lembrar). */
export function lerLocal(chave) {
  try { return window.localStorage.getItem(chave); } catch { return null; }
}
export function gravarLocal(chave, valor) {
  try { window.localStorage.setItem(chave, String(valor)); } catch { /* sem armazenamento: vale só nesta visita */ }
}

/** Teclas que digitam texto: o atalho "V" nunca rouba a letra de quem está escrevendo. */
function estaDigitando(alvo) {
  if (!alvo || !alvo.tagName) return false;
  const tag = alvo.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || alvo.isContentEditable === true;
}

/**
 * A lente global: SIMPLES (padrão, vocabulário de gente) ou COMPLETO (vocabulário de quem opera). Fica salva no navegador e o atalho
 * "V" alterna de qualquer lugar da tela (menos dentro de um campo de texto).
 * @returns {{ lente: 'simples'|'completo', definir: (l: string) => void, alternar: () => void }}
 */
export function useLente() {
  const [lente, setLente] = useState(() => lenteValida(lerLocal(CHAVE_LENTE)) ?? LENTES.SIMPLES);
  const definir = useCallback((nova) => {
    const v = lenteValida(nova);
    if (!v) return;
    setLente(v);
    gravarLocal(CHAVE_LENTE, v);
  }, []);
  const alternar = useCallback(() => {
    setLente((atual) => {
      const prox = atual === LENTES.SIMPLES ? LENTES.COMPLETO : LENTES.SIMPLES;
      gravarLocal(CHAVE_LENTE, prox);
      return prox;
    });
  }, []);

  useEffect(() => {
    const aoTeclar = (e) => {
      if (e.key !== 'v' && e.key !== 'V') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (estaDigitando(e.target)) return;
      e.preventDefault();
      alternar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [alternar]);

  return { lente, definir, alternar };
}

/**
 * "Desde a sua última visita" (ver o aviso de remoção em `leitura.jsx`). Guarda no navegador o instante em que o usuário esteve
 * aqui pela última vez; ao voltar depois de 30 minutos ou mais, devolve o resumo do que mudou. O registro só anda para a frente
 * quando não há resumo esperando leitura (ou depois de "Marcar como visto"), para recarregar a página não apagar o resumo sem ninguém ler.
 * @param {{ agoraMs: number, sinais: any[], operacoes: any[], pronto: boolean }} entrada `pronto` = os dados já carregaram (sem isso, nada é dito).
 */
export function useUltimaVisita({ agoraMs, sinais, operacoes, pronto }) {
  // O instante guardado na visita ANTERIOR, lido uma vez só (o relógio de agora não o altera durante esta visita).
  const [ultimaMs] = useState(() => {
    const n = Number(lerLocal(CHAVE_ULTIMA_VISITA));
    return Number.isFinite(n) && n > 0 ? n : null;
  });
  const [visto, setVisto] = useState(false);

  const resumo = useMemo(
    () => (pronto && !visto && ultimaMs !== null ? resumoDesdeUltimaVisita({ ultimaMs, agoraMs, sinais, operacoes }) : null),
    [pronto, visto, ultimaMs, agoraMs, sinais, operacoes],
  );

  const resumoRef = useRef(resumo);
  const vistoRef = useRef(visto);
  resumoRef.current = resumo;
  vistoRef.current = visto;

  useEffect(() => {
    const gravar = () => {
      if (podeGravarVisita({ resumoPendente: resumoRef.current !== null, marcouComoVisto: vistoRef.current })) gravarLocal(CHAVE_ULTIMA_VISITA, Date.now());
    };
    const aoMudar = () => { if (document.visibilityState === 'hidden') gravar(); };
    if (lerLocal(CHAVE_ULTIMA_VISITA) === null) gravarLocal(CHAVE_ULTIMA_VISITA, Date.now()); // primeira visita: só começa a contar
    const id = setInterval(gravar, 60_000);
    window.addEventListener('pagehide', gravar);
    document.addEventListener('visibilitychange', aoMudar);
    return () => {
      clearInterval(id);
      window.removeEventListener('pagehide', gravar);
      document.removeEventListener('visibilitychange', aoMudar);
    };
  }, []);

  const marcarComoVisto = useCallback(() => {
    setVisto(true);
    gravarLocal(CHAVE_ULTIMA_VISITA, Date.now());
  }, []);

  return { resumo, marcarComoVisto };
}
