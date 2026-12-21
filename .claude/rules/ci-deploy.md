---
description: CI, deploy e o scan agendado. Carregue ao mexer em workflows, render.yaml ou scripts.
paths:
  - .github/workflows/**
  - render.yaml
  - scripts/**
  - firebase.json
---

# CI / Deploy / Scan agendado

## Workflows

- `ci.yml` — lint + `npm test` + build a cada push/PR. Alerta Telegram em falha.
  Desde a migração Firestore→Neon (plano em
  `/root/.claude/plans/baseando-nos-dados-que-partitioned-pixel.md`), o job
  sobe um `services: postgres:` (imagem oficial `postgres:16`, local ao
  runner, sem rede externa, sem custo) e passa `TEST_DATABASE_URL` pro
  `npm test` — é o que faz `db/schema.test.js`/`db/concurrency.test.js`
  rodarem de verdade em vez de pular (`describe.skipIf`). Nenhum outro
  arquivo de teste usa esse serviço.
- `scan.yml` — `npm run scan`. **Relógio de
  trading**: o cadenciamento real de
  ~15min (era 5 min até 2026-10-29, item 286: com 5 min o Neon nunca dorme e
  estoura as 100 h/mês) vem de disparo **externo** (cron-job.org via `workflow_dispatch`,
  configurado e confirmado — ver `docs/claude/external-cron-setup.md`,
  configuração fora do repo, PAT pessoal do usuário); o `schedule:` interno
  (`cron: "7 */6 * * *"`) é só um **fallback a cada 6 h** — GitHub desativa
  `schedule` após ~60 dias sem push, mitigado pelo watchdog externo
  `HEALTHCHECKS_PING_URL` (known-risks 12). Atraso sob carga do `schedule` do
  GitHub Actions em geral, e a medição real feita neste projeto antes do
  disparo externo: known-risks **item 18**. `scripts/run-scan.mjs` envolve as
  3 chamadas que tocam Firestore de verdade (`scanAllAssets`/
  `priceCheckActiveOps`/`checkAssetHealthchecks`) num timeout de aplicação
  de 90s + `process.exit()` forçado (`scripts/scanTimeout.mjs`) — sem isso,
  uma cota esgotada fazia o cliente admin do Firestore travar retry-ando por
  MINUTOS, colidindo com o próximo disparo de ~5min (na época; hoje ~15 min) e cascateando em horas
  de execuções canceladas/falhas (known-risks item 142).
  **Resumo por scan (item 289):** cada passada imprime `[scan] resumo: lock=… ativos_ok=… sinais_novos=… ops{…} funil{…} price_check=…`
  (`scripts/scanSummary.mjs`). **Só contagens e códigos** — o repo é PÚBLICO, o log é legível sem login. `lock=ocupado` = passada que saiu sem escanear
  (outra execução, p.ex. o navegador, segurava o lock).
  **Retrato para o modo de observação (item 299, fase O1):** cada passada imprime `[scan] retrato: …` (só contagem e código) e, SE `OBSERVATION_DATABASE_URL`
  (o segredo `FIREBASE_DATABASE_URL` com OUTRO nome, de propósito: com o nome antigo os marcadores de alerta mudariam do Firestore para o RTDB) estiver preenchida, grava em RTDB
  `observation/snapshot` as operações vivas, os ativos e os filtros do Telegram (`scripts/observationPublish.mjs`). Sem a URL: desligado, **zero consultas a mais**. Nunca fatal. **Antes de gravar, lê as regras PUBLICADAS no Firebase (`getRulesJSON`) e só grava se o nó está fechado** (`regras_abertas`/`regras_nao_verificadas` = não grava).
  O nó não tem regra no `database.rules.json` (só o Admin SDK acessa; travado por `scripts/databaseRulesTripwire.test.js`). Travado por `scripts/observationTripwire.test.js`.
  **Vigia de stop/alvo (item 299, fase O2b):** quando o Postgres está sem cota (`db_quota`), a passada do scan roda o vigia (`[scan] vigia: …`, só contagem e código): compara o retrato com as velas de 15 min da Binance e avisa stop/TP1/TP2 no Telegram, uma vez cada, e no fim de uma passada limpa fecha o episódio (aviso de volta). **Nunca escreve no Postgres.** Roda dentro do scan, então **pausar o cron-job.org durante a queda desliga o vigia**. Travado por `scripts/observationWatcherTripwire.test.js`.
- `backfill.yml` — checagem retroativa ao adicionar/reativar um ativo
  (`npm run backfill-check`, `docs/known-risks.md` item 137). Workflow
  SEPARADO de `scan.yml` de propósito, com `concurrency: group:
  backfill-check` próprio e `timeout-minutes: 20` — até 2026-08-29 rodava
  dentro do mesmo job/grupo do scan ao vivo, e um replay de 60 dias/15min
  contra o Firestore real travou 11+min, atrasando o scan de todos os
  ativos (item 137 addendum). Religado em 2026-08-31 depois de achar e
  corrigir a causa raiz (2 pontos de I/O incondicional por tick em
  `persistScanResults`, resolvidos num cache em memória em
  `scripts/adminEntitiesBackfillCache.js`, sem tocar `scanner.js`) — ver o
  addendum de 2026-08-31 no item 137 para o relato completo. Cadência
  própria de 1x a cada 6 h (era de hora em hora até o item 286: cada execução
  acorda o Neon por ~6 min; `workflow_dispatch` também disponível) — ativo novo é
  raro. `scripts/run-backfill-check.mjs` envolve os 3 pontos que tocam
  Firestore de verdade (leitura de pendentes, `getPineConfig`,
  `checkOneAsset` por ativo) num timeout de 5min + `process.exit()`
  forçado — mesmo padrão do `scan.yml` acima (`scripts/scanTimeout.mjs`),
  fechando a lacuna que o item 142 tinha deixado fora de escopo por falta
  de dado real; sem isso, um ativo cujo replay trava (ex.: `RESOURCE_EXHAUSTED`)
  gastava os 20min INTEIROS de `timeout-minutes` contra o Firestore real a
  cada ciclo horário (`docs/known-risks.md` item 147). **A mensagem desse
  timeout diz só o que foi observado** (qual etapa, em quanto tempo): enquanto
  ela carregava a causa provável (`RESOURCE_EXHAUSTED`), os dois pontos de
  entrada classificavam a falha por regex e anunciavam TODO travamento como
  "cota esgotada" — quem classifica agora é
  `scripts/failureClassification.mjs`, único lugar autorizado a decidir isso
  (`docs/known-risks.md` item 162).
- `scan-shadow.yml` / `analyze-shadow.yml` — **PAUSADOS em 2026-09-21**
  (`docs/known-risks.md` item 185) — `schedule:` comentado nos dois
  (`workflow_dispatch` continua disponível pra rodar manualmente se
  precisar). Eram o braço decisório do modo sombra prospectivo (Fase 1, RF
  1h condicionado ao 4h, item 56): `scan-shadow.yml` rodava `npm run
  scan:shadow` escrevendo só em coleções Firestore isoladas
  (`experimentalRf1hShadow*`, nunca operação real nem Telegram);
  `analyze-shadow.yml` era o relatório só-leitura do acúmulo (`npm run
  analyze-shadow-rf1h`, Job Summary + JSON no log). Pausados porque, na
  taxa real de acúmulo medida em 7 semanas (~0,72 op/mês na cascata
  experimental), o piso de amostra decisória (n=30) levaria ~3,5 anos e o
  alvo (n=100) ~11,6 anos — não compensa o custo de cota Firestore
  compartilhada com produção nem a atenção recorrente de sessão.
  Reversível — descomentar o `schedule:` nos dois arquivos religa; nenhuma
  coleção nem código foi apagado.
