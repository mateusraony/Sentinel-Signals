# Sentinel Signals

Painel de monitoramento de sinais de trading cripto. Escaneia pares via API
pública da Binance, calcula indicadores técnicos (Range Filter, RSI, MACD, EMA,
ATR, ADX, Choppiness, estrutura SMC/ICT), gera sinais de confluência
multi-timeframe e gerencia o ciclo de vida de operações (entrada → TP1/TP2/stop
→ fechamento), com alertas via Telegram. **É um painel de sinalização — nenhuma
ordem é enviada à exchange (TP/Stop são virtuais).**

Originado na plataforma no-code **Base44**, migrado para **Firebase** e, em
2026-09-12, para **Postgres/Neon** (dados de negócio). Não reintroduza
`@base44/*`, `base44.com` nem nada do ecossistema Base44.

> Detalhe por domínio vive em `.claude/rules/`; riscos em `docs/known-risks.md`;
> **o que está pendente e em que ordem em `docs/roadmap.md`**.
> Este arquivo é o índice permanente — mantê-lo **abaixo de ~200 linhas**.

## Stack

- **Frontend**: Vite + React 18 (JSX, não TS — `checkJs` é best-effort),
  Tailwind, shadcn/ui, TanStack Query, React Router. **Static Site gratuito no
  Render** (`render.yaml`, serviço `sentinel-signals`, deploy a cada push em `main`).
- **Backend**: **Postgres/Neon** para **todas** as entidades de negócio
  (`ENTITY_TABLES` em `db/pgEntitiesCore.mjs`, inclusive `StrategyConfig` e
  `TelegramFilters`; cutover 2026-09-12, `docs/claude/postgres-cutover-runbook.md`)
  + **Firebase** só para Auth e `users/{uid}.role` (`requireAdmin`,
  `server/index.js:298`). `src/api/entities.js` é cliente HTTP de `server/`.
  Código Firestore antigo = legado (`scripts/adminEntitiesFirestoreLegacy.js`).
  **Neon free: o que estourou é COMPUTAÇÃO (100 CU-h/mês), não espaço** — scan de
  5 min = banco sempre acordado (~180 h); por isso ~15 min (itens 282/283/286).
  - **Auth**: anônima temporária (ver decisões abaixo).
  - **Sem Cloud Functions / sem Blaze** — restrição **permanente** (o usuário
    recusou cartão/custo). `functions/` existe mas nunca é deployado. Não sugira
    Cloud Functions/Blaze de novo sem pedido explícito.
- **`server/`** (Express + `firebase-admin` + `pg`): **está deployado** no
  Render como `sentinel-signals-api` — API de entidades sobre Postgres/Neon
  (ver acima) + `POST /webhook/tradingview` (só loga + notifica Telegram,
  **nunca envia ordem**), `GET /health` (keep-warm, não checa dependências),
  `GET /ready` (checa Postgres de verdade, item 252), `POST
  /api/telegram-notify` (não usado pelo frontend hoje). Secrets via env do
  Render (nunca no repo).

## Arquitetura de dados

`src/api/entities.js` exporta `backend` (cliente HTTP → `server/` → Postgres):
`backend.entities.<Nome>.{list,filter,create,update,delete,...}`, mais
`backend.locks` e `backend.tradeOps`. O mesmo contrato roda no cron via
`scripts/adminEntities.js` → `db/pgEntitiesCore.mjs`. Ao adicionar entidade,
registre-a em `ENTITY_TABLES` — nunca chame banco direto nos componentes.

| Schema de referência (`docs/schema-reference/*.jsonc`) | Tabela Postgres |
|---|---|
| `MonitoredAsset` · `AssetState` · `SignalEvent` | `monitored_assets` · `asset_states` · `signal_events` |
| `TradeOperation` | `trade_operations` (+ âncora `active_ops_anchor`: 1 op ativa por ativo) |
| `PriceAlert` · `SystemLog` · `VerificationTask` | `price_alerts` · `system_logs` · `verification_tasks` |
| `User` | `users` (`{ role }`; o `requireAdmin` ainda lê o **Firestore**) |
| `TradingviewWebhookEvent` | `tradingview_webhook_events` (só `server/`) |
| — | `scanner_locks`, `strategy_config` (painel↔cron), `telegram_filters` (item 47) |

## ⚠️ Decisões intencionais — não "corrija" sem pedido

Revertidas/pausadas de propósito a pedido do usuário (ver `docs/known-risks.md`):

1. **Sem tela de login.** `AuthContext.jsx` faz `signInAnonymously()` — qualquer
   URL entra. `firestore.rules` ainda exige `isSignedIn()`. `Login.jsx` existe,
   só não é renderizado. Reativar exige mexer em `App.jsx` + `AuthContext.jsx`.
2. **Telegram direto no navegador (canal "ao vivo").** `src/lib/telegram.js` /
   `TelegramSettings.jsx`: token + chat_id em `localStorage`, envio direto do
   browser. Só funciona com a aba aberta. O **canal 24h** (scan agendado) é
   separado e usa o token com segurança, fora do browser.
