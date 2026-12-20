import request from 'supertest';
import { createCategory, createGuest, createReservation, createRoom } from './factories.js';
import { stayFromToday } from './stayDates.js';

let sequence = 0;

/** CPF válido e diferente a cada chamada: os dígitos verificadores calculados sobre 9 dígitos. */
export function validCpf() {
    sequence += 1;
    const base = String(100000000 + ((Date.now() + sequence * 7919) % 899999999)).slice(0, 9).split('').map(Number);
    const digit = (digits) => {
        const sum = digits.reduce((acc, d, i) => acc + d * (digits.length + 1 - i), 0);
        const rest = (sum * 10) % 11;
        return rest === 10 ? 0 : rest;
    };
    const first = digit(base);
    const second = digit([...base, first]);
    return [...base, first, second].join('');
}

const auth = (jwt) => ({ Authorization: `Bearer ${jwt}` });

/**
 * Reserva pronta para o check-in, de hoje em diante: categoria, quarto, hóspede com CPF e reserva.
 * `guest` aceita os campos do POST /guests (por exemplo, `cpf: null` para o estrangeiro).
 */
export async function reservationReadyForCheckIn(app, jwt, { guest = {}, nights = 2 } = {}) {
    sequence += 1;
    const category = await createCategory(app, jwt, { name: `FNRH ${sequence} ${Date.now()}` });
    const room = await createRoom(app, jwt, category.id, { number: `F${sequence}${Date.now() % 100000}` });
    const created = await createGuest(app, jwt, { full_name: 'Maria Hóspede Teste', cpf: validCpf(), ...guest });
    const reservation = await createReservation(app, jwt, created.id, room.id, stayFromToday(nights));
    if (!reservation.id) throw new Error(`[reservationReadyForCheckIn] reserva não criada: ${JSON.stringify(reservation)}`);
    return { reservation, guest: created, room };
}

export const checkIn = (app, jwt, id) => request(app).put(`/reservations/${id}/check-in`).set(auth(jwt));
export const checkOut = (app, jwt, id) => request(app).put(`/reservations/${id}/check-out`).set(auth(jwt));

/** Grava o CPF do usuário (o `cpf_solicitante` da FNRH). */
export const setUserCpf = (app, jwt, userId, cpf) => request(app).put(`/users/${userId}`).set(auth(jwt)).send({ cpf });