- `keep-warm.yml` — ping `/health` (Render free não hibernar). Dispara por `schedule` a cada 10 min E no fim de cada "Scheduled scan" (`workflow_run`, filtro de origem; item 6 addendum de 06/11/2026: o `schedule` sozinho chegou com 4 a 8 h de intervalo e o servidor hibernava). Travado por `scripts/keepWarmTripwire.test.js`.
  **Janela do dia (item 309, 25/11/2026):** o ping só vale das **11:00 às 03:00 UTC** (08h às 00h de Brasília, ~480 h/mês); fora dela o passo é pulado e o servidor pode dormir (o disparo manual pinga sempre). Motivo: o Render suspendeu o serviço ao esgotar as 750 h grátis do mês (739 h usadas).
  **`api-health-alert.yml`:** avisa no Telegram, **uma vez**, quando o servidor da API CAI (3ª falha seguida do ping) e quando VOLTA (1º sucesso depois de ≥3 falhas); ping pulado não conta. Lê só as execuções do keep-warm (`actions: read`); o `keep-warm.yml` segue sem segredo. Lógica pura em `scripts/apiHealthStreak.mjs`; travado por `scripts/apiHealthAlertTripwire.test.js`.
- `backup.yml` — backup diário das coleções de negócio → branch `backups`. Como os outros dois que leem o secret
  `BACKUP_DEPLOY_KEY` (`backup-postgres.yml`, `restore-postgres.yml`), grava a chave por
  `scripts/write-backup-deploy-key.sh`, que confere com `ssh-keygen -y` ANTES de qualquer fetch/push e para com
  mensagem em português se a chave estiver ilegível (`docs/known-risks.md` item 288, addendum de 01/11/2026; travado
  por `scripts/writeBackupDeployKey.test.js`). Nunca volte a gravar a chave com `echo`/`printf` direto no workflow.
  **Aviso de falha (04/11/2026):** o job `avisar-falha` (último job; `needs: backup`) manda uma mensagem no Telegram
  quando o backup **agendado** falha ou é cancelado (`github.event_name == 'schedule'`: disparo manual você vê na tela).
  Usa `scripts/telegram-workflow-alert.sh` (melhor esforço: sempre sai com 0; texto puro; o token só existe na URL do
  curl e o stderr do curl é descartado) e SÓ os 2 segredos do Telegram — nada de banco nem da chave do backup. Mesmo
  job em `backup-postgres.yml`. Travado por `scripts/backupFailureAlert.test.js` (script rodado de verdade com `curl`
  falso, 3 mutações e 9 variantes plantadas por workflow). Backup que **nem chega a rodar** (o GitHub desliga o
  `schedule:` após ~60 dias sem push, ou atrasa horas) não gera aviso: este job só vê falha de execução que começou.
- `deploy-firestore.yml` — deploy **manual** de rules/índices.
- `db-migrate.yml` — disparo **manual** (`workflow_dispatch` só): aplica
  `db/schema.sql` (via `db/migrate.mjs`, idempotente) no projeto Neon real,
  usando o secret `DATABASE_URL`. Existe porque a sessão remota do Claude
  Code não alcança `*.neon.tech` (política de rede do ambiente — ver
  `db/CLAUDE.md`), então este é o único jeito automatizado de aplicar o
  schema sem o usuário rodar um comando na própria máquina. Parte do plano
  de migração Firestore→Neon
  (`/root/.claude/plans/baseando-nos-dados-que-partitioned-pixel.md`), ainda
  não conectado a nenhum código de produção.