3. **Strategy Reviewer pausado.** `src/pages/StrategyReviewer.jsx` é placeholder;
   `src/api/agents.js` segue implementado mas desconectado.
4. **Divergência Futures (painel) × Spot (cron) — aceita formalmente**
   (`docs/known-risks.md` item 4): não há workaround gratuito (proxy bloqueado
   pela Binance; self-hosted fora dos EUA e VPN pago violam as restrições).
   Limitação aceita enquanto o projeto for 100% gratuito. Trocar por Bybit/OKX
   é decisão de produto separada — não recomende sem pedido explícito.

Outras decisões permanentes: **não** reintroduzir Base44; **não** usar Vercel/
Netlify (manter GitHub + Render + Firebase); **não** habilitar trading real;
**não** alterar algo funcional sem necessidade demonstrada.
**Contexto de Mercado (itens 284/285):** Fases 1–3 e 4a feitas (sonda, coletor `context-data`, faixa no
Dashboard, Telegram manual sem banco; números do BLS — Anterior/Atual/Revisado, addenda 14-15); 4b avisos automáticos **antes (1 h) e depois (resultado)** do evento, completos e ligados por padrão (addenda 26-28), com a projeção que o usuário registra (addendum 30) e o PCE oficial automático da BEA, cheio e núcleo (addendum 33), o resumo do dia às 21h (addendum 35) e as datas do FOMC lidas no site do Fed (addendum 36), o PCE na tela e a faixa do NY Fed no aviso do FOMC (addenda 39/42) e o selo "aberta durante o evento" no Histórico (Fase 5, addendum 41); só a 6 (opcionais) segue pendente, e só se o usuário pedir. Só informativa — nunca toca motor/score; sem Neon.

## Scan agendado (GitHub Actions) — roda sem navegador

`.github/workflows/scan.yml` roda `scripts/run-scan.mjs`; o `schedule:` interno
(`7 */6 * * *`) é só fallback (6 h) — o cadenciamento real de ~15min vem de
disparo externo (cron-job.org via `workflow_dispatch`), ver
`.claude/rules/ci-deploy.md` e `docs/known-risks.md` item 18. `run-scan.mjs`
chama `scanAllAssets()` / `priceCheckActiveOps()` **de `src/lib/scanner.js` sem
modificação** — mesma lógica no browser e no cron. `scripts/build-scan.mjs`
empacota com esbuild e redireciona 4 imports para versões Node:

- `@/api/entities` → `scripts/adminEntities.js` (re-export de `db/pgEntitiesCore.mjs`, Postgres direto)
- `./telegram` → `scripts/adminTelegram.js` (lê token/chat_id de env)
- `./pineParser` → `scripts/adminPineConfig.js` (**lê `StrategyConfig/current` do
  Postgres** — o mesmo registro que a página Pine Script escreve via `syncPineToAssets`;
  mantenha o par `DEFAULTS`/`SYNCED_STRATEGY_KEYS` espelhado com `src/lib/pineParser.js`).
- `./marketDataProvider` → `scripts/adminMarketDataProvider.js` (Binance Spot —
  Futures dá 451 em datacenters US, ver decisão item 4 abaixo).

