import type { components } from '@hotel/api-client';
import { api } from '../../lib/api.js';
import { ApiError } from '../../lib/http.js';
import type { CredentialValues } from './fnrhRules.js';

export type FnrhStatus = components['schemas']['FnrhStatus'];
export type FnrhEnvironment = NonNullable<FnrhStatus['environment']>;
export type Credential = components['schemas']['TenantCredential'];

export async function getFnrhStatus(): Promise<FnrhStatus> {
  const { data, response } = await api.GET('/tenants/me/fnrh');
  if (!response.ok || !data) throw new ApiError('Não foi possível carregar a situação da FNRH.', response.status);
  return data;
}

export async function listCredentials(): Promise<Credential[]> {
  const { data, response } = await api.GET('/tenants/me/credentials');
  if (!response.ok || !data) throw new ApiError('Não foi possível carregar a credencial.', response.status);
  return data;
}

export async function setFnrhActivation(body: { enabled: boolean; starts_at?: string }): Promise<FnrhStatus> {
  const { data, response } = await api.PUT('/tenants/me/fnrh', { body });
  if (response.ok && data) return data;
  if (response.status === 400) throw new ApiError('Data de início inválida. Confira o dia e a hora.', 400);
  throw new ApiError(`Não foi possível ${body.enabled ? 'ligar' : 'desligar'} o envio. Tente de novo.`, response.status);
}

const slot = (environment: FnrhEnvironment) => ({ path: { provider: 'fnrh' as const, environment } });

/** Nenhuma mensagem repete o que foi digitado: usuário e chave são segredo. */
export async function saveCredential(environment: FnrhEnvironment, body: CredentialValues): Promise<void> {
  const { response } = await api.PUT('/tenants/me/credentials/{provider}/{environment}', { params: slot(environment), body });
  if (response.ok) return;
  if (response.status === 503) {
    throw new ApiError('O servidor ainda não está preparado para guardar credenciais. Fale com o suporte do sistema.', 503);
  }
  if (response.status === 400) throw new ApiError('A credencial não foi aceita. Confira o usuário e a chave.', 400);
  throw new ApiError('Não foi possível gravar a credencial. Tente de novo.', response.status);
}

export async function removeCredential(environment: FnrhEnvironment): Promise<void> {
  const { response } = await api.DELETE('/tenants/me/credentials/{provider}/{environment}', { params: slot(environment) });
  // 404: outra pessoa já removeu. O resultado é o que se queria.
  if (response.ok || response.status === 404) return;
  throw new ApiError('Não foi possível remover a credencial. Tente de novo.', response.status);
}
