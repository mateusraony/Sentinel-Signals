# OpenTape — auditoria de fontes públicas e fila de Contexto V2 (20/12/2026)

**Estado: auditoria externa e planejamento, NÃO implementado.** O proprietário pediu o registro permanente das descobertas nos projetos responsáveis. Este documento complementa o item 285, addendum 44, e as linhas 5a–5c de `docs/roadmap.md`; não substitui CTX-V2-01…13. Nenhuma alteração no scanner, score, estratégias, ordens, banco, Telegram, workflows ou UI nesta rodada. Não há nova autorização de produção, de gastos ou de testes decisórios.

## 1. O que é OpenTape e o que foi observado

[Aplicação](https://opentape-nekt0.vercel.app/) — explorador de APIs públicas de mercado para aprender, consultar JSON e localizar fontes; não é uma corretora, um fornecedor exclusivo de dados nem uma estratégia comprovada.
[Repositório upstream](https://github.com/nekt0/free-trading-apis), revisão auditada [`fa9155f20717bc8382214d716fb40b324f8e7105`](https://github.com/nekt0/free-trading-apis/tree/fa9155f20717bc8382214d716fb40b324f8e7105) (19/12/2026). Blob Git do catálogo: `2d32d48a177d5d0e793a7815d20ec47afd1dbb41`. Código MIT; isso NÃO licencia automaticamente os dados das exchanges e terceiros.

Navegação auditada: Exchanges, Data Sources, All, Saved, busca/filtros; exemplos Python/JS/cURL; execução de consulta e JSON completo, Docs, copiar prompt, compartilhar; Charts (quatro moedas e janelas 24h/3d/7d), AI Outlook, Bot Prompts, MCP, download JSON do catálogo, SKILL.md e tutorial. 42 consultas GET públicas foram exercitadas na própria interface: 41 responderam HTTP 200/JSON; a consulta Bitstamp de trades do último minuto deu erro de rede duas vezes (não prova defeito permanente). Não houve auditoria semântica completa de cada campo, capacidade/latência prolongada, garantia de SLA ou reprodução independente dos backtests.

| Provedor | Rotas observadas | Resultado de acesso |
|---|---|---|
| Coinbase | candles, ticker, bid/ask, stats, trades | 5/5 |
| Binance | ticker 24h, candles, depth, trades | 4/4 |
| Kraken | depth, ticker, OHLC/VWAP, trades, spread, metadados do par | 6/6 |
| OKX | funding, open interest, candles, depth, trades, mark price, ticker | 7/7 |
| Deribit | resumo perpétuos, volatilidade histórica, índice, livro, trades, contratos | 6/6 |
| Bitstamp | candles e trades do último minuto | 1/2 |
| DefiLlama | TVL por cadeia, histórico SOL e ETH | 3/3 |
| mempool.space | taxas, altura de bloco, hashrate, dificuldade | 4/4 |
| Blockstream | estimativa de taxas | 1/1 |
| CoinPaprika | mercado global; capitalização/dominância BTC | 2/2 |
| Alternative.me | Fear & Greed | 1/1 |
| ECB (BCE) | EUR/USD | 1/1 |
| **Total** | 21 Spot + 9 Futures + 5 on-chain + 3 DeFi + 4 Insights | **41/42** |

Histórico upstream: 20 séries OHLCV diárias, 47.040 registros, aproximadamente 2,47 MB; verificação estrutural independente não encontrou datas duplicadas, lacunas diárias nem OHLCV estruturalmente inválido. Todas terminavam em 18/12/2026; cobertura e mercado variam, e pares USD e USDT não são equivalentes. Quatro moedas Coinbase, 15 Binance, HYPE KuCoin (histórico, não endpoint do catálogo). Isso NÃO valida proveniência, correções retroativas, liquidez, direitos de redistribuição, séries intradiárias, funding histórico completo ou execução de ordem. Não importar arquivos brutos automaticamente.

MCP local upstream Node 20+, comandos `market_list`, `market_get`, `market_outlook`, `bot_backtest`, `bot_prompt`; atenção: `market_get` reduz arrays >32 aos primeiros/últimos 16, logo não é fonte de série completa. Os prompts podem gerar adaptadores autenticados/ordens reais: **não usar nem instalar** para produção. Não reproduzir interface proprietária. Consultar upstream apenas como referência; preferir APIs oficiais diretamente. AI Outlook (KNN) não é previsão validada: estimativas históricas publicadas não superam consistentemente a previsão simples. Seis estratégias spot long-only e resultados parciais não demonstram superioridade, nem se aplicam ao motor existente.

## 2. Fontes a avaliar, pelo valor informativo (não adicionar por volume)

| Prioridade | Dado | Fonte primária candidata e fallback | Aplicação no Contexto V2 |
|---|---|---|---|
| Alta | Preço, volume, variação, mercado, spread | Binance já existente; Coinbase/Kraken ou OKX para confronto, não mistura cega | Boletim por janela; fonte/hora/par e mercado |
| Alta | Funding, posições em aberto (OI), contratos, mark | OKX/Deribit, Binance Futures existente; confirmar cobertura e unidades | Pressão/posicionamento dos derivativos; interpretação prudente |
| Alta | Medo/ganância | Alternative.me | Sentimento diário; não confundir com previsão |
| Alta | Capitalização global, dominância BTC | CoinPaprika, sujeito aos termos e uso | Contexto de mercado amplo |
| Média | TVL por cadeia, mudanças de liquidez | DefiLlama | Contexto DeFi, não confundir TVL com fluxo de corretora |
| Média | Taxas de rede, altura, hashrate, dificuldade BTC | mempool.space; Blockstream para comparação de taxas | Saúde/congestionamento on-chain, com periodicidade adequada |
| Média | Volatilidade e condições de execução | Deribit, Kraken, Coinbase, OKX | Contexto de risco; snapshots não provam liquidez histórica |
| Baixa/condicionada | EUR/USD | ECB | Só se acrescentar valor ao macro oficial existente; não é USD/BRL |
| Reserva | Bitstamp | Bitstamp | Retestar falha de acesso, verificar licença; não tornar dependência |

As fontes de notícias e calendário macro **continuam sendo uma frente separada** (BLS/BEA/Fed etc. já existentes); OpenTape não substitui uma fonte de notícias confiável ou mede causalidade de mercado.

**Referências oficiais para inventário/revalidação:** [Binance dados históricos e checksums](https://github.com/binance/binance-public-data), [Coinbase Exchange API](https://docs.cdp.coinbase.com/exchange/introduction), [Kraken REST](https://docs.kraken.com/api/), [Kraken histórico](https://support.kraken.com/br/articles/360047543791-downloadable-historical-market-data-time-and-sales-), [OKX API](https://www.okx.com/docs-v5/en/), [Deribit](https://docs.deribit.com/), [Bitstamp](https://www.bitstamp.net/api/), [KuCoin](https://www.kucoin.com/docs-new), [DefiLlama](https://defillama.com/docs/api), [adapters](https://github.com/DefiLlama/DefiLlama-Adapters), [mempool](https://mempool.space/docs/api/rest), [código mempool](https://github.com/mempool/mempool), [Esplora](https://github.com/Blockstream/esplora), [CoinPaprika](https://docs.coinpaprika.com/), [Alternative.me](https://alternative.me/crypto/fear-and-greed-index/), [ECB](https://data.ecb.europa.eu/help/api). Links para verificar na fase CTX-V2-01; não são uma declaração de licença ou SLA.

## 3. Obrigações de licença, dados e custo

- API sem chave não é acesso ilimitado nem autorização para redistribuir. CoinPaprika plano gratuito pessoal com limite divulgado de 20.000 chamadas/mês/IP; confirmar termos atuais, em particular publicação/redistribuição. Alternative.me exige atribuição; Bitstamp condiciona usos comerciais/redistribuição; DefiLlama endpoints gratuitos limitados, MCP oficial/algumas APIs sob plano pago. Reavaliar licença, atribuição, limites/geografia, histórico, termos e restrições de cache por rota; ausência de permissão comprovada = excluir/alternativa. Código mempool AGPL; não incorporar código licenciado sem avaliar obrigações. Não copiar código ou raw payload para o repositório público indiscriminadamente.
- Exemplos de restrições técnicas: Coinbase até 300 candles por consulta; KuCoin até 1.500 (validar rota); OKX funding atual tem limite específico; Binance Spot arquivos históricos a partir de 2025 usam timestamps em microssegundos (REST pode diferir). Verificar páginas oficiais e erros 429/403; respeitar backoff/jitter, timeout e circuit breaker, sem contornar bloqueio.
- Separar hora do evento, hora da coleta e `available_at`; UTC + apresentação BRT, provider, endpoint, símbolo, mercado, moeda, unidade, intervalo, versão, status, freshness, hash e origem. As-of para comparação, sem preencher silenciosamente ausências. Deduplicar por chave canônica e conteúdo; resultados iguais não são novos downloads/novos eventos. Fonte indisponível ou antiga fica sinalizada, nunca inventada.
- Aproveitar `context-data` e jobs existentes, após inventário; branch pública não recebe dados privados, operações/IDs, chats, segredos, payload sem licença, informações confidenciais ou tokens. Validar necessidade antes de criar storage, novo cron ou escrever Neon. Definir retenção, volume real, cache, TTL por tipo (Fear & Greed diário, funding/OI conforme disponibilidade, notícias por janela, on-chain conforme frequência). Armazenar apenas o necessário e autorizado, com histórico e atribuição, não screenshots.
- Cálculo preliminar para 31 dias × 3 boletins: 42 rotas = 3.906 chamadas; 15 rotas selecionadas = 1.395 antes de símbolos, páginas, retentativas e coletas internas. Isto é CONTAGEM DE HTTP, não créditos IA; limites por provedor e peso diferem. Medir consumo efetivo do sistema, 30 dias e estresse 10×, sem ultrapassar orçamento gratuito/10.000 créditos aplicáveis, sem pagar ou assumir que todos os endpoints são gratuitos para o uso pretendido.
- Boletins 07/12/21 BRT aproveitando CTX-V2-02; janela 21→07, 07→12, 12→21, separar dado, notícia, hipótese e impacto observado. Ativos/sinais contextualizados por associação temporal auditável, nunca atribuição causal de STOP/TAKE. Não gerar ou alterar ordem, stop, TP, score, estratégia ou sinal.

## 4. Fila operacional complementar (tudo PENDENTE)

- [ ] **CTX-V2-01 / OpenTape:** confrontar 42 rotas com fontes já presentes, elaborar matriz rota × campo × mercado × periodicidade × licença × cotas × atribuição/armazenamento × falhas; retestar Bitstamp e contratos sem autenticação; eliminar redundantes/incompatíveis. Demonstrar orçamento atual e margem; escolher mínimo viável antes de código.
- [ ] **CTX-V2-03…07:** protótipo read-only de normalização, validação e cache com fixtures/licença e testes de ausência, stale, 429, mudança de schema, unidade/hora, duplicidade, outlier e fallback. Começar por fontes de alta prioridade realmente faltantes. Não usar MCP como backend de coleta nem chamar todos os 42 endpoints por padrão.
- [ ] **CTX-V2-02:** integrar dados selecionados às três janelas existentes após inventário; dias sem notícia também devem indicar o que não mudou, fonte/horário, relevância e lacunas. Funções básicas continuam em caso de fonte indisponível.
- [ ] **CTX-V2-08…10:** protótipos UX e Telegram (sem ruído, prioridade, dedup, tooltip/toque); cards e histórico com contexto verificável, sem poluir. Avisos 📰/📅 em STOP/TAKE só como associação; sem prints, sem conclusão causal.
- [ ] **CTX-V2-11…13:** eventual exportação normalizada, somente autorizada/licenciada e temporalmente elegível, para investigação no laboratório separado; sem dependência de produção e sem publicar informação privada. Qualquer hipótese testada pelo laboratório exige seu protocolo independente; não adotar previsões/bots upstream nem promover estratégia.
- [ ] **Gate de liberação:** plano de rotas aprovado, provas de licenças/uso, integridade temporal, segurança/privacidade, custo zero e desempenho/falhas, comparação contra estado existente, documentação em `docs/registro-de-testes.md` e atualização do roadmap; validação de UX pelo proprietário antes de mudar telas; sem efeito sobre motor. Toda falha permanece pendente.

**Divisão de responsabilidade:** Sentinel Signals é o responsável pela implantação prática de coleta, contexto, boletins, interface, cache e alertas informativos. O laboratório separado pesquisa e valida dados/hipóteses sem alterar produção. Nenhuma implementação, certificação, deploy, workflow ou resultado novo foi realizado neste registro.
