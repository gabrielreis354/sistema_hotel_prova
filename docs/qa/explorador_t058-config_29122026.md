# QA explorador — Configurações do PMS (T-05.8)
**Branch:** feature/t058-config-fnrh (b200ac0) · **Tela(s):** `/config/hotel`, `/config/usuarios`, `/config/fnrh`, `/quartos`, `/quartos/categorias`, `/` · **Data:** 29/12/2026 · **Papéis usados:** ADMIN, recepção, garçom
**Viewports:** 1366×768, 375×812 e 683×384 (equivale a 200% de zoom) · **Achados no escopo:** 8 (🔴 0 · 🟡 3 · 🟢 5) · **Repassados:** 0

## Veredito
**APROVADO COM RESSALVAS.** Nenhum 🔴. Corrigir antes do merge: 🟡-1 (usuário cadastrado não consegue entrar). O 🟡-2 já existia antes desta branch.

O navegador do MCP não abriu: o Chromium que ele espera não está mais no disco. O teste foi feito com o Playwright que veio com o MCP e o `chromium_headless_shell-1234` já instalado. Nada foi instalado.

## Achados no escopo

### 🟡-1 [Entrada] E-mail diferencia maiúsculas: aceita repetido e impede o login
**Tipo:** defeito · **Onde:** `/config/usuarios/novo`, campo "E-mail (usado para entrar)"
**Passos (A):** 1. Cadastrar um garçom com o e-mail `Maria.Caixa@qa.test`. 2. Sair. 3. Entrar com `maria.caixa@qa.test` e a mesma senha.
**Passos (B):** 1. Com `recep1@aurora.example` já existente, cadastrar outro usuário com `RECEP1@aurora.example`.
**Esperado:** (A) entra; (B) "Já existe um usuário com este e-mail." (CA-05.8.a; unicidade do e-mail no hotel).
**Obtido:** (A) 401, "Credenciais inválidas."; só entra repetindo as maiúsculas. (B) 201, e a lista mostra os dois. Com a mesma caixa, a recusa funciona (409).
**Evidência:** `evidencias/t058-config_29122026/06_email_caixa.mjs` (caso A) e `usuarios_email_repetido.png` (os dois usuários na lista).
**Sugestão:** converter para minúsculas ao cadastrar, ao editar e no login. Só na tela de cadastro resolve A e B para usuários novos se o login também converter. A garantia definitiva é da API (auth e usuários).

### 🟡-2 [Rede] Quartos e categorias: exclusão confirmada sem rede sai sozinha depois
**Tipo:** defeito, anterior a esta branch (gravações de `features/rooms`) · **Onde:** `/quartos/:id/editar` e `/quartos/categorias/:id/editar`
**Passos:** 1. Abrir uma categoria sem quartos e clicar em "Excluir". 2. Ficar sem rede. 3. Clicar em "Confirmar exclusão". 4. Ir para o Hoje pelo menu. 5. A rede volta.
**Esperado:** erro "Sem resposta do servidor", como nas Configurações (DESIGN_PMS §5, ação irreversível; critério do time: erro com saída).
**Obtido:** o botão fica em "Excluindo…" sem aviso. Com a pessoa já em outra tela, o DELETE sai e a categoria some. O cadastro faz o mesmo: "Salvando…", e o POST sai depois. Nos quartos, a exclusão também saiu sozinha quando a rede voltou.
**Evidência:** `10_quarto_sem_rede.mjs`; `categoria_excluir_sem_rede.png` (botão parado em "Excluindo…").
**Sugestão:** o mesmo `networkMode: 'always'` e a mesma mensagem que as Configurações já usam (🟡-5 do red team).

### 🟡-3 [Tela] Nome comprido sem espaço esconde o "Editar" de todos os usuários
**Tipo:** defeito · **Onde:** `/config/usuarios`
**Passos:** 1. Cadastrar um usuário com nome de 200 letras sem espaço. 2. Ver a lista em 1366×768 e em 375×812.
**Esperado:** o texto quebra e não há rolagem lateral (critério do time).
**Obtido:** a página passa a rolar na horizontal (2.253 px de largura no celular) e as colunas Perfil, CPF e Ações saem da vista em todas as linhas. O nome do hotel tem limite de 200 caracteres; o do usuário não tem nenhum.
**Evidência:** `usuarios_nome_longo.png`, `usuarios_nome_longo_375.png`. Um nome comum comprido e um e-mail de 52 caracteres quebram certo (`usuarios_email_longo_375.png`), por isso o caso é raro.
**Sugestão:** quebrar também o nome, como o e-mail já faz, e limitar o tamanho no formulário.

### 🟢-1 [Domínio] Trocar o CEP para outra cidade mantém número e complemento antigos
**Tipo:** defeito · **Onde:** `/config/hotel`, "Buscar CEP"
**Passos:** 1. Endereço em São Paulo, número 300, complemento "Sala 5". 2. CEP `20040-020`, "Buscar CEP".
**Esperado:** número e complemento limpos, como já acontece com rua e bairro quando a cidade muda (🟢-1 do red team).
**Obtido:** "Praça Pio X, 300, Sala 5, Rio de Janeiro".
**Evidência:** `hotel_cep_outra_cidade.png`.
**Sugestão:** limpar os dois campos junto com rua e bairro.

