import { describe, expect, it } from 'vitest';
import { EMPTY_USER, changedUserFields, sortUsers, toUserValues, userSchema, normalizeEmail } from './userRules.js';

const ok = { ...EMPTY_USER, name: 'Ana', email: 'ana@aurora.example', password: 'senha-boa' };
const fieldsWithError = (mode: 'create' | 'edit', over: object) => {
  const r = userSchema(mode).safeParse({ ...ok, ...over });
  return r.success ? [] : Object.keys(r.error.flatten().fieldErrors);
};

describe('formulário de usuário (T-05.8)', () => {
  it('nome, e-mail e CPF são conferidos na tela; CPF é opcional', () => {
    expect(fieldsWithError('create', {})).toEqual([]);
    expect(fieldsWithError('create', { name: ' ', email: 'ana', cpf: '529.982.247-26' })).toEqual(['name', 'email', 'cpf']);
    expect(fieldsWithError('create', { cpf: '529.982.247-25' })).toEqual([]);
  });

  it('senha: 8 ou mais no cadastro, vazia só na edição, e até os 72 bytes que o bcrypt lê', () => {
    expect(fieldsWithError('create', { password: '' })).toEqual(['password']);
    expect(fieldsWithError('create', { password: '1234567' })).toEqual(['password']);
    expect(fieldsWithError('edit', { password: '' })).toEqual([]);
    expect(fieldsWithError('edit', { password: '123' })).toEqual(['password']);
    expect(fieldsWithError('create', { password: 'a'.repeat(72) })).toEqual([]);
    expect(fieldsWithError('create', { password: 'ã'.repeat(37) })).toEqual(['password']);
  });

  it('a edição envia só o que mudou; senha vazia não vai, CPF apagado vai vazio', () => {
    const original = toUserValues({ id: 'u', name: 'Ana', email: 'ana@x.com', role: 'WAITER', cpf: '52998224725' });
    expect(original).toMatchObject({ cpf: '529.982.247-25', password: '' });
    expect(changedUserFields(original, original)).toEqual({});
    expect(changedUserFields(original, { ...original, cpf: '', role: 'RECEPTIONIST' })).toEqual({ cpf: '', role: 'RECEPTIONIST' });
    expect(changedUserFields(original, { ...original, password: 'nova-senha' })).toEqual({ password: 'nova-senha' });
  });

  it('a lista sai em ordem de nome, com acento no lugar', () => {
    expect(sortUsers([{ name: 'Zeca' }, { name: 'Élcio' }, { name: 'Ana' }]).map((u) => u.name)).toEqual(['Ana', 'Élcio', 'Zeca']);
  });
});

describe('e-mail do usuário (qa-explorador 🟡-1)', () => {
  const antigo = { ...EMPTY_USER, name: 'Maria', email: 'Maria.Caixa@qa.test' };
  it('grava em minúsculas; quem não mexe no e-mail não tem o acesso trocado', () => {
    expect(normalizeEmail(' RECEP1@Aurora.example ')).toBe('recep1@aurora.example');
    expect(changedUserFields(antigo, { ...antigo, name: 'Maria C.' })).toEqual({ name: 'Maria C.' });
    expect(changedUserFields(antigo, { ...antigo, email: 'Maria@qa.test' })).toEqual({ email: 'maria@qa.test' });
  });
});
