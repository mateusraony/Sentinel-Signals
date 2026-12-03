import React from 'react';
import { ChevronRight } from 'lucide-react';
import { formatCountdown } from '@/lib/marketContextBand';
import { haQuanto } from './ronda';

/**
 * A linha "Próximo evento importante", numa linha só. Fora da janela é discreta (borda cinza). Sobe de destaque (fundo e borda âmbar sutis, e a
 * PALAVRA do rótulo muda: a cor nunca carrega o significado sozinha) nas 2 h antes do horário e durante a janela do evento (30 min depois):
 *   normal    "Próximo evento importante: Inflação dos EUA (CPI) em 2d 10h"
 *   iminente  "Evento em breve: Inflação dos EUA (CPI) em 1h 20min"
 *   durante   "Evento agora: Inflação dos EUA (CPI) saiu há 12 min"
 * O clique abre o capítulo "Mais análises" e leva o foco à agenda completa (`onAbrir`).
 * @param {{ estado: { modo: 'normal'|'iminente'|'durante', evento: null | { nome: string, ms: number, aConfirmar: boolean } }, agoraMs: number,
 *   carregando: boolean, agendaDisponivel: boolean, aberto: boolean, idCorpo: string, onAbrir: () => void }} props
 */
export default function LinhaEvento({ estado, agoraMs, carregando, agendaDisponivel, aberto, idCorpo, onAbrir }) {
  const { modo, evento } = estado;
  const destaque = !carregando && agendaDisponivel && evento && modo !== 'normal';
  const rotulo = destaque ? (modo === 'durante' ? 'Evento agora:' : 'Evento em breve:') : 'Próximo evento importante:';
  let texto;
  if (carregando) texto = '—';
  else if (!agendaDisponivel) texto = 'agenda indisponível agora';
  else if (!evento) texto = 'nenhum à vista';
  else if (modo === 'durante') texto = <strong>{evento.nome} saiu {haQuanto(evento.ms, agoraMs) === 'agora há pouco' ? 'agora' : haQuanto(evento.ms, agoraMs)}</strong>;
  else texto = <strong>{evento.nome} {formatCountdown(evento.ms - agoraMs)}{evento.aConfirmar ? ' (data a confirmar)' : ''}</strong>;
  return (
    <button
      type="button"
      className="proximo-evento"
      data-testid="ronda-proximo-evento"
      data-modo={destaque ? modo : 'normal'}
      onClick={onAbrir}
      aria-expanded={aberto}
      aria-controls={idCorpo}
      title="Abre a agenda completa dos eventos dos EUA (em “Mais análises”)"
    >
      <span>
        <span className="pe-rotulo">{rotulo}</span>{' '}
        {texto}
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}
