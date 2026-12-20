// Situações do envio à FNRH Digital (SPEC-12 §5.4). Fonte única da verdade: model, CHECK
// fnrh_submissions_status_allowlist (database/applyDbConstraints.js) e worker.
//
//   INCOMPLETE → falta dado obrigatório ou o CPF de quem fez o check-in
//   PENDING    → pronta, ou aguardando nova tentativa: o worker envia
//   SENT       → check-in aceito pelo MTur; aguarda a saída
//   COMPLETED  → check-out aceito. Fim
//   REJECTED   → 400/404 do MTur (ou 403 de um usuário só), com o motivo
//   BLOCKED    → 401, credencial ausente ou que não abre: suspende o hotel naquele ambiente
//   CLOSED     → encerrada pelo ADMIN, com justificativa (fase B)
export const FNRH_STATUSES = ['INCOMPLETE', 'PENDING', 'SENT', 'COMPLETED', 'REJECTED', 'BLOCKED', 'CLOSED'];

// Ambientes da fila. Os mesmos do cofre (app/services/credentials/providers.js): a credencial
// usada é sempre a do ambiente em que a linha nasceu.
export const FNRH_ENVIRONMENTS = ['simulator', 'homologation', 'production'];

// D-12: o primeiro envio espera 15 minutos depois do check-in. Erro de digitação percebido
// no balcão ainda é corrigido antes de ir ao governo.
export const FNRH_SEND_DELAY_MS = 15 * 60 * 1000;

// Ficha sem envio há mais que isto avisa o ADMIN e conta em /metrics (CA-12.ap).
export const FNRH_STALE_AFTER_MS = 24 * 60 * 60 * 1000;

// Teto do motivo da recusa guardado: texto do MTur, não documento.
export const FNRH_ERROR_MESSAGE_MAX_LENGTH = 500;
