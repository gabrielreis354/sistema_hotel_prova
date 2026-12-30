import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import sequelize from '../database/connections/sequelize.js';
import { createApp } from './helpers/createApp.js';
import { truncateAll } from './helpers/db.js';
import { registerAndLogin } from './helpers/auth.js';
import { createCategory, createRoom, createGuest, createReservation } from './helpers/factories.js';
import { isEarlyCheckIn, isLateCheckOut, parseOffHoursDecision } from '../app/utils/offHours.js';

// SPEC-12, T-12.2, CA-12.u (D-5, D-6): entrada antes do horário e saída depois avisam, a recepção
// decide se cobra, e fica registrado quem decidiu. O total da reserva não muda.
// Relógio fixo (só o Date): hotel com entrada às 14:00 e saída às 12:00, no horário de Brasília.

const brt = (iso) => new Date(`${iso}-03:00`);
const DIA_15_10H = brt('2026-12-15T10:00:00');
const DIA_15_15H = brt('2026-12-15T15:00:00');
const DIA_16_11H = brt('2026-12-16T11:00:00');
const DIA_16_13H = brt('2026-12-16T13:00:00');
const DIA_17_10H = brt('2026-12-17T10:00:00');

const app = createApp();
let hotel;
let categoryId;
let guestId;
let numero = 500;

const at = (instant) => vi.setSystemTime(instant);
const auth = () => ({ Authorization: `Bearer ${hotel.jwt}` });
const step = (id, s, body) => request(app).put(`/reservations/${id}/${s}`).set(auth()).send(body ?? {});
const POLITICA = 'Entrada antecipada e saída até 18h: meia diária, conforme disponibilidade.';
const horarios = (checkIn, checkOut, policy = POLITICA) => sequelize.query(
    'UPDATE tenants SET check_in_time = :checkIn, check_out_time = :checkOut, off_hours_policy = :policy WHERE id = :id',
    { replacements: { checkIn, checkOut, policy, id: hotel.tenantId } },
);

/** Reserva de 15 a 16/12, criada no dia 15. */
async function reserva() {
    at(DIA_15_10H);
    const room = await createRoom(app, hotel.jwt, categoryId, { number: String(numero++) });
    return createReservation(app, hotel.jwt, guestId, room.id, { check_in_date: '2026-12-15', check_out_date: '2026-12-16' });
}

async function decisoes(reservationId) {
    const [rows] = await sequelize.query(
        'SELECT kind, decision, amount::float AS amount, account_item_id, scheduled_time, decided_by FROM reservation_off_hours WHERE reservation_id = :id',
        { replacements: { id: reservationId } },
    );
    return rows;
}

async function itens(reservationId) {
    const [rows] = await sequelize.query(`
        SELECT i.description, i.total::float AS total, i.created_by, a.status AS account_status
          FROM account_items i JOIN accounts a ON a.id = i.account_id
         WHERE a.reservation_id = :id AND i.deleted_at IS NULL`, { replacements: { id: reservationId } });
    return rows;
}

const totalDaReserva = async (id) => Number((await request(app).get(`/reservations/${id}`).set(auth())).body.total_amount);

beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Token emitido no horário mais tarde da suíte: vale nos anteriores (o JWT só confere o vencimento).
    at(DIA_17_10H);
    await truncateAll();
    hotel = await registerAndLogin(app, { tenantName: 'Hotel Horário' });
    categoryId = (await createCategory(app, hotel.jwt, { price_per_night: 100 })).id;
    guestId = (await createGuest(app, hotel.jwt)).id;
    await horarios('14:00', '12:00');
});
afterAll(() => vi.useRealTimers());