- `migrate-postgres.yml` — disparo **manual** (`workflow_dispatch` só):
  roda `npm run migrate-verify-postgres` (`scripts/migrate-and-verify-
  postgres.mjs`) contra o Firestore de produção real E o Neon real, usando
  `FIREBASE_SERVICE_ACCOUNT_JSON` E `DATABASE_URL` juntos — mesma restrição
  de rede do `db-migrate.yml` acima (a sessão do Claude Code não alcança
  nenhum dos dois com credencial real). Fecha o item 7 do runbook de
  cutover (`docs/claude/postgres-cutover-runbook.md`) — usado tanto pro
  "ensaio" pré-cutover (item 6) quanto pela migração final do dia do
  cutover; idempotente (upsert), seguro rodar mais de uma vez. **NÃO** roda
  `migrate-firestore-to-postgres.mjs`/`verify-postgres-migration.mjs` como
  2 processos separados — achado real (Codex review, PR #334): 2 leituras
  independentes do Firestore, uma pra migrar e outra pra verificar, corre o
  risco do cron ao vivo escrever entre as duas (o ensaio roda de propósito
  com o cron ativo) e a verificação acusar divergência falsa. `migrate-and-
  verify-postgres.mjs` lê cada coleção do Firestore uma única vez e
  verifica contra o MESMO array em memória, sem reler — corrida eliminada
  por construção. Falha o job (não silencioso) se achar qualquer
  divergência de verdade de contagem/checksum/duplicata de
  `TradeOperation`. Ainda não conectado a nenhum código de produção — só lê
  Firestore e escreve no Postgres, que nada em produção lê até o cutover
  (item 2) acontecer.
- `backup-postgres.yml` — backup diário do Postgres/Neon via `pg_dump`
  (Fase 8 do plano de migração Firestore→Neon,
  `/root/.claude/plans/baseando-nos-dados-que-partitioned-pixel.md`) —
  **pré-requisito obrigatório antes de qualquer decomissão** do backup do
  Firestore (`backup.yml` acima continua rodando em paralelo até o cutover
  real). `scripts/backup-postgres.mjs` gera um dump `--format=custom`
  (exclui `users`/`scanner_locks` — ver o cabeçalho do script) e publica na
  branch `backups-postgres` do MESMO repositório privado
  `mateusraony/sentinel-signals-backups`, mas numa branch **separada** da
  `backups` de `backup.yml` — evita os dois workflows fazendo `git push` na
  mesma branch em janelas próximas (risco de non-fast-forward). Mesma deploy
  key SSH reaproveitada (`BACKUP_DEPLOY_KEY`, escopo já é o repositório
  inteiro). `schedule` deslocado 14min do `backup.yml` (`cron: "37 3 * * *"`
  vs. `"23 3 * * *"`), mesmo motivo. Restauração via `pg_restore` puro (sem
  script próprio, ao contrário do Firestore) — ver
  `docs/restore-postgres.md`. **Dump conferido (01/11/2026):** `scripts/backup-postgres.mjs` falha se o arquivo sair
  com menos de `MIN_DUMP_BYTES` (4.096 B; o dump de um banco só com o schema mede 17.085 B) e imprime o tamanho — um
  dump vazio não vira "backup do dia" (travado por `scripts/backupDumpSize.test.js`).
- `backfill-rtdb.yml` — disparo **manual** (`workflow_dispatch` só) de
  `scripts/backfill-rtdb.mjs` (`docs/known-risks.md` item 152 addendum):
  copia `assetStates`/`signalEvents`/`tradeOperations` do Firestore pro RTDB
  uma única vez (itera `RTDB_MIRRORED_ENTITIES`, então uma coleção nova
  entra automaticamente ao ser adicionada lá — nenhuma mudança neste script),
  fechando o "cold start" do mirror ao vivo (uma `TradeOperation` fechada
  nunca mais é escrita, então nunca convergiria sozinha sem isto). Não faz
  parte de nenhum agendamento — rodar antes de religar qualquer leitura do
  painel pro RTDB de novo.
- `count-signals.yml` — diagnóstico **manual** (só `workflow_dispatch`):
  `scripts/count-1h-signals.mjs` conta `SignalEvent` RF por timeframe contra o
  Firestore real, publica no Job Summary. Apoia uma decisão de produto (vale a
  pena destravar o 1h como cascata de entrada? — `docs/known-risks.md` item
  56, "Retomada 2026-08-03"), não é diagnóstico de rotina nem toca nenhuma
  operação.
- `health-audit.yml` — auditoria de saúde: **duas vezes por dia, 04:40 UTC
  (01:40 BRT) e 00:07 UTC (21:07 BRT, item 254)** (`schedule`) +
  `workflow_dispatch`. O relatório e o aviso do Telegram mostram a **origem**
  do erro (`executor` cron/browser + `error_class`), quando o log tem os
  campos. `scripts/health-audit.mjs` responde "o
  que está falhando e ninguém viu?" (`docs/known-risks.md` itens 164/165) —
  erros/avisos agrupados, operações presas, funil de entrada e o estado do
  episódio de cota, tudo no Job Summary. **Avisa no Telegram só quando acha
  algo**; passada limpa é silenciosa, de propósito (um "está tudo bem" diário
  treina o hábito de ignorar o aviso). **Read-only por contrato**: o job FALHA
  se o script escrever no Firestore. Teto explícito de 570 documentos lidos
  (~1% da cota diária).
  **⏰ [Histórico — vale só para a era Firestore; ver item 254] O horário
  04:40 UTC não é arbitrário** — é quando as duas falhas reais
  de cota aconteceram (04/09 04:43 e 05/09 04:36 UTC), ~21h30 dentro do ciclo
  diário que zera às ~07:00 UTC. Rodar de manhã diria "tudo bem" mesmo num dia
  em que a cota estourou de madrugada, que foi como isso passou dois dias
  despercebido.
  **Nenhuma consulta dela pode exigir índice composto** (itens 165/167):
  ordenação SEM filtro (`list('-created_date', N)`) ou igualdade SEM ordenação
  (`filter({campo}, undefined, N)`) — nunca as duas juntas. Ela lê os erros
  **duas vezes de propósito**: a janela recente responde "o que acontece
  agora", e a amostra por nível impede que um erro da madrugada seja expulso
  por log rotineiro (~2.000 `info`/dia contra uma janela de 300). Travado por
  `scripts/healthAuditQueryTripwire.test.js`.
  **Read-only real desde o item 179**: `DATABASE_URL_READONLY` (secret
  opcional, role Postgres com só `GRANT SELECT`, criação manual no Neon) —
  quando presente, o script troca `DATABASE_URL` por ela antes de qualquer
  leitura; sem ela, cai de volta pra `DATABASE_URL` (read-write) e avisa alto
  em todo relatório. Uma tentativa de escrita com a role read-only ativa
  propaga `permission denied` (42501) e derruba o job — o contador
  `reads`/`writes` no rodapé do relatório é só informativo (Postgres não tem
  cota pra contar), a garantia real é o `GRANT` + o re-throw de `42501`.
- `golden-fixture.yml` — congela candles reais da Binance Spot como fixture
  dos golden tests de paridade (`src/lib/indicators/goldenParity.test.js`,
  `.claude/rules/pine-parity.md`) — roda no runner do GitHub porque a rede das
  sessões do Claude Code bloqueia a Binance. Disparo **manual**
  (`workflow_dispatch`, símbolo/timeframes/quantidade configuráveis); o job
  commita os JSONs numa branch própria e **abre um PR sozinho** — os golden
  tests do CI validam os candles reais antes do merge. Fixture é congelada de
  propósito (teste determinístico e offline); não regravar sem motivo.
- `backtest.yml` — disparo **manual** do motor de backtest histórico
  (`src/lib/backtestEngine.js`, ver `docs/claude/backtest-usage.md`) no
  runner do GitHub (alcança a Binance, diferente das sessões do Claude
  Code). Não usa nenhum secret — backend fake em memória, Telegram no-op —
  só baixa candles públicos e sobe o relatório como artifact. Input
  `futures_data` (default `false`) troca a fonte de Spot
  (`data-api.binance.vision`, mesma do cron ao vivo) para Futures USDⓈ-M
  real (`data.binance.vision`, arquivo em lote — `docs/known-risks.md`
  itens 86/122) — só afeta a MEDIÇÃO do backtest, o scan ao vivo continua
  em Spot (item 4, sem solução gratuita). Input `real_funding` (default
  `false`, **exige `futures_data`** — o workflow falha se pedirem só um)
  cobra funding pela taxa REAL publicada, com sinal e por lado, em vez da
  constante `funding_bps` (`scripts/fetch-backtest-funding.mjs`,
  `docs/known-risks.md` item 131). **A janela precisa terminar no fim de um
  mês FECHADO**: a Binance só publica o arquivo mensal de funding depois que
  o mês vira, então pedir até o mês corrente trunca a série — o run recusa em
  vez de medir uma mistura.

- `backtest-random-baseline.yml` — disparo **manual** da referência
  "mesmas saídas, entradas aleatórias" (`docs/known-risks.md` item 264).
  - **Etapas:** um job baixa os candles uma vez; a matriz roda R0 + N seeds
    (`max-parallel` 20); o último job agrega com
    `scripts/random-baseline-summary.mjs`.
  - **Mesma natureza do `backtest.yml`:** sem secret, backend fake e
    Telegram no-op.
  - **Campos:** as datas são obrigatórias, sem padrão vazio (lição do desvio
    do item 263). São no mínimo 39 seeds.
  - **Caixa "Fibonacci 15m"** (`fib_entry`, item 267): liga `fibEntryEnabled` em
    TODOS os braços, R0 incluído. Desmarcada, o comportamento é o do item 264.
  - **Comparação pareada:** `scripts/compare-random-baselines.mjs` compara
    os resumos com e sem a caixa marcada.
  - **Caixa "Tamanho pela volatilidade"** (`vol_sizing`, item 269): não muda
    nenhum braço. Só acrescenta, no job de resumo, `scripts/vol-sizing.mjs`
    sobre os mesmos relatórios, e publica `resumo-vol-sizing-<família>`. Não pode
    ser marcada junto com a Fibonacci.
  - **Caixa "Filtro de tendência diária"** (`daily_filter`, item 273): também não
    muda nenhum braço. Só acrescenta `scripts/daily-filter.mjs` no job de resumo e
    publica `resumo-daily-filter-<família>`. Não pode ser marcada junto com a
    Fibonacci.

- `pattern-lab.yml` — disparo **manual**, sem campos: laboratório de padrões
  (`docs/known-risks.md` item 266).
  - **Download:** baixa de `data.binance.vision` só até o fim pré-registrado
    (`docs/experiments/pattern-lab-prereg.json`).
  - **Análise:** roda `scripts/pattern-lab.mjs` e publica `resumo-pattern-lab`
    (~30 KB).
  - **Sem secret.** O período final fica lacrado, e o dado dele nem é baixado.

- `weekly-trend.yml` — disparo **manual**, sem campos: teste de tendência
  semanal (`docs/known-risks.md` item 268).
  - **Download:** velas diárias Spot até o fim pré-registrado
    (`docs/experiments/weekly-trend-prereg.json`).
  - **Análise:** roda `scripts/weekly-trend.mjs` e publica `resumo-weekly-trend`
    (~6 KB).
  - **Sem secret.**

- `daily-ema-supertrend.yml` — disparo **manual**, sem campos: teste de
  tendência diária EMA 10/21 + Supertrend(10,3) (`docs/known-risks.md` item 271).
  - **Download:** velas diárias Spot até o fim pré-registrado
    (`docs/experiments/daily-ema-supertrend-prereg.json`).
  - **Análise:** roda `scripts/daily-ema-supertrend.mjs` e publica
    `resumo-daily-ema-supertrend`.
  - **Sem secret.** Mesmo molde do `weekly-trend.yml`.

- `daily-ema-supertrend-replication.yml` — disparo **manual**, sem campos:
  replicação pré-registrada do item 271 em 13 moedas novas (`docs/known-risks.md`
  item 272; `docs/experiments/daily-ema-supertrend-replication-prereg.json`).
  - **Depois da replicação:** reexecuta o item 271 só para o descritivo (curva
    composta, trocas e custo de 10/20 bps).
  - **Artifact:** `resumo-daily-ema-supertrend-replicacao`, com os dois JSONs.
  - **Sem secret.**

- `daily-ema-supertrend-forward.yml` — disparo **manual**, sem campos, só a partir de
  **2028-10-17**: a regra diária em tempo novo (`docs/known-risks.md` item 274).
  - **Testes:** compra (acompanhamento) e venda espelhada (teste próprio), cada um com o
    seu pré-registro (`docs/experiments/daily-ema-supertrend-forward*-prereg.json`).
  - **Recusa** rodar antes do fim pré-registrado, de propósito.
  - **Artifact:** `resumo-daily-ema-supertrend-tempo-novo`, com os dois JSONs.
  - **Sem secret.**

- `targets-test.yml` — disparo **manual**, sem campos: teste pré-registrado "só os alvos mudam"
  (`docs/known-risks.md` item 281; `docs/experiments/targets-prereg.json`).
  - **Plano:** lê o pré-registro e monta 3 janelas × (controle + 6 braços) = 21 rodadas.
  - **Download:** uma vez por janela (Spot); a matriz de replays usa esses candles.
  - **Resumo:** `scripts/targets-summary.mjs` aplica o critério (controle reproduzindo o item 270,
    procedência `--target-arm`, Bonferroni m=6) e publica `resumo-targets-test`.
  - **Sem secret.**

- `t004-pine-vs-producao.yml` — disparo **manual, SEM campos** (um clique): teste pré-registrado T-2026-004 "modo Pine × produção" (`docs/known-risks.md` item 308 addendum 2; `docs/experiments/pine-vs-producao-prereg.json`).
  - **Fonte única:** moedas, datas e chaves de cada braço vêm do pré-registro (`scripts/t004-prepare.mjs`), nunca de digitação (a 1ª tentativa pelo "Backtest histórico" saiu com o campo de overrides vazio).
  - **Etapas:** 4 rodadas em paralelo (W1/W2 × A/B), cada uma baixa os candles da Binance Spot e roda o replay; cada rodada CONFERE (`scripts/t004-verify-config.mjs`) que o relatório usou as chaves do braço; o job `resumo` baixa os 4 relatórios e `scripts/t004-summary.mjs` aplica a regra pré-registrada (diferença A−B com erro por cluster de mês).
  - **Sem secret**, `contents: read`, sem banco/Telegram. Travado por `scripts/t004WorkflowTripwire.test.js` (11 variantes plantadas) e `scripts/t004Summary.test.js`.

- `t006-so-o-trailing.yml` — disparo **manual, SEM campos** (um clique): teste pré-registrado T-2026-006 "só o trailing" (`docs/known-risks.md` item 308 addendum 5; `docs/experiments/t006-trailing-prereg.json`).
  - **O que isola:** só a proteção do stop antes do TP1 (`preTp1TrailEnabled` + `preTp1StopProtectionEnabled`), no contexto da produção (PRIMÁRIO) e no do modo Pine (ESPELHO). Mesma preparação, conferência de configuração e matriz do T-2026-004 (`scripts/t004-prepare.mjs --prereg …`, `scripts/t004-verify-config.mjs`).
  - **Etapas:** 8 rodadas em paralelo (W1/W2 × 4 braços); o job `resumo` roda `scripts/t006-summary.mjs` (regra pré-registrada + confere que os braços repetidos do T-2026-004 reproduzem exatamente).
  - **Sem secret**, `contents: read`, sem banco/Telegram. Travado por `scripts/t006WorkflowTripwire.test.js` (12 variantes plantadas; confere que SÓ a proteção muda entre os pares) e `scripts/t006Summary.test.js`.

- `restore-postgres.yml` — disparo **manual** (`workflow_dispatch`, campo opcional "Arquivo do backup"): restaura um
  backup (branch `backups-postgres` do repo privado de backups, via `BACKUP_DEPLOY_KEY`) num banco NOVO
  (`docs/known-risks.md` itens 282/283). Campo vazio = o backup **diário** mais recente; ou o nome exato de um arquivo
  (`postgres-backup-AAAA-MM-DD[-pre-recuperacao-N].dump`, validado por regex e nunca interpolado no shell).
  - **Destino:** sempre o secret `RESTORE_DATABASE_URL`, nunca o `DATABASE_URL` vivo; recusa rodar se
    forem iguais **e exige o destino vazio (nenhuma tabela com linha, `users`/`scanner_locks` incluídas) antes de
    qualquer escrita**. Não existe opção de apagar nada
    (achado do Codex no PR #513) — refazer é num projeto novo.
  - **Como restaura:** só os dados (`pg_restore --data-only --single-transaction`), com o schema de
    `db/schema.sql`. Termina com linhas por tabela e tamanho do banco no Job Summary.
  - **TLS:** CA **própria** no secret `RESTORE_DATABASE_SSL_CA` (mapeada para a env `DATABASE_SSL_CA` só
    dentro deste job) — nunca o secret `DATABASE_SSL_CA`, que é do banco vivo (com uma CA setada o driver
    confia só nela). Para o `pg_restore` (libpq, que não lê essa env) a URL é refeita com
    `sslmode=verify-full` + a CA em arquivo (`scripts/restore-postgres-report.mjs --libpq-env`).
  - **Todo workflow que conecta no banco repassa `DATABASE_SSL_CA`** — travado por
    `db/workflowsDatabaseCa.test.js` (exceções explícitas e comentadas lá).
  - **Procedimento completo:** `docs/restore-postgres.md`.

- `daily-rule-report.yml` — relatório diário da regra EMA 10/21 + Supertrend no Telegram
  (`docs/known-risks.md` item 275). Roda às **00:23 UTC** (`schedule`) e também por
  `workflow_dispatch`.
  - **Download:** velas diárias Spot das 19 moedas, uma por vez. Uma falha vira "sem dado" no
    relatório, sem derrubar as outras.
  - **Análise:** `scripts/daily-rule-report.mjs --send` mostra comprado/fora, as trocas do dia e
    o andamento desde 2026-10-17. Só acompanha, não decide.
  - **Fonte única:** regra e moedas vêm do pré-registro de compra do item 274.
  - **Secrets:** só `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID`. Nenhuma ordem, nenhum banco,
    `contents: read`.

- `context-probe.yml` — disparo **manual** (`workflow_dispatch` só), sem campos: sonda das fontes do
  Contexto de Mercado (`docs/known-risks.md` itens 284/285, Fase 1).
  - **O que faz:** `scripts/context-probe.mjs` faz 1 requisição por fonte (BLS, Medo e Ganância, RSS do Fed,
    Binance Spot, CORS do `raw.githubusercontent.com` + opcionais) e imprime a tabela no Job Summary. Job
    vermelho = alguma fonte **obrigatória** reprovou o portão da fase.
  - **Regra da fase:** 3 execuções em horários diferentes, 5/5 obrigatórias OK.
  - **Isolamento (travado por `scripts/contextIsolationTripwire.test.js`):** `contents: read`, **sem**
    `DATABASE_URL` (não pode acordar o Neon), sem Telegram, sem Firebase, sem scanner. O motor não importa
    nada de `context*`. Segredo opcional `COINGECKO_API_KEY` (sem ele o `/global` é pulado).
    Segredo opcional `CONTEXT_CONTACT_EMAIL`: vai só no `User-Agent` (o BLS dá 403 sem contato do
    robô); nunca impresso. O calendário dos EUA é o grupo `us-calendar` (BLS `.ics` ou páginas do CPI /
    Employment Situation — qualquer uma serve).
    **Desde 29/10 o BLS segue 403 mesmo com contato** (bloqueia o IP do GitHub): o grupo `us-calendar` também
    aceita a linha `calendario-fixo` (`scripts/contextCalendar.mjs`: `oficial` = BLS/FRED, `confirmada` = 2+ fontes de
    terceiros, senão `a_confirmar` sem alerta). A lista envelhece — a sonda avisa com <60 dias e reprova quando vence
    (item 285, addendum 2).
    Opcionais fora do portão (addendum 3): `financecalendar-*` (sem chave) e `fred-*` (segredo opcional
    `FRED_API_KEY`, sem ele "PULADO"). A chave vai **só na URL da requisição** — resultado/tabela/JSON mostram o
    molde `<FRED_API_KEY>` (travado por teste em `scripts/contextProbe.test.js`).
    Desde a run 5 (addendum 4) o FRED confirmou 4 datas, que viraram `oficial` na lista fixa (`oficial` exige
    URL do BLS, do FRED, do Fed ou do BEA — addendum 8). O financecalendar é lido só de `events[]` (limite
    2.000/dia sem chave).
    Desde o addendum 5 (avisos de evento): FRED do PPI (46) e do PCE (54) conferidos pelo nome, demora do FRED
    (só o metadado `last_updated`, nunca valor de série), DVOL da Deribit (sem chave; a janela é montada na hora
    por `urlAt`, a tabela mostra o molde) e BEA (só a página: o `.ics` deu 404) — todos opcionais.
    Addendum 6: a demora do FRED usa uma 2ª requisição (`companion`, as datas de divulgação do mesmo release,
    com a mesma chave) e há a fonte `bls-api-v1-cpi` (API pública do BLS, lê só o período mais recente).
    Addendum 7: segredo opcional `BLS_API_KEY` (chave grátis do BLS) para CPI/Payroll/PPI na API v2 (só o período,
    a chave só na URL, sem ela "PULADO"); a DVOL não tem mais o valor impresso (termos da Deribit, logs públicos);
    o financecalendar mostra só os nomes dos campos de um evento.
    Addendum 32 do item 285: segredo opcional `BEA_API_KEY` (UserID grátis da BEA) para 3 linhas "BEA — API" (tabelas mensais
    de preços do PCE, T20807 e T20804); a chave só na URL, sem ela "PULADO"; o eco do UserID em `BEAAPI.Request` nunca é lido.
    Addendum 8: a lista fixa (`scripts/contextCalendar.mjs`) cobre CPI, Payroll, PPI, PCE e FOMC; a hora de cada
    tipo é fixa em `KIND_TIMES` (08:30 de Nova York; FOMC 14:00) e a lista é reprovada se uma linha fugir dela.

- `context-collect.yml` — **coletor das datas dos eventos** (Fase 2 do Contexto de Mercado, `docs/known-risks.md`
  item 285, addendum 9). **As 3 coletas do dia (10h, 15h e 00h UTC) saem do fim do "Scheduled scan" da hora cheia** (`workflow_run`, minutos 00 a 09; addendum 25, 14/11/2026 — **não há job próprio no cron-job.org**, e criar um dobraria as coletas); `workflow_dispatch` é só o botão manual; `schedule` com 1 entrada, a reserva diária (11:41 UTC — chega ATRASADA, já medido ~7 h). A janela de divulgação também é disparada pelo **fim do "Scheduled scan"** (addendum 17). **Scan pausado = só a reserva coleta.**
  - **O que faz:** `scripts/context-collect.mjs` lê as datas de CPI/Payroll/PPI/PCE no FRED, junta com a lista fixa
    (FOMC só nela) e grava `events.json` e `status.json` na branch pública **`context-data`** (cria na 1ª vez).
    Desde o addendum 14 grava também, em cada evento CPI/PPI/Payroll futuro, o `values.previous` (o "Anterior" oficial do BLS, calculado do histórico mensal; congelado depois do evento).
    Desde o addendum 15 grava, depois da divulgação, `values.actual` (o "Atual", no 1º instante em que o BLS traz o mês, CPI/PPI só quando as DUAS séries já trazem o mês; parte sem base de cálculo, como o "em 12 meses" de out/2026, fica de fora do texto, addendum 19) e `values.revised` (só se o BLS corrigiu o mês anterior), tudo congelado. Evento divulgado com "Atual" fica 45 dias no arquivo (lista "Últimas divulgações"); evento que já aconteceu nunca vira "a confirmar".
    **Base própria do BLS (addendum 21):** a cada coleta grava também `bls-base.json` na mesma branch pública — os índices crus já publicados (até 40 meses por série) e as lacunas oficiais com motivo (`paralisacao_2025`/`nao_divulgado`, lista fechada). A resposta da API só ACRESCENTA (queda ou resposta parcial = base idêntica, byte a byte; salto > 5% é recusado) e os números dos eventos saem da base já fundida com a API (valor recusado nunca entra em conta alguma). O arquivo só nasce com ao menos 1 valor; o passo de publicação só faz `git add bls-base.json` se ele existir, e a trava do tripwire só aceita `git add events.json status.json` e `git add bls-base.json`.
    **Lacuna oficial no cartão (addendum 22):** junto do "Atual" grava `values.gap` (motivo da lista fechada) e `values.alt` (a "janela alternativa", `"+3,9% de 2025-11 a 2026-10"`, 2 a 11 meses) quando o mês-base do "em 12 meses" é uma lacuna oficial da base; congelam como o "Atual" (e um evento já publicado sem eles os ganha uma vez). Nunca estimativa. `VALUES_KEYS` tem 9 campos (o núcleo do PCE entrou no addendum 33); só passam pela trava `sanitizeValues`.
    **Modo "janela"** (variável `COLLECT_MODE`, só o valor exato `janela`): ligado pelo gatilho `workflow_run` (o fim de cada "Scheduled scan", que o cron-job.org dispara a cada ~15 min; o `if:` do job só deixa começar se o scan é deste repositório, veio de `workflow_dispatch`/`schedule` e terminou de 12h a 14h59 UTC, lido de `workflow_run.updated_at`; addendum 17) ou pela entrada `mode` (job OPCIONAL do cron-job.org, `docs/claude/external-cron-setup.md` — não ligar os dois). O `schedule` do GitHub NÃO serve de relógio da janela (atraso medido de horas, addendum 17). Só trabalha se há evento do BLS divulgado há ≤ 4 h sem "Atual"; senão sai sem rede e sem gravar. A entrada NUNCA entra no texto de um `run:` (travado pelo tripwire).
  - **Único workflow de contexto com `contents: write`**, e só dá push para `context-data`, sem reescrever histórico.
    Segredos só `FRED_API_KEY`, `BLS_API_KEY` (opcional: os números do BLS, addenda 14 e 15), `BEA_API_KEY` (opcional: os números do PCE, cheio e núcleo, addendum 33) e `CONTEXT_CONTACT_EMAIL`. Sem banco (não acorda o Neon) e sem Telegram.
    **Calendário do FOMC no site do Fed (addenda 34 e 36):** `scripts/contextFed.mjs` lê `fomccalendars.htm` a cada coleta (sem chave, fora do modo "janela"). As datas dos anos aceitos (8 reuniões válidas, em ordem, terminando de terça a quinta) viram eventos `oficial` e as passadas entram no `history.json`; data da lista fixa que o Fed não traz mais num ano aceito vira `a_confirmar`; Fed fora do ar não muda nada. `scripts/contextRates.mjs` (juros atuais, NY Fed): o coletor só mostra no resumo (nunca grava em arquivo); o aviso de ANTES do FOMC (`context-alert.mjs`) lê a faixa na hora e a usa como o "Anterior", com a linha de atribuição dos termos de uso do NY Fed (addendum 42).
    **PCE pela BEA (addendum 33):** `scripts/contextBea.mjs` lê T20807/T20804; `values` do PCE tem `source: 'BEA'` e o núcleo em `core_*`; a trava exige a fonte do TIPO (BLS para CPI/PPI/Payroll, BEA para o PCE). O modo "janela" também espera o PCE. A tela mostra os números do PCE (cheio e núcleo, addendum 39) e o Telegram também.
  - **Conteúdo público travado** por `assertPublicShape` (lista fechada de campos; nada de URL, chave, erro, valor do
    FRED ou volatilidade — a única exceção são os números do BLS e da BEA ("Anterior", "Atual", "Revisado"; o núcleo do PCE), domínio público, no formato único) e as regras do
    workflow por `scripts/contextIsolationTripwire.test.js`.

- `context-notify.yml` — **aviso do Contexto no Telegram** (Fase 4a, `docs/known-risks.md` item 285, addendum 12).
  Disparo **manual** (`workflow_dispatch` só, **sem `schedule`**): campos "Categoria" (`teste`, `agenda`, `pre-evento`) e
  "Enviar de verdade?" (padrão **não**: só mostra a mensagem no relatório).
  - **Sem banco:** `contents: read`, nenhum `DATABASE_URL` (não acorda o Neon). Remetente próprio sem banco
    (`scripts/contextTelegram.mjs`) — o canal do Sentinel (`adminTelegram.js`) grava log no Postgres e continua proibido
    no Contexto. O coletor e a sonda seguem **sem** Telegram.
  - **Segredos:** só `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`, e só chegam ao passo quando "Enviar de verdade?" está
    marcado (a simulação nem os recebe). O resultado de uma falha é só um código (`rede`, `http_401`…): nunca a URL, que tem o token.
  - **Categorias:** `teste` sempre permitida; `agenda` e `pre-evento` só se estiverem na variável de repositório
    `CONTEXT_TELEGRAM_CATEGORIES` (Settings → Secrets and variables → Actions → Variables). Vazio/ausente = o padrão (addendum 27): `pre-evento` ligado, `agenda` só no botão manual; `nenhuma` desliga tudo.
  - **Travado por** `scripts/contextIsolationTripwire.test.js` (`problemasDoNotificador`, com variantes plantadas) e pelos
    testes `contextTelegram`/`contextMessages`/`contextNotify`.

- `context-alert.yml` — **aviso AUTOMÁTICO do Contexto, 1 hora antes de cada evento** (Fase 4b, `docs/known-risks.md` item 285, addenda 26 e 27). **LIGADO por padrão (addendum 27):** o gatilho
  automático (`workflow_run`, fim do "Scheduled scan", o mesmo relógio do coletor) só NÃO começa se a variável de repositório `CONTEXT_TELEGRAM_CATEGORIES` for `nenhuma` (vazia/ausente = `pre-evento` e `resultado` ligados; uma lista liga só o listado).
  - **O que faz:** `scripts/context-alert.mjs` confere se falta de **45 a 75 min** para algum evento de data firme; se sim e ainda não avisou, envia 1 mensagem COMPLETA (`buildPreEventBriefing`: importância, "Anterior" do BLS, projeção indisponível dita às claras e o que o BTC fez nas últimas 3 divulgações do tipo via velas da Binance + `history.json`; **sem previsão de direção e sem operações**) e anota em `alerts-sent.json` (`context-data`; só código do evento + hora; travado por `assertPublicSent`). Regras puras em `scripts/contextAlert.mjs`.
  - **Datas passadas:** o coletor (`context-collect.yml`) publica também `history.json` (só datas AAAA-MM-DD por tipo, `scripts/contextHistory.mjs`, travado por `assertHistoryShape` e pela lista fechada de `git add` no tripwire).
  - **Aviso de DEPOIS (addendum 28):** o mesmo job avisa o RESULTADO (`:post` no registro, categoria `resultado`, ligada por padrão): com o "Atual" oficial a partir de 5 min da divulgação; CPI/PPI/Payroll e PCE (BEA, addendum 33) sem o número esperam 2 h; FOMC avisa com 35 min; teto de 6 h. Traz Atual × Anterior (acima/abaixo/igual, fato), BTC desde a divulgação (+5/+30/+60 min só com a vela fechada) e a escala das últimas divulgações; **nunca chama de surpresa** (sem a projeção do mercado).
  - **Resumo do dia (addendum 35, fase `dia`):** depois das 21h de Brasília (00:00 UTC) nos dias em que houve divulgação de data firme, 1 mensagem com os números oficiais de cada uma, o BTC depois delas e no dia, e o que vem a seguir; registro `DIA-AAAA-MM-DD:dia`; categoria `resumo` ligada por padrão (entra no `if:`). Dia sem divulgação não manda nada.
  - **Manual = simulação:** o botão abre com "Enviar de verdade?" desmarcado (sem segredos, não grava).
  - **Escrita:** único workflow de contexto além do coletor com `contents: write`, só `git add alerts-sent.json` + push para `context-data` (sem --force; até 3 tentativas com `fetch`+`rebase`). **Segredos:** só os 2 do Telegram, só na condição de envio. **Sem banco** (não acorda o Neon).
  - **Limite:** scan pausado = sem relógio = sem aviso. Travado por `scripts/contextIsolationTripwire.test.js` (`problemasDoAlertador`, 23 variantes plantadas).

- `context-consensus.yml` — **"Registrar projeção do Contexto"** (Fase 4b-4, `docs/known-risks.md` item 285, addendum 30). Disparo **manual** (`workflow_dispatch` só): campos NUMERADOS, um significado cada (addendum 31): 1) Tipo, 2) Data (vazio = o próximo evento do tipo), 3) no mês %, 4) em 12 meses %, 5) vagas (milhares), 6) juros esperado % (FOMC = taxa), 7) anterior; campo de outro tipo é ignorado com aviso. O usuário digita a projeção que vê (de graça) no calendário do TradingView; `scripts/context-consensus.mjs` (regras em `scripts/contextConsensus.mjs`) converte para formatos FECHADOS e grava `consensus.json` na branch `context-data`; os avisos do Telegram (1 h antes e o resultado) passam a mostrá-la como "informada por você" e a comparar o resultado com ela (acima/abaixo/igual).
  - **Segurança:** 3º workflow de contexto com `contents: write`, só `git add consensus.json` + push para `context-data` (sem --force). **Nenhum segredo, nenhuma variável, nenhum Telegram, nenhum banco**; a entrada digitada vai só por `env:`. Travado por `scripts/contextIsolationTripwire.test.js` (`problemasDoConsenso`, 19 variantes plantadas; cada variável de ambiente precisa receber a SUA entrada) e por `assertPublicConsensus`.

