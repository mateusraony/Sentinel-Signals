# Roadmap — o que está pendente e em que ordem

Índice do que ficou em aberto ao longo das Fases 1-5. **Não duplica conteúdo**:
cada item aponta para a seção canônica em `docs/known-risks.md`. Existe porque a
pendência estava espalhada em cinco itens numerados e num plano de sessão, e
plano de sessão morre com a sessão.

## Prioridades de hoje (2026-10-27) — leia isto primeiro

Os blocos 0-6 abaixo são o **histórico do eixo "estratégia/amostra"** (parado
desde meados de outubro: a entrada não tem vantagem comprovada, itens 264/265).
O que manda agora é **continuidade do sistema**, depois a camada de contexto.

| # | O que | Estado | Onde |
|---|---|---|---|
| 1 | **Neon sem cota de computação** (110,33 de 100 CU-h; espaço ok, 70 MB). Causa: scan de 5 min = banco nunca dorme (~180 h/mês). Renovação provável **01/11** (a confirmar). **Scan a 15 min já está no código (item 286)**; guarda de CI mantém o orçamento < 85 h (hoje 79,4 h, estimativa) | **Neon voltou em 01/11 e o scan foi religado em 04/11 (17:10 UTC).** Achado: o cron-job.org disparava a cada **10 min** (modelo do projeto: 111,4 h/mês, acima das 100 h grátis → estoura ~dia 27); precisa estar em **15 min** (79,4 h). **Conferido em 05/11 pelos horários dos runs do `scan.yml` (02:15, 02:30 e 02:45 UTC): o job já está em 15 min.** Com a retenção do `system_logs` (linha 4) o orçamento estimado fica em ~80 h/mês (o guarda de CI reprova acima de 85). **Medidor do Neon feito em 06/11 (item 294):** `neon-usage.yml` estima o consumo pelo histórico do GitHub e avisa no Telegram (resumo diário; ATENÇÃO a 60%, CRÍTICO a 80%). É um mínimo (não vê o painel aberto); calibrar com o painel "Usage" do Neon se um dia o usuário o achar | itens 282/283/286/288 |
| 2 | Modo de observação independente do banco ("completo", decisão 23/10) | **Plano escrito em 11/11/2026 (item 299)**, fases O0–O5; o usuário mandou seguir a recomendação: **O0→O2 agora** (retrato em RTDB gravado por todo scan bom, vigia de stop/alvo que avisa no Telegram quando o banco cai, sem entradas novas, retrato confiável por até 2 h) e **O3 (motor completo em memória) só depois de dado**. O observador **nunca escreve no Postgres**; a volta é reconciliada pela recuperação (item 288). **Fase O1 MESCLADA em 12/11/2026 (PR #568, item 299, addendum):** ao fim de cada scan o retrato das operações vivas vai para o RTDB (`observation/snapshot`); **desligado por padrão**, liga sozinho no próximo scan quando o usuário confirmar o que está abaixo, e **só grava se as regras PUBLICADAS no Firebase fecharem o nó** (se estiverem abertas, o log diz `RECUSADO (regras_abertas)`; o deploy delas é o workflow *Deploy Firestore & RTDB rules*). **O1 CONFIRMADA em produção (12/11/2026):** RTDB existe (Spark), segredo preenchido e o 1º scan real gravou o retrato (`retrato: gravado · ops=1 ativos=10 · 1,8 KB`); a mesma passada revelou uma regressão minha (o app nomeado do retrato quebrava o app padrão do Telegram), **corrigida no PR #570** (item 299, addendum 3). **Em andamento: O2** (vigia de stop/alvo), com os **ajustes de desenho do item 299, addendum 2**: a regra das 2 h vale no INÍCIO da queda; gatilho só `db_quota`; aviso de volta. **O2a (núcleo puro + mensagens) no addendum 4 (PR #571, com um achado do Codex corrigido)** e **O2b (a ligação ao scan, addendum 5) mesclada**: o vigia avisa stop/TP1/TP2 no Telegram quando o banco está sem cota, **desligado sem a URL** e **nunca escreve no Postgres**. **O caminho completo nunca rodou em produção** (só tem queda real para exercitá-lo): o **ensaio manual** pedido pelo usuário (workflow **"Ensaio do vigia de stop/alvo (modo de observação)"**, Actions → Run workflow; lê o retrato real, busca as velas reais e manda 2 mensagens "ENSAIO", sem gravar nada; addendum 6) cobre a leitura, as regras, a Binance e o Telegram. **Ensaio RODADO pelo usuário em 12/11/2026 (run 1, sucesso; conferido em 20/11, item 285 addendum 43): nada pendente aqui.** **Atenção:** durante uma queda do banco, não pause o scan no cron-job.org: o vigia roda dentro dele. **Depois: O3** (motor completo em memória) só com dado. Descobertas: o `scan.yml` não recebe essa URL; as regras do RTDB estão abertas a qualquer visitante anônimo (o retrato só pode ficar num nó sem regra, lido só pelo Admin SDK) | itens 283/286/299 |
| 3 | PR [#513](https://github.com/mateusraony/Sentinel-Signals/pull/513) — restaurar backup num banco novo (Supabase) + TLS | **Obsoleto**: o PR #514 (mesclado) já trouxe tudo com os 5 achados corrigidos; fechar sem mesclar. O teste de restauração **nunca rodou** (falta o Supabase do usuário) | itens 283/286 |
| 4 | `system_logs` cresce sem limite (nada apaga) | **Retenção feita em 11/11/2026 (item 298):** `logs-retention.yml` apaga, 1x/dia (04:52 UTC), os logs com mais de 30 dias; o botão manual abre em **simular** (só conta). Travas: corte estrito, linha sem data intocada, e sem nenhum log recente não apaga nada. **Limite:** no Neon grátis apagar não encolhe o armazenamento, só para o crescimento (o backup é que fica menor). Opcional do usuário: rodar a simulação uma vez antes da 1ª execução agendada | itens 283/298 |
| 5 | **Contexto de Mercado** (calendário macro, sentimento, resumos 07h/12h/21h, marcador nas operações, Telegram) | Plano aprovado em 2026-10-27. **Fases 1–3 feitas no código** (sonda das fontes, calendário CPI/Payroll/PPI/PCE/FOMC, coletor das datas na branch pública `context-data`, faixa "Agenda de eventos dos EUA" no Dashboard — PRs #525–#529, #531 e a da Fase 3; coletor e sonda auditados e blindados em 31/10). **O coletor já rodou 1x (31/10 16:19Z: branch `context-data` criada, 11 eventos, FRED ok) e a faixa foi auditada com esse dado real (01/11).** A chave do BLS já funciona (sonda de 06/11: CPI, Payroll e PPI). **Os 3 jobs do cron-job.org NÃO são mais necessários (14/11, item 285 addendum 25):** as 3 coletas do dia (07h, 12h e 21h de Brasília) passaram a sair do fim do "Scheduled scan" da hora cheia — o usuário não conseguiu criar os jobs e perguntou por que não usar o relógio que já existe. **As "2 semanas só coletando" (≥95% das 42 coletas) contam a partir do merge desse addendum (14/11). 1ª coleta automática CONFERIDA em 15/11 às 00:01 UTC (21h de Brasília): sucesso, coleta normal, FRED ok, BLS 5/5, publicada em `context-data`; falta ver as de 07h e 12h de Brasília.** Com o scan pausado só a reserva diária coleta. A faixa mostra "indisponível" até o coletor rodar. **Faixa redesenhada em 04/11 (cartão do próximo evento + linha do tempo por dia; item 285 addendum 13). Números oficiais do BLS em 05-06/11 (addenda 14 e 15): "Anterior", "Atual" e "Revisado", cartão de Resultado com comparação neutra, lista "Últimas divulgações" e modo "janela" do coletor (4º job do cron-job.org, passo manual do usuário). Também feitos (item 285): a medição "como o BTC reagiu antes" (`context-reaction.yml`, manual, histórico medido e sem previsão), o cartão de resultado com o movimento do BTC depois da divulgação e a lista "Últimas divulgações", e a base própria do BLS. Faltam o marcador no Histórico (só se ≤30% das operações) e os avisos/resumos automáticos (4b/4c), que esperam as 2 semanas de coleta.** **Fase 4a feita (01/11):** botão manual "Aviso do Contexto no Telegram" (`context-notify.yml`, sem banco, nada automático) — falta você rodá-lo uma vez para provar o envio real. **Fase 4b, aviso de ANTES FEITO em 17/11, COMPLETO e LIGADO por padrão (item 285, addenda 26-27):** ~1 h antes de cada evento de data firme manda importância, "Anterior" (BLS) e o que o BTC fez nas últimas 3 divulgações do tipo; a projeção (consenso) e a probabilidade de alta/baixa **não existem de graça/de forma honesta e a mensagem diz isso** (explicação no addendum 27). `nenhuma` na variável `CONTEXT_TELEGRAM_CATEGORIES` desliga. Primeiro aviso real esperado: PCE de 25/11 (~09:30 de Brasília).  **Aviso de DEPOIS (4b-3) também feito (addendum 28):** no 1º passe do scan depois do resultado manda Atual × Anterior (acima/abaixo/igual) e o BTC desde a divulgação — sem chamar de "surpresa" (sem projeção). **Projeção registrada pelo usuário (4b-4, addendum 30):** botão "Registrar projeção do Contexto" (Actions); os avisos passam a comparar o resultado com ela (acima/abaixo/igual). Teste de envio do Telegram **confirmado** pelo usuário em 17/11. **19/11: o 1º formulário confundiu (2 erros); refeito com campos numerados, FOMC como taxa (addendum 31).** **19/11: o botão novo FUNCIONOU (o usuário rodou: PCE de 25/11 registrado, +0,3% m/m · +3,1% a/a, anterior +0,3% m/m) e o cadastro da BEA foi FEITO (segredo `BEA_API_KEY`).** **Sonda da BEA rodada pelo usuário em 19/11 (addendum 32): chave OK; T20807 (variação no mês, linha 1 = PCE cheio, 25 = núcleo) e T20804 (índice, para o "em 12 meses") confirmadas.** **19/11: leitor automático do PCE FEITO (addendum 33, pedido do usuário: "deixar no modo automático"): o coletor grava o "Anterior" e o "Atual" oficiais da BEA, PCE cheio E núcleo lado a lado, e os avisos do Telegram mostram os dois — nada para o usuário consultar.** A projeção digitada não é comparada no PCE (não dá para saber de qual linha do TradingView veio). **PCE na tela do Dashboard (addendum 39): 2 cartões (cheio e núcleo); APROVADO pelo usuário em 20/11 e mesclado (PR #597).** 1º uso real: PCE de 25/11. **FOMC (addenda 34 e 36, opção A do usuário: automático):** o coletor lê o calendário do Fed a cada coleta. A observação do 19/11 (log real) provou a leitura: 2021–2026 com 8 reuniões e 2026 batendo com a lista fixa; **no addendum 36 as datas dos anos aceitos passaram a virar eventos (2027 incluído, 8 reuniões) e o histórico ganhou as reuniões passadas** (o aviso do FOMC passa a mostrar o BTC delas). **As datas de 2027 foram conferidas em 20/11 por 2ª fonte (reportagens; o Fed revisou o calendário em 12/11: sem reunião em dezembro/2027, 16–17/11 no lugar, e 26–27/10 vira reunião "só de estratégia") e batem com o `events.json` real (addendum 43). Pendência pequena, sem urgência: antes de 27/10/2027 marcar essa data como "sem decisão de juros" (confirmar no comunicado do Fed).** **O "Anterior" do FOMC (juros atuais) agora vem do NY Fed (20/11, addendum 42; delegado pelo usuário): o aviso de antes do FOMC traz a faixa-alvo e a taxa efetiva, com a atribuição dos termos de uso; a taxa nunca é gravada na branch pública. 1º uso real: FOMC de 09/12.** **Resumo do dia às 21h de Brasília (4c) FEITO em 19/11 (addendum 35):** só nos dias com divulgação, ligado por padrão (categoria `resumo`). **Revisão final de 19/11 (addendum 37): revisão independente sem defeito importante (5 achados menores corrigidos), ensaio completo do dia do PCE com o código real e varredura de saúde dos workflows em produção, tudo verde.** **Fase 5 (marcador nas operações) — MEDIDA em 19/11 (addendum 38): 19 de 66 operações = 28,8% abertas durante CPI/Payroll/FOMC → o portão (≤30%) PASSA por pouco** (intervalo de confiança de 95% ~19–40%; com os 5 tipos, 34,8%). **O marcador FOI construído em 20/11 (addendum 41; usuário aprovou construir): selo "Aberta durante o CPI (10/11)" no Histórico Completo da aba Trades, só CPI/Payroll/FOMC, só com dado confiável, correlação e nunca causa. **APROVADO pelo usuário em 20/11 e mesclado (PR #597, junto do PCE em 2 cartões); o selo está também na aba Histórico (`/history`).** | itens 284/285 |
| 6 | **Recuperação depois da queda** (replay do motor sobre a pausa: entradas que faltaram, saídas com hora real, Time Stop certo, 1 resumo no Telegram) | **Implementada e blindada** (teste a seco, aplicar, selo "Recuperada", resumo único no Telegram — PRs #522–#524 e #530). **FEITA em 04/11/2026**: backup verde (chave do backup recriada; aviso de falha no Telegram ativo), teste a seco 41837003063 e aplicar 41837524327 na mesma hora cheia (13:23 UTC): 10 operações recuperadas + 2 antigas (ARB, ZRO) levadas a STOP_HIT, 0 abertas depois, 915 sinais, 12 etiquetas ♻️, banco relido = simulação, nenhum apagamento. Falta só o usuário conferir o selo ♻️ no Histórico do painel | itens 286/288 |

| 7 | **Aba Trades: cartão da operação entendível de bater o olho** (hora de abertura, barra, o que está garantido no stop, motivos em português) | **Cartão FEITO em 13/11/2026 (item 303, PR #577), só tela, motor intocado — visual aprovado pelo usuário, trilha com o lucro sempre à direita (opção A).** Hora de abertura legível, trilha com nomes e faixas (risco eliminado / em jogo / lucro protegido / falta buscar), frase "se bater no stop fecha com +X% (+Y R)", "a história até agora" e motivos explicados. **2º pacote FEITO em 15/11, REVISADO e APROVADO pelo usuário em 16/11, MESCLADO (item 304, PR #579, só tela):** resumo "de agora" no topo (ativas, "se todas baterem no stop" em R, avisos, fechadas), barra de filtros nova (nomes escritos, "Limpar filtros", "mostrando N de M"), linha do histórico com R, duração e selo certo; corrige o filtro "4H" que escondia todas as operações da cascata. **Na revisão o usuário não aprovou a 1ª versão da primeira tela (eu tinha movido o relatório de performance para o fim e tirado itens do cabeçalho sem pedido): relatório, gráficos e cabeçalho voltaram ao lugar e a versão revisada foi aprovada. A aba Trades (cartão + lista/filtros/resumo) está concluída; o que sobra nela depende de decisão do usuário (lucro em USDT, linha do tempo completa do stop).** Fora do escopo até decisão: lucro em USDT (precisa da banca) e linha do tempo completa do stop (precisa de mudança no motor) | itens 302/303 |
| 7b | **Horário de TP1/stop e cores de passar o mouse** (pedido de 16/11) | ****FEITO e MESCLADO em 17/11 (PR #581, item 305; o usuário aprovou: "agora está melhor", e pediu o padrão em todo o projeto — auditoria feita + guarda `hoverColors.test.js`):** horário do TP1/stop/TP2 agora diz "na vela que fechou em…" (não "em HH:mm" como se fosse o toque) e o hover/dica deixam de ser rosa-choque/verde-neon com texto ilegível (cinza-azulado, contraste ~12:1). **17/11:** o usuário confirmou que o desenho do TradingView foi feito por ele (o alvo bate com o TP2; a entrada 0,481 não é a do painel, 0,58110) e que a QNT está no Histórico — ETHFI consistente com o painel. A dica do cartão (verde-menta ilegível) foi refeita em cinza-azulado suave; imagens da tela real aprovadas. Conferência com candles reais da Binance segue impossível na sessão. | item 305 |
| 8 | **Passar o bastão** (prompt completo para continuar em outro chat) | `docs/claude/handoff-proximo-chat.md` (13/11/2026, atualizado em 14/11): A) Trades (cartão feito; falta lista/filtros/resumo), B) Contexto 4b–6, C) coletor sem job novo (resolvido no código), D) acompanhar o Neon, E) menores | handoff |
| 9 | **Visual do painel — tirar o "jeito de feito por IA"** (ideia do usuário em 20/11) | **Direção aprovada pelo usuário em 21/11 depois de ver antes/depois sobre a tela real (mockups com dados de exemplo): cartões com a régua da operação, Resumo com informação, alertas em cartões e Desempenho reorganizado.** O pacote A isolado (só tirar aurora/pulsação/zoom) foi recusado em 20-21/11 (PR #600 fechado). Entrega em **2 PRs, nesta ordem (visual primeiro para não deixar as cores misturadas):** **PR 1 — visual global (FEITO no código, em PR aberto):** cores sóbrias (verde/vermelho/azul-acinzentado/âmbar no lugar do neon), tokens quentes, painéis planos sem vidro nem brilho, sem fundo aurora, sem pulsações infinitas e sem zoom no hover, raio menor, texto mínimo de 11px com mais contraste, fonte IBM Plex (mesmo carregamento do Google Fonts de antes — nenhuma dependência nova), botão Scan sem gradiente. **Decisões do usuário registradas:** a luz lenta e o fundo em degradê do cartão de operação ativa ("Opção B", 11/11) saíram — o contorno verde/vermelho forte continua. **PR 2 — estrutura (FEITO no código, em PR aberto):** régua da operação no cartão (no lugar das 5 caixas Entrada/Stop/TP1/TP2/Stop+; sem operação ativa o cartão não mostra mais caixas vazias; TP1/TP2 continuam focáveis com dica), **Resumo** em blocos que dizem QUAIS ativos (as contagens são as mesmas de sempre, por id de ativo; os nomes são só para exibir), alertas recentes em cartões com barra de cor do lado, filtros agrupados num painel, títulos de seção com marcador de cor (saiu o título "Agora" que repetia "Alertas recentes" e "Atenção" virou "Resumo") e a seção **Desempenho** reorganizada: gráfico "Evolução do saldo" grande ao lado de "Esta semana", indicadores e conta virtual embaixo, cada número uma vez só (P&L acumulado, win rate e W/BE/L apareciam em 2 blocos). Saíram o selo "N ativas" (repetia o Resumo) e o texto "Atualizado em tempo real"; o eixo do gráfico deixou de sair cortado. A lógica de dados e de cálculo não mudou. Pendência pequena: quando um bloco do Desempenho não tem dados ele some e a coluna pode ficar com um buraco. **Comparar (pedido do usuário em 21/11, depois do PR 2): FEITO no código, em PR aberto** — o botão "Comparar" abria um bloco no MEIO da página (depois dos alertas e do Resumo), obrigando a rolar até o fim para ver; agora abre como **gaveta lateral por cima da página** (mesmo padrão do painel do ativo), com a tela de comparação refeita no visual novo (veredito "Melhor oportunidade agora", colunas A e B, tendência nos 3 timeframes, indicadores e oportunidade com barra). A lógica de comparação, as dicas (RSI/MACD/EMA) e a ressalva de "não é probabilidade" são as mesmas. Corrigido de passagem: clicar em Comparar antes de os ativos carregarem deixava os seletores vazios. **Aba Trades (pedido do usuário em 21/11: "faz o mesmo na aba Trades"): FEITO no código, em PR aberto, aguardando o "pode mesclar"** — mesma linguagem do Dashboard, sem tirar nem mover nada do que o usuário já aprovou (cartão com a régua, "resumo de agora", barra de filtros, ordem das seções, cabeçalho): cartões do resumo e do relatório planos e de larguras diferentes (grade de 12 colunas, sem ícone nem brilho no canto), títulos de seção com marcador de cor, rótulos em frase normal em vez de MAIÚSCULAS espaçadas, texto mínimo de 11 px (havia 7–10 px), e fundos frios restantes (azul-marinho) trocados pelo tom quente em todo o painel, com `blur` e brilhos `drop-shadow` removidos. O cartão `MetricSummaryCard` ganhou o modo opt-in `flat` (Backtest e Relatório Mensal não mudam). Só tela; dados e lógica intocados. **Revisão das partes ESCONDIDAS da aba Trades (pedido do usuário em 21/11: "não esqueça das abas ocultas… sempre tem que ver tudo"): FEITA no código, em PR aberto** — abri e conferi na tela real (desktop e celular) Histórico Completo, Detalhes técnicos de operações e avisos, acordeão de observações de mercado, gráfico recolhido e a janela de Editar; corrigi o que tinha ficado no estilo antigo: título "Horários (BRT)" (MAIÚSCULAS a 28% de opacidade, quase invisível), o azul vivo `#60a5fa` das observações (agora o azul do painel, `#8db4e2`, em 5 arquivos) e cantos `rounded-lg` → `rounded-md`. Regra permanente registrada em `.claude/rules/operating-principles.md`. **Janela de Editar traduzida (pedido do usuário em 21/11): FEITO no código, em PR aberto** — o seletor mostrava `RUNNER_ACTIVE — …`; agora diz "Ativa — aguardando TP1", "Runner ativo — TP1 atingido", "TP2 atingido (ganho)", "Stop atingido", "Invalidada", "Encerrada à mão" (curtos para caber sem cortar); as janelas de confirmação de Invalidar/Encerrar também deixaram de mostrar `INVALIDATED`/`CLOSED` no texto; e o campo "Preço de Saída (exit_price)" virou "Preço de saída". O valor que vai pro banco continua o status interno. **Outras páginas (pedido do usuário em 21/11: "faz o mesmo nas outras páginas, qual é a próxima?"), em ordem da barra lateral — 1ª: Histórico: FEITO no código, em PR aberto, aguardando o "pode mesclar".** A 1ª versão (só cor, marcadores e texto de 11 px) foi apontada pelo usuário como "quase não mudou nada" — certo: repetia o erro do "pacote A". Refeita com **estrutura de verdade**: "Resumo do dia" virou uma linha só (eram 5 cartões quase sempre zerados), os **filtros vêm antes** dos gráficos que eles controlam, **"Curva de Capital" ao lado de "Como terminaram"** dentro da "Visão geral", a faixa-resumo ficou colada na lista, o cartão de trade aberto usa **duas colunas** (história e números à esquerda; a conta do resultado à direita, antes era uma fila de 8 blocos) e cada linha ganhou a **barra do resultado em R** (só desenho; o número segue escrito). O 1º trade agora aparece na primeira tela (antes ~1.240 px abaixo). **Estados escondidos também refeitos (o usuário apontou a imagem 3 como "quase igual"):** no celular o painel de filtros começa recolhido e os filtros ativos viram etiquetas com ✕ ("2 ativos"), o resumo do dia vira 5 colunas, o estado vazio virou uma linha compacta com o botão de limpar do lado, e as seções recolhidas dizem o que escondem. Conferido com cartões abertos, seções recolhidas, estado vazio e celular. **Conferência dos estados escondidos no celular (21/11, depois do "todas as abas ocultas foram feitas?"): achou 2 problemas reais e corrigiu** — a linha do trade no Histórico espremia o texto numa coluna fina (agora o resultado desce para uma linha própria no celular) e o resumo de agora da Trades empilhava 4 cartões em 1 coluna (agora 2 × 2). Cartões com selo de simulação, retroativa e "situação rara" abertos e conferidos. **2ª: Verificação: FEITO no código, em PR aberto, aguardando o "pode mesclar"** — estrutura, não só pele: o aviso "o que esta lista é e não faz" virou um painel só (eram dois parágrafos soltos), filtros em um painel com abas ligadas (Estado / Prioridade) e "Ordenar" com rótulo (no celular as abas rolam para o lado), o contexto do sinal virou faixa de 8 células (rótulo em cima, número embaixo), o cartão tem barra de regras alinhadas, anotações que crescem com o texto e um rodapé de ações com TEXTO (Reenviar · Pular · OK) no lugar da coluna de ícones, estado vazio compacto. Conferido com checklist aberto, aba Todas, vazio, celular e os estados raros (aviso de ativos indisponíveis, carregando, cartão destacado pelo link do Telegram) — a conferência dos raros achou que o cabeçalho dizia "nenhuma pendente" ENQUANTO carregava (agora só afirma depois de carregar). **3ª: Ativos: FEITO no código, em PR aberto, aguardando o "pode mesclar"** — contagens numa linha só (eram 4 cartões com ícone repetindo o cabeçalho), filtros em abas ligadas dentro de um painel com a busca, e **cada ativo virou linha de tabela** com cabeçalho de colunas fixas (Ativo · Gráficos · Indicadores · Leitura e último scan · ações; no celular empilha), texto de 11 px (era 7–9 px), erro do scan que quebra a linha em vez de cortar, selo de backfill em linha própria. No detalhe aberto: "Sinais recentes" em colunas alinhadas (estavam desalinhadas), eixo do gráfico sem corte, métricas em 2 colunas no celular, lista rolável de lado no celular. Conferido com detalhe aberto, janelas Config/Adicionar/Remover, ativo inativo, com erro de scan e com backfill pendente, e celular. **4ª: Alertas: FEITO no código, em PR aberto, aguardando o "pode mesclar"** — contagens numa linha só (eram 3 cartões com ícone), filtros em **3 grupos rotulados** (Tipo · Prioridade · Fonte) em abas ligadas que rolam de lado no celular, e a lista **agrupada por dia** (Hoje / Ontem / data, com a contagem do dia) com a **hora na frente** de cada linha (a data saiu da linha porque está no título do dia), sem o brilho nas de alta prioridade (só contorno mais forte), texto de 11 px (era 8–10 px), botão de arquivar com nome acessível; janela de detalhe com rótulos legíveis; estado vazio compacto; no celular hora e selo BUY/SELL empilham. Conferido com a janela de detalhe (e "ver dados técnicos" aberto), "Arquivar todos", busca sem resultado e celular. Dois testes antigos foram atualizados de propósito (largura do campo de busca e formato da hora). A conferência dos estados raros (erro de carregamento, link direto do Telegram, alertas sem contexto) achou que, com a lista fora do ar, o cabeçalho dizia "0 alertas" e as contagens "0" — agora mostram "—" e "alertas indisponíveis". **5ª: Ajustes ("Ajuste Fino"): FEITO no código, em PR aberto, aguardando o "pode mesclar"** — o painel dentro de painel foi achatado; **Restaurar e Salvar & Sincronizar subiram para o topo, junto do estado "N alterações não salvas"** (novo; antes não dava para saber o que estava pendente); a mesma nota "aplicado no próximo scan" que aparecia 3 vezes (subtítulo, selo e faixa amarela) virou uma só; cada controle mostra o **"padrão X"** (o mesmo que o Restaurar aplica) e marca com ● o que está diferente; as 2 flags viraram a seção "Fidelidade ao TradingView" em 2 colunas; botão de salvar fica vermelho no erro. As janelas escondidas abertas pela barra de cima (Alertas Telegram e Chave de Acesso) também foram conferidas e ganharam rótulos em frase normal e texto de 11 px. Conferido com sliders alterados, salvando/salvo, erro ao salvar, carregando, Restaurar e celular. A lógica de salvar (só as chaves tocadas) não mudou. **6ª: Logs: FEITO no código, em PR aberto, aguardando o "pode mesclar"** — os registros agora vêm **agrupados por dia** (Hoje / Ontem / data, com a contagem do dia; antes só aparecia HH:mm:ss, sem dizer de que dia era), com **hora e nível juntos à esquerda** (convenção de log), contagens numa linha só (eram 4 cartões com ícone) que mostram "—" enquanto carregam ou se a carga falhou (antes diziam "0") e avisam quando são "os 200 registros mais recentes", "Nível" em abas ligadas, módulo com rótulo, texto de 11–12 px (era 8–10 px), busca que quebra linha no celular. Extraído o `dayLabel` compartilhado com Alertas (`src/lib/dayLabel.js`, com teste). Conferido com detalhes abertos, atalho "Falhas de rede", busca vazia, erro ao carregar e celular. **A 1ª versão foi apontada pelo usuário em 22/11 como "praticamente não houve mudanças… muito básico… sem muita coisa de entendimento" — certo: só reorganizava. Refeita (mesmo PR) com conteúdo que ajuda a ENTENDER, tudo calculado dos próprios registros (`src/lib/logInsights.js`, funções puras com teste):** **resumo de saúde em uma frase** no topo (Tudo normal / Atenção / Problema, últimas 24 h, com os motivos; erro que só o navegador teve não dá alarme; erro do scan agendado em 3+ ativos ou falha ao reservar a vez do scan = Problema; carregando ou falha de carga = "sem leitura", nunca "tudo normal"), painel **"O que mais se repete"** (mesmo erro em ativos/números diferentes vira um item só: quantas vezes, em quantos ativos, quando foi o último, "só do navegador — o scan agendado não foi afetado", botão "Ver registros" que filtra a lista), **gráfico das últimas 24 h** (registros por hora, erros/avisos/informativos), **"Como ler esta tela"** (níveis ERR/WARN/INFO/DBG e cron × navegador, recolhida) e, em cada linha de mensagem que o código realmente grava (rede/Failed to fetch, 451 da Binance, lock ocupado, CAS descartado, Telegram, sem cotação, StrategyConfig não confirmado, erro de renderização…), **"O que significa / O que fazer"** — mensagem que o sistema não conhece fica sem explicação (nada inventado); o texto de rede muda conforme quem registrou (cron × navegador). Mesma regra de agrupamento/"só navegador" da auditoria de saúde (`healthAuditFormat.mjs`). Conferido com resumo em Normal/Atenção/Problema, erro ao carregar, sem registros, legenda aberta, filtro por grupo e celular. **Logs mesclado (PR #614) em 22/11. 7ª: Pine Script: FEITO no código, em PR aberto, aguardando o "pode mesclar"** — mesma lição dos Logs (estrutura E entendimento, não só pele). **Editor:** textarea ao lado de um painel "Lido do seu código" (quantos parâmetros o Sentinel usa, quantos diferem do padrão, quantos valem só no TradingView — calculado do código que está no editor AGORA), sem os 3 pontinhos de janela de Mac (decoração), uma nota só. **Sincronização:** "Como o Pine vira configuração" em 3 passos; tabela **"O que o Sentinel lê do seu código"** (rótulo do próprio Pine, valor no código, padrão, ● quando difere, onde vale: RF de cada ativo ativo / Scan e painel / "Guardado, mas o scan não usa" — caso do `onlyClosedCandles`, apontado pelo Codex: é sincronizado mas o scanner sempre usa só candle fechado, com guarda em teste) com filtro "só os diferentes do padrão"; lista recolhida das **37 configurações que o Sentinel NÃO lê** (cores, janela de backtest, segredo do webhook, modo de saída do runner — valem só no TradingView; antes a tela não dizia isso); e o ✓ verde que aparecia em TODAS as linhas de "Como o scan usa a estratégia" foi trocado por uma etiqueta que diz de onde vem (do seu Pine × regra fixa do sistema). **Parâmetros por ativo:** diz se o RF de cada ativo está igual ao Pine e o que o Salvar faz (ativo: iguala; inativo: não mexe — `syncPineToAssets` só filtra `is_active`), com resumo de contagens; carregando/erro mostram "—" e mensagem de erro (antes dizia "Nenhum ativo cadastrado" enquanto carregava). Abas ligadas (quebram em 2 linhas no celular), texto de 11–12 px (era 7–10 px), sem MAIÚSCULAS espaçadas. **Fonte única:** `src/lib/pineInputs.js` espelha o `parsePineScript` (teste de PARIDADE contra o parser real sobre o Pine padrão); `NON_PINE_SYNCED_KEYS` passou a ser exportada de `pineParser.js` (só o `export`, sem mudar comportamento). O código Pine guardado na página, o parser e o Salvar/sincronizar não mudaram. Conferido com Editor (padrão, editado, vazio, salvo, janela Restaurar), Sincronização (padrão, editado, filtro, lista "não lê" aberta), Parâmetros (RF diferente, carregando, erro, vazio) e celular. **Pine Script mesclado (PR #615) em 22/11. 8ª: Backtest: FEITO no código, em PR aberto, aguardando o "pode mesclar"** — mesma lição (estrutura E entendimento). **Em todas as 3 abas (o `ReportBody` é compartilhado):** novo painel **"O que este resultado diz"** (`src/lib/backtestInsights.js`, funções puras com teste) que lê o relatório em português: enquanto o resultado for inconclusivo diz "ainda não dá para dizer se a estratégia tem vantagem" e por quê (amostra pequena com o mínimo, ou o intervalo de confiança cruzando zero, com o intervalo), nunca conclui vantagem; mostra o efeito dos custos (bruto → líquido), ganho e perda médios e operações em aberto; e uma nota sobre o que a fonte NÃO é (real: nenhuma ordem enviada à corretora; What-if: não é o resultado exato do motor; GitHub: o passado não garante o futuro). Substitui o aviso em MAIÚSCULAS. Cartões de métricas planos (sem ícone/brilho, como na Trades), títulos de seção com marcador e explicação curta, cascatas com nome ("4h → 15m (Range Filter)"), gráficos com texto de 11 px e **glossário recolhido "O que significa cada motivo"** no funil de rejeição (só os motivos que o código documenta; os demais aparecem como "sem descrição"). **Páginas e abas:** abas ligadas com uma nota abaixo dizendo o que cada uma é (Desempenho Real = operações do painel, nada simulado; Ajuste Fino = simulação simplificada no navegador; Simulação (GitHub) = replay do motor); **Desempenho Real:** períodos em grupo ligado + resumo "Mês · DD/MM → DD/MM · N operações (M fechadas)" (mostra "—" enquanto carrega ou se a carga falhou), estado vazio compacto com "Ver todo o período"; **Ajuste Fino:** "padrão X" e ● em cada controle, "N diferentes do padrão", dica de escolher ativo, aviso antes de rodar; **Simulação:** Disparar novo backtest e Carregar relatório lado a lado, e a janela **"Aplicar ao Scanner" agora mostra O QUE MUDA** (parâmetro: atual → trial; lê a configuração atual só ao abrir; se a leitura falhar ou o banco estiver degradado NÃO afirma nada e avisa para conferir; o texto e o botão de antes são os mesmos). Corrigidos de passagem: "undefined% do capital" quando o relatório não traz o custo total, e o rótulo do funil que saía cortado. A lógica de simulação, os cálculos, o disparo no GitHub e o Aplicar não mudaram. Dois testes antigos foram atualizados de propósito (cartão plano em vez de brilho/classe do cartão antigo). **Backtest mesclado (PR #616) em 22/11, e o usuário aprovou o resto ("do resto está aprovado") pedindo mais da aba Ajuste Fino (What-If): FEITO no código, em PR aberto, aguardando o "pode mesclar".** (1) **Auditoria do motor** (item 306 do `known-risks.md`): a mecânica passou em 40 séries (sem olhar o futuro, saída toca a vela, uma posição por vez); achei e **corrigi 3 divergências do scanner real** — EMA 9/21 fixas no score (a produção usa 20/50), stop padrão vindo do trailing do runner em vez do **tier do ativo**, RF padrão global em vez do do ativo — e **declarei na tela** o que o simulador NÃO faz (filtro ADX/Choppiness, filtro 4h/15m, time stop, trailing pré-TP1, runner, minRR: ligados na produção). (2) **Automático:** escolher o ativo busca os candles e mostra o resultado sozinho; mexer num controle recalcula sozinho (~2 ms) sem buscar candles de novo; interruptor para o modo manual e "Voltar ao padrão". (3) **Histórico de testes** (neste navegador, não vai para o banco): cada combinação que fica na tela é registrada sozinha e ranqueada pela expectância **só na mesma janela**, com favoritos, "Usar" e apagar, e aviso de "melhor entre muitas tentativas" (sorte) a partir de 8 combinações. (4) **Atual × padrão** com setas e "dentro da margem de erro". (5) **Análise visual:** preço com cada operação desenhada, distribuição do R, saídas e compra × venda, funil "por que só N operações?", **sensibilidade** (platô × ponta isolada) e **conferência dos candles** (buracos, ordem, preço, volume, atualidade). **Mesclado em 23/11 (PR #617).** **Decisões que o usuário deixou "a critério" (23/11), FEITAS e mescladas (PR #618):** (a) **filtro de regime ADX/Choppiness e time stop DENTRO do simulador**, como interruptores com o padrão igual à produção (regras copiadas do scanner e provadas contra as funções de produção); (b) botão **"Reavaliar nos dados atuais"** no histórico (roda de novo os parâmetros de janelas antigas nos candles de agora). Testes gravados antes viram regime/time stop desligados. **Ainda não modelado (declarado na tela):** filtro 4h/15m, trailing do stop antes do TP1, saída do runner, minRR — o trailing pré-TP1 é o próximo passo de fidelidade se o usuário quiser. **Relatório mensal (última da fila): FEITO no código, em PR aberto, aguardando o "pode mesclar"** — mesma lição (estrutura E entendimento). Novo painel **"Leitura do mês"** no topo (`src/lib/monthlyInsights.js`, funções puras com teste, números do mesmo `summarizeOps` do resto do painel): diz em português se o mês foi positivo/negativo, **se dá ou não para concluir algo** (amostra pequena ou média por operação dentro da margem de erro = "ainda não dá para dizer se há vantagem"; nunca conclui vantagem), se o resultado **depende de uma operação só** (e quanto seria sem ela), acerto × tamanho do ganho/perda, pior trecho, quem mais ajudou/pesou, custos já descontados e a nota do que o relatório NÃO vê (operações abertas do mês, fechadas sem preço de saída, mês em andamento). **Estrutura:** cartões planos (saíram "Vitórias"/"Derrotas", que repetiam o P&L; entraram **Pior trecho** e **Média por operação em R com margem de erro**), as 4 caixinhas viraram uma linha de extremos (+ tempo médio aberta), as duas pizzas viraram **barras empilhadas** ("Resultado" e "Saída", agora separando Stop de lucro/empate/perda e Time stop/Chop exit/TP1 total), gráfico com linha do zero e texto de 11 px (era 9), **"De onde veio o resultado"** (por ativo e por lado, com barra divergente; a soma fecha com o resultado do mês), **"Este mês e o anterior"** (segunda consulta; some com aviso se falhar) e a tabela ganhou **filtro Todas/Ganhos/Perdas/Empates com contagem, coluna Duração, "Mostrar todas" (15 primeiro)** e, no celular, só as colunas essenciais. **Navegação de mês** com setas e mês em português (antes saía "November De 2026" — o `moment` do projeto não tem locale; também no PDF e no Copiar). **"Como ler este relatório"** recolhido (mês = o da abertura da operação, só fechadas, virtual, como o P&L é feito, custos lidos do modelo padrão, limite da margem de erro). **Estados raros:** carregando mostra "Lendo as operações do mês…" e "—" (nunca 0); **falha ao carregar não diz mais "Nenhuma operação fechada"** (antes caía nesse texto e escondia a falha) — diz que não leu e oferece "Tentar de novo"; mês vazio com operações abertas explica que as abertas não entram; mês vazio tira os cartões. PDF e Copiar não mudaram (só o nome do mês). Testes: 1 antigo da página atualizado de propósito (cartão plano em vez do cartão com brilho) e a contagem de `TokenIcon` do guard passou de 1 para 2 (tabela por ativo); 20 novos na página e 25 no módulo (`monthlyInsights`, incl. a aditividade por ativo/lado = resultado do mês). O `〰` do Chop exit foi tirado (glifo proibido pelo `panelVocabularyGuard`). Dados de exemplo só nas capturas. **A fila de páginas acabou; o Revisor é só um aviso de pausa e não entra.** Cada nova tela só entra depois de abrir TODOS os estados escondidos dela. **Ajuste Fino — trailing do stop ANTES do TP1 dentro do simulador (pedido do usuário em 23/11: "faz o trailing"), FEITO no código, em PR aberto, aguardando o "pode mesclar":** o simulador agora tem o interruptor **"Trailing do stop antes do TP1"** com o padrão igual à produção (proteção mestre + modo trailing do Pine salvo; vem ligado) e os dois ajustes individuais pedidos — **"começa em (× ATR)"** (padrão 1,0) e **"distância (× ATR)"** (padrão 2,0) — que ficam apagados com o interruptor desligado. A regra é a MESMA função do scanner (`advancePreTp1Trailing`, `opExitRules.js`): o stop segue o melhor preço desde a entrada a N× ATR, só sobe, nunca passa do fechamento da vela, e só protege a vela SEGUINTE (a vela é checada contra o stop armazenado antes de o stop avançar); no TP1 o stop vai para a entrada **sem piorar** um stop que o trailing já subiu (como o `clampMonotonicStop` do banco). Provas (`quickBacktest.test.js`): o stop de saída é EXATAMENTE o que a função de produção produz vela a vela, recalculado do zero só com o prefixo (ATR e extremo sem futuro), com o padrão e com um trailing apertado; o stop nunca recua; sem olhar o futuro; sem o objeto de configuração o resultado é idêntico ao de antes; 3 mutações verificadas (sem o limite do fechamento, sem a regra "nunca piora" no TP1 e com o extremo errado, os testes falham). Na tela: ligar/desligar conta como UMA mudança; começo/distância não duplicam o histórico quando o trailing está desligado; testes gravados antes valem como trailing desligado; a análise das saídas ganhou a linha "Stop do trailing (antes do TP1)" (stop que subiu não é mais "stop cheio") e a tabela rotula "Stop (trailing)"; a sensibilidade varre os 2 ajustes só com o trailing ligado; "Posso confiar?" passou a listar o trailing como feito. **Ainda NÃO modelado (declarado na tela):** filtro de tendência 4h + confirmação de 15 min, saída do runner por Range Filter/ATR depois do TP1 e o piso `minRR`. **Ajuste Fino — runner depois do TP1 e piso R:R dentro do simulador (pedido do usuário em 23/11: "pode modelar, correspondente ao motor e ao cérebro, para depois fazer ajuste individual"), FEITO no código, em PR aberto, aguardando o "pode mesclar":** (1) **trailing do stop do runner** (`advanceTrailingStop` do scanner: stop sobe para fechamento ∓ N× ATR, só sobe, só protege a vela seguinte; padrão 2,0× = `trailAtrMult` do Pine salvo); (2) **saída do runner pelo Range Filter** (invalidação direta do scanner no ramo RUNNER_ACTIVE: fecha no fechamento quando o filtro virou contra a posição E o preço cruzou o filtro, exit_mode `HYBRID_RF_ATR`, que é o de toda operação nova); (3) **piso de risco/retorno** (`passesRiskReward`/`minRR`, padrão 1,2R do Pine salvo): entrada só abre se o TP1 rende ao menos o piso — como o R:R do TP1 aqui é exatamente `tp1R`, TP1 abaixo do piso barra TODAS as entradas (o acoplamento tp1R × minRR do item 116; o funil diz isso). Tudo com o padrão = produção, interruptores/ajustes individuais (distância do trailing do runner, piso) e histórico/identidade como os demais (desligado, a distância não conta; testes antigos valem como runner no TP2/breakeven e sem piso). Provas (`quickBacktest.test.js`): o stop do runner que fecha a operação é EXATAMENTE o da função de produção vela a vela (ATR só do prefixo), a saída RF confere com o Range Filter recalculado no prefixo e nenhuma vela anterior já satisfazia a regra, sem olhar o futuro, desligado = idêntico, piso confere com `passesRiskReward`; 4 mutações verificadas. A análise de saídas separa "saída pelo Range Filter" e "stop do runner (breakeven ou trailing)". **Ainda NÃO modelado (declarado na tela):** filtro de tendência 4h + **confirmação de 15 min** e, por declarar, Chop Exit/invalidação pré-TP1 (desligados por padrão na produção). **CORREÇÃO (23/11, depois de o usuário perguntar "tem certeza que está ativo no motor?"): a confirmação de 15 min NÃO deve ser modelada — eu tinha dito "viável, é o próximo PR" sem checar que ela está DESLIGADA na produção.** A confirmação existe e é testada no motor (`check15mConfirmation`, `backtestEngine.test.js`, `scannerStateMachine.test.js`), mas o bypass `skip15mConfirmationEnabled` foi ligado por decisão do usuário em 22/08 (itens 119-121, por fidelidade ao Pine real, que entra no fechamento da vela do sinal; sem significância estatística: expectância +0,08R → +0,15R, p=0,285), e é o que o simulador já faz (entra no fechamento da vela). O valor REAL na produção está no painel Ajustes (interruptor do 15 min) — esta sessão não lê o banco de produção, por isso a tela do What-If agora lê o valor na configuração e escreve o que vale. O "filtro 4h para sinais de 1h" (`rf1hCondEnabled`/`rf1hUncondEnabled`) é **só de backtest**, não existe na produção. Consequência: modelar isso no simulador seria gastar um PR grande (≈8.000 velas de 15 min, laço de tentativas) para reproduzir algo que a produção hoje não faz; o A/B de ligar/desligar o 15 min já foi medido no replay do GitHub (item 120). **Correção na tela (feita):** a lista "Posso confiar?" dizia "Filtro de tendência do 4h e confirmação de 15 min — ligado na produção", o que era IMPRECISO; agora lê a configuração real: com o bypass ligado diz que a entrada é no fechamento da vela, igual ao scanner; desligado, lista a confirmação de 15 min como não feita; e o filtro 4h para 1h aparece como "só existe no backtest". **Também corrigido:** "Os 1 testes salvos" no diálogo de apagar o histórico agora concorda no singular. **Ajuste Fino — Chop Exit e invalidação pelo Range Filter ANTES do TP1 (pedido do usuário em 24/11): FEITO no código, aguardando o "pode mesclar".** O simulador passou a modelar as duas saídas inteligentes que o scanner tem antes do TP1 (Chop Exit: Choppiness da vela acima do máximo do tier; invalidação: N velas seguidas com o Range Filter contra a posição), na mesma ordem do scanner (stop → invalidação → Chop Exit → time stop → TP1), com interruptores e a distância (velas) ajustáveis um a um, padrão = a configuração ao vivo (desligados hoje), grupos próprios na decomposição de saídas e entrada em "Aplicar ao scanner…" (`useChopExit`, `useInvalidation`, `invalidRFBars`). Fora do simulador: a invalidação por SCORE contrário do Pine (declarado em "Posso confiar?"). Detalhe e verificação: item 306 addendum 6. **Ajuste Fino — "Aplicar ao scanner" com ESCOLHA do usuário (pedido do usuário em 23/11; ajustado no mesmo dia depois de ele pedir "eu quero escolher, não você"), FEITO no código, PARADO aguardando o usuário aprovar a aparência (imagens enviadas) — não empurrado; vem DEPOIS do PR do botão vermelho (mesma branch):** botão **"Aplicar ao scanner…"** ao lado de "Voltar ao padrão", disponível a qualquer hora (com o resultado em dia). A janela lê a configuração do scanner **AGORA** (leitura fresca do banco; cópia guardada/padrões NÃO valem e a janela não deixa aplicar) e lista **TODOS os parâmetros aplicáveis** com o valor atual do scanner → o da tela, **uma caixinha em cada um**: só os que diferem têm caixinha (os globais vêm marcados e o usuário desmarca o que não quer; "marcar todos"/"desmarcar todos"); os iguais aparecem como "igual ao scanner". O Range Filter (por ativo) vem à parte, **desmarcado**. Mostra **o que NÃO dá para aplicar e por quê** (stop × ATR = vem do tier do ativo; ligar/desligar trailing e saída RF do runner = sempre ligados na produção; só a distância do trailing é configuração), os avisos de honestidade (sem operação / inconclusivo / 8+ combinações = pode ser sorte / simulação simplificada, sem a confirmação de 15 min) e que salvar o Pine Script depois volta aos valores do código. **Só grava depois do clique**, e **só os itens marcados** (`StrategyConfig.set` mescla; o resto fica intacto): TP1 → `tp1R`, score → `minScore`, piso → `minRR`, regime → `useADX`+`useChop`, time stop → `useTimeStop`, trailing pré-TP1 → `preTp1TrailEnabled` (+ proteção mestre só se o interruptor foi marcado) / `preTp1TrailStartAtrMult` / `preTp1TrailAtrMult`, distância do trailing do runner → `trailAtrMult`; Range Filter → `MonitoredAsset` só do ativo em análise. Depois de gravar recarrega os padrões da tela e registra no log; falha ao gravar diz que NÃO aplicou. Lógica pura em `src/lib/whatIfApply.js` (14 testes) + 7 da tela; mutações verificadas (leitura não fresca liberando o botão; payload com chave a mais). **Não bumpa `configVersion`** (mesma escrita direta do "Aplicar ao Scanner" da aba Simulação; só `syncPineToAssets` bumpa). **Botão de confirmar em vermelho suave nas ações destrutivas (pedido do usuário em 23/11: "opção B"), FEITO no código, em PR aberto, aguardando o "pode mesclar":** `AlertDialogAction` ganhou a propriedade `destructive` (fundo vermelho translúcido + texto e contorno no tom de perda do painel `#e06a5b`, no lugar do azul do botão normal). Aplicado em: apagar todo o histórico de testes (What-If), limpar logs (barra lateral), descartar todos os alertas, remover ativo, invalidar/encerrar operação (Trades) e restaurar o Pine v13.2. **Ficam como estão (não destroem nada):** ativar ativo e aplicar ao scanner. Só visual: as ações e os textos de confirmação são os mesmos. Teste novo do componente (com e sem a prop, e a prop não vaza para o DOM). **DECIDIDO pelo usuário em 23/11: emojis ficam ("eu gosto dos emojis, sempre que puder colocar e ter animações pode colocar").** O item 280 já mandava melhorar, não remover; os testes que protegem o vocabulário (e `signalStatus`/`ruleAgreement`, que alimentam o Telegram) continuam valendo, e o `panelVocabularyGuard` segue proibindo `🔥`/`〰` como rótulo de força. Animações: o usuário liberou, mas a direção visual aprovada em 21/11 tirou as pulsações infinitas e o zoom no hover — qualquer animação nova entra só de forma pontual (uma de cada vez, sem loop infinito) e a pedido de tela. O plugin unslop NÃO foi instalado; só usei os critérios dele (CC BY 4.0). **Ajuste Fino — correções pedidas pelo usuário em 23/11, FEITAS no código, em PR aberto, aguardando o "pode mesclar":** (1) **o histórico não duplica mais**: a identidade do teste passou a ser pedido (ativo + timeframe + candles) + valores (`runKey` sem a janela de dados), então repetir os mesmos valores — inclusive numa janela mais nova, depois que uma vela fechou — ATUALIZA o registro em vez de criar outro (histórico antigo com duplicatas vira um só ao carregar, mantendo a estrela; o ranking continua só dentro da janela atual e "Reavaliar" agora SUBSTITUI o resultado antigo); e **só registra depois de SOLTAR o controle** (arrastar não grava valores do meio; teclado e interruptores gravam na hora). (2) **Resultado ao vivo grudado no topo** (`LiveResultBar`, abaixo da barra do painel): enquanto rola pelos controles, o usuário vê expectância, acerto, PF, drawdown e operações contra o padrão (no celular só 3 números) sem descer até a comparação; o painel "Seus testes" também deixou de ficar escondido sob a barra do painel (`top-[4.5rem]`) e rola por dentro. (3) **"Você já testou 10 combinações…"**: era só um aviso (nunca bloqueou nada), mas parecia travamento; agora é um aviso com ícone dizendo que não bloqueia e que dá para continuar, e o painel mostra sempre "Em tela agora: #N de M · resultado" (com 10+ testes a linha do teste em tela ficava fora da parte visível da lista). Não consegui reproduzir uma falha real de gravação com 12 combinações seguidas (teste automatizado); quando a combinação dá 0 operações a tela mostra "—" em tudo, o que também pode parecer "não atualizou". | PRs do visual (item 9 da tabela) |
| 10 | **Paridade Pine "padrão-ouro" com o TradingView Premium** (usuário assinou o Premium em 24/11/2026) | **Passo 1 FEITO em 24/11/2026 (item 307):** CSV real de BTCUSDT 4h e 1h commitado; indicadores batem (RSI/ATR/ADX/Choppiness exatos; EMAs/MACD/RF até a semente, ≤ 6e-5). **Achado novo:** o scanner usa só 150 candles por timeframe e nessa janela EMA/MACD/RF erram na 4ª–5ª casa e ~0,1–0,3% das comparações viram o lado (com 300 candles: nenhuma). **FEITO em 24/11/2026 (aprovado pelo usuário): `DEFAULT_CANDLE_LIMIT` 150 → 300** (custo 2× bytes por busca, mesmo peso na Binance, sem efeito no Neon; guarda `candleWindowParity.test.js`). **Passo 2 (o mais valioso):** o usuário exporta a lista de operações do Strategy Tester do Pine v13.2 (+ comissão, slippage, tamanho) e eu construo o comparador contra o backtest do Sentinel — responde quantos SINAIS (não só comparações) a janela curta e as demais diferenças mudam (itens 67 e 263). Fase 6 do Contexto: só o horário silencioso se o usuário pedir; on-chain e RSS não recomendados | item 307 · handoff 3.C-12 |
| 11 | **Paridade de operações com o TradingView (passo 2 do item 10)** | **FEITO em 24/11/2026 (item 308):** a lista de negociações do Pine v13.2 do usuário (BTC 4h) × o replay do Sentinel em "modo Pine": **33/33 entradas iguais e 27/33 saídas finais iguais**, TP1 idêntico ao centavo; sobram Time Stop (tier lido a cada barra no Pine × congelado na criação no Sentinel) e a ordem stop × virada de sinal. Ferramenta: `scripts/compare-tv-trades.mjs`. **Achado a decidir (do usuário, NÃO muda a produção):** com a configuração padrão do Sentinel (trailing pré-TP1 ligado) o mesmo conjunto de entradas dá −0,160 R contra +0,160 R sem o trailing, em 35 operações de BTC (inconclusivo; o item 132 mediu "indistinguível" em 7 ativos). **Teste pré-registrado pareado T-2026-004 (modo Pine × produção, 7 ativos, 2 janelas de 12 meses) **RODADO em 25/11/2026 (item 308, addendum 4): INCONCLUSIVO pela regra congelada.** W1 (últimos 12 meses): A −0,072 × B −0,078 R/op (A−B = +0,006); W2 (ano anterior): A +0,281 × B +0,048 (A−B = +0,233, IC [−0,010; +0,476]). Mesmas entradas, só as saídas mudam. O modo Pine nunca ficou pior, mas oscila ~50% mais (desvio de R 1,2 × 0,8) e `rfExitCloseOnlyEnabled` é só de backtest (não dá para replicar 100% na produção). **T-2026-006 (só o trailing, 7 ativos) RODADO em 26/11/2026: INCONCLUSIVO pela regra congelada** (item 308, addendum 6). Desligar a proteção do stop antes do TP1 deu +0,082 R/op em W1 (IC [−0,112; +0,275]) e +0,254 em W2 (IC [+0,026; +0,482]); as 4 comparações são positivas, mas só W2 é firme (e encosta em zero) e a oscilação sobe de ~0,8 para ~1,2. Em W1 a produção sem a proteção fica em ~0 R/op (não em lucro). **DECISÃO DE PRODUTO PENDENTE, do usuário** (manter o trailing × desligar; o meio-termo "breakeven ligado, trailing desligado" não foi testado). Nada na produção foi alterado | item 308 · `docs/registro-de-testes.md` |
| 12 | **Servidor da API (Render) SUSPENSO por limite grátis (25/11/2026, item 309)** | **Painel sem dados desde ~07:46 de Brasília; o scan, o Telegram e a gestão virtual seguem normais (rodam direto no Postgres).** Causa confirmada pelo print do Billing: **horas de instância 739,37 / 750** (banda 482 MB / 5 GB, ok). Upgrade descartado (grátis, sem cartão); o serviço volta no próximo período de cobrança. **Feito no código (PR do item 309, addendum):** `keep-warm` com janela do dia (11:00–03:00 UTC = 08h–00h de Brasília, ~480 h/mês) e aviso no Telegram quando o servidor cai (3ª falha seguida) e quando volta (`api-health-alert.yml`). **Causa CONFIRMADA pelo usuário (25/11): havia outros serviços Web grátis ligados no workspace; ele os suspendeu e sobrou só o `sentinel-signals-api`.** Janela do `keep-warm` fica em 16 h/dia (sobram ~270 h). O servidor volta em 01/12 | item 309 |
| 13 | **Orçamento dos limites grátis (Render, Neon, GitHub, Firebase…) — pedido do usuário em 25/11/2026** | **Feito: `docs/limites-gratis.md`** (todos os limites, uso medido, quem avisa, roteiro mensal de 5 min) e a regra "conta antes de criar" no `operating-principles.md`. Neon: **57,9 de 100 CU-h (58%)**, projeção 72,3, medidor ativo. Render: suspenso até **01/12** (pool de 750 h é do workspace inteiro, dividido entre todos os Web Services grátis). **Do usuário:** (1) listar os serviços Web grátis do Render e apagar/suspender os que não usa; (2) conferir a expiração dos 2 tokens do GitHub (cron-job.org e `GITHUB_ACTIONS_TOKEN` do Render); (3) conferir armazenamento do Neon e uso do Realtime Database. Não há API grátis para automatizar o Render e os tokens: por isso o roteiro mensal | `docs/limites-gratis.md` · item 309 |
| 14 | **Teste com usuário leigo (pedido do usuário, 26/11/2026)** | **Feito (T-2026-007, item 310):** 3 agentes leigos independentes avaliaram as 12 telas; relatório com prós/contras em `docs/relatorio-teste-usuario-leigo-2026-11-26.md`. **Pendente, do usuário (decidir o que corrigir):** (1) encerrar à mão gravar o preço de saída e a hora real; (2) validar o stop ao editar; (3) bloquear ativo duplicado; (4) tela para alertas de preço (ou tirar do logs); (5) proteger o Pine Script contra texto sem sentido; (6) textos/menu para leigo. Nada foi alterado no produto | item 310 · `docs/registro-de-testes.md` |
| 15 | **Redesenho do Dashboard com identidade própria (pedido do usuário, 30/11/2026)** | **Ronda v5, passo 1 (03/12/2026): ENXUGAR O ESCOPO da `/dashboard-novo`** (só esta rota). O cliente disse que a tela repetia o que já existe nas outras abas; três conselheiros aprovaram 4 blocos sem aba nova. A tela agora responde só "preciso fazer algo agora?": (a) veredito (+ Lembretes no topo); (b) "Operações abertas" com o link "Ver tudo em Trades"; (c) "Moedas vigiadas" com "Ver todos os avisos" (Alertas) e "Gerenciar em Ativos"; (d) "Próximo evento importante" em 1 linha, que sobe de destaque âmbar nas 2 h antes e durante os 30 min depois (e o clique abre e foca a agenda). SAIU do corpo, depois de conferir no código que a aba de destino tem o equivalente: "Operações encerradas nas últimas 24 horas" (Trades, histórico) e "Histórico de avisos" (Alertas, com lado, prioridade e filtros); a lista de Verificação continua na gaveta Lembretes, agora com o link "Abrir Verificação". O que só existe no Dashboard (agenda completa, desempenho, conta virtual, confiança ao vivo, correlação, análise preditiva) foi para um único capítulo recolhido, "Mais análises" (marcado no código com "PASSO 2/3: mover para Histórico/Relatório"); "Como o sistema enxerga" fica como estava. No celular é uma lista só (operações, depois moedas, depois o evento; o evento iminente sobe ao topo). Inventário: 64 elementos, 0 sem equivalente, com coluna "Destino". **Pendente:** passos 2 e 3 (mover Desempenho/Conta virtual para Histórico e o resto para Relatório; NÃO feitos) e mostrar a v5 às duas pessoas do cliente (teste dos 5 segundos com gente). **Tela nova "Ronda" v4 (03/12/2026): REDESENHO PARA SIMPLIFICAR.** **Retoques v4.1 (03/12/2026, após o teste dos 5 segundos com agentes novos: confusão 2 leigo + 2 trader, contra 4/3 na v3.2):** (1) Completo: colunas de largura igual com a borda direita sempre entre duas colunas (a rolagem encaixa de coluna em coluna; nenhuma célula cortada a 1366, 1280, 1100, 1024 e 900 px); (2) o botão e a gaveta "Sinais para conferir" viraram "Lembretes" (frase: "Lembretes do sistema: avisos que ainda não viraram operação. Não exigem ação."); (3) no Completo os cabeçalhos trazem a ponte "Stop (proteção)" e "TP1 (1º alvo)"; (4) dois relógios nomeados: "Tela atualizada às HH:MM" (cabeçalho) e "Último scan do sistema há N min" (sob o veredito). Pendente: repetir o teste dos 5 segundos.  O feedback REAL do cliente sobre a v3.2 (uma pessoa leiga e um amigo trader: "extremamente confuso" — muita coisa escrita, barras de horário, régua e símbolos) valeu mais que a nota dos revisores cegos. A v4 troca o eixo de tempo, o ponteiro "Agora", a legenda de 7 símbolos, a régua T/◇/◆/● e as duas linhas de microdados por **duas tabelas** (padrão de quem acompanha posições): **"Operações abertas"** (Moeda · Resultado · Proteção · Alvo · Aberta há, número grande, verde/coral sempre com o sinal e a palavra "ganhando/perdendo", a mais perto do stop em cima) e **"Outras moedas vigiadas"** (Moeda · Último aviso em texto simples), uma linha "Próximo evento importante: … ›" (abre o capítulo "O que vem") e os mesmos três capítulos recolhidos. Veredito grande + uma linha de apoio + "Operações simuladas: nenhum dinheiro real é movido · Último scan há N min". Clicar na linha abre as 3 frases e "Tudo sobre X" (gaveta de antes). **Completo = a MESMA tela com mais colunas** (Entrada, Preço, Até o stop, Em R, TP2, Nota, Melhor/Pior ponto, 24 h, Tendência 1H·4H·1D, Funding), cabeçalho fixo e rolagem horizontal interna, com degradê na borda quando há mais colunas à direita. **Celular:** cada linha vira um cartão (Resultado grande, Proteção e Alvo, "Aberta há"); no Completo os outros números ficam em "Mais números". "Desde a sua última visita" virou UMA linha acima de "Operações abertas" (bloco isolado, sem faixa no eixo). **Orçamento de simplicidade travado por teste e por medida no navegador:** Simples sem eixo, sem legenda, sem símbolo que precise de legenda, 5 tipos de coisa (veredito, operações, outras moedas, evento, capítulos), nenhuma frase da lista com mais de 12 palavras (maior medida: 10), nenhum texto abaixo de 14 px no Simples (13 px no Completo). Removidos do código: `Instrumento.jsx` e seu teste, as marcas ▲▼◇◆┃●⚑ (só ficou o ✓/✕/– dos encerrados, dentro do capítulo), o Fio/régua em R, o eixo de horas, a legenda. Mantidos: veredito, lente, tecla V, última visita, "Melhor ponto = máximo", gavetas, capítulos, casco só nesta rota, inventário 64/0. Sem dependência nova e sem custo de limite grátis (mesmos dados, mesmas consultas; só visual). **Pendente, do usuário:** mostrar a v4 às mesmas duas pessoas (teste dos 5 segundos: "está tudo bem? quantas abertas? alguma perde? qual a mais perto do stop? onde está o alvo?") e dizer o que ainda confunde. Histórico (substituído): **Tela nova "Ronda" v3.2 (02/12/2026; a v3.1 teve Simples 7,3 e Completo 6,5 na revisão cega e a v3.2 corrige os defeitos concretos: texto das moedas sem operação sem sobrepor os triângulos, triângulo-com-anel na legenda, ● do preço sobe quando cobriria uma meta, rótulos do eixo mais leves, aviso "Operações simuladas…" e status do scan com o mesmo peso, seletor ativo sem branco sólido, zero sem barra, entrada e base das porcentagens no Completo, resultado "no restante" depois do parcial)** — v3.1 no app real em `/dashboard-novo`** (a v3 teve revisão cega: Simples 7,8, Completo 7,2; a v3.1 aplica os 9 ajustes por consenso: legenda curta sempre à vista, cabeçalho com hierarquia, linguagem do Simples "Apostando na alta/queda" e "Operações simuladas pelo painel: nenhum dinheiro real é movido", moedas sem operação com "Último aviso…", eixo sem rótulo em cima da linha do agora e evento por extenso com seta, Completo em duas linhas com preço agora e distância até o stop, cinza secundário ≥9:1 e filtros em chips, barra de baixo opaca no celular, ajuste CSS escopado no cartão "Ganho / perda médios") (em paralelo ao Dashboard atual, que não mudou; sem link no menu; só visual, só dados que o Dashboard já carrega). Fusão das direções A ("Instrumento da Vigília") e B ("A Lente e o Prumo"): veredito em uma frase grande e um número ("Nada a fazer agora." / "2 operações abertas, as duas no lucro (+1,25% e +3,33%)"); um eixo de tempo comum com o ponteiro AGORA (âmbar) e uma tira por moeda (passado: avisos ▲▼, barra da operação, 1ª meta, fim ✓/✕; à frente: o "Fio", régua em múltiplos de R igual para todas as moedas com ┃ proteção, ◇ 1ª meta, ◆ 2ª meta, ● preço); lente Simples ⇄ Completo (tecla V, salva no navegador); "desde a sua última visita" (único recurso novo além da apresentação, fácil de remover: bloco marcado em `leitura.jsx`); "Para você conferir (N)" numa gaveta; UM botão por tira ("Tudo sobre ETH" → gaveta); capítulos "O que aconteceu / O que vem / Como o sistema enxerga" com resumo ao vivo; fonte única Atkinson Hyperlegible Next (OFL-1.1, 5.3.0, self-hosted; saiu a IBM Plex Serif); paleta Grafite com âmbar só do "agora", menta/coral só de ganho/perda e "Atenção" em orquídea (contraste medido em teste); formato único `US$ 3.288,00`. **Casco só nesta rota** (menu lateral com nomes, sem faixa de preços, "Atualizado" fixo no cabeçalho, "Reportar problema" no rodapé): as outras rotas ficam IDÊNTICAS (prova por pixel em `docs/registro-de-testes.md` T-2026-007). Inventário de 64 elementos do Dashboard atual × Ronda: nenhum sem equivalente. Dependência trocada: `@fontsource/ibm-plex-serif` → `@fontsource-variable/atkinson-hyperlegible-next` 5.3.0; só os dígitos 0–9 vêm de um arquivo de 3,9 KB (Inter reduzido, OFL-1.1, `dashboard-novo/fonts/`) porque o zero da Atkinson é riscado e a fonte não tem característica para tirar o risco. **Pendente, do usuário:** avaliar a v3 (revisão cega) e decidir (a) o critério "perto do stop" (`LIMIAR_PERTO_DO_STOP` = 30% do risco inicial, só texto da tela), (b) manter o Claro só como experimento, (c) manter o recurso "desde a sua última visita" ou removê-lo, (d) substituir `/` ou manter em paralelo; se for substituir, o casco com rótulos hoje só vale em `/dashboard-novo`. Nada mesclado em `/` | `src/components/dashboard-novo/` · `src/pages/DashboardNovo.jsx` · `src/components/layout/cascoRonda.js` · `docs/registro-de-testes.md` |

_Tabela revisada em 2026-11-13 (linhas 5, 7 e 8; nota do Neon), de novo em 2026-11-13 (linha 7, item 303), em 2026-11-14 (linhas 5 e 8, coletor; nota do Neon) e em 2026-11-15 (linhas 5 e 7: 1ª coleta automática; item 304) e em 2026-11-16 (linha 7: item 304 aprovado e mesclado) e em 2026-11-17 (linhas 5 e 7b: item 305 mesclado; 4b, item 285 addenda 26-31) e em 2026-11-20 (varredura de pendências, addendum 43: linha 2 e FOMC 2027) e em 2026-11-21 (linha 9: pacote A do visual recusado, PR #600 fechado; direção aprovada e PR 1 do visual) e em 2026-11-19 (linha 5: sonda da BEA, addendum 32; resultado real da sonda no mesmo dia; leitor automático do PCE, addendum 33; calendário do FOMC no site do Fed em observação, addendum 34; resumo do dia, addendum 35; FOMC pelo Fed ligado e correções da revisão, addendum 36; revisão final, addendum 37; Fase 5: medição preparada, addendum 38; PCE na tela, addendum 39; selo da Fase 5, addendum 41; NY Fed no FOMC, addendum 42) e em 2026-11-23 (linha 9: Regime/time stop mesclado, PR #618; Relatório mensal refeito, última página da fila) e em 2026-12-01 (linha 15: tela nova "Ronda" v2) e em 2026-12-02 (linha 15: Ronda v3, v3.1 e v3.2) e em 2026-12-03 (linha 15: Ronda v4, redesenho para simplificar; v4.1 retoques; v5 passo 1, escopo enxuto). O roadmap é atualizado no MESMO PR de toda entrega, sem o usuário pedir (`.claude/rules/operating-principles.md`)._

**Ordem combinada em 13/11/2026:** C → A (linha 7) → B (Contexto 4b–6, linha 5) → D (acompanhar o Neon). **C foi resolvido de outro jeito em 14/11:** em vez de o usuário criar 3 jobs no cron-job.org (tentou duas vezes e não conseguiu), o coletor passou a usar o fim do scan como relógio (item 285, addendum 25). Não há mais passo manual; resta conferir a 1ª coleta automática no Actions.

> **Neon, 14/11/2026 (medidor, 17:10 UTC):** **31,8 de 100 CU-h (32%)**, situação OK, projeção do mês ~72 CU-h (mínimo: não vê painel nem Render). Folga ~28 CU-h. O aviso diário no Telegram é o alarme: ATENÇÃO a 60%, CRÍTICO a 80%. Para o número não derivar, reler o console do Neon (Overview → Usage) ~1x por semana e atualizar as duas variáveis de calibração.

> **Neon, 12/11/2026 (item 300):** o console mostra **26,72 CU-h** de 100 (o medidor dizia 19,6: ele só vê o GitHub); projeção do mês **~63 CU-h**, folga ~37. **O maior risco fora do scan é uma aba do painel esquecida aberta**: qualquer aba consulta o banco a cada ≤ 2 min (mesmo escondida) e o Neon só dorme depois de 5 min, então a aba vira ~3,6 CU-h/dia. Opções no item 300; **a recomendada foi implementada no item 301 **no modelo do usuário**: com a aba visível a tela atualiza a cada 30 min (com operação ativa o acompanhamento de 2 min continua), com a aba escondida não consulta o banco, e um chip "Atualizado às" mostra a última leitura; **aprovado e mesclado, PR #575**). **Pendente do usuário:** as duas variáveis de calibração do medidor (item 300). PR #513 fechado sem mesclar em 12/11 (linha 3 concluída). **13/11: variáveis de calibração criadas pelo usuário e medidor rodado (verde): 27,7 de 100 CU-h (28%), projeção ~72,3 (mínimo: só vê o GitHub); o item 301 (painel só consulta com a aba visível, mesclado) ainda não aparece nesses números — confirmar no console do Neon.**

**Passos manuais que dependem de você** (a regra do projeto é só considerar
concluído depois que você confirmar):
1. **Pausar o scan até a recuperação** (obrigatório antes de o banco voltar): cron-job.org
   (desligar o job) + GitHub *Actions → Scheduled scan → "..." → Disable workflow* +
   *Backfill check → Disable workflow* + fechar as abas do painel. Como e por quê:
   `docs/claude/external-cron-setup.md` (fim do arquivo).
2. Quando o Neon voltar, nesta ordem: *Daily Postgres backup* (último bom: 18/10) →
   *Recuperação após pausa do banco* em `teste-a-seco` → ler o relatório e anotar o número →
   `aplicar` com esse número. Roteiro: `docs/claude/recovery-runbook.md`.
3. Ao religar (logo depois do aplicar): *Scheduled scan* → cron-job.org em `*/15` →
   *Backfill check*; healthchecks.io com período 15 min / carência 20–30 min.
4. Ver/medir o uso do Neon: projeto → Overview → painel Usage (a página Billing da
   organização não mostra uso no Free).
5. Fechar o PR #513 sem mesclar (substituído pelo #514).

**Contexto de Mercado — ordem das fases** (cada uma pequena e desligável; sem
Neon, sem Cloudflare, nada no motor): 0 documentação (feita em 2026-10-27) →
1 sondas das fontes + calculadora de orçamento + teste de fuso (**feita; aguardando 3 execuções** e a chave do BLS, item 285) →
2 coletor sem tela (**3 coletas/dia pelo fim do scan desde 14/11, sem job novo**; agora **2 semanas só coletando**) → 3 faixa no Dashboard (**feita**; "indisponível" até haver dado) →
4 resumos + Telegram → 5 marcador nas operações (só se ≤30% das ops) →
6 opcionais (on-chain, notícias RSS, horário silencioso). Detalhe e critérios:
item 284.

> **Estado em 2026-08-04.** TRÊS janelas do Bloco 0 já rodaram, mais 2
> reprocessamentos controlados. Baixa (2025-07→2026-07, 344 ops, 20
> símbolos): −0,076 R, INCONCLUSIVA. Alta (2024-07→2025-07, 288 ops, 20
> símbolos, `bull-baseline`): **+0,294 R, CONCLUSIVA** (IC 0,153 a 0,435) —
> a primeira janela do projeto a fechar assim. Janela 3 (2023-07→2024-07,
> 78 ops, 7 símbolos, `bloco0-janela3-2023`): +0,062 R, INCONCLUSIVA. Review
> externa (Codex, PR #122) apontou confound: as 2 primeiras rodaram com
> carteira de 20 símbolos, a 3ª só com 7 — variável não controlada.
> Reprocessando baixa e alta restritas aos mesmos 7 símbolos da janela 3
> (2026-08-04): a baixa **inverteu de sinal** nessa mesma janela de tempo
> (−0,076 R → +0,141 R, ainda INCONCLUSIVA — IC cruza zero), a alta deu
> +0,250 R. **SELL ficou positivo nas 5 medições feitas até hoje** (0,147 a
> 0,401 R, 3 regimes, 2 composições de carteira) — o padrão mais consistente
> já medido neste projeto. BUY segue acompanhando o regime, com oscilação
> bem menor controlando o confound. Detalhe completo: item 48 (inclui a
> subseção "Confound controlado").
>
> **Atualização 2026-08-15 (item 88): critério de decisão revisado.** O
> critério original tratava BUY/SELL como par único e por isso nenhum dos
> três desfechos pré-registrados bateu com o resultado real (assimétrico).
> Decisão tomada: BUY e SELL passam a ser hipóteses separadas — BUY aceito
> como regime-dependente (mesmo tratamento do item 4, não desbloqueia nada
> sozinho); SELL é candidato a edge genuíno mas só desbloqueia mudança de
> produto se uma PRÓXIMA medição, em janela nova, se sustentar sob IC
> corrigido por família (ver item 89, registro de trials). **O Bloco 1
> continua trancado**, agora por esse motivo específico, não por
> "ambiguidade" genérica.
>
> **Fase 1 — RF 1h condicionado ao 4h (esforço paralelo, fora da numeração
> de Blocos abaixo)**: mecanismo backtest-only pronto e testado (nunca em
> produção), modo sombra prospectivo rodando ao vivo (coleções isoladas,
> nunca abre operação real), acumulando amostra rumo ao piso n≥30/alvo
> n≈100 — avisa sozinho quando bater. Backtest exploratório numa janela
> pré-2023 já rodado, inconclusivo. Detalhe: `docs/known-risks.md` item 56.
>
> **Atualização 2026-08-24 (item 127): velocidade real medida pela
> primeira vez — o piso está a mais de 1,5 ano de distância no ritmo
> atual, não semanas/meses.** Conferido contra o job log real (não só o
> mecanismo): ~20 dias desde o início (2026-08-04), 1 operação fechada no
> lado experimental (`rf1h_cond4h_15m`), 0 no controle nativo sombreado
> (`4h_15m`). `scan-shadow.yml` está saudável (497 execuções, quase todas
> bem-sucedidas) — o problema não é o mecanismo, é o funil (universo de
> ~9-10 ativos monitorados × condição extra do gate). "Avisa sozinho
> quando bater" continua verdade, só que o prazo esperado mudou de
> "aguardar" pra "não é um caminho de curto/médio prazo". Detalhe: item
> 127.
>
> **Atualização 2026-08-16 (itens 94/95): 3 novos trials, nenhum muda a
> decisão acima.** (1) Reteste com tolerância maior (0,6× e 1,0× ATR, item
> 94): a taxa de confirmação subiu de 2,4% para 6,4%, mas o volume de
> operações continua abaixo do piso de amostra (0→1→4 contra o mínimo de
> 30) — `retestEnabled` segue desligado. (2) SELL-only com carteira
> expandida (8 símbolos, item 95, retomando a linha pausada do item 88):
> **correção Codex (PR #198)** — LTC/DOGE reusavam janela quase idêntica
> ao item 74, então o número válido é só os 6 símbolos genuinamente novos
> (n=50, +0,387R líquida, IC não corrigido não cruza zero — o resultado
> individual mais forte da família até hoje), mas o IC volta a cruzar
> zero depois da correção por família (N=14 agora) — **Bloco 1 continua
> trancado**, mesmo critério
> do item 88.
>
> **Atualização 2026-08-16 (item 97): ferramenta formal de correlação
> entre ativos, piloto confirma efeito real.** No relatório de 72
> operações do item 95, o N efetivo (corrigido por cluster de operações
> sobrepostas no tempo) é ~24, não 72 — o IC95 correto é quase o dobro da
> largura do publicado. Não muda nenhuma decisão registrada (não implica
> reprocessar histórico), mas é a primeira confirmação real, não só
> teórica, de que "20 símbolos não são 20 amostras independentes" tem
> magnitude prática. `scripts/backtest-correlation-check.mjs`, proposto
> pra rodar junto de relatórios futuros relevantes. Detalhe: item 97.
>
> **Atualização 2026-08-16 (item 98): o artifact do item 48/alta (única
> janela CONCLUSIVA) foi recuperado e rodado na ferramenta acima.**
> Resultado continua excluindo zero (IC em cluster [0,028; 0,560], contra
> [0,153; 0,435] ingênuo publicado), mas por margem muito mais estreita
> — N efetivo ≈ 81 de 288 nominal (DEFF=3,56, o maior já medido, G=13
> clusters). Não reverte a decisão do Bloco 1 (permanece trancado pelo
> motivo já registrado no item 88, não por isto) — mas a "melhor
> evidência de vantagem já produzida por este projeto" é mais frágil do
> que o número originalmente publicado sugeria. Detalhe: item 98.
>
> **Atualização 2026-08-16 (item 99): DEFF≈3 se replica num 3º
> relatório independente** (holdout do item 71 — já era inconclusivo,
> decisão não muda). Três relatórios, três janelas/regimes diferentes,
> DEFF sempre entre 2,99 e 3,56 — deixou de ser achado isolado. Regra
> prática até rodar a ferramenta relatório por relatório: **N efetivo
> real ≈ N nominal / 3** em qualquer IC95 já publicado neste projeto.
> Detalhe: item 99.
>
> **Atualização 2026-08-16 (item 100): linha nova, não incremento —
> `buyRegimeFilterEnabled`.** Usuário apontou (com razão) que a linha
> SELL-only tinha virado loop de retorno decrescente (N=14 na família,
> cada trial novo torna o próximo mais difícil de confirmar). Escolhida
> a única linha genuinamente nova já nomeada no projeto (item 88):
> condicionar BUY ao alinhamento de tendência 1D. Implementado,
> testado, opt-in/backtest-only (mesmo isolamento do `allowedSide`) —
> **ainda não medido**. Próximo passo real: rodar `backtest.yml` com/sem
> o flag e comparar. Detalhe: item 100.
>
> **Atualização 2026-08-16 (item 101): medido — melhora aparente
> (+0,162R) não é significativa (z=1,56) e, decompondo por lado, quase
> toda ela vem de composição de carteira** (BUY caiu 83% em volume, SELL
> subiu 11% via vaga liberada — `assetActiveOps` compartilhado), **não
> de BUY melhor filtrado** (subconjunto BUY-ligado, n=30, sem poder pra
> decidir nada). Não ativar. Não é "refutado" — é "não sabemos ainda, e
> o efeito visível não é o que a hipótese previa". Detalhe: item 101.
>
> **Atualização 2026-08-17 (item 102): stop estrutural pro RF nativo —
> primeira linha nova em SAÍDA/risco, não entrada.** Reusa
> `computeStructuralStop` (já testado/em produção na SMC) alimentado
> pelo swing de 4h que o RF já calcula pra todo sinal — nunca usado como
> stop até hoje. Amplia a busca de candles 4h quando ligado (mesmo
> ajuste que o item 34 já fez pro 1h da SMC, evitando um resultado
> ambíguo por falta de dado). `TradeOperation.initial_stop_basis` audita
> qual stop foi usado de verdade em cada operação. Implementado,
> testado, opt-in/backtest-only — **ainda não medido**. Detalhe: item 102.
>
> **Atualização 2026-08-17 (item 103, corrigido 2026-08-18 ×2): `arbInvalidateOnOppositeSameTf`
> medido — sinal negativo, mas NÃO significativo com a referência estatística correta.**
> Casando a MESMA operação exata nos dois relatórios (mesma janela/
> carteira, `id` determinístico), as 81 operações que o mecanismo
> realmente tocou pioraram em média -0,138R (-0,79R vs -0,65R). 1ª
> correção (erro-padrão em cluster, G=24): t=-2,00, parecia "significativo,
> raspando" contra z=1,96. **2ª correção**: a referência certa pra cluster
> com G baixo é t-Student(df=G-1), não z — t(23)=2,069 > |t|=2,00, **não
> passa**. Veredito revisado pra INCONCLUSIVO. Fica o sinal direcional
> (91% dessas operações já iam bater stop de qualquer jeito no mundo sem
> o flag, consistente com a causalidade invertida do item 45.9), mas sem
> confirmação estatística. **Não ativar** (ausência de evidência a favor,
> não "confirmado que piora") — precisa de uma 2ª medição independente pra
> reabrir. Detalhe: item 103.
>
> **Atualização 2026-08-18 (item 104, corrigido/completado 2026-08-18 ×2): `rfStructuralStopEnabled`
> medido — 1ª medição CONFUNDIDA por um teto não tier-aware, corrigida no
> código; re-run limpo não confirma estatisticamente com o teste certo.**
> `computeStructuralStop` capava sempre em 2,0×ATR mesmo pra tiers T2/T3
> (89% da amostra usa tier atrStopMult 2,5×/3,0×ATR quando desligado) —
> o 1º trial testava, sem intenção, "ATR mais apertado" em vez de
> "estrutural vs ATR". **Corrigido em `scanner.js`** (`maxAtrMult:
> ATR_MULT`, tier-aware) e **re-rodado**: contrafactual pareado dá
> -0,043R (334 operações), naive t=-2,51, cluster t=-2,67 (G=8, baixo
> demais pra confiar no CR1). **2ª correção (Codex)**: o teste de
> permutação citado pra invalidar a significância testava o DEFF, não o
> efeito — erro de categoria. Nova função `clusterSignFlipTest`
> (randomização de sinal por cluster, nulo sobre a MÉDIA, válida pra
> qualquer G) dá o teste certo: **p=0,156, exaustivo sobre G=8 — não
> significativo**, confirmando a conclusão original com o método certo
> desta vez. Checagem por símbolo: 11/20 negativos, não unânime. **Não
> ativar** — sinal direcional negativo no re-run (top-line e
> contrafactual são 2 leituras do MESMO re-run, não medições
> independentes), mas não confirmado estatisticamente. Detalhe: item 104.
>
> **Atualização 2026-08-18 (item 105, corrigido 2026-08-18): `preTp1StopProtectionEnabled`
> medido — protege capital como desenhado, mas efeito no subconjunto
> ativado é pequeno e NÃO significativo.** Correção: a leitura original
> confundiu "diferença pareada = zero" com "gatilho não disparou" — usando
> o campo real (`pre_tp1_stop_advanced_at`), o stop avançou em 226 das
> 342 operações pareadas (66%, não 47% como a proxy sugeria); a média
> condicional certa nesse subconjunto é +0,038R (não +0,025R, que era a
> média NÃO condicional sobre todos os 342 pares — erro aritmético),
> t=0,68 em cluster contra t(25)=2,06 crítico — não passa. Reduz risco de
> cauda sem custo detectável na expectância, mas sem ganho comprovado.
> **Não ativar ainda** — nem sinal a favor nem contra. Detalhe: item 105.
>
> **Atualização 2026-08-19 (item 108): `smc_confirm_4h15m` desativado em
> produção — zerava a cascata RF inteira, não "barrava de vez em
> quando".** Gate obrigatório na cascata `4h_15m` que na prática rejeitou
> 100% dos candidatos que sobraram do filtro de regime (2.025/3.600,
> 56%). Desligado nos 10 ativos monitorados + novo default de cadastro
> (`AddAssetForm.jsx`); `smc_enabled` também desligado em 6 ativos
> legados que o tinham ligado sem uso real. Mudança de produção real,
> fora da numeração de Blocos (não era um dos 4 flags do Bloco 1).
> Detalhe: item 108.
>
> **Atualização 2026-08-22 (itens 119-121): `skip15mConfirmationEnabled`
> — ATIVADO EM PRODUÇÃO, por fidelidade ao Pine real, não por
> significância estatística.** Rodada 4 (ferramenta nova
> `report.signalExpiry` corrigiu a medição das 3 rodadas anteriores):
> N 99→104, expectância líquida +0,0798R→+0,1455R, profit factor
> 1,013→1,236, CAGR 8,0%→16,6% — o ponto estimado mais forte da sessão,
> mas `clusterSignFlipTest` ainda não significativo (p=0,285). Decisão
> do usuário: ativar mesmo assim, porque o Pine real dele no TradingView
> não tem confirmação 15m (item 67) — é decisão de **paridade com a
> estratégia real**, não de otimização estatística. Toggle em
> `Settings.jsx`; um bug real de dirty-tracking (Codex PR #232) foi
> corrigido no processo pra não reverter outros parâmetros ao vivo por
> acidente. Detalhe: itens 119-121.
>
> **Atualização 2026-08-22/23 (itens 122-124): backtest ganha fonte
> Futures real — Spot × Futures são estatisticamente indistinguíveis.**
> Todo backtest deste projeto até aqui rodou em Spot, mas o usuário opera
> Futures/Perpétuo de verdade (item 4) — `fetch-backtest-data-futures.mjs`
> fecha essa lacuna de MEDIÇÃO (não muda o scan ao vivo, que segue Spot
> por bloqueio de IP). Medido (item 123): Spot +0,080R (N=99,
> INCONCLUSIVO) vs. Futures +0,007R (N=105, INCONCLUSIVO), teste de
> 2 amostras t=-0,377 — indistinguíveis. Replicando a janela de alta do
> item 48 em Futures (item 124): ponto estimado forte (+0,278R,
> N=103), mas some sob correção Bonferroni de família (N=4 agora,
> `spot-vs-futures-hypothesis`) — reforça a leitura de que é REGIME de
> mercado, não fonte de dado, que decide o resultado. Recomendação:
> adotar Futures como fonte padrão pra medições FUTURAS de parâmetro
> (Blocos 1/2) — decisão de processo, não muda nenhum veredito já
> registrado.
>
> **Atualização 2026-08-23/24 (itens 125/126): conselho de revisão
> externo auditou TODO o histórico do projeto — 7 achados críticos/
> importantes + 7 menores, TODOS fechados.** Revisão multi-papel
> (Arquitetura, Trading, Concorrência, Segurança, Testes) sobre o
> histórico inteiro, não só a sessão corrente (item 125). O achado mais
> relevante pro Bloco 0/1: `allowedside-ab-buy-only` (item 71 — a
> evidência mais forte já produzida contra o lado BUY) nunca tinha sido
> cluster-corrigido nem registrado no ledger. Re-rodado e medido de
> verdade (item 126): mesmo empilhando cluster-robustez (CR1, G=27,
> DEFF=1,368) E correção Bonferroni m=2 (pareado com o SELL-only da
> mesma rodada A/B, mesmo critério do item 88) — a correção MAIS
> conservadora já aplicada a qualquer número deste projeto — o IC final
> **[-0,566; -0,122]** ainda exclui zero. BUY-negativo continua
> a evidência direcional mais sólida já medida aqui, mas com a MESMA
> ressalva de sempre: é medição na mesma janela que gerou a hipótese, não
> confirmação fora da amostra — não muda o critério do item 88 nem
> destrava o Bloco 1 sozinho. Os outros 6 achados críticos/importantes
> (CAS de `Trades.jsx`, redundância do score de confluência — que se
> confirmou fiel ao Pine real, não bug —, tensão de dois escritores reais
> de produção, inconsistência de `cascade` em arbitragem, documentação de
> acoplamentos ocultos) e os 7 achados menores (rate-limit, cap de ZIP,
> escrita atômica, 3 correções de doc) foram corrigidos/fechados nesta
> mesma rodada — nenhum muda o estado dos Blocos abaixo. Detalhe: itens
> 125/126.
>
> **Atualização 2026-08-24 (item 129): card "Confiança ao Vivo" no
> Dashboard — decisão de produto, não estatística.** Usuário rejeitou
> esperar a janela de calendário do item 95 (2027-08-10) e pediu que o
> sistema colete/reporte sozinho, com o foco migrando pra usar o painel
> pra valer (manualmente, como o Pine do TradingView). Novo componente
> aplica o mesmo `summarizeOps`/IC/gate de amostra dos relatórios de
> backtest às operações REAIS de produção (BUY/SELL separados, item 88),
> crescendo sozinho a cada operação fechada — sem precisar de backtest
> manual numa janela nova. Não muda a política de trading (sinalização,
> TP/Stop virtuais) nem o critério de desbloqueio do Bloco 1 (IC sem
> cruzar zero numa amostra nova) — só torna essa amostra observável ao
> vivo em vez de depender de uma rodada manual. Detalhe: item 129.
>
> **Atualização 2026-08-27/28 (itens 132/133): Bloco 0 ENCERRADO. Bloco 1
> segue trancado, SEM mudança no motivo.** O trailing pré-TP1 foi medido,
> promovido a produção (config A) e depois um conselho de revisão respondeu
> "operando só os 10 pares atuais, quais opções existem?" com 3 ações
> implementadas (query de retry no servidor, teto de exposição de carteira —
> medido e despriorizado, alvo trocado de "provar edge" para "estreitar o
> IC"). Nenhuma delas toca o critério do item 88.
>
> **Correção (achado do Codex, PR #263): uma versão anterior desta entrada
> errava a cronologia.** Dizia que o holdout `allowedside-holdout-sell-only`
> (n=150, +0,078R, IC [−0,115; +0,27]) era a "próxima medição" que testou o
> critério do item 88 e falhou. Errado: esse holdout é do item 71, **já
> conhecido e já citado no próprio texto do item 88** como a evidência que
> motivou o critério — não uma resposta a ele. Sua janela
> (2024-08-10→2025-08-10) é uma das que o item 88 explicitamente exclui de
> contar como "nova". **Nenhuma medição que qualifique como resposta ao
> critério do item 88 foi feita até hoje.** O item 133 não muda isso — 0 dos
> 14 trials da família SELL-only sobreviverem ao Bonferroni é evidência
> adicional contra promover SELL-only, mas não é o teste específico e
> pré-registrado que o item 88 exige (janela genuinamente sem sobreposição
> com nenhuma medição SELL anterior). **Bloco 1 permanece trancado pelo
> mesmo motivo de sempre — falta de dado que qualifique, não um resultado
> negativo novo.** Os dois caminhos seguem os do item 88/95: (a) carteira
> nova o bastante para não reusar símbolo×janela (com a ressalva do item 110
> — mais símbolos podem não comprar informação independente), ou (b) esperar
> a janela de calendário livre de sobreposição (~2027-08-10). Detalhe
> completo: item 133.

> **Atualização 2026-10-10 (itens 264/265/266): a entrada não ganha do acaso.**
> Contra 40 entradas aleatórias com as mesmas saídas, em duas janelas, a entrada
> da RF ficou indistinguível do acaso (item 264). O usuário aceitou (item 265):
> produção igual e ajuste de entrada só com teste pré-registrado. Em paralelo
> foi aberto um laboratório de padrões com dados de "smart money" nunca usados
> (item 266), com regra de parada se nada passar. **Resultado (mesmo dia):
> nenhum padrão sobreviveu à validação; laboratório encerrado** pela regra
> combinada. Reabre só com ≥ 12 meses de dado novo ou um tipo de dado novo.
> **Item 267 (2026-10-10):** teste pré-registrado da entrada/saída por
> Fibonacci no 15m (pedido do usuário), só backtest. **Encerrado (2026-10-11):
> o pacote Fibonacci foi pior que a gestão atual nas duas janelas. O efeito
> isolado do stop não foi testado.**
> **Item 268 (2026-10-11):** teste pré-registrado de tendência semanal (momentum,
> Liu & Tsyvinski), fora da amostra do paper. **Encerrado (2026-10-11): indício
> na direção do paper (carteira p 0,041, menor queda), mas não passou no Holm
> (limiar 0,0125).** Depois: tamanho de posição pela volatilidade (item 269).
> **Item 269 (2026-10-11):** teste pré-registrado de tamanho de posição pela
> volatilidade sobre a estratégia atual (só análise de backtest; chance
> honesta baixa). **Encerrado (2026-10-13): +0,007R/op, 7× abaixo do mínimo de
> 0,05R, R0 negativo na W2 e cauda de perda pior — não ajuda.**

## A regra que ordena tudo: amostra

Toda pendência abaixo é uma decisão de "ligar ou não ligar X". Nenhuma dessas
decisões é tomável sem amostra suficiente, e a amostra é hoje o recurso escasso
do projeto: **109 operações fechadas em 12 meses / 7 símbolos**, com expectância
líquida −0,103 R e IC 95% cruzando zero (item 44, "PRIMEIRA MEDIÇÃO REAL").

Por isso a ordem não é por valor esperado da feature — é por **o que destrava o
que**. Um bloco só começa quando o anterior fecha.

---

## Bloco 0 — a janela de ALTA (RODADA — critério revisado, ver itens 48 e 88)

**Rodar `backtest.yml` com `from: 2024-07-27`, `to: 2025-07-27`, a mesma carteira
de 20 símbolos, `trial_label: bull-baseline`.** Zero código: só duas datas
diferentes no `workflow_dispatch`.

**Resultado (2026-07-30, detalhe em `docs/known-risks.md` item 48)**:
+0,294 R líquido, CONCLUSIVO (288 operações) — a primeira janela do projeto a
fechar assim. Não bateu exatamente com nenhum dos três desfechos do critério
original abaixo: os dois lados (BUY e SELL) vieram positivos (derruba o
cenário "puramente direcional"), mas a janela de baixa continua líquida
negativa (ainda que inconclusiva), então "positivo nas duas janelas" também
não se sustentou ao pé da letra.

**Critério revisado (item 88, 2026-08-15)**: BUY e SELL viraram hipóteses
separadas em vez de par único — BUY aceito como regime-dependente, SELL como
candidato a edge genuíno que só desbloqueia o Bloco 1 se confirmado numa
próxima medição em janela nova, sob IC corrigido por família (item 89). Ver
item 88 para o raciocínio completo.

> **ENCERRADO pelo item 133 (2026-08-27).** A confirmação que o critério
> acima pedia foi feita e **falhou**: o único holdout SELL genuinamente fora
> da amostra e pré-registrado deu n=150, +0,078R, IC cruzando zero
> (`allowedside-holdout-sell-only`); os 4 IC "conclusivos" da família são a
> MESMA janela remedida (93-99,5% de sobreposição) e 13 dos 14 registros são
> fatias `seed`, não runs independentes; e 0 de 14 sobrevivem ao Bonferroni
> da própria família. O achado direcional robusto do ledger é **"BUY perde
> −0,344R"**, não "SELL ganha". SELL-only **não vai a produção** e não
> desbloqueia o Bloco 1.
>
> **O alvo declarado do projeto mudou junto** (item 133): não é mais provar
> edge — é **estreitar o IC**. Provar o edge medido (+0,026R) exigiria ~70
> anos; estreitar a meia-largura para ±0,15R leva ~1 ano e para ±0,10R ~2,4
> anos. `run-backtest` passa a imprimir "PODER DE DESCARTE" em todo run, e
> `tradesForCIHalfWidth` (`src/lib/tradeMetrics.js`) dá o n necessário. A
> pergunta que o projeto responde daqui pra frente é *"que tamanho de
> vantagem esta amostra já descarta?"* — sempre respondível — no lugar de
> *"quando sai o conclusivo?"*, que depende de um edge que pode não existir.

**Linha SELL-only — retomada via símbolos novos (2026-08-16, item 95)**:
a pausa do item 88 (nenhuma janela de calendário nem símbolo genuinamente
novo disponível) foi contornada pelo caminho (b) que o próprio item 88
já previa — expandir a carteira de símbolos além de LTC/DOGE. Rodado com
8 símbolos (`LTCUSDT,DOGEUSDT,TRXUSDT,ATOMUSDT,ETCUSDT,UNIUSDT,ICPUSDT,
FILUSDT`), mas review externa (Codex, PR #198) achou que LTC/DOGE
reusavam janela quase idêntica à já medida no item 74 — o número válido
é só os 6 símbolos genuinamente novos (n=50, +0,387R líquida, IC não
corrigido não cruza zero — o resultado individual mais forte já medido
na família), mas o IC volta a cruzar zero depois da correção por família
(N=14 hoje) — **não desbloqueia o Bloco 1**. Segue
em aberto: expandir a carteira ainda mais (sem bloqueio de calendário,
mas conferindo antes que o novo símbolo×janela não reusa nada já
registrado) ou
esperar 2027-08-10. Detalhe completo: item 95 (e item 88 para o critério
original).

### A pergunta que só isto responde

O baseline de 12 meses já rodou e mediu −0,076 R líquido / −0,031 R bruto em 344
operações. Mas a janela inteira foi de **queda** (BTC −37%, ETH −52%, SOL −61% —
item 46.1), e nesse regime "comprar perde, vender ganha" é o que qualquer sistema
produziria. A pergunta em aberto é binária:

> **O motor tem vantagem, ou apenas seguiu o mercado?**

Uma janela de alta, mesma carteira e mesma duração, separa as duas. 2024-07 →
2025-07 é o período imediatamente anterior ao já medido (o BTC sai de ~60k e
chega aos 118k que abrem a janela atual), com todos os 20 símbolos já listados —
mesma carteira, sem viés de sobrevivência.

**Critério escrito ANTES do número** (a disciplina de sempre):

- Se BUY vier positivo e SELL negativo, espelhando o que medimos — o sistema é
  **direcional puro, sem vantagem**: ele ganha do lado que o mercado favorece.
  Isso encerra a linha de otimização de estratégia.
- Se a expectância líquida for positiva nas DUAS janelas, aí sim existe algo
  independente de regime, e vale continuar.
- Se vier negativa nas duas, a resposta também está dada.

Nenhum flag deve ser ligado antes disto. Ligar filtro para consertar um número
contaminado por regime é otimizar ruído com passos extras.

### Histórico: o gate de amostra (CONCLUÍDO)

O que ocupava este bloco era rodar 12 meses × 20 símbolos para sair de 109
operações. Feito — 344 operações, run 30278687522. Fica registrado o raciocínio
porque ele continua valendo para qualquer run futuro.

**A carteira de 20 símbolos, por extenso** (nunca tinha sido listada por
extenso neste doc — só citada por contagem; recuperada em 2026-08-12 do log
real do run 30278687522, seção "DE ONDE VEM O RESULTADO — por símbolo"):
`BTCUSDT, ETHUSDT, BNBUSDT, ADAUSDT, XRPUSDT, SOLUSDT, AVAXUSDT, LINKUSDT,
DOTUSDT, ARBUSDT, OPUSDT, SUIUSDT, NEARUSDT, AAVEUSDT, ONDOUSDT, FETUSDT,
PENDLEUSDT, ZROUSDT, DYDXUSDT, PAXGUSDT`. Relevante para qualquer teste
futuro que dependa de dado "genuinamente não examinado" (item 73) — símbolo
fora desta lista (e fora do default de 7 do `backtest.yml`) nunca entrou em
nenhum backtest deste projeto.

### Por que ampliar em ATIVOS e não em anos

A primeira ideia foi janela de 4 anos. Foi **descartada a pedido do usuário, com
razão**: 2022 (Luna, FTX, bear) e 2026 são regimes estruturalmente diferentes, e
três dos sete ativos originais nem existiam em 2022 — não seria a mesma carteira
em períodos diferentes. Agregar isso num único número de expectância seria média
de mercados incompatíveis.

Mas aceitar amostra insuficiente também não resolve: a 109 operações,
`sd(R) ≈ 1,1` e erro-padrão 0,107, **um ano só enxerga vantagem de ~0,3 R ou
maior**, e o medido é −0,06 R. Um ano não distingue "levemente negativo" de
"levemente positivo", que é exatamente onde estamos.

Ampliar em ativos resolve os dois: ~20 símbolos nos mesmos 12 meses recentes
dão ~300 operações **no mesmo regime**.

**Ressalva que não pode ser esquecida ao ler o resultado**: altcoins são
fortemente correlacionadas com BTC, então 20 símbolos **não são 20 amostras
independentes** — a amostra efetiva é menor que a nominal. PAXGUSDT (ouro
tokenizado) está na carteira justamente por ser o único de correlação baixa.
O `bySymbol` do diagnóstico é o que expõe concentração.

Nada dos blocos seguintes deve começar antes disto. E o resultado pode encerrar
vários deles de uma vez: se a base não tem vantagem com amostra real, calibrar
filtro em cima dela é otimizar ruído.

### Limite de performance conhecido (medido, não estimado)

O replay é **superlinear no tamanho da janela**, e o gargalo está no backend
fake em memória, não no motor: `fakeBackend.filter`
(`src/lib/__fixtures__/fakeBackend.js`) materializa e **ordena a coleção
inteira** a cada chamada, e `scanner.js` a chama por ativo a cada passo sobre um
store de `SignalEvent` que só cresce durante o replay. Medido:

| Store de SignalEvent | custo por `filter()` |
|---|---|
| 1.000 | 0,39 ms |
| 5.000 | 1,68 ms |
| 20.000 | 6,72 ms |
| 50.000 | 17,04 ms |

Consequência real: o run de 4 anos × 7 símbolos rodou **5h25min sem terminar** e
bateu o `timeout-minutes: 350`
([run 30218382227](https://github.com/mateusraony/Sentinel-Signals/actions/runs/30218382227)).

**Não corrigido de propósito.** 12 meses × 20 símbolos cabe no timeout, e o
`fakeBackend` é compartilhado com `scannerStateMachine.test.js` — mexer nele
para ganhar tempo num run que já cabe seria risco sem necessidade demonstrada.
Se algum dia uma janela mais longa voltar à mesa, **é aqui que se mexe**: índice
secundário por `asset_id`, que é o campo de toda consulta quente.
`sliceClosedAsOf` já foi convertido para busca binária (era varredura linear de
trás para frente) — ajuda, mas não era o termo dominante.

---

## Bloco 0.1 — auditoria externa: VERIFICADO (fechado em 2026-07-29)

As três afirmações do documento externo bateram no número até a terceira casa,
mas o critério escrito antes reprova duas — detalhe completo no item **45.9**:

| Afirmação | σ medido | Veredito |
|---|---|---|
| BUY Tier 3 = −0,414 R | −5,35 | passa o limiar (2,64), mas o rótulo "Tier 3" é enganoso: T3 é 87,5% da amostra, então "BUY T3" ≈ "BUY" |
| SELL isolado positivo | +2,17 | **reprova** — e a vantagem está concentrada num único trimestre |
| `correction_warning` = −0,709 R | −8,52 | passa, mas é **inutilizável**: o aviso chega DEPOIS da entrada em 82 de 82 casos |

E o achado que sobrevive a tudo isso é de regime, não de motor: a janela inteira
foi um bear market (item 46.1), o que explica BUY × SELL sem defeito nenhum e
manda a decisão para o Bloco 0 acima.

**Diagnóstico do item residual — RODADO e RESOLVIDO (item 75,
2026-08-12).** A cascata SMC continua **código morto na prática** — 78
eventos de estrutura → 0 operações (BTCUSDT, ~19,5 meses, mesma medição
do item 45.1, agora com instrumentação corrigida). Mas a hipótese do item
45.2 (tensão geométrica entre gatilho e zona) foi **refutada como causa
principal**: `ote_zone_unfavorable` explica só 3-5% das rejeições. A causa
dominante (93%) é `no_trigger` — o próprio gatilho de 5m (evento pontual,
`swingLen=10`) quase nunca dispara dentro da janela de retry de 4h.
Consertar isso (relaxar o gatilho, mudar de evento pontual pra estado,
etc.) seria mudança de comportamento real — e a cascata já tem expectância
negativa medida (item 56, −0,778R). **Depende do Bloco 0**: se o motor não
tiver vantagem em regime nenhum, consertar a cascata SMC é ampliar um
gerador de operações sem vantagem — segue sem ação até o Bloco 0 fechar.

---

## Bloco 1 — os quatro flags dormentes (o maior débito acumulado)

> **Recomendação do conselho de revisão (2026-08-10, detalhe em
> `docs/known-risks.md` item 73): não abrir este bloco agora.** A base
> (cascata RF nativa) não tem edge demonstrado após o item 71 não
> confirmar fora da amostra — testar filtros em cima de ruído reproduziria
> o mesmo padrão. Duas alternativas de maior valor: Bloco 4 (mudança
> estrutural) ou um teste pooled walk-forward único **com dado
> genuinamente não examinado** (símbolos novos e/ou janela prospectiva
> futura — os ~3 anos já disponíveis foram lidos 5-8 vezes, reusá-los não
> é confirmação, ver correção do Codex no item 73) em vez de mais ablação
> fragmentada. Decisão de como prosseguir segue com o usuário.
>
> **Ainda TRANCADO, mesmo motivo (2026-08-27/28, item 133 — corrigido no
> PR #263 após achado do Codex).** Uma versão anterior desta nota afirmava
> "FECHADO por resultado", citando o holdout `allowedside-holdout-sell-only`
> (n=150, +0,078R, IC [−0,115; +0,27]) como o "dado genuinamente não
> examinado" que chegou e falhou. **Errado — cronologia invertida**: esse
> holdout é do item 71 e já era conhecido quando o item 88 escreveu o
> critério de desbloqueio (o próprio texto do item 88 o cita como a
> evidência que MOTIVOU o critério); sua janela é uma das que o item 88
> explicitamente exclui de contar como medição nova. Não houve "dado que
> chegou" — não existe até hoje nenhuma medição que qualifique como resposta
> ao critério. O conselho do item 133 reforçou a mesma conclusão por outro
> ângulo (0 dos 14 trials SELL-only sobrevivem ao Bonferroni por família),
> mas isso não substitui o teste específico que o item 88 exige. **Segue
> trancado por falta de dado que qualifique**, não por um resultado negativo
> novo. Não reabrir sem amostra genuinamente nova (símbolos nunca usados
> e/ou janela prospectiva futura, ~2027-08-10) — reusar os ~3 anos já
> disponíveis não é confirmação, é o mesmo erro que o item 73 já apontou.

Fases 2, 3 e 4 construíram quatro mecanismos completos, testados e documentados.
**Nenhum deles jamais foi medido.** Os quatro seguem `false` nos três arquivos de
config, e cada item termina com "não ativar sem comparar backtest antes":

| Flag | Item | O que faz |
|---|---|---|
| `retestEnabled` | 40 | Espera o preço retestar o nível rompido antes de entrar |
| `displacementEnabled` | 41 | Exige candle de deslocamento na confirmação 5m (só SMC) |
| `smcTierEnabled` | 42 | Estende tier/ADX/Choppiness à cascata SMC |
| `smcObFvgEnabled` | 43 | Order Block / FVG como componentes de score (peso 0) |

**Tentativa real de medir 3 dos 4 — travou em timeout, não em resultado
(item 113, 2026-08-20).** `displacementEnabled`/`smcTierEnabled`/
`smcObFvgEnabled` tocam a cascata SMC 1h→5m, que sozinha já estoura o
timeout do `backtest.yml` com 20 símbolos/12 meses (mesmo problema de
performance do Bloco 0 — replay superlinear, ver "Limite de performance
conhecido" abaixo). As 4 tentativas de rodar esses flags nessa carteira
**nunca terminaram** — não é "testado e sem efeito", é "não deu pra
testar". Bloco continua igualmente bloqueado, mas por um motivo técnico
adicional além da recomendação do conselho acima: uma janela/carteira
menor seria necessária só pra esses 3 flags específicos.

**Outros mecanismos de entrada, fora dos 4 originais, testados e
fechados desde então** (não promovidos, nenhum reabre o Bloco):
`rsiOnlyGateEnabled` (RSI sozinho no lugar do score ponderado, item 111)
e `candlePatternEnabled` (padrão de vela na cascata RF, item 58) — os
dois medidos, negativos/não-significativos, não ativados. `timeStopBarsOverride`
(24 barras, item 109) — testado, negativo, não ativado. Nenhum destes é
um dos 4 flags formais da tabela acima; registrados aqui só pra não
serem re-testados do zero.

### Como testar — e como NÃO testar

**Ablação, um de cada vez, declarada antes.** Nunca varredura das 16
combinações. A aritmética: com `sd(R) ≈ 1,1`, um filtro que corte a amostra de
400 para ~200 dá erro-padrão ~0,079. O **máximo de 16 tentativas inúteis** é
esperado em ~+0,14 R só por sorte; o máximo de **4** tentativas, em ~+0,08 R.

Consequência prática a registrar antes de rodar: uma ablação que mostre melhora
**abaixo de ~+0,10 R não é evidência**, é o valor que o acaso entrega quando se
testa quatro coisas. Esse limiar sobe se mais configurações forem testadas.

O item 43 tem um **segundo estágio** separado: ligar o flag com pesos em 0 dá
medição com score byte-idêntico; dar peso aos componentes é decisão própria,
posterior, e mexe em score já consumido pelos limiares de arbitragem da Fase 1.

---

## Bloco 2 — geometria de saída (parcialmente atacada)

Os quatro flags do Bloco 1 são todos **filtros de entrada**. O déficit medido é
de **payoff**: 41,3% de acerto com razão ganho/perda 1,22, quando 1,42 seria o
empate.

### Runner do TP1 — FEITO e medido (item 46)

Deixou de ser hipótese. Sobre as 344 operações, o runner custou **−0,040 R/op
(−13,9 R)**, e fechar 100% no TP1 teria sido melhor em **95 das 121** que o
atingiram. `pineConfig.runnerEnabled` existe (default `true` = comportamento de
sempre) e o diagnóstico imprime a atribuição em qualquer relatório, sem rodar
backtest.

**Não virou default** porque a medição é de um regime só — a mesma crítica que
derrubou a proposta de desligar as compras, aplicada ao próprio achado. A
decisão de ligar depende do Bloco 0.

**E não salva a estratégia**: mesmo eliminando o runner inteiro, o bruto vai a
+0,009 R contra 0,045 R de custo.

### Proteção de stop pré-TP1 — breakeven testado e descartado; TRAILING promovido a produção (item 53/54/55/132)

Achado de 2026-08-01: das 96 operações que terminaram em `STOP_HIT` num
backtest real (12 meses/7 símbolos), 61 (52% do total) nunca tiveram TP1
batido — e 98,4% dessas 61 chegaram a ficar positivas (MFE médio +0,578R)
antes de erodir de volta ao `initial_stop` original, sem NENHUMA proteção
intermediária (`advanceTrailingStop` só roda pós-TP1). `pineConfig.
preTp1StopProtectionEnabled` (default `false`) avança o stop pra breakeven
(nunca além) quando o preço se move a favor por `preTp1StopProtectionAtrMult
× ATR` (default 1.0×) — threshold generoso de propósito, pesquisa de
comunidade documenta whipsaw quando o breakeven é prematuro/apertado demais.

**A/B rodado (2026-08-01)**: 116 operações sem a proteção vs. 129 com —
expectância estatisticamente igual (-0,0452R vs -0,0446R, ambas
inconclusivas), mas `maxDrawdownPct` piorou (111,73% → 137,76%) e 36% das
81 operações em que o gate disparou teriam batido TP1 mesmo sem ele
(cortadas cedo pela sacudida que a pesquisa do item 53 já alertava).
**Mantido `preTp1StopProtectionEnabled: false` por padrão (na época)** — o
modo BREAKEVEN medido acima não mostrou ganho e mostrou um custo real. Ver
`docs/known-risks.md` item 55.

**Atualização 2026-08-26 (item 132):** o mesmo bloco pré-TP1 ganhou um
segundo modo — TRAILING contínuo, ancorado no extremo favorável em vez de
saltar uma vez pra breakeven — e o resultado foi o oposto do breakeven:
mesma expectância dentro do ruído, mas drawdown pela METADE (12,66% →
6,40%), não pior. `preTp1StopProtectionEnabled` (interruptor mestre) e
`preTp1TrailEnabled` (escolhe o modo) estão **LIGADOS por padrão** desde
então, config `start 1,0×ATR / trail 2,0×ATR`. Decisão do usuário, não
consequência automática da medição — ver `docs/known-risks.md` item 132
pra decomposição completa.

### `tp1R`/`tp2R`/`trailAtrMult` — TESTADO e FECHADO (2026-08-21/22, itens 114-118)

**Atualização (Codex review, PR #231): esta seção estava desatualizada** —
dizia "continua não testado" depois que as 3 rodadas abaixo já tinham
rodado, risco real de repetir o trabalho numa sessão futura. Corrigido.

TP2 era atingido em 18 de 344 (5,2%) nesta medição anterior. As 3 rodadas
pré-registradas (item 114), uma variável por vez contra o mesmo baseline
(7 símbolos, 12 meses, `disableTp2CapEnabled`/`tp1R`/`trailAtrMult`),
mediram:

- **TP2 sintético** (item 115): descoberto que `tp2R` não existe no Pine
  real do usuário (item 114) — é `tp1R × 2` hardcoded, sem contrapartida
  na estratégia real (o runner real só tem trailing, sem 2º alvo fixo).
  Testado remover o cap via `disableTp2CapEnabled` — ponto estimado
  melhora (+0,015R), contrafactual pareado por operação não significativo
  (p=0,688, `clusterSignFlipTest`). **Não promovido.**
- **`tp1R`** (item 116): `tp1R=1.0` deu ZERO operações — não é resultado
  sobre o parâmetro, é o gate `minRR` (default 1,2) travando toda entrada
  matematicamente (`rr1 == tp1R` no modelo atual, `opExitRules.js`) — os
  dois estão acoplados, testar um sem o outro não isola nada. `tp1R=2.0`
  (96 ops): ponto estimado melhora (+0,032R), não significativo (p=0,513).
  **Não promovido.**
- **`trailAtrMult`** (item 118): `2.5`/`3.0` vs. `2.0` — ponto estimado
  praticamente parado (±0,003R), mas o contrafactual pareado revela um
  mecanismo real que se cancela (maioria perde um pouco mais, minoria rara
  ganha muito mais no TP2). Não significativo (p=0,866/0,949 — os mais
  próximos de ruído puro já medidos neste projeto). **Não promovido.**

**Nenhum dos 3 parâmetros de saída mostrou efeito estatisticamente
detectável.** Consistente com o item 109 (poder estatístico insuficiente
pra concluir qualquer coisa com ~100 operações). `tp1R`/`trailAtrMult`
permanecem em produção nos valores originais (1,5R/2,0×). Não reabrir sem
amostra genuinamente maior (mesma régua do resto do projeto) — ver
`docs/known-risks.md` itens 114-118 para o detalhe completo de cada
rodada, incluindo o achado do acoplamento `tp1R`×`minRR` (item 116) e a
descoberta de que `tp2R` não é um parâmetro real do Pine (item 114).

> **Atualização 2026-08-24 (item 128): `disableTp2CapEnabled` ATIVADO EM
> PRODUÇÃO, por fidelidade ao Pine real — mesmo raciocínio do
> `skip15mConfirmationEnabled` (item 121).** Não estatístico (item 115:
> +0,015R, não significativo) — decisão de produto, porque o Pine real do
> usuário não tem TP2 fixo, só trailing pós-TP1. Verificado antes: nenhum
> dos outros 3 flags dormentes do Bloco 1 acima tem base de paridade
> comparável (retest/displacement/tier não existem no Pine real; OB/FVG
> tem base parcial mas exige escolha de peso com blast radius em produção,
> não ativado). Toggle em `Settings.jsx`, mesmo padrão do item 121.
> Detalhe: item 128.

### PR-1 (item 47.2): dados limpos + telemetria nova, sem mexer em sinal

Avaliação de uma proposta externa de reforma (2026-07-29, detalhe completo em
`docs/known-risks.md` item 47.2) separou o que já existia, o que conflitava
com uma decisão já pesquisada (fonte Futures no backtest — mesmo bloqueio 451
do cron, confirmado desta vez para o `backtest.yml` também) e o que era gap
real de baixo risco: **implementado** — MFE/MAE por operação, funding
ponderado pela fração pós-TP1 (diferente do "pipeline de funding histórico"
do Bloco 3 — aqui é só notional, não taxa real), warm-up opcional
(`--evaluation-from`/`--evaluation-to`), expiração de sinal logada (RF+SMC),
bug do contexto macro morto (`tf_1d/4h/1h_direction` nunca chegava na
`TradeOperation`), concentração top-N no diagnóstico, `reproducibility` no
relatório (commit/config hash). **Candidatos pra rodadas futuras, cada um com
seu próprio A/B e sem entrar no Bloco 0**: resolução de stop/TP no timeframe
de EXECUÇÃO (15m/5m) em vez do de sinal (4h/1h) — o achado tecnicamente mais
sério, toca os invariantes P0; entrada causal 15m ("Fresh RF Flip" — hoje é
decisão deliberada, não bug); separar tier (volatilidade) de regime
(permissão de entrada); runner default `true→false` + Shadow Runner
(rastreamento virtual pós-TP1, mecanismo de validação contínua pro Bloco 2).

---

## Bloco 3 — o que a Fase 5 adiou explicitamente

Registrado em "Fora de escopo, com justificativa" do item 44:

- **Janela histórica longa (4 anos), lida POR TRIMESTRE.** Desceu do Bloco 0
  para cá quando a amostra passou a vir de ativos em vez de anos. Responde uma
  pergunta **diferente** da do Bloco 0 — não "existe vantagem hoje?", mas "isso
  já funcionou em algum regime, e em qual?". Só faz sentido lida trimestre a
  trimestre (`byPeriod`), nunca agregada num número só, pelo mesmo motivo que a
  tirou do gate. Exige antes o índice por `asset_id` no `fakeBackend`
  (ver Bloco 0, limite de performance).
- **Walk-forward / separação treino-validação-holdout.** Adiado por falta de
  amostra, com a tabela de poder estatístico como justificativa. Se o Bloco 0
  entregar ~400 operações, isso passa a ter material — mas continua marginal:
  janelas de 6/2/2 meses dariam ~50 operações por validação.
- **Pipeline de funding histórico.** Foi classificado como custo de segunda
  ordem (~5% da taxa) e **a medição refutou isso**: funding é 58-61% do custo
  real, porque a cascata segura posição ~6 dias. A constante atual (1 bp/8h) é
  a taxa-base da Binance e pode estar longe do funding real de cada período.
  Revisitar só se uma estratégia sobreviver ao Bloco 0.
- **Deflated Sharpe / PBO / CSCV.** Mecanicamente inaplicáveis nesta escala.

---

## Bloco 4 — Fase 1 IMPLEMENTADA, TESTADA e A/B FECHADO (2026-08-12)

**Cascata 1D / operações independentes por timeframe** (item 37). Fase 1
(escopo reduzido: só as 2 cascatas que já existiam, `4h_15m` e `1h_5m`,
rodando como operações independentes no mesmo ativo — sem cascata 1D, sem
gatilho de "continuidade" cross-timeframe) **implementada e mergeada**
(infraestrutura PR #164, wiring no `scanner.js` PR #165) atrás de
`pineConfig.hierarchicalCascadesEnabled` (backtest-only, default `false`).

**A/B real rodado e registrado (PR #166)**: os 2 runs ficaram
individualmente inconclusivos, sem evidência de ganho na expectância
combinada. Achado mecânico real: o funil confirmou que o mecanismo
funciona (rejeições por slot ocupado da cascata `1h_5m` caíram de 4.704
para 30), mas o volume de operações cresceu pouco porque o gargalo real
dessa cascata é o próprio gatilho SMC 5m, não a disputa de slot.
**Recomendação: não ligar em produção com este dado.** Detalhe completo em
`docs/known-risks.md` item 37.

Fase 2 (cascata 1D nova + gatilho de "continuidade" cross-timeframe) segue
**fora de escopo, não iniciada** — o especialista de trading do conselho já
alertou que um gatilho de promoção cross-timeframe repetiria o mecanismo
que já piorou expectância uma vez (`rf1hCondEnabled`, item 56). Não há
justificativa nova para reabrir isso com o resultado acima.

---

## Bloco 5 — dívidas independentes do gate (podem andar a qualquer momento)

- **Padrão-ouro de paridade Pine**: o CSV oficial do TradingView
  (`docs/claude/golden-tv-export.md`) nunca foi fornecido — exige plano pago do
  usuário. Sem ele, a paridade é validada por consistência interna e por 4
  barras transcritas à mão (`tvSpotCheck.test.js`).
- **`check5mSmcConfirmation` sem teste dedicado — FECHADO.** Reavaliado
  2026-08-13: `.claude/rules/testing.md` já documenta cobertura extensa via
  `persistScanResults`/`scannerStateMachine.test.js` (todos os motivos de
  rejeição/retry/expiração já testados) e marca o item como fechado desde
  2026-08-04 — esta linha aqui estava desatualizada. A função nunca é
  exportada/testada isolada, só via a cascata inteira — decisão aceita, não
  reabrir sem motivo novo. Ver também: a função só serve à cascata `1h_5m`
  independente, hoje código morto na prática (item 75) e fora do caminho
  recomendado (SMC vira score, item 77) — investir em cobertura NOVA dela
  não teria valor.
- **`exit_ambiguous` — volume de BACKTEST já medido, produção ao vivo tem
  card no painel agora (com ressalva de janela).** Reavaliado 2026-08-13: o
  volume em backtest já tinha sido medido (item 36, adendo 2026-08-12:
  19/2.417 operações, 0,79%, 17 relatórios reais) — só o volume EM PRODUÇÃO
  AO VIVO seguia sem observação direta (o agente não tem leitura do
  Firestore de produção, bloqueada pelo classificador de segurança do
  ambiente mesmo com autorização explícita, item 67). Implementado: card de
  estatística em `TradeHistory.jsx` (mesmo padrão de `summarizeOps`/
  `SummaryCard` já usado em `MonthlyReport.jsx`) mostrando contagem/
  porcentagem direto do painel. **Ressalva (achado do Codex no PR #180):**
  a tela já busca só as 200 operações mais recentes
  (`TradeOperation.list('-created_date', 200)`, mesmo teto que toda
  estatística da tela usa) — se a produção acumular mais de 200 operações
  fechadas, o card reflete só a janela mais recente, não o histórico
  completo. Rotulado explicitamente na UI (tooltip); decisão de investir na
  reconstrução por timeframe menor segue condicionada a esse número, dentro
  dessa ressalva de janela.
- **`npm run typecheck` fora do CI — 790→0 erros corrigidos (2026-08-13).**
  A doc antiga dizia "~80 erros" — o real era 790 (a doc nunca tinha sido
  reconferida contra o código). Todos corrigidos: exclusão de arquivos de
  teste do escopo de checagem (não escondia bug real — nenhum arquivo de
  produção importa teste), padrão `forwardRef` do shadcn/ui corrigido na
  raiz (~10 wrappers), `@types/node`/`vite/client` adicionados, e o resto
  (JSDoc de config/API reais em `backtestEngine.js`, `signalArbitration.js`,
  `tradeMetrics.js`, `entities.js`, etc.) anotado um por um. `npm test`/
  `lint`/`build` continuam verdes. **Segue fora do CI** — ligar como gate
  obrigatório é decisão separada, não tomada aqui.
- **Bundle principal acima de 500 kB — reduzido de 2.525 kB para 410 kB
  (2026-08-13).** Nenhum `React.lazy`/code-splitting por rota existia —
  as 12 páginas caíam todas no mesmo chunk. Implementado: `React.lazy` +
  `Suspense` em `App.jsx` (cada página vira seu próprio chunk), `import()`
  dinâmico do `jspdf` em `MonthlyReport.jsx` (só a exportação precisa
  dele), e `manualChunks` isolando `recharts`/`firebase` do chunk
  principal em `vite.config.js`. Esses dois últimos continuam grandes
  como chunks PRÓPRIOS (>500kB cada) — esperado e aceito: são vendor libs
  legítimas que quase nunca mudam entre deploys, cacheiam bem
  separadamente; o que importava era tirá-las do chunk que carrega em
  TODA página. `date-fns`/`framer-motion`/`@hello-pangea/dnd` removidos
  do `package.json` — sem nenhum import em `src/`, dependências mortas.

- **Auditoria em cadeia + conselho sobre o próximo passo real (item 186,
  2026-09-22).** Documento de referência novo: `docs/claude/
  trading-chain-audit.md` (mapa dados→...→experimentos, arquivo:linha).
  Conselho confirmou: não reabrir Bloco 1, não ampliar carteira de
  símbolos (refutado com dado, item 110). Duas pendências de baixo custo,
  sem gate de amostra: (a) ~~consumir `market_source` (já instrumentado,
  item 178) numa quebra Spot×Futures em pelo menos um relatório
  agregado~~ **FEITO (item 187, 2026-09-22)** — card "Confiança ao Vivo"
  agora mostra a quebra; (b) ~~reanálise fria de relatórios já existentes
  (itens 104/105/110/111) sob correção de família Bonferroni unificada~~
  **JÁ ESTAVA FEITA (item 188, 2026-09-22)** — itens 104/112/113 (2026-08)
  já tinham aplicado `clusterSignFlipTest`/Bonferroni por família a essas
  mesmas hipóteses, um mês antes do item 186 recomendar refazer; nenhum
  backtest novo foi necessário.

- **Raio-X de UI/UX + 3 críticos corrigidos (item 193, 2026-09-23).**
  Auditoria completa somente leitura (Artifact: https://claude.ai/artifact/
  TMJxxVWhyQxLw9QXMR8YZF); os 3 achados críticos (tela branca no erro de
  auth, cards de performance do Dashboard com amostras divergentes, PnL
  somado de 2 formas sem aviso, erro de rede indistinguível de "vazio" em
  8 páginas) foram corrigidos na sequência, a pedido do usuário. **Pendente:
  todo o resto do backlog** (15 achados de Alta prioridade, 17 de Média,
  reorganização do Dashboard) — status detalhado e atualizado em
  `docs/claude/ui-audit-criticos.md`.
  **Addendum (item 194, 2026-09-24):** revisão cética pós-merge achou 3
  bugs reais que as correções acima tinham introduzido/exposto uma camada
  abaixo (Trades.jsx reintroduzindo o próprio C-3, badge divergente em
  PerformanceMetricsBar, rótulo do C-2b quebrando o grid) — todos
  corrigidos, com teste de regressão pro mais sério. Backlog do Raio-X em
  si (Alta/Média) continua igual, nada novo tocado.
  **Addendum 2 (item 195, 2026-09-24):** 3ª revisão cética confirmou que os
  3 fixes do item 194 estão corretos, mas achou 1 problema adjacente
  (recentSignals silencioso em Trades.jsx, mesma classe do C-3 mas numa
  query secundária fora do escopo original) — corrigido, com teste de
  regressão. **Pendência nova registrada:** o mesmo padrão pode existir em
  queries secundárias de outras páginas do C-3, não auditado
  sistematicamente ainda.
  **Addendum 3 (item 196, 2026-09-24):** varredura sistemática das outras 7
  páginas confirmou a pendência acima — mesmo padrão em Dashboard.jsx (3
  queries), Assets.jsx (2 filtros + painel de detalhe), Backtest.jsx (1) e
  Verification.jsx (2 achados adicionais, incluindo `SignalChecklist`
  afirmando "ENTRADA LIBERADA" falsa quando `tradeOps` não pôde ser
  confirmado — o achado mais grave de toda a série 193-196, único
  componente que emite veredito operacional afirmativo). Todos corrigidos
  na mesma rodada (pedido explícito do usuário — "corrige tudo agora"),
  com teste de regressão pros dois mais graves. TradeHistory.jsx/
  Alerts.jsx/Logs.jsx confirmadas limpas. Detalhe completo por página em
  `docs/known-risks.md` item 196.

---

## Bloco 6 — teste agendado no tempo (não dá para adiantar)

- **A partir de 2028-10-17 (UTC): rodar a regra diária em tempo novo** (`docs/known-risks.md`
  item 274).
  - Actions → "Tendência diária EMA + Supertrend — tempo novo (Sentinel Signals)", sem
    campos. O workflow recusa antes dessa data.
  - Responde se a regra de compra dos itens 271/272 continua valendo em dias nunca vistos
    e se a venda espelhada funciona.
  - Os dois pré-registros estão congelados desde 2026-10-16. Não mexer neles.

---

## Fora de escopo permanente (não são pendências)

Não reabrir sem pedido explícito — cada um tem decisão registrada:

- **Futures, funding rate, open interest, basis, liquidações** — 451 de
  datacenter US, sem workaround gratuito (item 4).
- **Execução real, paper trading, shadow mode, kill switch, reconciliação** —
  `.claude/rules/trading-safety.md`, trading é virtual por política.
- **Cloud Functions / Blaze**, **Vercel/Netlify**, **Base44** — `CLAUDE.md`.
- **Timeframe de confirmação adaptativo** — rejeitado na Fase 3 por ausência de
  precedente e riscos concretos encontrados na pesquisa (item 42).
- **Strategy Reviewer** — pausado de propósito.
