// T-12.4 A (SPEC-12 §5.1 e §5.4): o worker da FNRH contra o simulador.
// CA-12.h (sem duplicar), CA-12.i (dois processos), CA-12.j (401 por hotel), CA-12.l (saída),
// CA-12.m (log) e CA-12.ap (uma ficha não atrasa as outras; aviso de 24 horas).
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import sequelize from '../database/connections/sequelize.js';
import { createApp } from './helpers/createApp.js';
import { truncateAll } from './helpers/db.js';
import { registerAndLogin } from './helpers/auth.js';
import { startFnrhSimulator } from './helpers/fnrhSimulator.js';
import { reservationReadyForCheckIn, validCpf } from './helpers/fnrh.js';
import FnrhSubmissionModel from '../app/Models/FnrhSubmissionModel.js';
import FnrhStayModel from '../app/Models/FnrhStayModel.js';
import TenantModel from '../app/Models/TenantModel.js';
import UserModel from '../app/Models/UserModel.js';
import { createFnrhWorker } from '../app/services/fnrh/worker.js';
import { createFnrhClient } from '../app/services/fnrh/FnrhClient.js';
import { buildRegistration } from '../app/services/fnrh/payload.js';
import { countStaleSubmissions, enqueueCheckIn, markCheckOut } from '../app/services/fnrh/queue.js';
import { registry } from '../app/utils/metrics.js';

const app = createApp();
let sim;
let hotelA;
let hotelB;
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const seen = [];   // nomes, CPFs e chaves que não podem aparecer em log (CA-12.m)

const newWorker = (overrides = {}) => createFnrhWorker({
    environment: 'simulator', baseUrl: sim.url, timeoutMs: 200, leaseMs: 2000, retryBaseMs: 50, logger, ...overrides,
});

async function setUpHotel(name) {
    const hotel = await registerAndLogin(app, { tenantName: name });
    hotel.cpf = validCpf();
    hotel.credential = { username: `usuario-${hotel.tenantId.slice(0, 8)}`, api_key: `chave-${hotel.tenantId}` };
    seen.push(hotel.cpf, hotel.credential.api_key);
    await UserModel.update({ cpf: hotel.cpf }, { where: { id: hotel.userId } });
    await TenantModel.update({ fnrh_starts_at: new Date(Date.now() - 60_000) }, { where: { id: hotel.tenantId } });
    await saveCredential(hotel, hotel.credential);
    return hotel;
}

const saveCredential = (hotel, credential) => {
    sim.addCredential(credential.username, credential.api_key);
    return request(app).put('/tenants/me/credentials/fnrh/simulator')
        .set('Authorization', `Bearer ${hotel.jwt}`).send(credential).expect(200);
};

/** Reserva com a ficha na fila, já vencida (sem esperar os 15 minutos). */
async function queued(hotel, { userId = hotel.userId, due = true } = {}) {
    const { reservation, guest } = await reservationReadyForCheckIn(app, hotel.jwt);
    seen.push(guest.cpf);
    const transaction = await sequelize.transaction();
    const submission = await enqueueCheckIn(reservation, { tenantId: hotel.tenantId, userId, transaction });
    await transaction.commit();
    if (due) await makeDue(submission.id);
    return { reservation, guest, submission };
}

const makeDue = (id) => FnrhSubmissionModel.update({ next_attempt_at: new Date(Date.now() - 1000) }, { where: { id } });
const reload = (submission) => FnrhSubmissionModel.findByPk(submission.id);
const registrations = () => sim.requests.filter((r) => r.route === 'registrar');

beforeAll(async () => {
    vi.stubEnv('FNRH_PROVIDER', 'simulator');
    sim = await startFnrhSimulator();
    vi.stubEnv('FNRH_SIMULATOR_URL', sim.url);
    await truncateAll();
    hotelA = await setUpHotel('FNRH Worker A');
    hotelB = await setUpHotel('FNRH Worker B');
});

