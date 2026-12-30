import type { components, paths } from '@hotel/api-client';
import { api } from '../../lib/api.js';
import { ApiError } from '../../lib/http.js';

export type User = components['schemas']['User'];
export type UserInput = paths['/users']['post']['requestBody']['content']['application/json'];

/** E-mail repetido e CPF recusado aparecem no próprio campo. */
export class UserFieldError extends ApiError {
  constructor(
    message: string,
    status: number,
    readonly field: 'email' | 'cpf',
  ) {
    super(message, status);
  }
}

export async function listUsers(): Promise<User[]> {
  const { data, response } = await api.GET('/users');
  if (!response.ok || !data) throw new ApiError('Não foi possível carregar os usuários.', response.status);
  return data;
}

export async function getUser(id: string): Promise<User> {
  const { data, response } = await api.GET('/users/{id}', { params: { path: { id } } });
  if (!response.ok || !data) throw new ApiError('Não foi possível carregar o usuário.', response.status);
  return data;
}

/** O POST responde `errors` (lista) e o PUT responde `error`. */
function saveError(status: number, body: unknown): ApiError {
  const { error, errors } = (body ?? {}) as { error?: string; errors?: string[] };
  if (status === 409) return new UserFieldError('Já existe um usuário com este e-mail.', 409, 'email');
  if (status === 400 && [error, ...(errors ?? [])].some((m) => m?.includes('CPF'))) {
    return new UserFieldError('CPF inválido. Confira os números', 400, 'cpf');
  }
  if (status === 400) return new ApiError('Algum dado não foi aceito. Confira os campos e salve de novo.', 400);
  if (status === 403) return new ApiError('Só o administrador cadastra e altera usuários.', 403);
  if (status === 404) return new ApiError('Usuário não encontrado. Outra pessoa pode ter excluído este acesso.', 404);
  return new ApiError('Não foi possível salvar o usuário. Confira a lista antes de tentar de novo.', status);
}

export async function createUser(body: UserInput): Promise<User> {
  const { data, error, response } = await api.POST('/users', { body });
  if (!response.ok || !data) throw saveError(response.status, error);
  return data;
}

export async function updateUser(id: string, body: Partial<UserInput>): Promise<User> {
  const { data, error, response } = await api.PUT('/users/{id}', { params: { path: { id } }, body });
  if (!response.ok || !data) throw saveError(response.status, error);
  return data;
}

export async function deleteUser(id: string): Promise<void> {
  const { response } = await api.DELETE('/users/{id}', { params: { path: { id } } });
  if (response.status === 404) throw new ApiError('Este usuário já tinha sido excluído.', 404);
  if (!response.ok) throw new ApiError('Não foi possível excluir o usuário. Tente de novo.', response.status);
}
