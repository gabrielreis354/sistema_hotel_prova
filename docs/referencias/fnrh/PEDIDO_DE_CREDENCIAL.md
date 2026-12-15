# Como pedir a chave de homologação da FNRH

**Quem faz:** Gabriel ou Weslley, com os próprios dados. Envolve CPF, senha e aceite de termos, então
não pode ser delegado a agente de IA.
**Prazo:** 15/01/2027. O desenvolvimento não espera por isso.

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

## Registro das tentativas

| Data | Quem | O que foi feito | Resultado | Protocolo |
|---|---|---|---|---|
| | | | | |

Se vier recusa ou não houver resposta até o prazo, esta tabela é a evidência do impeditivo no
Documento 08. A validação passa a ser contra o simulador, como o RF-059 já prevê e o professor aceitou.
