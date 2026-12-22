# Prompt de continuação — o que falta fazer no Sentinel Signals (reescrito em 20/11/2026)

> **Como usar:** abra um chat novo no Claude Code **neste repositório** e cole **tudo abaixo da linha `=== COPIE DAQUI ===`**
> como a primeira mensagem. O que muda com o tempo (estado do roadmap, números do Neon) o chat novo deve reler nos arquivos
> citados, não confiar neste texto. Se este arquivo ficar velho, atualize-o no mesmo PR em que mudar o estado do que ele descreve.
> (A versão de 13/11 estava velha — descrevia como pendente a aba Trades e o Contexto 4b–5, hoje todos feitos.)

=== COPIE DAQUI ===

Você vai continuar o trabalho no repositório **Sentinel Signals** (painel de sinalização de trading cripto; **nenhuma ordem é
enviada à exchange — TP/Stop são virtuais**). Antes de qualquer coisa, leia, nesta ordem: `CLAUDE.md` (e os `CLAUDE.md`
aninhados das pastas em que for mexer), `.claude/rules/operating-principles.md`, `.claude/rules/trading-safety.md`,
`docs/roadmap.md` ("Prioridades de hoje") e o item **285** de `docs/known-risks.md` (addenda 38–43, os mais recentes).
Depois responda com um resumo curto do que entendeu e **espere o meu "pode seguir"** antes de codar.

**Atualização de continuidade (20/12/2026, Contexto V2 — Fases A–C NO CÓDIGO, tudo desligado):** ler `docs/claude/contexto-v2-inventario.md` e o **item 285 addendum 46**. Existem `scripts/contextV2*.mjs` (módulos puros), `scripts/context-v2.mjs` (CLI: `simular`/`boletim`/`gravar`) e `.github/workflows/context-v2.yml` (só simula; manual e, TEMPORARIAMENTE, automático no fim do "Scheduled scan" só em 21 e 22/12/2026 — 6 rodadas de observação, T-2026-013, addendum 48; o gatilho expira sozinho). **FINAL 22/12 (addendum 50): as 6 rodadas terminaram — 7/7 ok, 83 requisições, nada gravado/enviado; T-2026-013 concluído.** Pendem do proprietário: "aprovado" do visual (D), autorização da Fase E, decidir se inclui 23/12 no gatilho (PCE na seção 1), fechar PR #641. Checagem de expiração do gatilho: nenhuma rodada em 23/12 00:0x UTC. **Achado 21/12 (addendum 49): R1 e R2 rodaram sem ler a agenda (afirmavam "nenhum evento"); corrigido com 2º checkout de `context-data` — só R3 em diante provam as seções 1 e 5.** Flags `CONTEXT_V2_COLLECT/BULLETINS/TELEGRAM` **todas desligadas** (só o valor exato `on` liga). **Nada ligado ao motor, ao scan, ao Telegram real, às telas ou ao relógio existente.** **Pendente, nesta ordem, cada passo só com autorização do proprietário:** (D) protótipos desktop+celular, com todos os estados escondidos, mostrados como imagem e **aprovados** antes de mexer em qualquer tela; (E) ligar a coleta ao relógio existente e **observar ≥ 14 dias com ≥ 40 das 42 janelas** (medir atraso real do GitHub, crescimento real do Git — T-2026-011 é simulação); (F) boletins no Telegram/Dashboard; decidir dominância do BTC (CoinPaprika sem licença comprovada) e validar a SEC. Regras: não contornar bloqueio de provedor (Binance Futures 451 segue aceito), nenhuma mensagem real em teste, nenhum merge com efeito em produção sem os gates. O PR #641 (auditoria OpenTape) é separado; seus 3 documentos já foram incorporados a esta branch.

**Atualização de continuidade (17/12/2026, SOMENTE documentação):** ler também o **item 285 addendum 44** (tarefas CTX-V2-01…13) e as **linhas 5a–5c de `docs/roadmap.md`**, que passaram a ser a fila canônica da evolução de Contexto solicitada pelo proprietário. Não confundir com Fases 1–5 já implementadas. Nenhuma funcionalidade, infraestrutura, cron, provedor, score, scanner ou backtest foi alterado por esse registro. O ambiente atual usa a branch pública `context-data` do GitHub; **não iniciar Cloudflare ou uma base D1 sem prova de necessidade e aprovação**. Prints automáticos excluídos; TP3 somente pesquisa virtual futura.

