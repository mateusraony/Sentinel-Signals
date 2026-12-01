import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CalendarClock, Activity, BellRing, BellOff, TriangleAlert, CircleCheck, ClipboardCheck, Clock, DatabaseZap } from 'lucide-react';
import { backend } from '@/api/entities';
import TokenIcon from '@/components/TokenIcon';
import TelegramSettings from '@/components/settings/TelegramSettings';
import { isTelegramConfigured } from '@/lib/telegram';
import { useMarketContext } from '@/hooks/useMarketContext';
import { upcomingEvents, EVENT_META, formatCountdown, formatEventWhen, isBandEnabled, bandState, BAND_STATES } from '@/lib/marketContextBand';
import { summarizeDataHealth, formatAge } from '@/lib/assetDataQuality';
import { agreementLabel } from '@/lib/ruleAgreement';
import { shortSourceLabel } from '@/lib/signalSourceLabels';
import { SCAN_CADENCE_MIN } from '@/lib/pollingIntervals';
import { ASSET_STALE_GRACE_MIN } from '@/lib/assetHealthcheck';
import { logError } from '@/lib/logger';
import { curto, haQuanto } from './ronda';

const msDe = (iso) => { const t = new Date(iso).getTime(); return Number.isFinite(t) ? t : null; };

/** Mesmos limites do widget de verificação atual: 2 h em âmbar, 6 h em vermelho. O texto ("há 8 dias") continua sendo a pista principal; a cor só reforça. */
function idadeDoSinal(criadoMs, agoraMs) {
  if (criadoMs === null) return 'nova';
  const horas = (agoraMs - criadoMs) / 3600000;
  return horas >= 6 ? 'velha' : horas >= 2 ? 'media' : 'nova';
}

const ICONE_ATENCAO = { stop: TriangleAlert, cotacao: Clock, dados: DatabaseZap };

/**
 * A coluna da direita (no celular, logo abaixo da frase de estado). Duas partes que NÃO se misturam:
 *  1. "Precisa de atenção": só aparece quando algo exige olhar agora (operação perto do stop, cotação ausente, dado atrasado, scan falhando).
 *  2. "Lembretes e sistema": o que é só lembrete ou contexto (sinais para conferir, próximo evento dos EUA, saúde do scan, Telegram).
 *     Os sinais para conferir NUNCA aparecem em "Precisa de atenção": não mudam nenhuma operação.
 * Fora do computador, a parte 2 começa recolhida, com um resumo de uma linha visível.
 */
