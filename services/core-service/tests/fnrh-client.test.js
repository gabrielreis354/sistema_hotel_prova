// T-12.4 A (SPEC-12 §5.1, §5.3 e §5.4): o cliente HTTP único, contra o simulador, e a escolha do
// ambiente pelo FNRH_PROVIDER.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startFnrhSimulator } from './helpers/fnrhSimulator.js';
import { validCpf } from './helpers/fnrh.js';
import { createFnrhClient } from '../app/services/fnrh/FnrhClient.js';
import { FNRH_ERROR_KINDS, FnrhError, classifyStatus } from '../app/services/fnrh/errors.js';
import { FNRH_GOVERNMENT_URLS, resolveFnrhConfig } from '../app/services/fnrh/index.js';

const CREDENTIAL = { username: 'hotel-cliente', api_key: 'chave-do-cliente-123' };
let sim;
let client;

const body = (numero, cpf = validCpf()) => ({
    reserva: { numero_reserva: numero, data_entrada: '2026-12-20', data_saida: '2026-12-21', quantidade_hospede_adulto: 1, origem_reserva_id: 'MEIOHOSPEDAGEM' },
    dados_hospede: [{
        is_principal: true,
        situacao_hospede: 'CHECKIN_REALIZADO',
        check_in_em: '2026-12-20T15:00:00.000Z',
        dados_pessoais: { nome: 'JOAO TESTE', documento_id: { numero_documento: cpf, tipo_documento_id: 'CPF' } },
    }],
});

const failure = async (promise) => {
    try {
        await promise;
    } catch (error) {
        return error;
    }
    throw new Error('era para falhar');
};

beforeAll(async () => {
    sim = await startFnrhSimulator({ credentials: [{ username: CREDENTIAL.username, apiKey: CREDENTIAL.api_key }] });
    client = createFnrhClient({ baseUrl: sim.url, credential: CREDENTIAL, timeoutMs: 300 });
});
beforeEach(() => sim.reset());
afterAll(() => sim.close());

describe('FNRH_PROVIDER', () => {
    const KEY = 'ab'.repeat(32);

    it('vazio ou off: desligada', () => {
        expect(resolveFnrhConfig({})).toMatchObject({ provider: 'off', environment: null });
        expect(resolveFnrhConfig({ FNRH_PROVIDER: ' OFF ' })).toMatchObject({ provider: 'off' });
    });

    it('valor desconhecido impede o boot, sem repetir o valor', () => {
        expect(() => resolveFnrhConfig({ FNRH_PROVIDER: 'segredo-colado-errado' })).toThrow(/FNRH_PROVIDER desconhecido/);
        expect(() => resolveFnrhConfig({ FNRH_PROVIDER: 'segredo-colado-errado' })).not.toThrow(/segredo/);
    });

    it('simulator exige um endereço http(s)', () => {
        expect(() => resolveFnrhConfig({ FNRH_PROVIDER: 'simulator', CREDENTIALS_KEY: KEY })).toThrow(/FNRH_SIMULATOR_URL/);
        expect(() => resolveFnrhConfig({ FNRH_PROVIDER: 'simulator', CREDENTIALS_KEY: KEY, FNRH_SIMULATOR_URL: 'file:///etc' })).toThrow(/http/);
        expect(resolveFnrhConfig({ FNRH_PROVIDER: 'simulator', CREDENTIALS_KEY: KEY, FNRH_SIMULATOR_URL: 'http://sim:4010/x/' }))
            .toEqual({ provider: 'simulator', environment: 'simulator', baseUrl: 'http://sim:4010/x' });
    });

    it('homologação e produção usam o endereço fixo, e o do simulador é ignorado', () => {
        const env = { CREDENTIALS_KEY: KEY, FNRH_SIMULATOR_URL: 'http://desvio.invalid' };
        expect(resolveFnrhConfig({ ...env, FNRH_PROVIDER: 'homologation' }).baseUrl).toBe(FNRH_GOVERNMENT_URLS.homologation);
        expect(resolveFnrhConfig({ ...env, FNRH_PROVIDER: 'production', FNRH_PRODUCTION_ALLOWED: 'true' }).baseUrl).toBe(FNRH_GOVERNMENT_URLS.production);
    });

    it('produção só com FNRH_PRODUCTION_ALLOWED=true', () => {
        for (const allowed of [undefined, 'TRUE', '1', 'yes']) {
            expect(() => resolveFnrhConfig({ FNRH_PROVIDER: 'production', CREDENTIALS_KEY: KEY, FNRH_PRODUCTION_ALLOWED: allowed })).toThrow(/FNRH_PRODUCTION_ALLOWED/);
        }
    });

    it('ligada sem CREDENTIALS_KEY não sobe', () => {
        expect(() => resolveFnrhConfig({ FNRH_PROVIDER: 'homologation' })).toThrow(/CREDENTIALS_KEY/);
    });
});