## 1. Quem sou eu e como trabalhar comigo

- Falo português, **não sou desenvolvedor**: linguagem simples, direta, profissional; aprofunde só quando ajudar a decidir.
  Ao me pedir qualquer ação na tela, use o **rótulo visível** (o texto do botão/campo), nunca o nome técnico interno.
- **Seja honesto e crítico**: separe fato (com `arquivo:linha`), hipótese e recomendação. Não valide minhas ideias
  automaticamente; traga riscos e contrapontos. Se não tiver certeza, diga. Se tiver dúvida, **pergunte** (poucas perguntas,
  cada uma com recomendação).
- **Tudo gratuito** (GitHub, Render free, Neon free, APIs públicas). Nada que exija cartão. **Não reintroduzir Base44**,
  Vercel/Netlify, Cloud Functions/Blaze. **Não habilitar trading real.** **Não alterar o que funciona sem necessidade
  demonstrada.** Dados no painel têm que ser **reais e automáticos** — nada estático, de exemplo ou fake em produção
  (imagens de teste com dados de exemplo são só para eu aprovar o visual e **nunca vão para o repositório**).
- **Segredos nunca no chat** (a chave da BEA só como segredo do GitHub). O repositório e os logs do Actions são **públicos**:
  só contagens/percentuais, nunca símbolo, preço ou resultado de operação.
- **Mudança visual**: gere imagens (computador e celular, harness local não commitado) e **espere meu "aprovado" explícito**
  antes de mesclar. **Mudança sem visual**: pode mesclar sozinho com CI verde, PR `clean` e threads resolvidas. Ação
  destrutiva/irreversível: peça confirmação.
- Disciplina de engenharia: pesquisar antes de planejar, teste primeiro, **mutações plantadas para toda regra nova**, gate
  completo (`npm run lint`, `npm test` com Postgres local, `npm run build`, `npm run typecheck:ratchet` — teto 13, só desce),
  **revisão final de impacto**, e documentar em `docs/known-risks.md` + `docs/roadmap.md` no mesmo PR. Passo manual de infra
  que meu lado precisa fazer = **pedido explícito**; a tarefa só fecha depois que eu confirmar.
- Git: o branch de trabalho é o que a sessão indicar; depois de cada merge (squash) reinicie de `origin/main` com
  `git merge -s ours` da remota + `git reset --hard origin/main`, **sem force-push**. Hooks bloqueiam `rm -rf` com variável e
  comando que misture `push` e a palavra `main` — **não contorne**: separe os comandos. Teste de banco precisa do Postgres
  local (`pg_ctlcluster 16 main start`; role `neondb_owner` / banco `neondb`, senha do CI em `.github/workflows/ci.yml`).

## 2. O que já está pronto (não refazer)

- **Neon/continuidade:** scan a 15 min, retenção de `system_logs`, medidor de uso (calibrado), recuperação depois da queda
  (item 288), **modo de observação O1+O2** (retrato no RTDB + vigia de stop/alvo; **ensaio rodado por mim em 12/11, sucesso**),
  painel que só consulta o banco com a aba visível (item 301). Itens 282/283/286/288/294/298/299/300/301.
- **Aba Trades** (cartão, resumo do topo, filtros, linha do histórico — itens 302–305) e **Raio-X de UI/UX** (todos os
  críticos, Alta e Média corrigidos — `docs/claude/ui-audit-criticos.md`). Cores de hover padronizadas (guarda `hoverColors.test.js`).
- **Contexto de Mercado (itens 284/285), Fases 1–5 completas**, só informativas (nunca tocam motor/score, sem Neon):
  coletor 3x/dia pelo fim do scan, faixa "Agenda de eventos dos EUA" (CPI/Payroll/PPI/PCE/FOMC), números oficiais do BLS e da
  BEA (**PCE na tela em 2 cartões, cheio e núcleo**), "como o BTC reagiu antes", aviso 1 h antes e aviso de depois no
  Telegram, projeção que eu registro, resumo do dia às 21h, datas do FOMC lidas no site do Fed (2027 conferido, addendum 43),
  **faixa-alvo dos juros do NY Fed como "Anterior" do FOMC** (só no aviso; nunca gravada na branch pública) e o **selo "Aberta
  durante o CPI (10/11)"** nas abas Trades e Histórico (portão medido: 28,8% das operações, ≤30%).