describe('regras puras', () => {
    const r = { check_in_date: '2026-12-15', check_out_date: '2026-12-16' };
    const hotelCom = { check_in_time: '14:00', check_out_time: '12:00', off_hours_policy: 'meia diária' };

    it('entrada antecipada: só no dia da entrada, antes do horário cadastrado', () => {
        expect(isEarlyCheckIn(r, hotelCom, { date: '2026-12-15', time: '13:59' })).toBe(true);
        expect(isEarlyCheckIn(r, hotelCom, { date: '2026-12-15', time: '14:00' })).toBe(false);
        expect(isEarlyCheckIn(r, hotelCom, { date: '2026-12-16', time: '01:30' })).toBe(false); // chegada atrasada
        expect(isEarlyCheckIn(r, { check_in_time: null, off_hours_policy: 'x' }, { date: '2026-12-15', time: '08:00' })).toBe(false);
        // Sem política informada ao hóspede não há o que cobrar (Portaria MTur 28/2025).
        expect(isEarlyCheckIn(r, { ...hotelCom, off_hours_policy: null }, { date: '2026-12-15', time: '08:00' })).toBe(false);
    });

    it('saída tardia: depois do horário no dia da saída, ou em qualquer dia depois', () => {
        expect(isLateCheckOut(r, hotelCom, { date: '2026-12-16', time: '12:00' })).toBe(false);
        expect(isLateCheckOut(r, hotelCom, { date: '2026-12-16', time: '12:01' })).toBe(true);
        expect(isLateCheckOut(r, hotelCom, { date: '2026-12-17', time: '08:00' })).toBe(true);
        expect(isLateCheckOut(r, hotelCom, { date: '2026-12-15', time: '20:00' })).toBe(false);
        // Sem horário cadastrado não há o que cobrar: o padrão de 12:00 só estende a chegada.
        expect(isLateCheckOut(r, { check_out_time: null, off_hours_policy: 'x' }, { date: '2026-12-17', time: '08:00' })).toBe(false);
        expect(isLateCheckOut(r, { ...hotelCom, off_hours_policy: null }, { date: '2026-12-17', time: '08:00' })).toBe(false);
    });

    it.each([
        [{ decision: 'X' }],
        [{ decision: 'CHARGE' }],
        [{ decision: 'CHARGE', amount: '50' }],
        [{ decision: 'CHARGE', amount: 0 }],
        [{ decision: 'CHARGE', amount: -10 }],
        [{ decision: 'CHARGE', amount: 10.555 }],
        [{ decision: 'CHARGE', amount: Number.NaN }],
        [{ decision: 'WAIVE', amount: 10 }],
        ['CHARGE'],
        [[{ decision: 'WAIVE' }]],
    ])('off_hours inválido %j → erro', (raw) => {
        expect(parseOffHoursDecision(raw).error).toBeTruthy();
    });

    it('off_hours válido', () => {
        expect(parseOffHoursDecision(undefined)).toEqual({ value: null });
        expect(parseOffHoursDecision({ decision: 'WAIVE' })).toEqual({ value: { decision: 'WAIVE', amount: null } });
        expect(parseOffHoursDecision({ decision: 'CHARGE', amount: 49.9 })).toEqual({ value: { decision: 'CHARGE', amount: 49.9 } });
    });
});

describe('entrada antes do horário', () => {
    it('sem decisão → 422 com o horário, e nada muda', async () => {
        const r = await reserva();
        at(DIA_15_10H);
        const res = await step(r.id, 'check-in');
        expect(res.status).toBe(422);
        expect(res.body).toMatchObject({ code: 'EARLY_CHECK_IN_DECISION_REQUIRED', scheduled_time: '14:00' });
        expect((await request(app).get(`/reservations/${r.id}`).set(auth())).body.status).toBe('PENDING');
        expect(await decisoes(r.id)).toEqual([]);
    });

    it('não cobrar → 200, grava quem decidiu, sem lançamento', async () => {
        const r = await reserva();
        at(DIA_15_10H);
        expect((await step(r.id, 'check-in', { off_hours: { decision: 'WAIVE' } })).status).toBe(200);
        expect(await decisoes(r.id)).toEqual([expect.objectContaining({
            kind: 'EARLY_CHECK_IN', decision: 'WAIVE', amount: null, account_item_id: null, scheduled_time: '14:00', decided_by: hotel.userId,
        })]);
        expect(await itens(r.id)).toEqual([]);
    });

    it('cobrar → 200, lança o valor na conta da estadia, e o total da reserva não muda', async () => {
        const r = await reserva();
        const antes = await totalDaReserva(r.id);
        at(DIA_15_10H);
        expect((await step(r.id, 'check-in', { off_hours: { decision: 'CHARGE', amount: 50 } })).status).toBe(200);
        expect(await itens(r.id)).toEqual([{
            description: 'Entrada antecipada (antes das 14:00)', total: 50, created_by: hotel.userId, account_status: 'OPEN',
        }]);
        expect(await decisoes(r.id)).toEqual([expect.objectContaining({ decision: 'CHARGE', amount: 50 })]);
        expect(await totalDaReserva(r.id)).toBe(antes);
    });

    it('no horário ou depois, nada a decidir', async () => {
        const r = await reserva();
        at(DIA_15_15H);
        expect((await step(r.id, 'check-in')).status).toBe(200);
        expect(await decisoes(r.id)).toEqual([]);
    });

    it('off_hours malformado → 400 antes de tudo', async () => {
        const r = await reserva();
        at(DIA_15_10H);
        const res = await step(r.id, 'check-in', { off_hours: { decision: 'CHARGE', amount: '50' } });
        expect(res.status).toBe(400);
        expect((await request(app).get(`/reservations/${r.id}`).set(auth())).body.status).toBe('PENDING');
    });

    it('hotel com horário mas sem política: nada a cobrar, check-in e check-out como antes (🟡-1 e 🟡-2)', async () => {
        await horarios('14:00', '12:00', null);
        try {
            const r = await reserva();
            at(DIA_15_10H);
            expect((await step(r.id, 'check-in')).status).toBe(200);
            at(DIA_16_13H);
            expect((await step(r.id, 'check-out')).status).toBe(200);
            expect(await decisoes(r.id)).toEqual([]);
        } finally {
            await horarios('14:00', '12:00');
        }
    });

    it('hotel sem horário de entrada cadastrado: check-in como antes', async () => {
        await horarios(null, '12:00');
        try {
            const r = await reserva();
            at(DIA_15_10H);
            expect((await step(r.id, 'check-in')).status).toBe(200);
            expect(await decisoes(r.id)).toEqual([]);
        } finally {
            await horarios('14:00', '12:00');
        }
    });
});