describe('classificação das respostas', () => {
    it.each([
        [400, 'REJECTED'], [404, 'REJECTED'], [422, 'REJECTED'], [409, 'TRANSIENT'],
        [401, 'CREDENTIAL'], [403, 'FORBIDDEN'],
        [500, 'TRANSIENT'], [502, 'TRANSIENT'], [503, 'TRANSIENT'], [408, 'TRANSIENT'], [429, 'TRANSIENT'], [418, 'TRANSIENT'],
    ])('%i → %s', (status, kind) => {
        expect(classifyStatus(status)).toBe(kind);
    });
});

describe('cliente da FNRH contra o simulador', () => {
    it('registra e devolve os ids; Basic e cpf_solicitante vão no pedido', async () => {
        const requester = validCpf();
        const result = await client.registerStay(body('C-1'), requester);
        expect(result).toEqual({ reservationId: expect.any(String), guestIds: [expect.any(String)] });
        const [sent] = sim.requests;
        expect(sent.headers.cpf_solicitante).toBe(requester);
        expect(sent.headers.authorization).toBe(`Basic ${Buffer.from(`${CREDENTIAL.username}:${CREDENTIAL.api_key}`).toString('base64')}`);
    });

    it('400 vira REJECTED com o motivo do MTur em detail, fora da mensagem', async () => {
        const invalid = body('C-2');
        invalid.dados_hospede[0].dados_pessoais.nome = '';
        const error = await failure(client.registerStay(invalid, validCpf()));
        expect(error).toBeInstanceOf(FnrhError);
        expect(error).toMatchObject({ kind: FNRH_ERROR_KINDS.REJECTED, status: 400, detail: 'nome é obrigatório' });
        expect(error.message).not.toContain('nome é obrigatório');
    });

    it('401 vira CREDENTIAL; 403 vira FORBIDDEN', async () => {
        const wrong = createFnrhClient({ baseUrl: sim.url, credential: { ...CREDENTIAL, api_key: 'outra' }, timeoutMs: 300 });
        expect(await failure(wrong.findReservation('X'))).toMatchObject({ kind: 'CREDENTIAL', status: 401 });
        sim.failNext('registrar', { status: 403 });
        expect(await failure(client.registerStay(body('C-3'), validCpf()))).toMatchObject({ kind: 'FORBIDDEN', status: 403 });
    });

    it('500, prazo esgotado e rede fora viram TRANSIENT', async () => {
        sim.failNext('registrar', { status: 500 });
        expect(await failure(client.registerStay(body('C-4'), validCpf()))).toMatchObject({ kind: 'TRANSIENT', status: 500 });

        sim.failNext('registrar', { hangMs: 1000 });
        const started = Date.now();
        expect(await failure(client.registerStay(body('C-5'), validCpf()))).toMatchObject({ kind: 'TRANSIENT', code: 'TIMEOUT' });
        expect(Date.now() - started).toBeLessThan(900);

        const offline = createFnrhClient({ baseUrl: 'http://127.0.0.1:9/FNRH_API/rest/v2', credential: CREDENTIAL, timeoutMs: 300 });
        expect(await failure(offline.findReservation('X'))).toMatchObject({ kind: 'TRANSIENT', code: 'NETWORK' });
    });

    it('a credencial não aparece na mensagem de erro', async () => {
        sim.failNext('registrar', { status: 500 });
        const error = await failure(client.registerStay(body('C-6'), validCpf()));
        expect(JSON.stringify({ message: error.message, stack: error.stack })).not.toContain(CREDENTIAL.api_key);
    });

    it('findReservation compara o número por igualdade: R-1 não casa com R-10', async () => {
        await client.registerStay(body('R-10'), validCpf());
        expect(await client.findReservation('R-1')).toBeNull();
        await client.registerStay(body('R-1'), validCpf());
        expect(await client.findReservation('R-1')).toMatchObject({ numero_reserva: 'R-1', reserva_id: expect.any(String) });
    });

    it('lista os hóspedes gravados e faz o check-out em texto puro e UTC', async () => {
        const cpf = validCpf();
        const { reservationId, guestIds } = await client.registerStay(body('C-7', cpf), validCpf());
        expect(await client.listReservationGuests(reservationId)).toEqual([{ guestId: guestIds[0], documentNumber: cpf, situation: 'CHECKIN_REALIZADO' }]);

        await client.checkoutGuest(guestIds[0], new Date('2026-12-21T11:30:00-03:00'));
        const checkout = sim.requests.at(-1);
        expect(checkout.headers['content-type']).toMatch(/^text\/plain/);
        expect(checkout.body).toBe('2026-12-21T14:30:00.000Z');
        expect((await client.listReservationGuests(reservationId))[0].situation).toBe('CHECKOUT_REALIZADO');
    });
});
