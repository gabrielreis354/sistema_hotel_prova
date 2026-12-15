# SPEC-12 — Obrigações legais do hotel

**Prioridade:** 🔴 Crítica. São deveres que a lei impõe ao hotel que usa o sistema
**Estado:** 🟡 Proposta, aguarda aprovação do grupo (§3 tem 8 decisões)
**Responsável:** Gabriel (backend), Sirlande (telas), Weslley (registros de acesso, dados da nota, segredo na nuvem)
**Criado em:** 15/12/2026
**Origem:** Documento 02 v1.7, RF-059 a RF-065; Documento 08 v1.6, T-12.0 a T-12.7
**Base técnica:** [`docs/referencias/fnrh/`](../referencias/fnrh/README.md), com o manual da API v2 e a Portaria MTur 41/2025

---

## 1. Contexto

O MVP do 4º semestre opera o balcão, mas não cumpre o que a lei cobra do hotel. Hoje:

| # | Situação no código | Requisito |
|---|---|---|
| A | O hóspede tem só nome, CPF, telefone e e-mail. A FNRH exige mais 9 dados (§5.2) | RF-055, RF-059 |
| B | Não há acompanhantes: a reserva conhece só o titular | RF-055, RF-060 |
| C | O usuário do sistema não tem CPF, e a API exige o de quem registra (`cpf_solicitante`) | RF-054, RF-059 |
| D | A reserva não guarda a hora real da entrada e da saída, só as datas previstas | RF-059 |
| E | O `ViaCepAddressProvider` descarta o código IBGE do município | RF-059 |
| F | O hotel não tem Cadastur, horários nem credencial da FNRH | RF-054, RF-061, RF-062 |
| G | O login não deixa registro de acesso | RF-065 |
| H | As chaves do PIX são globais, no `.env`: com dois hotéis, o sinal de ambos cairia na mesma conta | RF-005, RF-026 |

**Impeditivo conhecido.** A chave de produção exige CNPJ de hospedagem e Cadastur regular, que o grupo não tem.
O professor aceitou a simulação nesse caso, desde que o impeditivo fique declarado. A tentativa de obter
a chave de homologação segue em paralelo, com prazo em 15/01/2027.

## 2. Objetivo

O hotel cumpre as obrigações **sem trabalho extra no balcão e sem que uma falha do governo pare a
recepção**. A integração com a FNRH fica pronta pelo manual: passar do simulador para a API real
é trocar configuração, sem mudar código.

## 3. Decisões para o grupo aprovar

| # | Pergunta | Proposta | Motivo |
|---|---|---|---|
| D-1 | Falta dado na ficha: o check-in trava? | **Não.** Entra, e a ficha fica `INCOMPLETE` com a lista do que falta. Exceção: data de nascimento, que é obrigatória | Hóspede no balcão à noite não pode ser barrado por CEP. Sem a data de nascimento, a regra do menor (RF-060) não funciona |
| D-2 | Quem fez o check-in não tem CPF cadastrado? | A ficha fica `INCOMPLETE` até o usuário ter CPF. Nunca usar o de outra pessoa | O manual diz que o CPF "rastreia quem fez o acesso". Um fornecedor de PMS orienta usar o do responsável no Cadastur; a dúvida está no chamado ao Serpro, e trocar a origem do CPF não muda o desenho |
| D-3 | Gênero, raça e deficiência | Padrão "não informado". A tela oferece, não cobra | Raça e deficiência são dados sensíveis (LGPD, art. 5º, II) |
| D-4 | Menor sem CPF nem passaporte | Registrado no sistema e contado em `quantidade_hospede_menor`, sem ficha própria, até o Serpro responder | A API exige documento de todo hóspede; a portaria (arts. 29 e 37) vincula o menor à ficha do responsável |
| D-5 | Chegada antes do horário de entrada | Permitida, com aviso, sem cobrança automática | Quem decide antecipação é o hotel |
| D-6 | Saída depois do horário | A tela avisa, e a recepção decide se lança diária extra | Cobrança automática gera disputa no balcão |
| D-7 | Corrigir ficha já aceita | Fora do sistema: no portal da FNRH. A tela informa isso | O manual não descreve a correção pela API, e a pergunta foi incluída no chamado |
| D-8 | Credenciais de terceiros | **Por hotel**, num só cofre cifrado: FNRH agora e PIX em seguida. No `.env` ficam só o ambiente, os segredos do próprio SaaS e a chave que cifra o cofre | Cada hotel recebe na própria conta e responde pela própria chave. O PIX por hotel é trabalho novo, de 3 a 5 dias-dev, e reduz a margem de ~22% para ~20% |

