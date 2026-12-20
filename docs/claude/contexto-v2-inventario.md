# Contexto de Mercado V2 — inventário, arquitetura, orçamento e plano de ativação (20/12/2026)

**Estado desta entrega:** Fases **A** (inventário), **B** (coletores isolados + testes) e **C** (boletins em SIMULAÇÃO) feitas no código; **D** (protótipos de tela), **E** (observação em paralelo) e **F** (ativação) **PENDENTES**.
Nada aqui altera motor, scanner, entradas, saídas, indicadores, score, estratégias, ordens, banco, Telegram real, telas ou histórico. Tudo novo nasce **desligado** e só roda **manual, em simulação**.
Registro canônico: `docs/known-risks.md` item 285, **addendum 46**; testes em `docs/registro-de-testes.md` (T-2026-008 a T-2026-012); orçamento em `docs/limites-gratis.md`.

## 0. Estado de partida (conferido antes de mexer)

| Conferência | Resultado |
|---|---|
| Ponta do remoto | `main` em `ab91def`; o PR #641 (auditoria OpenTape, só documentos) estava **ABERTO, não mesclado**. Para não duplicar nem conflitar, esta branch incorporou os 3 arquivos de documento dele (merge da branch `docs/opentape-ctx-v2-20261220`); o PR #641 em si **não foi mesclado por mim**. |
| Já existia (reaproveitado, intocado) | coletor `context-collect`, alerta `context-alert`, mensagens, orçamento, tempo (`contextTime`), faixa do Dashboard, marcadores 📰/📅 (`opEventMarkers`), sobreposição (`contextOverlap`), branch pública `context-data` (18 eventos, FRED ok, ~189 commits, `.git` ≈ 7 MB). |
| Não existia | fonte de derivativos (funding/OI), sentimento, on-chain, TVL, notícias oficiais por RSS, boletim 07h/12h/21h, governador de consumo, registro de envio de boletim, armazenamento mensal versionado. |
| Linha de base (antes de qualquer código novo) | `npm run lint` ok · `npm test` 335 arquivos (6 pulados) / **5.991 testes** (87 pulados) ok · `npm run build` ok · `typecheck:ratchet` 13 erros, teto 13. |

## 1. As 42 rotas do OpenTape, uma a uma

**Limite da evidência (dito às claras):** o catálogo JSON do upstream (`nekt0/free-trading-apis`) está fora do escopo de leitura desta sessão. A lista abaixo é reconstruída a partir da **tabela da auditoria** (`opentape-contexto-v2-2026-12-20.md`: provedor × tipo de rota × resultado, soma 42) e da documentação pública de cada provedor. Os caminhos exatos de cada rota **não foram lidos do catálogo**; o que foi **validado ao vivo** está marcado ✔ (executado em 20/12/2026 pelo servidor desta sessão, 1 requisição por fonte por vez).

Classes: **Já utilizada** · **Útil e prioritária** · **Útil como alternativa** · **Redundante** · **Indisponível** · **Restrita por licença** · **Não aplicável**.