### 🟢-2 [Entrada] Validade do Cadastur com ano de 5 dígitos dá erro sem dizer o campo
**Tipo:** defeito · **Onde:** `/config/hotel`, "Válido até"
**Passos:** 1. Preencher a validade com o ano 20270 (preenchido por script). 2. Salvar.
**Esperado:** erro no campo, com foco nele.
**Obtido:** a API recusa com 400 e a tela diz só "Algum dado não foi aceito. Confira os campos e salve de novo.", em um formulário com 18 campos.
**Evidência:** `03_hotel.mjs`.
**Sugestão:** conferir o ano no formulário.

### 🟢-3 [Domínio] Saída vazia deixa gravar entrada às 22:00
**Tipo:** dúvida de regra · **Onde:** `/config/hotel`, "Horários"
**Passos:** 1. Entrada 22:00, saída vazia. 2. Salvar.
**Obtido:** "Dados do hotel salvos". Sem saída cadastrada, vale 12:00 (decisão 3a da SPEC-12), ou seja, 10 horas de intervalo, contra o máximo de 3 do CA-12.s. A API também só confere quando os dois horários existem.
**Pergunta para o dono da regra:** conferir contra 12:00 ou avisar na tela que a saída vazia vale 12:00?
**Evidência:** `10_quarto_sem_rede.mjs`, última parte.

### 🟢-4 [Teclado] O foco se perde depois das ações
**Tipo:** defeito · **Onde:** "Salvar dados do hotel"; "Excluir" (usuários e quartos) e "Manter" (usuários); "Desligar envio", "Manter ligado", "Trocar credencial" e "Remover" (FNRH)
**Passos:** 1. Chegar ao botão com Tab. 2. Enter.
**Esperado:** foco sempre visível.
**Obtido:** o foco vai para o `<body>`. Nas confirmações, o Tab seguinte acha o botão certo, mas Esc não cancela (visto em usuários e em "Desligar envio"). Ao salvar o hotel pelo botão, o Tab seguinte sai do formulário.
**Evidência:** `11_foco.mjs`.
**Sugestão:** ao abrir a confirmação, focar o botão que mantém; ao fechar ou salvar, devolver o foco ao botão de origem.

### 🟢-5 [Tempo] SUSPEITA: duplo clique em "Salvar dados do hotel" enviou dois PUT
**Obtido:** aconteceu em 1 de 4 tentativas, com o mesmo dado e sem efeito visível. As outras 3 enviaram um só. Falta uma sequência que repita sempre. Usuário, credencial, FNRH, quarto e categoria enviaram um só pedido.
**Evidência:** `04_hotel_acoes.mjs`, passo "duplo clique".

## Melhorias de uso (🟢)
1. **Confirmar o que foi feito com o usuário.** Cadastrar, salvar e excluir voltam à lista sem mensagem; trocar só a senha não deixa sinal nenhum. Ganha o administrador, que hoje precisa procurar a linha ou refazer. Quartos tem o mesmo comportamento.
2. **Perguntar antes de descartar edição.** Trocar de aba ou usar o menu com o formulário alterado perde tudo sem aviso. O formulário do hotel tem 18 campos e as abas ficam logo acima dele.
3. **Mostrar "CPF: falta informar" no celular.** Em 375 px a coluna CPF some, e é ela que mostra quem deixa a ficha incompleta. O administrador teria de abrir usuário por usuário.

## Já conhecido (não conta)
- Sessão vencida ao salvar leva ao login sem explicação e perde o que foi digitado: `exploratorio_login-comanda-indicadores_22112026.md`, item 3.
- A tela conta as fichas incompletas, mas não mostra quais: lista prevista na T-12.4 B.

## Repassados a outro dev
Nenhum arquivo de repasse. O 🟡-1 tem parte na API de usuários e login, e o 🟡-2 é código anterior: a decidir com o Gabriel.

