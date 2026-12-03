import React, { useId, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Link } from 'react-router-dom';
import { X, TriangleAlert, CircleCheck, ChevronRight } from 'lucide-react';
import AssetCard from '@/components/dashboard/AssetCard';
import { fmtR, fmtPreco, fmtPctComSinal, colunasDaOperacao, dataHoraBrt, tresFrasesDaOperacao, TEXTO_DO_R } from './ronda';
import { VOCAB, LENTES, notaDaProtecao } from './leitura';
import { NotaComAjuda, Dado, FundingDado, VariacaoDado, Timeframes } from './Pecas';
import { BarraDaOperacao } from './BarraDaOperacao';
import { Lembrete } from './DetalheDaLinha';

/**
 * Uma gaveta lateral (terceiro nível). Feita com o Dialog do Radix (foco preso, Esc fecha, foco volta para quem abriu), e montada DENTRO da
 * raiz da tela (`container`) para herdar as cores do tema. No celular ocupa a largura toda.
 */
export function Gaveta({ aberta, onFechar, titulo, descricao, container, children }) {
  return (
    <Dialog.Root open={aberta} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <Dialog.Portal container={container ?? undefined}>
        <Dialog.Overlay className="gaveta-fundo" />
        <Dialog.Content className="gaveta" aria-describedby="gaveta-descricao">
          <header className="gaveta-cabeca">
            <Dialog.Title className="gaveta-titulo">{titulo}</Dialog.Title>
            <Dialog.Close className="botao botao-texto gaveta-fechar" aria-label="Fechar">
              <X size={18} aria-hidden="true" />Fechar
            </Dialog.Close>
          </header>
          <Dialog.Description id="gaveta-descricao" className="nota gaveta-descricao">{descricao}</Dialog.Description>
          <div className="gaveta-corpo">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** "Tudo sobre ETH": o terceiro nível. Resumo em palavras, números, leitura de mercado, lembretes da moeda, cartão completo e o painel técnico. */
export function TudoSobre({ linha, agoraMs, lente, variacao, pendentes, revisar, revisando, operacoesIndisponiveis, onAbrirTecnico }) {
  const [classico, setClassico] = useState(false);
  const idClassico = useId();
  const { op, sinal, estados, nota } = linha;
  const c = op ? colunasDaOperacao(op, linha.preco, agoraMs) : null;
  const frases = op ? tresFrasesDaOperacao(op, linha.preco, lente) : null;
  const ultimo = estados.find((e) => e.timeframe === '1h') ?? estados[0];
  const v = VOCAB[lente];
  const completo = lente === LENTES.COMPLETO;
  return (
    <div className="tudo">
      {frases && (
        <section aria-label="Em palavras simples">
          <h3 className="detalhe-subtitulo">Em palavras simples</h3>
          <ul className="tres tres-coluna">
            {frases.map((f) => (
              <li key={f.chave} className="tres-item">
                <span className="tres-titulo">{f.titulo}</span>
                <span className="tres-texto">{f.texto}</span>
              </li>
            ))}
          </ul>
          <BarraDaOperacao op={op} preco={linha.preco} lente={lente} />
        </section>
      )}

      <section aria-label="Números">
        <h3 className="detalhe-subtitulo">Os números</h3>
        <dl className="dados">
          {c && (
            <>
              <Dado rotulo={v.resultado === 'Agora' ? 'Resultado agora' : v.resultado}>
                <span className="numero">{c.pct === null ? '—' : fmtPctComSinal(c.pct)}</span>
                <span className="nota">desde a entrada, sem contar taxas</span>
              </Dado>
              {completo && (
                <Dado rotulo="Resultado em R">
                  <span className="numero">{fmtR(c.r, 2, true)}</span>
                  <span className="nota">{TEXTO_DO_R}</span>
                </Dado>
              )}
              <Dado rotulo={v.stop}>
                <span className="numero">{fmtPreco(c.stop.preco)}</span>
                <span className="nota">{notaDaProtecao(op, lente)}</span>
              </Dado>
              <Dado rotulo={v.tp1}>
                <span className="numero">{fmtPreco(c.alvo1.preco)}</span>
                <span className="nota">{c.alvo1.saiu ? 'já saiu' : 'ainda não saiu'}</span>
              </Dado>
              <Dado rotulo={v.tp2}>
                <span className="numero">{fmtPreco(c.alvo2.preco)}</span>
                <span className="nota">{c.alvo2.saiu ? 'já saiu' : 'ainda não saiu'}</span>
              </Dado>
              {op.created_date && (
                <Dado rotulo="Aberta desde">
                  <span className="numero">{dataHoraBrt(new Date(op.created_date).getTime())}</span>
                  <span className="nota">horário de Brasília; aberta há {c.aberta ?? '—'}</span>
                </Dado>
              )}
              {completo && Number.isFinite(op.mfe_r) && <Dado rotulo="Melhor ponto até agora"><span className="numero">{fmtR(op.mfe_r, 2, true)}</span></Dado>}
              {completo && Number.isFinite(op.mae_r) && <Dado rotulo="Pior ponto até agora"><span className="numero">{fmtR(op.mae_r, 2, true)}</span></Dado>}
            </>
          )}
          <Dado rotulo="Nota do aviso"><NotaComAjuda nota={nota} /></Dado>
          {!op && sinal && <Dado rotulo="Preço no aviso"><span className="numero">{fmtPreco(sinal.price_at_signal)}</span></Dado>}
          {!op && ultimo && (
            <Dado rotulo="Último fechamento">
              <span className="numero">{fmtPreco(ultimo.last_close)}</span>
              <span className="nota">vela de {String(ultimo.timeframe).toUpperCase()}</span>
            </Dado>
          )}
        </dl>
      </section>

      <section aria-label="Leitura do mercado">
        <h3 className="detalhe-subtitulo">Leitura do mercado</h3>
        <dl className="dados">
          <VariacaoDado variacao={variacao} />
          <FundingDado symbol={linha.ativo.symbol} />
        </dl>
        <Timeframes estados={estados} />
      </section>

      {pendentes.length > 0 && (
        <section aria-label="Lembretes">
          <h3 className="detalhe-subtitulo">Lembretes ({pendentes.length})</h3>
          <ul className="lembretes">
            {pendentes.map((t) => <Lembrete key={t.id} tarefa={t} agoraMs={agoraMs} revisar={revisar} revisando={revisando} />)}
          </ul>
        </section>
      )}

      <section aria-label="Mais fundo">
        <h3 className="detalhe-subtitulo">Mais fundo</h3>
        <div className="acoes">
          <button type="button" className="botao" aria-expanded={classico} aria-controls={idClassico} onClick={() => setClassico((x) => !x)}>
            {classico ? 'Esconder o cartão completo' : 'Cartão completo (indicadores, distância até a linha, simular entrada)'}
          </button>
          <button type="button" className="botao" aria-haspopup="dialog" onClick={() => onAbrirTecnico(linha.ativo)}>Painel técnico (indicadores e histórico)</button>
          {op && <Link to="/trades" className="link">Ver em Operações</Link>}
        </div>
        <div id={idClassico} hidden={!classico}>
          {classico && (
            <div className="legado cartao-classico">
              <AssetCard
                asset={linha.ativo}
                states={linha.estados}
                latestSignal={linha.sinal ?? undefined}
                tradeOp={linha.op ?? undefined}
                tradeOpsUnavailable={operacoesIndisponiveis}
                onClick={() => onAbrirTecnico(linha.ativo)}
                expandAll
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/** A gaveta "Lembretes (N)": TODOS os lembretes pendentes com "Marcar como visto" e "Ignorar" (botões de texto de 44 px). */
export function ConteudoLembretes({ tarefas, pendentes, carregando, erro, onTentar, agoraMs, revisar, revisando }) {
  const conferidos = tarefas.length - pendentes.length;
  return (
    <div className="lembretes-gaveta">
      {erro && (
        <div className="aviso" role="alert" data-tom="atencao">
          <TriangleAlert size={17} aria-hidden="true" />
          <span>Não foi possível carregar os lembretes agora.</span>
          <button type="button" className="botao" onClick={onTentar}>Tentar de novo</button>
        </div>
      )}
      {carregando && <p className="nota" role="status">Carregando…</p>}
      {!erro && !carregando && pendentes.length === 0 && <p className="vazio-curto"><CircleCheck size={16} aria-hidden="true" /> Nenhum lembrete agora.</p>}
      <ul className="lembretes">
        {pendentes.map((t) => <Lembrete key={t.id} tarefa={t} agoraMs={agoraMs} revisar={revisar} revisando={revisando} />)}
      </ul>
      {tarefas.length > 0 && !erro && <p className="nota">{conferidos} de {tarefas.length} já conferidos.</p>}
      {pendentes.length > 0 && <p className="nota">Nota de 0 a 100: quantas regras do app estão a favor do aviso. Não é a chance de ganhar.</p>}
      <p className="secao-links"><Link to="/verification" className="link-seta">Abrir Verificação<ChevronRight size={16} aria-hidden="true" /></Link></p>
    </div>
  );
}
