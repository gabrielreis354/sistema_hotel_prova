# FNRH Digital — resumo para a integração

Extraído do manual da API v2 (`original/api-v2-4-2.pdf`). Em divergência, vale o manual.

## 1. Conexão

| Item | Valor |
|---|---|
| Homologação | `https://hom-lowcode.serpro.gov.br/FNRH_API/rest/v2` |
| Produção | `https://fnrh.turismo.serpro.gov.br/FNRH_API/rest/v2` |
| Transporte | HTTPS, TLS 1.2 ou superior; JSON em UTF-8 |
| Autenticação | HTTP Basic, `usuário:chave`. Cada hotel tem a própria chave |
| `cpf_solicitante` | Cabeçalho obrigatório nas rotas que gravam ou buscam pessoa: CPF de quem opera. O MTur audita |
| Formatos | Data `AAAA-MM-DD`; data e hora ISO 8601 em UTC (`Z`); país ISO 3166-1 alfa-2; município IBGE de 7 dígitos |

Conferido em 15/12/2026, sem credencial: o portal de homologação responde 200 e a API responde 401.

## 2. Rotas que vamos usar

| Momento | Rota | Observação |
|---|---|---|
| Check-in | `POST /hospedagem/registrar` | Cria a reserva e todos os hóspedes numa chamada. Exige `cpf_solicitante` |
| Check-out | `POST /reservas/{reserva_id}/checkout` | O corpo é **texto puro** com a data e hora em UTC, **não JSON** |
| Depois de timeout | `GET /reservas?page_number=1&codigo_reserva=…` | `page_number` é obrigatório e começa em 1 |
| Conferência | `GET /reservas/{id}/hospedes` e `GET /fichas` | Situação registrada no MTur |
| Teste de credencial | `GET /dominios/fnrh/motivos_viagem` | Leitura sem dado pessoal |

A API também tem pré-check-in, criação de reserva antecipada, cancelamento e *no-show*. Ficam fora:
só enviamos a partir do check-in.

## 3. Campos de `POST /hospedagem/registrar`

Coluna "Obrigatório" conferida visualmente nas páginas 46 a 49 do PDF.

### `reserva`
| Campo | Obrigatório | Temos hoje? |
|---|---|---|
| `numero_reserva` (único) | Sim | Sim, o id da reserva |
| `data_entrada`, `data_saida` | Sim | Sim |
| `quantidade_hospede_adulto`, `quantidade_hospede_menor` | Não | Não |
| `origem_reserva_id` (`MEIOHOSPEDAGEM` ou `OTA`) | Não | Fixo em `MEIOHOSPEDAGEM` |

### `dados_hospede[]`
| Campo | Obrigatório | Temos hoje? |
|---|---|---|
| `situacao_hospede` | Sim | `CHECKIN_REALIZADO` |
| `check_in_em` | Se a situação for check-in realizado | Conferir se o horário real é guardado |
| `is_principal` | Não | Não há acompanhantes |
| `dados_pessoais.nome` | Sim | Sim |
| `dados_pessoais.PaisNacionalidade_id` | Sim | **Não** |
| `dados_pessoais.genero_id` | Sim | **Não** |
| `dados_pessoais.data_nascimento` | Sim | **Não** |
| `dados_pessoais.raca_id` | Sim, aceita `NAOINFORMAR` | **Não** |
| `dados_pessoais.deficiencia_id` | Sim, aceita `NAOINFORMAR` | **Não** |
| `dados_pessoais.tipo_deficiencia_id` | Se deficiência for `SIM` | **Não** |
| `documento_id.numero_documento`, `.tipo_documento_id` | Sim, para **todo** hóspede | Só o CPF |
| `contato.email`, `.telefone` | Não | Sim |
| `contato.PaisResidencia_id` | Sim | **Não** |
| `contato.cidade_id`, `.estado_id` | Se residir no Brasil | **Não** |
| `contato.cep` | Não | **Não** |
| `contato.logradouro`, `.numero`, `.bairro` | Se o CEP for enviado | **Não** |
| `responsavel.numero_documento`, `.tipo_documento_id` | Se tiver menos de 18 anos | **Não** |
| `dados_ficha.motivo_viagem_id` | Sim | **Não** |
| `dados_ficha.meio_transporte_id` | Sim | **Não** |

