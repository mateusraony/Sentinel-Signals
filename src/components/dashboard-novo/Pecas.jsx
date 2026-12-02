import React, { useId, useState } from 'react';
import { CircleHelp, ArrowUp, ArrowDown, Minus } from 'lucide-react';
import { useFundingRate } from '@/hooks/useFundingRate';
import { fmtPctComSinal } from './ronda';

/** "Nota 88 de 100" + o "?" que explica o que a nota significa. O texto abre embaixo (funciona igual no toque e no teclado). */
export function NotaComAjuda({ nota }) {
  const [aberta, setAberta] = useState(false);
  const id = useId();
  if (!nota) return <span>—</span>;
  return (
    <span className="ronda-nota-ajuda">
      <span className="ronda-nota-linha">
        <span className="numero">{nota}/100</span>
        <button type="button" className="ajuda" aria-expanded={aberta} aria-controls={id} aria-label="O que significa a nota de 0 a 100?" onClick={() => setAberta((v) => !v)}>
          <CircleHelp size={16} aria-hidden="true" />
        </button>
      </span>
      <span id={id} hidden={!aberta} className="nota ajuda-texto">
        Quantas regras do app estão a favor do aviso. Não é a chance de ganhar: um aviso com nota alta também pode dar errado.
      </span>
    </span>
  );
}

/** Um dado com rótulo (lista de definição). */
export function Dado({ rotulo, children }) {
  return (
    <div className="dado">
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Funding rate (Futures); só existe dentro da gaveta aberta (o hook só roda aqui). Sem dado: não desenha nada. */
export function FundingDado({ symbol }) {
  const { fundingRate } = useFundingRate(symbol);
  if (fundingRate === null || fundingRate === undefined) return null;
  return (
    <Dado rotulo="Funding (Futures)">
      <span className="numero">{fmtPctComSinal(fundingRate * 100, 4)}</span>
      <span className="nota">taxa entre compradores e vendedores a cada 8 h; só informação</span>
    </Dado>
  );
}

export function VariacaoDado({ variacao }) {
  if (!variacao?.available) return null;
  return (
    <Dado rotulo="Variação em 24 h">
      <span className="numero resultado" data-tom={variacao.tone === 'up' ? 'ganho' : variacao.tone === 'down' ? 'perda' : 'neutro'}>
        {variacao.tone === 'up' && <ArrowUp size={14} aria-hidden="true" />}
        {variacao.tone === 'down' && <ArrowDown size={14} aria-hidden="true" />}
        {fmtPctComSinal(variacao.pct)}
      </span>
      <span className="nota">{variacao.stale ? 'dado desatualizado' : 'preço da moeda nas últimas 24 h (Futures)'}</span>
    </Dado>
  );
}

function SetaDoTimeframe({ estados, tf }) {
  const s = estados.find((e) => e.timeframe === tf);
  if (!s) return <li className="tf" data-dir="nenhum"><span className="tf-nome">{tf.toUpperCase()}</span> sem leitura</li>;
  const dir = s.rf_direction;
  const Seta = dir === 1 ? ArrowUp : dir === -1 ? ArrowDown : Minus;
  const texto = dir === 1 ? 'alta' : dir === -1 ? 'baixa' : 'neutro';
  return (
    <li className="tf" data-dir={texto}>
      <span className="tf-nome">{tf.toUpperCase()}</span>
      <Seta size={14} aria-hidden="true" />
      {texto}
    </li>
  );
}

/** Tendência por gráfico (1H, 4H, 1D) em palavras. */
export function Timeframes({ estados }) {
  return (
    <ul className="tfs" aria-label="Tendência por gráfico (1 hora, 4 horas e 1 dia)">
      {['1h', '4h', '1d'].map((tf) => <SetaDoTimeframe key={tf} estados={estados} tf={tf} />)}
    </ul>
  );
}
