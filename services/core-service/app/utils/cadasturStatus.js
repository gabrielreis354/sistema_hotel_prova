/**
 * Situação do Cadastur do hotel (RF-061, SPEC-12 CA-12.r). O cadastro vale 2 anos e sem ele o
 * hotel não acessa a FNRH Digital. É só aviso: nunca bloqueia a operação.
 *
 * Datas no formato 'YYYY-MM-DD'. `today` vem de todayInHotel(), no fuso do hotel.
 */
export const CADASTUR_STATUS = Object.freeze({
    MISSING: 'MISSING',   // falta o número ou a validade
    VALID: 'VALID',
    EXPIRING: 'EXPIRING', // vence em até 30 dias, contando hoje
    EXPIRED: 'EXPIRED',
});

const WARNING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function cadasturStatus(number, expiresAt, today) {
    if (!number || !expiresAt) return CADASTUR_STATUS.MISSING;
    const daysLeft = (Date.parse(expiresAt) - Date.parse(today)) / DAY_MS;
    if (daysLeft < 0) return CADASTUR_STATUS.EXPIRED;
    return daysLeft <= WARNING_DAYS ? CADASTUR_STATUS.EXPIRING : CADASTUR_STATUS.VALID;
}
