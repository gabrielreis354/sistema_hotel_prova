#!/usr/bin/env bash
# Variáveis comuns aos scripts do passo 6 (plano A e plano B). Não roda sozinho: é lido pelos
# outros com `source`. Nenhum segredo fica aqui: a chave do Asaas e o token do webhook são lidos
# do ambiente do container do backend, que vem do .env.

PIX_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$PIX_DIR/../.." && pwd)

# Log e pid do túnel ficam fora do git (.gitignore).
ESTADO="$REPO/.tmp-pix-ensaio"
LOG="$ESTADO/cloudflared.log"
PIDF="$ESTADO/cloudflared.pid"

# A porta do backend no host: a do shell, senão a do .env (o compose lê o .env, o shell não),
# senão 3000.
porta_do_env() {
    [ -f "$REPO/.env" ] || return 0
    sed -n 's/^[[:space:]]*BACKEND_HOST_PORT[[:space:]]*=[[:space:]]*["'\'']\{0,1\}\([0-9]\{1,5\}\).*/\1/p' "$REPO/.env" | tail -1
}
BACKEND_HOST_PORT="${BACKEND_HOST_PORT:-$(porta_do_env)}"
BACKEND_URL="http://localhost:${BACKEND_HOST_PORT:-3000}"

# O cloudflared do PATH, senão o de ~/.local/bin (onde foi instalado no ensaio de 12/11).
CLOUDFLARED="${CLOUDFLARED:-$(command -v cloudflared || echo "$HOME/.local/bin/cloudflared")}"

# O projeto do compose que está no ar. Sem COMPOSE_PROJECT_NAME, o `docker compose` usa o nome
# da pasta, e nos ensaios o compose sobe com outro nome (gesway_ensaio): o `exec` não achava o
# backend e o `up` subia um segundo backend que batia na porta (ressalva do PR #237). O nome do
# shell vale; sem ele, sai do contêiner que publica a porta do backend.
projeto_do_compose() {
    if [ -n "${COMPOSE_PROJECT_NAME:-}" ]; then
        echo "Projeto do compose: $COMPOSE_PROJECT_NAME (do shell)"
        return 0
    fi
    local porta="${BACKEND_HOST_PORT:-3000}" linha projeto servico
    linha=$(docker ps --filter "publish=$porta" \
        --format '{{.Label "com.docker.compose.project"}} {{.Label "com.docker.compose.service"}}' | head -1)
    # Nada na porta: segue com o nome padrão, e o teste de saúde dá a mensagem certa.
    [ -n "$linha" ] || return 0
    read -r projeto servico <<< "$linha"
    if [ "$servico" != backend ] || [ -z "$projeto" ]; then
        echo "   A porta $porta é de outro contêiner (projeto '${projeto:-nenhum}', serviço '${servico:-nenhum}'),"
        echo "   não do backend de um compose. Libere a porta ou exporte COMPOSE_PROJECT_NAME."
        return 1
    fi
    export COMPOSE_PROJECT_NAME="$projeto"
    echo "Projeto do compose: $COMPOSE_PROJECT_NAME (do contêiner na porta $porta)"
}

backend_saudavel() {
    [ "$(curl -s -o /dev/null -w "%{http_code}" "$BACKEND_URL/health" || true)" = 200 ]
}

esperar_backend() {
    for _ in $(seq 1 60); do
        backend_saudavel && return 0
        sleep 2
    done
    echo "   o backend não ficou saudável em 2 min: docker compose logs backend"
    return 1
}

# Fecha só o túnel que o 1_preparar_plano_a.sh subiu, pelo PID. Um túnel subido à mão e passado
# como URL fica como está. O `pkill -f "cloudflared tunnel"` antigo casava também com o shell que
# chamou o script (o texto do comando tem essas palavras) e o matava: código 144 em 24/11.
fechar_tunel() {
    if [ -f "$PIDF" ]; then
        kill "$(cat "$PIDF")" 2>/dev/null && echo "Túnel fechado."
        rm -f "$PIDF"
    fi
}
