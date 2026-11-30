import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CalendarClock, Activity, BellRing, BellOff, TriangleAlert, CircleCheck, ClipboardCheck } from 'lucide-react';
import { backend } from '@/api/entities';
import TokenIcon from '@/components/TokenIcon';
import TelegramSettings from '@/components/settings/TelegramSettings';
import { isTelegramConfigured } from '@/lib/telegram';
import { useMarketContext } from '@/hooks/useMarketContext';
import { upcomingEvents, EVENT_META, formatCountdown, formatEventWhen, isBandEnabled, bandState, BAND_STATES } from '@/lib/marketContextBand';
import { summarizeDataHealth, formatAge } from '@/lib/assetDataQuality';
import { agreementLabel } from '@/lib/ruleAgreement';
import { logError } from '@/lib/logger';
import { curto, haQuanto } from './ronda';

const msDe = (iso) => { const t = new Date(iso).getTime(); return Number.isFinite(t) ? t : null; };

/**
 * "Precisa de atenção": o que é para o usuário olhar, sem poder de mudar nenhuma operação. No computador é a coluna da
 * direita; no celular fica logo abaixo da frase de estado, compacta e recolhível (`recolhido`/`onAlternar`).
 */
export default function PainelAtencao({
  tarefas, tarefasCarregando, tarefasErro, onTentarTarefas, ativos, ativosCarregando, ativosErro = false, agoraMs, desktop, recolhido, onAlternar,
}) {
  const queryClient = useQueryClient();
  const [telegramAberto, setTelegramAberto] = useState(false);
  const bandaLigada = isBandEnabled();
  const { events, checkedAtMs, isLoading: agendaCarregando } = useMarketContext({ enabled: bandaLigada });

  // Mesma ação do widget de verificação atual: marca a tarefa como "reviewed" (Já vi) ou "skipped" (Ignorar). Só organiza a lista.
  const revisar = useMutation({
    /** @param {{ id: string, status: string }} args */
    mutationFn: ({ id, status }) => backend.entities.VerificationTask.update(id, { status, reviewed_at: new Date().toISOString() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['verification-tasks-recent'] }),
    onError: (err) => logError('PainelAtencao', 'Falha ao marcar sinal para conferir', { error: err?.message }),
  });

  const pendentes = useMemo(() => tarefas.filter((t) => t.status === 'pending'), [tarefas]);
  const contagem = tarefasCarregando || tarefasErro ? null : pendentes.length;

  const proximo = useMemo(() => (Array.isArray(events) ? upcomingEvents(events, agoraMs, 20).find((e) => e.startMs > agoraMs && EVENT_META[e.kind]) : null), [events, agoraMs]);
  const estadoAgenda = bandState({ enabled: bandaLigada, events, checkedAtMs, nowMs: agoraMs });

  const saude = summarizeDataHealth(ativos, agoraMs);
  const telegramAtivo = isTelegramConfigured();

  const resumoLinha = [
    contagem === null ? 'Sinais para conferir: —' : `${contagem} ${contagem === 1 ? 'sinal' : 'sinais'} para conferir`,
    proximo ? `próximo evento: ${EVENT_META[proximo.kind].short} ${formatCountdown(proximo.startMs - agoraMs)}` : null,
  ].filter(Boolean).join('; ');

  const corpoOculto = !desktop && recolhido;

  return (
    <div className="ronda-atencao-interno">
      <TelegramSettings open={telegramAberto} onClose={() => setTelegramAberto(false)} />
      <h2 className="ronda-secao-titulo ronda-atencao-titulo">
        {desktop ? 'Precisa de atenção' : (
          <button type="button" className="ronda-atencao-botao" aria-expanded={!recolhido} aria-controls="ronda-atencao-corpo" onClick={onAlternar}>
            <span>Precisa de atenção</span>
            <ChevronDown size={20} aria-hidden="true" className="ronda-chevron" data-aberto={recolhido ? 'nao' : 'sim'} />
          </button>
        )}
      </h2>
      {corpoOculto && <p className="ronda-nota ronda-atencao-resumo">{resumoLinha}.</p>}

      <div id="ronda-atencao-corpo" hidden={corpoOculto} className="ronda-atencao-corpo">
        {/* 1 · Sinais para conferir */}
        <section aria-label="Sinais para conferir" className="ronda-atencao-bloco">
          <h3 className="ronda-bloco-titulo"><ClipboardCheck size={17} aria-hidden="true" />Sinais para conferir <span className="ronda-numero">({contagem === null ? '—' : contagem})</span></h3>
          <p className="ronda-nota">Só um lembrete: não muda nenhuma operação.</p>
          {tarefasErro && (
            <div className="ronda-aviso" role="alert" data-tom="atencao">
              <TriangleAlert size={17} aria-hidden="true" />
              <span>Não foi possível carregar os sinais para conferir agora.</span>
              <button type="button" className="ronda-botao" onClick={onTentarTarefas}>Tentar de novo</button>
            </div>
          )}
          {tarefasCarregando && <p className="ronda-nota" role="status">Carregando…</p>}
          {!tarefasErro && !tarefasCarregando && pendentes.length === 0 && (
            <p className="ronda-vazio-curto"><CircleCheck size={16} aria-hidden="true" /> Nada para conferir agora.</p>
          )}
          <ul className="ronda-tarefas">
            {pendentes.slice(0, 3).map((t) => {
              const lado = t.signal_type === 'SELL' ? 'venda' : 'compra';
              const nota = Number.isFinite(t.score) && t.score > 0 ? agreementLabel({ score: t.score }) : null;
              return (
                <li key={t.id} className="ronda-tarefa">
                  <div className="ronda-tarefa-topo">
                    <TokenIcon symbol={t.symbol} size={20} />
                    <span className="ronda-tarefa-nome">{curto(t.symbol)}, aviso de {lado}{t.timeframe ? ` no ${String(t.timeframe).toUpperCase()}` : ''}</span>
                  </div>
                  <p className="ronda-nota">
                    {haQuanto(msDe(t.created_date), agoraMs)}{nota && !String(t.reason ?? '').includes(String(t.score)) ? `, nota ${t.score}/100` : ''}{t.reason ? `. ${t.reason}` : ''}
                  </p>
                  <div className="ronda-tarefa-botoes">
                    <button type="button" className="ronda-botao" disabled={revisar.isPending} onClick={() => revisar.mutate({ id: t.id, status: 'reviewed' })}>Já vi</button>
                    <button type="button" className="ronda-botao" disabled={revisar.isPending} onClick={() => revisar.mutate({ id: t.id, status: 'skipped' })}>Ignorar</button>
                  </div>
                </li>
              );
            })}
          </ul>
          {pendentes.length > 3 && <Link to="/verification" className="ronda-link">Ver os {pendentes.length} sinais para conferir</Link>}
          {pendentes.length > 0 && pendentes.length <= 3 && <Link to="/verification" className="ronda-link">Abrir a lista completa</Link>}
        </section>

        {/* 2 · Próximo evento */}
        <section aria-label="Próximo evento da agenda" className="ronda-atencao-bloco">
          <h3 className="ronda-bloco-titulo"><CalendarClock size={17} aria-hidden="true" />Próximo evento dos EUA</h3>
          {!bandaLigada && <p className="ronda-nota">A agenda está desligada neste navegador. Ligue em “Agenda dos EUA”, mais abaixo.</p>}
          {bandaLigada && agendaCarregando && <p className="ronda-nota" role="status">Carregando…</p>}
          {bandaLigada && !agendaCarregando && estadoAgenda === BAND_STATES.UNAVAILABLE && (
            <p className="ronda-nota">Agenda indisponível agora. Isso não afeta sinais nem operações.</p>
          )}
          {bandaLigada && !agendaCarregando && estadoAgenda !== BAND_STATES.UNAVAILABLE && !proximo && <p className="ronda-nota">Nenhum evento à frente na agenda.</p>}
          {proximo && (
            <p className="ronda-evento-proximo">
              <strong>{EVENT_META[proximo.kind].title}</strong> ({EVENT_META[proximo.kind].short})
              <span className="ronda-nota">{formatEventWhen(proximo.startsAtUtc)}</span>
              <span className="ronda-contagem ronda-numero">{formatCountdown(proximo.startMs - agoraMs)}</span>
              {proximo.status === 'a_confirmar' && <span className="ronda-nota">Data ainda a confirmar.</span>}
            </p>
          )}
          {estadoAgenda === BAND_STATES.STALE && <p className="ronda-nota">A agenda pode estar desatualizada; confira a data antes de confiar.</p>}
        </section>

        {/* 3 · Saúde do sistema */}
        <section aria-label="Saúde do sistema" className="ronda-atencao-bloco">
          <h3 className="ronda-bloco-titulo"><Activity size={17} aria-hidden="true" />Saúde do sistema</h3>
          {ativosCarregando && <p className="ronda-nota" role="status">Verificando…</p>}
          {!ativosCarregando && ativosErro && <p className="ronda-nota">Não foi possível verificar agora porque as moedas não carregaram.</p>}
          {!ativosCarregando && !ativosErro && saude.status === 'empty' && <p className="ronda-nota">Nenhuma moeda ligada.</p>}
          {!ativosCarregando && !ativosErro && saude.status !== 'empty' && (
            <p className="ronda-saude" data-tom={saude.status === 'ok' ? 'ok' : 'atencao'}>
              {saude.status === 'ok' ? <CircleCheck size={17} aria-hidden="true" /> : <TriangleAlert size={17} aria-hidden="true" />}
              <span>
                {saude.lastScanAgeMin === null ? 'Sem leitura ainda' : saude.lastScanAgeMin === 0 ? 'Último scan agora' : `Último scan há ${formatAge(saude.lastScanAgeMin)}`}
                {saude.problemCount === 0 ? ': tudo em dia.' : `: ${saude.problemCount} ${saude.problemCount === 1 ? 'moeda com problema' : 'moedas com problema'}.`}
              </span>
            </p>
          )}
        </section>

        {/* 4 · Telegram */}
        <section aria-label="Alertas no Telegram" className="ronda-atencao-bloco">
          <h3 className="ronda-bloco-titulo">{telegramAtivo ? <BellRing size={17} aria-hidden="true" /> : <BellOff size={17} aria-hidden="true" />}Alertas no Telegram</h3>
          {telegramAtivo ? (
            <p className="ronda-nota">Ativo: os avisos de compra e venda chegam no seu Telegram enquanto esta aba estiver aberta.</p>
          ) : (
            <div className="ronda-aviso" data-tom="atencao">
              <TriangleAlert size={17} aria-hidden="true" />
              <span>Telegram não configurado neste navegador: os avisos ao vivo não chegam ao seu Telegram.</span>
            </div>
          )}
          <button type="button" className="ronda-botao" onClick={() => setTelegramAberto(true)}>{telegramAtivo ? 'Ajustar Telegram' : 'Configurar Telegram'}</button>
        </section>
      </div>
    </div>
  );
}
