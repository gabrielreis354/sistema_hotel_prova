// T-12.4 A (SPEC-12 §5.1 e §5.3): o check-in e o check-out enfileiram a ficha da FNRH, e o ADMIN
// ativa o envio do próprio hotel. CA-12.e, CA-12.f, CA-12.al e o contrato do check-in, que não muda.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import sequelize from '../database/connections/sequelize.js';
import { createApp } from './helpers/createApp.js';
import { truncateAll } from './helpers/db.js';
import { registerAndLogin } from './helpers/auth.js';
import { startFnrhSimulator } from './helpers/fnrhSimulator.js';
import { checkIn, checkOut, reservationReadyForCheckIn, validCpf } from './helpers/fnrh.js';
import FnrhStayModel from '../app/Models/FnrhStayModel.js';
import FnrhSubmissionModel from '../app/Models/FnrhSubmissionModel.js';
import UserModel from '../app/Models/UserModel.js';
import { createFnrhWorker } from '../app/services/fnrh/worker.js';

const app = createApp();
let sim;
let hotel;
let other;
let receptionJwt;
const auth = (jwt) => ({ Authorization: `Bearer ${jwt}` });
const activate = (body, jwt = hotel.jwt) => request(app).put('/tenants/me/fnrh').set(auth(jwt)).send(body);
const status = (jwt = hotel.jwt) => request(app).get('/tenants/me/fnrh').set(auth(jwt));
const fichasOf = async (reservationId) => {
    const stay = await FnrhStayModel.findOne({ where: { reservation_id: reservationId } });
    return stay ? FnrhSubmissionModel.findAll({ where: { stay_id: stay.id } }) : [];
};
const useSimulator = () => {
    vi.stubEnv('FNRH_PROVIDER', 'simulator');
    vi.stubEnv('FNRH_SIMULATOR_URL', sim.url);
};

beforeAll(async () => {
    sim = await startFnrhSimulator();
    await truncateAll();
    hotel = await registerAndLogin(app, { tenantName: 'FNRH Check-in' });
    other = await registerAndLogin(app, { tenantName: 'FNRH Outro Hotel' });
    await UserModel.update({ cpf: validCpf() }, { where: { id: hotel.userId } });

    const email = `recepcao_${Date.now()}@test.com`;
    await request(app).post('/users').set(auth(hotel.jwt)).send({ name: 'Recepção', email, password: 'senha123', role: 'RECEPTIONIST' }).expect(201);
    receptionJwt = (await request(app).post('/auth/login').send({ email, password: 'senha123' })).body.token;
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

afterAll(() => sim.close());

describe('ativação pelo ADMIN', () => {
    it('hotel novo: desligada; GET mostra a situação sem dado de hóspede', async () => {
        useSimulator();
        const res = await status();
        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            enabled: false, starts_at: null, environment: 'simulator', credential_configured: false,
            submissions: { INCOMPLETE: 0, PENDING: 0, SENT: 0, COMPLETED: 0, REJECTED: 0, BLOCKED: 0, CLOSED: 0 },
            stale: { INCOMPLETE: 0, PENDING: 0, BLOCKED: 0, REJECTED: 0, CHECKOUT_PENDING: 0 },
        });
    });

    it('só o ADMIN vê e altera', async () => {
        expect((await status(receptionJwt)).status).toBe(403);
        expect((await activate({ enabled: true }, receptionJwt)).status).toBe(403);
    });

    it.each([
        [{}, /enabled/],
        [{ enabled: 'sim' }, /enabled/],
        [{ enabled: true, starts_at: '2027-01-10' }, /fuso/],
        [{ enabled: true, starts_at: '2027-01-10T08:00:00' }, /fuso/],
        [{ enabled: true, starts_at: '2027-02-30T08:00:00Z' }, /fuso/],
        [{ enabled: false, starts_at: '2027-01-10T08:00:00Z' }, /enabled: true/],
    ])('corpo inválido %j → 400', async (body, message) => {
        const res = await activate(body);
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(message);
    });

    it('ligar, ligar de novo sem data mantém a de antes, desligar zera', async () => {
        const first = await activate({ enabled: true, starts_at: '2026-01-01T08:00:00-03:00' });
        expect(first.body).toMatchObject({ enabled: true, starts_at: '2026-01-01T11:00:00.000Z' });
        expect((await activate({ enabled: true })).body.starts_at).toBe('2026-01-01T11:00:00.000Z');
        expect((await activate({ enabled: false })).body).toMatchObject({ enabled: false, starts_at: null });
        expect((await status(other.jwt)).body.enabled).toBe(false);
    });
});

