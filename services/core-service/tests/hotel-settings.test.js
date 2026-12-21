import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from './helpers/createApp.js';
import { truncateAll } from './helpers/db.js';
import { registerAndLogin } from './helpers/auth.js';
import { createCategory, createGuest, createReservation, createRoom } from './helpers/factories.js';
import { CADASTUR_STATUS, cadasturStatus } from '../app/utils/cadasturStatus.js';

// T-05.8 (RF-054, RF-061): dados do hotel que as obrigações legais pedem, Cadastur e CPF do usuário.

const app = createApp();
let hotelA;
let hotelB;
const auth = (jwt) => ['Authorization', `Bearer ${jwt}`];
const put = (body, jwt = hotelA.jwt) => request(app).put('/tenants/me').set(...auth(jwt)).send(body);
const get = (jwt = hotelA.jwt) => request(app).get('/tenants/me').set(...auth(jwt));

const DADOS = {
    legal_name: 'Aurora Hotelaria Ltda',
    municipal_registration: '12345-6',
    zip_code: '12940-000',
    street: 'Rua das Flores',
    street_number: '100',
    address_complement: 'Bloco A',
    neighborhood: 'Centro',
    city: 'Atibaia',
    state: 'sp',
    city_ibge_code: '3504107',
    cadastur_number: '26.012345.10.0001-1',
    cadastur_expires_at: '2099-12-31',
    check_in_time: '14:00',
    check_out_time: '12:00',
};

beforeAll(async () => {
    await truncateAll();
    hotelA = await registerAndLogin(app, { tenantName: 'Hotel A' });
    hotelB = await registerAndLogin(app, { tenantName: 'Hotel B' });
});

describe('dados do hotel em /tenants/me', () => {
    it('hotel novo: campos vazios e Cadastur ausente', async () => {
        const res = await get();
        expect(res.status).toBe(200);
        for (const campo of Object.keys(DADOS)) expect(res.body[campo]).toBeNull();
        expect(res.body.cadastur_status).toBe('MISSING');
    });

    it('ADMIN grava os dados; CEP vira dígitos e UF maiúscula; GET devolve igual', async () => {
        const res = await put(DADOS);
        expect(res.status).toBe(200);
        const esperado = { ...DADOS, zip_code: '12940000', state: 'SP', cadastur_status: 'VALID' };
        expect(res.body).toMatchObject(esperado);
        expect((await get()).body).toEqual(res.body);
    });

    it('update parcial não apaga o resto', async () => {
        const res = await put({ check_in_time: '15:00' });
        expect(res.body).toMatchObject({ check_in_time: '15:00', check_out_time: '12:00', city: 'Atibaia' });
    });

    it.each([null, '', '   '])('valor %j limpa o campo', async (vazio) => {
        await put({ address_complement: 'Bloco A' });
        const res = await put({ address_complement: vazio });
        expect(res.status).toBe(200);
        expect(res.body.address_complement).toBeNull();
    });

    it.each([
        ['zip_code', '123'], ['zip_code', 12940000], ['zip_code', 'CEP 12940-000'],
        ['state', 'XX'], ['state', 'São Paulo'],
        ['city_ibge_code', '350410'], ['city_ibge_code', 'abcdefg'],
        ['cadastur_expires_at', '31/12/2027'], ['cadastur_expires_at', '2027-02-30'], ['cadastur_expires_at', '0000-01-01'],
        ['check_in_time', '24:00'], ['check_in_time', '9:00'], ['check_out_time', '12:60'],
        ['legal_name', 123], ['street', { a: 1 }], ['city', ['x']], ['cadastur_number', false],
        ['street', 'x'.repeat(201)], ['street', 'Rua\u0000X'], ['city_ibge_code', '3304557'],
    ])('recusa %s = %j com 400 e não grava nada', async (campo, valor) => {
        const antes = (await get()).body;
        const res = await put({ name: 'Não pode gravar', [campo]: valor });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain(campo);
        expect((await get()).body).toEqual(antes);
    });

    it('mudar cidade ou estado sem o código IBGE apaga o código antigo', async () => {
        await put({ city: 'Atibaia', state: 'SP', city_ibge_code: '3504107' });
        expect((await put({ city: 'Atibaia' })).body.city_ibge_code).toBe('3504107'); // nada mudou
        expect((await put({ city: 'Niterói', state: 'RJ' })).body.city_ibge_code).toBeNull();
        expect((await put({ city: 'Atibaia', state: 'SP', city_ibge_code: '3504107' })).body.city_ibge_code).toBe('3504107');
    });

    it('a validade do Cadastur conta no dia do hotel, não no de UTC', async () => {
        // 22h de 15/12 em Brasília já é 16/12 em UTC.
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T01:00:00Z') });
        try {
            const login = await request(app).post('/auth/login').send({ email: hotelA.email, password: hotelA.password });
            const res = await put({ cadastur_expires_at: '2026-12-15' }, login.body.token);
            expect(res.status).toBe(200);
            expect(res.body.cadastur_status).toBe('EXPIRING');
        } finally {
            vi.useRealTimers();
        }
    });

    it('um hotel não vê nem altera os dados do outro', async () => {
        await put({ city: 'Bragança' }, hotelB.jwt);
        expect((await get()).body.city).toBe('Atibaia');
        expect((await get(hotelB.jwt)).body).toMatchObject({ city: 'Bragança', cadastur_number: null });
    });

    it('RECEPTIONIST não altera (403)', async () => {
        const email = `recep_${Date.now()}@test.com`;
        await request(app).post('/users').set(...auth(hotelA.jwt)).send({ name: 'R', email, password: 'senha123' });
        const login = await request(app).post('/auth/login').send({ email, password: 'senha123' });
        expect((await put({ city: 'X' }, login.body.token)).status).toBe(403);
    });

    it('a página pública não expõe os dados fiscais', async () => {
        const res = await request(app).get(`/public/${hotelA.subdomain}/hotel`);
        expect(res.status).toBe(200);
        // Horários e política entram por lei (Portaria MTur 28/2025, CA-12.s); o resto continua fora.
        expect(Object.keys(res.body).sort()).toEqual(
            ['check_in_time', 'check_out_time', 'deposit_percent', 'name', 'off_hours_policy', 'subdomain']);
    });
});