- Relatório diário EMA+Supertrend no Telegram (itens 271–275), `neon-usage.yml`, `health-audit.yml`, backups.

## 3. O que falta (estado histórico abaixo; para Contexto V2 prevalece o novo roadmap)

**CTX-V2 — pedido de 17/12/2026 (PENDENTE, planejamento registrado):** consultar `docs/roadmap.md` linhas **5a–5c** e `docs/known-risks.md` item **285 addendum 44**. Prioridade: auditar jobs/fontes/licenças/cotas existentes antes de criar algo; depois três boletins informativos 07h/12h/21h, notícias/on-chain/sentimento com cache, alertas claros e história contextual por operação; somente depois pesquisa quantitativa/TP3 no backtest. **Não rodar nem implementar sem seguir os gates, a aprovação visual e as provas de orçamento gratuito**. O resumo das 21h **atual** só acontece em dias com divulgação (não afirmar que três boletins já estão feitos). As rotinas de contexto não devem depender de Neon e nenhum dado privado vai à branch pública.

**A. Só o tempo resolve — conferir quando chegar a data (mensagem/tela reais):**
1. **25/11/2026 ~09:30 de Brasília:** primeiro **PCE real** — aviso de antes no Telegram, tela com os 2 cartões, aviso de depois.
2. **09/12/2026 ~15h de Brasília:** primeiro **FOMC com a faixa do NY Fed** no aviso (faixa-alvo, taxa efetiva e a atribuição dos
   termos de uso). O alerta nunca grava a taxa na branch pública.
3. **A partir de 17/10/2028 (UTC):** teste agendado da regra diária em tempo novo (item 274; o workflow recusa antes).

**B. Pequeno, sem data apertada (posso fazer quando eu pedir):**
4. **Reunião de 27/10/2027 é "só de estratégia" (sem decisão de juros):** o coletor a trata como FOMC normal. Antes de outubro de
   2027, marcá-la para não gerar aviso de "decisão" com "Anterior" (confirmar no comunicado do Fed). Item 285, addendum 43.
5. **Termos do NY Fed da API:** a busca só confirma que os Termos de Uso gerais valem também para a API; o texto literal não foi
   lido (a página não abre na rede da sessão). Uso atual é ~8 leituras/ano.
6. **Neon:** reler o console (Overview → Usage) ~1x por semana e comparar com o medidor (que só vê o GitHub); só mexer se os
   números mostrarem necessidade.
7. **Investigar os `warn` ruidosos do `system_logs`** (item 298): confirmar os números nos logs antes de citar.

**URGENTE (25/11/2026):** o servidor da API no Render está SUSPENSO por limite de horas grátis (739,37/750 h, item 309): painel sem dados até o próximo período de cobrança; o scan/Telegram seguem. Já feito: `keep-warm` com janela do dia (08h–00h de Brasília) e aviso no Telegram de queda/volta. **Causa confirmada pelo usuário: outros serviços Web grátis ligados no workspace (agora suspensos; sobrou só o `sentinel-signals-api`).** O servidor volta em 01/12. **Orçamento de todos os limites grátis: `docs/limites-gratis.md`** (roteiro mensal de 5 min; regra "conta antes de criar").

