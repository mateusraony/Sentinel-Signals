import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Swords, Radar, Loader, Search, ChevronsDown, ChevronsUp } from 'lucide-react';
import '@fontsource/ibm-plex-serif/latin-400.css';
import '@fontsource/ibm-plex-serif/latin-600.css';
import '@/components/dashboard-novo/tokens.css';
import '@/components/dashboard-novo/ronda.css';

import { useNow } from '@/hooks/useNow';
import { useBrowserNotifications } from '@/hooks/useBrowserNotifications';
import { classifyOutcome } from '@/lib/tradeMetrics';
import { assetDataQuality } from '@/lib/assetDataQuality';

import AssetDrawer from '@/components/dashboard/AssetDrawer';
import CompareDrawer from '@/components/dashboard/CompareDrawer';
import SignalToast from '@/components/dashboard/SignalToast';
import SignalAlertBanner from '@/components/dashboard/SignalAlertBanner';
import LoadFailureBanner from '@/components/dashboard/LoadFailureBanner';
import OwnerKeySettings from '@/components/settings/OwnerKeySettings';
import RecentAlertsList from '@/components/dashboard/RecentAlertsList';
import MarketContextBand from '@/components/dashboard/MarketContextBand';
import PredictiveAnalysis from '@/components/dashboard/PredictiveAnalysis';
import PerformanceOverview from '@/components/dashboard/PerformanceOverview';
import WeeklySummary from '@/components/dashboard/WeeklySummary';
import PerformanceMetricsBar from '@/components/dashboard/PerformanceMetricsBar';
import VirtualAccountCard from '@/components/dashboard/VirtualAccountCard';
import LiveConfidenceCard from '@/components/dashboard/LiveConfidenceCard';
import CorrelationWidget from '@/components/dashboard/CorrelationWidget';

import { useMarketContext } from '@/hooks/useMarketContext';
import { isBandEnabled } from '@/lib/marketContextBand';
import { useDadosRonda } from '@/components/dashboard-novo/useDadosRonda';
import { useEscanearAgora } from '@/components/dashboard-novo/useEscanearAgora';
import {
  construirLinhas, ordenarLinhas, filtrarLinhas, montarFaixa, resumoNumerico, opsSemLinha, STATUS_ATIVOS,
  resumoDosAvisos, resumoDaAgenda, resumoDoDesempenho,
} from '@/components/dashboard-novo/ronda';
import FraseDeEstado from '@/components/dashboard-novo/FraseDeEstado';
import Vigilia from '@/components/dashboard-novo/Vigilia';
import ListaSituacao from '@/components/dashboard-novo/ListaSituacao';
import PainelAtencao from '@/components/dashboard-novo/PainelAtencao';
import BarraRecolhivel from '@/components/dashboard-novo/Recolhidos';
import SeletorTema, { TEMAS } from '@/components/dashboard-novo/SeletorTema';

const CHAVE_TEMA = 'sentinel-ronda-tema';

function lerTemaInicial() {
  try {
    const url = new URLSearchParams(window.location.search).get('tema');
    if (TEMAS.some((t) => t.id === url)) return url;
  } catch { /* sem URL: segue */ }
  try {
    const salvo = window.localStorage.getItem(CHAVE_TEMA);
    if (TEMAS.some((t) => t.id === salvo)) return salvo;
  } catch { /* armazenamento bloqueado: usa o padrão */ }
  return 'grafite';
}

/** `true` a partir de 1024 px (computador). Sem matchMedia (testes), assume computador. */
function useComputador() {
  const consulta = '(min-width: 1024px)';
  const [ok, setOk] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(consulta).matches : true));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia(consulta);
    const ler = () => setOk(m.matches);
    ler();
    m.addEventListener?.('change', ler);
    return () => m.removeEventListener?.('change', ler);
  }, []);
  return ok;
}

function dataPorExtenso(ms) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
}