describe('cadasturStatus (CA-12.r)', () => {
    const hoje = '2026-12-15';
    it.each([
        [null, null, 'MISSING'],
        ['26.1', null, 'MISSING'],
        [null, '2027-12-15', 'MISSING'],
        ['26.1', '2026-12-14', 'EXPIRED'],
        ['26.1', '2026-12-15', 'EXPIRING'],
        ['26.1', '2027-01-14', 'EXPIRING'],
        ['26.1', '2027-01-15', 'VALID'],
    ])('número %j e validade %j → %s', (numero, validade, esperado) => {
        expect(cadasturStatus(numero, validade, hoje)).toBe(CADASTUR_STATUS[esperado]);
    });
});

describe('CPF do usuário (CA-12.b)', () => {
    const criar = (extra) => request(app).post('/users').set(...auth(hotelA.jwt))
        .send({ name: 'Ana', email: `ana_${Math.random()}@test.com`, password: 'senha123', ...extra });
    const editar = (id, body) => request(app).put(`/users/${id}`).set(...auth(hotelA.jwt)).send(body);

    it('grava só os dígitos e devolve na consulta do ADMIN', async () => {
        const res = await criar({ cpf: '529.982.247-25' });
        expect(res.status).toBe(201);
        expect(res.body.cpf).toBe('52998224725');
        const lido = await request(app).get(`/users/${res.body.id}`).set(...auth(hotelA.jwt));
        expect(lido.body.cpf).toBe('52998224725');
    });

    it('é opcional: sem CPF o usuário é criado e entra no sistema', async () => {
        const res = await criar({});
        expect(res.status).toBe(201);
        expect(res.body.cpf).toBeNull();
        const login = await request(app).post('/auth/login').send({ email: res.body.email, password: 'senha123' });
        expect(login.status).toBe(200);
        expect(login.body.user).not.toHaveProperty('cpf');
    });

    it.each(['123.456.789-00', '11111111111', 'abc', 52998224725, {}, false])('CPF inválido %j → 400 no POST e no PUT', async (cpf) => {
        expect((await criar({ cpf })).status).toBe(400);
        const { body } = await criar({ cpf: '52998224725' });
        expect((await editar(body.id, { name: 'Outro', cpf })).status).toBe(400);
        const lido = await request(app).get(`/users/${body.id}`).set(...auth(hotelA.jwt));
        expect(lido.body).toMatchObject({ name: 'Ana', cpf: '52998224725' });
    });

    it('as reservas mostram só id e nome do usuário', async () => {
        const category = await createCategory(app, hotelA.jwt);
        const room = await createRoom(app, hotelA.jwt, category.id);
        const guest = await createGuest(app, hotelA.jwt);
        const reservation = await createReservation(app, hotelA.jwt, guest.id, room.id);
        const lista = await request(app).get('/reservations').set(...auth(hotelA.jwt));
        const uma = await request(app).get(`/reservations/${reservation.id}`).set(...auth(hotelA.jwt));
        expect(Object.keys(lista.body.find((r) => r.id === reservation.id).user).sort()).toEqual(['id', 'name']);
        expect(Object.keys(uma.body.user).sort()).toEqual(['id', 'name']);
    });

    it('PUT sem cpf mantém; vazio apaga', async () => {
        const { body } = await criar({ cpf: '52998224725' });
        expect((await editar(body.id, { name: 'Ana 2' })).body.cpf).toBe('52998224725');
        expect((await editar(body.id, { cpf: '' })).body.cpf).toBeNull();
    });
});

describe('GET /address/:cep devolve o código IBGE (CA-12.d)', () => {
    afterEach(() => vi.unstubAllGlobals());
    const viaCep = (extra) => vi.stubGlobal('fetch', vi.fn(async () => ({
        ok: true, status: 200,
        json: async () => ({ cep: '12940-000', logradouro: '', bairro: '', localidade: 'Atibaia', uf: 'SP', complemento: '', ...extra }),
    })));

    it('com o código do município', async () => {
        viaCep({ ibge: '3504107' });
        const res = await request(app).get('/address/12940000').set(...auth(hotelA.jwt));
        expect(res.body.city_ibge_code).toBe('3504107');
    });

    it('sem o código, devolve null em vez de falhar', async () => {
        viaCep({});
        const res = await request(app).get('/address/12940000').set(...auth(hotelA.jwt));
        expect(res.status).toBe(200);
        expect(res.body.city_ibge_code).toBeNull();
    });
});
