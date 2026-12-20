# QA Red Team — migrate após schema.sql (PR #249)
**Branch:** fix/migrate-apos-schema-sql (`e244cf3`) · **Dev:** Gabriel · **Base:** develop@f056629 · **Data:** 15/12/2026
**Arquivos auditados:** 2 do diff, mais `command.js`, `applyDbConstraints.js`, os 3 Models B2B, `globalSetup.js`, `vitest.config` e o CI
**Achados no escopo:** 3 (🔴 0 · 🟡 0 · 🟢 3) · **Fora do escopo:** 4

> ⚠️ **ALERTA FORA DO ESCOPO** — `scripts/setup_db.sh:6` tem a senha do papel `hotel_app` em texto puro, e o repositório é **público**. DONO INDEFINIDO. Ver F-1.

## Veredito
**APROVADO**

A correção ataca a causa raiz, e nenhum achado do escopo impede o merge. Pela regra de propriedade (divisão de trabalho, §7), `db/schema.sql` é do Sirlande: ele deve ser avisado.

## Achados no escopo

### 🟢-1 [Documentação] O limite do PR manda recriar o banco, mas dá para converter sem perder dados
**Onde:** corpo do PR #249, seção "Limite"; `services/core-service/db/schema.sql:455`
**Cenário:** banco criado pelo `schema.sql` antigo, com orçamentos gravados. O diagnóstico do PR está certo: aplicar o `schema.sql` novo por cima não muda as colunas (`CREATE TABLE IF NOT EXISTS`), e o `migrate` sai com 1 e o mesmo erro. Mas "precisa ser recriado" leva a apagar dados sem necessidade. A conversão foi testada com um orçamento `CONFIRMED`: o registro e o total ficaram intactos, o `migrate` saiu com 0 e repôs os defaults.
**Regra violada:** precisão da documentação.
**Correção sugerida:** trocar no PR "precisa ser recriado" por "precisa ser recriado ou convertido", com este SQL, depois de aplicar o `schema.sql` novo (que cria os tipos):

```sql
ALTER TABLE event_quotes DROP CONSTRAINT event_quotes_status_check, ALTER status DROP DEFAULT,
  ALTER status TYPE enum_event_quotes_status USING status::enum_event_quotes_status;
ALTER TABLE contracts DROP CONSTRAINT contracts_status_check, ALTER status DROP DEFAULT,
  ALTER status TYPE enum_contracts_status USING status::enum_contracts_status;
ALTER TABLE contract_installments DROP CONSTRAINT contract_installments_status_check, ALTER status DROP DEFAULT,
  ALTER status TYPE enum_contract_installments_status USING status::enum_contract_installments_status;
```

### 🟢-2 [Testes] O teste não compara os valores dos ENUMs
**Onde:** `services/core-service/tests/schema-sql-migrate.test.js:39` e `:68`
**Cenário:** com `'XPTO'` a mais em `enum_event_quotes_status` no `schema.sql`, os 3 casos continuam verdes, e o banco aceita um status que o Model não conhece. O `sync` não remove valores do tipo. A consulta olha só o nome do tipo, o default e a nulidade.
**Regra violada:** teste que passa com a regra quebrada.
**Correção sugerida:** comparar também `pg_enum` (tipo e rótulos, em ordem) entre os dois bancos.

### 🟢-3 [Testes] A comparação cobre 3 colunas, e o comentário promete os dois esquemas
**Onde:** `services/core-service/tests/schema-sql-migrate.test.js:1-3` e `:39-43`
**Cenário:** alguém muda no `schema.sql` um tipo que o `migrate` aceita sem erro, mas não iguala ao Model. O teste não vê, porque filtra por `status` em três tabelas.
**Regra violada:** cobertura menor que a intenção declarada.
**Correção sugerida:** comparar todas as colunas de `public`, exceto a tabela legada `consumptions`. Hoje isso passaria: foi a única diferença de colunas encontrada.

## Fora do escopo (não contam no veredito)

Nenhum arquivo de repasse foi gravado: as áreas não têm dono claro no mapa, ou o achado já era conhecido.

| Sev. | Achado | Onde | Dono |
|------|--------|------|------|
| 🔴 | **F-1** Senha do papel `hotel_app` versionada em repositório público. Quem rodou o script tem esse login no PostgreSQL, e quem alcançar a porta entra com leitura e escrita nos dados de hóspedes. Correção: ler de variável de ambiente e trocar a senha onde o script já rodou; ela continua no histórico do git | `scripts/setup_db.sh:6` | DONO INDEFINIDO |
| 🟡 | **F-2** Cada `migrate` cria mais um `UNIQUE` igual em `tenants.subdomain` (medido: 1, 2 e 3 após três rodadas em banco vazio). `outbox.event_id` também acumula. Afeta qualquer banco que rode `migrate` de novo. Já observado na auditoria de 27/08/2026 | `command.js:28`; Models `Tenant` e `Outbox` | DONO INDEFINIDO |
| 🟢 | **F-3** O `psql` do `setup:db` roda sem `ON_ERROR_STOP`: erro de SQL não interrompe, e o `migrate` segue. Na segunda execução são 16 erros de `CREATE TRIGGER`, sem efeito no resultado | `services/core-service/package.json:14` | DONO INDEFINIDO |
| 🟢 | **F-4 SUSPEITA** O `psql` usa as variáveis do shell (usuário padrão `postgres`), e o `migrate` usa o `.env` (`hotel_user`). Sem exportar as variáveis, as tabelas nasceriam de outro dono e o `migrate` falharia por permissão. Falta executar o `npm run setup:db` literal com os dois papéis | `services/core-service/package.json:14`; `.env.example:9` | DONO INDEFINIDO |

## O que foi verificado e está correto
Execução em PostgreSQL 17.10 e Node 24, em bancos próprios, já apagados.

- **Causa raiz:** com o `schema.sql` de develop, o erro se reproduz igual ao do PR. São as únicas três colunas `ENUM` dos Models.
- **Caminho corrigido:** `schema.sql`, `migrate` duas vezes, `seed` e `migrate`: todos saem com 0. Reaplicar o `schema.sql` e migrar também.
- **Equivalência com o banco dos Models:** rótulos dos três tipos iguais; colunas iguais em tipo, tamanho, default e nulidade, exceto a tabela legada `consumptions`. Após o seed, mesma contagem: 6 orçamentos, 3 contratos, 7 parcelas e 45 reservas.
- **CHECK removido:** sem perda, porque o tipo recusa valor fora da lista. `CHECK (check_out > check_in)` foi mantido.
- **`NOT NULL` removido de `status`:** o banco criado só pelos Models também aceita nulo, então a coluna ficou igual à do caminho oficial.
- **O teste falha sem a correção:** com o `schema.sql` antigo, os 3 casos falham.
- **O teste não deixa banco para trás:** conferido com sucesso, com falha dos casos e com erro no `beforeAll`. Se o processo for morto, o banco fica até a próxima rodada, que o apaga no início.
- **CI:** no PR, 71 arquivos de teste verdes, com os 3 casos novos, no PostgreSQL em service container. O banco tem nome próprio e os arquivos rodam em sequência, então não há conflito.
- **Multi-tenancy, LGPD e API:** o diff não muda consulta, rota nem resposta.

## Não foi possível verificar
- **`npm run setup:db` literal:** as duas etapas foram executadas separadas, com o `psql` do container.
- **Suíte completa local:** a saída foi cortada antes do resumo. A conclusão sobre a suíte vem do log do CI.
