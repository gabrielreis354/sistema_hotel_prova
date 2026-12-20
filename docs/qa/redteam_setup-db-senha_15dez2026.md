# QA Red Team — senha do hotel_app pelo ambiente
**PR:** #250 · **Branch:** `fix/setup-db-senha-por-ambiente` @ `3669c6d` · **Dev:** Gabriel · **Base:** develop@`f056629` · **Data:** 15/12/2026
**Arquivos auditados:** 1
**Achados no escopo:** 3 (🔴 0 · 🟡 1 · 🟢 2) · **Repassados:** 0

## Veredito
**APROVADO COM RESSALVAS.** A injeção de SQL está fechada e a senha não aparece em argumento de processo nem na saída do script.

## Achados no escopo

### 🟡-1 [operação] O comando de exemplo gera uma senha que ninguém vê
**Onde:** `scripts/setup_db.sh:7-8` (o mesmo comando está no corpo do PR)
**Cenário:** `HOTEL_APP_PASSWORD="$(openssl rand -hex 32)" bash scripts/setup_db.sh` cria o valor só para aquele processo. Ele não é impresso nem salvo, e o comentário manda "guarde o valor". Se o `services/core-service/.env` usa `hotel_app`, o efeito é pior: o script troca a senha e depois roda `command.js migrate`, que lê a senha antiga do `.env` e falha. A aplicação perde o acesso ao banco e ninguém sabe a senha nova. É justamente o caminho de quem precisa trocar a senha exposta.
**Regra violada:** instrução operacional que causa a falha que quer evitar.
**Correção sugerida:** no exemplo, gerar primeiro, guardar no `.env` (`POSTGRES_PASSWORD`) e só então rodar o script com o mesmo valor. Corrigir também o corpo do PR.

### 🟢-1 [segurança] A senha segue no ambiente do `npm install`
**Onde:** `scripts/setup_db.sh:36-38`
**Cenário:** a variável chega exportada e continua visível para `npm install`, `migrate` e `seed` (reproduzido com um `npm` substituto). Um script de instalação de dependência maliciosa poderia lê-la.
**Correção sugerida:** `unset HOTEL_APP_PASSWORD` logo depois do `ALTER ROLE`.

### 🟢-2 [segurança] A senha pode ir ao log do PostgreSQL
**Onde:** `scripts/setup_db.sh:20-21`
**Cenário:** com `log_statement = ddl` no servidor, o `ALTER ROLE` é gravado com a senha em texto puro (reproduzido). O padrão do PostgreSQL é `none`, então só afeta quem mudou a configuração.
**Correção sugerida:** acrescentar `SET log_statement = 'none';` antes do `ALTER ROLE`, na mesma entrada. O papel `postgres` pode fazer isso.

## Repassados a outro dev
Nenhum.

## O que foi verificado e está correto
Executado em contêiner PostgreSQL 17 próprio, já removido, com `sudo`, `npm` e `node` substituídos:
- **Sem a variável:** sai com 1 e não cria o papel.
- **Primeira e segunda execução:** ambas saem com 0. A senha nova entra e a antiga é recusada.
- **Injeção:** duas tentativas de criar um superusuário, uma delas com barra invertida antes da aspa. Nenhuma criou o papel, e o texto virou a própria senha.
- **Caracteres especiais:** `&`, `$`, `%s`, `:HOME`, `\!`, aspas, quebra de linha e acentos funcionam.
- **Erro no meio:** senha com UTF-8 inválido faz o script parar com código 3, sem mostrar a senha.
- **Exposição:** `printf` é interno do bash, e o `psql` recebe a senha pela entrada padrão.
- **Histórico:** o corpo do PR já avisa que a senha antiga está comprometida e precisa ser trocada.

## Não foi possível verificar
- `sudo -u postgres` numa instalação real, por restrição da tarefa.
- O `migrate` e o `seed` de verdade a partir do script: a falha descrita no 🟡-1 foi concluída pela leitura.