const FILTROS_LADO = [
  { id: 'all', nome: 'Todas' },
  { id: 'BUY', nome: 'Compra' },
  { id: 'SELL', nome: 'Venda' },
  { id: 'high', nome: 'Prioridade alta' },
];
const FILTROS_TF = [
  { id: 'all', nome: 'Todos os gráficos' },
  { id: '1h', nome: '1H' },
  { id: '4h', nome: '4H' },
  { id: '1d', nome: '1D' },
];

/**
 * "Ronda" — a nova tela inicial (rota /dashboard-novo), em paralelo ao Dashboard atual (`/`), com os MESMOS dados.
 * Só visual: lê pelos mesmos hooks e pelo adaptador `backend`; não toca motor, scanner, regras, servidor nem banco.
 */
export default function DashboardNovo() {
  const [tema, setTema] = useState(lerTemaInicial);
  const mudarTema = (id) => {
    setTema(id);
    try { window.localStorage.setItem(CHAVE_TEMA, id); } catch { /* sem armazenamento: vale só nesta visita */ }
  };

  const agoraMs = useNow(30 * 1000);
  const computador = useComputador();
  const dados = useDadosRonda();
  const { escanear, escaneando, progresso } = useEscanearAgora();

  const [busca, setBusca] = useState('');
  const [filtroLado, setFiltroLado] = useState('all');
  const [filtroTf, setFiltroTf] = useState('all');
  const [ordem, setOrdem] = useState('urgencia');
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [abertas, setAbertas] = useState(() => new Set());
  const [atencaoRecolhida, setAtencaoRecolhida] = useState(true);
  const [ativoSelecionado, setAtivoSelecionado] = useState(null);
  const [comparar, setComparar] = useState(false);
  const [compararA, setCompararA] = useState(null);
  const [compararB, setCompararB] = useState(null);
  const [chaveAberta, setChaveAberta] = useState(false);

  // Mesmo evento global do Dashboard atual ("limpar filtros").
  useEffect(() => {
    const limpar = () => { setBusca(''); setFiltroLado('all'); setFiltroTf('all'); setOrdem('urgencia'); };
    window.addEventListener('app-reset-filters', limpar);
    return () => window.removeEventListener('app-reset-filters', limpar);
  }, []);

  const { ativos, estados, sinais, operacoes, opsAtivas, tarefas, precos } = dados;

  // Notificações do navegador e toasts de aviso novo: o mesmo comportamento do Dashboard atual.
  useBrowserNotifications(sinais);

  // Comparar: mesmos dois primeiros ativos ao abrir (mesmo comportamento do Dashboard atual).
  useEffect(() => {
    if (comparar && ativos.length >= 2 && !compararA && !compararB) {
      setCompararA(ativos[0].id);
      setCompararB(ativos[1].id);
    }
  }, [comparar, ativos, compararA, compararB]);

  const incerto = dados.carregando || dados.erro;

  const linhasTodas = useMemo(
    () => construirLinhas({ ativos, estados, sinais, operacoes: opsAtivas, precos, agoraMs }),
    [ativos, estados, sinais, opsAtivas, precos, agoraMs],
  );
  const linhas = useMemo(
    () => ordenarLinhas(filtrarLinhas(linhasTodas, { busca, lado: filtroLado, tf: filtroTf }), ordem),
    [linhasTodas, busca, filtroLado, filtroTf, ordem],
  );

  const dadosAtrasados = useMemo(
    () => ativos.filter((a) => ['stale', 'error', 'unknown'].includes(assetDataQuality(a, agoraMs).status)).length,
    [ativos, agoraMs],
  );

  const pendentes = dados.tarefasCarregando || dados.tarefasErro ? null : tarefas.filter((t) => t.status === 'pending').length;
  const resumo = useMemo(
    () => resumoNumerico({ ativos, sinais, operacoes, pendentes, agoraMs, nulos: incerto }),
    [ativos, sinais, operacoes, pendentes, agoraMs, incerto],
  );

  // A agenda de eventos (a mesma que a faixa de eventos do Dashboard atual usa; mesma chave de consulta, cache compartilhado).
  const { events: eventos, isLoading: agendaCarregando } = useMarketContext({ enabled: isBandEnabled() });
  const faixa = useMemo(
    () => montarFaixa({ agoraMs, sinais, operacoes: opsAtivas, eventos, ativos }),
    [agoraMs, sinais, opsAtivas, eventos, ativos],
  );

  const drawerAsset = ativoSelecionado ? (ativos.find((a) => a.id === ativoSelecionado.id) ?? ativoSelecionado) : null;

  const alternar = (id) => setAbertas((prev) => {
    const prox = new Set(prev);
    if (prox.has(id)) prox.delete(id); else prox.add(id);
    return prox;
  });
  const abrirTudo = () => setAbertas(new Set(linhas.map((l) => l.id)));
  const fecharTudo = () => setAbertas(new Set());
  const tudoAberto = linhas.length > 0 && linhas.every((l) => abertas.has(l.id));

  const filtrosAtivos = busca !== '' || filtroLado !== 'all' || filtroTf !== 'all' || ordem !== 'urgencia';
  const contagemLista = dados.ativosCarregando || dados.ativosErro ? '—' : String(linhas.length);

  const opsExtras = useMemo(() => opsSemLinha({ opsAtivas, ativos, precos }), [opsAtivas, ativos, precos]);

  const entradaEstado = {
    carregando: dados.carregando,
    erro: dados.erro,
    monitoradas: ativos.length,
    linhas: linhasTodas,
    dadosAtrasados,
    opsExtras,
  };

  return (
    <div className="ronda" data-tema={tema} data-testid="ronda-raiz">
      <SignalToast signals={sinais} assets={ativos} onSelectAsset={setAtivoSelecionado} />
      <CompareDrawer
        open={comparar}
        onClose={() => setComparar(false)}
        assets={ativos}
        aId={compararA}
        bId={compararB}
        onChangeA={setCompararA}
        onChangeB={setCompararB}
        states={estados}
        signals={sinais}
        ops={operacoes}
        dataUnavailable={dados.sinaisIndisponiveis || dados.operacoesIndisponiveis}
      />
      {drawerAsset && (
        <AssetDrawer
          asset={drawerAsset}
          signals={sinais}
          tradeOps={operacoes}
          assetStates={estados}
          statesUnavailable={dados.estadosIndisponiveis}
          tradeOpsUnavailable={dados.operacoesIndisponiveis}
          tradeOpsLoading={dados.ativasCarregando}
          signalsUnavailable={dados.sinaisIndisponiveis}
          onClose={() => setAtivoSelecionado(null)}
        />
      )}
      <OwnerKeySettings open={chaveAberta} onClose={() => setChaveAberta(false)} />

      <div className="ronda-pagina">
        <header className="ronda-topo">
          <div className="ronda-topo-titulo">
            <h1 className="ronda-h1">Ronda</h1>
            <p className="ronda-nota">{dataPorExtenso(agoraMs)} em Brasília. Painel de vigília dos sinais de cripto.</p>
          </div>
          <div className="ronda-topo-acoes">
            <SeletorTema tema={tema} onMudar={mudarTema} />
            <button type="button" className="ronda-botao" aria-haspopup="dialog" onClick={() => setComparar(true)}>
              <Swords size={17} aria-hidden="true" />Comparar
            </button>
            <button type="button" className="ronda-botao ronda-botao-forte" onClick={escanear} disabled={escaneando} aria-live="polite">
              {escaneando ? <Loader size={17} aria-hidden="true" className="ronda-gira" /> : <Radar size={17} aria-hidden="true" />}
              {escaneando ? `Escaneando ${progresso}` : 'Escanear agora'}
            </button>
          </div>
        </header>

        <div className="ronda-legado ronda-faixa-aviso">
          <LoadFailureBanner cause={dados.falhaDeCarga} onPasteKey={() => setChaveAberta(true)} onRetry={dados.refazerTudo} />
          <SignalAlertBanner signals={sinais} />
        </div>

        <div className="ronda-grade">
          <section className="ronda-estado" aria-label="Estado da ronda">
            <FraseDeEstado entrada={entradaEstado} resumo={resumo} ativos={ativos} agoraMs={agoraMs} onTentarDeNovo={dados.refazerTudo} desktop={computador} />
          </section>

          <aside className="ronda-atencao" aria-label="Precisa de atenção">
            <PainelAtencao
              tarefas={tarefas}
              tarefasCarregando={dados.tarefasCarregando}
              tarefasErro={dados.tarefasErro}
              onTentarTarefas={dados.refazerTarefas}
              ativos={ativos}
              ativosCarregando={dados.ativosCarregando}
              ativosErro={dados.ativosErro}
              agoraMs={agoraMs}
              desktop={computador}
              recolhido={atencaoRecolhida}
              onAlternar={() => setAtencaoRecolhida((v) => !v)}
            />
          </aside>

          <section className="ronda-vigilia" aria-label="Faixa da vigília">
            <Vigilia faixa={faixa} agoraMs={agoraMs} carregando={dados.carregando} erro={dados.erro} />
          </section>

          <section className="ronda-lista" aria-label="Situação por moeda">
            <div className="ronda-lista-cabeca">
              <h2 className="ronda-secao-titulo">Situação por moeda <span className="ronda-numero">({contagemLista})</span></h2>
              <div className="ronda-lista-controles">
                <button type="button" className="ronda-botao" onClick={abrirTudo} disabled={linhas.length === 0 || tudoAberto}>
                  <ChevronsDown size={17} aria-hidden="true" />Abrir tudo
                </button>
                <button type="button" className="ronda-botao" onClick={fecharTudo} disabled={abertas.size === 0}>
                  <ChevronsUp size={17} aria-hidden="true" />Fechar tudo
                </button>
              </div>
            </div>

            <div className="ronda-filtros">
              <button type="button" className="ronda-filtros-botao" aria-expanded={filtrosAbertos} aria-controls="ronda-filtros-corpo" onClick={() => setFiltrosAbertos((v) => !v)}>
                <Search size={16} aria-hidden="true" />
                <span>Buscar e filtrar</span>
                <span className="ronda-nota">
                  {filtrosAtivos
                    ? `${busca ? `busca “${busca}”` : ''}${busca && (filtroLado !== 'all' || filtroTf !== 'all') ? ', ' : ''}${filtroLado !== 'all' ? FILTROS_LADO.find((f) => f.id === filtroLado).nome.toLowerCase() : ''}${filtroTf !== 'all' ? `${filtroLado !== 'all' ? ', ' : ''}gráfico ${filtroTf.toUpperCase()}` : ''}${ordem !== 'urgencia' ? `${busca || filtroLado !== 'all' || filtroTf !== 'all' ? ', ' : ''}ordem por ${ordem === 'nota' ? 'nota' : 'prioridade'}` : ''}`
                    : 'nenhum filtro ligado'}
                </span>
              </button>
              <div id="ronda-filtros-corpo" hidden={!filtrosAbertos} className="ronda-filtros-corpo">
                <label className="ronda-campo">
                  <span>Buscar moeda</span>
                  <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: BTC" />
                </label>
                <label className="ronda-campo">
                  <span>Mostrar</span>
                  <select value={filtroLado} onChange={(e) => setFiltroLado(e.target.value)}>
                    {FILTROS_LADO.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </select>
                </label>
                <label className="ronda-campo">
                  <span>Gráfico</span>
                  <select value={filtroTf} onChange={(e) => setFiltroTf(e.target.value)}>
                    {FILTROS_TF.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </select>
                </label>
                <label className="ronda-campo">
                  <span>Ordem</span>
                  <select value={ordem} onChange={(e) => setOrdem(e.target.value)}>
                    <option value="urgencia">Mais urgente primeiro</option>
                    <option value="nota">Maior nota primeiro</option>
                    <option value="prioridade">Prioridade alta primeiro</option>
                  </select>
                </label>
              </div>
            </div>

            {dados.ativosCarregando ? (
              <div className="ronda-esqueleto-linhas" role="status" aria-label="Carregando as moedas">
                {[1, 2, 3].map((i) => <div key={i} className="ronda-esqueleto-linha" />)}
              </div>
            ) : dados.ativosErro ? (
              <div className="ronda-aviso" role="alert" data-tom="atencao">
                <span>Não foi possível carregar as moedas monitoradas agora.</span>
                <button type="button" className="ronda-botao" onClick={dados.refazerTudo}>Tentar de novo</button>
              </div>
            ) : ativos.length === 0 ? (
              <p className="ronda-vazio">
                Nenhuma moeda monitorada. <Link to="/assets" className="ronda-link">Ir para Ativos</Link> para adicionar pares.
              </p>
            ) : linhas.length === 0 ? (
              <p className="ronda-vazio">Nenhuma moeda encontrada com esses filtros.</p>
            ) : (
              <ListaSituacao
                linhas={linhas}
                abertas={abertas}
                onAlternar={alternar}
                agoraMs={agoraMs}
                onAbrirTecnico={setAtivoSelecionado}
                operacoesIndisponiveis={dados.operacoesIndisponiveis}
              />
            )}
          </section>

          <section className="ronda-recolhidos" aria-label="Mais informações">
            <BarraRecolhivel
              titulo="Histórico de avisos"
              resumo={dados.carregando && !dados.sinaisIndisponiveis ? 'Carregando…' : resumoDosAvisos(sinais, agoraMs, dados.sinaisIndisponiveis)}
            >
              <RecentAlertsList signals={sinais} unavailable={dados.sinaisIndisponiveis} assets={ativos} onSelectAsset={setAtivoSelecionado} />
            </BarraRecolhivel>
            <BarraRecolhivel
              titulo="Agenda dos EUA e últimas divulgações"
              resumo={agendaCarregando ? 'Carregando a agenda…' : resumoDaAgenda(eventos, agoraMs)}
            >
              <MarketContextBand />
            </BarraRecolhivel>
            <BarraRecolhivel
              titulo="Análise preditiva"
              resumo={dados.sinaisIndisponiveis
                ? 'Não foi possível carregar os avisos agora.'
                : dados.carregando ? 'Carregando…'
                : `Compara o aviso mais forte de cada moeda com operações parecidas do passado (${new Set(sinais.filter((s) => s.source === 'range_filter').map((s) => s.asset_id)).size} moedas com aviso).`}
            >
              <PredictiveAnalysis recentSignals={sinais} signalsUnavailable={dados.sinaisIndisponiveis} />
            </BarraRecolhivel>
            <BarraRecolhivel
              titulo="Desempenho"
              resumo={dados.operacoesIndisponiveis ? 'Não foi possível carregar as operações agora.' : dados.carregando ? 'Carregando…' : resumoDoDesempenho(operacoes, (o) => classifyOutcome(o))}
            >
              <div className="ronda-legado-pilha">
                <div className="ronda-legado-duas"><PerformanceOverview /><WeeklySummary /></div>
                <div className="ronda-legado-duas"><PerformanceMetricsBar activeOpsCount={operacoes.filter((o) => STATUS_ATIVOS.includes(o.status)).length} /><VirtualAccountCard /></div>
                <LiveConfidenceCard />
                <CorrelationWidget />
              </div>
            </BarraRecolhivel>
          </section>
        </div>
      </div>
    </div>
  );
}
