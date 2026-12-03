import React, { useId, useRef, useState } from 'react';
import { ChevronDown, BellRing, BellOff, CircleCheck, TriangleAlert } from 'lucide-react';
import TokenIcon from '@/components/TokenIcon';
import { summarizeDataHealth, formatAge } from '@/lib/assetDataQuality';
import { isTelegramConfigured } from '@/lib/telegram';
import { SCAN_CADENCE_MIN } from '@/lib/pollingIntervals';
import { ASSET_STALE_GRACE_MIN } from '@/lib/assetHealthcheck';
import { haQuanto, linhasDosNumeros } from './ronda';
import { Desfecho } from './Marcas';

/**
 * Um CAPÍTULO da parte de baixo da tela (sem número): o título e um RESUMO DE UMA LINHA, ao vivo, ficam sempre visíveis; o conteúdo só é montado
 * na primeira abertura (não busca dados à toa) e depois continua montado, só escondido — assim componentes com estado próprio (seleções, gráficos)
 * não perdem o que o usuário escolheu ao fechar e reabrir. O conteúdo antigo (cores fixas para fundo escuro) vai dentro da "ilha" `.ronda-legado`.
 *
 * @param {{ titulo: any, resumo: any, children: any, padraoAberto?: boolean, aberto?: boolean, onMudar?: (aberto: boolean) => void, id?: string }} props
 */
export function Capitulo({ titulo, resumo, children, padraoAberto = false, aberto: abertoFora, onMudar, id }) {
  const [dentro, setDentro] = useState(padraoAberto);
  const controlado = abertoFora !== undefined; // a linha "Próximo evento importante" abre "O que vem" de fora
  const aberto = controlado ? abertoFora : dentro;
  const jaAbriu = useRef(padraoAberto);
  if (aberto) jaAbriu.current = true;
  const idCorpo = useId();
  const alternar = () => {
    if (!controlado) setDentro(!aberto);
    onMudar?.(!aberto);
  };
  return (
    <section className="capitulo" id={id} aria-label={titulo} data-aberto={aberto ? 'sim' : 'nao'}>
      <h2 className="capitulo-titulo">
        <button type="button" className="capitulo-botao" aria-expanded={aberto} aria-controls={idCorpo} onClick={alternar}>
          <span className="capitulo-textos">
            <span className="capitulo-nome">{titulo}</span>
            <span className="capitulo-resumo">{resumo}</span>
          </span>
          <ChevronDown size={20} aria-hidden="true" className="chevron" />
        </button>
      </h2>
      <div id={idCorpo} hidden={!aberto} className="capitulo-corpo">
        {jaAbriu.current && children}
      </div>
    </section>
  );
}

/** Uma parte dentro de um capítulo (título pequeno + conteúdo). */
export function Parte({ titulo, children, legado = false }) {
  return (
    <section className="parte" aria-label={titulo}>
      <h3 className="parte-titulo">{titulo}</h3>
      {legado ? <div className="ronda-legado">{children}</div> : children}
    </section>
  );
}

