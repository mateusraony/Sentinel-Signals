import React, { useState } from 'react';
import { ShieldCheck, TriangleAlert, Loader, CloudOff, Eye } from 'lucide-react';
import { fraseDeEstado, partesDoResumo } from './ronda';
import { summarizeDataHealth } from '@/lib/assetDataQuality';
import { formatAge } from '@/lib/assetDataQuality';

const ICONES = {
  ok: ShieldCheck,
  calmo: Eye,
  atencao: TriangleAlert,
  erro: CloudOff,
  carregando: Loader,
};

/**
 * A frase do topo: responde "preciso fazer algo agora?" em linguagem simples. O texto vem de `fraseDeEstado` (função pura,
 * testada). Embaixo, uma linha com o último scan e o resumo numérico (texto corrido, sem cara de botão).
 */
export default function FraseDeEstado({ entrada, resumo, ativos, agoraMs, onTentarDeNovo, desktop = true }) {
  // No celular o resumo em números começa recolhido (para a frase, a atenção e a faixa aparecerem logo); no computador fica sempre aberto.
  const [resumoAberto, setResumoAberto] = useState(false);
  const mostraResumo = desktop || resumoAberto;
  const { tom, texto } = fraseDeEstado(entrada);
  const Icone = ICONES[tom] ?? Eye;
  const saude = summarizeDataHealth(ativos, agoraMs);
  const incerto = entrada.carregando || entrada.erro;

  let scan = null;
  if (!incerto && saude.status !== 'empty') {
    scan = saude.lastScanAgeMin === null
      ? 'Ainda sem leitura de preços.'
      : `Último scan ${saude.lastScanAgeMin === 0 ? 'agora' : `há ${formatAge(saude.lastScanAgeMin)}`}${saude.problemCount > 0 ? `, com ${saude.problemCount} ${saude.problemCount === 1 ? 'moeda com problema' : 'moedas com problema'}` : ', tudo em dia'}.`;
  }

  return (
    <div className="ronda-estado-corpo" data-tom={tom}>
      <div className="ronda-frase-linha">
        <span className="ronda-frase-icone" aria-hidden="true">
          <Icone className={tom === 'carregando' ? 'ronda-gira' : ''} size={26} strokeWidth={2} />
        </span>
        <p className="ronda-frase" role="status" aria-live="polite">{texto}</p>
      </div>
      {tom === 'erro' && (
        <button type="button" className="ronda-botao" onClick={onTentarDeNovo}>Tentar de novo</button>
      )}
      <p className="ronda-apoio">
        {scan ? `${scan} ` : ''}Este painel só informa: nenhuma ordem real é enviada à corretora.
      </p>
      {!desktop && (
        <button type="button" className="ronda-botao" aria-expanded={resumoAberto} aria-controls="ronda-resumo" onClick={() => setResumoAberto((v) => !v)}>
          {resumoAberto ? 'Esconder o resumo em números' : 'Ver o resumo em números'}
        </button>
      )}
      <p id="ronda-resumo" className="ronda-resumo" data-testid="ronda-resumo" hidden={!mostraResumo}>
        {partesDoResumo(resumo).map((frase, i) => (
          <React.Fragment key={i}>
            {frase.map((p, j) => (typeof p === 'string' ? p : <strong key={j} className="ronda-numero">{p.v}</strong>))}{' '}
          </React.Fragment>
        ))}
      </p>
    </div>
  );
}
