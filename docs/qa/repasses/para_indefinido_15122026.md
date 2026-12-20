# Repasse — dono indefinido · 15/12/2026

Origem: auditoria do PR #248 (`docs/qa/redteam_t058-dados-do-hotel_15dez2026.md`). Defeito anterior à branch; não a reprova.

### 🟡 [Validação] `PUT /tenants/me` responde 500 ou grava valor inválido em campos antigos
**Onde:** `services/core-service/app/Controllers/TenantApi/UpdateTenantController.js:29-40`
**Cenário (confirmado por requisição):**
- `deposit_percent: ""` → 500: `Number('')` é 0 e passa na validação, mas o texto vazio vai ao banco.
- `deposit_percent: null` → 500, pelo mesmo motivo.
- `legal_id: {"a":1}` → 500.
- `legal_id: 123` ou `""` → 200. O CNPJ aceita qualquer texto, e a FNRH e o resumo fiscal vão depender dele.

**Regra violada:** entrada inválida deve dar 400.
**Correção sugerida:** exigir `Number.isInteger(deposit_percent)` sem conversão e validar `legal_id` como CNPJ opcional, por uma entrada em `HOTEL_PROFILE_FIELDS`. Antes, conferir o CNPJ do seed e dos testes.
