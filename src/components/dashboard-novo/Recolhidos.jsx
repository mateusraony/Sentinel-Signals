import React, { useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Uma barra recolhível: o título e um RESUMO DE UMA LINHA ficam sempre visíveis; o conteúdo só é montado na primeira
 * abertura (não busca dados à toa) e depois continua montado, só escondido — assim componentes com estado próprio (seleções,
 * gráficos) não perdem o que o usuário escolheu ao fechar e reabrir.
 * O conteúdo antigo (cores fixas para fundo escuro) vai dentro de `.ronda-legado`, uma "ilha" que mantém a leitura em qualquer tema.
 */
export default function BarraRecolhivel({ titulo, resumo, children, padraoAberta = false, legado = true }) {
  const [aberta, setAberta] = useState(padraoAberta);
  const jaAbriu = useRef(padraoAberta);
  if (aberta) jaAbriu.current = true;
  const idCorpo = useId();
  return (
    <section className="ronda-barra" aria-label={titulo} data-aberta={aberta ? 'sim' : 'nao'}>
      <h3 className="ronda-barra-titulo">
        <button type="button" className="ronda-barra-botao" aria-expanded={aberta} aria-controls={idCorpo} onClick={() => setAberta((v) => !v)}>
          <span className="ronda-barra-textos">
            <span className="ronda-barra-nome">{titulo}</span>
            <span className="ronda-barra-resumo">{resumo}</span>
          </span>
          <ChevronDown size={20} aria-hidden="true" className="ronda-chevron" />
        </button>
      </h3>
      <div id={idCorpo} hidden={!aberta} className="ronda-barra-corpo">
        {jaAbriu.current && (legado ? <div className="ronda-legado">{children}</div> : children)}
      </div>
    </section>
  );
}
