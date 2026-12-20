import { FNRH_ERROR_KINDS, FnrhError, classifyStatus, unexpectedResponse } from './errors.js';
import { onlyDigits } from '../../utils/onlyDigits.js';

/**
 * Cliente HTTP único da API v2 da FNRH Digital (SPEC-12 §5.1). O mesmo código fala com o
 * simulador, a homologação e a produção: só mudam o endereço (fixo por ambiente, em ./index.js)
 * e a credencial do hotel.
 *
 * - Autenticação: HTTP Basic com `usuario:chave` do hotel, que vem do cofre.
 * - `cpf_solicitante`: CPF de quem fez o check-in, exigido no registro.
 * - Prazo por chamada: governo lento não prende o worker.
 *
 * Nada daqui vai ao log: nem o corpo, nem a resposta, nem a credencial.
 */
export const DEFAULT_TIMEOUT_MS = 10000;
const MAX_LIST_PAGES = 20;

export function createFnrhClient({ baseUrl, credential, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = globalThis.fetch }) {
    const authorization = `Basic ${Buffer.from(`${credential.username}:${credential.api_key}`).toString('base64')}`;

    async function call(route, method, path, { json, text, headers = {} } = {}) {
        let response;
        try {
            response = await fetchImpl(`${baseUrl}${path}`, {
                method,
                headers: {
                    authorization,
                    accept: 'application/json',
                    ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
                    ...(text !== undefined ? { 'content-type': 'text/plain' } : {}),
                    ...headers,
                },
                body: json !== undefined ? JSON.stringify(json) : text,
                signal: AbortSignal.timeout(timeoutMs),
            });
        } catch (error) {
            const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
            throw new FnrhError(FNRH_ERROR_KINDS.TRANSIENT, { route, code: timedOut ? 'TIMEOUT' : 'NETWORK' });
        }

        let body = null;
        try {
            body = await response.json();
        } catch {
            body = null;
        }
        if (!response.ok) {
            throw new FnrhError(classifyStatus(response.status), { route, status: response.status, detail: body?.mensagem ?? null });
        }
        return body;
    }

    return {
        /** POST /hospedagem/registrar: cria a reserva no MTur com os hóspedes. */
        async registerStay(body, requesterCpf) {
            const result = await call('registrar', 'POST', '/hospedagem/registrar', { json: body, headers: { cpf_solicitante: requesterCpf } });
            const reservationId = result?.dados?.reserva?.reserva_id;
            const guestIds = (result?.dados?.dados_hospedes ?? []).map((g) => g?.hospede_id);
            if (!reservationId || guestIds.length !== body.dados_hospede.length || guestIds.some((id) => !id)) {
                throw unexpectedResponse('registrar');
            }
            return { reservationId, guestIds };
        },

        /**
         * A reserva com este `numero_reserva`, ou `null`. Comparação por igualdade: o manual não
         * diz se o filtro `codigo_reserva` é exato, e "R-1" não pode casar com "R-10".
         */
        async findReservation(reservationNumber) {
            for (let page = 1; page <= MAX_LIST_PAGES; page += 1) {
                const query = new URLSearchParams({ page_number: String(page), codigo_reserva: reservationNumber });
                const result = await call('listarReservas', 'GET', `/reservas?${query}`);
                const found = (result?.dados ?? []).find((r) => r?.numero_reserva === reservationNumber);
                if (found) return found;
                if (page >= Number(result?.pagination?.TotalPaginas ?? 1)) return null;
            }
            return null;
        },

        /** GET /reservas/{id}/hospedes: os hóspedes gravados, com o documento e a situação. */
        async listReservationGuests(reservationId) {
            const result = await call('hospedesDaReserva', 'GET', `/reservas/${encodeURIComponent(reservationId)}/hospedes`);
            return (result?.dados ?? []).map((item) => ({
                guestId: item?.hospede?.hospede_id,
                // Só dígitos: o MTur pode devolver o CPF formatado, e a busca compara com o cadastro.
                documentNumber: onlyDigits(item?.pessoa?.numero),
                situation: item?.hospede?.situacao_hospede_id,
            }));
        },

        /** PATCH /hospedes/{id}/checkout: a hora real da saída, em texto puro e UTC (CA-12.l). */
        async checkoutGuest(guestId, at) {
            await call('checkoutHospede', 'PATCH', `/hospedes/${encodeURIComponent(guestId)}/checkout`, { text: new Date(at).toISOString() });
        },
    };
}
