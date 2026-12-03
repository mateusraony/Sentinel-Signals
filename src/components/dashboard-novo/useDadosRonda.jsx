import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueries } from '@tanstack/react-query';
import { backend } from '@/api/entities';
import { fetchCurrentPrice, fetch24hStats } from '@/lib/marketDataProvider';
import { describeChange24h, queryChangeOptions } from '@/lib/priceChange24h';
import { POLL_OPERATIONAL_MS, POLL_DIAGNOSTIC_MS } from '@/lib/pollingIntervals';
import { isOwnerKeyConfigured } from '@/lib/ownerKey';
import { loadFailureCause } from '@/lib/loadFailure';
import { STATUS_ATIVOS, cotacaoVigente } from './ronda';

const VAZIO = Object.freeze([]);

/**
 * Os MESMOS dados do Dashboard atual (mesmas chaves de consulta, mesmos filtros), então as duas telas compartilham o cache do
 * TanStack Query e mostram sempre os mesmos números. Só leitura, pelo adaptador `backend`. Nada novo no servidor.
 */
export function useDadosRonda() {
  const ativosQ = useQuery({
    queryKey: ['monitored-assets'],
    queryFn: () => backend.entities.MonitoredAsset.filter({ is_active: true }),
    refetchInterval: POLL_OPERATIONAL_MS,
  });
  const estadosQ = useQuery({
    queryKey: ['asset-states'],
    queryFn: () => backend.entities.AssetState.list(),
    refetchInterval: POLL_OPERATIONAL_MS,
  });
  const sinaisQ = useQuery({
    queryKey: ['recent-signals'],
    queryFn: () => backend.entities.SignalEvent.list('-created_date', 50),
    refetchInterval: POLL_OPERATIONAL_MS,
  });
  const recentesQ = useQuery({
    queryKey: ['trade-operations-dashboard'],
    queryFn: () => backend.entities.TradeOperation.list('-created_date', 100),
    refetchInterval: POLL_OPERATIONAL_MS,
  });
  // As operações ATIVAS completas (as 100 recentes podem não incluir uma ativa antiga) — mesmo motivo do Dashboard atual.
  const ativasQ = useQuery({
    queryKey: ['trade-operations-active'],
    queryFn: () => backend.entities.TradeOperation.filter({ status: [...STATUS_ATIVOS] }),
    refetchInterval: POLL_OPERATIONAL_MS,
  });
  const tarefasQ = useQuery({
    queryKey: ['verification-tasks-recent'],
    queryFn: () => backend.entities.VerificationTask.list('-created_date', 50),
    refetchInterval: POLL_DIAGNOSTIC_MS,
  });

  const ativos = ativosQ.data ?? VAZIO;
  const estados = estadosQ.data ?? VAZIO;
  const sinais = sinaisQ.data ?? VAZIO;
  const recentes = recentesQ.data ?? VAZIO;
  const ativas = ativasQ.data ?? VAZIO;
  const tarefas = tarefasQ.data ?? VAZIO;

  const ativasCarregando = ativasQ.isPending && !ativasQ.isError;
  const ativasIndisponiveis = ativasQ.isError && ativas.length === 0;
  const estadosIndisponiveis = estadosQ.isError && estados.length === 0;
  const sinaisIndisponiveis = sinaisQ.isError && sinais.length === 0;
  const operacoesIndisponiveis = (recentesQ.isError && recentes.length === 0) || ativasIndisponiveis;
  const ativosIndisponiveis = ativosQ.isError && ativos.length === 0;

  // Operações = as 100 recentes + todas as ativas (a versão da consulta de ativas prevalece).
  const operacoes = useMemo(() => {
    const porId = new Map(recentes.map((o) => [o.id, o]));
    for (const o of ativas) porId.set(o.id, o);
    return [...porId.values()];
  }, [recentes, ativas]);

  const opsAtivas = useMemo(() => operacoes.filter((o) => STATUS_ATIVOS.includes(o.status)), [operacoes]);

  // Cotação ao vivo só das moedas com operação aberta (mesma chave do `useLivePrice`: o cache é compartilhado com os cartões).
  const simbolosComOp = useMemo(() => [...new Set(opsAtivas.map((o) => o.symbol).filter(Boolean))], [opsAtivas]);
  const cotacoes = useQueries({
    queries: simbolosComOp.map((symbol) => ({
      queryKey: ['live-price', symbol],
      queryFn: () => fetchCurrentPrice(symbol),
      refetchInterval: 30_000,
      staleTime: 15_000,
    })),
  });
  // Relógio próprio: a idade da cotação passa mesmo quando nada mais muda na tela (e o TanStack Query não recalcula nada se a atualização falha).
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  const precos = useMemo(() => {
    const m = {};
    simbolosComOp.forEach((s, i) => { m[s] = cotacaoVigente(cotacoes[i], agora); });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `cotacoes` muda de identidade a cada render; o que importa é o dado, o erro e a hora
  }, [simbolosComOp, agora, cotacoes.map((c) => `${c.dataUpdatedAt}:${c.isError ? 1 : 0}`).join(',')]);

  // Variação de 24 h por moeda: a MESMA consulta (chave `['24h-stats', símbolo]`, mesma busca e mesmo ritmo) que os cartões do Dashboard atual fazem.
  // Como a faixa de preços do topo do app só LÊ esse cache (sem buscar), rodar a consulta aqui traz de volta o "+2,3% 24h" da faixa nesta tela.
  const variacoesQ = useQueries({
    queries: ativos.map((a) => ({
      queryKey: ['24h-stats', a.symbol],
      queryFn: () => fetch24hStats(a.symbol),
      refetchInterval: 60_000,
      staleTime: 30_000,
    })),
  });
  const variacoes = useMemo(() => {
    const m = {};
    ativos.forEach((a, i) => { m[a.symbol] = describeChange24h(variacoesQ[i]?.data, agora, queryChangeOptions(variacoesQ[i])); });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `variacoesQ` muda de identidade a cada render; o que importa é o dado, o erro e a hora
  }, [ativos, agora, variacoesQ.map((c) => `${c.dataUpdatedAt}:${c.isError ? 1 : 0}`).join(',')]);

  const ativosCarregando = ativosQ.isLoading;
  const carregando = (ativosCarregando || ativasCarregando || (sinaisQ.isPending && !sinaisQ.isError)) && !ativosIndisponiveis;
  const erro = ativosIndisponiveis || operacoesIndisponiveis || sinaisIndisponiveis;

  // Mesmo critério do Dashboard atual para o aviso "por que não carregou" (só quando não sobrou dado nenhum em cache).
  const nadaCarregou = ativosIndisponiveis || estadosIndisponiveis || sinaisIndisponiveis || operacoesIndisponiveis;
  const falhaDeCarga = nadaCarregou
    ? loadFailureCause(
      ativosQ.error ?? estadosQ.error ?? sinaisQ.error ?? recentesQ.error ?? ativasQ.error,
      { ownerKeyConfigured: isOwnerKeyConfigured() },
    )
    : null;

  return {
    ativos, estados, sinais, operacoes, opsAtivas, tarefas, precos, variacoes,
    carregando, erro, ativosCarregando, ativosErro: ativosIndisponiveis,
    estadosIndisponiveis, sinaisIndisponiveis, operacoesIndisponiveis, ativasCarregando,
    tarefasErro: tarefasQ.isError && tarefas.length === 0,
    tarefasCarregando: tarefasQ.isPending && !tarefasQ.isError,
    refazerTarefas: tarefasQ.refetch,
    falhaDeCarga,
    refazerTudo: () => {
      ativosQ.refetch(); estadosQ.refetch(); sinaisQ.refetch(); recentesQ.refetch(); ativasQ.refetch(); tarefasQ.refetch();
    },
  };
}