describe('saída depois do horário', () => {
    async function hospedado() {
        const r = await reserva();
        at(DIA_15_15H);
        expect((await step(r.id, 'check-in')).status).toBe(200);
        return r;
    }

    it('sem decisão → 422, e a estadia continua', async () => {
        const r = await hospedado();
        at(DIA_16_13H);
        const res = await step(r.id, 'check-out');
        expect(res.status).toBe(422);
        expect(res.body).toMatchObject({ code: 'LATE_CHECK_OUT_DECISION_REQUIRED', scheduled_time: '12:00' });
        expect((await request(app).get(`/reservations/${r.id}`).set(auth())).body.status).toBe('CHECKED_IN');
    });

    it('cobrar → o valor entra na conta antes de ela fechar; o total da reserva não muda', async () => {
        const r = await hospedado();
        const antes = await totalDaReserva(r.id);
        at(DIA_16_13H);
        expect((await step(r.id, 'check-out', { off_hours: { decision: 'CHARGE', amount: 80 } })).status).toBe(200);
        expect(await itens(r.id)).toEqual([{
            description: 'Saída tardia (depois das 12:00)', total: 80, created_by: hotel.userId, account_status: 'CLOSED',
        }]);
        expect(await decisoes(r.id)).toEqual([expect.objectContaining({ kind: 'LATE_CHECK_OUT', decision: 'CHARGE', amount: 80 })]);
        expect(await totalDaReserva(r.id)).toBe(antes);
    });

    it('não cobrar, no dia seguinte ao da saída → 200 e registrado', async () => {
        const r = await hospedado();
        at(DIA_17_10H);
        expect((await step(r.id, 'check-out', { off_hours: { decision: 'WAIVE' } })).status).toBe(200);
        expect(await decisoes(r.id)).toEqual([expect.objectContaining({ kind: 'LATE_CHECK_OUT', decision: 'WAIVE' })]);
    });

    it('antes do horário, nada a decidir', async () => {
        const r = await hospedado();
        at(DIA_16_11H);
        expect((await step(r.id, 'check-out')).status).toBe(200);
        expect(await decisoes(r.id)).toEqual([]);
    });
});

describe('banco', () => {
    it('cobrança sem valor, dispensa com valor e tipo fora da lista são recusados pelo banco', async () => {
        const r = await reserva();
        const insert = (decision, amount, kind = 'EARLY_CHECK_IN') => sequelize.query(`
            INSERT INTO reservation_off_hours (id, tenant_id, reservation_id, kind, decision, amount, scheduled_time, decided_by, decided_at, updated_at)
            VALUES (gen_random_uuid(), :tenant, :reservation, :kind, :decision, :amount, '14:00', :user, now(), now())`, {
            replacements: { tenant: hotel.tenantId, reservation: r.id, decision, amount, kind, user: hotel.userId },
        });
        await expect(insert('CHARGE', null)).rejects.toThrow(/reservation_off_hours_charge_has_item/);
        await expect(insert('WAIVE', 10)).rejects.toThrow(/reservation_off_hours_charge_has_item/);
        await expect(insert('WAIVE', null, 'LATE_ARRIVAL')).rejects.toThrow(/reservation_off_hours_kind_allowlist/);
    });
});