| # | Provedor / rota | Classe | Decisão e motivo |
|---|---|---|---|
| 1 | Binance — candles (klines) | **Já utilizada** ✔ | Já alimenta scanner/medições. V2 usa **só** as velas **fechadas** de 1 h do **Spot USDT** (`data-api.binance.vision`, o host que o projeto já usa; `api.binance.com` não é usado) para a variação da janela. |
| 2 | Binance — ticker 24 h | Redundante | É variação **móvel** de 24 h (janela que se mexe a cada segundo). O pedido exige velas fechadas compatíveis com a janela do boletim. Não usada. |
| 3 | Binance — profundidade (depth) | Não aplicável | Livro de ordens instantâneo; sem série histórica; fora do escopo do boletim. |
| 4 | Binance — trades | Redundante | Dado por negociação; o resumo por vela já traz volume e compras agressoras. |
| 5 | OKX — funding rate | **Útil e prioritária** ✔ | Implementada. Guarda **previsto** (`funding_rate_current/next`) separado do **liquidado** (`funding_rate_settled`, fonte pronta, **desligada**: ver 6.2). |
| 6 | OKX — open interest | **Útil e prioritária** ✔ | Implementada. Três métricas separadas: **contratos, moeda-base e dólares** (nunca somadas nem convertidas por palpite). |
| 7 | OKX — candles | Redundante | Binance Spot já cobre as velas; misturar mercados é proibido sem rótulo. |
| 8 | OKX — profundidade | Não aplicável | Idem 3. |
| 9 | OKX — trades | Redundante | Idem 4. |
| 10 | OKX — mark price | Útil como alternativa | Reserva para basis/funding no futuro; sem uso no boletim atual. Não implementada. |
| 11 | OKX — ticker | Redundante | Idem 2 (24 h móvel). |
| 12 | Coinbase — candles | Útil como alternativa | Cruzamento de preço Spot **USD** (mercado diferente do USDT: nunca mistura cega). Não implementada: sem lacuna a cobrir hoje. |
| 13 | Coinbase — ticker | Redundante | — |
| 14 | Coinbase — bid/ask | Não aplicável | Instantâneo. |
| 15 | Coinbase — stats | Redundante | 24 h móvel. |
| 16 | Coinbase — trades | Redundante | — |
| 17 | Kraken — profundidade | Não aplicável | — |
| 18 | Kraken — ticker | Útil como alternativa | Cruzamento de preço Spot USD/EUR; não implementada. |
| 19 | Kraken — OHLC/VWAP | Útil como alternativa | Idem 18. |
| 20 | Kraken — trades | Redundante | — |
| 21 | Kraken — spread | Não aplicável | — |
| 22 | Kraken — metadados do par | Não aplicável | — |
| 23 | Deribit — resumo de perpétuos | Útil como alternativa | Só "se necessário" (pedido): OKX já cobre funding/OI. Não implementada. |
| 24 | Deribit — volatilidade histórica | Já utilizada (parcial) | A DVOL já é sonda opcional do Contexto V1 (`context-probe`); o termo de uso proíbe logar valor. Sem uso no V2. |
| 25 | Deribit — índice | Não aplicável | — |
| 26 | Deribit — livro | Não aplicável | — |
| 27 | Deribit — trades | Redundante | — |
| 28 | Deribit — contratos | Não aplicável | Metadado de instrumentos. |
| 29 | Bitstamp — candles | Restrita por licença | Uso comercial/redistribuição condicionado; sem lacuna a cobrir. Reserva, não dependência. |
| 30 | Bitstamp — trades do último minuto | **Indisponível** | É a única das 42 que falhou na auditoria (41/42). Não retestada nesta entrega. |
| 31 | DefiLlama — TVL por cadeia | **Útil e prioritária** ✔ | Implementada (ETH, SOL, BTC, 1×/dia). TVL **não** é entrada em corretoras: o boletim diz isso no texto. |
| 32 | DefiLlama — histórico SOL | Redundante | O coletor já acumula a série própria; histórico externo = outra licença. |
| 33 | DefiLlama — histórico ETH | Redundante | Idem 32. |
| 34 | mempool.space — taxas recomendadas | **Útil e prioritária** ✔ | Implementada (3×/dia). Taxa de rede **não prevê preço** (texto fixo no boletim). |
| 35 | mempool.space — altura de bloco | Redundante | Sem valor informativo isolado para o boletim. |
| 36 | mempool.space — hashrate | **Útil e prioritária** ✔ | Implementada (1×/dia, sem 1 chamada extra: a mesma resposta traz a **dificuldade**). |
| 37 | mempool.space — dificuldade | Redundante | Vem na resposta do 36. |
| 38 | Blockstream — estimativa de taxas | Útil como alternativa | Reserva do 34; não implementada (a mempool.space respondeu ✔). |
| 39 | CoinPaprika — mercado global | **Restrita por licença** | Parser pronto e testado, fonte **DESLIGADA**: o plano grátis é pessoal e a **publicação** numa branch pública não foi comprovada. Ver 6.1. |
| 40 | CoinPaprika — capitalização/dominância BTC | **Restrita por licença** | Idem 39. |
| 41 | Alternative.me — Medo e Ganância | **Útil e prioritária** ✔ | Implementada (1×/dia). **Atribuição obrigatória** no boletim: "Índice Medo e Ganância: Alternative.me". |
| 42 | ECB — EUR/USD | Não aplicável | Não é USD/BRL; sem ganho sobre o macro oficial existente. |

**Contagem:** Já utilizada 2 (1 e 24) · Útil e prioritária 6 (5, 6, 31, 34, 36, 41) · Útil como alternativa 7 (10, 12, 18, 19, 23, 38 e Coinbase/Kraken como confronto) · Redundante 14 · Não aplicável 9 · Restrita 3 (29, 39, 40) · Indisponível 1 (30).
Fora das 42, **acrescentado pelo pedido**: RSS de comunicados oficiais do Federal Reserve (✔ validado) e SEC (implementado, **desligado até a 1ª validação**); calendário macro BLS/BEA/FRED/Fed **segue como estava**.

