# QA Red Team — SPEC-12, obrigações legais do hotel

**Alvo:** `docs/specs/SPEC-12-obrigacoes-legais.md` (PR #247, `ad5b005`) · **Tipo:** contestação de especificação, antes da aprovação · **Data:** 16/12/2026
**Achados:** 🔴 6 · 🟡 15 · 🟢 5

**Versões lidas**
- Documentos 02 (v1.7), 04 e 08 (v1.6): `origin/main` do fork em `65879f3` (26/11). O checkout local está 27 commits atrás; li por `git show`, sem atualizar.
- Código: `origin/develop` em `f056629`. O worktree local está em `c8a829b`, mais antigo; as linhas citadas são de `origin/develop`. Cofre: `wt-cofre` em `9b93379`. T-05.8: `wt-t058` em `323b59e`.
- Manual da API v2: texto extraído e páginas 18, 23, 30, 38 e 46 a 49 conferidas em imagem no PDF.
- Leis 11.771, 12.965, 13.709 e 8.069 e Decreto 13.197: lidos no Planalto em 16/12.

## Veredito

**APROVAR APÓS AJUSTES.** O desenho central se sustenta: fila na mesma transação, simulador por HTTP, credencial por hotel e nenhum bloqueio do balcão por falha do governo. Os campos obrigatórios da §5.2 e do resumo batem com o PDF, salvo a descrição do gênero (🟡-10).

Os 6 🔴 são de texto e de decisão, e não pedem refazer a SPEC. Três tratam do que acontece **depois** do primeiro envio ou com mais de uma pessoa na reserva. Os outros são a contradição da data de nascimento, a regra do menor e a troca de conta do PIX.

---

## Achados 🔴 — resolver antes de aprovar

### 🔴-1 Uma situação por reserva não atende grupo, acompanhante tardio nem bloco B2B
**SPEC:** §5.2, linhas 87 e 92; §5.4, linhas 112 a 125.
**Evidência**
- O RF-059 pede a situação "de **cada ficha**", e a portaria (art. 29) gera "uma FNRH específica para cada hóspede". A tabela `fnrh_submissions` guarda reserva, situação e motivo, sem hóspede.
- `POST /hospedagem/registrar` **cria a reserva**, e `numero_reserva` é `UNIQUE` (manual, p. 46). Não há segunda chamada para a mesma reserva. Quem chega depois entra por `POST /pessoas` e `POST /reservas/{id}/hospedes`; quem sai antes, por `PATCH /hospedes/{id}/checkout` (p. 37 e 38). A SPEC não usa nem exclui essas rotas.
- No B2B, o titular da reserva-bloco é o representante da empresa (`SignContractController.js:98`, `findOrCreateRepresentanteGuest`), com N quartos, e o check-in aceita essa reserva.
- O Documento 04, §4.19, diz que o titular fica só em `reservations.guest_id` e que a tabela guarda acompanhantes com `room_id`. A SPEC diz "titular e acompanhantes" e omite o quarto.

**Cenários**
1. Família de 4, e falta o município de um. A reserva inteira fica `INCOMPLETE` e nenhuma das 4 fichas sai.
2. O cônjuge chega no dia seguinte. A ficha dele nunca é enviada, e a tela mostra `SENT`.
3. Empresa com 20 quartos: vai ao governo **uma** ficha, em nome do representante, que talvez nem se hospede.

**Texto sugerido (§5.2 e §5.4):**
> `fnrh_submissions` tem uma linha por hóspede da estadia, com `guest_id`, `hospede_id` e `pessoa_id` do MTur; o `reserva_id` do MTur fica na estadia. O primeiro envio usa `POST /hospedagem/registrar` com os hóspedes completos. Quem se completa ou chega depois vai por `POST /pessoas` e `POST /reservas/{id}/hospedes`. A saída individual usa `PATCH /hospedes/{id}/checkout`. No bloco B2B, o representante só é hóspede se a recepção confirmar que ele se hospeda; a estadia sem hóspedes informados fica `INCOMPLETE`.

Se o grupo preferir não cobrir esses casos, eles precisam ir para o "Fora" da §4, com a ressalva de que o RF-059 fica parcial. Alinhar a tabela com o Documento 04, §4.19.

### 🔴-2 A D-7 parte de uma premissa incorreta, e a estadia que muda depois do envio fica errada no MTur
**SPEC:** D-7, linha 47; §4, linha 59.
**Evidência**
- "O manual não descreve a correção pela API" vale só para os dados da pessoa. `PUT /reservas/{id}` altera datas e quantidades (manual, p. 22 e 23), **sem** restringir a situação da reserva. Cancelar e excluir têm essa restrição escrita.
- "No portal da FNRH" também não resolve tudo: nome, documento e data de nascimento são **bloqueados**, e a orientação é remover o hóspede e adicioná-lo de novo (manual do módulo, "Alterando dados de um Hóspede" e FAQ 5). O manual não diz se isso vale depois do check-in, e a portaria (art. 33) manda corrigir **antes** dele.
- No nosso código, `PUT /reservations/:id` troca o `guest_id` em qualquer status: a trava só vale para quarto e datas (`UpdateReservationController.js:56`, `:77` e `:106`).

**Cenários**
1. A estadia de 10 a 12 é estendida até 15, operação prevista no RF-058. O MTur continua com saída prevista em 12.
2. A recepção troca o titular depois do `SENT`. O governo fica com uma pessoa e o hotel com outra, sem aviso.
3. O CPF foi digitado errado, mas é válido. A tela manda ao portal, e o portal não deixa editar o documento.

**Texto sugerido (D-7):**
> Mudança de datas ou de quantidade depois do envio gera `PUT /reservas/{id}` pela mesma fila. Dado pessoal de ficha aceita não é corrigido pela API: a tela marca "divergente do MTur" e orienta a correção no portal, que bloqueia nome, documento e nascimento. Depois do check-in, trocar o titular responde 409. Antes de confirmar o check-in, a tela mostra os dados para conferência (Portaria 41, arts. 33 e 38, §4º).

Critério novo: "estender a estadia já enviada atualiza a data de saída no simulador".

### 🔴-3 Data de nascimento obrigatória contradiz três promessas da própria SPEC
**SPEC:** D-1, linha 41, contra CA-12.e (linha 136) e "O que não muda" (linhas 177 e 178).
**Evidência:** a D-1 trava o check-in sem data de nascimento. O CA-12.e diz que ele "responde como hoje"; o fim da §6 diz que os contratos da API não mudam e que, com `off`, "o check-in se comporta como hoje". O Documento 04 (nota da §4.5) diz que os atributos da ficha são opcionais "para o cadastro rápido no balcão". Não há código de erro nem critério para essa trava.
**Cenário:** no dia do deploy, todo hóspede já cadastrado, e todo o que vier da reserva pública, está sem a data. O `pnpm e2e` e a demonstração param no check-in, mesmo com a FNRH desligada. Quem implementar terá de escolher qual frase descumprir.
**Texto sugerido (D-1 e §6):**
> O check-in exige a data de nascimento do titular e de cada acompanhante, com qualquer `FNRH_PROVIDER`, porque a regra é do ECA. Sem ela: 422 `BIRTH_DATE_REQUIRED`, com os hóspedes que faltam, e a tela pede o dado no próprio diálogo de check-in. É a única mudança no contrato do check-in, além do `MINOR_WITHOUT_AUTHORIZATION`. O seed e o `pnpm e2e` são ajustados na mesma PR.

### 🔴-4 A regra do menor não define quem é responsável e deixa passar o caso que a lei proíbe
**SPEC:** D-4, linha 44; CA-12.o e CA-12.p, linhas 153 e 154.
**Evidência:** o ECA, art. 82, e o RF-060 exigem "pais ou responsável"; a portaria, art. 37, I, fala em "um dos pais, de responsável legal" e, no §2º, em verificar a representação por documento idôneo. O CA-12.o diz só "sem responsável na estadia". A SPEC também omite a **pessoa legalmente incapaz** (art. 37, caput e III).
**Cenários**
1. Adolescente de 15 anos com um adulto de 30, que é tio ou desconhecido. Se "responsável" for qualquer adulto da reserva, o sistema libera. É o caso que o art. 82 existe para impedir.
2. Pai na reserva A, filhos na reserva B, em quarto ao lado. Pelo texto, ou bloqueia uma família regular ou alguém preenche um vínculo falso.
3. Menor desacompanhado, com autorização e sem CPF. Pela D-4 ele não tem ficha própria e, sozinho na reserva, `dados_hospede` fica vazio: não há o que enviar nem responsável a quem vincular.
4. A recepção não cadastra o menor. O sistema não pergunta, e a regra nunca dispara.

**Texto sugerido (RF-060 na §6):**
> Responsável é quem a recepção registra como pai, mãe, tutor, guardião ou curador, com o documento conferido e o usuário que conferiu. Outro adulto, inclusive avós e tios sem guarda, exige autorização. O responsável pode estar em outra reserva em curso do mesmo hotel. O check-in pergunta se há menores ou pessoa legalmente incapaz. O menor desacompanhado sem CPF nem passaporte fica `INCOMPLETE`, com aviso ao `ADMIN` para registrar no portal, até a resposta do Serpro.

Critérios novos: adulto sem vínculo legal → 422; responsável em outra reserva → aceito.

### 🔴-5 Ligar a FNRH ou trocar de ambiente pode mandar dado de teste ou duplicado ao governo
**SPEC:** §5.2, linha 92; §5.3, linha 101; §5.4, linha 116; CA-12.n, linha 145.
**Evidência:** `fnrh_submissions` não guarda o ambiente. `FNRH_PROVIDER` é do servidor inteiro, e a ficha sem credencial "vira `PENDING` ao completar". Cada hotel pode operar só pelo portal, sem PMS (portaria, art. 30).
**Cenários**
1. O servidor passa de `simulator` para `homologation` ou `production`. As fichas `PENDING` de demonstração são enviadas ao ambiente novo. As `SENT` tentam o check-out com um `reserva_id` que só existia no simulador e recebem 404.
2. O hotel usa o portal por 3 meses e então grava a chave. As fichas `INCOMPLETE` por falta de credencial saem todas de uma vez e duplicam o que ele já registrou à mão.
3. O provider muda de `off` para ligado com 12 hóspedes na casa. A SPEC não diz se eles são enviados, e o check-out deles não tem envio a que se ligar.

**Texto sugerido (§5.3):**
> Cada linha de `fnrh_submissions` grava o ambiente em que nasceu, e o worker só envia as do ambiente ativo. O envio é ligado **por hotel**, pelo `ADMIN`, com data e hora de início. Só entram check-ins posteriores; para as estadias em curso, a tela lista o que registrar no portal. Sem a ativação, o check-in não cria linha na fila.

### 🔴-6 Trocar a credencial do PIX com cobrança em aberto faz o hóspede pagar sem a reserva confirmar
**SPEC:** D-8, linha 48; §5.2, linha 91 ("uma linha por hotel, provedor e ambiente"); CA-12.aa a CA-12.ac.
**Evidência**
- O cofre substitui a credencial: `saveCredential` faz `upsert`, e a antiga se perde (`wt-cofre`, `services/credentials/index.js`).
- O pagamento guarda o provedor, mas não a conta que gerou a cobrança. `cancelPendingCharges.js:36` só compara o nome do provedor.
- O webhook consulta o PSP antes de confirmar (`PixWebhookController.js:85`) e tem uma rota única, sem hotel (`:48` e `:70`). O Asaas manda só o token no cabeçalho, sem indicar o hotel.

**Cenário:** o hóspede recebe o QR às 10:00. Às 10:05 o `ADMIN` troca a conta do Asaas. Às 10:10 o hóspede paga. O aviso chega com o token antigo e leva 401; mesmo que passasse, a consulta usaria a conta nova e não acharia a cobrança. O dinheiro entra na conta antiga e a reserva continua `PENDING`. O mesmo ocorre no **deploy da T-12.8**, com as cobranças da conta global. E o cancelamento da reserva não cancela o QR antigo.
**Texto sugerido (D-8, mais dois critérios):**
> A cobrança grava a versão da credencial que a criou. Trocar ou apagar a credencial mantém a anterior, só para consulta, cancelamento e webhook, até as cobranças dela terminarem. A URL do webhook é própria de cada hotel (identificador opaco na rota), e a tela mostra o endereço e o token a cadastrar no PSP.
> **CA-12.ad** Cobrança criada antes da troca, e paga depois, confirma a reserva. **CA-12.ae** As cobranças abertas na conta global, no dia da migração, terminam nela.

---

## Achados 🟡 — corrigir na SPEC

### 🟡-1 Queda do processo depois do envio não está coberta
**SPEC:** linhas 72, 123 e 124; CA-12.h. A consulta antes de reenviar só vale para "timeout". Se o contêiner cai depois de o MTur gravar e antes do nosso `commit`, a linha volta como `PENDING` comum, é reenviada, e o número repetido pode dar 400: a ficha aceita aparece como `REJECTED`. Também falta dizer se a trava do banco fica aberta durante a chamada HTTP, o que prende conexões quando o governo está lento.
**Texto:** "O worker marca a tentativa em transação curta, com prazo de posse, e chama o MTur fora dela. Toda nova tentativa, por qualquer motivo, consulta antes `GET /reservas`, compara o `numero_reserva` por igualdade e lê `GET /reservas/{id}/hospedes` para recuperar os ids."

### 🟡-2 `BLOCKED` sem saída, e nova tentativa eterna sem aviso
**SPEC:** linhas 121 e 123. Não há passo para sair de `BLOCKED`. O 403 ("não autorizado") pode ser de um `cpf_solicitante`, e não da chave (a confirmar), e pararia o hotel inteiro por causa de um recepcionista. Um corpo que sempre gera 500 é reenviado para sempre sem ninguém saber. O 404 do check-out não se corrige editando a ficha.
**Texto:** "Salvar credencial nova devolve as fichas `BLOCKED` para `PENDING`. A suspensão é do hotel, não de cada linha. Ficha há mais de 24 h sem envio gera aviso ao `ADMIN`, com contagem em `/metrics`. Um erro repetido numa ficha não atrasa as outras."

### 🟡-3 Eliminação do titular pode ficar bloqueada para sempre
**SPEC:** CA-12.x, linha 170. Recusa quem tem "ficha ainda não enviada", condição que o RF-064 não prevê. Ficha `INCOMPLETE` (usuário sem CPF, menor da D-4), `REJECTED` ou de hotel sem chave nunca sai desse estado. O pedido do titular é negado sem prazo.
**Texto:** "Ficha pendente não impede o pedido: ele é registrado, com data, e executado quando a ficha terminar ou quando o `ADMIN` a encerrar com justificativa. A resposta informa que a cópia no MTur se pede ao encarregado de lá (Portaria 41, art. 40)."
Falta também o evento: a anonimização é um `UPDATE`, e o gatilho só emite `guest.erased` no `DELETE` (`applyDbConstraints.js`, `outbox_grava_evento`). A SPEC precisa dizer como o `analytics-service` apaga o nome.

### 🟡-4 Dado sensível sem regra de quem vê, e mais amplo do que a D-3 reconhece
**SPEC:** D-3, linha 43; §5.2, linha 86; CA-12.m.
- `travel_reason` aceita `RELIGIAO` e `SAUDE`, que podem revelar convicção religiosa e saúde (LGPD, art. 5º, II). A SPEC só cita raça e deficiência. O inciso fala em "dado referente à saúde"; tratar deficiência assim é razoável, mas é interpretação.
- `GET /guests/:id` e `GET /reservations/:id` devolvem o cadastro inteiro (`GetGuestController.js`; `GetReservationController.js:15`). Colunas novas passam a sair sozinhas em toda tela de reserva. O garçom não alcança essas rotas (`roles.js`).
- Nenhuma base legal é indicada.

**Critério novo:** "Raça, deficiência, motivo da viagem e documento do menor só saem no endpoint da ficha; não aparecem em lista, detalhe da reserva, evento nem log."
**Texto:** "Base do envio: obrigação legal (LGPD, art. 7º, II, e art. 11, II, a). Menores: art. 14." O enquadramento vai para a T-12.6.

### 🟡-5 Decisões e requisitos sem critério de aceite
| Sem critério | Origem |
|---|---|
| Check-in com dado faltando entra como `INCOMPLETE` e lista o que falta | D-1 |
| Usuário sem CPF gera `INCOMPLETE`; completar o CPF libera; nunca usa o de outro | D-2 |
| Padrão "não informado" em gênero, raça e deficiência | D-3 |
| Contagem do menor sem documento | D-4 |
| Aviso de correção fora do sistema | D-7 |
| Cadastro de **acompanhantes** e vínculo com a estadia | RF-055 |
| Horários exibidos na tela pública | RF-062 |
| Exportação com reservas e **pagamentos** | RF-064; o CA-12.w cita só ficha e acompanhantes |

A T-05.10 responde por "c, d", mas o CA-12.d (código IBGE) já foi feito na T-05.8 (`ViaCepAddressProvider.js` em `wt-cofre`), e acompanhantes não têm critério. O CA-12.g manda "recusar com 400 se faltar algum", mas não cobre os condicionais: menor sem responsável, CEP sem logradouro, Brasil sem município.

### 🟡-6 T-12.4 A não pode cumprir os critérios dela na S17
**SPEC:** linhas 186 e 190. O CA-12.g exige todos os obrigatórios, mas eles só nascem na T-05.10 (S20 a S22). Com "ficha mínima", toda ficha fica `INCOMPLETE` e nada é enviado pelo fluxo real na S17.
**Texto:** "A fase A prova e, f, h, i, j, l e m com dados de teste gravados no banco; o CA-12.g é só da fase B."

### 🟡-7 Esforço, margem e corte sem base
**SPEC:** D-8, linha 48; §7. "Reduz a margem de ~22% para ~20%" não tem fonte no repositório e diverge do Documento 08, que registra **29%** (137 de ~193 dias-dev) e manda cortar abaixo de 30%. A §7 não traz estimativa por tarefa nem ordem de corte, e o Documento 08 diz que a SPEC-12 "não se corta". As sprints também mudaram: T-12.2 da S16 para a S18 e T-12.4 para duas fases.
**Texto:** incluir dias-dev por tarefa, a conta da margem atual e o que sai para a T-12.8 entrar. Pela ordem vigente, o primeiro corte é o PWA (T-05.14, ~5 dias).

### 🟡-8 Regra da diária conferida oito sprints depois de implementada
**SPEC:** linha 207. A T-12.2 é da S18, e a conferência, da S26. A Lei 11.771, art. 23, §6º (incluído pela Lei 14.978/2024), **manda** o MTur regulamentar entrada, saída e tempo de arrumação. Tenho lembrança de uma Portaria MTur 28/2025 sobre isso, mas **não consegui comprovar** o número nem o conteúdo: a confirmar.
**Texto:** "Pré-requisito da T-12.2: localizar a regulamentação do art. 23, §6º, e registrar a fonte." Se houver limite de horas para limpeza, a validação dos horários do hotel (CA-12.s) muda.

### 🟡-9 "Fuso do hotel" não existe, e o walk-in da madrugada ficou de fora
**SPEC:** CA-12.s e CA-12.t, linhas 161 e 162. O fuso é uma constante única, `America/Sao_Paulo` (`hotelTimezone.js:10`), e a §5.2 não cria coluna. Hotel em Manaus avalia o dia e a idade do menor uma hora adiantado.
O CA-12.t só cobre quem tem reserva. No walk-in à 01:30 do dia 15, o RF-058 impede a entrada no dia 14: a reserva nasce de 15 a 16, e o hóspede fica cerca de 34 horas por uma diária, se a saída for ao meio-dia.
**Texto:** "`tenants.timezone`, com padrão `America/Sao_Paulo`" ou declarar a limitação; e "até o horário de saída, o walk-in pode lançar a entrada no dia anterior, com confirmação da recepção".

### 🟡-10 Falta o campo da descrição do gênero
**SPEC:** linha 86. Com gênero `OUTRO`, o manual diz que `GeneroDescricao` "é obrigatório" na descrição do campo (p. 47), embora a coluna marque ❌. O resumo o trata como opcional. Sem a coluna, escolher "Outro" pode dar 400.
**Texto:** incluir `gender_description`, exigido quando `OUTRO`, e listar a divergência na §6 do resumo.

### 🟡-11 `CREDENTIALS_KEY` condicionada ao provider errado, e rotação ausente
**SPEC:** linha 104. "Obrigatória se o provider não for `off`" ignora o PIX da D-8: com a FNRH desligada e PIX real, o servidor subiria sem cofre. O código do cofre aceita a chave ausente e responde 503, regra diferente da SPEC. Não há procedimento de rotação, e o formato `v1.` não identifica a chave usada. Depois de uma troca, `GET /tenants/me/credentials` continua dizendo `configured: true`.
**Texto:** "Obrigatória se a FNRH não for `off` ou se o PIX não for simulado. A rotação aceita `CREDENTIALS_KEY_PREVIOUS` só para leitura, e um comando regrava o cofre. Credencial que não abre aparece como `UNREADABLE` e suspende o envio do hotel."

### 🟡-12 Registro de acesso: a porta não chega ao backend, e falta a guarda por requisição
**SPEC:** CA-12.y e CA-12.z, linhas 173 e 174. O nginx repassa o IP, mas não a porta: não há `$remote_port` em `infra/`. O Express não tem `trust proxy`, então `request.ip` seria o do proxy. O teste passaria gravando dados inúteis.
O Marco Civil, art. 15, §2º, permite que autoridade peça guarda **além** de 6 meses. O expurgo automático apagaria o que foi requisitado.
**Texto:** "IP e porta são os do cliente, entregues pelo proxy e aceitos só dele. O expurgo respeita suspensão por requisição formal." Incluir a alteração do nginx no escopo da T-12.7.

### 🟡-13 Check-in por engano vira ficha oficial em segundos
**SPEC:** §5.1. A máquina de estados não desfaz check-in. Na FNRH, cancelar e excluir só valem para reserva `CRIADA`. Errar a linha na lista gera uma hospedagem falsa no governo, sem volta pela API.
**Texto:** "O envio espera 15 minutos depois do check-in. Nesse prazo, a troca de titular atualiza a ficha." Desfazer o check-in é operação nova: registrar como pendência ou incluir.

### 🟡-14 Decreto trocado por outro que não trata da FNRH
**SPEC:** linha 213. O Decreto 13.197/2026 revogou mesmo o 7.381 (art. 33, I), mas não menciona FNRH nem ficha de hóspedes; o nosso resumo já diz isso (§7). Citá-lo como base do RF-059 põe uma fonte errada no documento oficial.
**Texto:** "No RF-059, **retirar** o Decreto 7.381/2010. A base fica na Lei 11.771, art. 26 (redação da Lei 14.978/2024), e na Portaria MTur 41/2025."

### 🟡-15 Dados da nota: critério promete IBS, CBS e tributos sem dizer de onde vêm
**SPEC:** CA-12.v, linha 166. Um único critério reúne cálculo, resumo e exportação. Não há fonte das alíquotas, vigência, regime do hotel (Simples ou não), formato do arquivo nem tratamento do tomador empresa. A entrega é em 2027, ano de transição do IBS e da CBS (regras do setor: a confirmar).
**Texto:** "As alíquotas são informadas pelo `ADMIN`, com vigência e fonte; sem elas, o campo sai como 'não informado'. Exportação em CSV e PDF." Separar em dois critérios: montagem e exportação.

---

## Achados 🟢

1. **PDL 268 e 273/2026.** Consultei os dados abertos do Senado em 16/12: o 268 susta **dispositivos** da portaria, o 273 susta a portaria **inteira**, e nenhum registra deliberação. Vale atualizar a linha 205 e incluir o 273 no Documento 08, que só cita o 268.
2. **BOH.** O art. 26 da Lei 11.771, na redação atual, não cita mais o BOH, o que reforça o "Fora". O inciso II ainda pede taxas de ocupação e permanência: confirmar com o Serpro se a FNRH basta.
3. **Day use.** Escrever que não gera ficha: é conta sem reserva, e o banco exige saída posterior à entrada.
4. **Termos ao hóspede.** A portaria, art. 39, parágrafo único, pede a apresentação eletrônica dos termos, com aceite, antes de confirmar a estada. A SPEC não trata. Se a obrigação alcança quem usa PMS: a confirmar na T-12.6.
5. **Motivo e transporte na reserva.** A API recebe os dois por hóspede. Guardá-los na reserva serve à família, mas não ao grupo. Declarar que o valor é o mesmo para todos.

---

## Decisões D-1 a D-8 contestadas

| # | Melhor argumento contrário | Sustenta-se? |
|---|---|---|
| D-1 | A portaria manda conferir **antes** do check-in (arts. 33 e 38, §4º). Depois que o hóspede sobe, ninguém completa a ficha, e "motivo" e "transporte" não têm opção "não informado": a incompleta vira regra | **Sim, com ajuste.** Resolver o 🔴-3 e mostrar as incompletas no painel do dia |
| D-2 | A chave é do hotel; um recepcionista sem CPF gera fichas paradas por dias. Se o Serpro responder "responsável", o dado pedido a cada funcionário terá sido coletado à toa | **Sim.** Pedir o CPF no primeiro check-in do usuário, e avisar antes |
| D-3 | Padrão "não informado" em massa esvazia a estatística e pode parecer omissão do hotel | **Sim.** O manual aceita o valor. Incluir motivo da viagem no cuidado (🟡-4) |
| D-4 | A portaria (art. 29) quer registro do menor vinculado ao responsável; só contar perde o vínculo. E o menor sozinho fica sem envio nenhum | **Só em parte.** Vale para o acompanhado; o desacompanhado precisa de regra (🔴-4) |
| D-5 | Entrada antecipada usa o quarto por mais de 24 h de graça, e o `ADMIN` não fica sabendo | **Sim.** Registrar a hora real já permite medir |
| D-6 | Sem cobrança, depende de quem está no turno: dois hóspedes iguais pagam valores diferentes | **Sim.** Guardar a decisão tomada e quem a tomou |
| D-7 | O manual **descreve** a alteração da reserva, e o portal bloqueia justamente nome, documento e nascimento | **Não como está.** Reescrever (🔴-2) |
| D-8 | Para a demonstração, a conta única basta; a T-12.8 gasta margem que já está abaixo do limite de 30% e mexe no fluxo de dinheiro que hoje funciona | **No mérito, sim:** conta única mistura o dinheiro de dois hotéis. **Como escrita, não:** faltam a troca de credencial e o webhook (🔴-6) e a conta da margem (🟡-7) |

---

## Perguntas que só o grupo pode responder

| # | Pergunta | Recomendação |
|---|---|---|
| 1 | Acompanhante tardio e saída individual entram no escopo? | Sim. É rotina de pousada, e o RF-059 fala em cada acompanhante |
| 2 | Bloco B2B: cadastrar todos os hóspedes ou deixar fora da FNRH? | Cadastrar por quarto, com a ficha `INCOMPLETE` até lá. Nunca enviar só o representante |
| 3 | Avós e tios contam como responsável? | Não, sem guarda ou autorização. Confirmar na T-12.6 |
| 4 | A FNRH é ligada por hotel, com data de início? | Sim |
| 5 | Esperar alguns minutos antes de enviar? | Sim, 15 minutos |
| 6 | A T-12.8 entra? O que sai? | Entra se o PWA sair. Se não, manter um único hotel com PIX real, recusar cobrança dos demais e registrar a limitação |
| 7 | A recepção lê os dados fiscais do hotel (`GET /tenants/me`)? | Sim, leitura: precisa de CNPJ e endereço em recibo, e são dados da empresa. Escrita e credenciais só com o `ADMIN`. O código já faz assim, e o garçom não alcança a rota. Falta escrever na SPEC |
| 8 | Por quanto tempo guardar o CPF de usuário excluído? | Até a última ficha que ele registrou terminar; depois, apagar o CPF e manter nome e id para a trilha. Hoje a exclusão é lógica e o CPF fica para sempre. O worker precisa ler também o usuário excluído, ou a ficha dele trava. Prazo legal maior: a confirmar |
| 9 | Registrar quem trocou a credencial? | Sim: quem, quando, hotel, provedor, ambiente e ação, nunca o valor, em tabela que sobrevive à exclusão. No PIX, a troca desvia o dinheiro do hotel: avisar também os outros `ADMIN` |
| 10 | Como avisar que a credencial não abre depois da troca da chave? | Situação `UNREADABLE` na lista, aviso ao `ADMIN` ("grave a chave de novo"), alerta em `/metrics` e conferência do cofre na subida. Com `CREDENTIALS_KEY_PREVIOUS`, a rotação planejada não chega a isso |
| 11 | Hotel com Cadastur vencido continua enviando? | Sim. Enviar e tratar a recusa como `BLOCKED`, citando o Cadastur no aviso. A reação da API é desconhecida: incluir no chamado ao Serpro |

## O que foi verificado e está correto
- Rotas, HTTP Basic, `cpf_solicitante` no `registrar`, texto puro no check-out, `page_number` a partir de 1 e códigos HTTP: conferem com o manual.
- "Páginas 46 a 49" está certo. Os obrigatórios do resumo batem com as marcas do PDF.
- Cancelamento e *no-show* fora do escopo: coerente, já que o envio começa no check-in.
- Afirmações sobre o cofre: AES-256-GCM, amarração a hotel, provedor e ambiente, segredo nunca devolvido e só `ADMIN` altera. Batem com `wt-cofre`. CPF do usuário validado e opcional, e aviso do Cadastur em 30 dias: existem em `wt-t058`.
- Troca de quarto não afeta o envio, porque a API não recebe o quarto.
- Queda do governo por dias: a fila cobre, e a portaria (art. 23) admite regularizar depois. Restam 🟡-1 e 🟡-2.

## Não foi possível verificar
- Comportamento real da API (número repetido, 403, limite de requisições, edição depois do check-in): exige credencial.
- Regulamentação da diária e regras de IBS e CBS da hotelaria: sem fonte oficial alcançada nesta sessão.
- Redação vigente da Portaria 41 depois da Portaria 4/2026: li só a original salva.
- Nenhum teste foi executado: a auditoria é de texto contra fontes e código.