## 4. Escopo

**Dentro:** RF-059 a RF-065, e os campos que eles exigem do hotel (RF-054), do usuário e da ficha (RF-055). Credenciais por hotel, inclusive do PIX (D-8).

**Fora:**

| Item | Motivo |
|---|---|
| Pré-check-in, QR Code e reserva antecipada na FNRH | O hotel pode usar pelo portal; o RF-059 pede o check-in |
| Cancelamento e *no-show* na FNRH | Só enviamos a partir do check-in, então não há o que cancelar lá |
| Envio do BOH | Não consta na Portaria 41/2025. Reabrir se o Serpro disser o contrário |
| Emissão da NFS-e | Exige certificado digital do hotel (Documento 02, §2.11) |
| Login com gov.br | A integração usa usuário e chave |

## 5. Desenho da FNRH (RF-059)

### 5.1 Fluxo

```
check-in  ─ mesma transação ─► fnrh_submissions (PENDING ou INCOMPLETE)
check-out ─ mesma transação ─► marca a saída a enviar
                                     │
                            worker (FOR UPDATE SKIP LOCKED)
                                     │
                        cliente HTTP único, pelo manual
                                     │
               simulador  │  homologação  │  produção (travada)
```

O simulador é um **servidor HTTP à parte**, não um objeto falso dentro do código. O cliente testado é
o mesmo que falará com o governo.

### 5.2 Dados novos

| Tabela | Campos |
|---|---|
| `guests` | `birth_date`, `nationality`, `document_type`, `document_number`, `gender`, `race`, `disability`, `disability_type`, `social_name`, endereço com `residence_country` e `city_ibge_code` |
| `reservation_guests` (nova) | Titular e acompanhantes, vínculo com o responsável, autorização do menor |
| `reservations` | `checked_in_at`, `checked_out_at`, `travel_reason`, `transport_mode` |
| `users` | `cpf` |
| `tenants` | Horários, Cadastur e dados fiscais |
| `tenant_credentials` (nova) | `tenant_id`, provedor, ambiente e segredo cifrado. Uma linha por hotel, provedor e ambiente |
| `fnrh_submissions` (nova) | `tenant_id`, reserva, quem fez o check-in, situação, tentativas, próxima tentativa, motivo da recusa e ids devolvidos pelo MTur |

`fnrh_submissions` **não guarda cópia do corpo enviado**: ele é montado na hora do envio. Assim não
há uma segunda cópia de dado pessoal para proteger e apagar.

### 5.3 Configuração

| Variável | Valores |
|---|---|
| `FNRH_PROVIDER` | `off`, `simulator`, `homologation`, `production`. Valor desconhecido impede o boot |
| `FNRH_SIMULATOR_URL` | Endereço do simulador. Só vale com `simulator` |
| `FNRH_PRODUCTION_ALLOWED` | `production` só sobe com `true` |
| `CREDENTIALS_KEY` | Chave que cifra o cofre de credenciais dos hotéis. Obrigatória se o provider não for `off` |

Os endereços do governo ficam fixos no código, por provider: endereço livre permitiria desviar dado
de hóspede e credencial para outro servidor.

A credencial é **por hotel**, cifrada com AES-256-GCM e amarrada ao `tenant_id`, ao provedor e ao ambiente. Uma
chave de homologação nunca é usada em produção.

### 5.4 Situações do envio