## 2. Fontes realmente validadas ao vivo (20/12/2026)

Executado com `node scripts/context-v2.mjs simular --live` (somente leitura, GET, pelo governador) a partir desta sessão, depois de o proprietário liberar os 6 hosts:

| Fonte | Resultado | Observação |
|---|---|---|
| OKX funding-rate (BTC/ETH/SOL) | ✔ ok | `nextFundingRate` vem **vazio** na resposta real → tratado como **ausente** (não vira 0). |
| OKX open-interest (BTC/ETH/SOL) | ✔ ok | `oi`, `oiCcy`, `oiUsd` presentes. |
| Binance Spot klines 1 h (`data-api.binance.vision`) | ✔ ok **depois de uma correção** | **Achado:** a última vela da resposta está sempre ABERTA (fecha no futuro) e o parser antigo rejeitava a resposta inteira como `schema`. Corrigido: vela aberta é descartada, o resto segue. Teste de regressão incluído. |
| Alternative.me Fear & Greed | ✔ ok | valor e horário em segundos. |
| mempool.space taxas / hashrate+dificuldade | ✔ ok | hashrate ≈ 915 EH/s (ordem de grandeza coerente). |
| DefiLlama TVL por cadeia | ✔ ok | ETH ≈ US$ 33 bi, SOL ≈ 4,1 bi, BTC ≈ 0,54 bi. |
| Federal Reserve RSS (press_all) | ✔ ok | 20 itens lidos; nenhum descartado como rumor/sensacionalista. |
| SEC RSS | **não validada** | sem host liberado; permanece desligada. |
| CoinPaprika | **não consultada** | licença não comprovada (6.1). |
| Bitstamp / Coinbase / Kraken / Deribit / Blockstream | **não consultadas** | classe "alternativa/redundante": sem necessidade demonstrada. |

**Segundo achado da validação ao vivo:** o open interest (com `ts` poucos segundos **depois** do início da execução) ficava fora do boletim porque o "como estava conhecido" usava o relógio do início. Corrigido (o boletim usa o relógio de depois da coleta; com `--agora` fixo continua determinístico). **Terceiro:** o perpétuo só aparecia se a variação do Spot existisse; agora aparece sempre que há leitura.
Estes três defeitos **só apareceram na resposta real**: os testes sintéticos não os pegariam. Por isso a fonte continua marcada "validada em 1 execução", não "validada para sempre": o formato pode mudar.

## 3. Arquitetura

```
Fontes oficiais (GET público)
  → governador de consumo (teto mensal/diário/por provedor, timeout, 2 retentativas, Retry-After, disjuntor)
  → contextV2Sources (parsers por fonte; erro vira CÓDIGO)
  → contextV2Records / contextV2News (validação, unidade, mercado, horário; quarentena de conflito)
  → contextV2Store (arquivos MENSAIS v2/records-AAAA-MM.json, v2/news-AAAA-MM.json; dedup por hash)
  → contextV2Bulletin (regras fixas, 7 partes, sem IA)
  → apresentação (hoje: relatório no resumo do job; Telegram/Dashboard = fases futuras)
```

- **Módulos** (todos `scripts/contextV2*.mjs`, **puros**: rede, relógio, arquivo e `process` só entram por parâmetro; só `scripts/context-v2.mjs` é CLI). Travado por tripwire (ver 7).
- **Nenhuma ligação com o motor.** Ninguém em `src/`, `server/`, `db/`, `run-scan.mjs`, `build-scan.mjs` nem em outro workflow importa ou cita V2 (varredura de ~300 arquivos no tripwire).
- **Não reaproveitei** `context-collect.mjs`/`context-alert.mjs`/seus workflows: eles fazem trabalho de produção (escrevem na `context-data` a cada coleta). Para provar a V2 sem risco, a V2 é **paralela** e só reutiliza as peças puras (`contextTime`, `contextMessages`, `marketContextBand`). A ligação ao coletor/alerta existentes é a Fase F.
- **Armazenamento:** **Git (branch pública `context-data`)** continua sendo o único destino previsto. **Nenhum banco novo, nenhum cron novo, nenhum serviço permanente.** O Neon não é tocado (sem `DATABASE_URL`).
- **Registro público**: lista fechada de campos (`provider, metric, subject, instrument, market, unit, value, eventTime, eventTimeKind, collectedAt, availableAt, validity, hash`, mais `v`). Sem URL, chave, chat, operação ou payload cru. Notícia: só `id, source, publishedAt, collectedAt, title(≤160), link(https, host oficial, sem query), relevance` — **nunca o corpo**.
- **Dois escritores, dois arquivos**: coletor grava `records-*`/`news-*`/`usage.json`; o enviador gravaria só `bulletins-sent.json`. Nenhum arquivo com dois escritores.
- **Envio** (`contextV2Send.mjs`): reserva `pending` gravada **antes** de enviar; falha comprovada → `failed` (pode repetir); queda/tempo esgotado → continua `pending` (**não reenvia sozinho**); enviou e não conseguiu gravar a confirmação → continua `pending`. Provado com remetente falso; **nenhum código chama o Telegram real**.

