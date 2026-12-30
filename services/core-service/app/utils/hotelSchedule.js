/**
 * Horários de entrada e saída do hotel (SPEC-12, RF-062, T-12.2).
 *
 * Base legal: Lei 11.771/2008, art. 23, §§ 4º e 6º, regulamentado pela Portaria MTur 28/2025
 * (em vigor desde 15/12/2025). A diária é de 24 horas e até 3 delas podem ir para a limpeza:
 * o horário de entrada fica no máximo 3 horas depois do de saída. Cada hotel define os seus e
 * os informa ao hóspede antes da contratação. Entrada antecipada e saída tardia só podem ser
 * cobradas se o valor e a regra foram informados antes (por isso a política do hotel).
 *
 * Horários 'HH:MM', que se comparam como texto.
 */
export const MAX_CLEANING_MINUTES = 180;

// Sem horário de saída cadastrado, a chegada de madrugada e o walk-in do dia anterior contam
// até 12:00, o mais comum no mercado (decisão do Gabriel de 21/12). A regra das 3 horas de limpeza
// também conta desse horário (decisão do Sirlande de 29/12). O padrão NÃO serve para
// cobrar saída tardia: a portaria só permite cobrar o que foi informado ao hóspede.
export const DEFAULT_CHECK_OUT_TIME = '12:00';

const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Horário de saída que vale para a janela da chegada: o do hotel ou o padrão. */
export function effectiveCheckOutTime(tenant) {
    return tenant?.check_out_time ?? DEFAULT_CHECK_OUT_TIME;
}

export const HOTEL_TIMES_CLEANING_LIMIT = 'HOTEL_TIMES_CLEANING_LIMIT';

/**
 * Entrada mais de 3 horas depois da saída tira do hóspede parte das 21 horas de uso que a
 * portaria garante. Entrada antes da saída (11:00 e 12:00) dá mais tempo e vale.
 * Sem saída cadastrada, confere contra o padrão de 12:00. Devolve o corpo do 422 ou null.
 */
export function cleaningGapError(checkInTime, checkOutTime) {
    if (!checkInTime) return null;
    const checkOut = checkOutTime || DEFAULT_CHECK_OUT_TIME;
    if (minutes(checkInTime) - minutes(checkOut) <= MAX_CLEANING_MINUTES) return null;
    return {
        code: HOTEL_TIMES_CLEANING_LIMIT,
        error: `A entrada (${checkInTime}) fica mais de 3 horas depois da saída (${checkOutTime || `sem horário cadastrado, vale ${DEFAULT_CHECK_OUT_TIME}`}). `
            + 'A Portaria MTur 28/2025 limita a limpeza a 3 horas da diária',
    };
}