/** As operações encerradas nas últimas 24 h (✓/✕ e o desfecho por extenso). */
export function ListaEncerradas({ encerradas, agoraMs, carregando, indisponivel }) {
  if (indisponivel) return <p className="vazio">Não foi possível carregar as operações agora.</p>;
  if (carregando) return <p className="vazio">—</p>;
  if (encerradas.length === 0) return <p className="vazio">Nenhuma operação encerrada nas últimas 24 horas.</p>;
  return (
    <ul className="encerradas">
      {[...encerradas].reverse().map((b) => {
        const resultado = b.resultado === 'WIN' ? 'ganho' : b.resultado === 'LOSS' ? 'perda' : 'zero';
        return (
          <li key={b.id} className="encerrada" data-resultado={resultado}>
            <span className="encerrada-marca"><Desfecho resultado={resultado} /></span>
            <TokenIcon symbol={`${b.simbolo}USDT`} size={20} />
            <span>
              <strong>{b.simbolo}</strong>, operação de {b.lado}: {b.desfecho.texto}
              {resultado === 'ganho' ? ', com ganho' : resultado === 'perda' ? ', com perda' : ', no zero a zero'}.
              <span className="nota"> Encerrada {haQuanto(b.fimMs, agoraMs)}{b.tp1 ? '; a 1ª meta já tinha saído' : ''}.</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** "Como o sistema enxerga": saúde dos dados, Telegram, de onde vêm os números e os números do painel (o que o antigo "Ver os números" mostrava). */
export function ConteudoSistema({ ativos, ativosCarregando, ativosErro, agoraMs, resumo, onConfigurarTelegram }) {
  const [origemAberta, setOrigemAberta] = useState(false);
  const idOrigem = useId();
  const saude = summarizeDataHealth(ativos, agoraMs);
  const telegramAtivo = isTelegramConfigured();
  return (
    <>
      <Parte titulo="Saúde dos dados">
        {ativosCarregando && <p className="nota" role="status">Verificando…</p>}
        {!ativosCarregando && ativosErro && <p className="nota">Não foi possível verificar agora porque as moedas não carregaram.</p>}
        {!ativosCarregando && !ativosErro && saude.status === 'empty' && <p className="nota">Nenhuma moeda ligada.</p>}
        {!ativosCarregando && !ativosErro && saude.status !== 'empty' && (
          <p className="saude" data-tom={saude.status === 'ok' ? 'ok' : 'atencao'}>
            {saude.status === 'ok' ? <CircleCheck size={17} aria-hidden="true" /> : <TriangleAlert size={17} aria-hidden="true" />}
            <span>
              {saude.lastScanAgeMin === null ? 'Sem leitura ainda' : saude.lastScanAgeMin === 0 ? 'Último scan agora' : `Último scan há ${formatAge(saude.lastScanAgeMin)}`}
              {saude.problemCount === 0 ? ': tudo em dia.' : `: ${saude.problemCount} ${saude.problemCount === 1 ? 'moeda com problema' : 'moedas com problema'} (veja a seta de atenção na tira da moeda).`}
            </span>
          </p>
        )}
        <button type="button" className="botao botao-texto" aria-expanded={origemAberta} aria-controls={idOrigem} onClick={() => setOrigemAberta((v) => !v)}>
          De onde vêm os dados?
        </button>
        <p id={idOrigem} hidden={!origemAberta} className="nota">
          Preços e indicadores vêm da última leitura salva no banco, normalmente do scan automático (a cada ~{SCAN_CADENCE_MIN} min, via Binance Spot).
          Se esta aba ficar aberta por mais de 1 h, o próprio navegador também roda um scan (Binance Futures) que pode atualizar por último.
          As duas fontes costumam ficar bem próximas, mas podem divergir um pouco. “Com problema” = moeda atrasada (mais de {ASSET_STALE_GRACE_MIN} min sem leitura),
          com falha de leitura ou ainda nunca lida.
        </p>
      </Parte>
      <Parte titulo="Telegram">
        <p className="saude">
          {telegramAtivo ? <BellRing size={17} aria-hidden="true" /> : <BellOff size={17} aria-hidden="true" />}
          <span>
            {telegramAtivo
              ? 'Telegram ativo: os avisos de compra e venda chegam enquanto esta aba estiver aberta.'
              : 'Telegram não configurado neste navegador: os avisos ao vivo não chegam ao seu Telegram.'}
          </span>
        </p>
        <button type="button" className="botao" onClick={onConfigurarTelegram}>{telegramAtivo ? 'Ajustar Telegram' : 'Configurar Telegram'}</button>
      </Parte>
      <Parte titulo="Os números do painel">
        <dl className="numeros" data-testid="ronda-resumo">
          {linhasDosNumeros(resumo).map((l) => (
            <div key={l.id} className="numeros-linha">
              <dt>{l.termo}</dt>
              <dd>
                <strong className="numero">{l.valor}{l.nomes ? `: ${l.nomes}` : ''}</strong>
                <span className="nota">{l.explicacao}</span>
              </dd>
            </div>
          ))}
        </dl>
      </Parte>
    </>
  );
}
