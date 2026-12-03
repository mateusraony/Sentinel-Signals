import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, SlidersHorizontal, CircleAlert, LoaderCircle, CloudOff, Eye, CircleCheck, ChevronRight } from 'lucide-react';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@/components/dashboard-novo/tokens.css';
import '@/components/dashboard-novo/ronda.css';

import { backend } from '@/api/entities';
import { useNow } from '@/hooks/useNow';
import { useLastDbRead } from '@/hooks/useLastDbRead';
import { useBrowserNotifications } from '@/hooks/useBrowserNotifications';
import { useMarketContext } from '@/hooks/useMarketContext';
import { isBandEnabled } from '@/lib/marketContextBand';
import { assetDataQuality, summarizeDataHealth, formatAge } from '@/lib/assetDataQuality';
import { isTelegramConfigured } from '@/lib/telegram';
import { logError } from '@/lib/logger';
import { EVENTO_ABRIR_DEPURACAO } from '@/components/layout/cascoRonda';

import AssetDrawer from '@/components/dashboard/AssetDrawer';
import CompareDrawer from '@/components/dashboard/CompareDrawer';
import SignalToast from '@/components/dashboard/SignalToast';
import SignalAlertBanner from '@/components/dashboard/SignalAlertBanner';
import LoadFailureBanner from '@/components/dashboard/LoadFailureBanner';
import OwnerKeySettings from '@/components/settings/OwnerKeySettings';
import TelegramSettings from '@/components/settings/TelegramSettings';
import MarketContextBand from '@/components/dashboard/MarketContextBand';
import PredictiveAnalysis from '@/components/dashboard/PredictiveAnalysis';
import PerformanceOverview from '@/components/dashboard/PerformanceOverview';
import WeeklySummary from '@/components/dashboard/WeeklySummary';
import PerformanceMetricsBar from '@/components/dashboard/PerformanceMetricsBar';
import VirtualAccountCard from '@/components/dashboard/VirtualAccountCard';
import LiveConfidenceCard from '@/components/dashboard/LiveConfidenceCard';
import CorrelationWidget from '@/components/dashboard/CorrelationWidget';

import { useDadosRonda } from '@/components/dashboard-novo/useDadosRonda';
import {
  construirLinhas, ordenarLinhas, filtrarLinhas, montarFaixa, resumoNumerico, opsSemLinha, STATUS_ATIVOS,
  resumoDoDesempenho, itensDeAtencao, linhasDeOpsSemMoeda, riscoDaCarteira, textoRiscoDaCarteira,
} from '@/components/dashboard-novo/ronda';
import {
  veredito, atencaoPorMoeda, lembretesPendentes, estadoDoEvento, resumoMaisAnalises, textoTelaAtualizada, LENTES,
} from '@/components/dashboard-novo/leitura';
import { classifyOutcome } from '@/lib/tradeMetrics';
import { useLente, useUltimaVisita, lerLocal, gravarLocal } from '@/components/dashboard-novo/useLente';
import { TabelaOperacoes, TabelaOutras } from '@/components/dashboard-novo/Tabela';
import { Gaveta, TudoSobre, ConteudoLembretes } from '@/components/dashboard-novo/Gavetas';
import { Capitulo, Parte, ConteudoSistema } from '@/components/dashboard-novo/Capitulos';
import LinhaEvento from '@/components/dashboard-novo/LinhaEvento';
import { LenteSwitch, BotaoConferir, MenuOpcoes, GrupoChips, TEMAS } from '@/components/dashboard-novo/Cabecalho';

const CHAVE_TEMA = 'sentinel-ronda-tema';

function lerTemaInicial() {
  try {
    const url = new URLSearchParams(window.location.search).get('tema');
    if (TEMAS.some((t) => t.id === url)) return url;
  } catch { /* sem URL: segue */ }
  const salvo = lerLocal(CHAVE_TEMA);
  if (TEMAS.some((t) => t.id === salvo)) return salvo;
  return 'grafite';
}

const FILTROS_LADO = [
  { id: 'all', nome: 'Todas' },
  { id: 'BUY', nome: 'Compra' },
  { id: 'SELL', nome: 'Venda' },
  { id: 'high', nome: 'Prioridade alta' },
];
const FILTROS_TF = [
  { id: 'all', nome: 'Todos' },
  { id: '1h', nome: '1H' },
  { id: '4h', nome: '4H' },
  { id: '1d', nome: '1D' },
];