| Situação | Quando | Próximo passo |
|---|---|---|
| `INCOMPLETE` | Falta dado obrigatório, CPF do usuário ou credencial | Vira `PENDING` ao completar |
| `PENDING` | Pronta, ou aguardando nova tentativa | O worker envia |
| `SENT` | Check-in aceito | Aguarda a saída |
| `COMPLETED` | Check-out aceito | Fim |
| `REJECTED` | 400 ou 404 do MTur, com o motivo | Corrigir e reenviar |
| `BLOCKED` | 401 ou 403: credencial recusada | Para os envios **daquele hotel** e avisa o `ADMIN` |

- **500, timeout e rede:** nova tentativa com espera crescente, sem desistir.
- **Timeout:** pode ter gravado lá. Antes de reenviar, consultar `GET /reservas` pelo `numero_reserva`.
- **Ordem:** o check-out só sai depois de o check-in ser aceito.

## 6. Critérios de aceite

### Configuração e ficha (RF-054, RF-055)
- **CA-12.a** A chave da FNRH é gravada cifrada, não volta em nenhuma resposta da API e só o `ADMIN` altera.
- **CA-12.b** Usuário com CPF inválido → 400. Usuário sem CPF continua entrando no sistema.
- **CA-12.c** Estrangeiro é cadastrado com passaporte e sem CPF. Brasileiro continua com a validação atual do CPF.
- **CA-12.d** A busca por CEP devolve também o código IBGE do município.

### FNRH (RF-059)
- **CA-12.e** Com a FNRH fora do ar, o check-in responde como hoje, e a ficha é enviada quando ela volta.
- **CA-12.f** Se o check-in falha e é desfeito, nenhum envio fica registrado.
- **CA-12.g** O corpo enviado tem todos os campos obrigatórios das páginas 46 a 49 do manual, e o simulador recusa com 400 se faltar algum.
- **CA-12.h** Timeout depois de o MTur gravar não cria uma segunda hospedagem.
- **CA-12.i** Com dois processos enviando ao mesmo tempo, cada ficha sai uma vez.
- **CA-12.j** 401 para só os envios do hotel afetado. A credencial de um hotel nunca é usada por outro.
- **CA-12.k** A reserva mostra a situação da ficha e o motivo da recusa; a recusada pode ser reenviada depois de corrigida.
- **CA-12.l** O check-out é enviado com a hora real da saída, em texto puro e UTC.
- **CA-12.m** Chave, CPF, documento e nome não aparecem em log.
- **CA-12.n** Trocar simulador por homologação muda só variável de ambiente e credencial. Com a chave, os mesmos testes de contrato rodam lá; sem ela, o impeditivo fica registrado no Documento 08.

### PIX por hotel (D-8)
- **CA-12.aa** A cobrança usa a credencial do hotel da reserva. Hotel sem credencial não cobra com a de outro: a reserva direta informa que o pagamento está indisponível.
- **CA-12.ab** O webhook identifica o hotel e valida o token dele antes de qualquer efeito. Token de um hotel não confirma pagamento de outro.
- **CA-12.ac** A demonstração com o provider simulado continua sem credencial.

### Menores (RF-060)
- **CA-12.o** Menor sem responsável na estadia nem autorização → 422 com `MINOR_WITHOUT_AUTHORIZATION`, sem mudar reserva nem quarto.
- **CA-12.p** Desacompanhado só entra com autorização registrada: quem autoriza, documento, vínculo e tipo (firma reconhecida ou judicial).
- **CA-12.q** A idade é a da data do check-in. Quem completa 18 anos no dia é maior.

### Cadastur (RF-061)
- **CA-12.r** O `ADMIN` vê o aviso a partir de 30 dias antes do vencimento e depois de vencido. O aviso não bloqueia a operação.

### Horários e diária (RF-062)
- **CA-12.s** O hotel define os horários de entrada e saída, e o cálculo usa o fuso do hotel.
- **CA-12.t** A chegada de madrugada no dia da saída é aceita até o horário de saída. Hoje ela cai em `RESERVATION_EXPIRED`.
- **CA-12.u** Entrada antecipada e saída atrasada avisam e não cobram sozinhas. O total das reservas existentes não muda.

### Dados da nota (RF-063)
- **CA-12.v** Conta fechada gera o resumo fiscal com hotel, tomador, serviço, valores por natureza, IBS, CBS e tributos aproximados, e exporta. Dado fiscal ausente é listado, não inventado. A tela diz que o sistema não emite a nota.

