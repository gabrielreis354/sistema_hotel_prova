### 2026-12-21 — Gabriel (IA orquestrada)

- **Branch:** `feature/t122-horarios-diaria` (mergeada no #261) e `docs/spec-12-obrigacoes-legais` (#247)
- **Horário:** 20/12 ~ 21/12/2026
- **Objetivo da sessão:** fechar a T-12.4 A, revisar a evidência do pedido da chave da FNRH e entregar a API da T-12.2

#### O que foi feito

| Entrega | Situação |
|---|---|
| **T-12.4 A** (FNRH: cliente, simulador, fila e worker) | Mergeada na `develop` pelo #259, com CI verde e reauditoria do `qa-redteam` aprovada |
| **Revisão do #258** (Weslley, pedido da chave de homologação) | Comentário publicado no PR. 🔴 Antes do merge: tarjar o CPF parcial no print, porque o repositório é público. Também pedidos: comprovante do Fala.BR (resposta prevista para ~19/01/2027), print do e-mail devolvido e registro do impeditivo no Doc 08. O merge fica com o Gabriel |
| **Norma da diária** (pré-requisito da T-12.2) | Achada: Portaria MTur 28/2025, em vigor desde 15/12/2025. Diária de 24 h, até 3 h de limpeza, horários definidos pelo hotel, e só se cobra o que foi informado antes. Um artigo da Conjur questiona a legalidade; fica para a T-12.6 |
| **T-12.2** (horários, janela do check-in e diária) | API mergeada na `develop` pelo #261, com CI verde (9 verificações) e `qa-redteam` aprovado com ressalvas |
| **SPEC-12** | No #247: norma citada, decisões 1a/2a/3a, CAs s, t, u e av marcados, T-12.4 A e T-12.2 atualizadas, risco da diária fechado |

**O que a T-12.2 mudou na API:**
- **CA-12.s:** o `PUT /tenants/me` recusa entrada mais de 3 h depois da saída (`HOTEL_TIMES_CLEANING_LIMIT`). Campo novo `off_hours_policy`, de até 500 caracteres. A página pública mostra os horários e a política.
- **CA-12.t:** no dia da saída, o check-in vale até o horário de saída, ou 12:00 sem horário cadastrado.
- **CA-12.av:** o `POST /reservations` aceita a entrada de ontem até o horário de saída, com `confirm_previous_day: true`.
- **CA-12.u:** fora do horário, o check-in e o check-out pedem `off_hours` (`CHARGE` com valor, ou `WAIVE`). Isso só acontece quando o hotel tem horário **e** política cadastrados. A cobrança entra na conta da estadia, e a decisão fica em `reservation_off_hours`, com quem decidiu.
- `@hotel/domain`: o `checkInWindow` aceita `{ time, checkOutTime }`, opcional. O api-client foi regenerado.
- O PMS mostra o motivo real dos 422 de fora do horário.
- No CLAUDE.md, a "limitação aceita no MVP (15/11)" deu lugar à regra nova.

**Verificação:** suíte do core com 1.623 testes passando (21 pulados, como na `develop`), `@hotel/domain` com 52, PMS com `tsc` limpo e 182 testes de hoje e de reservas, `qa_checks` sem erro bloqueante e CI do #261 verde.

#### Commits gerados

| Hash | Mensagem |
|------|----------|
| `a3e6ce1` | Merge do #259 (T-12.4 A) |
| `7c8a4be` | `feat(hotel): horários com a regra das 3 horas e política na página pública` |
| `e5d8d44` | `feat(reservas): chegada de madrugada e walk-in do dia anterior até o horário de saída` |
| `cb3c001` | `feat(reservas): entrada antecipada e saída tardia com a decisão registrada` |
| `1516cf4` | `feat(domain): janela do check-in com o horário de saída, e contrato da API` |
| `dcf9288` | `fix(reservas): achados do qa-redteam da T-12.2` |
| `eedbd49` | Merge do #261 (T-12.2) |

O commit da SPEC-12 e o deste relatório entram nos PRs #247 e no PR do relatório.

#### Pendências

| # | Pendência | Prioridade | Observação |
|---|-----------|-----------|------------|
| 1 | Telas da T-12.2 (Sirlande) | 🟡 Média | Pergunta de cobrar ao receber `EARLY_CHECK_IN_DECISION_REQUIRED` ou `LATE_CHECK_OUT_DECISION_REQUIRED` (reenviar com `off_hours`); confirmação do walk-in com `PREVIOUS_DAY_CONFIRMATION_REQUIRED`; passar `{ time, checkOutTime }` ao `checkInWindow` em `todayLogic.ts` e `reservationLogic.ts`; horários e política na página pública. Detalhes no #261 |
| 2 | Tarjar o CPF no print do #258 (Weslley) | 🔴 Alta | Repositório público. Não mergear antes disso |
| 3 | Aprovação da SPEC-12 (#247) pelo Sirlande | 🟡 Média | Depois dela: PR no fork com os Docs 02, 04 e 08 |
| 4 | T-12.8, PIX por hotel | 🟡 Média | Depende da decisão D-13 |
| 5 | Ressalvas 🟢 do `qa-redteam` da T-12.2 | 🟢 Baixa | Horários que atravessam a meia-noite; decisão ignorada sem aviso quando o horário já passou; endpoint para ler as decisões; item lançado que pode ser excluído com a decisão `CHARGE` mantida; `PUT /reservations/:id` sem a exceção da madrugada; `DEFAULT_CHECK_OUT_TIME` repetido no backend e no `@hotel/domain` |
| 6 | Legalidade da Portaria MTur 28/2025 | 🟢 Baixa | Reconferir decisões judiciais na T-12.6 |
| 7 | Bugs achados antes | 🟡 Média | `PUT /tenants/me` dá 500 com `deposit_percent` ou `legal_id`; UNIQUE duplicado no `migrate` |
| 8 | Trocar a senha do `hotel_app` | 🔴 Alta | Está comprometida; quem troca é o Gabriel |
| 9 | Tag `mvp-4sem` | 🟢 Baixa | Depois que o Gabriel mergear o #252 |
