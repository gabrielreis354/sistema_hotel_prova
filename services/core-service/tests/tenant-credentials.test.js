import { inspect } from 'node:util';
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import sequelize from '../database/connections/sequelize.js';
import { createApp } from './helpers/createApp.js';
import { truncateAll } from './helpers/db.js';
import { registerAndLogin } from './helpers/auth.js';
import { assertCredentialsKey, decryptSecret, encryptSecret } from '../app/utils/credentialCipher.js';
import { getCredential } from '../app/services/credentials/index.js';

// T-05.8 (RF-054, SPEC-12 §5.3, CA-12.a): credencial de terceiros por hotel, cifrada.

const app = createApp();
let hotelA;
let hotelB;
const auth = (jwt) => ['Authorization', `Bearer ${jwt}`];
const url = (provider = 'fnrh', environment = 'homologation') => `/tenants/me/credentials/${provider}/${environment}`;
const put = (body, { jwt = hotelA.jwt, path = url() } = {}) => request(app).put(path).set(...auth(jwt)).send(body);
const list = (jwt = hotelA.jwt) => request(app).get('/tenants/me/credentials').set(...auth(jwt));
const rows = async () => (await sequelize.query('SELECT * FROM tenant_credentials ORDER BY created_at'))[0];
const CREDENTIAL = { username: 'usuario-ficticio', api_key: 'chave-ficticia-123' };
const read = (tenantId, environment = 'homologation') => getCredential({ tenantId, provider: 'fnrh', environment });

beforeAll(async () => {
    await truncateAll();
    hotelA = await registerAndLogin(app, { tenantName: 'Cofre A' });
    hotelB = await registerAndLogin(app, { tenantName: 'Cofre B' });
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('API do cofre', () => {
    it('hotel novo: lista os ambientes, nenhum configurado', async () => {
        const res = await list();
        expect(res.status).toBe(200);
        expect(res.body).toEqual(['simulator', 'homologation', 'production'].map((environment) => (
            { provider: 'fnrh', environment, configured: false, updated_at: null }
        )));
    });

    it('ADMIN grava; a resposta, a listagem e o banco não mostram o segredo', async () => {
        const res = await put(CREDENTIAL);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            provider: 'fnrh', environment: 'homologation', configured: true, updated_at: expect.any(String),
        });
        const seen = JSON.stringify([res.body, (await list()).body, await rows()]);
        expect(seen).not.toContain(CREDENTIAL.username);
        expect(seen).not.toContain(CREDENTIAL.api_key);
        expect(await read(hotelA.tenantId)).toEqual(CREDENTIAL);
    });

    it('gravar de novo substitui na mesma linha, com outra cifra', async () => {
        const [before] = await rows();
        await put({ ...CREDENTIAL, api_key: 'outra-chave' });
        const after = await rows();
        expect(after).toHaveLength(1);
        expect(after[0].id).toBe(before.id);
        expect(after[0].secret).not.toBe(before.secret);
        expect((await read(hotelA.tenantId)).api_key).toBe('outra-chave');
    });

    it('duas gravações ao mesmo tempo não dão erro nem duplicam', async () => {
        const path = url('fnrh', 'simulator');
        const results = await Promise.all([put(CREDENTIAL, { path }), put(CREDENTIAL, { path })]);
        expect(results.map((r) => r.status)).toEqual([200, 200]);
        expect((await rows()).filter((r) => r.environment === 'simulator')).toHaveLength(1);
    });

    it('um hotel não vê, não usa e não remove a credencial do outro', async () => {
        expect((await list(hotelB.jwt)).body.every((c) => c.configured === false)).toBe(true);
        expect(await read(hotelB.tenantId)).toBeNull();
        expect((await request(app).delete(url()).set(...auth(hotelB.jwt))).status).toBe(404);
        expect(await read(hotelA.tenantId)).not.toBeNull();
    });

    it('credencial de homologação não serve à produção', async () => {
        expect(await read(hotelA.tenantId, 'production')).toBeNull();
    });

    it.each(['RECEPTIONIST', 'WAITER'])('%s não lista, não grava e não remove (403)', async (role) => {
        const email = `${role}_${Date.now()}@test.com`;
        await request(app).post('/users').set(...auth(hotelA.jwt)).send({ name: 'R', email, password: 'senha123', role });
        const { body } = await request(app).post('/auth/login').send({ email, password: 'senha123' });
        expect((await list(body.token)).status).toBe(403);
        expect((await put(CREDENTIAL, { jwt: body.token })).status).toBe(403);
        expect((await request(app).delete(url()).set(...auth(body.token))).status).toBe(403);
    });

    it('sem token → 401', async () => {
        expect((await request(app).get('/tenants/me/credentials')).status).toBe(401);
    });

    it.each([
        [{}], [{ username: 'a' }], [{ api_key: 'b' }], [{ username: ' ', api_key: 'b' }],
        [{ username: 'com:doispontos', api_key: 'b' }], [{ username: 'a', api_key: 'b\r\nX: 1' }],
        [{ username: 'a', api_key: 123 }], [{ username: 'a', api_key: 'x'.repeat(501) }],
        [{ username: 'a', api_key: 'colada\u200B' }],
    ])('recusa %j com 400, sem repetir o valor e sem alterar o gravado', async (body) => {
        const before = await rows();
        const res = await put(body);
        expect(res.status).toBe(400);
        expect(Object.keys(res.body)).toEqual(['error']);
        expect(res.body.error).not.toContain('doispontos');
        expect(await rows()).toEqual(before);
    });

    it.each([url('outro'), url('fnrh', 'staging'), url('constructor'), url('fnrh', 'constructor')])('%s → 404', async (path) => {
        expect((await put(CREDENTIAL, { path })).status).toBe(404);
        expect((await request(app).delete(path).set(...auth(hotelA.jwt))).status).toBe(404);
    });

    it('remover apaga a linha; repetir dá 404', async () => {
        const path = url('fnrh', 'simulator');
        expect((await request(app).delete(path).set(...auth(hotelA.jwt))).status).toBe(204);
        expect((await rows()).some((r) => r.environment === 'simulator')).toBe(false);
        expect((await request(app).delete(path).set(...auth(hotelA.jwt))).status).toBe(404);
    });

    it('sem CREDENTIALS_KEY: gravar dá 503 e nada muda; listar e remover seguem funcionando', async () => {
        vi.stubEnv('CREDENTIALS_KEY', '');
        const before = await rows();
        expect((await put(CREDENTIAL)).status).toBe(503);
        expect(await rows()).toEqual(before);
        expect((await list()).status).toBe(200);
        expect((await request(app).delete(url()).set(...auth(hotelA.jwt))).status).toBe(204);
    });

    it('o segredo não vai ao log: gravação, 400 e 503', async () => {
        const spies = ['log', 'info', 'warn', 'error', 'debug'].map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
        expect((await put(CREDENTIAL)).status).toBe(200);
        expect((await put({ ...CREDENTIAL, username: `${CREDENTIAL.username}:x` })).status).toBe(400);
        vi.stubEnv('CREDENTIALS_KEY', '');
        expect((await put(CREDENTIAL)).status).toBe(503);

        const logged = inspect(spies.flatMap((spy) => spy.mock.calls), { depth: null });
        expect(logged).toContain('CREDENTIALS_KEY'); // o 503 foi registrado: o espião está funcionando
        expect(logged).not.toContain(CREDENTIAL.username);
        expect(logged).not.toContain(CREDENTIAL.api_key);
    });

    it('espaços nas pontas não entram na credencial', async () => {
        await put({ username: ` ${CREDENTIAL.username} `, api_key: `${CREDENTIAL.api_key}  ` });
        expect(await read(hotelA.tenantId)).toEqual(CREDENTIAL);
    });
});

