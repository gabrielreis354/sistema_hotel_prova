# Como pedir a chave de homologação da FNRH

**Quem faz:** Gabriel ou Weslley, com os próprios dados. Envolve CPF, senha e aceite de termos, então
não pode ser delegado a agente de IA.
**Prazo:** 15/01/2027. O desenvolvimento não espera por isso.

## O que o governo exige

| Ambiente | Exigência | Situação do grupo |
|---|---|---|
| **Produção** | CNPJ ativo com CNAE compatível, Cadastur regular como meio de hospedagem, CPF do responsável pela FNRH informado no Cadastur e login gov.br | **Impedido:** não há hotel. Pessoa física só se cadastra como guia de turismo |
| **Homologação** | O guia oficial pede só um CPF para a conta de *staging*. Não diz como ligá-la a um hotel | **A tentar** |

Não há, nas fontes lidas, cadastro próprio para empresa de software: cada hotel gera a sua chave e a
informa ao PMS. **Não abrir CNPJ ou MEI para isso:** seria declarar um hotel que não existe.

Fontes, lidas em 15/12/2026:
[serviço do Cadastur](https://www.gov.br/pt-br/servicos/cadastrar-prestadora-de-servico-turistico),
[Portaria MTur 105/2018, arts. 2º e 3º](https://www.contabeis.com.br/legislacao/3611312/portaria-mtur-105-2018/) (reprodução em site não oficial),
[módulo do meio de hospedagem](https://www.gov.br/turismo/pt-br/acesso-a-informacao/acoes-e-programas/programas-projetos-acoes-obras-e-atividades/ficha-nacional-de-registro-de-hospedes/modulo-meio-de-hospedagem) e
`original/homologacao-govbr-staging.pdf`.

## Passo a passo

1. Acesse `https://sso.staging.acesso.gov.br/`, digite o seu CPF, aceite o termo e escolha **"Tentar de outra forma"**. É um ambiente de testes, separado da sua conta gov.br real.
2. Na primeira rodada de perguntas, use as respostas do guia oficial: dia `01`, mês `JANEIRO`, ano `1980`, mãe `MAMAE`.
3. Na segunda rodada, responda com os seus dados verdadeiros e crie uma senha **que você não use em outro lugar**.
4. Entre em `https://hom-lowcode.serpro.gov.br/FNRH_SRH/Login` com essa conta.
5. Veja o que aparece e tire um print sem CPF visível:

| O que apareceu | O que fazer |
|---|---|
| Menu **"Chaves de API"** | Copie o usuário e a chave para um gerenciador de senhas. Nunca no Git, no chat ou em print |
| Pedido de hotel, CNPJ ou Cadastur | Abra o chamado abaixo. **Não informe CNPJ de terceiros** |
| Erro ou tela vazia | Guarde o print e abra o chamado abaixo |

## Texto do chamado

Enviar em [form.omni.serpro.gov.br](https://form.omni.serpro.gov.br/geral?codigo=3490):

> **Assunto:** Acesso à homologação da API FNRH v2 para projeto acadêmico
>
> Somos estudantes da UniFAAT e desenvolvemos, como projeto de curso, um sistema de gestão hoteleira
> (PMS) integrado à FNRH Digital. Não temos CNPJ nem Cadastur, porque não há um hotel real: o uso
> será só no ambiente de homologação, com dados fictícios.
>
> 1. É possível vincular nossa conta gov.br de *staging* a um meio de hospedagem de teste, para gerar a chave de API?
> 2. Hóspede menor de idade sem CPF nem passaporte deve ser enviado em `dados_hospede` ou só contado em `quantidade_hospede_menor`?
> 3. Em `POST /hospedagem/registrar`, qual é a resposta ao reenviar um `numero_reserva` já registrado, por exemplo depois de um timeout?
> 4. Há limite de requisições e tamanho máximo para `numero_reserva`?
> 5. Como corrigir, pela API, uma ficha já aceita com dado incorreto?
> 6. O Boletim de Ocupação Hoteleira (BOH) ainda deve ser enviado, ou a FNRH Digital o substitui?
> 7. O cabeçalho `cpf_solicitante` deve levar o CPF do funcionário que fez o check-in ou o do responsável pela FNRH informado no Cadastur?

## Registro das tentativas

| Data | Quem | O que foi feito | Resultado | Protocolo | Print |
|---|---|---|---|---|---|
| 20/12/2026 | Weslley | Conta no gov.br de *staging* criada (passos 1 a 3) e login no portal de homologação (passo 4) | Conta de *staging* funciona. O portal nega permissão: falta vínculo com um hotel de teste. Sem menu "Chaves de API". Os canais do Serpro falharam e o pedido foi pelo Fala.BR (linhas abaixo) | Fala.BR 72020004289202656 | [`fnrh-homologacao-sem-permissao-2026-12-20.png`](fnrh-homologacao-sem-permissao-2026-12-20.png) |
| 20/12/2026 | Weslley | Tentativa de abrir o chamado nos canais do Serpro | Formulário da FNRH: exige CNPJ, que o grupo não tem. Cadastro no formulário do Serpro: "Não foi possível criar o usuário". E-mail para css.serpro@serpro.gov.br (11:32): voltou "usuário não registrado" | — | — |
| 20/12/2026 | Weslley | Pedido ao Ministério do Turismo pelo Fala.BR, com o texto do chamado acima | Aguardando resposta. Prazo legal de 30 dias (~19/01/2027), prorrogável por mais 30: **passa do nosso prazo de 15/01/2027** | 72020004289202656 | — |

Se vier recusa ou não houver resposta até o prazo, esta tabela é a evidência do impeditivo no
Documento 08. A validação passa a ser contra o simulador, como o RF-059 já prevê e o professor aceitou.