const ORDENS = [
  { id: 'urgencia', nome: 'Mais urgente' },
  { id: 'nota', nome: 'Maior nota' },
  { id: 'prioridade', nome: 'Prioridade alta' },
];

const ICONES_VEREDITO = { ok: CircleCheck, calmo: Eye, atencao: CircleAlert, erro: CloudOff, carregando: LoaderCircle };

/**
 * "Ronda" — a nova tela inicial (rota /dashboard-novo), em paralelo ao Dashboard atual (`/`), com os MESMOS dados.
 * Só visual: lê pelos mesmos hooks e pelo adaptador `backend`; não toca motor, scanner, regras, servidor nem banco.
 * Estrutura (v4, a mais simples): cabeçalho (lente, lembretes, opções) → veredito (uma frase e um número) → "Operações abertas" (tabela) → uma linha com o próximo evento → "Outras moedas vigiadas"
 * (tabela) → três capítulos recolhíveis ("O que aconteceu", "O que vem", "Como o sistema enxerga") → rodapé.
 */
export default function DashboardNovo() {
  const [tema, setTema] = useState(lerTemaInicial);
  const mudarTema = (id) => {
    if (!TEMAS.some((t) => t.id === id)) return;
    setTema(id);
    gravarLocal(CHAVE_TEMA, id);
  };
  const { lente, definir: definirLente } = useLente();
  const [raiz, setRaiz] = useState(null); // a raiz da tela: gavetas e menus montam DENTRO dela para herdar as cores do tema

  const agoraMs = useNow(30 * 1000);
  const ultimaLeitura = useLastDbRead();
  const dados = useDadosRonda();
  const queryClient = useQueryClient();

  const [busca, setBusca] = useState('');
  const [filtroLado, setFiltroLado] = useState('all');
  const [filtroTf, setFiltroTf] = useState('all');
  const [ordem, setOrdem] = useState('urgencia');
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [abertas, setAbertas] = useState(() => new Set());
  const [lembretesAbertos, setLembretesAbertos] = useState(false);
  const [tudoSobre, setTudoSobre] = useState(null); // linha cuja gaveta "Tudo sobre" está aberta
  const [ativoSelecionado, setAtivoSelecionado] = useState(null);
  const [comparar, setComparar] = useState(false);
  const [compararA, setCompararA] = useState(null);
  const [compararB, setCompararB] = useState(null);
  const [chaveAberta, setChaveAberta] = useState(false);
  const [telegramAberto, setTelegramAberto] = useState(false);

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
  // A lista também mostra a operação aberta de moeda desativada em Ativos (o risco dela não pode sumir da tela). O veredito e a atenção
  // contam essas operações à parte (`opsExtras`), por isso usam `linhasTodas`, sem elas.
  const linhasExtras = useMemo(
    () => linhasDeOpsSemMoeda({ opsExtras, estados, sinais, precos, agoraMs }),
    [opsExtras, estados, sinais, precos, agoraMs],
  );
  const linhas = useMemo(
    () => ordenarLinhas(filtrarLinhas([...linhasTodas, ...linhasExtras], { busca, lado: filtroLado, tf: filtroTf }), ordem),
    [linhasTodas, linhasExtras, busca, filtroLado, filtroTf, ordem],
  );
  // As duas tabelas: operações abertas (já na ordem pedida, a mais urgente primeiro) e as outras moedas vigiadas.
  const linhasOps = useMemo(() => linhas.filter((l) => l.op), [linhas]);
  const linhasOutras = useMemo(() => linhas.filter((l) => !l.op), [linhas]);

  const dadosAtrasados = useMemo(
    () => ativos.filter((a) => ['stale', 'error', 'unknown'].includes(assetDataQuality(a, agoraMs).status)).length,
    [ativos, agoraMs],
  );
  const ativosEmDia = useMemo(
    () => ativos.filter((a) => assetDataQuality(a, agoraMs).status === 'ok').length,
    [ativos, agoraMs],
  );
  const pendentesLista = useMemo(() => lembretesPendentes(tarefas), [tarefas]);
  const contagemConferir = dados.tarefasCarregando || dados.tarefasErro ? null : pendentesLista.length;
  const resumo = useMemo(
    () => resumoNumerico({ ativos, sinais, operacoes, pendentes: contagemConferir, agoraMs, nulos: incerto, ativosEmDia }),
    [ativos, sinais, operacoes, contagemConferir, agoraMs, incerto, ativosEmDia],
  );

  // A agenda de eventos (a mesma que a faixa de eventos do Dashboard atual usa; mesma chave de consulta, cache compartilhado).
  const { events: eventos, isLoading: agendaCarregando } = useMarketContext({ enabled: isBandEnabled() });
  const faixa = useMemo(
    () => montarFaixa({ agoraMs, sinais, operacoes, eventos, ativos }),
    [agoraMs, sinais, operacoes, eventos, ativos],
  );

  // "Desde a sua última visita": a única invenção além da apresentação (ver o aviso em `leitura.jsx`).
  const { resumo: ausencia, marcarComoVisto } = useUltimaVisita({ agoraMs, sinais, operacoes, pronto: !incerto });

  const drawerAsset = ativoSelecionado ? (ativos.find((a) => a.id === ativoSelecionado.id) ?? ativoSelecionado) : null;
  // A linha da gaveta "Tudo sobre" acompanha os dados vivos (preço, estado), não uma cópia velha.
  const linhaDaGaveta = tudoSobre ? ([...linhasTodas, ...linhasExtras].find((l) => l.id === tudoSobre.id) ?? tudoSobre) : null;

  const alternar = (id) => setAbertas((prev) => {
    const prox = new Set(prev);
    if (prox.has(id)) prox.delete(id); else prox.add(id);
    return prox;
  });

  // Mesma ação do widget de verificação atual: marca a tarefa como "reviewed" (visto) ou "skipped" (ignorar). Só organiza a lista.
  const revisarM = useMutation({
    /** @param {{ id: string, status: string }} args */
    mutationFn: ({ id, status }) => backend.entities.VerificationTask.update(id, { status, reviewed_at: new Date().toISOString() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['verification-tasks-recent'] }),
    onError: (err) => logError('Ronda', 'Falha ao marcar sinal para conferir', { error: err?.message }),
  });
  const revisar = useCallback((args) => revisarM.mutate(args), [revisarM]);

  const filtrosAtivos = busca !== '' || filtroLado !== 'all' || filtroTf !== 'all' || ordem !== 'urgencia';
  // Contagem nunca afirma "0" enquanto carrega ou quando a carga falhou: mostra "—".
  const contagemOps = incerto || dados.ativosCarregando || dados.ativosErro ? '—' : String(linhasOps.length);
  const contagemOutras = incerto || dados.ativosCarregando || dados.ativosErro ? '—' : String(linhasOutras.length);
  // PASSO 2/3: mover para Histórico/Relatório (o capítulo "Mais análises" guarda, por enquanto, o que só existe no Dashboard).
  const [maisAberto, setMaisAberto] = useState(false);
  const estadoEvento = useMemo(() => estadoDoEvento(faixa, agoraMs), [faixa, agoraMs]);
  // A linha do próximo evento abre "Mais análises" e leva o foco à AGENDA completa (a parte é montada na 1ª abertura: espera dois quadros).
  const abrirAgenda = () => {
    setMaisAberto(true);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = document.getElementById('ronda-agenda') ?? document.getElementById('ronda-cap-mais');
      if (!el) return;
      const calmo = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView?.({ block: 'start', behavior: calmo ? 'auto' : 'smooth' });
      el.focus({ preventScroll: true });
    }));
  };

  const v = veredito({
    carregando: dados.carregando, erro: dados.erro, monitoradas: ativos.length, linhas: linhasTodas, dadosAtrasados, opsExtras,
  });
  const IconeVeredito = ICONES_VEREDITO[v.tom] ?? Eye;

  // Só o que EXIGE olhar vira "Atenção" na tira da moeda (lembretes e agenda ficam de fora).
  const itensAtencao = useMemo(
    () => (incerto ? [] : itensDeAtencao({ linhas: linhasTodas, opsExtras, ativos, agoraMs })),
    [incerto, linhasTodas, opsExtras, ativos, agoraMs],
  );
  const atencao = useMemo(() => atencaoPorMoeda(itensAtencao), [itensAtencao]);

  // Risco da carteira (uma linha, na lente Completa): só com cotação vigente de todas as operações abertas; senão "—".
  const carteiraTexto = useMemo(
    () => (incerto ? null : textoRiscoDaCarteira(riscoDaCarteira({ ops: opsAtivas, precos }))),
    [incerto, opsAtivas, precos],
  );

  const saude = summarizeDataHealth(ativos, agoraMs);
  const scanTexto = !incerto && saude.status !== 'empty'
    ? (saude.lastScanAgeMin === null
      ? 'Ainda sem leitura de preços.'
      : `Último scan do sistema ${saude.lastScanAgeMin === 0 ? 'agora' : `há ${formatAge(saude.lastScanAgeMin)}`}${saude.problemCount > 0 ? `, com ${saude.problemCount} ${saude.problemCount === 1 ? 'moeda com problema' : 'moedas com problema'}` : ''}`)
    : null;

  const CAMPO_BUSCA = (
    <label className="busca">
      <Search size={16} aria-hidden="true" />
      <span className="so-leitor">Buscar moeda</span>
      <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar moeda, ex.: BTC" />
    </label>
  );

  const abrirTecnico = (ativo) => { setTudoSobre(null); setAtivoSelecionado(ativo); };
  const reportarProblema = () => window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_DEPURACAO));

  return (
    <div className="ronda" data-tema={tema} data-lente={lente} data-testid="ronda-raiz" ref={setRaiz}>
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
      <TelegramSettings open={telegramAberto} onClose={() => setTelegramAberto(false)} />

      <Gaveta
        aberta={linhaDaGaveta !== null}
        onFechar={() => setTudoSobre(null)}
        container={raiz}
        titulo={linhaDaGaveta ? `Tudo sobre ${linhaDaGaveta.simbolo}` : 'Tudo sobre a moeda'}
        descricao="Resumo em palavras, números, leitura de mercado e os lembretes desta moeda. Só informa: nenhuma ordem real é enviada."
      >
        {linhaDaGaveta && (
          <TudoSobre
            linha={linhaDaGaveta}
            agoraMs={agoraMs}
            lente={lente}
            variacao={dados.variacoes[linhaDaGaveta.ativo.symbol]}
            pendentes={pendentesLista.filter((t) => t.symbol === linhaDaGaveta.ativo.symbol)}
            revisar={revisar}
            revisando={revisarM.isPending}
            operacoesIndisponiveis={dados.operacoesIndisponiveis}
            onAbrirTecnico={abrirTecnico}
          />
        )}
      </Gaveta>
      <Gaveta
        aberta={lembretesAbertos}
        onFechar={() => setLembretesAbertos(false)}
        container={raiz}
        titulo={`Lembretes (${contagemConferir === null ? '—' : contagemConferir})`}
        descricao="Lembretes do sistema: avisos que ainda não viraram operação. Não exigem ação."
      >
        <ConteudoLembretes
          tarefas={tarefas}
          pendentes={pendentesLista}
          carregando={dados.tarefasCarregando}
          erro={dados.tarefasErro}
          onTentar={dados.refazerTarefas}
          agoraMs={agoraMs}
          revisar={revisar}
          revisando={revisarM.isPending}
        />
      </Gaveta>

      <div className="pagina">
        <header className="cabeca">
          <div className="cabeca-titulo">
            <h1 className="h1">Início</h1>
            <p className="nota atualizado" data-testid="ronda-atualizado" title="A última vez que esta tela buscou os dados no banco com sucesso.">{textoTelaAtualizada(ultimaLeitura, agoraMs)}</p>
          </div>
          <div className="cabeca-acoes">
            <LenteSwitch lente={lente} onDefinir={definirLente} />
            <BotaoConferir contagem={contagemConferir} onAbrir={() => setLembretesAbertos(true)} />
            <MenuOpcoes tema={tema} onTema={mudarTema} onComparar={() => setComparar(true)} />
          </div>
        </header>

        <div className="ronda-legado faixa-aviso">
          <LoadFailureBanner cause={dados.falhaDeCarga} onPasteKey={() => setChaveAberta(true)} onRetry={dados.refazerTudo} />
          <SignalAlertBanner signals={sinais} />
        </div>

        <section className="veredito" aria-label="Veredito da ronda" data-tom={v.tom}>
          <div className="veredito-corpo" role="status" aria-live="polite">
            <p className="veredito-titulo">
              <IconeVeredito className={`veredito-icone${v.tom === 'carregando' ? ' gira' : ''}`} size={30} aria-hidden="true" />
              <span>{v.titulo}</span>
            </p>
            <p className="veredito-apoio">{v.apoio}</p>
          </div>
          {v.tom === 'erro' && <button type="button" className="botao" onClick={dados.refazerTudo}>Tentar de novo</button>}
          <p className="veredito-simulado">Operações simuladas: nenhum dinheiro real é movido{scanTexto ? ` · ${scanTexto}` : ''}</p>
        </section>

        <div className="lista" aria-label="Moedas vigiadas">
          {ausencia && (
            <p className="ausencia-frase" data-testid="ronda-ausencia">
              <span>{ausencia.frase}</span>
              <button type="button" className="botao botao-texto" onClick={marcarComoVisto}>Marcar como visto</button>
            </p>
          )}

          <section aria-labelledby="ronda-t-ops" className="secao secao-ops">
            <div className="secao-cabeca">
              <h2 id="ronda-t-ops" className="secao-titulo">Operações abertas <span className="numero">({contagemOps})</span></h2>
              <button type="button" className="botao botao-texto" aria-expanded={filtrosAbertos} aria-controls="ronda-filtros-corpo" onClick={() => setFiltrosAbertos((x) => !x)}>
                <SlidersHorizontal size={16} aria-hidden="true" />Buscar e filtrar{filtrosAtivos ? ' (ligados)' : ''}
              </button>
            </div>
            {filtrosAtivos && (
              <p className="nota filtros-resumo">
                Filtros ligados: {[
                  busca ? `busca “${busca}”` : null,
                  filtroLado !== 'all' ? FILTROS_LADO.find((f) => f.id === filtroLado).nome.toLowerCase() : null,
                  filtroTf !== 'all' ? `gráfico ${filtroTf.toUpperCase()}` : null,
                  ordem !== 'urgencia' ? `ordem por ${ordem === 'nota' ? 'nota' : 'prioridade'}` : null,
                ].filter(Boolean).join(', ')}.
              </p>
            )}
            <div id="ronda-filtros-corpo" hidden={!filtrosAbertos} className="filtros-corpo">
              {CAMPO_BUSCA}
              <GrupoChips nome="Mostrar" opcoes={FILTROS_LADO} valor={filtroLado} onMudar={setFiltroLado} />
              <GrupoChips nome="Gráfico" opcoes={FILTROS_TF} valor={filtroTf} onMudar={setFiltroTf} />
              <GrupoChips nome="Ordem" opcoes={ORDENS} valor={ordem} onMudar={setOrdem} />
            </div>

            {dados.ativosCarregando ? (
              <div className="esqueleto-linhas" role="status" aria-label="Carregando as moedas">
                {[1, 2].map((i) => <div key={i} className="esqueleto-linha" />)}
              </div>
            ) : dados.ativosErro ? (
              <div className="aviso" role="alert" data-tom="atencao">
                <CircleAlert size={17} aria-hidden="true" />
                <span>Não foi possível carregar as moedas monitoradas agora. Use “Tentar de novo” acima.</span>
              </div>
            ) : ativos.length === 0 && linhasExtras.length === 0 ? (
              <p className="vazio">
                Nenhuma moeda monitorada. <Link to="/assets" className="link">Ir para Ativos</Link> para adicionar pares.
              </p>
            ) : linhasOps.length === 0 ? (
              <p className="vazio" data-testid="ronda-sem-operacoes">
                {incerto ? '—' : linhas.length === 0 ? 'Nenhuma moeda encontrada com esses filtros.' : 'Nenhuma operação aberta agora.'}
              </p>
            ) : (
              <TabelaOperacoes
                rotulo="Operações abertas"
                linhas={linhasOps}
                agoraMs={agoraMs}
                lente={lente}
                atencao={atencao}
                pendentes={pendentesLista}
                abertas={abertas}
                onAlternar={alternar}
                variacoes={dados.variacoes}
                onTudoSobre={setTudoSobre}
                revisar={revisar}
                revisando={revisarM.isPending}
              />
            )}
            {lente === LENTES.COMPLETO && carteiraTexto && <p className="carteira" data-testid="ronda-carteira">{carteiraTexto}</p>}
            <p className="secao-links">
              <Link to="/trades" className="link-seta">Ver tudo em Trades<ChevronRight size={16} aria-hidden="true" /></Link>
            </p>
          </section>

          <LinhaEvento
            estado={estadoEvento}
            agoraMs={agoraMs}
            carregando={agendaCarregando}
            agendaDisponivel={faixa.agendaDisponivel}
            aberto={maisAberto}
            idCorpo="ronda-cap-mais"
            onAbrir={abrirAgenda}
          />

          {!dados.ativosCarregando && !dados.ativosErro && (ativos.length > 0) && (
            <section aria-labelledby="ronda-t-outras" className="secao secao-moedas">
              <div className="secao-cabeca">
                <h2 id="ronda-t-outras" className="secao-titulo">Moedas vigiadas <span className="numero">({contagemOutras})</span></h2>
              </div>
              {linhasOutras.length === 0 ? (
                <p className="vazio">{linhas.length === 0 ? 'Nenhuma moeda encontrada com esses filtros.' : 'Todas as moedas vigiadas têm operação aberta.'}</p>
              ) : (
                <TabelaOutras
                  rotulo="Moedas vigiadas"
                  linhas={linhasOutras}
                  agoraMs={agoraMs}
                  lente={lente}
                  atencao={atencao}
                  pendentes={pendentesLista}
                  abertas={abertas}
                  onAlternar={alternar}
                  variacoes={dados.variacoes}
                  onTudoSobre={setTudoSobre}
                  revisar={revisar}
                  revisando={revisarM.isPending}
                />
              )}
              <p className="secao-links">
                <Link to="/alerts" className="link-seta">Ver todos os avisos<ChevronRight size={16} aria-hidden="true" /></Link>
                <Link to="/assets" className="link-seta">Gerenciar em Ativos<ChevronRight size={16} aria-hidden="true" /></Link>
              </p>
            </section>
          )}

        </div>

        <div className="capitulos">
          {/* PASSO 2/3: mover para Histórico/Relatório. Por enquanto, tudo o que SÓ existe no Dashboard (agenda completa, desempenho, conta virtual,
              confiança ao vivo, correlação, análise preditiva) fica neste único capítulo recolhido. */}
          <Capitulo
            id="ronda-cap-mais"
            aberto={maisAberto}
            onMudar={setMaisAberto}
            titulo="Mais análises"
            resumo={resumoMaisAnalises({
              carregando: dados.carregando,
              indisponivel: dados.operacoesIndisponiveis,
              agendaCarregando,
              operacoes,
              evento: estadoEvento.evento,
              agendaDisponivel: faixa.agendaDisponivel,
              agoraMs,
            })}
          >
            <Parte id="ronda-agenda" titulo="Agenda dos EUA e últimas divulgações" legado>
              <MarketContextBand />
            </Parte>
            <Parte titulo="Desempenho" legado>
              <p className="nota">{dados.operacoesIndisponiveis ? 'Não foi possível carregar as operações agora.' : dados.carregando ? 'Carregando…' : resumoDoDesempenho(operacoes, (o) => classifyOutcome(o))}</p>
              <div className="ronda-legado-pilha">
                <div className="ronda-legado-duas"><PerformanceOverview /><WeeklySummary /></div>
                <div className="ronda-legado-duas"><PerformanceMetricsBar activeOpsCount={operacoes.filter((o) => STATUS_ATIVOS.includes(o.status)).length} /><VirtualAccountCard /></div>
                <LiveConfidenceCard />
                <CorrelationWidget />
              </div>
            </Parte>
            <Parte titulo="Análise preditiva" legado>
              <p className="nota">
                {dados.sinaisIndisponiveis
                  ? 'Não foi possível carregar os avisos agora.'
                  : dados.carregando ? 'Carregando…'
                    : `Compara o aviso mais forte de cada moeda com operações parecidas do passado (${new Set(sinais.filter((s) => s.source === 'range_filter').map((s) => s.asset_id)).size} moedas com aviso).`}
              </p>
              <PredictiveAnalysis recentSignals={sinais} signalsUnavailable={dados.sinaisIndisponiveis} />
            </Parte>
          </Capitulo>

          <Capitulo
            titulo="Como o sistema enxerga"
            resumo={dados.ativosCarregando ? '—' : dados.ativosErro ? 'não foi possível verificar' : `${saude.problemCount > 0 ? `${saude.problemCount} ${saude.problemCount === 1 ? 'moeda com problema' : 'moedas com problema'}` : 'dados em dia'}; Telegram ${isTelegramConfigured() ? 'ativo' : 'não configurado'}`}
          >
            <ConteudoSistema
              ativos={ativos}
              ativosCarregando={dados.ativosCarregando}
              ativosErro={dados.ativosErro}
              agoraMs={agoraMs}
              resumo={resumo}
              onConfigurarTelegram={() => setTelegramAberto(true)}
            />
          </Capitulo>
        </div>

        <footer className="rodape">
          <p className="nota">O painel só lê e avisa: não envia ordens.</p>
          <button type="button" className="botao botao-texto" onClick={reportarProblema}>Reportar problema</button>
        </footer>
      </div>
    </div>
  );
}