## 4. Orçamento — "conta antes de criar" (R$ 0)

### 4.1 Requisições (medido e simulado)
Plano diário medido (20/12/2026, execução real): 07h = **14** requisições (OKX 6, Binance 3, F&G 1, mempool 2, DefiLlama 1, Fed 1); 12h = **11**; 21h = **11** → **36/dia** → **1.116 em 31 dias** (a proposta do pedido era 38/dia = 1.178: a diferença é on-chain 4 em vez de 3 e 3 notícias em vez de até 6; **documentado, não escondido**). Com a SEC ligada seriam 39/dia = 1.209.
Teto efetivo: **1.500/mês** e **49/dia** (1.500 ÷ 31 arredondado para cima), por provedor (OKX 30, Binance 12, F&G 3, mempool 10, DefiLlama 4, Fed 6, SEC 6, CoinPaprika 4), reserva de 8 só para a prioridade alta, 2 retentativas **contadas no teto**, timeout 10 s, `Retry-After` respeitado (acima de 10 s desiste), disjuntor (3 falhas seguidas = 6 h fora; **403/451 abre na hora e nunca é repetido nem contornado**).

| Cenário simulado (governador REAL, relógio e `fetch` falsos) | Tentativas | Negadas | Teto violado? |
|---|---|---|---|
| 30 dias, sem falha | 1.080 | 0 | não |
| 31 dias, 30% de falha por tentativa | ≤ 1.500 (ver T-2026-009) | só por disjuntor/teto | não |
| 31 dias, **10×** a carga (360/dia) + 20% de falha | ≤ 1.500 | muitas (as de prioridade baixa primeiro) | **não** |
| Um provedor fora do ar o mês todo | ≤ 120 | o resto, por disjuntor | não |

HTTP **não é** crédito de IA: o boletim é por regras fixas (**custo de IA = 0**, sem chamada a modelo nenhum).

### 4.2 Contra cada limite de `docs/limites-gratis.md`
| Limite | Custo da V2 | Conclusão |
|---|---|---|
| **Neon — computação (100 CU-h/mês)** | **0** — nenhum `DATABASE_URL`; travado por tripwire | não acorda o banco |
| **Neon — armazenamento** | 0 | — |
| **Render (750 h, banda, pipeline)** | 0 — nenhum serviço, nenhum build novo no deploy | — |
| **Firebase / RTDB** | 0 | — |
| **GitHub Actions** (repositório público) | **0 execuções agendadas novas.** O `context-v2.yml` é manual (≈ 1 min por clique). Na Fase F a coleta reaproveitaria o disparo existente (+≈ 1 min × 3/dia ≈ 90 min/mês) | dentro da política de repositório público (**conferir**) |
| **Telegram** (~20 msg/min por conversa) | 0 hoje; Fase F: **3 mensagens/dia** (≤ 4.096 caracteres) | folga enorme |
| **Provedores** (OKX 20 req/2 s, Binance peso 1 por vela, Alternative.me/mempool.space/DefiLlama/Fed: limites públicos não numéricos — **conferir**) | ≤ 36 requisições/dia no total, sequenciais | muito abaixo de qualquer limite divulgado; 429 → Retry-After → disjuntor |
| **Git — crescimento** | ver 4.3 | aceitável; **precisa ser remedido depois de ativar** |

### 4.3 Crescimento do Git (medido, com histórico de commits)
`docs/experiments/context-v2-growth-sim.mjs` simula 31 dias × 3 commits/dia num repositório Git temporário (quantidade e formato das leituras = os medidos ao vivo; valores sintéticos com semente fixa):

