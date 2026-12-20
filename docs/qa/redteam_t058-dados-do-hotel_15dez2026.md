# QA Red Team — T-05.8, dados do hotel, Cadastur e CPF do usuário
**Branch:** feature/t058-dados-do-hotel (PR #248, `e057f83`) · **Dev:** Gabriel · **Base:** develop@f056629 · **Data:** 15/12/2026
**Arquivos auditados:** 15
**Achados no escopo:** 8 (🔴 0 · 🟡 2 · 🟢 6) · **Repassados:** 1

## Veredito
**APROVADO COM RESSALVAS.** Nenhum vazamento, IDOR ou gravação parcial. As duas ressalvas 🟡 são pequenas e vale corrigi-las antes do merge.

## Achados no escopo

### 🟡-1 [Testes] Três garantias do PR não têm teste que falhe
**Onde:** `services/core-service/tests/hotel-settings.test.js:94-98` (página pública), `:37-84` (Cadastur no endpoint), `:117-157` (CPF)
**Cenário:** apliquei três mutações numa cópia do código, e a suíte relacionada continuou verde em todas:

| Mutação | Testes rodados | Resultado |
|---|---|---|
| `presentTenant` usa a data em UTC em vez de `todayInHotel()` (`hotelProfile.js:81`) | hotel-settings | 43 de 43 verdes |
| `cpf` incluído no `user` de `GET /reservations` e `GET /reservations/:id` | hotel-settings, reservas, tenant-isolation | 212 verdes, 1 skipped |
| `GET /public/:subdomain/hotel` devolve `street` | hotel-settings, public-booking | 82 de 82 verdes |

Na primeira, das 21h à meia-noite de Brasília o Cadastur que vence hoje apareceria como `EXPIRED`. A segunda é uma garantia escrita no corpo do PR ("o CPF não aparece no login nem nas reservas") que nada protege. Na terceira, a regex só procura três textos.
**Regra violada:** "teste que passaria mesmo com a regra quebrada"; LGPD art. 46.
**Correção sugerida:**
1. Relógio falso (só `Date`) em `2026-12-16T01:00:00Z`, validade `2026-12-15`, e esperar `EXPIRING` no `GET /tenants/me`.
2. Criar reserva por usuário com CPF e conferir que `user` só tem `id` e `name` na lista e no detalhe.
3. Na página pública, `expect(Object.keys(res.body).sort()).toEqual(['deposit_percent', 'name', 'subdomain'])`.

### 🟡-2 [Validação] Município e código IBGE podem se contradizer
**Onde:** `services/core-service/app/utils/hotelProfile.js:29-35` e `:48-64`
**Cenário:** confirmado por requisição: `PUT {city:'Atibaia', city_ibge_code:'3504107', state:'RJ'}` → 200. Pela mesma via, um hotel com Atibaia/3504107 que envia só `{city:'Bragança Paulista'}` fica com a cidade nova e o código antigo. A FNRH identifica o município pelo código, então a ficha sairia com o município errado, sem erro nenhum.
**Regra violada:** RF-054/RF-059 (dado usado em obrigação legal).
**Correção sugerida:** quando `city`, `state` ou `zip_code` muda e `city_ibge_code` não veio no corpo, gravar `city_ibge_code = null`: dado ausente é detectável, dado errado não. Opcional: conferir os dois primeiros dígitos do código com a UF.

### 🟢-1 [Validação] `cadastur_expires_at: '0000-01-01'` responde 500
**Onde:** `services/core-service/app/utils/hotelProfile.js:39` → `services/core-service/app/utils/isIsoDate.js:9-13`
**Cenário:** confirmado: o JavaScript aceita o ano 0000, o PostgreSQL não (`date/time field value out of range`). O esperado é 400. Só o `ADMIN` alcança, e nada é gravado.
**Regra violada:** DRY. `paymentInput.js` e `GetInternalConsumptionController.js:15` já tratam o ano 0000, cada um por conta própria.
**Correção sugerida:** recusar o ano 0000 dentro do `isIsoDate`, com um caso no `it.each` de inválidos.

### 🟢-2 [Validação] Texto sem limite de tamanho e com caractere nulo
**Onde:** `services/core-service/app/utils/hotelProfile.js:15`
**Cenário:** confirmado: `street` com 90.000 caracteres → 200. O `tenant.middleware.js:11` lê a linha inteira do hotel em toda requisição autenticada, então esse texto passa a ser lido sempre. E `city: 'a\u0000b'` responde 200 com um valor, mas grava outro (`a\0b`, com barra literal): o PUT e o GET seguinte divergem.
**Correção sugerida:** limite único no `text` (por exemplo, 255) e recusa de `\u0000`.

### 🟢-3 [Permissão] A recepção lê todos os dados fiscais e o Cadastur
**Onde:** `services/core-service/routes/apis/tenantRouter.js` (`GET /me` sem `requireRole`) e `hotelProfile.js:67`
**Cenário:** o `RECEPTIONIST` recebe inscrição municipal, Cadastur e `cadastur_status`. O CA-12.r fala em aviso ao `ADMIN`. O garçom já é barrado (403). A rota precisa seguir aberta à recepção, porque o comprovante usa `name` e `legal_id`. São dados da empresa, não de pessoa, por isso 🟢.
**Correção sugerida:** decidir e registrar. Se for restringir, omitir esses campos para quem não é `ADMIN`.

### 🟢-4 [LGPD] CPF de usuário excluído fica para sempre
**Onde:** `services/core-service/app/Models/UserModel.js:34`
**Cenário:** o funcionário sai, o `ADMIN` exclui o usuário (exclusão lógica), e o CPF permanece. Depois disso, `PUT /users/:id` responde 404, então não há como apagá-lo pela API. A SPEC-12 prevê eliminação só para o hóspede (CA-12.x).
**Regra violada:** LGPD arts. 16 e 18, VI.
**Correção sugerida:** não apagar agora, porque a ficha da FNRH pode precisar do CPF. Registrar o prazo de guarda e o descarte como pendência da SPEC-12.

### 🟢-5 [Contrato] Documentação desatualizada em três pontos
**Onde:** `services/core-service/app/services/address/AddressProvider.js:12` (o `@returns` não traz `city_ibge_code`, e é o contrato de qualquer provider novo); `services/core-service/config/swagger.js:766` e `:773` (descrevem `/tenants/me` só como reservas online e sinal).
**Correção sugerida:** atualizar os três textos e regenerar o `openapi.json`.

### 🟢-6 [Validação] CPF só com espaços é recusado, e nos dados do hotel espaços apagam
**Onde:** `services/core-service/app/utils/userCpf.js:13`
**Cenário:** confirmado: `cpf: '   '` → 400, enquanto `address_complement: '   '` limpa o campo. É o mesmo comportamento do CPF do hóspede, então é coerente com o `guestCpf`.
**Correção sugerida:** nenhuma obrigatória. A tela deve enviar `''` ou `null`.

## Repassados a outro dev

| Sev. | Achado | Onde | Dono | Repasse |
|------|--------|------|------|---------|
| 🟡 | `deposit_percent` `""` ou `null` e `legal_id` objeto → 500; `legal_id` aceita qualquer texto ou número | `UpdateTenantController.js:29-40` | DONO INDEFINIDO | `docs/qa/repasses/para_indefinido_15122026.md` |

## O que foi verificado e está correto
- **Tenant e IDOR:** `/tenants/me` usa só o JWT. `id`, `subdomain`, `status` e `cadastur_status` no corpo são ignorados. `GET` e `PUT /users/:id` de outro hotel → 404.
- **Permissão:** todo `/users` exige `ADMIN`; `PUT /tenants/me` também; garçom recebe 403.
- **CPF:** ausente no login, no cadastro e nos `include` de usuário (só `id` e `name`).
- **Página pública:** `resolveTenantBySubdomain` lista os atributos; nenhum campo novo é lido.
- **Outbox:** o evento de `tenants` leva só `status`; `users` não gera evento.
- **Log:** todos os caminhos usam `logError`; o valor recusado pelo banco saiu mascarado.
- **Atomicidade:** validação antes de qualquer atribuição e um só `save()` em uma tabela.
- **Cadastur:** limites de -1, 0, 30 e 31 dias corretos; a conta em UTC entre duas datas puras não sofre com fuso.
- **Espelho:** tipos e colunas de `tenants` e `users` iguais entre Model e `schema.sql` (a diferença em `created_at`/`updated_at` é anterior). Contrato em dia no CI.
- **Banco antigo:** `migrate` sobre o `schema.sql` da develop cria as 15 colunas, e depois falha em `event_quotes.status`, como o PR já informa.
- **DRY:** reutiliza `isValidCpf`, `onlyDigits`, `isBlankCpf`, `isIsoDate` e `todayInHotel`.
- **Testes:** 112 verdes nos 5 arquivos relacionados, em PostgreSQL 17 descartável. CI do PR todo verde.

## Não foi possível verificar
- Suíte completa local: não rodei; usei o resultado do CI.
- Resposta real do ViaCEP: os testes simulam o `fetch`.
- **Atenção na implantação:** o `migrate` do core é manual. Com o código novo e o banco antigo, login e toda rota autenticada respondem 500, porque os Models passam a ler colunas que não existem. Conclusão por leitura; não reproduzi. Rodar `node command.js migrate` junto da atualização.