### Direitos do titular (RF-064)
- **CA-12.w** O `ADMIN` exporta os dados do hóspede, inclusive ficha e acompanhantes.
- **CA-12.x** A eliminação anonimiza o cadastro, preserva o que a lei obriga a guardar, registra quem fez e recusa hóspede com estadia ativa ou ficha ainda não enviada.

### Registros de acesso (RF-065)
- **CA-12.y** Cada login e renovação grava data em UTC, IP e porta, só em caso de sucesso. A falha de gravação não impede o login.
- **CA-12.z** Registros com mais de 6 meses são apagados automaticamente, e só o `ADMIN` consulta os do próprio hotel.

### O que não muda
Roteiro de demonstração (`pnpm e2e`), permissões do garçom, reserva pública e contratos atuais da
API. Com `FNRH_PROVIDER=off`, o check-in se comporta como hoje.

## 7. Tarefas

| Tarefa | O quê | Quem | Sprint | CA |
|---|---|---|---|---|
| T-12.1 | Estudo da API ✅ e credencial de homologação | Gabriel · Weslley | S15 | n |
| T-05.8 | Hotel, usuários, credencial cifrada e aviso do Cadastur | Gabriel · Sirlande | S16–S17 | a, b, r |
| T-12.4 A | Cliente, simulador, fila e worker, com ficha mínima | Gabriel | S17 | e–j, l, m |
| T-12.8 | PIX por hotel, usando o mesmo cofre (nova, depende da D-8) | Gabriel · Weslley | S18–S19 | aa–ac |
| T-12.2 | Horários, janela do check-in e diária | Gabriel | S18 | s, t, u |
| T-12.7 | Registros de acesso | Weslley | S17 | y, z |
| T-05.10 | Ficha completa e acompanhantes | Gabriel · Sirlande | S20–S22 | c, d |
| T-12.3 | Menores | Gabriel · Sirlande | S20–S22 | o, p, q |
| T-12.4 B | Envio com a ficha completa e situação na reserva | Gabriel · Sirlande | S22–S24 | g, k, n |
| T-06.11 | Direitos do titular | Gabriel · Sirlande | S25–S26 | w, x |
| T-12.6 | Revisão legal cruzada, feita por quem não implementou | todos | S26 | todos |
| T-12.5 | Dados da nota | Weslley · Sirlande | S29–S30 | v |

Cada tarefa é dividida em PRs de até 3 dias, com `qa-redteam` antes do merge.

## 8. Riscos e dúvidas em aberto

| Item | Tratamento |
|---|---|
| Chave de homologação pode não sair | Simulador, com o impeditivo no Documento 08. Evidência em [`PEDIDO_DE_CREDENCIAL.md`](../referencias/fnrh/PEDIDO_DE_CREDENCIAL.md) |
| O simulador pode divergir da API real, porque nasce do nosso entendimento do manual | Testes de contrato que também rodam na homologação; inconsistências do manual listadas no resumo |
| O Congresso pode suspender a portaria (PDL 268 e 273/2026) | Situação não confirmada em 15/12. Conferir no Senado antes da T-12.4 B; se cair, `FNRH_PROVIDER=off` |
| Prazo de guarda da ficha não está na portaria | Guardar enquanto houver obrigação legal; conferir na T-12.6 |
| Regra da diária de 24 horas | Conferir na T-12.6 se há regulamentação do MTur posterior à Lei 11.771 sobre horários e limpeza |

## 9. Ajustes nos documentos oficiais, depois da aprovação

- **Documento 02:** CPF do usuário (RF-054), gênero, raça, deficiência, transporte e município (RF-055), envio da saída (RF-059) e tipo da autorização (RF-060).
- **Documento 04:** tabelas `fnrh_submissions`, `tenant_credentials` e campos do §5.2.
- **Documento 02, RF-059:** trocar o Decreto 7.381/2010 pelo 13.197/2026, que o revogou em 07/12/2026.
- **Documento 08:** T-12.8, início real em 15/12, calendário e a regra do professor sobre impeditivo legal.