| Carga | Arquivo do mês | `.git` solto (93 commits) | `.git` depois de `git gc` |
|---|---|---|---|
| 1× (BTC/ETH/SOL) | 1,06 MB | 7,8 MB | **0,49 MB** |
| 2× (mais moedas) | 2,13 MB | 13,2 MB | 0,74 MB |
| 3× | **recusado pelo teto** (6.000 leituras/mês) — falha fechada, exit 4 | — | — |

Leitura honesta: o arquivo do mês é reescrito inteiro a cada commit, então o histórico SOLTO cresce ~8 MB/mês; o GitHub e o `git gc` comprimem por delta (≈ 0,5 MB/mês). Hoje a `context-data` pesa ≈ 7 MB. **Hipótese:** o crescimento real fica entre os dois números; **medir de novo** depois de 30 dias reais (pendente). Retenção: 13 meses (corte por mês inteiro). Proteção contra crescimento descontrolado: teto de 6.000 leituras/mês/arquivo e 200 na quarentena.

## 5. Boletins (07h, 12h, 21h — America/Sao_Paulo)
- Janelas **[início, fim)**, sem sobreposição e sem buraco: 07h = 21h(véspera)→07h (10 h) · 12h = 07h→12h (5 h) · 21h = 12h→21h (9 h) = 24 h. Fuso pelo `Intl` (`contextTime`), nunca deslocamento fixo.
- Variação do preço: fechamento da última vela **fechada** de 1 h até o fim da janela contra o da última até o início — **não** é a variação móvel de 24 h; vela aberta nunca entra; vela faltando = recusa (nunca interpola).
- **7 partes sempre**, mesmo em dia vazio (o resumo diz o que não houve, o que ficou estável e o que está sem dado). Cada linha leva **um** rótulo: ✅ Fato confirmado · 📊 Movimento observado · 🤔 Hipótese de associação (coincidência de horário, com o texto dizendo isso) · ❔ Informação insuficiente. Sem linguagem de causa (testado).
- Spot USDT (Binance) e perpétuo USDT (OKX) em linhas separadas, com o mercado dito; "funding previsto" ≠ "liquidado"; TVL ≠ fluxo para corretoras; taxa de rede ≠ previsão.
- Limite do Telegram (4.096): versão compacta automática e corte por linha. Determinístico (mesma entrada → mesmo texto e mesmo hash).
- **Pontualidade NÃO prometida.** O relógio existente (fim do "Scheduled scan" no cron-job.org) já mostrou atrasos de horas no `schedule` do GitHub (item 18 do known-risks). A ativação (Fase F) deve medir o atraso real nas 14 noites de observação antes de prometer horário.

## 6. Decisões que dependem do proprietário
1. **Dominância do BTC (CoinPaprika)** — licença de publicação não comprovada; fonte desligada. Alternativa: CoinGecko (chave "Demo" grátis; termos a conferir). Decisão do proprietário.
2. **Funding liquidado** (`funding-rate-history`, +9 requisições/dia) — pronto e desligado; ligar só se o proprietário quiser separar "liquidado" de "previsto" no boletim.
3. **SEC RSS** — pronto e desligado; exige 1 validação ao vivo (host `www.sec.gov` não liberado nesta sessão).
4. **Fase D (protótipos desktop e celular)** — **não feita**. Nenhuma tela foi alterada; antes de mexer em qualquer tela o proprietário precisa ver e aprovar as imagens.
5. **Fase F (ativação)** — ver 8.

## 7. Travas e provas (T-2026-008)
- `scripts/contextIsolationTripwire.test.js` **estendido** (bloco "Contexto V2"): módulos puros (sem `fs`/`process`/`fetch`/relógio global/Telegram/`eval`), imports só da lista, **hosts só da lista fechada**, nada fora do V2 o importa (varredura de `src/`, `server/`, `db/`, motor, scan, outros scripts e workflows), CLI só escreve em `v2/`, `gravar` exige as 4 condições, e o workflow `context-v2.yml` é manual/leitura/sem segredo/só simula (16 variantes plantadas).
- **Mutação:** 8 violações reais plantadas nos arquivos de verdade (fs em módulo puro, relógio global, motor importando V2, `src/` citando a flag, scan ligando a flag, workflow com escrita, workflow chamando `gravar`, CLI sem `--gravar`) — **as 8 foram pegas**; arquivos restaurados.

