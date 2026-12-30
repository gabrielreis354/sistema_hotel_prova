# SPEC-12 — Obrigações legais do hotel

**Prioridade:** 🔴 Crítica. São deveres que a lei impõe ao hotel que usa o sistema
**Estado:** 🟢 Aprovada pelos três em 20/12/2026, nos comentários do [#247](https://github.com/gabrielreis354/sistema_hotel_prova/pull/247). A D-13 foi aprovada com condição (§3)
**Responsável:** Gabriel (backend), Sirlande (telas), Weslley (registros de acesso, dados da nota, segredo na nuvem)
**Criado em:** 15/12/2026 · **Revisado em:** 16/12/2026, depois do [`qa-redteam`](../qa/redteam_spec12_16dez2026.md), e em 21/12/2026, com a norma da diária e a T-12.2 entregue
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

## 3. Decisões do grupo

✏️ reescrita e 🆕 nova, na revisão de 16/12. **Aprovadas em 20/12/2026** por Gabriel, Weslley e Sirlande.

**Resultado da D-13:** a T-12.8 entra. O PWA (T-05.14) fica, desde que o ponto de controle feche a redistribuição das
tarefas de tela, com nome e sprint. Se a conta não fechar, o PWA sai, como o item 1 da ordem de corte do Documento 08.

**Revisão do schema:** quem mexer no `db/schema.sql` ou nos Models marca Sirlande no PR. Esse trabalho ainda não está
estimado na §7 e entra na conta da margem na próxima versão do Documento 08.

| # | Pergunta | Proposta | Motivo |
|---|---|---|---|
| D-1 ✏️ | Falta dado na ficha: o check-in trava? | **Não.** Entra, e a ficha do hóspede fica `INCOMPLETE` com a lista do que falta. Exceção: a data de nascimento do titular e dos acompanhantes, exigida com qualquer `FNRH_PROVIDER`, porque a regra do menor vem do ECA. Sem ela: 422 `BIRTH_DATE_REQUIRED`, e a tela pede o dado no próprio diálogo de check-in | Hóspede no balcão à noite não pode ser barrado por CEP. Sem a data de nascimento, a regra do menor (RF-060) não funciona |
| D-2 | Quem fez o check-in não tem CPF cadastrado? | A ficha fica `INCOMPLETE` até o usuário ter CPF. Nunca usar o de outra pessoa | O manual diz que o CPF "rastreia quem fez o acesso". Um fornecedor de PMS orienta usar o do responsável no Cadastur; a dúvida está no chamado ao Serpro, e trocar a origem do CPF não muda o desenho |
| D-3 | Gênero, raça e deficiência | Padrão "não informado". A tela oferece, não cobra | Raça e deficiência são dados sensíveis (LGPD, art. 5º, II) |
| D-4 ✏️ | Menor sem CPF nem passaporte | **Acompanhado:** registrado no sistema, vinculado ao responsável e contado em `quantidade_hospede_menor`, sem ficha própria. **Desacompanhado:** a ficha fica `INCOMPLETE`, com aviso ao `ADMIN` para registrar no portal. Vale até o Serpro responder | A API exige documento de todo hóspede; a portaria (arts. 29 e 37) vincula o menor à ficha do responsável |
| D-5 | Chegada antes do horário de entrada | Permitida, com aviso, sem cobrança automática | Quem decide antecipação é o hotel |
| D-6 | Saída depois do horário | A tela avisa, e a recepção decide se lança diária extra | Cobrança automática gera disputa no balcão |
| D-7 ✏️ | A estadia ou a ficha muda depois do envio | **Datas e quantidades:** vão ao MTur pela mesma fila. **Dado pessoal de ficha aceita:** a tela marca "divergente do MTur" e orienta a correção no portal. **Troca de titular depois do envio:** 409 | `PUT /reservas/{id}` altera datas e quantidades. Para os dados da pessoa, o manual da API não descreve correção, e o portal bloqueia nome, documento e nascimento; a pergunta está no chamado |
| D-8 ✏️ | Credenciais de terceiros | **Por hotel**, num só cofre cifrado: FNRH agora e PIX em seguida. Trocar a credencial do PIX mantém a anterior, só para consulta, cancelamento e webhook, até as cobranças dela terminarem. Cada hotel tem a própria URL de webhook | Cada hotel recebe na própria conta e responde pela própria chave. Sem guardar a anterior, quem paga um QR emitido antes da troca não tem a reserva confirmada |
| D-9 🆕 | Acompanhante que chega depois e hóspede que sai antes | **Entram no envio**, cada um com a própria ficha | É rotina de pousada, e o RF-059 pede a ficha de cada hóspede |
| D-10 🆕 | Reserva-bloco de evento (B2B) | A recepção cadastra os hóspedes **por quarto**. O representante da empresa só vira hóspede se a recepção confirmar que ele se hospeda | O titular do bloco é o representante. Sem a regra, iria ao governo uma ficha só, talvez de quem nem se hospedou |
| D-11 🆕 | Quem conta como responsável pelo menor | Pai, mãe, tutor, guardião ou curador, com o documento conferido. Outro adulto, inclusive avós e tios sem guarda, precisa de autorização | O ECA (art. 82) e a portaria (art. 37) falam em pais ou responsável. O alcance para avós e tios é conferido na T-12.6 |
| D-12 🆕 | Esperar antes de enviar? | **Sim, 15 minutos** depois do check-in | Check-in na linha errada viraria ficha oficial em segundos, e a API só cancela reserva ainda não iniciada |
| D-13 🆕 | O PIX por hotel (T-12.8) entra? O que sai? | **Aprovada com condição, ver acima.** Proposta original: entra **se o PWA (T-05.14) sair**. Senão, um único hotel usa PIX real, o sistema recusa cobrança dos demais e a limitação é registrada | A margem já está abaixo do limite do grupo (§7.1) |
| D-14 🆕 | A recepção vê os dados fiscais do hotel? | **Sim, só leitura.** Alterar e ver credenciais é só do `ADMIN` | Precisa deles em recibo, e são dados da empresa. O código já faz assim |
| D-15 🆕 | CPF de usuário excluído | Guardado até a última ficha que ele registrou terminar, e então apagado. Nome e id ficam, para a trilha | Hoje a exclusão é lógica e o CPF fica para sempre. Se a lei pedir prazo maior, a T-12.6 ajusta |
| D-16 🆕 | Registrar quem trocou uma credencial? | **Sim:** quem, quando, provedor, ambiente e ação, nunca o valor. No PIX, os outros `ADMIN` são avisados | Trocar a conta do PIX desvia o dinheiro do hotel |
| D-17 🆕 | Sem reserva, chegando de madrugada | Até o horário de saída, a recepção pode lançar a entrada no dia anterior, com confirmação | Hoje a entrada no passado é recusada (RF-058): quem chega às 01:30 do dia 15 e sai ao meio-dia do dia 16 paga uma diária por 34 horas |

## 4. Escopo

**Dentro:** RF-059 a RF-065, e os campos que eles exigem do hotel (RF-054), do usuário e da ficha (RF-055). Credenciais por hotel, inclusive do PIX (D-8).

**Fora:**

| Item | Motivo |
|---|---|
| Pré-check-in, QR Code e reserva antecipada na FNRH | O hotel pode usar pelo portal; o RF-059 pede o check-in |
| Cancelamento e *no-show* na FNRH | Só enviamos a partir do check-in, então não há o que cancelar lá |
| Desfazer check-in | Operação nova na máquina de estados. Os 15 minutos da D-12 cobrem o engano mais comum: a troca de titular |
| *Day use* | É conta sem reserva e sem pernoite; não gera ficha |
| Hotel fora do horário de Brasília | O fuso é uma constante do sistema (`hotelTimezone.js`). Limitação declarada: em Manaus, o dia vira uma hora adiantado |
| Envio do BOH | Não consta na Portaria 41/2025. Reabrir se o Serpro disser o contrário |
| Emissão da NFS-e | Exige certificado digital do hotel (Documento 02, §2.11) |
| Login com gov.br | A integração usa usuário e chave |

## 5. Desenho da FNRH (RF-059)

### 5.1 Fluxo

```
check-in, acompanhante ─ mesma transação ─► fnrh_submissions (uma linha por hóspede)
mudança de datas       ─ mesma transação ─► fnrh_stays (atualização a enviar)
saída, individual ou não ─ mesma transação ─► marca a saída a enviar
                                     │
                   worker (15 min depois do check-in)
                                     │
                        cliente HTTP único, pelo manual
                                     │
               simulador  │  homologação  │  produção (travada)
```

O simulador é um **servidor HTTP à parte**, não um objeto falso dentro do código. O cliente testado é
o mesmo que falará com o governo.

| Momento | Rota do manual |
|---|---|
| Primeiro envio | `POST /hospedagem/registrar`, com os hóspedes já completos. Cria a reserva no MTur |
| Quem se completa ou chega depois | `GET /pessoas/documento/{tipo}/{numero}`, `POST /pessoas` se não existir, e `POST /reservas/{id}/hospedes` |
| Datas ou quantidades mudaram | `PUT /reservas/{id}`, que substitui todos os campos da reserva |
| Saída de um hóspede | `PATCH /hospedes/{id}/checkout` |
| Saída de todos | `POST /reservas/{id}/checkout` |

- **Posse da tarefa:** o worker marca a tentativa numa transação curta (`FOR UPDATE SKIP LOCKED`), com
  prazo de posse, e chama o MTur **fora** dela. Governo lento não prende conexão do banco.
- **Antes de toda nova tentativa**, por qualquer motivo, consulta o que já foi gravado: `GET /reservas` pelo
  `numero_reserva`, comparado por igualdade, e `GET /reservas/{id}/hospedes` para recuperar os ids.
- **O menor espera o responsável:** a ficha dele só sai depois da do responsável, porque a rota pede o id.

### 5.2 Dados novos

| Tabela | Campos |
|---|---|
| `guests` | `birth_date`, `nationality`, `document_type`, `document_number`, `gender`, `gender_description` (exigido com gênero `OUTRO`), `race`, `disability`, `disability_type`, `social_name`, endereço com `residence_country` e `city_ibge_code` |
| `reservation_guests` (nova) | Acompanhantes, com quarto, entrada e saída individuais, vínculo com o responsável, quem conferiu o documento e a autorização do menor. O titular continua em `reservations.guest_id` (Documento 04, §4.19) |
| `reservations` | `checked_in_at`, `checked_out_at`, `travel_reason`, `transport_mode` |
| `users` | `cpf` |
| `tenants` | Horários, Cadastur e dados fiscais |
| `tenant_credentials` (nova) | `tenant_id`, provedor, ambiente e segredo cifrado. Uma linha por hotel, provedor e ambiente |
| `fnrh_stays` (nova) | Uma linha por reserva: ambiente, id da reserva no MTur e atualização de datas pendente |
| `fnrh_submissions` (nova) | **Uma linha por hóspede da estadia**: hóspede, ambiente, quem fez o registro, situação, tentativas, próxima tentativa, posse, motivo da recusa e ids do MTur |

`fnrh_submissions` **não guarda cópia do corpo enviado**: ele é montado na hora do envio. Assim não
há uma segunda cópia de dado pessoal para proteger e apagar.

**Quem vê o quê.** Raça, deficiência, motivo da viagem e documento do menor só saem no endpoint da ficha.
Não aparecem em lista, detalhe da reserva, evento nem log. O motivo da viagem entra na regra porque aceita
`RELIGIAO` e `SAUDE`. Base legal do envio: obrigação legal (LGPD, art. 7º, II, e art. 11, II, "a"); para
menores, também o art. 14. O enquadramento é conferido na T-12.6.

Motivo da viagem e meio de transporte ficam na reserva e valem para todos os hóspedes dela.

### 5.3 Configuração

| Variável | Valores |
|---|---|
| `FNRH_PROVIDER` | `off`, `simulator`, `homologation`, `production`. Valor desconhecido impede o boot |
| `FNRH_SIMULATOR_URL` | Endereço do simulador. Só vale com `simulator` |
| `FNRH_PRODUCTION_ALLOWED` | `production` só sobe com `true` |
| `CREDENTIALS_KEY` | Chave que cifra o cofre. Obrigatória se a FNRH não for `off` ou, a partir da T-12.8, se o PIX não for simulado |
| `CREDENTIALS_KEY_PREVIOUS` | Chave anterior, só para leitura durante a rotação. Um comando regrava o cofre com a nova |

Os endereços do governo ficam fixos no código, por provider: endereço livre permitiria desviar dado
de hóspede e credencial para outro servidor.

A credencial é **por hotel**, cifrada com AES-256-GCM e amarrada ao `tenant_id`, ao provedor e ao ambiente. Uma
chave de homologação nunca é usada em produção. Credencial que não abre mais aparece como `UNREADABLE`,
suspende os envios do hotel e avisa o `ADMIN` para gravá-la de novo.

**Ativação por hotel.** `FNRH_PROVIDER` é do servidor; quem liga o envio é o `ADMIN` de cada hotel, com data e
hora de início. Só entram check-ins posteriores. Para as estadias em curso, a tela lista o que registrar no
portal. Sem ativação, o check-in não cria linha na fila. Assim, gravar a chave não dispara fichas antigas.

**Ambiente na fila.** Cada linha guarda o ambiente em que nasceu, e o worker só envia as do ambiente ativo:
ficha do simulador nunca vai ao governo.

### 5.4 Situações do envio

| Situação | Quando | Próximo passo |
|---|---|---|
| `INCOMPLETE` | Falta dado obrigatório ou o CPF do usuário | Vira `PENDING` ao completar |
| `PENDING` | Pronta, ou aguardando nova tentativa | O worker envia |
| `SENT` | Check-in aceito | Aguarda a saída |
| `COMPLETED` | Check-out aceito | Fim |
| `REJECTED` | 400 ou 404 do MTur, com o motivo | Corrigir e reenviar, ou o `ADMIN` encerra com justificativa |
| `BLOCKED` | 401, credencial `UNREADABLE` ou ausente: suspende os envios **daquele hotel** e avisa o `ADMIN` | Gravar credencial nova devolve tudo a `PENDING` |
| `CLOSED` | Encerrada pelo `ADMIN`, com justificativa (registrada no portal, por exemplo) | Fim |

- **500, timeout e rede:** nova tentativa com espera crescente, sem desistir. O erro de uma ficha não atrasa as outras.
- **403:** pode ser da chave ou do CPF de quem registrou. Vale só para a ficha até dois usuários diferentes receberem 403; então bloqueia o hotel. Confirmar o comportamento na homologação.
- **Ficha há mais de 24 horas sem envio:** aviso ao `ADMIN` e contagem em `/metrics`.
- **Cadastur vencido:** o envio continua. Se o MTur recusar, o aviso cita o Cadastur. A dúvida vai no chamado.
- **Ordem:** o check-out só sai depois de o check-in ser aceito.

## 6. Critérios de aceite

### Configuração e ficha (RF-054, RF-055)
- **CA-12.a** A chave da FNRH é gravada cifrada, não volta em nenhuma resposta da API e só o `ADMIN` altera.
- **CA-12.b** Usuário com CPF inválido → 400. Usuário sem CPF continua entrando no sistema.
- **CA-12.ad** A recepção cadastra acompanhantes no check-in e durante a estadia, cada um com o quarto.
- **CA-12.ae** Usuário excluído com ficha em andamento mantém o CPF até ela terminar; depois, o CPF é apagado, e nome e id ficam.
- **CA-12.af** Gravar ou remover credencial registra quem, quando e qual, sem o valor.
- **CA-12.ag** Depois da rotação da `CREDENTIALS_KEY`, as credenciais continuam abrindo. A que não abre aparece como `UNREADABLE`.
- **CA-12.c** Estrangeiro é cadastrado com passaporte e sem CPF. Brasileiro continua com a validação atual do CPF.
- **CA-12.d** A busca por CEP devolve também o código IBGE do município.

### FNRH (RF-059)
- **CA-12.e** Com a FNRH fora do ar, o check-in responde igual e no mesmo tempo, e a ficha é enviada quando ela volta.
- **CA-12.f** Se o check-in falha e é desfeito, nenhum envio fica registrado.
- **CA-12.g** O corpo enviado tem todos os campos obrigatórios das páginas 46 a 49 do manual, inclusive os condicionais (menor sem responsável, CEP sem logradouro, Brasil sem município, gênero `OUTRO` sem descrição). O simulador recusa com 400 se faltar algum.
- **CA-12.h** Timeout ou queda do nosso processo depois de o MTur gravar não cria uma segunda hospedagem nem marca como recusada a ficha aceita.
- **CA-12.i** Com dois processos enviando ao mesmo tempo, cada ficha sai uma vez.
- **CA-12.j** 401 para só os envios do hotel afetado, e gravar credencial nova os retoma. A credencial de um hotel nunca é usada por outro.
- **CA-12.k** A reserva mostra a situação da ficha e o motivo da recusa; a recusada pode ser reenviada depois de corrigida.
- **CA-12.l** O check-out é enviado com a hora real da saída, em texto puro e UTC.
- **CA-12.m** Chave, CPF, documento e nome não aparecem em log.
- **CA-12.n** Trocar simulador por homologação muda só variável de ambiente e credencial. Com a chave, os mesmos testes de contrato rodam lá; sem ela, o impeditivo fica registrado no Documento 08.
- **CA-12.ah** Na família com um hóspede incompleto, os outros são enviados. Completar o que falta envia só aquele.
- **CA-12.ai** Quem chega depois e quem sai antes são enviados com o próprio horário.
- **CA-12.aj** Estender ou encurtar a estadia já enviada atualiza a data de saída no simulador.
- **CA-12.ak** Nada é enviado antes de 15 minutos. Nesse prazo, trocar o titular atualiza a ficha; depois do envio, a troca responde 409.
- **CA-12.al** Hotel não ativado não gera ficha, ativar não envia check-ins anteriores, e ficha do simulador não sai em outro ambiente.
- **CA-12.am** Check-in com dado faltando entra e lista o que falta. Sem o CPF do usuário, a ficha fica `INCOMPLETE`, completar o CPF a libera, e o de outra pessoa nunca é usado.
- **CA-12.an** Gênero, raça e deficiência nascem como "não informado". Os dados sensíveis do §5.2 não saem em lista, detalhe da reserva, evento nem log.
- **CA-12.ao** Na reserva-bloco, o representante não é enviado sem confirmação de que se hospeda.
- **CA-12.ap** Ficha parada há mais de 24 horas avisa o `ADMIN`, e uma ficha que sempre falha não atrasa as outras.

### PIX por hotel (D-8)
- **CA-12.aa** A cobrança usa a credencial do hotel da reserva. Hotel sem credencial não cobra com a de outro: a reserva direta informa que o pagamento está indisponível.
- **CA-12.ab** O webhook identifica o hotel e valida o token dele antes de qualquer efeito. Token de um hotel não confirma pagamento de outro.
- **CA-12.ac** A demonstração com o provider simulado continua sem credencial.
- **CA-12.aq** Cobrança criada antes da troca da credencial, e paga depois, confirma a reserva. Cancelar a reserva cancela essa cobrança.
- **CA-12.ar** As cobranças abertas na conta global no dia da migração terminam nela.

### Menores (RF-060)
- **CA-12.as** Check-in sem a data de nascimento de alguém → 422 `BIRTH_DATE_REQUIRED`, com quem falta, com qualquer `FNRH_PROVIDER`.
- **CA-12.at** Adulto sem vínculo legal na mesma reserva não libera o menor. Responsável em outra reserva em curso do mesmo hotel libera.
- **CA-12.au** O check-in pergunta se há menores ou pessoa legalmente incapaz, que segue a mesma regra (portaria, art. 37). Menor acompanhado sem documento entra na contagem; desacompanhado sem documento avisa o `ADMIN`.
- **CA-12.o** Menor sem responsável na estadia nem autorização → 422 com `MINOR_WITHOUT_AUTHORIZATION`, sem mudar reserva nem quarto.
- **CA-12.p** Desacompanhado só entra com autorização registrada: quem autoriza, documento, vínculo e tipo (firma reconhecida ou judicial).
- **CA-12.q** A idade é a da data do check-in. Quem completa 18 anos no dia é maior.

### Cadastur (RF-061)
- **CA-12.r** O `ADMIN` vê o aviso a partir de 30 dias antes do vencimento e depois de vencido. O aviso não bloqueia a operação.

### Horários e diária (RF-062)

**Norma:** a Lei 11.771/2008, art. 23, §6º (incluído pela Lei 14.978/2024), foi regulamentada pela **Portaria MTur
28/2025**, publicada em 17/09/2025 e em vigor desde 15/12/2025:
- a diária é de 24 horas, e até 3 delas podem ir para a limpeza, então o hóspede fica no mínimo 21 horas;
- cada hotel define os próprios horários e os informa antes da contratação;
- entrada antecipada e saída tardia só podem ser cobradas se o valor e a regra foram informados antes.

Fonte: [guia do Ministério do Turismo](https://www.gov.br/turismo/pt-br/assuntos/noticias/ministerio-do-turismo-explica-novas-regras-de-entrada-e-saida-em-meios-de-hospedagem),
conferido em 21/12/2026. Um [artigo da Conjur de 01/04/2026](https://conjur.com.br/2026-abr-01/a-ilegalidade-e-a-inconstitucionalidade-da-portaria-mtur-no-28-2025-analise-a-luz-do-decreto-no-7-381-2010-e-do-principio-da-legalidade/)
questiona a legalidade da portaria; não foi achada decisão judicial. Reconferir na T-12.6.

Decisões do Gabriel de 21/12/2026, na T-12.2:
- **1a:** cobrar leva o valor, que entra na conta da estadia;
- **2a:** a política do hotel é um texto mostrado na página pública;
- **3a:** sem horário de saída cadastrado, vale 12:00. Em 29/12/2026 o Sirlande estendeu: a regra das 3 horas também conta das 12:00.

- **CA-12.s** O hotel define os horários de entrada e saída, e a página pública os mostra, com a política de entrada antecipada e saída tardia. A entrada não pode ficar mais de 3 horas depois da saída, ou das 12:00 sem saída cadastrada. O cálculo usa o horário de Brasília (§4). ✅ #261
- **CA-12.t** A chegada de madrugada no dia da saída é aceita até o horário de saída do hotel, ou 12:00 sem horário cadastrado. ✅ #261
- **CA-12.u** Entrada antecipada e saída atrasada avisam e não cobram sozinhas. O total das reservas existentes não muda, e fica registrado quem decidiu cobrar ou não. A decisão só é pedida quando o hotel cadastrou o horário **e** a política, porque a portaria só permite cobrar o que foi informado. ✅ #261 na API; as telas ficam com o Sirlande
- **CA-12.av** Até o horário de saída, quem chega sem reserva pode entrar com a data do dia anterior, com confirmação da recepção. Depois dele, a entrada no passado continua recusada. ✅ #261 na API; a tela de confirmação fica com o Sirlande

### Dados da nota (RF-063)
- **CA-12.v** Conta fechada gera o resumo fiscal com hotel, tomador (pessoa ou empresa), serviço e valores por natureza. IBS, CBS e tributos aproximados usam alíquotas informadas pelo `ADMIN`, com vigência e fonte; sem elas, saem como "não informado". Dado ausente é listado, não inventado. A tela diz que o sistema não emite a nota.
- **CA-12.aw** O resumo é exportado em CSV e PDF, com os mesmos valores da tela.

### Direitos do titular (RF-064)
- **CA-12.w** O `ADMIN` exporta os dados do hóspede: cadastro, ficha, acompanhantes, reservas e pagamentos.
- **CA-12.x** A eliminação anonimiza o cadastro, preserva o que a lei obriga a guardar, registra quem fez e recusa hóspede com estadia ativa. Ficha pendente não impede o pedido: ele fica registrado, com data, e é executado quando a ficha termina ou o `ADMIN` a encerra. O nome some também do `analytics-service`, e a resposta informa que a cópia no MTur se pede a ele.

### Registros de acesso (RF-065)
- **CA-12.y** Cada login e renovação grava data em UTC, IP e porta **do cliente**, entregues pelo nginx e aceitos só dele, só em caso de sucesso. A falha de gravação não impede o login.
- **CA-12.z** Registros com mais de 6 meses são apagados automaticamente, salvo os suspensos por requisição formal (Marco Civil, art. 15, §2º), e só o `ADMIN` consulta os do próprio hotel.

### O que não muda
Permissões do garçom, reserva pública e os passos do roteiro de demonstração. Com `FNRH_PROVIDER=off`,
nada é enviado nem entra na fila.

**O contrato do check-in muda em dois pontos**, com qualquer provider: `BIRTH_DATE_REQUIRED` e
`MINOR_WITHOUT_AUTHORIZATION`. O seed e o `pnpm e2e` são ajustados no mesmo PR que os criar, para a
demonstração não parar.

## 7. Tarefas

| Tarefa | O quê | Quem | Sprint | Dias-dev | CA |
|---|---|---|---|---|---|
| T-12.1 | Estudo da API ✅ e credencial de homologação | Gabriel · Weslley | S15 | 3 | n |
| T-05.8 | Hotel, usuários, credencial cifrada e aviso do Cadastur. API ✅, telas pendentes | Gabriel · Sirlande | S16–S17 | 13 | a, b, d, r |
| T-12.4 A | Cliente, simulador, fila e worker, provados com dados de teste gravados no banco. ✅ #259 | Gabriel | S17–S18 | 16 com a B | e, f, h, i, j, l, m, al, ap |
| T-12.8 | PIX por hotel, usando o mesmo cofre (liberada pela D-13) | Gabriel · Weslley | S18–S19 | 5 | aa–ac, af, ag, aq, ar |
| T-12.2 | Horários, janela do check-in e diária (Portaria MTur 28/2025). API ✅ #261, telas pendentes | Gabriel | S18 | 3 | s, t, u, av |
| T-12.7 | Registros de acesso, com o ajuste do nginx e do Express | Weslley | S17 | 2 | y, z |
| T-05.10 | Ficha completa e acompanhantes | Gabriel · Sirlande | S20–S22 | 7 | c, ad, an |
| T-12.3 | Menores e pessoa legalmente incapaz | Gabriel · Sirlande | S20–S22 | 7 | o, p, q, as, at, au |
| T-12.4 B | Envio com a ficha completa, por hóspede, e situação na reserva | Gabriel · Sirlande | S22–S24 | na T-12.4 A | g, k, n, ae, ah–ak, am, ao |
| T-06.11 | Direitos do titular | Gabriel · Sirlande | S25–S26 | 6 | w, x |
| T-12.6 | Revisão legal cruzada, feita por quem não implementou | todos | S26 | 2 | todos |
| T-12.5 | Dados da nota | Weslley · Sirlande | S29–S30 | 4 | v, aw |

### 7.1 Margem

As estimativas são as do Documento 08 v1.6, menos três: T-12.4 (de 13 para 16) e T-12.3 (de 6 para 7), pelo que
a revisão de 16/12 acrescentou, e a T-12.8 (5, nova). São estimativas desta SPEC, a confirmar com o grupo.

| Situação | Capacidade | Comprometido | Margem |
|---|---|---|---|
| Documento 08 v1.6 (26/11) | ~193 | 137 | 29% |
| Depois das 2 semanas perdidas (8,4 por semana) | ~176 | 137 | 22% |
| Com esta SPEC inteira | ~176 | 146 | 17% |
| Com esta SPEC, sem o PWA (T-05.14, 5 dias) | ~176 | 141 | 20% |
| Com esta SPEC, sem a T-12.8 e sem o PWA | ~176 | 136 | 23% |

**O limite do grupo é 30%, e nenhuma combinação acima o atinge.** A SPEC-12 é obrigação legal e não se corta
(Documento 08), então o resto do corte precisa sair de outras tarefas. O grupo decide isso no ponto de controle.

Cada tarefa é dividida em PRs de até 3 dias, com `qa-redteam` antes do merge.

## 8. Riscos e dúvidas em aberto

| Item | Tratamento |
|---|---|
| Chave de homologação pode não sair | Simulador, com o impeditivo no Documento 08. Evidência em [`PEDIDO_DE_CREDENCIAL.md`](../referencias/fnrh/PEDIDO_DE_CREDENCIAL.md) |
| O simulador pode divergir da API real, porque nasce do nosso entendimento do manual | Testes de contrato que também rodam na homologação; inconsistências do manual listadas no resumo |
| O Congresso pode suspender a portaria (PDL 268, em parte, e 273/2026, inteira) | Em 16/12, os dados abertos do Senado não registravam deliberação. Conferir de novo antes da T-12.4 B; se cair, `FNRH_PROVIDER=off` |
| Prazo de guarda da ficha não está na portaria | Guardar enquanto houver obrigação legal; conferir na T-12.6 |
| Regra da diária de 24 horas | **Resolvido em 21/12:** a norma é a Portaria MTur 28/2025, que limita a limpeza a 3 horas (CA-12.s). Resta a dúvida de legalidade levantada pela Conjur, a conferir na T-12.6 |
| A portaria (art. 39) trata dos termos apresentados ao hóspede | Conferir na T-12.6 se a obrigação alcança quem usa um PMS |
| A Portaria MTur 4/2026 alterou a 41/2025 | Só a versão original está salva. Salvar a vigente antes da T-12.4 B |
| Regras de IBS e CBS para hotelaria em 2027 | Conferir a fonte antes da T-12.5 |
| O simulador não prova o comportamento de 403 nem de número repetido | Conferir primeiro esses dois casos quando houver credencial |

## 9. Ajustes nos documentos oficiais, depois da aprovação

- **Documento 02:** CPF do usuário (RF-054), gênero, raça, deficiência, transporte e município (RF-055), envio da saída (RF-059) e tipo da autorização (RF-060).
- **Documento 04:** tabelas `fnrh_stays`, `fnrh_submissions`, `tenant_credentials` e campos do §5.2; tipos de documento da ficha só `CPF` e `PASSPORT`, os que a API aceita.
- **Documento 02, RF-059:** **retirar** o Decreto 7.381/2010. O 13.197/2026, que o revogou, não trata da FNRH; a base fica na Lei 11.771/2008, art. 26, e na Portaria MTur 41/2025.
- **Documento 02, RF-058:** exceção da madrugada (D-17). **RF-064:** pedido com ficha pendente (CA-12.x).
- **Documento 08:** T-12.8, novas estimativas e margem (§7.1), início real em 15/12, calendário, PDL 273/2026 e a regra do professor sobre impeditivo legal.