- `context-reaction.yml` — **medição da reação do BTC nas divulgações passadas** (Agenda 4d, etapa 1, `docs/known-risks.md` item 285, addendum 18). Disparo **manual** (`workflow_dispatch` só, sem campos).
  - **O que faz:** `scripts/context-reaction.mjs` lê as DATAS passadas de Payroll/CPI/PPI/PCE no FRED (nunca valor de série), baixa as velas de 1 min do BTC/USDT (`data-api.binance.vision`) e imprime no resumo do job o tamanho do movimento em +5/+30/+60 min contra o mesmo horário em dias úteis sem divulgação. **Medido, não previsto:** sempre com o N, sem texto de direção.
  - **Só leitura:** `contents: read`, nada gravado no repositório (só o JSON de artefato), sem banco, sem Telegram. Segredos só `FRED_API_KEY` (na URL da requisição) e `CONTEXT_CONTACT_EMAIL` (no User-Agent). Travado por `scripts/contextIsolationTripwire.test.js` (`problemasDaMedicao`, com variantes plantadas).

- `context-v2.yml` — **SIMULAÇÃO do Contexto V2** (`docs/known-risks.md` item 285, addendum 46; `docs/claude/contexto-v2-inventario.md`). Disparo **manual** (`workflow_dispatch`, campo "slot" auto/07/12/21), **sem `schedule`**; **TEMPORARIAMENTE também** o fim do "Scheduled scan" (`workflow_run`, minutos 00–09 das 10h/15h/00h UTC) **só nas datas UTC da lista do `if:` (21 e 22/12/2026)**, que é o prazo de validade (item 285 addendum 48). Roda `node scripts/context-v2.mjs simular --live`: 1 GET por fonte pública (OKX, Binance Spot, Alternative.me, mempool.space, DefiLlama, Fed) pelo governador de consumo e imprime a tabela de fontes + o boletim no Job Summary. **A agenda de eventos vem de um 2º checkout SÓ DE LEITURA da branch `context-data` (`--dir context-data`, addendum 49); sem ela o boletim diz "agenda indisponível" em vez de afirmar "nenhum evento".** **Não grava nada** (`gravar` exige as flags `CONTEXT_V2_*` em `on`, que não existem em nenhum workflow), `contents: read`, sem segredo, sem Telegram, sem banco, sem git. Travado por `scripts/contextIsolationTripwire.test.js` (`problemasDoWorkflowV2`, 33 variantes plantadas; exige o molde do `workflow_run`, o filtro, a lista de ≤ 7 datas e exatamente 2 checkouts (main e `context-data`)). Não é ligado a nenhum relógio: a Fase E/F só com autorização do proprietário.