beforeEach(async () => {
    sim.reset();
    for (const hotel of [hotelA, hotelB]) sim.addCredential(hotel.credential.username, hotel.credential.api_key);
    // Cada teste começa com a fila vazia: o que sobrou de outro não entra na rodada deste.
    await FnrhSubmissionModel.update({ next_attempt_at: null }, { where: {} });
});

afterEach(() => {
    const logged = JSON.stringify([logger.info.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);
    for (const secret of [...seen, 'Maria Hóspede Teste']) expect(logged).not.toContain(secret);
});

afterAll(async () => {
    vi.unstubAllEnvs();
    await sim.close();
});

describe('envio do check-in', () => {
    it('espera os 15 minutos; vencida, sai com o CPF de quem fez o check-in e fica SENT', async () => {
        const { reservation, submission } = await queued(hotelA, { due: false });
        expect(submission.status).toBe('PENDING');
        expect(submission.next_attempt_at.getTime() - submission.checked_in_at.getTime()).toBe(15 * 60 * 1000);
        expect(await newWorker().runOnce()).toBe(0);

        await makeDue(submission.id);
        expect(await newWorker().runOnce()).toBe(1);

        const row = await reload(submission);
        expect(row).toMatchObject({ status: 'SENT', attempts: 0, mtur_guest_id: expect.any(String), next_attempt_at: null, lease_until: null });
        const stay = await FnrhStayModel.findByPk(row.stay_id);
        expect(stay.mtur_reservation_id).toEqual(expect.any(String));

        const [sent] = registrations();
        expect(sent.headers.cpf_solicitante).toBe(hotelA.cpf);
        const body = JSON.parse(sent.body);
        expect(body.reserva).toMatchObject({ numero_reserva: reservation.id, data_entrada: reservation.check_in_date, data_saida: reservation.check_out_date });
        expect(body.dados_hospede[0]).toMatchObject({
            situacao_hospede: 'CHECKIN_REALIZADO',
            check_in_em: row.checked_in_at.toISOString(),
            dados_pessoais: { genero_id: 'NAOINFORMADO', raca_id: 'NAOINFORMAR', deficiencia_id: 'NAOINFORMAR' },
        });
    });

    it('sem o CPF de quem fez o check-in, a ficha nasce INCOMPLETE e não sai', async () => {
        await UserModel.update({ cpf: null }, { where: { id: hotelA.userId } });
        try {
            const { submission } = await queued(hotelA, { due: false });
            expect(submission).toMatchObject({ status: 'INCOMPLETE', error_code: 'REQUESTER_CPF_MISSING', next_attempt_at: null });
            expect(await newWorker().runOnce()).toBe(0);
        } finally {
            await UserModel.update({ cpf: hotelA.cpf }, { where: { id: hotelA.userId } });
        }
    });
});

describe('sem duplicar (CA-12.h)', () => {
    it('MTur gravou e a resposta não chegou: a nova tentativa consulta e não registra de novo', async () => {
        const { submission } = await queued(hotelA);
        sim.failNext('registrar', { hangAfterWriteMs: 600 });
        await newWorker().runOnce();
        let row = await reload(submission);
        expect(row).toMatchObject({ status: 'PENDING', error_code: 'TIMEOUT' });
        expect(row.next_attempt_at.getTime()).toBeGreaterThan(Date.now() - 1000);

        await makeDue(submission.id);
        await newWorker().runOnce();
        row = await reload(submission);
        expect(row.status).toBe('SENT');
        expect(registrations()).toHaveLength(1);
        expect(sim.reservations.size).toBe(1);
    });

    it('processo caiu depois de o MTur gravar: vencida a posse, outro worker recupera sem duplicar', async () => {
        const { reservation, guest, submission } = await queued(hotelA);
        const crashed = newWorker();
        const [claimed] = await crashed.claim();
        expect(claimed.id).toBe(submission.id);
        // O que o processo que caiu chegou a enviar.
        const stay = await FnrhStayModel.findByPk(submission.stay_id);
        await createFnrhClient({ baseUrl: sim.url, credential: hotelA.credential })
            .registerStay(buildRegistration({ stay, reservation, guest, checkedInAt: submission.checked_in_at }), hotelA.cpf);

        expect(await newWorker().runOnce()).toBe(0); // posse ainda vale
        await FnrhSubmissionModel.update({ lease_until: new Date(Date.now() - 1000) }, { where: { id: submission.id } });
        expect(await newWorker().runOnce()).toBe(1);

        expect((await reload(submission)).status).toBe('SENT');
        expect(registrations()).toHaveLength(1);
    });

    it('o resultado de um worker cuja posse venceu é descartado', async () => {
        const { submission } = await queued(hotelA);
        const slow = newWorker();
        const [claimed] = await slow.claim();
        await FnrhSubmissionModel.update({ lease_until: new Date(Date.now() + 60_000) }, { where: { id: submission.id } });
        expect(claimed.lease_until).toBeInstanceOf(Date);
        // A gravação final confere a posse; com outra posse, nada muda.
        const [count] = await FnrhSubmissionModel.update({ status: 'SENT', mtur_guest_id: 'x' }, { where: { id: claimed.id, lease_until: claimed.lease_until } });
        expect(count).toBe(0);
        expect((await reload(submission)).status).toBe('PENDING');
    });
});

describe('dois processos ao mesmo tempo (CA-12.i)', () => {
    it('cada ficha sai uma vez', async () => {
        const fichas = [];
        for (let i = 0; i < 6; i += 1) fichas.push((await queued(hotelA)).submission);
        const [a, b] = await Promise.all([newWorker({ batchSize: 4 }).runOnce(), newWorker({ batchSize: 4 }).runOnce()]);
        expect(a + b).toBe(6);
        expect(registrations()).toHaveLength(6);
        for (const ficha of fichas) expect((await reload(ficha)).status).toBe('SENT');
    });
});

describe('credencial (CA-12.j)', () => {
    it('401 suspende só o hotel afetado; credencial nova retoma', async () => {
        const a1 = (await queued(hotelA)).submission;
        const a2 = (await queued(hotelA, { due: false })).submission;
        const b1 = (await queued(hotelB)).submission;
        sim.revokeCredential(hotelA.credential.username);

        await newWorker().runOnce();
        expect(await reload(a1)).toMatchObject({ status: 'BLOCKED', error_code: 'CREDENTIAL_REJECTED' });
        expect(await reload(a2)).toMatchObject({ status: 'BLOCKED' });
        expect((await reload(b1)).status).toBe('SENT');
        // Cada hotel com a própria credencial: a de A, recusada, e a de B. Nenhuma troca.
        const used = registrations().map((r) => Buffer.from(r.headers.authorization.split(' ')[1], 'base64').toString());
        expect(used.sort()).toEqual([hotelA, hotelB].map((h) => `${h.credential.username}:${h.credential.api_key}`).sort());

        const renewed = { username: hotelA.credential.username, api_key: `nova-${hotelA.tenantId}` };
        seen.push(renewed.api_key);
        await saveCredential(hotelA, renewed);
        expect((await reload(a1)).status).toBe('PENDING');
        await newWorker().runOnce();
        expect((await reload(a1)).status).toBe('SENT');
        expect((await reload(a2)).status).toBe('SENT');
        hotelA.credential = renewed;
    });

    it('hotel sem credencial no ambiente: BLOCKED, sem chamar o MTur', async () => {
        const hotel = await setUpHotel('FNRH Sem Chave');
        await request(app).delete('/tenants/me/credentials/fnrh/simulator').set('Authorization', `Bearer ${hotel.jwt}`).expect(204);
        const { submission } = await queued(hotel);
        await newWorker().runOnce();
        expect(await reload(submission)).toMatchObject({ status: 'BLOCKED', error_code: 'CREDENTIAL_MISSING' });
        expect(sim.requests).toHaveLength(0);
    });

    it('403 de um usuário recusa só a ficha; de dois usuários, suspende o hotel', async () => {
        const hotel = await setUpHotel('FNRH 403');
        const otherUser = await UserModel.create({
            tenant_id: hotel.tenantId, name: 'Recepção 2', email: `r2_${Date.now()}@test.com`, password_hash: 'x', role: 'RECEPTIONIST', cpf: validCpf(),
        });
        seen.push(otherUser.cpf);
        const first = (await queued(hotel)).submission;
        sim.failNext('registrar', { status: 403 });
        await newWorker().runOnce();
        expect(await reload(first)).toMatchObject({ status: 'REJECTED', error_code: 'FORBIDDEN' });

        const waiting = (await queued(hotel, { due: false })).submission;
        const second = (await queued(hotel, { userId: otherUser.id })).submission;
        sim.failNext('registrar', { status: 403 });
        await newWorker().runOnce();
        expect(await reload(second)).toMatchObject({ status: 'REJECTED', error_code: 'FORBIDDEN' });
        expect(await reload(waiting)).toMatchObject({ status: 'BLOCKED', error_code: 'FORBIDDEN' });
    });
});

describe('falhas de uma ficha', () => {
    it('400 recusa com o motivo do MTur; 500 tenta de novo mais tarde; as outras seguem', async () => {
        const fichas = [];
        for (let i = 0; i < 3; i += 1) fichas.push((await queued(hotelA)).submission);
        sim.failNext('registrar', { status: 400 });
        sim.failNext('registrar', { status: 500 });
        // Espera de 1 minuto: com a de 50 ms dos outros testes, a ficha vencia de novo na mesma rodada.
        const before = Date.now();
        await newWorker({ retryBaseMs: 60_000 }).runOnce();

        // A ordem em que o worker pega as três não importa: o resultado é um de cada.
        const rows = await Promise.all(fichas.map(reload));
        const by = (status) => rows.filter((r) => r.status === status);
        expect(by('REJECTED')).toEqual([expect.objectContaining({ error_code: 'HTTP_400', error_message: 'falha simulada 400', next_attempt_at: null })]);
        expect(by('PENDING')).toEqual([expect.objectContaining({ error_code: 'HTTP_500', attempts: 1 })]);
        expect(by('PENDING')[0].next_attempt_at.getTime()).toBeGreaterThan(before + 30_000);
        expect(by('SENT')).toHaveLength(1);
    });

    it('a espera cresce a cada falha, até o teto', async () => {
        const { submission } = await queued(hotelA);
        const worker = newWorker({ retryBaseMs: 1000, retryMaxMs: 4000 });
        const waits = [];
        for (let i = 0; i < 4; i += 1) {
            sim.failNext('registrar', { status: 503 });
            const before = Date.now();
            await worker.runOnce();
            waits.push((await reload(submission)).next_attempt_at.getTime() - before);
            await makeDue(submission.id);
        }
        expect(waits.map((ms) => Math.round(ms / 1000))).toEqual([1, 2, 4, 4]);
    });
});

describe('saída (CA-12.l)', () => {
    it('ficha aceita: a saída vai com a hora real, em texto puro e UTC', async () => {
        const { reservation, submission } = await queued(hotelA);
        await newWorker().runOnce();
        const at = new Date(Date.now() - 5000);
        await markCheckOut(reservation, { tenantId: hotelA.tenantId, at });
        await newWorker().runOnce();

        expect(await reload(submission)).toMatchObject({ status: 'COMPLETED', checked_out_at: at, next_attempt_at: null });
        const checkout = sim.requests.find((r) => r.route === 'checkoutHospede');
        expect(checkout.headers['content-type']).toMatch(/^text\/plain/);
        expect(checkout.body).toBe(at.toISOString());
        expect(checkout.body).toMatch(/Z$/);
    });

    it('saiu antes de a ficha sair: registra primeiro, depois a saída', async () => {
        const { reservation, submission } = await queued(hotelA);
        await markCheckOut(reservation, { tenantId: hotelA.tenantId, at: new Date() });
        await newWorker().runOnce();
        await newWorker().runOnce();
        expect((await reload(submission)).status).toBe('COMPLETED');
        expect(sim.requests.map((r) => r.route)).toEqual(['registrar', 'checkoutHospede']);
    });

    it('a saída que o MTur gravou sem responder não é enviada de novo', async () => {
        const { reservation, submission } = await queued(hotelA);
        await newWorker().runOnce();
        await markCheckOut(reservation, { tenantId: hotelA.tenantId, at: new Date() });
        sim.failNext('checkoutHospede', { hangAfterWriteMs: 600 });
        await newWorker().runOnce();
        expect((await reload(submission)).status).toBe('SENT');
        await makeDue(submission.id);
        await newWorker().runOnce();
        expect((await reload(submission)).status).toBe('COMPLETED');
        expect(sim.requests.filter((r) => r.route === 'checkoutHospede')).toHaveLength(1);
    });
});

describe('ambiente e aviso (CA-12.al e CA-12.ap)', () => {
    it('ficha do simulador não sai pelo worker de outro ambiente', async () => {
        await queued(hotelA);
        expect(await newWorker({ environment: 'homologation' }).claim()).toEqual([]);
    });

    it('ficha sem envio aceito há mais de 24 horas conta para o hotel e no /metrics', async () => {
        const hotel = await setUpHotel('FNRH Parada');
        const { submission } = await queued(hotel, { due: false });
        expect((await countStaleSubmissions({ tenantId: hotel.tenantId })).PENDING).toBe(0);
        await sequelize.query("UPDATE fnrh_submissions SET created_at = now() - interval '25 hours' WHERE id = :id", { replacements: { id: submission.id } });

        expect(await countStaleSubmissions({ tenantId: hotel.tenantId })).toEqual({ INCOMPLETE: 0, PENDING: 1, BLOCKED: 0, REJECTED: 0, CHECKOUT_PENDING: 0 });
        expect((await countStaleSubmissions({ tenantId: hotel.tenantId, environment: 'homologation' })).PENDING).toBe(0);
        expect((await countStaleSubmissions({ tenantId: hotelB.tenantId })).PENDING).toBe(0);
        const metric = await registry.getSingleMetricAsString('fnrh_submissions_stale');
        expect(metric).toMatch(/fnrh_submissions_stale\{status="PENDING",service="core-service"\} [1-9]/);
    });
});

// Regressões do qa-redteam de 20/12.
describe('regressões do qa-redteam', () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    it('🔴-1: MTur lento e dois workers com lote: nenhuma ficha é registrada duas vezes', async () => {
        const a = await queued(hotelA);
        const b = await queued(hotelA);
        const slowFactory = (options) => {
            const client = createFnrhClient(options);
            return { ...client, async registerStay(body, cpf) { await sleep(700); return client.registerStay(body, cpf); } };
        };
        const slow = newWorker({ timeoutMs: 200, leaseMs: 1000, batchSize: 2, clientFactory: slowFactory });
        const fast = newWorker({ timeoutMs: 200, leaseMs: 1000, batchSize: 2 });
        const running = slow.runOnce();
        await sleep(1100);
        await fast.runOnce();
        await running;
        const numbers = registrations().map((r) => JSON.parse(r.body).reserva.numero_reserva);
        expect(new Set(numbers).size).toBe(numbers.length);
        for (const { submission } of [a, b]) expect((await reload(submission)).status).toBe('SENT');
    });

    it('🔴-1: sem posse para a chamada inteira, o worker solta a ficha sem enviar', async () => {
        const { submission } = await queued(hotelA);
        await newWorker({ timeoutMs: 500, leaseMs: 300 }).runOnce();
        expect(registrations()).toHaveLength(0);
        const row = await reload(submission);
        expect(row.status).toBe('PENDING');
        expect(row.attempts).toBe(1); // a próxima consulta o MTur antes de enviar
    });

    it('🔴-2: check-out durante o registro: a saída entra na fila e sai', async () => {
        const { reservation, submission } = await queued(hotelA);
        const checkoutDuringCall = (options) => {
            const client = createFnrhClient(options);
            return { ...client, async registerStay(body, cpf) {
                await markCheckOut(reservation, { tenantId: hotelA.tenantId, at: new Date() });
                return client.registerStay(body, cpf);
            } };
        };
        // A gravação do SENT já reagenda a saída, e a mesma rodada a envia.
        await newWorker({ clientFactory: checkoutDuringCall }).runOnce();
        expect((await reload(submission)).status).toBe('COMPLETED');
        expect(sim.requests.map((r) => r.route)).toEqual(['registrar', 'checkoutHospede']);
    });

    it('🟡-3: hotel suspenso: check-in novo nasce suspenso, sem ir ao MTur, e volta com a credencial nova', async () => {
        const hotel = await setUpHotel('FNRH Suspenso');
        const first = (await queued(hotel)).submission;
        sim.revokeCredential(hotel.credential.username);
        await newWorker().runOnce();
        expect((await reload(first)).status).toBe('BLOCKED');

        const before = sim.requests.length;
        const next = (await queued(hotel, { due: false })).submission;
        expect(next).toMatchObject({ status: 'BLOCKED', error_code: 'CREDENTIAL_REJECTED', next_attempt_at: null });
        await newWorker().runOnce();
        expect(sim.requests.length).toBe(before);

        const renewed = { username: hotel.credential.username, api_key: `nova-${hotel.tenantId}` };
        seen.push(renewed.api_key);
        await saveCredential(hotel, renewed);
        await newWorker().runOnce();
        expect((await reload(next)).status).toBe('SENT');
    });

    it('🟡-6: usuário excluído com o JWT ainda válido: a ficha nasce com o CPF dele', async () => {
        const user = await UserModel.create({
            tenant_id: hotelA.tenantId, name: 'Saiu', email: `saiu_${Date.now()}@test.com`, password_hash: 'x', role: 'RECEPTIONIST', cpf: validCpf(),
        });
        seen.push(user.cpf);
        await user.destroy();
        const { submission } = await queued(hotelA, { userId: user.id, due: false });
        expect(submission).toMatchObject({ status: 'PENDING', requester_user_id: user.id });
    });

    it('🟡-4: a credencial nova devolve à fila a ficha recusada por 403', async () => {
        const hotel = await setUpHotel('FNRH 403 Retoma');
        const { submission } = await queued(hotel);
        sim.failNext('registrar', { status: 403 });
        await newWorker().runOnce();
        expect(await reload(submission)).toMatchObject({ status: 'REJECTED', error_code: 'FORBIDDEN' });
        const renewed = { username: hotel.credential.username, api_key: `nova403-${hotel.tenantId}` };
        seen.push(renewed.api_key);
        await saveCredential(hotel, renewed);
        await newWorker().runOnce();
        expect((await reload(submission)).status).toBe('SENT');
    });

    it('🟡-5: saída aceita que não sai há mais de 24 horas conta como CHECKOUT_PENDING', async () => {
        const hotel = await setUpHotel('FNRH Saída Parada');
        const { reservation, submission } = await queued(hotel);
        await newWorker().runOnce();
        await markCheckOut(reservation, { tenantId: hotel.tenantId, at: new Date(Date.now() - 25 * 3600_000) });
        expect((await countStaleSubmissions({ tenantId: hotel.tenantId })).CHECKOUT_PENDING).toBe(1);
        await newWorker().runOnce();
        expect((await reload(submission)).status).toBe('COMPLETED');
        expect((await countStaleSubmissions({ tenantId: hotel.tenantId })).CHECKOUT_PENDING).toBe(0);
    });
});