describe('check-in enfileira (CA-12.al, CA-12.e, CA-12.f)', () => {
    it('FNRH_PROVIDER=off: nada entra na fila, mesmo com o hotel ativado', async () => {
        await activate({ enabled: true });
        const { reservation } = await reservationReadyForCheckIn(app, hotel.jwt);
        expect((await checkIn(app, hotel.jwt, reservation.id)).status).toBe(200);
        expect(await fichasOf(reservation.id)).toEqual([]);
    });

    it('hotel não ativado: nada entra; ativar depois não envia esse check-in', async () => {
        useSimulator();
        await activate({ enabled: false });
        const { reservation } = await reservationReadyForCheckIn(app, hotel.jwt);
        expect((await checkIn(app, hotel.jwt, reservation.id)).status).toBe(200);
        await activate({ enabled: true });
        expect(await fichasOf(reservation.id)).toEqual([]);
    });

    it('ativação com início no futuro: o check-in de agora não entra', async () => {
        useSimulator();
        await activate({ enabled: true, starts_at: new Date(Date.now() + 3600_000).toISOString() });
        const { reservation } = await reservationReadyForCheckIn(app, hotel.jwt);
        expect((await checkIn(app, hotel.jwt, reservation.id)).status).toBe(200);
        expect(await fichasOf(reservation.id)).toEqual([]);
        await activate({ enabled: false });
    });

    it('ativado: o check-in responde como sempre e a ficha nasce PENDING, no ambiente ativo, para daqui a 15 minutos', async () => {
        useSimulator();
        await activate({ enabled: true });
        const { reservation, guest } = await reservationReadyForCheckIn(app, hotel.jwt);
        const res = await checkIn(app, hotel.jwt, reservation.id);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ id: reservation.id, status: 'CHECKED_IN' });
        expect(Object.keys(res.body).sort()).toEqual(Object.keys(reservation).sort()); // contrato não muda

        const [ficha] = await fichasOf(reservation.id);
        expect(ficha).toMatchObject({ status: 'PENDING', environment: 'simulator', guest_id: guest.id, requester_user_id: hotel.userId, tenant_id: hotel.tenantId });
        expect(ficha.next_attempt_at.getTime() - ficha.checked_in_at.getTime()).toBe(15 * 60 * 1000);
    });

    it('FNRH fora do ar: o check-in responde igual; a ficha sai quando ela volta', async () => {
        vi.stubEnv('FNRH_PROVIDER', 'simulator');
        vi.stubEnv('FNRH_SIMULATOR_URL', 'http://127.0.0.1:9/FNRH_API/rest/v2');
        await activate({ enabled: true });
        const credential = { username: `chk-${hotel.tenantId.slice(0, 8)}`, api_key: 'chave-checkin' };
        sim.addCredential(credential.username, credential.api_key);
        await request(app).put('/tenants/me/credentials/fnrh/simulator').set(auth(hotel.jwt)).send(credential).expect(200);

        const { reservation } = await reservationReadyForCheckIn(app, hotel.jwt);
        const started = Date.now();
        expect((await checkIn(app, hotel.jwt, reservation.id)).status).toBe(200);
        expect(Date.now() - started).toBeLessThan(2000);

        const [ficha] = await fichasOf(reservation.id);
        await ficha.update({ next_attempt_at: new Date(Date.now() - 1000) });
        const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
        await createFnrhWorker({ environment: 'simulator', baseUrl: 'http://127.0.0.1:9/FNRH_API/rest/v2', timeoutMs: 200, logger }).runOnce();
        await ficha.reload();
        expect(ficha).toMatchObject({ status: 'PENDING', error_code: 'NETWORK' });

        await ficha.update({ next_attempt_at: new Date(Date.now() - 1000) });
        await createFnrhWorker({ environment: 'simulator', baseUrl: sim.url, timeoutMs: 500, logger }).runOnce();
        await ficha.reload();
        expect(ficha.status).toBe('SENT');
    });

    it('check-in desfeito na transação não deixa ficha', async () => {
        useSimulator();
        await activate({ enabled: true });
        const { reservation } = await reservationReadyForCheckIn(app, hotel.jwt);
        const original = sequelize.transaction.bind(sequelize);
        vi.spyOn(sequelize, 'transaction').mockImplementationOnce(async (...args) => {
            const transaction = await original(...args);
            transaction.commit = async () => {
                await transaction.rollback();
                throw new Error('falha simulada no commit');
            };
            return transaction;
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        expect((await checkIn(app, hotel.jwt, reservation.id)).status).toBe(500);
        expect(await FnrhStayModel.count({ where: { reservation_id: reservation.id } })).toBe(0);
    });
});

describe('check-out (CA-12.l)', () => {
    it('grava a hora real da saída na ficha', async () => {
        useSimulator();
        await activate({ enabled: true });
        const { reservation } = await reservationReadyForCheckIn(app, hotel.jwt);
        await checkIn(app, hotel.jwt, reservation.id).expect(200);
        await checkOut(app, hotel.jwt, reservation.id).expect(200);
        const [ficha] = await fichasOf(reservation.id);
        // Folga de segundos: o relógio do WSL pode dar saltos de centenas de milissegundos.
        expect(ficha.checked_out_at.getTime()).toBeGreaterThanOrEqual(ficha.checked_in_at.getTime());
        expect(Math.abs(ficha.checked_out_at.getTime() - Date.now())).toBeLessThan(5000);
    });

    it('reserva sem ficha (FNRH desligada): o check-out segue igual', async () => {
        const { reservation } = await reservationReadyForCheckIn(app, hotel.jwt);
        await checkIn(app, hotel.jwt, reservation.id).expect(200);
        const res = await checkOut(app, hotel.jwt, reservation.id);
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('CHECKED_OUT');
    });
});

describe('isolamento', () => {
    it('a situação de um hotel não mostra as fichas de outro', async () => {
        useSimulator();
        const mine = (await status()).body.submissions;
        expect(Object.values(mine).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
        const theirs = (await status(other.jwt)).body.submissions;
        expect(Object.values(theirs).every((n) => n === 0)).toBe(true);
    });
});
