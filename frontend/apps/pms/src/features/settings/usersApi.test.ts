import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock('../../lib/api.js', () => ({ api }));
import { UserFieldError, createUser, deleteUser, updateUser } from './usersApi.js';

const fail = (status: number, error?: unknown) => ({ data: undefined, error, response: { ok: false, status } });
const body = { name: 'Ana', email: 'a@x.com', password: 'senha-boa' };
beforeEach(() => vi.resetAllMocks());

describe('erros da API de usuários', () => {
  it('e-mail repetido vai para o campo, no cadastro e na edição', async () => {
    api.POST.mockResolvedValue(fail(409, { error: 'x' }));
    api.PUT.mockResolvedValue(fail(409, { error: 'x' }));
    for (const p of [createUser(body), updateUser('u', { email: 'a@x.com' })]) {
      const e = await p.catch((x) => x);
      expect(e).toBeInstanceOf(UserFieldError);
      expect(e.field).toBe('email');
    }
  });

  it('CPF recusado vai para o campo: o POST manda uma lista e o PUT um texto', async () => {
    api.POST.mockResolvedValue(fail(400, { errors: ['CPF inválido'] }));
    api.PUT.mockResolvedValue(fail(400, { error: 'CPF inválido' }));
    await expect(createUser(body)).rejects.toMatchObject({ field: 'cpf' });
    await expect(updateUser('u', { cpf: '1' })).rejects.toMatchObject({ field: 'cpf' });
  });

  it('excluir quem já foi excluído diz isso, e o 500 manda tentar de novo', async () => {
    api.DELETE.mockResolvedValueOnce(fail(404));
    await expect(deleteUser('u')).rejects.toThrow('já tinha sido excluído');
    api.DELETE.mockResolvedValueOnce(fail(500));
    await expect(deleteUser('u')).rejects.toThrow('Tente de novo');
  });
});