`nome_social`, `GeneroDescricao` (só para gênero `OUTRO`) e `complemento` são opcionais.

O código IBGE do município vem do ViaCEP, mas o nosso `ViaCepAddressProvider` descarta esse campo.

## 4. Domínios

| Domínio | Valores |
|---|---|
| Motivo da viagem | `COMPRAS`, `CONGRESSO_FEIRA`, `ESTUDOS_CURSOS`, `LAZER_FERIAS`, `NEGOCIOS`, `PARENTES_AMIGOS`, `RELIGIAO`, `SAUDE` |
| Meio de transporte | `ONIBUS`, `AUTOMOVEL`, `AVIAO`, `MOTO`, `NAVIO_BARCO`, `PE`, `TREM`, `BICICLETA` |
| Gênero | `HOMEM`, `MULHER`, `OUTRO`, `NAOINFORMADO` |
| Raça | `AMARELA`, `BRANCA`, `INDIGENA`, `PARDA`, `PRETA`, `NAOINFORMAR` |
| Deficiência | `SIM`, `NAO`, `NAOINFORMAR` |
| Tipo de deficiência | `FISICA`, `AUDITIVA_SURDEZ`, `VISUAL`, `INTELECTUAL`, `MULTIPLA` |
| Documento | `CPF`, `PASSAPORTE` |
| Situação da reserva | `CRIADA`, `EM_ANDAMENTO`, `CONCLUIDA`, `CANCELADA`, `NOSHOW` |

Atenção: gênero usa `NAOINFORMADO`; raça e deficiência usam `NAOINFORMAR`.

## 5. Respostas

200, 400 (requisição ou validação), 401, 403, 404 e 500. O manual **não** informa limite de
requisições, tempo máximo de resposta, idempotência nem tamanho máximo dos campos.

## 6. Inconsistências do próprio manual

O simulador segue as tabelas, não os exemplos, nestes casos:

| Onde | O quê |
|---|---|
| Exemplos de código | Usam o endereço `api.fnrh.gov.br`, diferente da tabela de ambientes |
| Exemplo do `registrar` | `motivo_viagem_id` e `meio_transporte_id` vazios, embora obrigatórios; CEP com 7 dígitos |
| Exemplo de `GET /fichas` | `page_number=0`, mas a primeira página é 1; `LAZER` e `AEREO`, que não existem nos domínios |
| `numero_reserva_OTA` | Maiúsculo na tabela e `numero_reserva_ota` no exemplo |
| *No-show* do hóspede | O título diz `/no-show` e o exemplo diz `/noshow` |

## 7. O que a Portaria MTur 41/2025 acrescenta

| Artigo | Regra |
|---|---|
| 12 | Dados mantidos só pelo período necessário. **Não fixa prazo em anos**: remete a outra portaria (§3º) |
| 23 | Sem internet, a hospedagem pode ser registrada e o lançamento regularizado depois |
| 25 e 27 | O portal exige Cadastur regular, e o primeiro responsável é o representante legal que consta nele |
| 29 | Uma ficha por hóspede; a do menor é vinculada à do responsável |
| 31 e 36 | O hotel guarda a credencial em sigilo; trocar a chave invalida a anterior |
| 33 | Divergência se corrige **antes** de confirmar o check-in |
| 37 | Menor acompanhado: um dos pais ou responsável legal. Desacompanhado: autorização escrita com **firma reconhecida**, ou judicial |
| 45 | Revoga a Portaria 177/2011 |

A portaria não cita o Boletim de Ocupação Hoteleira (BOH) nem define penalidade.

