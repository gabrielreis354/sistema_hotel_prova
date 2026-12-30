# Sistema de Gestão de Hotel — Backend API

> Gesway — Projeto Experimental de ADS, UniFAAT 2026 (4º e 5º semestres)
> API REST multi-tenant para gerenciamento hoteleiro.
> Infraestrutura: **Kubernetes (orquestração local via Docker Desktop ou Minikube)**

---

## Índice

- [Parte 1 — Sobre o Projeto](#parte-1--sobre-o-projeto)
- [Parte 2 — Infraestrutura e Ambiente](#parte-2--infraestrutura-e-ambiente)
  - [Pré-requisitos](#pré-requisitos)
  - [Configuração (ConfigMap e Secret)](#configuração-configmap-e-secret)
  - [Como Subir o Ambiente](#como-subir-o-ambiente-how-to-up)
  - [Contingência Local (Docker Compose)](#contingência-local-docker-compose)
  - [Detalhamento Técnico da Infraestrutura](#detalhamento-técnico-da-infraestrutura)
- [Parte 3 — API e Backend](#parte-3--api-e-backend)
  - [Documentação Swagger](#documentação-swagger)
  - [Autenticação JWT](#autenticação-jwt)
  - [Entidades e Rotas](#entidades-e-rotas)
  - [Estrutura do Projeto](#estrutura-do-projeto)
- [Parte 4 — Banco de Dados e Testes](#parte-4--banco-de-dados-e-testes)
  - [Banco de Dados](#banco-de-dados)
  - [Schema e Migrations](#schema-e-migrations)
  - [Dados de Teste (Seed)](#dados-de-teste-seed)
  - [Testes Automatizados](#testes-automatizados)
- [Evidências de Verificação](#evidências-de-verificação)
- [Demo ao Vivo — Persistência e Segurança](#demo-ao-vivo--persistência-e-segurança)
- [Troubleshooting](#troubleshooting)
- [Limpeza após Avaliação](#limpeza-após-avaliação)

---

# Parte 1 — Sobre o Projeto

## O que é este sistema

Sistema de gestão hoteleira **SaaS multi-tenant**: múltiplos hotéis utilizam a mesma plataforma de forma completamente isolada. Cada hotel (tenant) gerencia seus próprios quartos, hóspedes, reservas e pagamentos sem acesso aos dados dos demais.

**Funcionalidades principais:**

- Cadastro de hotéis e autenticação de usuários por estabelecimento
- Gerenciamento de quartos por categoria (Standard, Luxo, Suíte, etc.)
- Controle de reservas com máquina de estados protegida
- Check-in e check-out com atualização automática do status do quarto
- Registro de pagamentos vinculados às reservas
- Documentação interativa completa via Swagger

## Stack tecnológica

| Camada | Tecnologia | Versão |
|---|---|---|
| Runtime | Node.js (ESModules) | 24 |
| Framework HTTP | Express | 4 |
| ORM | Sequelize | 6 |
| Banco de Dados | PostgreSQL | 17 |
| Autenticação | JWT (jsonwebtoken) | — |
| Hash de senhas | bcryptjs | — |
| Documentação API | Swagger (OpenAPI 3.0) | — |
| Proxy Reverso | Nginx | 1.27-alpine |
| Orquestração | Kubernetes | — |
| Infraestrutura local | Docker Desktop (K8s integrado) ou Minikube | — |

## Infraestrutura — Kubernetes

O ambiente de execução é **Kubernetes**, aplicado via `kustomize` a partir dos manifests em `infra/k8s/`. Cada componente do sistema roda como um recurso K8s dedicado — Deployment, Service, ConfigMap, Secret, PVC — dentro do namespace `hotel-system`.

---

# Parte 2 — Infraestrutura e Ambiente

## Pré-requisitos

| Ferramenta | Para que serve | Como verificar |
|---|---|---|
| Docker Desktop | Construir a imagem da aplicação | `docker --version` |
| Kubernetes habilitado | Executar o cluster local | `kubectl version --client` |
| kubectl | Aplicar e inspecionar os manifests | `kubectl cluster-info` |
| Git | Clonar o repositório | `git --version` |

**Duas opções de cluster local:**

- **Docker Desktop** (recomendado no Windows/WSL2): vá em _Settings → Kubernetes → Enable Kubernetes_ e aguarde o cluster subir. Não precisa de configuração extra.
- **Minikube**: alternativa multiplataforma. Onde o passo a passo difere para Minikube, há uma nota indicando o comando alternativo.

> Node.js **não precisa** estar instalado para rodar a aplicação — apenas para executar os testes automatizados.

---

## Configuração (ConfigMap e Secret)

No Kubernetes, variáveis de ambiente são separadas em dois recursos:

**`infra/k8s/configmap.yaml` — variáveis não sensíveis:**

| Variável | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_WEB_PORT` | `3000` |
| `POSTGRES_HOST` | `postgres` (nome do Service interno) |
| `POSTGRES_PORT` | `5432` |
| `POSTGRES_DB` | `gestao_hotel` |
| `POSTGRES_USER` | `hotel_user` |

**`infra/k8s/secret.yaml` — variáveis sensíveis:**

| Variável | Valor padrão (acadêmico) |
|---|---|
| `POSTGRES_PASSWORD` | `hotel_password` |
| `PIX_WEBHOOK_SECRET` | `pms_hotel_pix_webhook_secreto_academico_2026` |
| `MINIO_ROOT_USER` | `minioadmin` |
| `MINIO_ROOT_PASSWORD` | `minioadmin123` |
| `MINIO_PRESIGN_USER` | `gesway-pdf-leitor` — só `s3:GetObject`; assina as URLs de download de PDF (RNF-023) |
| `MINIO_PRESIGN_PASSWORD` | `leitura_pdf_academico_2026` |
| `RABBITMQ_DEFAULT_USER` | `hotel_broker` |
| `RABBITMQ_DEFAULT_PASS` | `rabbitmq_secreto_academico_2026` |
| `RABBITMQ_CORE_USER` | `hotel_core_publisher` — só publica na exchange `gesway.core.events` (T-01.4, catálogo §8) |
| `RABBITMQ_CORE_PASSWORD` | `rabbitmq_core_academico_2026` |
| `RABBITMQ_ANALYTICS_USER` | `hotel_analytics_consumer` — só lê a fila `analytics.core-events` |
| `RABBITMQ_ANALYTICS_PASSWORD` | `rabbitmq_analytics_academico_2026` |

> Em produção, substitua os valores do `secret.yaml` por credenciais reais e **nunca commite o arquivo com senhas reais**. Para este projeto acadêmico os valores estão no repositório para facilitar a avaliação.

**JWT (RS256, ADR-006/T-01.3) é a exceção — não vai no `secret.yaml` versionado.** O
backend assina o token com uma chave privada RSA e verifica com a pública; versionar a
privada anularia o motivo de ter saído do HS256. O secret `jwt-rsa-keys` precisa existir
**antes** do backend subir (sem ele, os pods ficam em `ContainerCreating`):

```bash
node services/core-service/scripts/gerar_chaves_jwt.js   # uma vez por ambiente
```

`scripts/infra_up.sh` e `./start.sh up` criam o secret sozinhos a partir de
`services/core-service/keys/` (via `scripts/k8s_garantir_secret_jwt.sh`) — ou abortam com o
comando acima, se as chaves não existirem. Aplicando os manifests à mão, crie o namespace
**primeiro** (num cluster novo ele ainda não existe) e o secret depois:

```bash
kubectl apply -f infra/k8s/namespace.yaml
kubectl create secret generic jwt-rsa-keys \
  --from-file=jwt-private.pem=services/core-service/keys/jwt-private.pem \
  --from-file=jwt-public.pem=services/core-service/keys/jwt-public.pem \
  -n hotel-system
kubectl apply -k infra/k8s/
```

> **Trocar a chave** exige recriar o secret e `kubectl rollout restart deploy/backend` — cada pod
> guarda a chave em memória. Todas as sessões caem (os tokens antigos deixam de valer), e durante o
> *rollout* pods velhos e novos convivem: `401` intermitente até ele terminar.

Não é necessário criar arquivo `.env` para rodar no Kubernetes — a configuração está inteiramente nos manifests `infra/k8s/`, mais o secret `jwt-rsa-keys` acima.

---

## Como Subir o Ambiente (How to Up)

Siga os passos na ordem. Do zero ao cluster funcionando em menos de 5 minutos.

### Passo 1 — Clonar o repositório

```bash
git clone https://github.com/gabrielreis354/sistema_hotel_prova.git
cd sistema_hotel_prova
```

### Passo 2 — Construir a imagem do backend

O Kubernetes não faz build automático — a imagem precisa existir localmente antes de aplicar os manifests.

**Docker Desktop** (Windows/WSL2 — cluster compartilha o daemon Docker do host):

```bash
docker build -t sistema-gestao-hotel-backend:latest .
```

**Minikube** — o cluster roda dentro de uma VM/container próprio e **não enxerga** o daemon Docker do host. O build deve ocorrer diretamente dentro do daemon do Minikube:

```bash
eval $(minikube docker-env)
docker build -t sistema-gestao-hotel-backend:latest .
```

> `minikube docker-env` aponta as variáveis de ambiente do Docker para o daemon interno do Minikube. Qualquer imagem construída após esse comando fica disponível para os pods imediatamente — sem necessidade de `minikube image load`.
>
> Para restaurar o daemon do host: `eval $(minikube docker-env --unset)`

O `Dockerfile` usa **Multi-stage Build**:

```
Estágio deps   → node:24-alpine  |  npm ci --omit=dev  (só dependências de produção)
Estágio runner → node:24-alpine  |  copia node_modules + código-fonte
```

Resultado: imagem enxuta (~120 MB), sem ferramentas de build, rodando como usuário não-root (`USER node`).

### Passo 3 — Aplicar todos os manifests com Kustomize

```bash
kubectl apply -k infra/k8s/
```

Este único comando cria em sequência:
1. Namespace `hotel-system`
2. ConfigMap `hotel-config` (variáveis de ambiente)
3. Secret `hotel-secret` (credenciais)
4. PostgreSQL: PVC (1 Gi) + StatefulSet + Service (ClusterIP)
5. Backend: Deployment (3 réplicas) + Service (ClusterIP)
6. Nginx: ConfigMap + Deployment + Service (LoadBalancer, porta 80)
7. PodDisruptionBudget do backend (mínimo 2 réplicas disponíveis)
8. NetworkPolicies de isolamento de rede

### Passo 4 — Aguardar os Pods ficarem prontos

```bash
kubectl get pods -n hotel-system -w
```

Aguarde até todos aparecerem como `Running` e `Ready`:

```
NAME                        READY   STATUS    RESTARTS
postgres-0                  1/1     Running   0
backend-xxxxxxx             1/1     Running   0
backend-xxxxxxx             1/1     Running   0
backend-xxxxxxx             1/1     Running   0
nginx-xxxxxxx               1/1     Running   0
```

Ou espere automaticamente com timeout:

```bash
kubectl wait --for=condition=ready pod --all -n hotel-system --timeout=120s
```

### Passo 5 — Executar as migrations

Com o cluster rodando, crie todas as tabelas no banco:

```bash
./start.sh migrate   # Job com a imagem do backend — ver docs/infra/KUBERNETES.md
```

Saída esperada:

```
✅ Conexão com o banco de dados estabelecida.
✅ Migrations executadas com sucesso. Todas as tabelas estão atualizadas.
```

### Passo 6 — (Opcional) Popular com dados de exemplo

```bash
ALLOW_SEED=1 ./start.sh seed   # aplica services/core-service/seed/seed_hotels.sql e depois seed_consumo.sql
```

Cria 2 hotéis com quartos, hóspedes, reservas e pagamentos prontos para uso (165 registros do `seed_hotels.sql`), mais a comanda do `seed_consumo.sql`: cardápio, contas e o garçom `garcom@aurora.example`. O `ALLOW_SEED=1` é a confirmação de propósito: o seed cria usuários com a senha conhecida `senha123`.

### Passo 7 — Verificar o sistema

**No Docker Desktop** (LoadBalancer resolve automaticamente em `localhost`):

```bash
curl http://localhost/health
```

**No Minikube** (precisa de tunnel para LoadBalancer):

```bash
# Em um terminal separado (mantém o túnel aberto):
minikube tunnel

# Em outro terminal:
curl http://localhost/health
```

Resposta esperada:

```json
{ "status": "OK", "timestamp": "...", "service": "Sistema de Gestão de Hotel Backend" }
```

Acesse a documentação completa da API: **http://localhost/api-docs**

---

## Contingência Local (Docker Compose)

> O Termo de Aceite prevê: se a infraestrutura em nuvem falhar no dia da defesa, a equipe pode
> demonstrar a aplicação localmente via Docker/Docker Compose, sem penalidade — desde que os
> arquivos de containerização estejam **atualizados e funcionais**. É isto (T-06.4).
>
> Não usa Kubernetes, não depende do cluster em nuvem (SPEC-02) e não substitui o deploy em
> produção — é a rede de segurança para o dia da apresentação.

### Subir tudo

```bash
cp .env.example .env
# edite o .env: POSTGRES_PASSWORD, ANALYTICS_POSTGRES_PASSWORD, PIX_WEBHOOK_SECRET,
# MINIO_ROOT_PASSWORD, MINIO_PRESIGN_PASSWORD, RABBITMQ_CORE_PASSWORD e
# RABBITMQ_ANALYTICS_PASSWORD são obrigatórios (o compose recusa subir sem eles; senhas do
# MinIO com 8+ caracteres). Já tem os bancos criados? Mantenha as senhas com que eles nasceram.
# Porta 3000 do host já em uso por outra coisa na máquina? defina BACKEND_HOST_PORT=<porta>
# no .env — mas aí o Vite do frontend (abaixo) também precisa apontar pra essa porta.
# Porta 80 já em uso? defina NGINX_PORT=<porta> E MINIO_PUBLIC_ENDPOINT=http://localhost:<porta>
# no .env — os dois juntos, senão o download de PDF (URL assinada) aponta para a porta errada.
node services/core-service/scripts/gerar_chaves_jwt.js   # chaves RS256 do JWT (ADR-006), uma vez só
./start.sh compose-up --build   # = docker compose up -d --build + confere o rabbitmq-setup
docker compose ps          # espere os 6 serviços ficarem "healthy" (não só "Up")
docker compose exec backend node command.js migrate
docker compose exec -e ALLOW_SEED=1 backend node command.js seed   # opcional — dados de demonstração
```

> As chaves do JWT **não entram na imagem** (`keys/` está no `.dockerignore`): o compose monta
> `services/core-service/keys/` no container, somente leitura. Esqueceu de gerar? O backend
> **recusa subir** e fica em `Restarting` no `docker compose ps` — o motivo aparece em
> `docker compose logs backend`. Melhor descobrir aqui do que no primeiro login da defesa.
>
> Duas armadilhas de permissão, as duas com mensagem clara:
> - **Gere as chaves antes do primeiro `up`.** Se o compose subir antes, o Docker cria
>   `services/core-service/keys/` como `root`, e o script de geração não consegue mais gravar — ele
>   mesmo mostra o `sudo rm -rf` para resolver.
> - O backend roda como o usuário `node` (**uid 1000**) e a chave privada é `0600`. No Linux, ela
>   precisa pertencer ao uid 1000 do host — o primeiro usuário no WSL e na maioria das distros. Com
>   outro uid, o backend recusa subir (`EACCES` no log): rode `sudo chown 1000
>   services/core-service/keys/*.pem`.

> `seed` recusa rodar sem `ALLOW_SEED=1` quando `NODE_ENV=production` (o default deste compose) —
> ele cria usuários com senha conhecida (`senha123`), então só roda com confirmação explícita.
> Idempotente: rodar de novo não duplica dados.

### Verificar

```bash
curl http://localhost/health      # atravessa o nginx até o backend
```

Resposta esperada:

```json
{ "status": "OK", "timestamp": "...", "service": "Sistema de Gestão de Hotel Backend" }
```

Documentação da API: **http://localhost/api-docs** · UI de gestão do RabbitMQ (só inspeção
local): **http://localhost:15672**.

Para **confirmar um pagamento PIX** na demonstração (o webhook exige assinatura HMAC — T-06.9 —,
então chamar a rota à mão dá `401`), use o script que assina como o PSP faria. Ele roda dentro
do container, onde o compose já injetou o `PIX_WEBHOOK_SECRET`:

```bash
docker compose exec backend node scripts/simular_pagamento_pix.js <provider_charge_id>
```

O `provider_charge_id` vem na resposta de `POST /public/<subdomínio>/bookings`.

**PDFs de orçamento e contrato** (RNF-023) são baixados por URL assinada de 5 minutos: `GET
/event-quotes/<id>/pdf` responde `302` para `http://localhost/hotel-contracts/...`, que o nginx
repassa ao MinIO. O nginx só deixa passar `GET` de um PDF de orçamento ou contrato com assinatura
na URL — listar o bucket, qualquer outro caminho ou credencial no cabeçalho dão `403`. Quem assina
é um usuário MinIO **só de leitura** (`MINIO_PRESIGN_USER`), criado pelo serviço `minio-setup` a
cada `up`; o root nunca assina URL. A URL usa o `MINIO_PUBLIC_ENDPOINT`: se o navegador acessa o
sistema por outro endereço (outra porta, outra máquina na rede), ajuste a variável.

> `http://localhost/healthz` também responde `200`, mas é um checkpoint **do nginx**, estático —
> não prova que o backend está de pé. Use `/health` (acima) para validar o backend de verdade.

### Observabilidade (opcional — T-02.4)

Prometheus e Grafana ficam fora do `up` padrão. Para a demonstração do monitoramento:

```bash
# no .env: METRICS_TOKEN (openssl rand -hex 32) e GRAFANA_ADMIN_PASSWORD
docker compose --profile observability up -d
```

Grafana em http://localhost:3002 (login `admin` + `GRAFANA_ADMIN_PASSWORD`), pasta **Gesway** →
*Saúde do core e do analytics* e *Mensageria (RabbitMQ)*. O `/metrics` do backend e o do
`analytics-service` exigem `Authorization: Bearer $METRICS_TOKEN` (o mesmo token) e não saem pelo
nginx (404) — o contador por tenant revela o volume de cada hotel. Roteiro de 30 s para a banca:
`docs/roteiro/PASSO_8_GRAFANA.md`. No k8s, o mesmo
conjunto está em `infra/k8s/observability.yaml`; acesso com
`kubectl -n hotel-system port-forward svc/grafana 3002:3000`.

### Frontend

O compose sobe só o backend e a infraestrutura de apoio — não há `Dockerfile` em `frontend/`.
Para demonstrar as telas, rode o frontend localmente, fora do compose. Ele fala com o backend que o
compose expõe em `localhost:3000` e, para os indicadores, com o nginx:

```bash
cd frontend
pnpm install
pnpm --filter app-pms dev   # abre em http://localhost:5173
```

O proxy do `app-pms` (`frontend/apps/pms/src/devProxy.ts`) tem duas regras:
- `/api/analytics` vai para o **nginx**, porque desde a H.3 os indicadores são servidos pelo
  `analytics-service`, que só o nginx alcança. Sem isso, o painel do gerente e os alertas do
  painel Hoje dão 404 (ensaio de 14/11).
- O resto de `/api` vai direto ao core.

As portas são lidas do mesmo `.env` da raiz que o compose usa: `NGINX_PORT` (padrão 80) e
`BACKEND_HOST_PORT` (padrão 3000). Se você mudou alguma delas no `.env`, o Vite acompanha sem
editar nada. Reinicie o `dev` depois de mudar o `.env`.

### Derrubar

```bash
docker compose down          # mantém os volumes (dados do banco preservados)
docker compose down -v       # remove tudo, inclusive os dados — use após a defesa
```

---

## Detalhamento Técnico da Infraestrutura

### Recursos Kubernetes e suas funções

| Recurso | Nome | Réplicas | Função |
|---|---|---|---|
| Namespace | `hotel-system` | — | Isolamento lógico de todos os recursos do projeto |
| ConfigMap | `hotel-config` | — | Variáveis de ambiente não sensíveis |
| Secret | `hotel-secret` | — | Senha do banco, segredo do webhook PIX, credenciais do MinIO e do RabbitMQ (versionado — valores acadêmicos) |
| Secret | `jwt-rsa-keys` | — | Par de chaves RS256 do JWT — **não versionado**, criado por `scripts/k8s_garantir_secret_jwt.sh`; montado em `/app/keys` com `defaultMode: 0400` + `fsGroup: 1000` (efetivo `r--r----- root:1000`) |
| PVC | `postgres-data` | — | Volume persistente de 1 Gi para o PostgreSQL |
| StatefulSet + Service | `postgres` | 1 | Banco de dados (ClusterIP:5432) |
| Deployment + Service | `backend` | **3** | API REST Node.js (ClusterIP:3000) |
| Deployment + Service | `nginx` | 1 | Proxy reverso — único ponto de entrada (LoadBalancer:80) |
| PodDisruptionBudget | `backend-pdb` | — | Garante mínimo de 2 réplicas durante atualizações |
| NetworkPolicy | `postgres-ingress` | — | Permite conexão ao banco somente do backend |
| NetworkPolicy | `backend-ingress` | — | Permite conexão ao backend somente do nginx |

### Arquitetura de rede dentro do cluster

```
Externo (localhost:80)
        |
   [ nginx Service — LoadBalancer ]
        |
   [ nginx Pod ]
        | (NetworkPolicy: só nginx → backend)
   [ backend Service — ClusterIP:3000 ]
        |
   [ backend Pod ] × 3 réplicas
        | (NetworkPolicy: só backend → postgres)
   [ postgres Service — ClusterIP:5432 ]
        |
   [ postgres Pod ]
        |
   [ PVC postgres-data — 1 Gi ]
```

- **Nginx** é o único componente acessível de fora do cluster (via LoadBalancer)
- **Backend e PostgreSQL** são `ClusterIP` — invisíveis ao host
- **NetworkPolicies** garantem que nem nginx nem outros pods possam acessar diretamente o banco

### Por que 3 réplicas no backend?

O backend é **stateless** (não guarda estado entre requisições — toda sessão está no JWT). Isso permite replicação horizontal sem risco de inconsistência. O Kubernetes distribui as requisições entre as 3 réplicas automaticamente via o `backend` Service.

O PodDisruptionBudget (`minAvailable: 2`) garante que durante uma atualização ou falha de nó, pelo menos 2 réplicas continuem respondendo — zero downtime.

### Persistência de dados (PersistentVolumeClaim)

O PostgreSQL usa um PVC de 1 Gi gerenciado pelo cluster. Os dados **sobrevivem** à remoção e recriação do Pod — o volume só é apagado ao deletar explicitamente o PVC:

```bash
kubectl delete pvc postgres-data -n hotel-system
```

### Configuração e segredos no Kubernetes

| Tipo | Recurso | O que armazena |
|---|---|---|
| ConfigMap | `hotel-config` | Variáveis não sensíveis (host, porta, nome do banco) |
| Secret | `hotel-secret` | `POSTGRES_PASSWORD`, `PIX_WEBHOOK_SECRET`, `MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD`, `MINIO_PRESIGN_USER`/`MINIO_PRESIGN_PASSWORD` `RABBITMQ_DEFAULT_USER`/`RABBITMQ_DEFAULT_PASS`, `RABBITMQ_CORE_USER`/`RABBITMQ_CORE_PASSWORD` e `RABBITMQ_ANALYTICS_USER`/`RABBITMQ_ANALYTICS_PASSWORD` (versionado, valores acadêmicos — ver tabela de variáveis sensíveis) |
| Secret | `jwt-rsa-keys` | Chave privada/pública RS256 do JWT (ADR-006) — **não versionado**, gerado por ambiente e criado por `scripts/k8s_garantir_secret_jwt.sh` (chamado por `infra_up.sh` e `start.sh up`) |
| Secret | `hotel-credentials-key` | `CREDENTIALS_KEY`, a chave do cofre de credenciais dos hotéis — **não versionado** e opcional: sem ele, só gravar credencial responde 503. Como criar: comentário em `infra/k8s/backend.yaml` |

Os Pods leem essas variáveis via `envFrom` (ConfigMap), `env.valueFrom.secretKeyRef` (Secret `hotel-secret`) e um volume montado a partir do Secret `jwt-rsa-keys`. Nenhuma credencial está hardcoded nas imagens.

### Otimização da imagem Docker (Multi-stage Build)

```
Estágio deps   → node:24-alpine  |  npm ci --omit=dev
Estágio runner → node:24-alpine  |  copia node_modules + código-fonte
                                    USER node (não-root)
                                    EXPOSE 3000
```

O `.dockerignore` exclui do build: `node_modules/`, `tests/`, `docs/`, `infra/k8s/`, `.git/`, `.env`, `*.md`.

### Segurança

| Medida | Implementação |
|---|---|
| Banco inacessível externamente | `postgres` Service é ClusterIP — sem porta no host |
| Backend inacessível externamente | `backend` Service é ClusterIP |
| Isolamento via NetworkPolicy | postgres só aceita de backend; backend só aceita de nginx |
| Credenciais em Secret K8s | Separadas do código e do ConfigMap |
| Imagem não-root | `USER node` no Dockerfile |
| Multi-tenancy | `tenant_id` em todas as tabelas e queries |

---

# Parte 3 — API e Backend

## Documentação Swagger

A documentação interativa de todos os endpoints está disponível em:

> **http://localhost/api-docs**

Contém todas as rotas documentadas com schemas de requisição/resposta, exemplos de payload e autenticação JWT configurável diretamente na interface (botão **Authorize**).

---

## Autenticação JWT

### Passo 1 — Criar um hotel e usuário administrador

```bash
curl -s -X POST http://localhost/auth/register \
  -H "Content-Type: application/json" \
  -d '{"tenantName":"Hotel Paraíso","name":"Administrador","email":"admin@paraiso.com","password":"senha123"}'
```

Resposta `201`:

```json
{
  "tenant": { "id": "uuid", "name": "Hotel Paraíso", "subdomain": "hotel-paraiso" },
  "user":   { "id": "uuid", "name": "Administrador", "email": "admin@paraiso.com", "role": "ADMIN" }
}
```

### Passo 2 — Fazer login e obter o token JWT

```bash
curl -s -X POST http://localhost/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@paraiso.com","password":"senha123","subdomain":"hotel-paraiso"}'
```

> O campo `subdomain` é recomendado em ambientes multi-tenant. Se o mesmo e-mail existir em dois hotéis diferentes, o sistema retorna `409` e exige o subdomain para identificar corretamente o hotel.

Resposta `200`:

```json
{
  "token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user":  { "id": "uuid", "name": "Administrador", "email": "admin@paraiso.com", "role": "ADMIN" }
}
```

O token é assinado em **RS256** (chave privada só no core, ADR-006) e carrega o payload `{ userId, role, tenantId }` com validade de **8 horas**. Os papéis são `ADMIN`, `RECEPTIONIST` e `WAITER`; o garçom só alcança as rotas da comanda (`services/core-service/app/utils/roles.js`).

### Passo 3 — Usar o token nas requisições

Todas as rotas (exceto `/auth/register` e `/auth/login`) exigem o header `Authorization: Bearer <token>`.

```bash
# Exemplo — listar reservas com o token obtido no Passo 2:
curl -s http://localhost/reservations \
  -H "Authorization: Bearer <cole_o_token_aqui>"
```

**No Swagger** (`http://localhost/api-docs`): clique em **Authorize** (canto superior direito) → cole o token → confirme. Todas as requisições subsequentes serão autenticadas automaticamente.

**No Insomnia/Postman:** adicione o header `Authorization: Bearer <token>` em cada requisição ou configure-o como variável de ambiente no workspace.

---

## Entidades e Rotas

### Tabela de endpoints

> **A referência completa é o Swagger** (`/api-docs`), que também cobre comanda, produtos, contas, reserva direta pública, webhook do PIX e endereço. As rotas B2B (`/corporate-clients`, `/event-quotes`, `/contracts`) ainda não estão no Swagger; estão em `services/core-service/routes/apis/`. A tabela abaixo resume o núcleo de reservas.

| Recurso | Método | Rota | Função |
|---|---|---|---|
| **Auth** | POST | `/auth/register` | Cria hotel + usuário admin |
| | POST | `/auth/login` | Retorna token JWT |
| **Usuários** | GET | `/users` | Lista usuários do hotel |
| | GET | `/users/:id` | Busca usuário por ID |
| | POST | `/users` | Cria usuário |
| | PUT | `/users/:id` | Atualiza usuário |
| | DELETE | `/users/:id` | Remove usuário (soft delete) |
| **Categorias** | GET | `/room-categories` | Lista categorias |
| | GET | `/room-categories/:id` | Busca categoria |
| | POST | `/room-categories` | Cria categoria |
| | PUT | `/room-categories/:id` | Atualiza categoria |
| | DELETE | `/room-categories/:id` | Remove categoria |
| **Quartos** | GET | `/rooms` | Lista quartos |
| | GET | `/rooms/:id` | Busca quarto |
| | GET | `/rooms/available` | Lista quartos disponíveis no período (`?check_in=&check_out=`) |
| | POST | `/rooms` | Cria quarto |
| | PUT | `/rooms/:id` | Atualiza quarto (admin) |
| | PUT | `/rooms/:id/release` | Libera quarto em limpeza (admin ou recepção) |
| | DELETE | `/rooms/:id` | Remove quarto |
| **Hóspedes** | GET | `/guests` | Lista hóspedes |
| | GET | `/guests/:id` | Busca hóspede |
| | POST | `/guests` | Cadastra hóspede |
| | PUT | `/guests/:id` | Atualiza hóspede |
| | DELETE | `/guests/:id` | Remove hóspede |
| **Reservas** | GET | `/reservations` | Lista reservas |
| | GET | `/reservations/:id` | Busca reserva |
| | POST | `/reservations` | Cria reserva |
| | PUT | `/reservations/:id` | Atualiza reserva |
| | DELETE | `/reservations/:id` | Remove reserva (admin) |
| **Estados** | PUT | `/reservations/:id/check-in` | Realiza check-in |
| | PUT | `/reservations/:id/check-out` | Realiza check-out |
| | PUT | `/reservations/:id/cancel` | Cancela reserva |
| **Pivô N:N** | POST | `/reservations/:id/rooms` | Adiciona quarto extra à reserva |
| | DELETE | `/reservations/:id/rooms/:roomId` | Remove quarto da reserva |
| **Pagamentos** | GET | `/payments` | Lista pagamentos |
| | GET | `/payments/:id` | Busca pagamento |
| | POST | `/payments` | Registra pagamento |
| | PUT | `/payments/:id` | Atualiza pagamento (admin) |
| | POST | `/payments/:id/void` | Estorna pagamento (admin) |
| | DELETE | `/payments/:id` | Responde 405 ao admin (pagamento não se apaga, se estorna); 403 aos demais papéis |

### Máquina de estados — Reservas

```
PENDING ──► CONFIRMED ──► CHECKED_IN ──► CHECKED_OUT
   │   │                      ▲
   │   └──── walk-in ─────────┘   (check-in direto de PENDING, no balcão)
   └──► CANCELLED ◄── CONFIRMED
   (apenas PENDING e CONFIRMED podem ser canceladas)
```

### Máquina de estados — Quartos

```
AVAILABLE ──► OCCUPIED  (no check-in)
OCCUPIED  ──► CLEANING  (no check-out)
CLEANING  ──► AVAILABLE   (limpeza concluída — PUT /rooms/:id/release, admin ou recepção; o admin também pela edição)
CLEANING  ──► MAINTENANCE (defeito achado na limpeza — admin)
AVAILABLE ◄─► MAINTENANCE (bloqueio manual — admin)
```

---

## Estrutura do Projeto

> **O backend mudou de lugar em 15/09/2026.** Saiu da raiz e passou para
> `services/core-service/`, primeiro passo da divisão em microsserviços (SPEC-01, ADR-003).
> Os manifests do Kubernetes foram para `infra/k8s/`, e o material superado — `docker/`,
> `modelagem/`, `queries/`, `justificativa/` — para `docs/legado/`.
>
> Na prática: `npm install`, `npm test`, `npm start` e `node command.js` rodam **de dentro de
> `services/core-service/`**, onde ficam o `package.json` e o `.env`. Os scripts de `scripts/`
> e o `start.sh` continuam sendo chamados da raiz.

```
sistema_gestao_hotel/
│
├── services/                       # Um diretório por microsserviço
│   └── core-service/               # Operação do hotel — reservas, hospedagem, pagamentos, consumo
│       ├── _web.js                 # Entrypoint HTTP — inicia o servidor Express
│       ├── command.js              # Entrypoint CLI  — node command.js migrate
│       ├── package.json            # Dependências e scripts DO SERVIÇO
│       ├── Dockerfile              # Multi-stage build — o contexto é esta pasta
│       ├── .dockerignore
│       ├── vitest.config.js
│       │
│       ├── bootstrap/
│       │   ├── app.js              # Inicialização: dotenv + relações Sequelize
│       │   └── config.js           # Constantes globais
│       │
│       ├── app/
│       │   ├── Controllers/        # Um arquivo por ação (Responsabilidade Única)
│       │   │   ├── AuthApi/        #   Register, Login
│       │   │   ├── GuestApi/       #   CRUD de hóspedes
│       │   │   ├── PaymentApi/     #   CRUD de pagamentos
│       │   │   ├── ReservationApi/ #   CRUD + CheckIn + CheckOut + Cancel + Pivot
│       │   │   ├── RoomApi/        #   CRUD + ListAvailable
│       │   │   ├── RoomCategoryApi/#   CRUD de categorias
│       │   │   ├── ProductApi/     #   Catálogo de consumo
│       │   │   ├── AnalyticsApi/   #   Indicadores (sai na T-01.4)
│       │   │   └── UserApi/        #   CRUD de usuários
│       │   ├── Models/             # Modelos Sequelize
│       │   ├── services/pix/       # Provedor de cobrança PIX
│       │   └── utils/              # Utilitários compartilhados (DRY)
│       │
│       ├── database/
│       │   ├── connections/        # Singleton de conexão com PostgreSQL
│       │   └── relations.js        # Associações entre modelos
│       │
│       ├── middlewares/            # authMiddleware · roleMiddleware · tenantMiddleware
│       │
│       ├── routes/
│       │   ├── router.js           # Router principal (monta todos os sub-routers)
│       │   └── apis/               # Sub-routers por domínio
│       │
│       ├── config/swagger.js       # Especificação OpenAPI 3.0
│       ├── db/schema.sql           # Schema SQL — fonte de verdade do banco
│       ├── seed/seed_hotels.sql    # 165 registros de exemplo (2 hotéis)
│       └── tests/                  # Integração (Vitest + Supertest)
│
├── infra/
│   └── k8s/                        # Manifests Kubernetes (ambiente principal)
│       ├── kustomization.yaml      #   Ponto de entrada (kubectl apply -k infra/k8s/)
│       ├── namespace.yaml          #   Namespace hotel-system
│       ├── configmap.yaml          #   Variáveis de ambiente não sensíveis
│       ├── secret.yaml             #   Credenciais (POSTGRES_PASSWORD, PIX_WEBHOOK_SECRET)
│       ├── postgres.yaml           #   PVC + Deployment + Service do PostgreSQL
│       ├── backend.yaml            #   Deployment (3 réplicas) + Service do Node.js
│       ├── nginx.yaml              #   ConfigMap nginx + Deployment + Service LoadBalancer
│       ├── pdb.yaml                #   PodDisruptionBudget (mínimo 2 réplicas)
│       └── networkpolicy.yaml      #   Políticas de rede (postgres ← backend ← nginx)
│
├── frontend/                       # Monorepo pnpm — apps/pms, packages/ui, api-client...
│
├── scripts/                        # qa_checks.sh · estado.sh · setup_db.sh · infra_up.sh
│   └── setup.sql                   # DDL de referência comentado (fins acadêmicos)
│
├── start.sh · test_rotas.sh        # Operação do cluster local
│
└── docs/                           # Documentação técnica, specs e histórico
    ├── specs/                      #   SPEC-01 a SPEC-07
    ├── sugestoes-documentos-oficiais/
    └── legado/                     #   docker/, modelagem/, queries/, justificativa/
```

---

# Parte 4 — Banco de Dados e Testes

## Banco de Dados

### Escolha tecnológica

**Tipo:** SQL relacional
**Provedor:** PostgreSQL 17

**Justificativa:** O sistema gerencia entidades fortemente relacionadas (reservas vinculam hóspedes, quartos, usuários e pagamentos) e opera em modelo multi-tenant com exigência de isolamento garantido por constraints. PostgreSQL oferece integridade referencial nativa via chaves estrangeiras, suporte a UUID como chave primária, índices compostos para multi-tenancy e a constraint `EXCLUDE USING gist` para impedir double-booking no nível do banco. A análise completa está em `justificativa/arquitetura.md`.

### Requisitos do sistema

| Item | Valor |
|---|---|
| Objetivo | Gerenciar reservas hoteleiras em modelo SaaS multi-tenant |
| Principais entidades | Tenant, User, RoomCategory, Room, Guest, Reservation, ReservationRoom, Payment |
| Volume estimado | ~15.000 reservas/ano (10 tenants × 1.500 reservas) |
| Usuários estimados | ~50 usuários simultâneos (recepcionistas + administradores) |
| Consultas principais | Disponibilidade de quartos por período, painel de check-in/out, relatório financeiro, histórico de hóspede |

### Estrutura do banco

> **A referência é o Documento 04 (MER)** dos documentos oficiais. O `services/core-service/db/schema.sql` tem 17 tabelas, mais a do *outbox* criada pelo `migrate`; o `analytics-service` tem banco próprio, com as projeções e o controle de eventos já processados (`processed_events`). A tabela abaixo lista o núcleo de reservas; comanda (`products`, `accounts`, `account_items`, `consumptions`) e B2B (`corporate_clients`, `event_quotes`, `quote_services`, `contracts`, `contract_installments`) estão no Doc 04.

| Tabela | Descrição | Chave primária |
|---|---|---|
| `tenants` | Hotel (raiz do sistema SaaS) | UUID |
| `users` | Usuários do hotel (`ADMIN`, `RECEPTIONIST` ou `WAITER`) | UUID |
| `room_categories` | Categorias de quartos com preço por noite | UUID |
| `rooms` | Quartos físicos com status operacional | UUID |
| `guests` | Hóspedes cadastrados | UUID |
| `reservations` | Reservas de hospedagem com máquina de estados | UUID |
| `reservation_rooms` | Tabela pivô — relação N:N entre reservas e quartos | UUID |
| `payments` | Pagamentos vinculados às reservas | UUID |

Todas as tabelas possuem `tenant_id` como chave estrangeira para isolamento multi-tenant e `deleted_at` para soft delete (dados financeiros nunca são apagados fisicamente).

### Normalização

| Forma Normal | Status | Evidência |
|---|---|---|
| **1FN** | Atendida | Todos os atributos são atômicos; sem grupos repetitivos |
| **2FN** | Atendida | Todas as colunas dependem da chave primária completa (UUID) |
| **3FN** | Atendida | Sem dependências transitivas entre atributos não-chave |
| **Desnormalização intencional** | `tenant_id` em `payments` | Acelera relatórios financeiros sem JOIN adicional com `reservations` |

Análise completa com exemplos em `docs/legado/justificativa/arquitetura.md` (material do 3º semestre).

### Índices

| Tabela | Campo(s) | Tipo | Motivo |
|---|---|---|---|
| `users` | `(email, tenant_id)` | B-Tree UNIQUE | Login multi-tenant sem colisão de e-mail |
| `guests` | `(cpf, tenant_id)` | B-Tree UNIQUE | CPF único por hotel (não global) |
| `tenants` | `subdomain` | B-Tree UNIQUE | Identificação de hotel no login |
| `reservations` | `tenant_id` | B-Tree | Filtro de isolamento em todas as queries |
| `reservations` | `(room_id, check_in_date, check_out_date)` | EXCLUDE USING gist | Impede double-booking no nível do banco |
| `reservations` | `check_in_date` | B-Tree | Painel diário de check-ins |
| `payments` | `reservation_id` | B-Tree | Relatório financeiro por reserva |

### Modelagem visual

Os diagramas do 3º semestre estão em `docs/legado/modelagem/` (o MER vigente é o do Documento 04):

| Arquivo | Conteúdo |
|---|---|
| `docs/legado/modelagem/der.png` | Diagrama Entidade-Relacionamento (DER) |
| `docs/legado/modelagem/modelo_logico.png` | Diagrama Lógico com PK/FK/UK |
| `docs/legado/modelagem/dicionario_dados.md` | Dicionário completo: tipo, constraint e descrição de cada coluna |

### Consultas críticas

As consultas do 3º semestre estão em `docs/legado/queries/`:

| Arquivo | Consultas |
|---|---|
| `docs/legado/queries/crud.sql` | CRUD completo de todas as entidades com isolamento por `tenant_id` |
| `docs/legado/queries/consultas_avancadas.sql` | 5 JOINs complexos: painel de check-in/out, histórico de hóspede com saldo, busca por CPF, detecção de conflito de datas |
| `docs/legado/queries/agregacoes.sql` | 5 agregações: receita por mês, taxa de ocupação, ranking de quartos, ticket médio por categoria, top 10 hóspedes |

---

## Schema e Migrations

O schema completo está em `services/core-service/db/schema.sql`. Para criar ou atualizar todas as tabelas:

```bash
./start.sh migrate   # Job com a imagem do backend — ver docs/infra/KUBERNETES.md
```

O comando usa `sequelize.sync({ alter: true })` — cria tabelas inexistentes e adiciona colunas novas sem derrubar dados existentes.

Para recriar o banco do zero a partir do schema SQL:

```bash
# Via Kubernetes
kubectl exec -n hotel-system -i statefulset/postgres -- \
  psql -U hotel_user -d gestao_hotel < scripts/setup.sql
```

---

## Dados de Teste (Seed)

O arquivo `services/core-service/seed/seed_hotels.sql` cria **165 registros** distribuídos entre 2 hotéis:

| Tabela | Hotel Aurora | Pousada Sol | Total |
|---|---|---|---|
| `tenants` | 1 | 1 | **2** |
| `room_categories` | 3 | 2 | **5** |
| `rooms` | 15 | 10 | **25** |
| `users` | 3 | 2 | **5** |
| `guests` | 40 | 20 | **60** |
| `reservations` | 25 | 15 | **40** |
| `payments` | 18 | 10 | **28** |

Distribuição de status das reservas (Hotel Aurora): 8 CHECKED_OUT · 5 CONFIRMED · 5 PENDING · 4 CHECKED_IN · 3 CANCELLED.

**Executar o seed:**

```bash
ALLOW_SEED=1 ./start.sh seed   # aplica services/core-service/seed/seed_hotels.sql e depois seed_consumo.sql
```

O seed é **idempotente** — pode ser executado múltiplas vezes sem duplicar registros (usa `ON CONFLICT DO NOTHING`).

### Verificar o seed via API

Após rodar o seed, confirme que os dados estão presentes fazendo login com um dos usuários criados e consultando as rotas. Todos os usuários do seed têm senha **`senha123`**.

**1. Login como Hotel Aurora:**

```bash
TOKEN=$(curl -s -X POST http://localhost/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@aurora.example","password":"senha123","subdomain":"aurora"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")
echo "Token obtido: ${TOKEN:0:40}..."
```

**2. Categorias de quartos (espera 3: Standard, Suite, Presidencial):**

```bash
curl -s http://localhost/room-categories \
  -H "Authorization: Bearer $TOKEN" \
  | python3 -c "
import sys, json
cats = json.load(sys.stdin)
print(f'{len(cats)} categorias:')
for c in cats:
    print(f'  - {c[\"name\"]} | capacidade {c[\"capacity\"]} | R\${c[\"price_per_night\"]}/noite')
"
```

Resposta esperada:
```
3 categorias:
  - Standard     | capacidade 2 | R$150.00/noite
  - Suite        | capacidade 4 | R$350.00/noite
  - Presidencial | capacidade 6 | R$800.00/noite
```

**3. Quartos (espera 15):**

```bash
curl -s http://localhost/rooms \
  -H "Authorization: Bearer $TOKEN" \
  | python3 -c "
import sys, json
rooms = json.load(sys.stdin)
print(f'{len(rooms)} quartos cadastrados')
by_cat = {}
for r in rooms:
    cat = r['category']['name']
    by_cat[cat] = by_cat.get(cat, 0) + 1
for cat, n in by_cat.items():
    print(f'  {cat}: {n} quarto(s)')
"
```

Resposta esperada:
```
15 quartos cadastrados
  Standard: 8 quarto(s)
  Suite: 5 quarto(s)
  Presidencial: 2 quarto(s)
```

**4. Quartos disponíveis para uma data futura:**

```bash
curl -s "http://localhost/rooms/available?check_in=2026-12-01&check_out=2026-12-05" \
  -H "Authorization: Bearer $TOKEN" \
  | python3 -c "
import sys, json
rooms = json.load(sys.stdin)
print(f'{len(rooms)} quarto(s) disponível(is) para dez/2026:')
for r in rooms:
    print(f'  Quarto {r[\"number\"]} ({r[\"category\"][\"name\"]}) — R\${r[\"category\"][\"price_per_night\"]}/noite')
"
```

**5. Hóspedes (espera 40):**

```bash
curl -s http://localhost/guests \
  -H "Authorization: Bearer $TOKEN" \
  | python3 -c "import sys,json; g=json.load(sys.stdin); print(f'{len(g)} hóspedes cadastrados')"
```

**6. Reservas com distribuição de status (espera 25):**

```bash
curl -s http://localhost/reservations \
  -H "Authorization: Bearer $TOKEN" \
  | python3 -c "
import sys, json
from collections import Counter
reservations = json.load(sys.stdin)
status = Counter(r['status'] for r in reservations)
print(f'{len(reservations)} reservas no total:')
for s, n in sorted(status.items()):
    print(f'  {s}: {n}')
"
```

Resposta esperada:
```
25 reservas no total:
  CANCELLED: 3
  CHECKED_IN: 4
  CHECKED_OUT: 8
  CONFIRMED: 5
  PENDING: 5
```

**7. Pagamentos (espera 18):**

```bash
curl -s http://localhost/payments \
  -H "Authorization: Bearer $TOKEN" \
  | python3 -c "
import sys, json
from collections import Counter
payments = json.load(sys.stdin)
methods = Counter(p['method'] for p in payments)
total = sum(float(p['amount']) for p in payments)
print(f'{len(payments)} pagamentos | Total: R\${total:,.2f}')
for m, n in sorted(methods.items()):
    print(f'  {m}: {n} pagamento(s)')
"
```

Resposta esperada:
```
18 pagamentos | Total: R$18.500,00
  CARTAO: 6 pagamento(s)
  DINHEIRO: 3 pagamento(s)
  PIX: 9 pagamento(s)
```

> **Isolamento multi-tenant:** repita o login com `admin@sol.example` / `aurora` → `sol` e verá apenas os dados da Pousada Sol (10 quartos, 20 hóspedes, 15 reservas, 10 pagamentos) — os dados do Hotel Aurora **nunca aparecem**.

---

## Testes Automatizados

A suite usa **Vitest + Supertest** com PostgreSQL real (banco separado `gestao_hotel_test`). Os testes não usam mocks — exercitam rotas HTTP reais, JWT real e transações reais no banco.

### Pré-requisitos para rodar os testes

Os testes usam `Supertest` que executa a API em processo, mas precisam de **PostgreSQL real acessível em `localhost:5432`**. Com o ambiente Kubernetes rodando, exponha o banco via port-forward:

```bash
# Abre o túnel postgres → localhost:5432 (mantenha este terminal aberto)
kubectl port-forward -n hotel-system svc/postgres 5432:5432
```

### Executar os testes

```bash
# Requer Node.js 24 — use nvm se necessário
nvm use 24

# Rodar suite completa
npm test
```

O `globalSetup` cria automaticamente o banco `gestao_hotel_test` e sincroniza o schema. Nenhuma configuração manual é necessária.

Os testes rodam de dentro de `services/core-service/` (e de `services/analytics-service/` para o outro serviço). O número de arquivos e de testes muda a cada PR; o valor de referência é o da última execução verde do workflow `ci-core-service` no GitHub Actions.

### Cobertura dos testes

Alguns dos arquivos (a pasta `tests/` tem a lista completa):

| Arquivo | O que valida |
|---|---|
| `auth.test.js` | Registro, login, JWT, colisão de e-mail multi-tenant, desambiguação por subdomain |
| `rooms.test.js` | CRUD de quartos, disponibilidade por período, conflito de datas |
| `guests.test.js` | CRUD de hóspedes, soft delete |
| `reservations.test.js` | CRUD, máquina de estados (check-in/out/cancel), conflito de reservas |
| `payments.test.js` | CRUD de pagamentos, soft delete |
| `room-categories.test.js` | CRUD de categorias |
| `tenant-isolation.test.js` | Garante que Tenant B nunca acessa dados do Tenant A |

---

# Evidências de Verificação

Comandos para validar o sistema em execução no Kubernetes:

```bash
# 1. Listar todos os Pods e confirmar que estão Running e Ready
kubectl get pods -n hotel-system

# 2. Listar os Services e confirmar os tipos (ClusterIP vs LoadBalancer)
kubectl get svc -n hotel-system

# 3. Ver detalhes do Deployment do backend (3 réplicas)
kubectl describe deployment backend -n hotel-system

# 4. Confirmar as NetworkPolicies ativas
kubectl get networkpolicy -n hotel-system

# 5. Verificar o PVC do PostgreSQL (status: Bound)
kubectl get pvc -n hotel-system

# 6. Testar persistência: deletar e recriar o Pod do postgres
#    Os dados devem permanecer no PVC
kubectl delete pod -n hotel-system -l app=postgres
kubectl wait --for=condition=ready pod -l app=postgres -n hotel-system --timeout=60s
curl http://localhost/health

# 7. Confirmar que o banco é inacessível diretamente pelo host
#    (Service é ClusterIP — sem porta exposta. O comando abaixo deve recusar a conexão)
psql -h localhost -p 5432 -U hotel_user -d gestao_hotel

# 8. Ver logs do backend (todos os Pods)
kubectl logs -n hotel-system -l app=backend --tail=20

# 9. Ver logs do Nginx
kubectl logs -n hotel-system -l app=nginx --tail=20

# 10. Verificar a imagem construída (multi-stage, tamanho reduzido)
docker images | grep sistema-gestao-hotel-backend
```

URL de acesso à aplicação: **http://localhost**
Documentação Swagger: **http://localhost/api-docs**
Health check: **http://localhost/health**

---

# Demo ao Vivo — Persistência e Segurança

Sequência de comandos usada na apresentação para demonstrar persistência de dados e isolamento de rede.

## Parte 1 — PVC e Persistência

```bash
# 1. Confirmar que o PVC está Bound (armazenamento persistente ativo)
kubectl get pvc -n hotel-system

# 2. Contar reservas antes de derrubar o pod
kubectl exec -n hotel-system statefulset/postgres -- \
  psql -U hotel_user -d gestao_hotel -c "SELECT COUNT(*) AS reservas FROM reservations;"

# 3. Deletar o pod do PostgreSQL
kubectl delete pod -n hotel-system -l app=postgres

# 4. Aguardar o pod ser recriado automaticamente pelo StatefulSet
kubectl wait --for=condition=ready pod -l app=postgres -n hotel-system --timeout=60s

# 5. Contar reservas depois — número deve ser idêntico ao do passo 2
kubectl exec -n hotel-system statefulset/postgres -- \
  psql -U hotel_user -d gestao_hotel -c "SELECT COUNT(*) AS reservas FROM reservations;"
```

> O pod foi destruído e recriado do zero. O PVC preservou todos os dados.

## Parte 2 — Segurança e Isolamento de Rede

```bash
# 6. Verificar que as credenciais estão num Secret (separado do código)
kubectl get secret hotel-secret -n hotel-system

# 7. Tentar conectar ao banco diretamente pelo host — deve recusar
#    O banco é ClusterIP: sem nenhuma porta exposta fora do cluster
psql -h localhost -p 5432 -U hotel_user -d gestao_hotel

# 8. Listar as NetworkPolicies ativas no namespace
kubectl get networkpolicy -n hotel-system

# 9. Ver a policy do banco: apenas pods com label app=backend podem conectar
kubectl describe networkpolicy postgres-ingress -n hotel-system
```

> ClusterIP + NetworkPolicy = defesa em profundidade. O banco não existe fora do cluster e, dentro dele, só o backend pode alcançá-lo.

---

# Troubleshooting

### Pods ficam em `Pending` ou `CrashLoopBackOff`

```bash
# Ver o status detalhado do Pod com falha
kubectl describe pod -n hotel-system <nome-do-pod>

# Ver logs do Pod
kubectl logs -n hotel-system <nome-do-pod>
```

Causas comuns:
- **`ImagePullBackOff`**: a imagem não foi construída ou não está disponível no cluster. Refaça o build:
  ```bash
  docker build -t sistema-gestao-hotel-backend:latest .
  # Se Minikube:
  minikube image load sistema-gestao-hotel-backend:latest
  ```
- **`Pending` sem nó disponível**: cluster sem recursos. Verifique `kubectl describe node`.

### "relation 'tenants' does not exist"

As migrations não foram executadas após subir o cluster:

```bash
./start.sh migrate   # Job com a imagem do backend — ver docs/infra/KUBERNETES.md
```

### Backend não consegue conectar ao PostgreSQL

```bash
# Verificar se o Pod do postgres está Ready
kubectl get pods -n hotel-system -l app=postgres

# Ver logs do postgres
kubectl logs -n hotel-system -l app=postgres

# Verificar se o Service existe
kubectl get svc postgres -n hotel-system
```

O backend conecta ao PostgreSQL pelo nome de Service `postgres` — resolvido internamente pelo DNS do cluster. Não use IPs fixos.

### http://localhost não responde

**No Docker Desktop:** o Service LoadBalancer resolve em `localhost` automaticamente. Verifique se o Pod do nginx está `Running`:
```bash
kubectl get pods -n hotel-system -l app=nginx
```

**No Minikube:** o LoadBalancer precisa de tunnel ativo:
```bash
minikube tunnel
```
Deixe o comando rodando em um terminal separado.

### "password authentication failed" no PostgreSQL

```bash
# Ver o conteúdo do Secret (decodificado)
kubectl get secret hotel-secret -n hotel-system -o jsonpath='{.data.POSTGRES_PASSWORD}' | base64 -d
```

Se precisar recriar tudo do zero:
```bash
kubectl delete -k infra/k8s/
kubectl apply -k infra/k8s/
kubectl wait --for=condition=ready pod --all -n hotel-system --timeout=120s
./start.sh migrate   # Job com a imagem do backend — ver docs/infra/KUBERNETES.md
```

---

# Pipeline CI/CD

Cinco workflows do GitHub Actions. O `ci.yml` roda em todo PR; os outros quatro só quando o PR mexe nos caminhos do seu serviço (filtro de `paths`):

| Workflow | O que faz |
|---|---|
| `ci.yml` | Checagens determinísticas do repositório (`scripts/qa_checks.sh`) |
| `ci-core-service.yml` | Testes e cobertura do `core-service`, com PostgreSQL e RabbitMQ de serviço |
| `ci-analytics-service.yml` | Testes e cobertura do `analytics-service` |
| `ci-frontend.yml` | Typecheck, testes e build do monorepo `frontend/` |
| `ci-e2e.yml` | Roteiro da demonstração no navegador (Playwright); avisa, mas não bloqueia o merge |

Nenhum workflow publica imagem nem faz *deploy*: no 4º semestre o ambiente é o Docker Compose local. Publicação em *registry* e *deploy* na nuvem são do 5º semestre (Documento 05).

---

# Kubernetes

A pasta `infra/k8s/` contém os manifests para executar a mesma arquitetura no Kubernetes:

| Recurso | Função |
|---|---|
| `namespace.yaml` | Isola os recursos no namespace `hotel-system` |
| `configmap.yaml` | Guarda variáveis não sensíveis da aplicação |
| `secret.yaml` | Guarda senha do banco e segredo JWT |
| `postgres.yaml` | Cria PostgreSQL com volume persistente e Service interno |
| `backend.yaml` | Cria 3 réplicas da API Express e Service interno |
| `nginx.yaml` | Cria Nginx como ponto de entrada HTTP |
| `kustomization.yaml` | Aplica todos os manifests em conjunto |

Fluxo no cluster:

```
Cliente → Nginx Service → Backend Service → PostgreSQL Service
```

Aplicação dos manifests:

```bash
docker build -t sistema-gestao-hotel-backend:latest .
kubectl apply -k k8s
kubectl get pods -n hotel-system
```

Mais detalhes em `docs/infra/KUBERNETES.md`.

---

# Limpeza após Avaliação

```bash
# Remover todos os recursos do cluster — PVC e dados do banco são preservados
kubectl delete -k infra/k8s/

# Remover tudo incluindo o PVC (apaga os dados do banco permanentemente)
kubectl delete -k infra/k8s/
kubectl delete pvc postgres-data -n hotel-system
```

> **Atenção:** deletar o PVC `postgres-data` apaga permanentemente todos os dados do banco PostgreSQL. Esta operação é irreversível.

---

*Gesway — Projeto Experimental de ADS, UniFAAT 2026*
*Node.js 24 · Express 4 · Sequelize 6 · PostgreSQL 17 · Kubernetes · Nginx*
*Grupo: Gabriel · Sirlande · Weslley*