Rodar local: `npm run scan`. Secrets do workflow (Settings → Secrets → Actions):
`FIREBASE_SERVICE_ACCOUNT_JSON`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`,
`HEALTHCHECKS_PING_URL` (opcional, watchdog) e `DATABASE_URL` (Postgres).
`scripts/dist/` é gitignored.

**Outros workflows**: `ci.yml` (lint + `npm test` Vitest + build a cada PR/push),
`backup.yml` (Firestore → repo privado de backups), `backup-postgres.yml`
(backup diário do Neon; `restore-postgres.yml` é manual, ainda não testado),
`keep-warm.yml` (ping `/health` a cada 10 min p/ não hibernar o Render free),
`daily-rule-report.yml` (relatório diário EMA+Supertrend no Telegram),
`health-audit.yml` (2x/dia), `db-migrate.yml` (**migração de schema manual**),
`deploy-firestore.yml` (rules/índices, manual). Lista completa:
`.github/workflows/`.

## Segurança — não regrida (detalhe em `.claude/rules/security.md`)

1. Secrets de terceiros **nunca no client** (exceção temporária consciente: o
   token do Telegram do canal "ao vivo", decisão do usuário — não estenda).
2. **`firestore.rules` é a fonte de verdade de autorização.** Coleções de negócio
   liberadas p/ qualquer `isSignedIn()`; `users/{uid}` não pode setar `role` no
   client; promoção a admin é manual. Antes de mudar rules, rode
   `firebase deploy --only firestore:rules` e confira que não sobrou `if true`.
3. **Trading é read-only/virtual.** Nenhuma skill/ferramenta pode criar/cancelar
   ordem, mexer em posição/alavancagem ou habilitar live. Ver
   `.claude/rules/trading-safety.md`.

## Comandos

`npm run dev` · `npm run build` · `npm run lint` / `lint:fix` · `npm test` ·
`npm run typecheck` (best-effort) · `npm run scan` · `npm run backtest`
(replay histórico local — ver `docs/claude/backtest-usage.md`) ·
`npm run preview`.

## Roteador de capacidades (o que carregar por tarefa)

Sempre **considere** todas as capacidades; **carregue/execute** só a relevante.
Skills em `.claude/skills/`, regras em `.claude/rules/` (carregam pelos
`CLAUDE.md` aninhados nas pastas de cada domínio).

| Tarefa | Ative |
|---|---|
| Bug | `sentinel-bug-audit` (reproduzir → teste de regressão → verificar) |
| Motor de trading | `sentinel-trading-engine-review` + `sentinel-state-machine-test` (concorrência, replay temporal) |
| Pine/indicador | `sentinel-pine-parity` (comparação barra a barra) |
| Visual/UI | `sentinel-ui-review` (não tocar lógica de negócio); identidade/estética: `frontend-design` + `design-critique`, `ux-copy`, `accessibility-review`, `design-system` |
| Segurança/secrets/exec | `sentinel-security-review` (menor privilégio, blast radius, rollback) |
| Milestone grande | `sentinel-release-gate` + plan mode |
| Decisão crítica | `sentinel-council-review` (revisores independentes) |
| Consulta histórica | `CLAUDE.md` → `.claude/rules/` → memória nativa |

## Limitações conhecidas (não são regressões)

- **A entrada da estratégia não tem vantagem comprovada sobre entrar ao acaso**
  com as mesmas saídas (`docs/known-risks.md` item 264). Decisão aceita no item
  265: produção igual, ajuste de entrada só com teste pré-registrado. O valor
  medido é controle de risco (trailing pré-TP1, itens 132/263), não edge. O
  laboratório de "smart money" (266), a Fibonacci 15m (267), a tendência semanal
  (268), o tamanho pela volatilidade (269) e o alvo estrutural Fibonacci/topo 4h (281) não passaram na régua pré-registrada.
  **Exceção (itens 271/272):** a regra diária comprado/fora "EMA10 > EMA21 e Supertrend
  (10,3) de alta", testada isolada (fora do motor), **passou** na carteira de 6 moedas
  e **replicou** em 13 moedas novas (BTC sozinho não passa); como filtro das entradas do
  Sentinel **não** passou (273). Fora do motor; só o relatório diário no Telegram (275). Ganho de risco e momento.

- `npm run typecheck` roda no CI **como catraca**, não exigindo zero
  (`npm run typecheck:ratchet`, item 166): o teto é o passivo atual (`TETO = 13`
  em `scripts/typecheck-ratchet.mjs`, conferido em 2026-10-28) e **só pode
  descer**. Zerado em 2026-08-13 e de volta a 16 justamente por não ter guarda
  nenhuma. Corrigiu erros? `npm run typecheck:ratchet -- --update` baixa o teto.
- **Cobertura** (`npm run test:coverage`, item 166): motor 86-99%, camada de
  tela ~30-55% desde o smoke test de páginas. Era 0,0% em `src/pages`,
  `src/components` e `src/hooks` até 2026-09-05.
- Bundle principal já dividido por rota (`React.lazy`, `App.jsx`) +
  `manualChunks` (`recharts`/`firebase`) + `import()` dinâmico do `jspdf`
  (`MonthlyReport.jsx`) — chunk principal em ~410kB (era 2.525kB). Os chunks
  de `recharts`/`firebase` continuam grandes de propósito (vendor libs
  isoladas, cacheiam bem entre deploys) — ver `docs/roadmap.md` Bloco 5.
- `react-hooks/exhaustive-deps` é `warn`; há omissões **intencionais**
  (`useAutoScan.js`, `AssetCard.jsx`) — não "corrija" sem entender o porquê.

## Convenções

- Imports internos via alias `@/` → `src/` (sincronizar `vite.config.js` +
  `jsconfig.json` — não é automático).
- Logging estruturado: `logInfo`/`logWarn`/`logError`/`logDebug` de
  `src/lib/logger.js` (grava em `SystemLog`) em vez de `console.*` ou catch vazio.
- Não adicione dependência nova sem confirmar uso real (este projeto já removeu
  várias dependências mortas do template Base44).

## Regras sempre carregadas (imports)

Princípios do dia a dia e política de trading valem em toda sessão. As demais
regras de `.claude/rules/` carregam pelos `CLAUDE.md` aninhados nas pastas de
cada domínio (`src/lib/`, `src/api/`, `src/pages/`, `src/components/`, `server/`,
`scripts/`, `.github/workflows/`).

@.claude/rules/operating-principles.md
@.claude/rules/trading-safety.md
