import { FNRH_ERROR_MESSAGE_MAX_LENGTH } from '../../utils/fnrhEnums.js';

/**
 * O que fazer com cada resposta do MTur (SPEC-12 §5.4):
 *   REJECTED   400, 404, 422      → a ficha fica recusada, com o motivo, até ser corrigida
 *   CREDENTIAL 401                → suspende os envios do hotel naquele ambiente
 *   FORBIDDEN  403                → vale para a ficha; dois usuários diferentes bloqueiam o hotel
 *   TRANSIENT  5xx, 408, 409, 429, prazo esgotado, rede, e qualquer outro código → nova tentativa.
 *              O 409 ("já existe") entra aqui: a nova tentativa consulta o MTur antes e acha o registro.
 *
 * Código desconhecido cai em TRANSIENT de propósito: nova tentativa não perde a ficha, e a que
 * nunca sai aparece no aviso de 24 horas. Recusar por engano faria a ficha parar calada.
 */
export const FNRH_ERROR_KINDS = Object.freeze({
    REJECTED: 'REJECTED',
    CREDENTIAL: 'CREDENTIAL',
    FORBIDDEN: 'FORBIDDEN',
    TRANSIENT: 'TRANSIENT',
});

const REJECTED_STATUSES = [400, 404, 422];

export function classifyStatus(status) {
    if (REJECTED_STATUSES.includes(status)) return FNRH_ERROR_KINDS.REJECTED;
    if (status === 401) return FNRH_ERROR_KINDS.CREDENTIAL;
    if (status === 403) return FNRH_ERROR_KINDS.FORBIDDEN;
    return FNRH_ERROR_KINDS.TRANSIENT;
}

/**
 * Falha de uma chamada ao MTur. `message` vai ao log e nunca traz dado da pessoa nem a resposta
 * do MTur, que pode repetir nome ou documento. A resposta fica em `detail`, que só é gravada na
 * ficha para a recepção ver (CA-12.k e CA-12.m).
 */
export class FnrhError extends Error {
    constructor(kind, { status = null, code, detail = null, route } = {}) {
        super(`FNRH ${route ?? ''}: ${code ?? (status ? `HTTP ${status}` : kind)}`.replace(/\s+:/, ':'));
        this.name = 'FnrhError';
        this.kind = kind;
        this.status = status;
        this.code = code ?? (status ? `HTTP_${status}` : kind);
        this.detail = detail ? String(detail).slice(0, FNRH_ERROR_MESSAGE_MAX_LENGTH) : null;
    }
}

/** Resposta inesperada mas com status de sucesso (corpo sem os ids, por exemplo). */
export function unexpectedResponse(route) {
    return new FnrhError(FNRH_ERROR_KINDS.TRANSIENT, { route, code: 'UNEXPECTED_RESPONSE' });
}
