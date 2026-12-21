import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import sequelize from '../database/connections/sequelize.js';
import { createApp } from './helpers/createApp.js';
import { truncateAll } from './helpers/db.js';
import { registerAndLogin } from './helpers/auth.js';
import { createCategory, createRoom, createGuest, createReservation } from './helpers/factories.js';
import { previousDay, previousDayArrivalAllowed } from '../app/utils/checkInDateGuard.js';
import { checkInWindow } from '../app/utils/checkInWindow.js';

// SPEC-12, T-12.2: a chegada de madrugada no dia da saída (CA-12.t) e o walk-in com a data de
// ontem (CA-12.av, D-17) valem até o horário de saída do hotel — 12:00 se ele não cadastrou.
//
// Relógio fixo (só o Date; timers e banco seguem reais): "hoje" é 15/12/2026 no horário de Brasília.

const MADRUGADA = new Date('2026-12-15T04:30:00Z'); // 01:30 em Brasília
const TARDE = new Date('2026-12-15T15:30:00Z');     // 12:30 em Brasília
const ONZE_E_MEIA = new Date('2026-12-15T14:30:00Z'); // 11:30 em Brasília
const DEZ_E_59 = new Date('2026-12-15T13:59:00Z');  // 10:59 em Brasília

const app = createApp();
let jwt;
let categoryId;
let guestId;
let numero = 900;

const auth = () => ({ Authorization: `Bearer ${jwt}` });
const at = (instant) => vi.setSystemTime(instant);
const novoQuarto = async () => (await createRoom(app, jwt, categoryId, { number: String(numero++) })).id;
const checkIn = (id) => request(app).put(`/reservations/${id}/check-in`).set(auth());
const criar = (body) => request(app).post('/reservations').set(auth()).send({ guest_id: guestId, ...body });
const saidaDoHotel = (time) => sequelize.query('UPDATE tenants SET check_out_time = :time', { replacements: { time } });

/** Reserva de `ini` a `fim`, levada às datas por SQL: a API não cria reserva no passado. */
async function reservaEm(ini, fim) {
    const r = await createReservation(app, jwt, guestId, await novoQuarto(), { check_in_date: '2026-12-20', check_out_date: '2026-12-21' });
    await sequelize.query('UPDATE reservations SET check_in_date = :ini, check_out_date = :fim WHERE id = :id', {
        replacements: { ini, fim, id: r.id },
    });
    return r.id;
}

beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Token emitido no horário mais tarde da suíte: o JWT confere o vencimento, não a emissão,
    // então vale nos horários anteriores; emitido às 01:30, venceria antes das 12:30.
    at(TARDE);
    await truncateAll();
    ({ jwt } = await registerAndLogin(app, { tenantName: 'Hotel Madrugada' }));
    categoryId = (await createCategory(app, jwt, { price_per_night: 100 })).id;
    guestId = (await createGuest(app, jwt)).id;
});
afterAll(() => vi.useRealTimers());

describe('regras puras', () => {
    it('janela: no dia da saída, aberta só antes do horário de saída', () => {
        const opts = (time) => ({ time, checkOutTime: '12:00' });
        expect(checkInWindow('2026-12-14', '2026-12-15', '2026-12-15', opts('01:30'))).toBe('OPEN');
        expect(checkInWindow('2026-12-14', '2026-12-15', '2026-12-15', opts('12:00'))).toBe('RESERVATION_EXPIRED');
        expect(checkInWindow('2026-12-10', '2026-12-12', '2026-12-15', opts('01:30'))).toBe('RESERVATION_EXPIRED');
        // Sem hora, a regra é a de antes: só por data.
        expect(checkInWindow('2026-12-14', '2026-12-15', '2026-12-15')).toBe('RESERVATION_EXPIRED');
    });

    it('dia anterior, inclusive na virada de mês e de ano', () => {
        expect(previousDay('2026-12-15')).toBe('2026-12-14');
        expect(previousDay('2027-03-01')).toBe('2027-02-28');
        expect(previousDay('2027-01-01')).toBe('2026-12-31');
    });

    it('entrada de ontem: só ontem, e só antes do horário de saída', () => {
        const now = { date: '2026-12-15', time: '01:30' };
        expect(previousDayArrivalAllowed('2026-12-14', now, '12:00')).toBe(true);
        expect(previousDayArrivalAllowed('2026-12-13', now, '12:00')).toBe(false);
        expect(previousDayArrivalAllowed('2026-12-14', { ...now, time: '12:00' }, '12:00')).toBe(false);
    });
});