## 8. Ativação, observação e reversão (Fase E/F — NÃO executadas)
**Flags independentes (todas desligadas por padrão; só o valor exato `on` liga):** `CONTEXT_V2_COLLECT` (coleta/gravação), `CONTEXT_V2_BULLETINS` (montar boletins), `CONTEXT_V2_TELEGRAM` (envio).
Ordem proposta, cada passo com **autorização expressa do proprietário**:
1. Mesclar este PR (só código novo, desligado, manual) — sem efeito em produção.
2. Rodar o workflow **Boletim de Contexto V2 — SIMULAÇÃO** 3× em horários diferentes e conferir a tabela de fontes (valida o runner do GitHub; os hosts do runner podem diferir dos da sessão — **ex.: Binance Futures segue bloqueada**, item 4).
3. **Fase E:** ligar `CONTEXT_V2_COLLECT=on` e acrescentar ao coletor existente a chamada de `collectSlot` (mudança pequena, a desenhar e revisar à parte) — **observar ≥ 14 dias, ≥ 40 das 42 janelas**, com disponibilidade por fonte, atraso real do relógio e crescimento real do Git.
4. **Fase F:** só então `CONTEXT_V2_BULLETINS` e, por último, `CONTEXT_V2_TELEGRAM`, com a prévia de cada mensagem aprovada.
**Reversão:** desligar as flags (volta ao estado de hoje, sem tocar mais nada); o `context-v2.yml` pode ser apagado; os arquivos `v2/` na `context-data` podem ser removidos por um commit (nada os lê fora da V2). Nenhuma migração, nenhum dado de operação.

## 9. O que NÃO foi feito (pendente, sem maquiagem)
Protótipos de tela (Fase D) · ligação ao coletor/alerta existentes e observação de 14 dias (E) · Telegram real e Dashboard (F) · marcadores 📰/📅 ligados a notícia nova (só os existentes seguem) · validação da SEC e retestes de Bitstamp/Coinbase/Kraken/Deribit/Blockstream · decisão de dominância · medição real do crescimento do Git e do atraso do relógio · experimentos de pesquisa (CTX-V2-11…13, TP3) — **ficam no Sentinel Quant Lab, que esta entrega não toca**.

## 10. Evidência de que o original não mudou (T-2026-012)

Comando (executado em 20/12/2026 contra o `main` do remoto, saída **vazia**):

```
git diff origin/main --stat -- src/lib/scanner.js src/lib/opExitRules.js src/lib/opTransition.js src/lib/tradeMetrics.js \
  src/lib/signalArbitration.js src/lib/backtestEngine.js src/lib/decisionSnapshot.js src/lib/decisionExplanation.js \
  scripts/run-scan.mjs scripts/build-scan.mjs src server db .github/workflows/scan.yml \
  .github/workflows/context-collect.yml .github/workflows/context-alert.yml scripts/context-collect.mjs scripts/context-alert.mjs
```

| Conferência | Antes (linha de base) | Depois |
|---|---|---|
| `npm run lint` | ok | ok |
| `npm test` | 335 arquivos (6 pulados) · 5.991 testes (87 pulados) | **343 arquivos (6 pulados) · 6.182 testes (87 pulados)** — +8 arquivos, +191 testes, nenhum antigo tocado |
| `npm run build` | ok | ok |
| `npm run typecheck:ratchet` | 13 erros, teto 13 | 13 erros, teto 13 (não subiu) |

Arquivos **modificados** (já existentes): `scripts/contextIsolationTripwire.test.js` (estendido), `docs/roadmap.md`, `docs/known-risks.md`, `docs/registro-de-testes.md`, `docs/limites-gratis.md`, `docs/claude/handoff-proximo-chat.md`, `.claude/rules/ci-deploy.md`. **Nenhum arquivo de `src/`, `server/`, `db/`, motor, scan ou workflow existente foi editado.**
Arquivos **novos**: `scripts/contextV2{Records,Limits,Sources,Windows,Store,News,Bulletin,Collect,Send}.mjs` (+ `.test.js` de 8 deles), `scripts/context-v2.mjs`, `.github/workflows/context-v2.yml`, `docs/experiments/context-v2-growth-sim.mjs`, este documento.

**Revisão final obrigatória (rotas/endpoints/consumidores):** `server/` e `src/` sem diferença (nenhuma rota tocada); os workflows `context-collect.yml`/`context-alert.yml`/`scan.yml` sem diferença (nenhum `schedule` novo — o orçamento do Neon, `neonComputeBudget.test.js`, segue igual); a V2 não é importada por ninguém fora de si mesma (varredura do tripwire); o `context-data` não é escrito por nada novo.
