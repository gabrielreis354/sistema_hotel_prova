# QA Red Team — cofre de credenciais por hotel (T-05.8, SPEC-12 D-8)
**PR:** #251 · **Branch:** `feature/t058-cofre-credenciais` @ `9e457f2` · **Dev:** Gabriel · **Base:** `feature/t058-dados-do-hotel` @ `323b59e` · **Data:** 15/12/2026
**Arquivos auditados:** 20
**Achados no escopo:** 6 (🔴 0 · 🟡 3 · 🟢 3) · **Repassados:** 0

## Veredito
**APROVADO COM RESSALVAS.** Nenhum vazamento, IDOR ou falha de criptografia encontrado. O CA-12.a está atendido.

## Achados no escopo

### 🟡-1 [infra] Seguir a instrução do Kubernetes não liga o cofre, e a chave fica sem cópia
**Onde:** `infra/k8s/backend.yaml:55-65`
**Cenário:** o backend já está no ar sem o Secret (`optional: true`). A pessoa roda o `kubectl create secret` do comentário e o `PUT` continua em 503: variável vinda de Secret só é lida quando o contêiner inicia, e o comentário não manda reiniciar. Além disso, a chave é gerada dentro do próprio comando e nunca aparece para quem a criou. Se o Secret for apagado e o banco for restaurado de um backup, nenhuma credencial abre. Os `.env.example` mandam guardar a chave; aqui não há esse aviso.
**Regra violada:** instrução operacional incompleta.
**Correção sugerida:** acrescentar ao comentário o `kubectl rollout restart deployment/backend` e o aviso de guardar uma cópia da chave fora do cluster. Não verificado em cluster.

### 🟡-2 [testes] "O segredo nunca vai ao log" não tem teste
**Onde:** `services/core-service/tests/tenant-credentials.test.js:40`
**Cenário:** com `console.log(secret)` inserido no `SaveCredentialController`, os testes continuam verdes. Hoje o código está correto (conferido com o servidor no ar, inclusive em erro 500), mas uma regressão passaria sem aviso.
**Regra violada:** teste que passa com a regra quebrada.
**Correção sugerida:** espionar `console.log` e `console.error` nos testes de gravação, de 400 e de 503, e afirmar que `username` e `api_key` não aparecem.

### 🟡-3 [testes] O título promete que remover funciona sem a chave, mas o teste não remove
**Onde:** `services/core-service/tests/tenant-credentials.test.js:118-124`
**Cenário:** com `removeCredential` alterado para exigir a `CREDENTIALS_KEY`, os testes continuam verdes. O caso importa: sem a chave, remover é a única ação útil que resta ao hotel.
**Regra violada:** teste que passa com a regra quebrada.
**Correção sugerida:** incluir no caso um `DELETE` com a chave ausente, esperando 204.

### 🟢-1 [UX] Credencial ilegível aparece como configurada
**Onde:** `services/core-service/app/services/credentials/index.js:12-17`
**Cenário:** a `CREDENTIALS_KEY` é trocada. O `GET` continua com `configured: true` (reproduzido), embora nenhuma credencial abra e o hotel precise digitá-la de novo. Ainda não há quem use a credencial, então hoje não há dano.
**Correção sugerida:** decidir na T-12.4, junto da situação `BLOCKED`, como avisar o `ADMIN`.

### 🟢-2 [validação] Caractere invisível é aceito
**Onde:** `services/core-service/app/services/credentials/providers.js:7`
**Cenário:** a chave é colada de um PDF ou e-mail com um espaço de largura zero (U+200B). O `trim()` não o remove e `\p{Cc}` não o pega: a gravação responde 200 (reproduzido) e o provedor recusará com 401, sem pista da causa.
**Correção sugerida:** trocar a expressão por `/[\p{Cc}\p{Cf}\p{Cs}]/u`.

### 🟢-3 [auditoria e documentação] Sem autor da troca, e README sem o Secret novo
**Onde:** `services/core-service/db/schema.sql:75-89` e `README.md:473-478`
**Cenário:** (a) com dois `ADMIN`, não se sabe quem trocou ou apagou a credencial. Para a FNRH é tolerável; para o PIX, trocar a credencial desvia o dinheiro do hotel. (b) A tabela de Secrets do README não cita `hotel-credentials-key`.
**Correção sugerida:** (a) decidir o registro do autor antes da T-12.8; (b) acrescentar a linha à tabela.

## Repassados a outro dev
Nenhum repasse novo. O `command.js migrate` falha em banco criado pelo `db/schema.sql` (conversão de `event_quotes.status`). O defeito é anterior à branch e já está em `docs/qa/`. Efeito aqui: num banco criado pelo `schema.sql` antigo, o `migrate` termina com erro e **não cria** `tenant_credentials` (reproduzido). Em banco criado pelo próprio `migrate`, a tabela nasce normalmente.

## O que foi verificado e está correto
- **Criptografia:** AES-256-GCM, IV aleatório de 12 bytes por gravação, etiqueta fixa de 16 bytes, chave validada em 64 hexadecimais e AAD com hotel, provedor e ambiente sem ambiguidade (JSON).
- **Vazamento:** com o servidor no ar, nem o usuário nem a chave apareceram em resposta, log ou outbox, inclusive com JSON malformado e erro 500 forçado. O OpenAPI marca os campos como `writeOnly`.
- **IDOR e papéis:** o hotel vem só do JWT, e `tenant_id` no corpo é ignorado. As três rotas exigem `ADMIN`.
- **Entrada:** `null`, lista, sem corpo, texto, objeto no lugar de texto e parâmetro malformado respondem 400, sem 500.
- **Concorrência:** o SQL gerado é um único `INSERT ... ON CONFLICT` sobre o índice único, que altera só `secret` e `updated_at`.
- **Model × schema.sql:** mesmas colunas, índice e `ON DELETE CASCADE`. `migrate` repetido em banco criado por ele passa.
- **Subida:** com chave malformada o servidor não sobe e não mostra o valor.
- **Mutações:** 15 aplicadas numa cópia. 10 foram detectadas. Sobreviveram 5: log do segredo (🟡-2), remoção exigindo a chave (🟡-3), retirada da checagem em `_web.js`, retirada do `trim()` e retirada de `updated_at` do upsert, que é equivalente porque o Sequelize o inclui sozinho.
- **YAGNI:** o mapa de provedores com um só item se justifica pela T-12.8, já na spec.

## Não foi possível verificar
- O manifesto num cluster.
- A suíte completa: rodei `tenant-credentials` e `log-error` (40 verdes). No CI, os quatro jobs do PR estão verdes.
- A obrigatoriedade da chave com `FNRH_PROVIDER` ligado (SPEC-12 §5.3): a variável ainda não existe no código.
