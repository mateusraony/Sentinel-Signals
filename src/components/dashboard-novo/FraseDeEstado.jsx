import React, { useId, useState } from 'react';
import { ShieldCheck, TriangleAlert, Loader, CloudOff, Eye, ChevronDown } from 'lucide-react';
import { fraseDeEstado, contadoresDoTopo, linhasDosNumeros } from './ronda';
import { summarizeDataHealth, formatAge } from '@/lib/assetDataQuality';

const ICONES = {
  ok: ShieldCheck,
  calmo: Eye,
  atencao: TriangleAlert,
  erro: CloudOff,
  carregando: Loader,
};

/**
 * O topo da tela: a frase de estado (responde "preciso fazer algo agora?"), os 3 contadores grandes, a linha de risco da carteira e o
 * "Ver os números" (recolhido, com as definições em linguagem simples). O texto da frase vem de `fraseDeEstado` (função pura, testada).
 * O LEMBRETE dos sinais para conferir é uma frase à parte, sem alarme: nunca disputa a atenção com o estado.
 */
export default function FraseDeEstado({ entrada, resumo, ativos, agoraMs, onTentarDeNovo, opsAbertas, carteiraTexto, onVerLembretes }) {
  const [numerosAbertos, setNumerosAbertos] = useState(false);
  const idNumeros = useId();
  const { tom, texto, lembrete } = fraseDeEstado(entrada);
  const Icone = ICONES[tom] ?? Eye;
  const saude = summarizeDataHealth(ativos, agoraMs);
  const incerto = entrada.carregando || entrada.erro;
  const contadores = contadoresDoTopo({ opsAbertas, resumo });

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
          <Icone className={tom === 'carregando' ? 'ronda-gira' : ''} size={24} strokeWidth={2} />
        </span>
        <div className="ronda-frase-textos" role="status" aria-live="polite">
          <p className="ronda-frase">{texto}</p>
          {lembrete && (
            <p className="ronda-lembrete" data-testid="ronda-lembrete">
              {lembrete}{' '}
              {onVerLembretes && <button type="button" className="ronda-link ronda-link-botao" onClick={onVerLembretes}>Ver os sinais</button>}
            </p>
          )}
        </div>
      </div>
      {tom === 'erro' && (
        <button type="button" className="ronda-botao" onClick={onTentarDeNovo}>Tentar de novo</button>
      )}

      <ul className="ronda-contadores" aria-label="Resumo em três números">
        {contadores.map((c) => (
          <li key={c.id} className="ronda-contador" data-testid={`ronda-contador-${c.id}`}>
            <span className="ronda-contador-valor ronda-numero">{c.valor}</span>
            <span className="ronda-contador-rotulo">{c.rotulo}</span>
          </li>
        ))}
      </ul>

      <div className="ronda-estado-rodape">
        <div className="ronda-estado-rodape-textos">
          {carteiraTexto && <p className="ronda-carteira" data-testid="ronda-carteira">{carteiraTexto}</p>}
          <p className="ronda-apoio">{scan ? `${scan} ` : ''}Só informa: nenhuma ordem real é enviada.</p>
        </div>
        <button type="button" className="ronda-botao ronda-botao-leve" aria-expanded={numerosAbertos} aria-controls={idNumeros} onClick={() => setNumerosAbertos((v) => !v)}>
          Ver os números
          <ChevronDown size={16} aria-hidden="true" className="ronda-chevron" data-aberto={numerosAbertos ? 'sim' : 'nao'} />
        </button>
      </div>

      <dl id={idNumeros} className="ronda-numeros" data-testid="ronda-resumo" hidden={!numerosAbertos}>
        {linhasDosNumeros(resumo).map((l) => (
          <div key={l.id} className="ronda-numeros-linha">
            <dt>{l.termo}</dt>
            <dd>
              <strong className="ronda-numero">{l.valor}</strong>{l.nomes ? ` ${l.nomes}` : ''}
              <span className="ronda-nota">{l.explicacao}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