describe('chegada de madrugada no dia da saída (CA-12.t)', () => {
    it('reserva de 14 a 15, chegada às 01:30 do dia 15 → check-in feito', async () => {
        at(MADRUGADA);
        const id = await reservaEm('2026-12-14', '2026-12-15');
        const res = await checkIn(id);
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('CHECKED_IN');
    });

    it('às 12:30 a reserva venceu: 422 RESERVATION_EXPIRED com o horário na mensagem', async () => {
        at(MADRUGADA);
        const id = await reservaEm('2026-12-14', '2026-12-15');
        at(TARDE);
        const res = await checkIn(id);
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('RESERVATION_EXPIRED');
        expect(res.body.error).toContain('até 12:00');
    });

    it('vale o horário de saída do hotel: 11:00 fecha às 11:00', async () => {
        await saidaDoHotel('11:00');
        try {
            at(MADRUGADA);
            const vencida = await reservaEm('2026-12-14', '2026-12-15');
            const aberta = await reservaEm('2026-12-14', '2026-12-15');
            at(ONZE_E_MEIA);
            expect((await checkIn(vencida)).body.code).toBe('RESERVATION_EXPIRED');
            at(DEZ_E_59);
            expect((await checkIn(aberta)).status).toBe(200);
        } finally {
            await saidaDoHotel(null);
        }
    });
});

describe('walk-in com a data de ontem (CA-12.av)', () => {
    it('antes do horário de saída, sem confirmação → 422 pedindo a confirmação, sem gravar', async () => {
        at(MADRUGADA);
        const room_id = await novoQuarto();
        const res = await criar({ room_id, check_in_date: '2026-12-14', check_out_date: '2026-12-16' });
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('PREVIOUS_DAY_CONFIRMATION_REQUIRED');
        const [[{ n }]] = await sequelize.query('SELECT count(*)::int AS n FROM reservations WHERE room_id = :room_id', { replacements: { room_id } });
        expect(n).toBe(0);
    });

    it('com a confirmação → 201, a noite de ontem entra no total, e o check-in abre', async () => {
        at(MADRUGADA);
        const res = await criar({ room_id: await novoQuarto(), check_in_date: '2026-12-14', check_out_date: '2026-12-16', confirm_previous_day: true });
        expect(res.status).toBe(201);
        expect(Number(res.body.total_amount)).toBe(200);
        expect((await checkIn(res.body.id)).status).toBe(200);
    });

    it('depois do horário de saída, nem com confirmação: 422 CHECK_IN_IN_PAST', async () => {
        at(TARDE);
        const res = await criar({ room_id: await novoQuarto(), check_in_date: '2026-12-14', check_out_date: '2026-12-16', confirm_previous_day: true });
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('CHECK_IN_IN_PAST');
    });

    it('anteontem, nem de madrugada: 422 CHECK_IN_IN_PAST', async () => {
        at(MADRUGADA);
        const res = await criar({ room_id: await novoQuarto(), check_in_date: '2026-12-13', check_out_date: '2026-12-16', confirm_previous_day: true });
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('CHECK_IN_IN_PAST');
    });

    it('confirm_previous_day precisa ser true, não "true"', async () => {
        at(MADRUGADA);
        const res = await criar({ room_id: await novoQuarto(), check_in_date: '2026-12-14', check_out_date: '2026-12-16', confirm_previous_day: 'true' });
        expect(res.body.code).toBe('PREVIOUS_DAY_CONFIRMATION_REQUIRED');
    });
});
