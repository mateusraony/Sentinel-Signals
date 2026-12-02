import React from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert } from 'lucide-react';
import { phaseCopy, rejectionCopy } from '@/lib/signalStatus';
import { signalCardStyle } from '@/lib/assetCardSignalStyle';
import { shortSourceLabel } from '@/lib/signalSourceLabels';
import { agreementLabel } from '@/lib/ruleAgreement';
import TokenIcon from '@/components/TokenIcon';
import { tresFrasesDaOperacao, haQuanto, curto } from './ronda';
import { Dado } from './Pecas';

const PRIORIDADE_TEXTO = { high: 'Alta', medium: 'Média', low: 'Baixa' };
const msDe = (iso) => { const t = new Date(iso).getTime(); return Number.isFinite(t) ? t : null; };

/** Mesmos limites do widget de verificação atual: 2 h em destaque, 6 h em destaque forte. O texto ("há 8 dias") continua sendo a pista principal. */
export function idadeDoSinal(criadoMs, agoraMs) {
  if (criadoMs === null) return 'nova';
  const horas = (agoraMs - criadoMs) / 3600000;
  return horas >= 6 ? 'velha' : horas >= 2 ? 'media' : 'nova';
}

/**
 * Um lembrete ("Para você conferir"): moeda, lado, gráfico, idade, nota, fonte, motivo e os dois botões em TEXTO de 44 px
 * ("Marcar como visto" e "Ignorar"). Só organiza a lista: nunca muda uma operação. Usado na gaveta de lembretes, na linha aberta e em "Tudo sobre".
 */
export function Lembrete({ tarefa, agoraMs, revisar, revisando }) {
  const t = tarefa;
  const lado = t.signal_type === 'SELL' ? 'venda' : 'compra';
  const nota = Number.isFinite(t.score) && t.score > 0 ? agreementLabel({ score: t.score }) : null;
  return (
    <li className="lembrete">
      <div className="lembrete-topo">
        <TokenIcon symbol={t.symbol} size={20} />
        <span className="lembrete-nome">{curto(t.symbol)}, aviso de {lado}{t.timeframe ? ` no ${String(t.timeframe).toUpperCase()}` : ''}</span>
      </div>
      <p className="nota">
        <span className="idade" data-idade={idadeDoSinal(msDe(t.created_date), agoraMs)}>{haQuanto(msDe(t.created_date), agoraMs)}</span>
        {nota && !String(t.reason ?? '').includes(String(t.score)) ? `, nota ${t.score}/100` : ''}
        {t.source ? `, fonte ${shortSourceLabel(t.source)}` : ''}
        {t.reason ? `. ${t.reason}` : ''}
      </p>
      <div className="lembrete-botoes">
        <button type="button" className="botao botao-texto" disabled={revisando} onClick={() => revisar({ id: t.id, status: 'reviewed' })}>Marcar como visto</button>
        <button type="button" className="botao botao-texto" disabled={revisando} onClick={() => revisar({ id: t.id, status: 'skipped' })}>Ignorar</button>
      </div>
    </li>
  );
}

/** O que a linha aberta mostra de uma moeda COM aviso e sem operação (mesmo conteúdo da v2: o aviso, a prioridade, por que ainda não virou operação). */
function PrimeiroNivelAviso({ linha }) {
  const { sinal, fase } = linha;
  const tf = sinal.timeframe ? String(sinal.timeframe).toUpperCase() : '—';
  const copia = fase ? phaseCopy(fase.phase) : null;
  const motivo = fase && signalCardStyle(fase.phase)?.showReason ? rejectionCopy(sinal, fase.phase) : null;
  return (
    <>
      <dl className="dados">
        <Dado rotulo="Aviso">
          <span>{sinal.signal_type === 'SELL' ? 'Venda' : 'Compra'} no gráfico de {tf}</span>
          {sinal.reason && <span className="nota">{sinal.reason}</span>}
        </Dado>
        <Dado rotulo="Prioridade"><span>{PRIORIDADE_TEXTO[sinal.priority] ?? 'Baixa'}</span></Dado>
        {motivo && (
          <Dado rotulo="Por que ainda não virou operação">
            <span>{motivo.chip}</span>
            <span className="nota">{motivo.detail}</span>
          </Dado>
        )}
      </dl>
      {copia && <p className="nota tranquilizar">{copia.reassurance}</p>}
    </>
  );
}

/**
 * O segundo nível: a tira aberta. Três frases simples (ou o aviso), o que exige atenção por extenso, os lembretes DESTA moeda com os botões,
 * e UM botão de detalhe: "Tudo sobre ETH" (a gaveta, terceiro nível). O caminho é sempre: lente → a linha abre → a gaveta.
 */
export default function DetalheDaLinha({ linha, agoraMs, lente, atencao, pendentes, onTudoSobre, revisar, revisando }) {
  const { op, sinal } = linha;
  const frases = op ? tresFrasesDaOperacao(op, linha.preco, lente) : null;
  return (
    <div className="detalhe">
      {atencao && (
        <ul className="detalhe-atencao">
          {atencao.textos.map((tx) => (
            <li key={tx}><CircleAlert size={17} aria-hidden="true" /><span><strong>Atenção.</strong> {tx}</span></li>
          ))}
        </ul>
      )}
      {frases ? (
        <ul className="tres">
          {frases.map((f) => (
            <li key={f.chave} className="tres-item" data-chave={f.chave}>
              <span className="tres-titulo">{f.titulo}</span>
              <span className="tres-texto">{f.texto}</span>
            </li>
          ))}
        </ul>
      ) : sinal ? <PrimeiroNivelAviso linha={linha} /> : (
        <p className="nota tranquilizar">Nenhum aviso recente nesta moeda. O app segue vigiando e avisa quando surgir um sinal.</p>
      )}

      {pendentes.length > 0 && (
        <div className="detalhe-lembretes">
          <h4 className="detalhe-subtitulo">Sinais para conferir ({pendentes.length})</h4>
          <ul className="lembretes">
            {pendentes.map((t) => <Lembrete key={t.id} tarefa={t} agoraMs={agoraMs} revisar={revisar} revisando={revisando} />)}
          </ul>
        </div>
      )}

      <div className="acoes">
        {linha.ativo.desativada ? (
          <p className="nota desativada">Esta moeda está desativada em Ativos. <Link to="/assets" className="link">Reativar em Ativos</Link> para ver os detalhes técnicos e o cartão completo.</p>
        ) : (
          <button type="button" className="botao botao-forte" aria-haspopup="dialog" onClick={() => onTudoSobre(linha)}>
            Tudo sobre {linha.simbolo}
          </button>
        )}
        {op && <Link to="/trades" className="link">Ver em Operações</Link>}
      </div>
    </div>
  );
}
