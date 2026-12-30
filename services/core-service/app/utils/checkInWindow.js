/**
 * Janela do check-in (regra de 15/11/2026, revisão das telas prontas): a recepção só faz o
 * check-in quando a data de entrada já chegou e a data de saída ainda não. Sem isto, uma
 * reserva vencida de setembro entrava "na casa" em novembro e a conta lançava diárias de
 * noites que não aconteceram. Chegada atrasada dentro do período continua valendo.
 *
 * Chegada de madrugada no dia da saída (SPEC-12, CA-12.t): vale até o horário de saída do hotel.
 * Quem reservou de 14 a 15 e chega às 01:30 do dia 15 entra; às 12:01, a reserva venceu.
 *
 * Datas no formato 'YYYY-MM-DD' (DATEONLY) e horas 'HH:MM', que se comparam como texto. `today`
 * e `time` vêm de nowInHotel(), no fuso do hotel; `checkOutTime`, de effectiveCheckOutTime().
 * Sem `time`, vale a regra só por data. O frontend espelha esta regra em @hotel/domain.
 */
export const CHECK_IN_WINDOW = Object.freeze({
    OPEN: 'OPEN',
    TOO_EARLY: 'CHECK_IN_TOO_EARLY',
    EXPIRED: 'RESERVATION_EXPIRED',
});

export function checkInWindow(checkInDate, checkOutDate, today, { time, checkOutTime } = {}) {
    if (today < checkInDate) return CHECK_IN_WINDOW.TOO_EARLY;
    if (today < checkOutDate) return CHECK_IN_WINDOW.OPEN;
    if (today === checkOutDate && time && checkOutTime && time < checkOutTime) return CHECK_IN_WINDOW.OPEN;
    return CHECK_IN_WINDOW.EXPIRED;
}

const brDate = (iso) => iso.split('-').reverse().join('/');

/** Corpo do 422 de check-in fora da janela, com `code` estável para a tela decidir. */
export function checkInWindowError(window, reservation, today, checkOutTime) {
    if (window === CHECK_IN_WINDOW.TOO_EARLY) {
        return { code: window, error: `Check-in só a partir de ${brDate(reservation.check_in_date)}, a data de entrada da reserva` };
    }
    const hoje = checkOutTime ? `a saída era hoje, até ${checkOutTime}` : 'a saída é hoje';
    const saida = reservation.check_out_date === today ? hoje : `a saída era ${brDate(reservation.check_out_date)}`;
    return { code: window, error: `Reserva vencida: ${saida}. Cancele a reserva em vez de fazer o check-in` };
}