describe('cifra do cofre', () => {
    const context = { tenantId: 'a', provider: 'fnrh', environment: 'homologation' };

    it('ida e volta, com cifra diferente a cada vez', () => {
        const first = encryptSecret(CREDENTIAL, context);
        expect(decryptSecret(first, context)).toEqual(CREDENTIAL);
        expect(encryptSecret(CREDENTIAL, context)).not.toBe(first);
    });

    it.each([{ tenantId: 'b' }, { provider: 'pix' }, { environment: 'production' }])('não abre com outro contexto: %j', (other) => {
        const sealed = encryptSecret(CREDENTIAL, context);
        expect(() => decryptSecret(sealed, { ...context, ...other })).toThrow(/não foi possível abrir/i);
    });

    it('não abre adulterada, com a etiqueta encurtada, nem com outra chave', () => {
        const sealed = encryptSecret(CREDENTIAL, context);
        const [version, iv, tag, data] = sealed.split('.');
        const flipped = (data[0] === 'A' ? 'B' : 'A') + data.slice(1);
        expect(() => decryptSecret([version, iv, tag, flipped].join('.'), context)).toThrow();
        const shortTag = Buffer.from(tag, 'base64url').subarray(0, 4).toString('base64url');
        expect(() => decryptSecret([version, iv, shortTag, data].join('.'), context)).toThrow();
        vi.stubEnv('CREDENTIALS_KEY', 'cd'.repeat(32));
        expect(() => decryptSecret(sealed, context)).toThrow(/não foi possível abrir/i);
    });

    it('assertCredentialsKey: ausente passa, malformada recusa sem mostrar o valor', () => {
        vi.stubEnv('CREDENTIALS_KEY', '');
        expect(() => assertCredentialsKey()).not.toThrow();
        vi.stubEnv('CREDENTIALS_KEY', 'curta-e-secreta');
        expect(() => assertCredentialsKey()).toThrow(/CREDENTIALS_KEY/);
        try { assertCredentialsKey(); } catch (error) { expect(error.message).not.toContain('curta-e-secreta'); }
    });
});
