// Fuso em que o hotel conta o dia (D-68, T-04.7). O banco guarda instantes (TIMESTAMPTZ) e
// a sessão do Sequelize roda em UTC: sem converter, `::date` joga tudo o que acontece
// entre 21h e meia-noite em Brasília para o dia seguinte — a cortesia das 22:30 de 31/10
// cairia no relatório de novembro.
//
// Uma constante para o produto inteiro enquanto todos os hotéis estão no horário de
// Brasília. Hotel em outro fuso (Manaus, Fernando de Noronha) pede uma coluna em
// `tenants` — fora do MVP. Relatório que agrupa por dia deve usar esta constante:
//   (coluna AT TIME ZONE :timezone)::date   com replacements: { timezone: HOTEL_TIMEZONE }
export const HOTEL_TIMEZONE = 'America/Sao_Paulo';

/** A data de hoje no fuso do hotel, como 'YYYY-MM-DD' — o mesmo formato das colunas DATEONLY. */
export function todayInHotel(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: HOTEL_TIMEZONE }).format(now);
}

/**
 * Data e hora de agora no fuso do hotel: `{ date: 'YYYY-MM-DD', time: 'HH:MM' }`. A hora segue o
 * formato dos horários do hotel (check_in_time, check_out_time), que se comparam como texto.
 */
export function nowInHotel(now = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: HOTEL_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map(({ type, value }) => [type, value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