- `overlap-measure.yml` — **medição do portão da Fase 5 do Contexto** (`docs/known-risks.md` item 285, addendum 38): que fração das operações reais ficou aberta durante CPI/Payroll/FOMC (portão ≤ 30%).
  Roda quando um arquivo da medição muda em `main` (`push` com `paths`) e pelo botão manual; **sem `schedule`** (não acorda o Neon sozinho).
  - **Só leitura:** `contents: read`; `scripts/overlap-measure.mjs` só chama `TradeOperation.list`. Segredos só `DATABASE_URL_READONLY` (preferida), `DATABASE_URL` (reserva, com aviso no relatório) e `DATABASE_SSL_CA`; nenhum Telegram/Firebase.
  - **Log público:** só contagens, datas de divulgação e percentuais; falha mostra só um código. Regra pura em `src/lib/contextOverlap.js`; eventos de `history.json`/`events.json` da branch `context-data`. O nome não começa com `context` de propósito (o tripwire do Contexto proíbe banco); tem tripwire próprio (`scripts/overlapMeasureTripwire.test.js`).

- `recovery.yml` — disparo **manual** (`workflow_dispatch` só), com 2 campos ("O que fazer" = `teste-a-seco`/`aplicar`
  e "Só para aplicar: o número do teste a seco…"): **teste a seco** do replay de
  recuperação depois de queda longa do banco (`docs/known-risks.md` item 288).
  - **O que faz:** `npm run recovery -- --mode=dry-run` (`scripts/run-recovery.mjs` → `scripts/recoveryDryRun.mjs`)
    lê o banco, reexecuta o motor vela a vela sobre a pausa numa loja em memória e publica o relatório em
    português no Job Summary + artefato `recovery-dry-run`.
  - **Nunca grava:** `DATABASE_URL_READONLY` quando existe + proxy que recusa escrita + loja em memória.
  - **Teste a seco nunca manda Telegram:** sem segredos do Telegram nesse job; em qualquer modo o pacote
    (`scripts/build-recovery.mjs`, 7º alvo de redirecionamento) põe o Telegram no-op no scanner — travado por
    `scripts/recoveryTripwire.test.js`, que monta o pacote e confere o módulo empacotado.
  - **Para sozinho** se "Scheduled scan" ou "Backfill check" estiverem ligados (lê o estado pela API do GitHub,
    `actions: read`), sem StrategyConfig, com vela faltando na Binance ou banco ainda sem cota.
  - **Modo aplicar** (campo "O que fazer" = `aplicar` + número do teste a seco): job `validar` (o número, só
    dígitos, **antes** do backup) → job `backup` (chama `backup-postgres.yml` via `workflow_call` com o
    sufixo `-pre-recuperacao-<número>`: nome próprio, que o backup diário não sobrescreve nem apaga) → job `apply`
    (`scripts/recoveryApply.mjs`, `timeout-minutes: 190`): confere
    aprovação (número = artefato baixado, ≤ 24 h), workflows pausados, retrato/configuração/velas iguais
    aos do teste a seco e **política estrita** (refaz em memória até agora; evento novo → para sem gravar;
    **"evento" inclui sinal novo**, então na prática o aplicar tem que vir na MESMA hora cheia do teste a seco —
    24 h é só o teto formal; ver `docs/known-risks.md` item 288, addendum de 04/11, `tail_changed`);
    pega os locks `full-scan`/`price-check`; grava pelo mesmo motor; relê e compara; etiqueta; **1**
    mensagem no Telegram (`notifyRecoverySummary`, sucesso ou falha, cortada em ~3.800 caracteres). O número digitado
    só entra por `env:`/`with:` e é validado (só dígitos) — nunca interpolado no shell. **Tempo:** depois de 150 min
    não começa outro ativo (resultado "parcial", cursor só dos concluídos); aos 170 min a aplicação para com
    mensagem e relatório ("tempo esgotado… NÃO rode de novo"). Auditoria de 31/10: `docs/known-risks.md` item 288.
  - Roteiro para o usuário: `docs/claude/recovery-runbook.md`.

