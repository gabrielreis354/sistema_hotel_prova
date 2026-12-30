/**
 * Reserva com entrada no passado (SPEC-11, T-11.2, CA-11.f). O PMS aceitava `check_in_date`
 * de ontem (201): a reserva nascia vencida e a conta podia lançar diária de noite que não houve.
 * Hoje continua valendo — é o walk-in do balcão.
 *
 * Na troca de datas só conta a entrada que MUDA (parecer do Sirlande de 22/11, 🟡1): quem está
 * na casa desde ontem estende a saída, e a chegada atrasada PENDING troca de quarto, sem 422.
 *
 * Datas 'YYYY-MM-DD' (DATEONLY), que se comparam como texto. `today` vem de todayInHotel().
 */
export const CHECK_IN_IN_PAST = 'CHECK_IN_IN_PAST';

export function checkInInPast(checkInDate, today, previousCheckInDate) {
    if (previousCheckInDate !== undefined && checkInDate === previousCheckInDate) return false;
    return checkInDate < today;
}

const brDate = (iso) => iso.split('-').reverse().join('/');

/** O dia anterior a uma data 'YYYY-MM-DD', no mesmo formato. */
export function previousDay(iso) {
    const date = new Date(`${iso}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
}

/**
 * Walk-in de madrugada (SPEC-12, D-17, CA-12.av): quem chega sem reserva antes do horário de saída
 * pode entrar com a data de ontem — a noite em curso é a de ontem. Depois do horário de saída, a
 * noite de ontem acabou e a entrada no passado continua recusada. `now` vem de nowInHotel().
 */
export function previousDayArrivalAllowed(checkInDate, now, checkOutTime) {
    return checkInDate === previousDay(now.date) && now.time < checkOutTime;
}

export const PREVIOUS_DAY_CONFIRMATION_REQUIRED = 'PREVIOUS_DAY_CONFIRMATION_REQUIRED';

/** Corpo do 422 que pede a confirmação da recepção antes de lançar a entrada de ontem. */
export function previousDayConfirmationError(checkInDate, checkOutTime) {
    return {
        code: PREVIOUS_DAY_CONFIRMATION_REQUIRED,
        error: `Entrada em ${brDate(checkInDate)}: até ${checkOutTime}, quem chega de madrugada pode entrar com a data de ontem. `
            + 'Confirme com confirm_previous_day: true; a noite de ontem entra na conta',
    };
}

/** Corpo do 422, com `code` estável para a tela decidir (mesmo molde do checkInWindowError). */
export function checkInInPastError(checkInDate) {
    return {
        code: CHECK_IN_IN_PAST,
        error: `A data de entrada (${brDate(checkInDate)}) já passou. Para quem chega hoje, use a data de hoje`,
    };
}
