# QA Red Team — telas da T-05.8 (hotel, usuários e FNRH)
**Branch:** feature/t058-config-fnrh (35f8015) · **Dev:** Sirlande · **Base:** feature/spec-10-identidade@28b6a77 · **Data:** 29/12/2026
**Arquivos auditados:** 51 (8 commits da T-05.8, mais 833394c e f342204)
**Achados no escopo:** 9 (🔴 0 · 🟡 6 · 🟢 3) · **Repassados:** 0 novos

## Veredito
**APROVADO COM RESSALVAS.** Nenhum achado 🔴. O 🟡-1 deve ser corrigido antes do merge: liga o envio ao governo em data diferente da que o administrador digitou.

## Achados no escopo

### 🟡-1 [FNRH] Data de início incompleta liga o envio na hora
**Onde:** `frontend/apps/pms/src/features/settings/components/ActivationSection.tsx:69` e `:72`; `fnrhRules.ts:52`
**Cenário:** o administrador digita 10/01/2027 em "Começar em", esquece a hora e clica em "Ligar envio". O `datetime-local` incompleto devolve `value = ''` (reproduzido no Chromium: `['', badInput: true]`). A tela lê como vazio, omite `starts_at`, e a API usa agora. Os check-ins de hoje já geram ficha. Não há confirmação ao ligar, e desligar não tira da fila o que entrou.
**Variante:** data passada, ou ano digitado pela metade, também é aceita e começa na hora. A tela passa a dizer "Vale para os check-ins feitos a partir de" uma data antiga, mas esses check-ins não geram ficha (CA-12.al).
**Regra violada:** SPEC-12 §5.3 (só entram os check-ins a partir do início escolhido).
**Correção sugerida:** ler `validity.badInput` do campo antes de enviar e recusar com "Complete o dia e a hora"; recusar início no passado.

### 🟡-2 [Dados do hotel] Data ou hora incompleta apaga o valor gravado, sem erro
**Onde:** `HotelForm.tsx:166`, `:174` e `:177`; `hotelRules.ts:39-41`
**Cenário:** saída gravada 11:00. A pessoa apaga só os minutos e salva. O campo devolve `''` (reproduzido no Chromium com um Backspace), o PUT manda `check_out_time: ''`, a API grava nulo e a tela diz "Dados do hotel salvos". A janela do check-in passa a usar 12:00, e a regra das 3 horas deixa de ser conferida. Na validade do Cadastur, a situação vira `MISSING` e o aviso some do painel Hoje.
**Correção sugerida:** a mesma checagem de `badInput` nos três campos, com erro no campo. Vazio de propósito continua apagando.

### 🟡-3 [Dados do hotel] O que muda na tela durante o salvamento é descartado
**Onde:** `HotelForm.tsx:75` (`reset(next)`), com os campos e o "Buscar CEP" livres durante o envio
**Cenário:** a pessoa troca o CEP, clica em "Buscar CEP" e em seguida em "Salvar". O PUT sai com o CEP novo e o endereço antigo. A busca responde e preenche o endereço novo; depois o PUT responde e o `reset` devolve o antigo. A tela diz "salvos", com CEP e código IBGE de municípios diferentes. O mesmo vale para texto digitado enquanto aparece "Salvando…".
**Correção sugerida:** envolver os campos em `<fieldset disabled={update.isPending}>` e bloquear o salvar enquanto `address.isPending`.

### 🟡-4 [Dados do hotel] Par antigo de horários trava o formulário inteiro
**Onde:** `hotelRules.ts:61-62`
**Cenário:** hotel com entrada 16:00 e saída 11:00, gravado antes da regra. O administrador só quer trocar o endereço, e a validação recusa por causa do horário. O backend tratou esse caso de propósito: só confere quando algum horário vem no corpo (`UpdateTenantController.js:41-48`, 🟡-4 do red team de 21/12). O CNPJ antigo já tem essa exceção na tela; os horários não.
**Correção sugerida:** passar os horários gravados ao `hotelSchema` e conferir só quando um deles mudar.

### 🟡-5 [Rede] Sem conexão, a gravação fica parada e sai sozinha depois
**Onde:** `features/settings/queries.ts:20`, `:46`, `:51`, `:65`, `:89`, `:98` e `:106`; mensagens em `HotelForm.tsx:62` e `:80`, `UserForm.tsx:37`, `UserFormPages.tsx:85`, `CredentialSection.tsx:54` e `:98`, `ActivationSection.tsx:26`
**Cenário A:** sem rede, o administrador clica em "Ligar envio" ou "Confirmar exclusão". O React Query pausa a mutação: o botão fica em "Ligando…" sem aviso. Ele troca de tela, a rede volta e a ação é executada sozinha. Senha e chave ficam na memória enquanto a mutação espera, apesar do `gcTime: 0`. É o defeito já corrigido no pagamento (`reservations/queries.ts:127-130`).
**Cenário B:** com Wi-Fi sem internet, o `fetch` lança `TypeError` e a tela mostra "Failed to fetch", em inglês. Quartos já trata isso com `messageOf` (`rooms/errorMessages.ts:43`).
**Correção sugerida:** `networkMode: 'always'` nas mutações de Configurações e o `messageOf` compartilhado nos `onError`.