export default function PainelLateral({
  itensAtencao = [], tarefas, tarefasCarregando, tarefasErro, onTentarTarefas, ativos, ativosCarregando, ativosErro = false, agoraMs,
  desktop, lembretesAbertos, onAlternarLembretes,
}) {
  const queryClient = useQueryClient();
  const [telegramAberto, setTelegramAberto] = useState(false);
  const [origemAberta, setOrigemAberta] = useState(false);
  const bandaLigada = isBandEnabled();
  const { events, checkedAtMs, isLoading: agendaCarregando } = useMarketContext({ enabled: bandaLigada });

  // Mesma ação do widget de verificação atual: marca a tarefa como "reviewed" (Já vi) ou "skipped" (Ignorar). Só organiza a lista.
  const revisar = useMutation({
    /** @param {{ id: string, status: string }} args */
    mutationFn: ({ id, status }) => backend.entities.VerificationTask.update(id, { status, reviewed_at: new Date().toISOString() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['verification-tasks-recent'] }),
    onError: (err) => logError('PainelLateral', 'Falha ao marcar sinal para conferir', { error: err?.message }),
  });

  const pendentes = useMemo(() => tarefas.filter((t) => t.status === 'pending'), [tarefas]);
  const contagem = tarefasCarregando || tarefasErro ? null : pendentes.length;
  const conferidos = tarefas.length - pendentes.length;

  const proximo = useMemo(() => (Array.isArray(events) ? upcomingEvents(events, agoraMs, 20).find((e) => e.startMs > agoraMs && EVENT_META[e.kind]) : null), [events, agoraMs]);
  const estadoAgenda = bandState({ enabled: bandaLigada, events, checkedAtMs, nowMs: agoraMs });

  const saude = summarizeDataHealth(ativos, agoraMs);
  const telegramAtivo = isTelegramConfigured();

  const resumoLinha = [
    contagem === null ? 'Sinais para conferir: —' : `${contagem} ${contagem === 1 ? 'sinal' : 'sinais'} para conferir`,
    proximo ? `próximo evento: ${EVENT_META[proximo.kind].short} ${formatCountdown(proximo.startMs - agoraMs)}` : null,
  ].filter(Boolean).join('; ');

  const corpoOculto = !desktop && !lembretesAbertos;

  return (
    <div className="ronda-lateral">
      <TelegramSettings open={telegramAberto} onClose={() => setTelegramAberto(false)} />

      {itensAtencao.length > 0 && (
        <section className="ronda-atencao-bloco-topo" aria-label="Precisa de atenção" data-testid="ronda-atencao">
          <h2 className="ronda-secao-titulo">Precisa de atenção <span className="ronda-numero">({itensAtencao.length})</span></h2>
          <ul className="ronda-atencao-lista">
            {itensAtencao.map((i) => {
              const Icone = ICONE_ATENCAO[i.tipo] ?? TriangleAlert;
              return (
                <li key={i.id} className="ronda-atencao-item" data-tipo={i.tipo}>
                  <Icone size={18} aria-hidden="true" />
                  <span>{i.texto}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="ronda-lembretes" id="ronda-lembretes" aria-label="Lembretes e sistema">
        <h2 className="ronda-secao-titulo ronda-lembretes-titulo">
          {desktop ? 'Lembretes e sistema' : (
            <button type="button" className="ronda-atencao-botao" aria-expanded={lembretesAbertos} aria-controls="ronda-lembretes-corpo" onClick={onAlternarLembretes}>
              <span>Lembretes e sistema</span>
              <ChevronDown size={20} aria-hidden="true" className="ronda-chevron" data-aberto={lembretesAbertos ? 'sim' : 'nao'} />
            </button>
          )}
        </h2>
        {corpoOculto && <p className="ronda-nota ronda-lembretes-resumo">{resumoLinha}.</p>}

        <div id="ronda-lembretes-corpo" hidden={corpoOculto} className="ronda-lembretes-corpo">
          {/* 1 · Para você conferir */}
          <section aria-label="Para você conferir" className="ronda-atencao-bloco" id="ronda-conferir">
            <h3 className="ronda-bloco-titulo"><ClipboardCheck size={17} aria-hidden="true" />Para você conferir <span className="ronda-numero">({contagem === null ? '—' : contagem})</span></h3>
            <p className="ronda-nota">Só lembrete: marcar “Já vi” ou “Ignorar” não muda nenhuma operação.</p>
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
                      <span className="ronda-idade" data-idade={idadeDoSinal(msDe(t.created_date), agoraMs)}>{haQuanto(msDe(t.created_date), agoraMs)}</span>{nota && !String(t.reason ?? '').includes(String(t.score)) ? `, nota ${t.score}/100` : ''}{t.source ? `, fonte ${shortSourceLabel(t.source)}` : ''}{t.reason ? `. ${t.reason}` : ''}
                    </p>
                    <div className="ronda-tarefa-botoes">
                      <button type="button" className="ronda-botao" disabled={revisar.isPending} onClick={() => revisar.mutate({ id: t.id, status: 'reviewed' })}>Já vi</button>
                      <button type="button" className="ronda-botao" disabled={revisar.isPending} onClick={() => revisar.mutate({ id: t.id, status: 'skipped' })}>Ignorar</button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {tarefas.length > 0 && !tarefasErro && (
              <p className="ronda-nota">{conferidos} de {tarefas.length} já conferidos.</p>
            )}
            {pendentes.length > 0 && (
              <p className="ronda-nota">Nota de 0 a 100: quantas regras do app estão a favor do aviso. Não é a chance de ganhar.</p>
            )}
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

          {/* 3 · Saúde do sistema e Telegram */}
          <section aria-label="Sistema" className="ronda-atencao-bloco">
            <h3 className="ronda-bloco-titulo"><Activity size={17} aria-hidden="true" />Sistema</h3>
            {ativosCarregando && <p className="ronda-nota" role="status">Verificando…</p>}
            {!ativosCarregando && ativosErro && <p className="ronda-nota">Não foi possível verificar agora porque as moedas não carregaram.</p>}
            {!ativosCarregando && !ativosErro && saude.status === 'empty' && <p className="ronda-nota">Nenhuma moeda ligada.</p>}
            {!ativosCarregando && !ativosErro && saude.status !== 'empty' && (
              <p className="ronda-saude" data-tom={saude.status === 'ok' ? 'ok' : 'atencao'}>
                {saude.status === 'ok' ? <CircleCheck size={17} aria-hidden="true" /> : <TriangleAlert size={17} aria-hidden="true" />}
                <span>
                  {saude.lastScanAgeMin === null ? 'Sem leitura ainda' : saude.lastScanAgeMin === 0 ? 'Último scan agora' : `Último scan há ${formatAge(saude.lastScanAgeMin)}`}
                  {saude.problemCount === 0 ? ': tudo em dia.' : `: ${saude.problemCount} ${saude.problemCount === 1 ? 'moeda com problema' : 'moedas com problema'} (veja “Precisa de atenção”).`}
                </span>
              </p>
            )}
            <p className="ronda-saude">
              {telegramAtivo ? <BellRing size={17} aria-hidden="true" /> : <BellOff size={17} aria-hidden="true" />}
              <span>
                {telegramAtivo
                  ? 'Telegram ativo: os avisos de compra e venda chegam enquanto esta aba estiver aberta.'
                  : 'Telegram não configurado neste navegador: os avisos ao vivo não chegam ao seu Telegram.'}
              </span>
            </p>
            <button type="button" className="ronda-botao" onClick={() => setTelegramAberto(true)}>{telegramAtivo ? 'Ajustar Telegram' : 'Configurar Telegram'}</button>
            <button type="button" className="ronda-botao ronda-botao-leve" aria-expanded={origemAberta} aria-controls="ronda-origem" onClick={() => setOrigemAberta((v) => !v)}>
              De onde vêm os dados?
            </button>
            <p id="ronda-origem" hidden={!origemAberta} className="ronda-nota">
              Preços e indicadores vêm da última leitura salva no banco, normalmente do scan automático (a cada ~{SCAN_CADENCE_MIN} min, via Binance Spot).
              Se esta aba ficar aberta por mais de 1 h, o próprio navegador também roda um scan (Binance Futures) que pode atualizar por último.
              As duas fontes costumam ficar bem próximas, mas podem divergir um pouco. “Com problema” = moeda atrasada (mais de {ASSET_STALE_GRACE_MIN} min sem leitura),
              com falha de leitura ou ainda nunca lida.
            </p>
          </section>
        </div>
      </section>
    </div>
  );
}