O Decreto 13.197/2026, publicado em 07/12/2026, regulamenta a Lei 11.771/2008 e revoga o Decreto
7.381/2010. Não cita a FNRH. [Texto](https://portaldalegislacao.presidencia.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13197.htm).

O Anexo I também lista origem imediata, próximo destino e placa do veículo, que a API v2 não recebe.

## 8. Perguntas ao Serpro

1. Como obter um hotel de teste na homologação sem CNPJ nem Cadastur?
2. O menor sem CPF nem passaporte é enviado como hóspede ou só contado em `quantidade_hospede_menor`?
3. Reenviar o mesmo `numero_reserva` depois de um timeout devolve qual erro?
4. Há limite de requisições, e qual o tamanho máximo do `numero_reserva`?
5. Como corrigir pela API uma ficha aceita com dado errado?
6. O BOH ainda precisa ser enviado, ou a FNRH Digital o substitui?
7. O `cpf_solicitante` é o de quem fez o check-in ou o do responsável no Cadastur? O manual diz que ele "rastreia quem fez o acesso"; um [fornecedor de PMS](https://desbravador.movidesk.com/kb/pt-br/article/571702/) orienta usar o do responsável.

## 9. Como o Gesway envia (T-12.4 A)

O que já está no código, do servidor ao hotel. A ficha completa, os menores e a tela de situação
ficam para a fase B.

**No servidor.** `FNRH_PROVIDER` escolhe o ambiente: `off` (padrão), `simulator`, `homologation` ou
`production`. Os endereços do governo são fixos no código; o simulador usa `FNRH_SIMULATOR_URL`.
Produção só sobe com `FNRH_PRODUCTION_ALLOWED=true`. Com a FNRH ligada, o servidor exige a
`CREDENTIALS_KEY`. Configuração inválida impede a subida.

**No hotel.** O `ADMIN` grava a credencial em `PUT /tenants/me/credentials/fnrh/<ambiente>` e liga o
envio em `PUT /tenants/me/fnrh` (`{ "enabled": true }`, com `starts_at` opcional). Só os check-ins a
partir do início entram na fila. `GET /tenants/me/fnrh` mostra a situação.

**O caminho de uma ficha.**
1. O check-in cria a ficha na mesma transação, com o horário real. A recepção não espera o governo.
2. Quinze minutos depois (D-12), o worker envia `POST /hospedagem/registrar` com o CPF de quem fez o
   check-in em `cpf_solicitante`. Sem esse CPF, a ficha fica `INCOMPLETE`.
3. O check-out grava a hora da saída, e o worker envia `PATCH /hospedes/{id}/checkout` depois de o
   registro ser aceito.

**Quando dá errado.**

| Resposta | O que acontece |
|---|---|
| 400, 404, 409, 422 | `REJECTED`, com o motivo do MTur guardado na ficha |
| 401, credencial ausente ou que não abre | `BLOCKED` para o hotel inteiro naquele ambiente. Gravar credencial nova retoma |
| 403 | `REJECTED` só daquela ficha. Com dois usuários diferentes, o hotel é bloqueado |
| 5xx, prazo esgotado, rede | Nova tentativa, com espera que dobra até 1 hora |

Antes de qualquer nova tentativa, o worker consulta o MTur (`GET /reservas` pelo `numero_reserva`,
depois os hóspedes pelo documento). Assim, um prazo esgotado depois de o MTur gravar não duplica a
hospedagem. Fichas paradas há mais de 24 horas aparecem no `GET /tenants/me/fnrh` e na métrica
`fnrh_submissions_stale`.

**Simulador para desenvolvimento.**

```bash
cd services/core-service
FNRH_SIMULATOR_PORT=4010 node tests/helpers/fnrhSimulator.js
# no .env: FNRH_PROVIDER=simulator e FNRH_SIMULATOR_URL=http://localhost:4010/FNRH_API/rest/v2
```

Sem `FNRH_SIMULATOR_CREDENTIALS`, o simulador aceita qualquer credencial.

**A conferir na homologação.** O simulador segue a nossa leitura do manual, e quatro pontos dependem
do comportamento real:
- o `numero_reserva` repetido (aqui dá 400);
- o 403;
- se o filtro `codigo_reserva` é exato (o cliente compara por igualdade de qualquer jeito);
- o tamanho máximo do `numero_reserva`: enviamos o id da reserva, com 36 caracteres (pergunta 4).
