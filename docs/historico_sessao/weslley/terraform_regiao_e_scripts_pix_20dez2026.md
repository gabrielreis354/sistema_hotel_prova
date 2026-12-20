# Terraform (fmt, plan, região) e projeto do compose nos scripts do PIX — 20/12/2026

**Dev:** Weslley (sessão orquestrada com Claude Code)
**Branches:** `feature/terraform-aws`, `revert/labinstanceprofile`, `fix/scripts-pix-compose-project`
**Objetivo da sessão:** fechar o PR do Terraform, rodar o `plan` e tratar a ressalva da Sirlande no #237.

## O que foi feito

### Terraform (#242, mergeado)

- `terraform fmt -check` falhava em `terraform/variables.tf` e `terraform/bootstrap/variables.tf`
  (alinhamento do `=`). Corrigido com `terraform fmt`.
- `terraform init -backend=false` + `terraform validate` verdes na raiz e no `bootstrap`.
- Push de `feature/terraform-aws`. O PR #242 já existia; CI verde (6 checks). Mergeado na
  `develop` (`3f968c4`). Nenhum check do CI roda `fmt`/`validate` do Terraform.

### `terraform plan`

O `plan` com a configuração do repositório **não roda** nas credenciais atuais:

- As credenciais são do AWS Academy Learner Lab (role `voclabs`). O Learner Lab nega
  `sa-east-1`: `UnauthorizedOperation` até em `ec2:DescribeAvailabilityZones`.
- O bucket do state, `gesway-tfstate`, não existe (`HeadBucket` 404): o `bootstrap` nunca rodou.

Para conferir o código, rodou-se um `plan` de diagnóstico numa cópia fora do repositório, com
backend local, `region=us-east-1` e `team_cidrs`/`key_name` de exemplo. **Nada foi criado na AWS.**
Resultado: `Plan: 30 to add, 0 to change, 0 to destroy` — rede, EC2 `t3.small`, EIP, RDS
`postgres` 17 `db.t3.micro`, bucket dos PDFs. Sem `b2b-service`.

### Região e instance profile (#253, aberto)

- A troca de `sa-east-1` para `us-east-1` chegou a ser feita e foi **descartada** antes do push:
  a ADR-004 (decisão do Gabriel de 24/10/2026) manda AWS em `sa-east-1`, numa conta própria no
  plano gratuito de créditos. O Learner Lab não aparece em nenhum ADR.
- Pelo mesmo motivo, `revert/labinstanceprofile` reverte `e40a1e1` (LabInstanceProfile do Learner
  Lab): o módulo `terraform/modules/iam` volta a criar role e instance profile, porque a conta
  própria não tem a `LabInstanceProfile`. O conflito com o `fmt` em `variables.tf` foi resolvido
  à mão. `fmt`/`validate` verdes. Fica a saída do `b2b-service` (`1896d6c`, ADR-012).
- PR #253 aberto para a `develop`, CI verde (2 checks), **sem merge**.

### Scripts do PIX (#254, mergeado)

Ressalva 🟡 da Sirlande no #237: os scripts chamavam `docker compose` sem projeto, e o ensaio sobe
com `COMPOSE_PROJECT_NAME=gesway_ensaio`. O `1_preparar_plano_a.sh` falhava com "Confira
PIX_PROVIDER…" e o `2_plano_b.sh` subia um segundo backend na porta 3000.

- `scripts/pix/_comum.sh`: função `projeto_do_compose`. O `COMPOSE_PROJECT_NAME` do shell vale;
  sem ele, o nome sai do label `com.docker.compose.project` do contêiner que publica
  `BACKEND_HOST_PORT`. Porta de outro contêiner: avisa e sai com 1.
- Os três scripts chamam a função depois do `cd "$REPO"`. O `2_plano_b.sh` imprime o comando
  manual do `simular_pagamento_pix.js` já com o `COMPOSE_PROJECT_NAME`.
- `docs/roteiro/PASSO_6_RESERVA_DIRETA_PIX.md` explica como o projeto é achado.
- Teste com compose descartável `gesway_teste_pix`, scripts **sem** `export`: `2_plano_b.sh` e
  `3_fechar.sh` acharam o projeto, rc=0, e o `docker compose ls` não mostrou segundo projeto.
  Antes da correção: `service "backend" is not running`. Casos de borda com `docker` simulado.
  O `1_preparar_plano_a.sh` não foi testado de ponta a ponta (mexe no webhook do sandbox).
- CI verde (3 checks). Mergeado na `develop` (`bfa9b88`).
- A ressalva 🟢 (fechar o túnel no fim) já estava atendida no PASSO_6.

## Commits gerados

| Hash | Mensagem |
|------|----------|
| `3c311bd` | `style(infra): terraform fmt nas variáveis` |
| `3923fca` | `revert(infra): volta o instance profile próprio do nó (ADR-004)` |
| `b4b5886` | `fix(scripts): scripts do PIX acham o projeto do compose pela porta do backend` |
| `c09e7de` | `docs(roteiro): passo 6 cita o projeto do compose no plano B` |

## Pendências

| # | Pendência | Prioridade | Observação |
|---|-----------|-----------|------------|
| 1 | Confirmar a conta da nuvem e decidir o #253 | 🔴 Alta | Se a equipe for de conta própria (ADR-004), mergear o #253. Se for de Learner Lab, fechar o #253, revisar a ADR-004 para `us-east-1` e trocar a região no `terraform/`, no `backend.hcl` e nos custos do `docs/infra/ARQ_INFRA.md` |
| 2 | `terraform plan` real | 🔴 Alta | Falta: credenciais da conta certa, `apply` do `terraform/bootstrap` (cria o bucket `gesway-tfstate`), `environments/dev/terraform.tfvars` (IP em `team_cidrs`) e o key pair `gesway-equipe` na região |
| 3 | `fmt`/`validate` do Terraform no CI | 🟢 Baixa | Hoje só rodam na máquina de quem mexe em `terraform/` |
| 4 | Credencial do Docker no WSL | 🟢 Baixa | `credsStore: desktop.exe` falha com `error getting credentials` no build. No teste, usou-se uma `DOCKER_CONFIG` temporária sem `credsStore` |