- `neon-usage.yml` — **medidor do uso de computação do Neon** (`docs/known-risks.md` item 294). 2x/dia (11:17 e 23:17 UTC, `schedule`) + botão manual
  ("Enviar de verdade?", padrão não).
  - **O que faz:** `scripts/neon-usage.mjs` lê as execuções dos workflows que usam o Neon (`DATABASE_URL` sem prefixo; **não** o `TEST_DATABASE_URL` do CI) na API do
    GitHub e `scripts/neonUsageMeter.mjs` estima os CU-h do período (execução + 5 min de ociosidade, × 0,25 CU, sem contar sobreposição). **É um MÍNIMO**: não vê o
    painel aberto nem o Render.
  - **Avisos no Telegram:** resumo diário (manhã); à noite só se o nível não for OK; ATENÇÃO ≥ 60% do limite ou projeção ≥ 100; CRÍTICO ≥ 80%.
  - **Teto da API do GitHub:** o filtro `created` devolve no máximo 1.000 resultados por consulta; por isso o período é lido por INTERVALOS de datas, divididos ao meio quando chegam a 900 (achado do Codex no PR #548). Histórico cortado = aviso "o consumo real é MAIOR".
  - **Sem banco:** nenhum `DATABASE_URL` (senão gastaria a cota que mede). `contents: read` + `actions: read`; segredos só `GITHUB_TOKEN` e os 2 do Telegram
    (estes só quando há envio). Travado por `scripts/neonUsageTripwire.test.js`.
  - **Calibração opcional** (variáveis do repositório): `NEON_BASELINE_CU_HOURS` + `NEON_BASELINE_AT`; `NEON_BILLING_DAY`.

- `logs-retention.yml` — **retenção do `system_logs`** (`docs/known-risks.md` item 298). 1x/dia (04:52 UTC, `schedule`) + botão manual com 2 campos
  ("O que fazer?" = `simular`/`aplicar`, padrão **simular**; "Guardar quantos dias de log?", 7 a 3650, vazio = 30).
  - **O que faz:** `scripts/logs-retention.mjs` (lógica em `db/logsRetention.mjs`, puro) apaga só os logs com **mais de N dias** (padrão 30), em lotes de 5.000
    (teto 100 lotes por execução). **O agendado SEMPRE aplica**; o manual segue o campo. Só a tabela `system_logs`, só nível e data (nunca o conteúdo: o repo é público).
  - **Travas:** corte estrito (o log com exatamente N dias fica), linha sem data nunca é apagada, e **sem nenhum log recente (queda longa ou relógio errado) não apaga nada**.
  - **Isolamento:** `contents: read`, só `DATABASE_URL` + `DATABASE_SSL_CA`, nenhum Telegram/Firebase; entrada só por `env:`. Falha = job vermelho (sem Telegram). Travado por
    `scripts/logsRetentionTripwire.test.js` (18 variantes plantadas). No Neon grátis apagar **não encolhe** o armazenamento, só para o crescimento.

- `observation-rehearsal.yml` — **ensaio do vigia de stop/alvo** (`docs/known-risks.md` item 299, addendum 6). Disparo **manual** (`workflow_dispatch`, sem campos). Lê o retrato real no RTDB, confere as regras publicadas, busca as velas reais da Binance e manda 2 mensagens "ENSAIO" no Telegram (relatório + exemplo do formato do aviso, valores inventados). **Só lê**: `contents: read`, nenhum `DATABASE_URL` (não acorda o Neon), nenhuma gravação no RTDB, nenhum artefato; o log (público) leva só contagem e código. Segredos: os mesmos do scan (`FIREBASE_DATABASE_URL` entrando como `OBSERVATION_DATABASE_URL`, a credencial do Firebase e os dois do Telegram). Job vermelho = algum ponto do caminho falhou. Travado por `scripts/observationRehearsalTripwire.test.js`.

- **Orçamento de computação do Neon (item 286, travado por
  `scripts/neonComputeBudget.test.js`):** todo workflow com `schedule:` que
  cita `DATABASE_URL` é descoberto sozinho e somado ao disparo externo
  (`SCAN_CADENCE_MIN`). O modelo (compute dorme após 5 min; 0,25 CU) reproduz o
  estouro real de 5 min (~180 h) e hoje dá ~80 h/mês com 15 min (inclui a retenção diária do item 298, +0,7 h); o teste
  **reprova acima de 85 h**. Ao criar/alterar um agendamento que toca o banco,
  rode `npm test` e confira — cada disparo custa ~6 min de banco acordado.

## Deploy

- **Frontend**: Render Static Site (`render.yaml` `sentinel-signals`), automático
  a cada push em `main`. Não migrar para Vercel/Netlify (decisão do usuário).
- **`server/`**: Render `sentinel-signals-api` (Node). Secrets `sync: false` são
  setados no dashboard do Render, nunca no repo.
- **Firestore rules/índices**: passo **manual** —
  `firebase deploy --only firestore:rules,firestore:indexes` (ou o workflow).
  Plano Spark gratuito, **sem Blaze/Cloud Functions**.

## Regras

- O scan roda `src/lib/scanner.js` sem modificação via esbuild
  (`build-scan.mjs`). Ao mudar imports do scanner, verifique os 4 redirecionamentos
  Node (`adminEntities`/`adminTelegram`/`adminPineConfig`/`adminMarketDataProvider`).
  `scripts/dist/` é gitignored — não commitar.
- Não adicione custo (nada que exija Blaze/cartão) sem pedido explícito.