### 🟡-6 [CA-12.ap] Ficha parada só avisa quem abre a aba da FNRH
**Onde:** `FnrhSettingsPage.tsx:62-66`; `features/today/attention.ts:67-74` (só o Cadastur entra)
**Cenário:** o Ministério recusa a chave com 401 e as fichas ficam suspensas. O painel Hoje continua sem aviso, e na aba da FNRH a credencial aparece como "Configurada". O administrador só descobre se abrir Configurações → FNRH; antes de 24 horas, há apenas a linha "Suspensas" com o número.
**Regra violada:** CA-12.ap e SPEC-12 §5.4 (`BLOCKED` avisa o `ADMIN`).
**Correção sugerida:** item no bloco Atenção, só para `ADMIN`, com link para `/config/fnrh`. Se ficar para depois, registrar o CA-12.ap como parcial na tela.

### 🟢-1 [IBGE] Código do município pode sobrar ou se perder na edição manual
**Onde:** `HotelForm.tsx:50` e `:114`; `hotelRules.ts:111-119`
**Cenário:** (a) trocar o CEP sem clicar em "Buscar" mantém cidade e código antigos, sem aviso; (b) digitar uma letra na cidade e desfazer apaga um código válido, com o aviso "Falta o código"; (c) CEP único de outra cidade mantém a rua e o bairro do endereço anterior.
**Correção sugerida:** avisar quando o CEP mudou e não foi buscado; restaurar o código gravado se cidade e estado voltarem ao original; limpar rua e bairro quando a cidade achada for outra.

### 🟢-2 [Cache] Busca em andamento pode sobrescrever o que acabou de ser salvo
**Onde:** `features/settings/queries.ts:22` e `:106`
**Cenário:** um GET iniciado antes do PUT e respondido depois grava o valor antigo por cima do `setQueryData`. Em `/tenants/me`, o horário de saída antigo pode valer por até uma hora na janela do check-in da tela. O backend continua decidindo certo.
**Correção sugerida:** `await qc.cancelQueries({ queryKey })` no `onMutate`.

### 🟢-3 [Estado sem rede] Editar usuário fica em "Carregando" sem fim
**Onde:** `UserFormPages.tsx:63`
**Cenário:** sem rede, a consulta fica pausada e o spinner não termina. As outras três telas mostram "Sem conexão".
**Correção sugerida:** usar `useOnline`, como em `UsersListPage.tsx:29`.

## Repassados a outro dev
Nenhum novo. `docs/qa/repasses/para_gabriel_29122026.md` já traz o último administrador e o acesso até o token vencer; os dois foram conferidos no código. Falta incluir ali: `CreateUserController` e `UpdateUserController` não exigem tamanho mínimo de senha (o mínimo de 8 existe só na tela).

## O que foi verificado e está correto
- **Contrato:** `tsc` sem erros; corpo e respostas de `/tenants/me`, `/users`, `/tenants/me/credentials` e `/tenants/me/fnrh` conferidos com os controllers, inclusive `errors` no POST e `error` no PUT.
- **Segredo:** a chave não volta da API, não entra em mensagem nem em log; campos limpos ao gravar; `gcTime: 0` na senha e na chave (exceção: 🟡-5).
- **Dado pessoal:** a lista mostra só se o CPF foi informado; o cache é esvaziado no logout e na troca de usuário.
- **Papéis:** rotas `config/*` dentro de `RequireRole ADMIN`; menu e aviso do Cadastur só para `ADMIN`; o garçom não consulta `/tenants/me`.
- **Duplo envio:** `mutateOnce` em todas as gravações.
- **Formulário com cache velho:** hotel e usuário abrem só com dado buscado depois de montar; o PUT leva só o que mudou.
- **Quartos:** `FormShell` e `Select` sem mudança de comportamento; `DeleteControl` e `TabNav` equivalentes ao que havia.
- **Painel Hoje (833394c):** a fita usa o mesmo relógio e a mesma janela de Chegadas.
- **CPF e CNPJ:** dígitos conferidos, CNPJ alfanumérico aceito.
- **Testes:** 789 do PMS e 57 do domain passando.

## Não foi possível verificar
- Telas em execução contra a API: o ambiente estava em uso, e o e2e não foi rodado. Contraste, toque e leitor de tela foram avaliados só pelo código.
- Os cenários 🟡-3, 🟡-5 e 🟢-2 vêm da leitura do código; não foram reproduzidos no navegador. Os testes das telas renderizam no servidor e não exercitam envio.

## Resolução (29/12/2026)
Os 9 achados foram corrigidos na mesma branch, no #270. Conferência no navegador contra o compose, salvo indicação.

| Achado | Correção | Conferido |
|---|---|---|
| 🟡-1 | `incompleteInput` e `startError`: início pela metade ou no passado não liga | navegador e teste |
| 🟡-2 | a mesma checagem nos campos de data e hora do hotel, com erro no campo | navegador (hora) e teste |
| 🟡-3 | `<fieldset disabled>` durante o envio; salvar travado durante a busca do CEP | navegador (busca do CEP) |
| 🟡-4 | horários conferidos só quando mudam | teste |
| 🟡-5 | `networkMode: 'always'` em todas as gravações das Configurações e `messageOf` | navegador (dados do hotel) |
| 🟡-6 | item "fichas da FNRH sem envio" no Atenção do Hoje, só `ADMIN`; aviso na credencial quando há suspensas | navegador e teste |
| 🟢-1 | aviso de CEP sem busca, código volta com a cidade, rua e bairro limpos quando a cidade muda | navegador e teste |
| 🟢-2 | `cancelQueries` no `onMutate` | só leitura |
| 🟢-3 | `useOnline` na edição de usuário | só leitura |

O tamanho mínimo da senha na API entrou no repasse ao Gabriel.
