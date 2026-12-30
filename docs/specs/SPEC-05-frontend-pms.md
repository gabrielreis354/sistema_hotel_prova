# SPEC-05 — Frontend `app-pms`

**Prioridade:** 🟠 Alta — é o que a banca vê funcionando
**Estado:** 🟡 Parcialmente implementado — Fase 0 completa, Fase 1 ~20%

> **Situação em 19/11/2026:** as telas do roteiro do MVP estão na `develop`: T-05.1 (#106, 02/11), T-05.2 (#108, 03/11), T-05.3 (#125, 09/11), a comanda da T-05.5, o pagamento no check-out do CA-05.6.a (#124) e o estorno de consumo visível do CA-05.2.j (#123) e os indicadores da T-05.6 servidos pelo `analytics-service`. A tela "Financeiro", o rack (T-05.4) e as T-05.7 a T-05.12 ficaram fora do MVP pela decisão de 21/10. Os marcadores das tarefas abaixo são históricos.
**Criado em:** 26/08/2026
**Depende de:** SPEC-04 (para a Fase 2)

---

## 1. Contexto

Interface web do PMS. O plano completo está em `docs/frontend/PLANEJAMENTO_FRONTEND.md` — esta Spec **não o substitui**, apenas registra o estado real e organiza o que falta em tarefas executáveis.

### 1.1 Estado real, verificado no código em 26/08

**Fase 0 — Fundação: ✅ completa e mergeada**

Monorepo pnpm + Turborepo com `apps/{pms,booking,admin}` e `packages/{ui,api-client,domain,config}`. Design system com tokens de status, dinheiro em centavos inteiros, datas ancoradas em `America/Sao_Paulo`, máquinas de estado em allowlist, cliente tipado gerado do OpenAPI, login e roteamento por papel.

**Fase 1 — Recepção: 🟡 ~20%**

Verificado em `frontend/apps/pms/src/App.tsx`:

| Rota | Estado real |
|------|-------------|
| `/login` | ✅ Implementada |
| `/hospedes` · `/novo` · `/:id` · `/:id/editar` | ✅ Implementadas — CRUD com busca e ficha de histórico |
| `/` (Hoje) | 🔲 **`<Placeholder title="Hoje" />`** |
| `/reservas` | 🔲 **`<Placeholder title="Reservas" />`** |
| `/comanda` | ✅ Comanda do garçom — Fase A (T-05.5, 26/10) |
| `/config/usuarios` | 🔲 **`<Placeholder title="Usuários" />`** |

Não existem telas de quartos, categorias, check-in/out, rack, financeiro, analytics nem B2B.

---

## 2. Objetivo

Completar a interface do PMS até o nível de demonstração ao vivo na defesa, cobrindo o fluxo operacional de recepção e a comanda do garçom.

---

## 3. Decisões já tomadas (não reabrir)

| Decisão | Escolha |
|---------|---------|
| Stack | React 19 + TypeScript + Vite + Tailwind, monorepo pnpm + Turborepo |
| Responsividade | Mobile-first, **exceto** rack e analytics — layout de desktop dedicado |
| Rack no mobile | Componente **separado** (agenda do dia), não o grid espremido |
| Dinheiro | Centavos inteiros; `DECIMAL` chega como **string** do `pg`, nunca `Number()` |
| Datas | `America/Sao_Paulo` fixo via `@hotel/domain` |
| Cortesia | Preço riscado com rótulo, somando zero |
| Integração em dev | Proxy do Vite — CORS não bloqueia desenvolvimento |

---

## 4. Tarefas

> **Revisão 2.0.** O levantamento `docs/frontend/REQUISITOS_TELAS_PMS_09set2026.md` comparou as telas atuais com o padrão de PMS de mercado e produziu 62 requisitos (RT-01 a RT-62). Eles foram distribuídos nas tarefas abaixo; quatro tarefas novas (T-05.9 a T-05.12) cobrem o que não tinha lugar.

| Requisitos de tela | Tarefa |
|---|---|
| RT-01 a RT-07 | T-05.4 — mapa de reservas |
| RT-08 a RT-13 | T-05.3 — painel do dia |
| RT-14 a RT-20 | T-05.2 — reserva e conta |
| RT-21 a RT-25 | T-05.2 — fluxo de nova reserva |
| RT-26 a RT-30 | T-05.10 — ficha do hóspede |
| RT-31 a RT-35 | T-05.9 — governança |
| RT-36 a RT-38 | T-05.5 — comanda |
| RT-39 a RT-43 | ⛔ **SPEC-07** — tarifas por período, majoritariamente backend |
| RT-44 a RT-47 | T-05.11 — fechamento de turno · T-05.6 — financeiro |
| RT-48 a RT-52 | T-05.6 — indicadores |
| RT-53 a RT-54 | T-05.7 — B2B |
| RT-55, RT-57 | T-05.12 — busca e listagens no servidor |
| RT-56, RT-58 a RT-62 | transversais — critérios distribuídos nas tarefas |

---

### T-05.1 — Completar a Fase 1: quartos e categorias 🟡 *(implementada em `feature/t051-quartos-categorias` em 21/10 — aguarda o qa-redteam e o merge)*

Endpoints já existem: `/rooms`, `/room-categories`. Telas em `apps/pms/src/features/rooms/`; rotas `/quartos` e `/quartos/categorias` (listas, para ADMIN e RECEPTIONIST) e `/quartos/novo`, `/quartos/:id/editar`, `/quartos/categorias/nova`, `/quartos/categorias/:id/editar` (gate ADMIN). Evidência completa em `docs/historico_sessao/gabriel/t051_quartos_categorias_21102026.md`.

**Critérios de aceitação**
- [x] **CA-05.1.a** — CRUD de categorias com capacidade e tarifa — *evidência: categoria criada no navegador com diária digitada "1.234,56", que aparece como "R$ 1.234,56" na lista (via `parseBRLInput`/`formatBRL` de `@hotel/domain`); edição traz "1234,56" no campo; 409 de nome duplicado → "Já existe uma categoria com esse nome neste hotel. Use outro nome."; exclusão em dois passos — desde 24/10 sem trava no cliente: o 409 de categoria em uso vira "Esta categoria ainda tem quartos…"; diária acima de R$ 999.999,99 é recusada no formulário*
- [x] **CA-05.1.b** — CRUD de quartos com número, andar, categoria e status — *evidência: quarto T51 criado, editado para Manutenção (gravado `MAINTENANCE` no banco e refletido na lista na volta) e excluído; 409 de número duplicado → "Já existe um quarto 101 neste hotel. Use outro número."; status no formulário limitado à máquina de estados (Ocupado e Limpeza desabilitados com motivo: são do check-in e do check-out). Desde 24/10 o PUT leva só o que mudou: corrigir o andar envia `{"floor":7}`, mudar o status envia `{"status":"MAINTENANCE"}`, salvar sem mudança não envia nada — o formulário não desfaz mais check-in/check-out feito em paralelo*
- [x] **CA-05.1.c** — Status do quarto exibido com **cor + rótulo**, nunca só cor — *evidência: `StatusBadge` (ponto + rótulo) na lista e no seletor de status; o `StatusBadge` foi generalizado (`tone` + `label`) sem quebrar o uso por `status`*
- [x] **CA-05.1.d** — Escrita restrita a `ADMIN`, refletindo o backend — *evidência: `recep1@aurora.example` vê as listas com a faixa "Modo consulta", "Novo quarto" desabilitado com `aria-describedby` para o motivo, 15 "Editar" desabilitados e nenhum link de edição; `/quartos/novo` digitado na URL redireciona para `/`*
- [x] **CA-05.1.e** — Estados de carregamento, vazio e erro em todas as telas — *evidência: carregando ("Carregando quartos…"), vazio (com o próximo passo) e erro (com "Tentar de novo") forçados por interceptação no navegador e capturados; o cadastro de quarto sem categoria mostra "Cadastre uma categoria antes"; edição de registro apagado mostra "não encontrado"*
- [x] **CA-05.1.f** — Alvo de toque ≥ 48px nas ações usadas em mobile — *evidência: medição em 375×812 de todo link, botão, campo e select visível nas listas e no formulário: nenhum abaixo de 48px; sem scroll horizontal*

---

### T-05.2 — Reservas e check-in/out 🟡 *(~4 dias)* — `feature/t052-reservas`: reauditoria delta APROVADA COM RESSALVAS (24/10), ressalvas tratadas em 29/10; integra depois da T-05.1 (ordem do parecer de 28/10)

Endpoints já existem, incluindo `?from=&to=` e paginação (Fatia 0).
Relatório: `docs/historico_sessao/gabriel/t052_reservas_21102026.md`. qa-redteam: APROVADO COM RESSALVAS (`docs/qa/redteam_t052-reservas_21out2026.md`), ressalvas tratadas em 24/10; reauditoria delta (`docs/qa/redteam_t052-reservas_delta_24out2026.md`) APROVADA COM RESSALVAS, tratadas em 29/10. Evidência E2E: Playwright em 1366×900 e 375×812, fluxo do balcão criar → check-in direto → conta (com estorno) → check-out, 49 PASS / 0 FAIL.

**Critérios de aceitação**
- [x] **CA-05.2.a** — Lista de reservas com filtro por período e paginação — `ReservationsListPage`: `?from=&to=&page=&limit=20` no servidor, período e página na URL; E2E "Página 1 de 2 · 31 reservas" e avanço para a página 2
- [x] **CA-05.2.b** — Detalhe da reserva com hóspede, quarto, período e valores — `ReservationDetailPage`, aba Resumo (hóspede, quartos principal e extras, período, diárias, total, criada por)
- [x] **CA-05.2.c** — Criação de reserva usando `GET /rooms/available` — `NewReservationPage` + `RoomPicker`; E2E cria reserva e cai no detalhe
- [x] **CA-05.2.d** — Ações de check-in, check-out e cancelar, respeitando a máquina de estados — endpoints dedicados, allowlist de `@hotel/domain`; reserva criada no balcão (`PENDING`) faz check-in direto — **decisão do Gabriel de 24/10/2026** (`PENDING → CHECKED_IN` no `/domain`, alinhado ao `CheckInController`); E2E criar → check-in → Hospedado → check-out → Finalizada; 422 tratado
- [x] **CA-05.2.e** — Ação indisponível fica **desabilitada com motivo**, não some — `reservationActions()` (testado) + `ActionSlot`; motivo visível e ligado por `aria-describedby`
- [x] **CA-05.2.f** — Conta da reserva (`/bill`) exibida no check-out — "Fazer check-out" abre a aba Conta com a linha do tempo, o saldo em aberto e a confirmação
- [x] **CA-05.2.g** — Valores formatados via `@hotel/domain`, sem `Number()` direto — `decimalToCents`/`formatBRL`/`multiplyCents`; grep sem `Number(`, `parseFloat` nem `as unknown as` no módulo
- [x] **CA-05.2.h** — Conta em **linha do tempo** — diárias, consumos, pagamentos e saldo — e não apenas o total (RT-15) — `buildBillTimeline()` (testado): uma diária por noite, consumos e pagamentos em ordem, saldo correndo; pagamento não confirmado aparece sem abater
- [x] **CA-05.2.i** — Saldo da estadia visível no cabeçalho, em qualquer aba da reserva (RT-14) — cabeçalho acima das abas, `balance_due` do servidor
- [x] **CA-05.2.j** — Estorno de consumo exibindo quem autorizou, a partir de `deleted_by` (RT-18) — backend em 09/11 (Sirlande, `voided_consumptions` no bill da reserva, anexo `anexos/SPEC-05-decisoes-CA-05.2.j.md`); tela em 11/11 (Gabriel, `feature/m5c-estorno-tela`): na aba Conta, o consumo estornado aparece na data do lançamento, riscado, com "estornado por <nome>" ou "sem registro de quem autorizou", fora das cobranças, do saldo e do comprovante (`buildBillTimeline`, testado)
- [x] **CA-05.2.k** — Comprovante da conta imprimível ou em PDF, para entregar no check-out (RT-20) — `/reservas/:id/comprovante`, fora do AppShell, barra de ações `print:hidden`; PDF pelo "Salvar como PDF" do navegador
- [x] **CA-05.2.l** — No fluxo de nova reserva, hóspede reaproveitado da base por CPF, e-mail ou telefone, e cadastrável sem perder o que já foi preenchido (RT-23, RT-24) — `GuestPicker`; cadastro inline pré-preenchido com o termo buscado; busca no servidor por `GET /guests?q=&limit=` (3+ caracteres, até 6 resultados, sempre por `tenant_id`) — o navegador não recebe mais o cadastro
- [x] **CA-05.2.m** — Valor da estadia e número de diárias exibidos **antes** de confirmar (RT-22) — resumo lateral com tarifa × noites por quarto; E2E confere que o total gravado pelo servidor é igual à prévia

---

### T-05.3 — Painel "Hoje" 🟡 *(implementada em `feature/t053-painel-hoje` em 04/11 — aguarda o qa-redteam e o merge)*

**DEP:** T-05.2

Tela inicial da recepção. Substitui o placeholder. Módulo `apps/pms/src/features/today/`; plano e decisões em `docs/retomada/feature-t053-painel-hoje.md`; relatório em `docs/historico_sessao/gabriel/t053_painel_hoje_04112026.md`. E2E Playwright (1366×900 e 375×812, ADMIN e RECEPTIONIST): **107 PASS / 0 FAIL**.

**Decisões do Gabriel de 04/11/2026** (não reabrir):
- **D-1** — liberação `CLEANING → AVAILABLE` por endpoint dedicado `PUT /rooms/:id/release`, ADMIN e RECEPTIONIST; o `PUT /rooms/:id` genérico continua só do ADMIN.
- **D-2** — check-out na própria linha, com confirmação que mostra o saldo e o link "Abrir conta".
- **D-3** — barra inferior do celular: Hoje · Reservas · Hóspedes · Comanda · Mais (Quartos, Indicadores, Usuários), por papel. Papel com até 5 itens fica sem "Mais".
- **D-4** — blocos em ordem fixa.
- **D-5** — só o quarto principal da reserva; "+N quartos" fica como pendência (exige `reservation_rooms` na listagem).
- **D-6** — "Vendidos hoje" = ocupados agora + chegadas de hoje ainda sem check-in.
- **D-7** — risco de *no-show* continua só para `CONFIRMED` (regra do analytics, D-3 do catálogo). Chegada `PENDING` sem pagamento é **tema para o grupo**.
- **D-8** — o fuso do `/analytics/alerts` (`CURRENT_DATE` em UTC) é repasse para a H.3: `docs/qa/repasses/para_gabriel_h3_04112026.md`.
- **D-9** — saída atrasada (CHECKED_IN com saída vencida) fica no bloco Saídas, com rótulo próprio.
- **Decisão 10 do encontro de 03/11** — `CLEANING → MAINTENANCE` passa a valer (camareira acha defeito na limpeza), no backend, no `@hotel/domain` e no seletor de status da T-05.1. Não entrou no painel: o `PUT /rooms/:id` é só do ADMIN, e para a recepção seria um botão desabilitado em toda linha.

**Critérios de aceitação**
- [x] **CA-05.3.a** — Chegadas, saídas e hóspedes na casa, do dia — *blocos Chegadas (entrada hoje + atrasadas), Saídas (saída hoje + atrasadas, D-9) e Na casa. Servidor recorta: `GET /reservations?status=CHECKED_IN` e `?from=hoje&to=hoje&status=PENDING,CONFIRMED` (filtro `status` novo, allowlist, 10 testes); E2E confere que todo GET de reservas leva `status=` e que nenhum `/rooms`, `/guests` ou `/payments` inteiro é baixado*
- [x] **CA-05.3.b** — Ação direta de check-in/out a partir da lista — *mesma `useTransitionReservation` e `reservationActions` da T-05.2; check-out com confirmação na linha mostrando o saldo da `/bill` e "Abrir conta" (`/reservas/:id?aba=conta`); E2E: check-in leva o hóspede para Na casa, check-out leva o quarto para Em limpeza*
- [x] **CA-05.3.c** — Alertas relevantes (`/analytics/alerts`) — *faixa Atenção: no-show, saídas atrasadas, quartos em limpeza, pendentes há mais de 48 h; lê só os campos iguais no core e na H.3; com o `/analytics` em 500, chegadas e saídas continuam operando (E2E)*
- [x] **CA-05.3.d** — Funciona bem no celular — *375×812: números do dia em 2 colunas na primeira tela, ações na largura da linha, todo alvo ≥ 48 px medido (inclusive com o "Mais" aberto), sem rolagem horizontal; barra inferior com no máximo 5 abas (D-3); aviso de resultado fixo no alto da área visível*
- [x] **CA-05.3.e** — Contagem em cada bloco e, no topo, quartos vendidos, livres e ocupação do dia (RT-08, RT-12) — *contagem no título de cada bloco; topo com Vendidos hoje (D-6), Ocupados, Livres, Em limpeza e Ocupação, da `/analytics/occupancy` dos Indicadores*
- [x] **CA-05.3.f** — Chegada sem pagamento registrado destacada como risco de *no-show* (RT-10) — *selo "Sem pagamento · risco de no-show" (ponto vermelho + texto), cruzado por id com o `no_show_risk` e no topo do bloco; chegada com pagamento PAID sem selo (E2E). Só CONFIRMED (D-7). Entre 21h e 0h (BRT) o selo some por causa do fuso do analytics — D-8*
- [x] **CA-05.3.g** — Quartos parados em `CLEANING` visíveis, com ação de liberar (RT-11) — *bloco Em limpeza com "desde"; "Liberar quarto" pelo `PUT /rooms/:id/release` (D-1, 12 testes); E2E: ADMIN e RECEPTIONIST liberam, o quarto sai da lista, Livres sobe 1 e o banco fica AVAILABLE*

---

### T-05.4 — Rack de reservas 🔲 *(~5 dias)* — tela mais complexa

**DEP:** T-05.2

**Critérios de aceitação**
- [ ] **CA-05.4.a** — Desktop: grid quartos × dias, com scroll horizontal virtualizado
- [ ] **CA-05.4.b** — Mobile: **componente separado** — agenda do dia, não o grid espremido
- [ ] **CA-05.4.c** — Cores de status com rótulo acessível
- [ ] **CA-05.4.d** — Consome `?from=&to=`, sem baixar o tenant inteiro
- [ ] **CA-05.4.e** — Clicar numa reserva abre o detalhe
- [ ] **CA-05.4.f** — Navegável por teclado — recepcionista é usuário de teclado
- [ ] **CA-05.4.g** — Clicar em intervalo livre inicia nova reserva com quarto e datas preenchidos (RT-03)
- [ ] **CA-05.4.h** — Quarto em manutenção ou limpeza aparece bloqueado, visualmente distinto de quarto vendido (RT-05)
- [ ] **CA-05.4.i** — Sobreposição recusada explica o motivo — o banco já a impede pela constraint `EXCLUDE` (RT-06)

> **Arrastar para mover ou estender (RT-04) fica fora desta tarefa.** Depende de endpoint que altere quarto e período respeitando a máquina de estados e a constraint de sobreposição, e esse endpoint não existe. O mapa somente-leitura já é o salto de valor; o arrastar entra quando o backend existir.

> Deixada por último **de propósito**: as telas anteriores validam design system, cliente de API, formulários e estados de erro com risco baixo. Se algo estiver errado, aparece antes do rack.

---

### T-05.5 — Comanda do garçom 🟡 *(~4 dias — Fase A, CA-a a j, concluída em 26/10/2026; decisões em `anexos/SPEC-05-decisoes-T-05.5.md`; k, l, m são a Fase B)*

**DEP:** ⛔ **SPEC-04 T-04.3** (endpoints `/accounts` e `/products`)

**Critérios de aceitação**
- [x] **CA-05.5.a** — Tela inicial do garçom **é** a lista de contas abertas, sem tela intermediária *(26/10 — `/comanda`, busca por mesa/suíte)*
- [x] **CA-05.5.b** — Cardápio em grade, categorias como chips, preço visível *(26/10 — `MenuGrid`)*
- [x] **CA-05.5.c** — Um toque no produto lança quantidade 1; quantidade só se diferente *(26/10 — toques no mesmo produto na janela somam na linha)*
- [x] **CA-05.5.d** — Rodapé fixo com total da conta *(26/10 — total do servidor + fila, "inclui R$ X na fila")*
- [x] **CA-05.5.e** — **Fila offline** com `client_item_id` — reconexão não duplica *(26/10 — `queueCore`/`queueStore`; offline com recarga sem duplicata, verificado no navegador)*
- [x] **CA-05.5.f** — Confirmação otimista; erro de rede não aparece como falha *(26/10 — sem rede vira "Na fila"; rede ruim mantém a tela)*
- [x] **CA-05.5.g** — **Desfazer** em vez de diálogo de confirmação *(26/10 — janela de 5 s antes do envio; o garçom não exclui item gravado, D-8)*
- [x] **CA-05.5.h** — Cortesia exibida com **preço riscado e rótulo**, somando zero *(26/10)*
- [x] **CA-05.5.i** — Alvo ≥ 48px; ações na metade inferior — uso com uma mão *(26/10 — alvos ≥ 48 px conferidos no navegador; cardápio e total na metade de baixo)*
- [x] **CA-05.5.j** — `WAITER` não vê nada além da comanda *(26/10 — bill e fechamento só para recepção/admin)*
- [ ] **CA-05.5.k** — Produtos mais lançados em destaque, acima do cardápio completo — a curva de uso é curta e repetitiva (RT-36)
- [ ] **CA-05.5.l** — Transferir item entre contas e conta inteira entre quartos ou mesas (RT-37)
- [ ] **CA-05.5.m** — Dividir a conta por pessoa **no fechamento**, não só na abertura (RT-38)

> **Critério de aceite do módulo:** se for mais lento que a comanda de papel, falhou.

---

### T-05.6 — Financeiro e analytics 🔲 *(~3 dias)*

Endpoints já existem (7 de analytics + `/payments`).

**Critérios de aceitação**
- [x] **CA-05.6.a** — Registro e listagem de pagamentos *(passou para o Sirlande em 28/10 · 09/11, Sirlande — `feature/m5b-pagamento-checkout`: registro na aba Conta da reserva, listagem na linha do tempo da M5-a; decisões em `anexos/SPEC-05-decisoes-CA-05.6.a.md`)*
- [x] **CA-05.6.b** — Telas de ocupação, receita, sazonalidade e ranking *(31/10, Weslley — `feature/t056-indicadores`)*
- [x] **CA-05.6.c** — Desktop: gráficos; **mobile: 4 números do dia em cartões** *(31/10, Weslley)*
- [ ] **CA-05.6.d** — Relatório de cortesias e perdas (depende de SPEC-04 T-04.7) *(passou para o Sirlande em 28/10)*

---

### T-05.7 — Grupos (B2B) 🔲 *(~3 dias)*

Endpoints já existem.

**Critérios de aceitação**
- [ ] **CA-05.7.a** — CRUD de clientes corporativos
- [ ] **CA-05.7.b** — Orçamentos com serviços e download de PDF
- [ ] **CA-05.7.c** — Contratos com parcelas, assinatura e cancelamento
- [ ] **CA-05.7.d** — Baixa de parcela

---

### T-05.8 — Configurações 🔲 *(~2 dias)*

**Critérios de aceitação**
- [ ] **CA-05.8.a** — CRUD de usuários com papel (substitui o placeholder)
- [x] **CA-05.8.b** — Dados do hotel (`/tenants/me`), incluindo `booking_enabled` e `deposit_percent`, os horários e o Cadastur (SPEC-12, CA-12.r e CA-12.s)
- [ ] **CA-05.8.c** — Cardápio de produtos *(pendência: fora da T-05.8 por decisão do Sirlande de 29/12/2026; não está na SPEC-12 nem no Documento 08)*

---

### T-05.9 — Governança (*housekeeping*) 🔲 *(~2 dias)*

A tela que **não existe**. Camareira e supervisora não usam a tela da recepção, e este é um dos usos mais frequentes de um PMS.

**Critérios de aceitação**
- [ ] **CA-05.9.a** — Quadro de quartos por andar, com o status de limpeza (RT-31)
- [ ] **CA-05.9.b** — Marcar quarto como limpo direto do quadro, pelo celular (RT-32)
- [ ] **CA-05.9.c** — Prioridade do dia: quartos com saída, com chegada prevista e de hóspede na casa (RT-33)
- [ ] **CA-05.9.d** — Alvo de toque ≥ 48px — é uso em pé, com o celular numa mão

> **Sai quase de graça:** a máquina de estados de quarto já existe (`AVAILABLE → OCCUPIED → CLEANING`) e não é preciso backend novo. Registro de manutenção e histórico de quem limpou (RT-34, RT-35) **ficam fora**: exigem entidade de tarefa com responsável, que não existe.

---

### T-05.10 — Ficha de registro do hóspede 🔲 *(~2,5 dias)* — realiza **RF-055**

**Atravessa a fronteira:** o `GuestModel` tem quatro campos (`full_name`, `cpf`, `phone`, `email`). Esta tarefa inclui os campos no backend, porque sem eles não há o que exibir.

**Critérios de aceitação**
- [ ] **CA-05.10.a** — Campos da ficha no model, no `services/core-service/db/schema.sql` e no Doc. 04: documento e tipo, data de nascimento, nacionalidade, endereço e motivo da viagem (RT-26)
- [ ] **CA-05.10.b** — Formulário organizado em seções, e não uma coluna de vinte campos
- [ ] **CA-05.10.c** — Histórico de estadias do hóspede: quantas vezes voltou, quanto gastou, última estadia (RT-27)
- [ ] **CA-05.10.d** — Observações operacionais — preferência de quarto, alergia, restrição alimentar (RT-28)
- [ ] **CA-05.10.e** — Acompanhantes da estadia, inclusive menores sem documento próprio (RT-29)
- [ ] **CA-05.10.f** — Ação de eliminação definitiva restrita a `ADMIN` (RT-30 · **SPEC-06 T-06.11**)
- [ ] **CA-05.10.g** — Campo novo de dado pessoal só entra se a operação o usa — minimização, não coleta por precaução

> **O requisito mais barato do levantamento e o único com exigência legal.** Meio de hospedagem é obrigado a manter registro de hóspedes; com quatro campos o Gesway não atende. Confirmar com a coordenação o instrumento normativo aplicável antes de citá-lo na defesa.

---

### T-05.11 — Fechamento de caixa por turno 🔲 *(~3 dias)* — realiza **RF-056**

**Atravessa a fronteira:** não existe endpoint de fechamento. A tarefa inclui o backend.

**Critérios de aceitação**
- [ ] **CA-05.11.a** — Lançamentos do turno agrupados por meio de pagamento, com total conferível (RT-44)
- [ ] **CA-05.11.b** — Operador informa o valor conferido; o sistema calcula e **registra** a divergência (RT-45)
- [ ] **CA-05.11.c** — Fechamento nominal: quem fechou e quando; imutável depois de confirmado
- [ ] **CA-05.11.d** — Contas em aberto de hóspedes na casa, para não perder consumo no check-out (RT-46)
- [ ] **CA-05.11.e** — Parcelas de contrato a vencer (RT-47)
- [ ] **CA-05.11.f** — Teste da regra financeira, incluindo o caso de divergência

> É a mais pesada das três tarefas novas, e a que tem valor operacional mais direto: é o que o gerente cobra do recepcionista todo dia.

---

### T-05.12 — Busca global e listagens no servidor 🔲 *(~2 dias)*

**DEP:** ⛔ **SPEC-06 T-06.10** (paginação) e busca por termo no backend

**Problema atual:** `GuestsListPage.tsx` chama `filterGuests(data, term)` — filtra **no cliente**, sobre o `findAll` inteiro. Funciona com 20 hóspedes e falha com 5.000.

**Critérios de aceitação**
- [ ] **CA-05.12.a** — Busca global por hóspede, reserva e quarto, aberta por atalho de teclado (RT-55) — *a busca de hóspede no servidor (`GET /guests?q=&limit=`) já existe desde a T-05.2 (29/10); falta a busca global e a lista de hóspedes usá-la*
- [ ] **CA-05.12.b** — Listagens paginadas, ordenadas e filtradas **no servidor** (RT-57)
- [ ] **CA-05.12.c** — Nenhuma tela baixa a coleção inteira do tenant para filtrar na memória
- [ ] **CA-05.12.d** — Atalhos de teclado nas telas de recepção (RT-56)

---

## 5. Ressalvas de auditoria ainda abertas

Do `qa-redteam` nas Fases 0 e 1:

| Ressalva | Estado |
|----------|--------|
| Swagger sem schema de resposta em **82%** dos endpoints 2xx (51 de 62, medido em 09/09) — força `as unknown as` no cliente "tipado" | 🔲 Ver **SPEC-06 T-06.2** |
| Ficha do hóspede baixa **todas** as reservas do tenant e filtra no cliente | 🔲 Ver **T-05.12** — é o mesmo defeito da lista de hóspedes |
| `openapi.json` do `api-client` está defasado: 37 paths, sem `/products` | ✅ Regenerado em 21/10 (T-05.1, commit `0a0b9b4`): 46 paths, com `/products` e `/accounts`. Regenerar de novo sempre que o Swagger mudar (`pnpm gen:api`). Em 24/10 (correção do qa-redteam, commit `75395a0`) os `PUT /rooms/{id}`, `PUT /room-categories/{id}` e `PUT /guests/{id}` ganharam `requestBody`, e os três `as never` saíram do front |
| Trava "categoria em uso" só no cliente, baixando todos os quartos (qa-redteam T-05.1, 🟡-3) | ✅ 24/10: a tela não decide mais; quem recusa é o backend (409 em `fix/tenant-fk-validation`), com mensagem de balcão. A coluna "Quartos" da lista de categorias segue contando sobre a lista de quartos em cache e **deixa de ser completa com a paginação da T-06.10**; até lá precisa de um campo de contagem no backend |
| `StatusBadge` só cobre status de quarto; reserva ficará sem | ✅ Generalizado em 21/10 (T-05.1): aceita `tone` (`StatusTone`) + `label`; a T-05.2 escolhe o tom de cada status de reserva |
| **T-05.2** — `@hotel/domain` proibia `PENDING → CHECKED_IN`, mas o backend e o Swagger aceitam (`CheckInController`), e a recepção não tem endpoint de confirmar reserva | ✅ **Decisão do Gabriel em 24/10/2026: walk-in — `PENDING → CHECKED_IN` liberado** em `packages/domain/src/state-machines.ts`, com teste (commit `58e37b5`); a tela habilitou o check-in de reserva `PENDING` (`4755177`). Cancelamento continua só de `PENDING`/`CONFIRMED`. Pendente: atualizar o diagrama do CLAUDE.md §3 |
| **T-05.2** — Nova reserva buscava hóspede sobre `GET /guests` inteiro (não havia busca no backend) | ✅ 29/10: `GET /guests?q=&limit=` no backend (ILIKE escapado, `tenant_id`, limite 10/20, testes em `tests/guests-search.test.js`) e o `GuestPicker` só consulta o servidor. **Continua na T-05.12:** a tela de hóspedes ainda lista o cadastro inteiro e filtra no cliente (sem `q` o contrato antigo foi mantido de propósito) |
| **T-05.2** — CA-05.2.j: nenhum endpoint devolve consumo estornado com `deleted_by` | ✅ 09/11: `voided_consumptions` no bill da reserva (D-69 a D-72, M5-c). Bill da conta fica fora (D-72). Tela em 11/11 (`feature/m5c-estorno-tela`) |
| **T-05.2** — `ReservationStatusBadge` local em `features/reservations/components/` | 🔲 Trocar pelo `StatusBadge` generalizado do `@hotel/ui` (T-05.1) — pendência pós-merge |

---

## 6. Definition of Done

- [ ] Nenhum `<Placeholder>` restante nas rotas principais
- [ ] Fluxo de recepção completo: reserva → check-in → consumo → conta → pagamento → check-out
- [ ] Comanda usável em celular
- [ ] Mapa de reservas legível no desktop e agenda do dia no celular
- [ ] Nenhuma tela baixando coleção inteira do tenant para filtrar no cliente
- [ ] Governança operável pelo celular por quem limpa o quarto
- [ ] Turno fechável com divergência registrada
- [ ] Build de produção limpo e typecheck sem erro
- [ ] Auditoria `qa-redteam` sem achado 🔴

---

## 7. Riscos

| Risco | Impacto | Mitigação |
|-------|---------|-----------|
| Rack subestimado | Alto | Deixado por último; prototipar com dados do seed |
| Comanda travar esperando SPEC-04 | Médio | T-05.1 a T-05.4 e T-05.6/07 não dependem dela |
| `baseUrl` de produção não resolvido | Médio | `VITE_API_URL` já tratado na Fase 0; validar no deploy |
| Casts mascarando erro de tipo | Médio | SPEC-06 T-06.2 elimina a causa |
| **Escopo dobrou na revisão 2.0** — quatro tarefas novas, ~9,5 dias | 🔴 Alto | T-05.9 a T-05.12 vêm **depois** do fluxo de recepção; se o prazo apertar, cortam-se inteiras sem quebrar o que veio antes |
| T-05.10 e T-05.11 exigem backend que ninguém estimou | Médio | Ambas declaram que atravessam a fronteira; estimativa já as inclui |
| Confundir requisito de tela com Spec de tarifas | Médio | RT-39 a RT-43 saíram desta Spec e viraram **SPEC-07** |

---

## 8. Histórico

| Versão | Data | Autor | Alteração |
|--------|------|-------|-----------|
| 1.0 | 26/08/2026 | Gabriel Reis Cunha | Criação. Estado verificado em `App.tsx` — 4 rotas ainda são placeholder |
| 2.0 | 09/09/2026 | Gabriel Reis Cunha | Absorve o levantamento `docs/frontend/REQUISITOS_TELAS_PMS_09set2026.md` (RT-01 a RT-62). Acrescenta o mapa RT → tarefa em §4, novos critérios nas tarefas T-05.2 a T-05.7, e quatro tarefas: **T-05.9** governança, **T-05.10** ficha de registro do hóspede (RF-055), **T-05.11** fechamento de caixa por turno (RF-056) e **T-05.12** busca global e listagens no servidor. Tarifas por período saíram para a **SPEC-07** por serem majoritariamente backend. Ressalva do Swagger atualizada de 79% para **82%**, remedida em 09/09, e registrada a defasagem do `openapi.json` do `api-client` |
| 2.1 | 21/10/2026 | Agente executor (trilha do Gabriel) | T-05.1 implementada: CA-05.1.a–f marcados com evidência. Ressalvas do `openapi.json` defasado e do `StatusBadge` encerradas |
| 2.2 | 24/10/2026 | Agente executor (trilha do Gabriel) | Correções do qa-redteam da T-05.1 (🟡-1 a 🟡-3): PUT parcial de quarto, `requestBody` dos três PUTs no Swagger, exclusão de categoria confiando no 409 |
| 2.3 | 04/11/2026 | Agente de frontend (trilha do Gabriel) | T-05.3 implementada: CA-05.3.a–g marcados com evidência; decisões D-1 a D-9 do Gabriel e a decisão 10 do encontro de 03/11 (`CLEANING → MAINTENANCE`) registradas na T-05.3 |
| 2.4 | 09/11/2026 | Agente de frontend (trilha do Gabriel) | Correções do qa-redteam da T-05.3: check-in e release com 409 quando o quarto não pode mudar, check-in da linha desabilitado com motivo, saldo sempre fresco na confirmação do check-out, 48 px até 1279 px |