**C. Depende de decisão minha (pergunte-me antes; não faça por conta própria):**
0. **Visual do painel (roadmap, linha 9):** direção APROVADA em 21/11. Entregue em 2 PRs: **PR 1 (visual global: cores, painéis planos, fonte IBM Plex)** e **PR 2 (estrutura: régua no cartão, Resumo, alertas em cartões, Desempenho reorganizado)**.
   **Falta só decisão minha: EMOJIS** — o item 280 manda melhorar, não remover, e há testes protegendo o vocabulário (o Telegram usa o mesmo); os mockups aprovados mostravam a tela sem emojis, então pergunte-me se quero tirar do Dashboard.
   **Comparar** (pedido de 21/11) virou gaveta lateral (`CompareDrawer`) — antes abria no meio da página e obrigava a rolar.
   **What-If (24/11):** o simulador agora também modela Chop Exit e invalidação pelo Range Filter antes do TP1 (desligados por padrão, como o scanner; item 306 addendum 6). Falta só o usuário conferir no Ajustes o interruptor da confirmação de 15 min (a sessão não lê o banco).
   **Aba Trades** (pedido de 21/11) recebeu o mesmo visual (cartões planos de larguras diferentes, títulos com marcador, texto mínimo de 11 px, tom quente uniforme) sem mover nem remover nada aprovado; `MetricSummaryCard` tem o modo `flat` (opt-in). Aguardava o "pode mesclar".
   **Regra do usuário (21/11): ao mostrar/entregar mudança visual, abrir TODOS os estados escondidos** (histórico recolhido, detalhes técnicos, observações, janelas, celular) — ver `.claude/rules/operating-principles.md`. Na aba Trades isso já foi feito e corrigido (título "Horários", azul das observações, cantos).
   **Outras páginas:** Histórico foi refeito com estrutura nova (21/11) — a 1ª tentativa só mudou cor/tamanho e o usuário percebeu: **em cada página, mexer na ESTRUTURA (ordem, agrupamento, colunas, redundância), não só na pele**. Verificação foi mesclada; Ativos mesclado; Alertas mesclado; Ajustes mesclado; Logs refeito (PR aberto; a 1ª versão só reorganizava e o usuário pediu mais entendimento — agora tem resumo de saúde, problemas agrupados, gráfico de 24 h, legenda e "o que significa/o que fazer" por linha, em `src/lib/logInsights.js`; **lição: além de mudar a estrutura, a página precisa ajudar a entender o dado**). Logs mesclado (#614). Pine Script refeito (PR aberto; `src/lib/pineInputs.js` mostra o que o Sentinel lê do código × o que vale só no TradingView). Pine Script mesclado (#615). Backtest refeito (PR aberto; `src/lib/backtestInsights.js` lê o relatório em português, e o Aplicar ao Scanner mostra o que muda). Backtest mesclado (#616). Ajuste Fino (What-If) aprofundado a pedido do usuário (PR aberto): motor auditado (item 306 do known-risks; 3 divergências corrigidas, o que o simulador NÃO faz está declarado na tela), recálculo automático, histórico de testes e análise visual — `src/lib/whatIf.js` + `src/components/backtest/whatif/`. What-If mesclado (#617). Regime/time stop dentro do simulador (padrão = produção) e "Reavaliar nos dados atuais" mesclados (#618; item 306, addendum 23/11); falta modelar trailing pré-TP1/runner/4h-15m/minRR se o usuário pedir. **Relatório mensal refeito (PR aberto, aguardando o "pode mesclar") — era a última da fila:** `src/lib/monthlyInsights.js` (leitura do mês em português: o que dá/não dá para concluir, dependência de uma operação só, de onde veio o resultado, mês × anterior), barras empilhadas no lugar das pizzas, tabela com filtro/Duração, mês em português, falha de carga que não diz mais "nenhuma operação". A fila de páginas acabou (Revisor é só aviso de pausa). **Emojis: decidido em 23/11 — ficam (o usuário gosta; animações liberadas só pontuais, sem loop infinito).** **Ajuste Fino (23/11, PR aberto): histórico sem duplicar (identidade = pedido + valores), grava só ao soltar o controle, faixa "Resultado ao vivo" grudada no topo e "Em tela agora: #N de M" no painel de testes.** **Trailing do stop ANTES do TP1 no simulador feito (PR aberto, 23/11): interruptor com padrão = produção + 2 ajustes individuais (começa em / distância, em × ATR), mesma função do scanner, provado vela a vela.** **Depois dele (PR aberto, 23/11): trailing do runner, saída do runner pelo Range Filter e piso R:R também no simulador, com padrão = produção e ajustes individuais.** **Confirmação de 15 min / filtro 4h no simulador: DESCARTADO em 23/11** (eu tinha dito "viável, próximo PR" sem checar a produção): a confirmação está BYPASSADA desde 22/08 (item 121; o simulador já entra no fechamento da vela, como o scanner) e o filtro 4h para sinais de 1h é só de backtest; a tela do What-If agora lê a configuração real e diz isso. Falta (opcional): Chop Exit/invalidação pré-TP1 (desligados por padrão). **Botão de confirmar em vermelho suave (opção B) nas ações destrutivas: feito (PR aberto, 23/11).** **"Aplicar ao scanner" a partir do What-If: feito (aguardando merge, depois do botão vermelho) — usa o que o usuário achou na análise; grava só as chaves que mudam, só com leitura fresca do banco, e mostra o que não dá para aplicar. Próximo combinado: confirmação de 15 min + filtro 4h no simulador (aprovado pelo usuário em 23/11).**
   Pendência pequena: bloco do Desempenho sem dados some e a coluna pode ficar com buraco. Como mostrar antes/depois: Playwright + Vite com `backend`, `useAuth` e o provedor de preços simulados (tudo fora do repositório).
8. **Aba Trades:** mostrar o lucro em **USDT** (precisa da minha banca) e a **linha do tempo completa do stop** (exige mudança
   no motor: skills `sentinel-trading-engine-review` + `sentinel-state-machine-test`, plano e minha aprovação).
9. **Contexto, Fase 6 (opcionais):** on-chain, notícias por RSS, horário silencioso. Só se eu pedir.
10. **Modo de observação O3** (motor completo em memória): só com dado de uma queda real do banco.
11. **Teste de restauração do backup** (`restore-postgres.yml`): nunca rodou (precisa de um Supabase meu).
12. **Paridade Pine (Premium desde 24/11/2026):** passo 1 e passo 2 FEITOS (itens 307/308). Indicadores batem com o TradingView; a janela do scanner subiu de 150 para 300 candles; e a lista de negociações do Pine v13.2 × o Sentinel em "modo Pine" dá 33/33 entradas e 27/33 saídas iguais (BTC 4h). **Decisão minha pendente:** o trailing pré-TP1 (padrão da produção desde 08/2026) custou −0,32 R/op contra o modo Pine nessa janela (35 ops, inconclusivo); só vale o teste pré-registrado T-2026-004 (**RODADO em 25/11/2026: inconclusivo**, ver `docs/registro-de-testes.md` T-2026-004: A−B = +0,006 em W1 e +0,233 em W2 [−0,010; +0,476]; modo Pine oscila ~50% mais). **T-2026-006 (só o trailing) RODADO em 26/11/2026: inconclusivo** (PRIMÁRIO desligada−ligada: W1 +0,082 [−0,112; +0,275], W2 +0,254 [+0,026; +0,482]; oscilação ~1,2 × ~0,8; reproduziu o T-004 exato; ver `docs/registro-de-testes.md` e `docs/experiments/runs/2026-11-26-t006-so-o-trailing-resultado.json`). A decisão sobre o trailing é do usuário (nada mudou na produção; o meio-termo breakeven ligado/trailing desligado NÃO foi testado). Pré-registros: `docs/experiments/pine-vs-producao-prereg.json` e `docs/experiments/t006-trailing-prereg.json`. O usuário já disse que inclina a deixar o trailing desligado, mas a decisão final continua dele. **Regra nova:** todo teste é registrado em `docs/registro-de-testes.md` no mesmo PR. Também sobra o Time Stop com tier por barra (Pine) × congelado (Sentinel).
13. **Teste com usuário leigo (26/11/2026, T-2026-007, item 310):** 3 agentes leigos avaliaram as 12 telas num painel com dados de exemplo; relatório em `docs/relatorio-teste-usuario-leigo-2026-11-26.md`. **Pendente, do usuário:** decidir o que corrigir (encerrar à mão sem preço de saída, stop sem validação, ativo duplicado, alertas de preço sem tela, Pine aceita texto sem sentido, textos para leigo). Nada foi alterado no produto.

**D. Travado de propósito (não mexer sem pedido):** Bloco 1 (flags dormentes) e o eixo "estratégia/amostra" — a entrada não
tem vantagem comprovada (itens 264/265); Futures/funding (451 de datacenter US); execução real; Strategy Reviewer pausado.

## 4. Primeira resposta que espero de você

1. Resumo (≤ 15 linhas) do que entendeu e do estado atual (releia `docs/roadmap.md`; se algo aqui estiver velho, diga).
2. Qual item da seção 3 você recomenda atacar primeiro e por quê, e as perguntas que tiver (poucas, com recomendação).
3. Só depois do meu "pode seguir" comece a implementar.

=== FIM DO PROMPT ===
