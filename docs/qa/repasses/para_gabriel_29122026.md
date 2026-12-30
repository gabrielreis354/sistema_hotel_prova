# Repasse — para o Gabriel · 29/12/2026

Origem: telas da T-05.8 (Sirlande). Os quatro itens são do backend e existiam antes das telas.

### 🟡 [Acesso] A API deixa o hotel sem administrador
**Onde:** `services/core-service/app/Controllers/UserApi/DeleteUserController.js` e `UpdateUserController.js`
**Cenário:** o `DELETE /users/:id` e o `PUT /users/:id` com `role` aceitam o último `ADMIN`, inclusive o próprio usuário. Dois administradores que se excluem ao mesmo tempo também passam.
**O que a tela já faz:** o administrador não exclui a si mesmo nem muda o próprio perfil. Chamada direta à API e a corrida entre dois administradores continuam abertas.
**Correção sugerida:** recusar com 409 quando não sobrar outro `ADMIN`, com a contagem e a gravação na mesma transação.

### 🟡 [Acesso] Usuário excluído ou rebaixado mantém o acesso por até 8 horas
**Onde:** `services/core-service/middlewares/auth.middleware.js`
**Cenário:** o middleware confere só a assinatura do token. Quem foi excluído, ou deixou de ser administrador, continua com o perfil antigo até o token vencer (`expiresIn: '8h'`).
**O que a tela já faz:** avisa o administrador na hora de excluir.
**Correção sugerida:** tratar junto da T-06.7 (renovação da sessão, com revogação), que já mexe nesse ponto.

### 🟢 [Validação] A API aceita senha de qualquer tamanho
**Onde:** `CreateUserController.js` e `UpdateUserController.js`
**Cenário:** `POST /users` com `password: "1"` cria o usuário. O mínimo de 8 caracteres só existe na tela.
**Correção sugerida:** recusar com 400 abaixo de 8 caracteres e acima de 72 bytes, o limite que o bcrypt lê.

### 🟡 [Acesso] O e-mail diferencia maiúsculas no login e no cadastro
**Onde:** `LoginController.js`, `RegisterController.js`, `CreateUserController.js`, `UpdateUserController.js` e o índice `users_email_tenant_unique`
**Cenário:** quem foi cadastrado como `Maria@hotel.com` recebe 401 ao entrar com `maria@hotel.com`. `RECEP1@...` é aceito com `recep1@...` já existente (201).
**O que a tela já faz:** Configurações → Usuários grava o e-mail novo em minúsculas. Acessos antigos, o registro do hotel e o login continuam abertos.
**Correção sugerida:** comparar e gravar em minúsculas, com índice único em `lower(email), tenant_id`. Antes do índice, procurar repetidos no banco.