## Mapa de cobertura
| Eixo (§3) | Tentado? | Como | Resultado |
|---|---|---|---|
| Entrada, hotel | Sim | espaços, emoji, HTML, 200 e 201 letras; CNPJ inválido, com letras, sem máscara e zeros; sinal com vírgula, %, negativo, 101; CEP vazio, curto, inexistente, de outra cidade | 🟢-1; o resto certo |
| Horários | Sim | 3h exatas aceita; 3h01 recusa com foco; entrada antes da saída aceita; vazios | 🟢-3 |
| Cadastur | Sim | vencido, 30 dias (avisa), 31 dias (não avisa), sem data, ano de 5 dígitos | 🟢-2; CA-12.r certo |
| Entrada, usuários | Sim | vazio, e-mail inválido e repetido, CPF inválido, senha curta, HTML, nome de 200, recriar e-mail de excluído | 🟡-1, 🟡-3 |
| Próprio usuário | Sim | sem trocar perfil nem excluir, com o motivo; o nome novo aparece na barra | OK |
| FNRH, envio | Sim | agora, futuro, 2099, incompleta, passada, ano de 5 dígitos, desligar | OK |
| FNRH, credencial | Sim | vazia, dois-pontos, invisível, 501, trocar, remover com envio ligado, 502 | OK; a chave não volta à tela |
| FNRH, aviso no Hoje | Sim | check-in sem credencial e 15 minutos de espera: a ficha ficou suspensa | aviso só para o ADMIN; regravar a credencial tira da lista de suspensas |
| Tempo | Sim | duplo clique, Enter, F5, voltar, duas abas no mesmo hotel, editar usuário já excluído | 🟢-5; duas abas não se sobrescrevem |
| Rede | Sim | sem rede, 409, 500, 502, 503, resposta perdida depois de gravar, GET com falha | Configurações OK; 🟡-2 em quartos |
| Sessão e papéis | Sim | recepção e garçom: sem menu e desviados de `/config`, `/config/hotel`, `/config/usuarios`, `/config/usuarios/novo` e `/config/fnrh`; 401 ao salvar | OK |
| Tela | Sim | 1366, 375 e 200% | sem rolagem lateral, exceto 🟡-3; nenhum alvo de toque menor que 48 px nas Configurações |
| Teclado e leitura | Sim | ordem do Tab, foco, Esc, árvore de acessibilidade, aba atual anunciada | 🟢-4 |
| Quartos e categorias | Sim | abas, cadastrar, valor `1.234,56`, excluir, cancelar, 375 | regressão OK, fora o 🟡-2 |
| Hoje | Sim | fita por setas, detalhe, Esc, filtro, check-in, links do Atenção, 375 | OK; ocupação passou de 5 para 6 depois do check-in |

## Não foi possível testar
- Navegador completo e celular real: só o Chromium sem janela, em inglês (datas em mês/dia são do navegador, não da tela).
- Leitor de tela de verdade: só a árvore de acessibilidade.
- Usuário de outro hotel abrindo recurso deste: não havia conta de outro hotel indicada. Um id que não existe devolve "Usuário não encontrado".
- Ficha enviada, recusada ou concluída: não há simulador no ar. Ficha parada há mais de 24 horas: exigiria esperar.
- Editar quarto e categoria: só cadastro e exclusão. Resposta lenta nas gravações, movimento reduzido e tema escuro: não testados.

## Estado deixado no banco
- Check-in de Vinicius Lopes no quarto 201, com 1 ficha criada.
- A credencial da FNRH que existia foi substituída por uma fictícia. O envio ficou desligado, como estava.
- Usuários, quarto e categorias de teste foram excluídos pela tela. Nome do hotel, horários, Cadastur e CPF do administrador voltaram ao valor inicial.

## Comandos rodados pelo Bash
Leitura de docs e código com `cat`, `sed`, `grep`, `ls`, `find`, `git log`, `git diff --stat` e `git status`; `curl -sI http://127.0.0.1:5273`; `sleep` para esperar a ficha. Na pasta de evidências (fora do git), depois de `. ./env.sh`:
```
node 01_login.mjs
node 02_ver.mjs
node 03_hotel.mjs
node 04_hotel_acoes.mjs
node 05_usuarios.mjs
node 06_email_caixa.mjs
node 07_fnrh.mjs
node 08_ficha_quartos.mjs
node 09_regressao.mjs
node 10_quarto_sem_rede.mjs
node 11_foco.mjs
node 12_suspensa.mjs
node 12_suspensa.mjs restaurar
```
Os roteiros 03 e 05 foram ajustados e rodados de novo. O 04 parou por erro do próprio roteiro perto do fim; o passo de sessão vencida foi refeito no 09.

## Resolução (29/12/2026)
Corrigido no #270 e repetido no navegador, com e2e do roteiro 7/7.

| Achado | Situação |
|---|---|
| 🟡-1 | A tela grava o e-mail em minúsculas. Login, registro e acessos antigos dependem da API: repasse ao Gabriel |
| 🟡-2 | Cadastro, edição e exclusão de quarto e categoria falham na hora sem rede. "Liberar quarto" continua pausando, porque avisa na tela |
| 🟡-3 | Nome quebra na lista, no título, na exclusão e no aviso (`Notice` do `@hotel/ui`); limite de 200 caracteres |
| 🟢-1 | Número e complemento limpos quando a cidade muda |
| 🟢-2 | Ano com 5 dígitos recusado no campo (coberto por teste) |
| 🟢-3 | Decidido pelo Sirlande em 29/12: a regra das 3 horas conta das 12:00 quando a saída está vazia. Na tela, neste PR; na API, no PR de `fix/regra-3h-saida-vazia` |
| 🟢-4 | `useKeepFocus`: o foco vai para o botão que mantém e volta ao de origem; Esc cancela |
| 🟢-5 | Causa provável: resposta entre os dois cliques, com a tela ainda comparando com o valor antigo. Corrigido; um PUT só em 6 intervalos de clique |
| Melhorias 1 e 3 | Aviso ao cadastrar, salvar e excluir; "falta o CPF" no celular |
| Melhoria 2 | **Não feita:** perguntar antes de descartar a edição fica como pendência |
