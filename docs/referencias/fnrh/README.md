# FNRH Digital — documentação oficial salva

Cópia local da documentação do governo usada na SPEC-12, para consulta e busca sem depender do site.
Baixada em **15/12/2026**. Material do Ministério do Turismo e do Serpro, sem alteração nossa nos PDFs.

| Comece por | Para quê |
|---|---|
| [`RESUMO_INTEGRACAO.md`](RESUMO_INTEGRACAO.md) | O que o backend precisa saber: rotas, campos obrigatórios, domínios e erros do próprio manual |
| [`PEDIDO_DE_CREDENCIAL.md`](PEDIDO_DE_CREDENCIAL.md) | Passo a passo para pedir a chave de homologação e o texto do chamado |

## Arquivos

| Arquivo | O que é | Versão |
|---|---|---|
| `api-v2-4-2.pdf` | Manual da API v2 | A capa diz 2.4, de 19/06/2026; é o arquivo publicado no link da v2.4.2 |
| `changelog-api-v2-4-2.pdf` | Mudanças da API | 2.4.2, de 03/08/2026 |
| `chave-api-passo-a-passo.pdf` | Como gerar a chave | sem versão |
| `homologacao-govbr-staging.pdf` | Conta no gov.br de *staging* | sem versão |
| `manual-modulo-hospedagem.pdf` | Manual do portal do hotel | sem versão conferida |
| `portaria-mtur-41-2025.pdf` | Portaria que cria a FNRH Digital | 14/11/2025, redação original |

Os PDFs estão em `original/` e o texto extraído em `texto/`, com o mesmo nome:

```bash
grep -rn "cpf_solicitante" docs/referencias/fnrh/texto/
```

**Limites do texto extraído:** perde as marcas ✅ e ❌ da coluna "Obrigatório", embaralha algumas
tabelas e não traz o que está em imagem. O resumo já tem os obrigatórios conferidos no PDF. Em dúvida,
vale o PDF.

## Origem

- [Página de integração do MTur](https://www.gov.br/turismo/pt-br/acesso-a-informacao/acoes-e-programas/programas-projetos-acoes-obras-e-atividades/ficha-nacional-de-registro-de-hospedes/modulo-meio-de-hospedagem/meios-de-hospedagem-com-pms): API, changelog, chave e homologação. O manual do portal fica na página irmã, "sem PMS".
- Portaria: [publicação no DOU](https://www.in.gov.br/web/dou/-/portaria-mtur-n-41-de-14-de-novembro-de-2025-670238654). O PDF é a impressão dessa página hospedada pelo [portal GP1](https://www.gp1.com.br/media/uploads/2026/03/05/portaria-mtur-no-41-de-14-de-novembro-de-2025-portaria-mtur-no-41-de-14-de-novembro-de-2025-dou-imprensa-nacional.pdf). O art. 46 foi alterado depois pela Portaria MTur 4/2026 (90 → 150 dias), que não está salva aqui.

## Conferir se o governo publicou versão nova

Baixe de novo e compare com [`SHA256SUMS`](SHA256SUMS). Hash diferente: leia o changelog antes de
trocar o arquivo, e atualize o resumo e o simulador.

```bash
cd docs/referencias/fnrh && sha256sum -c SHA256SUMS
```
