import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Swords, Search, ChevronsDown, ChevronsUp } from 'lucide-react';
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
import {
  construirLinhas, ordenarLinhas, filtrarLinhas, montarFaixa, resumoNumerico, opsSemLinha, STATUS_ATIVOS,
  resumoDosAvisos, resumoDaAgenda, resumoDoDesempenho, itensDeAtencao, linhasDeOpsSemMoeda, riscoDaCarteira, textoRiscoDaCarteira,
} from '@/components/dashboard-novo/ronda';
import FraseDeEstado from '@/components/dashboard-novo/FraseDeEstado';
import Vigilia from '@/components/dashboard-novo/Vigilia';
import ListaSituacao from '@/components/dashboard-novo/ListaSituacao';
import PainelLateral from '@/components/dashboard-novo/PainelLateral';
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

/** Segue uma media query (`true` quando ela vale). Sem matchMedia (testes), usa `padrao`. */
function useConsulta(consulta, padrao) {
  const [ok, setOk] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(consulta).matches : padrao));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia(consulta);
    const ler = () => setOk(m.matches);
    ler();
    m.addEventListener?.('change', ler);
    return () => m.removeEventListener?.('change', ler);
  }, [consulta]);
  return ok;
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
  // Duas colunas só a partir de 1180 px (a coluna da direita tem 300 px); abaixo de 720 px a faixa da vigília vira a versão compacta do celular.
  const computador = useConsulta('(min-width: 1180px)', true);
  const celular = useConsulta('(max-width: 719px)', false);
  const dados = useDadosRonda();

  const [busca, setBusca] = useState('');
  const [filtroLado, setFiltroLado] = useState('all');
  const [filtroTf, setFiltroTf] = useState('all');
  const [ordem, setOrdem] = useState('urgencia');
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [abertas, setAbertas] = useState(() => new Set());
  const [lembretesAbertos, setLembretesAbertos] = useState(false);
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
  const opsExtras = useMemo(() => opsSemLinha({ opsAtivas, ativos, precos }), [opsAtivas, ativos, precos]);
  // A lista também mostra a operação aberta de moeda desativada em Ativos (o risco dela não pode sumir da tela). A frase de estado
  // e o "Precisa de atenção" contam essas operações à parte (`opsExtras`), por isso usam `linhasTodas`, sem elas.
  const linhasExtras = useMemo(
    () => linhasDeOpsSemMoeda({ opsExtras, estados, sinais, precos, agoraMs }),
    [opsExtras, estados, sinais, precos, agoraMs],
  );
  const linhas = useMemo(
    () => ordenarLinhas(filtrarLinhas([...linhasTodas, ...linhasExtras], { busca, lado: filtroLado, tf: filtroTf }), ordem),
    [linhasTodas, linhasExtras, busca, filtroLado, filtroTf, ordem],
  );

  const dadosAtrasados = useMemo(
    () => ativos.filter((a) => ['stale', 'error', 'unknown'].includes(assetDataQuality(a, agoraMs).status)).length,
    [ativos, agoraMs],
  );

  const pendentes = dados.tarefasCarregando || dados.tarefasErro ? null : tarefas.filter((t) => t.status === 'pending').length;
  const ativosEmDia = useMemo(
    () => ativos.filter((a) => assetDataQuality(a, agoraMs).status === 'ok').length,
    [ativos, agoraMs],
  );
  const resumo = useMemo(
    () => resumoNumerico({ ativos, sinais, operacoes, pendentes, agoraMs, nulos: incerto, ativosEmDia }),
    [ativos, sinais, operacoes, pendentes, agoraMs, incerto, ativosEmDia],
  );

  // A agenda de eventos (a mesma que a faixa de eventos do Dashboard atual usa; mesma chave de consulta, cache compartilhado).
  const { events: eventos, isLoading: agendaCarregando } = useMarketContext({ enabled: isBandEnabled() });
  const faixa = useMemo(
    () => montarFaixa({ agoraMs, sinais, operacoes, eventos, ativos }),
    [agoraMs, sinais, operacoes, eventos, ativos],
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

  const entradaEstado = {
    carregando: dados.carregando,
    erro: dados.erro,
    monitoradas: ativos.length,
    linhas: linhasTodas,
    dadosAtrasados,
    opsExtras,
    paraConferir: pendentes,
  };

  // "Precisa de atenção" só existe quando algo exige olhar; os sinais para conferir são lembrete e ficam de fora.
  const itensAtencao = useMemo(
    () => (incerto ? [] : itensDeAtencao({ linhas: linhasTodas, opsExtras, ativos, agoraMs })),
    [incerto, linhasTodas, opsExtras, ativos, agoraMs],
  );
  // Risco da carteira (uma linha): só com cotação vigente de todas as operações abertas; senão "—".
  const carteiraTexto = useMemo(
    () => (incerto ? null : textoRiscoDaCarteira(riscoDaCarteira({ ops: opsAtivas, precos }))),
    [incerto, opsAtivas, precos],
  );
  const verLembretes = () => {
    setLembretesAbertos(true);
    setTimeout(() => document.getElementById('ronda-conferir')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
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
            <h1 className="ronda-h1">Início</h1>
            <p className="ronda-nota">Ronda · painel de vigília dos sinais</p>
          </div>
          <div className="ronda-topo-acoes">
            <SeletorTema tema={tema} onMudar={mudarTema} />
            <button type="button" className="ronda-botao" aria-haspopup="dialog" onClick={() => setComparar(true)}>
              <Swords size={17} aria-hidden="true" />Comparar
            </button>
          </div>
        </header>

        <div className="ronda-legado ronda-faixa-aviso">
          <LoadFailureBanner cause={dados.falhaDeCarga} onPasteKey={() => setChaveAberta(true)} onRetry={dados.refazerTudo} />
          <SignalAlertBanner signals={sinais} />
        </div>

        <div className="ronda-grade">
          <section className="ronda-estado" aria-label="Estado da ronda">
            <FraseDeEstado
              entrada={entradaEstado}
              resumo={resumo}
              ativos={ativos}
              agoraMs={agoraMs}
              onTentarDeNovo={dados.refazerTudo}
              opsAbertas={incerto ? null : opsAtivas.length}
              carteiraTexto={carteiraTexto}
              onVerLembretes={verLembretes}
            />
          </section>

          <aside className="ronda-lateral-area" aria-label="Atenção, lembretes e sistema">
            <PainelLateral
              itensAtencao={itensAtencao}
              tarefas={tarefas}
              tarefasCarregando={dados.tarefasCarregando}
              tarefasErro={dados.tarefasErro}
              onTentarTarefas={dados.refazerTarefas}
              ativos={ativos}
              ativosCarregando={dados.ativosCarregando}
              ativosErro={dados.ativosErro}
              agoraMs={agoraMs}
              desktop={computador}
              lembretesAbertos={lembretesAbertos}
              onAlternarLembretes={() => setLembretesAbertos((v) => !v)}
            />
          </aside>

          <section className="ronda-vigilia" aria-label="Faixa da vigília">
            <Vigilia faixa={faixa} agoraMs={agoraMs} carregando={dados.carregando} erro={dados.erro} celular={celular} />
          </section>

          <section className="ronda-lista" aria-label="Situação por moeda">
            <div className="ronda-lista-cabeca">
              <h2 className="ronda-secao-titulo">Situação por moeda <span className="ronda-numero">({contagemLista})</span></h2>
              <div className="ronda-lista-controles">
                <button type="button" className="ronda-botao" aria-expanded={filtrosAbertos} aria-controls="ronda-filtros-corpo" onClick={() => setFiltrosAbertos((v) => !v)}>
                  <Search size={16} aria-hidden="true" />Buscar e filtrar{filtrosAtivos ? ' (ligado)' : ''}
                </button>
                <button type="button" className="ronda-botao" onClick={abrirTudo} disabled={linhas.length === 0 || tudoAberto}>
                  <ChevronsDown size={17} aria-hidden="true" />Abrir tudo
                </button>
                <button type="button" className="ronda-botao" onClick={fecharTudo} disabled={abertas.size === 0}>
                  <ChevronsUp size={17} aria-hidden="true" />Fechar tudo
                </button>
              </div>
            </div>
            {filtrosAtivos && (
              <p className="ronda-nota ronda-filtros-resumo">
                Filtros ligados: {[
                  busca ? `busca “${busca}”` : null,
                  filtroLado !== 'all' ? FILTROS_LADO.find((f) => f.id === filtroLado).nome.toLowerCase() : null,
                  filtroTf !== 'all' ? `gráfico ${filtroTf.toUpperCase()}` : null,
                  ordem !== 'urgencia' ? `ordem por ${ordem === 'nota' ? 'nota' : 'prioridade'}` : null,
                ].filter(Boolean).join(', ')}.
              </p>
            )}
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
                variacoes={dados.variacoes}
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
