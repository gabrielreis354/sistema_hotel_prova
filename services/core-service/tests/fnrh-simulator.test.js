// T-12.4 A (SPEC-12 §5.1): o simulador segue o manual da API v2. Se ele aceitar o que o governo
// recusa, o teste do cliente passa à toa; por isso ele tem teste próprio.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startFnrhSimulator } from './helpers/fnrhSimulator.js';
import { validCpf } from './helpers/fnrh.js';

const CREDENTIAL = { username: 'hotel-sim', apiKey: 'chave-sim' };
const basic = ({ username, apiKey }) => `Basic ${Buffer.from(`${username}:${apiKey}`).toString('base64')}`;
let sim;

const call = (path, { method = 'GET', body, credential = CREDENTIAL, headers = {} } = {}) => fetch(`${sim.url}${path}`, {
    method,
    headers: { ...(credential ? { authorization: basic(credential) } : {}), ...headers },
    body,
}).then(async (res) => ({ status: res.status, body: await res.json() }));

const registration = (numero = `R-${Date.now()}`) => ({
    reserva: {
        numero_reserva: numero, numero_reserva_ota: '', data_entrada: '2026-12-20', data_saida: '2026-12-22',
        quantidade_hospede_adulto: 1, quantidade_hospede_menor: 0, origem_reserva_id: 'MEIOHOSPEDAGEM',
    },
    dados_hospede: [{
        is_principal: true,
        situacao_hospede: 'CHECKIN_REALIZADO',
        check_in_em: '2026-12-20T15:00:00.000Z',
        check_out_em: '',
        dados_pessoais: { nome: 'MARIA TESTE', documento_id: { numero_documento: validCpf(), tipo_documento_id: 'CPF' } },
    }],
});

const register = (body = registration(), headers = { cpf_solicitante: validCpf() }) => call('/hospedagem/registrar', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers },
});

beforeAll(async () => {
    sim = await startFnrhSimulator({ credentials: [CREDENTIAL] });
});
beforeEach(() => sim.reset());
afterAll(() => sim.close());

describe('simulador da FNRH', () => {
    it('sem credencial ou com a errada → 401 no formato do manual', async () => {
        for (const credential of [null, { ...CREDENTIAL, apiKey: 'errada' }]) {
            const res = await call('/reservas?page_number=1', { credential });
            expect(res).toEqual({ status: 401, body: { erro: 'Unauthorized', mensagem: 'Credenciais inválidas ou ausentes', codigo: 401 } });
        }
    });

    it('registrar devolve a reserva e o id de cada hóspede', async () => {
        const res = await register();
        expect(res.status).toBe(200);
        expect(res.body.dados.reserva).toMatchObject({ reserva_id: expect.any(String), situacao_reserva_id: 'EM_ANDAMENTO' });
        expect(res.body.dados.dados_hospedes).toEqual([expect.objectContaining({ hospede_id: expect.any(String) })]);
    });

    it.each([
        ['sem cpf_solicitante', {}],
        ['com cpf_solicitante inválido', { cpf_solicitante: '11111111111' }],
    ])('registrar %s → 400', async (_, headers) => {
        expect((await register(registration(), headers)).status).toBe(400);
    });

    it.each([
        ['sem nome', (b) => { delete b.dados_hospede[0].dados_pessoais.nome; }],
        ['CHECKIN_REALIZADO sem check_in_em', (b) => { b.dados_hospede[0].check_in_em = ''; }],
        ['documento de tipo fora do domínio', (b) => { b.dados_hospede[0].dados_pessoais.documento_id.tipo_documento_id = 'RG'; }],
        ['saída antes da entrada', (b) => { b.reserva.data_saida = '2026-12-19'; }],
    ])('registrar %s → 400 com a mensagem', async (_, change) => {
        const body = registration();
        change(body);
        const res = await register(body);
        expect(res.status).toBe(400);
        expect(res.body.mensagem).toEqual(expect.any(String));
    });

    it('numero_reserva repetido do mesmo hotel → 400, e a lista mostra uma só', async () => {
        const body = registration('REPETIDA');
        expect((await register(body)).status).toBe(200);
        expect((await register(body)).status).toBe(400);
        const list = await call('/reservas?page_number=1&codigo_reserva=REPETIDA');
        expect(list.body.dados).toHaveLength(1);
    });

    it('GET /reservas exige page_number a partir de 1', async () => {
        expect((await call('/reservas')).status).toBe(400);
        expect((await call('/reservas?page_number=0')).status).toBe(400);
    });

    it('um hotel não vê a reserva de outro', async () => {
        const other = { username: 'outro-hotel', apiKey: 'outra-chave' };
        sim.addCredential(other.username, other.apiKey);
        const { body } = await register();
        const reservaId = body.dados.reserva.reserva_id;
        expect((await call(`/reservas/${reservaId}/hospedes`, { credential: other })).status).toBe(404);
        expect((await call('/reservas?page_number=1', { credential: other })).body.dados).toEqual([]);
    });

    it('check-out do hóspede: só texto puro em UTC', async () => {
        const { body } = await register();
        const hospedeId = body.dados.dados_hospedes[0].hospede_id;
        const path = `/hospedes/${hospedeId}/checkout`;
        const json = await call(path, { method: 'PATCH', body: JSON.stringify({ data_hora: '2026-12-22T11:00:00.000Z' }), headers: { 'content-type': 'application/json' } });
        expect(json.status).toBe(400);
        const local = await call(path, { method: 'PATCH', body: '2026-12-22T08:00:00-03:00', headers: { 'content-type': 'text/plain' } });
        expect(local.status).toBe(400);

        const res = await call(path, { method: 'PATCH', body: '2026-12-22T11:00:00.000Z', headers: { 'content-type': 'text/plain' } });
        expect(res).toEqual({ status: 200, body: { dados: { hospede_id: hospedeId, situacao_id: 'CHECKOUT_REALIZADO', data_hora: '2026-12-22T11:00:00.000Z' } } });
    });

    it('falha injetada: 500 não grava; hangAfterWrite grava e não responde a tempo', async () => {
        sim.failNext('registrar', { status: 500 });
        expect((await register(registration('A'))).status).toBe(500);
        expect(sim.reservations.size).toBe(0);

        sim.failNext('registrar', { hangAfterWriteMs: 50 });
        expect((await register(registration('B'))).status).toBe(500);
        expect([...sim.reservations.values()].map((r) => r.numero_reserva)).toEqual(['B']);
    });
});
