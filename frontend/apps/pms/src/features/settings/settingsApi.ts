import type { components, paths } from '@hotel/api-client';
import { api } from '../../lib/api.js';
import { ApiError } from '../../lib/http.js';
import type { Tenant } from '../tenant/index.js';

export type Address = components['schemas']['Address'];
export type HotelUpdate = paths['/tenants/me']['put']['requestBody']['content']['application/json'];

/** Recusa que tem campo certo para aparecer: o formulário mostra nele, e não no rodapé. */
export class HotelFieldError extends ApiError {
  constructor(
    message: string,
    status: number,
    readonly field: 'check_in_time' | 'city',
  ) {
    super(message, status);
  }
}

export async function updateHotel(changes: HotelUpdate): Promise<Tenant> {
  const { data, error, response } = await api.PUT('/tenants/me', { body: changes });
  if (response.ok && data) return data;
  const { code, error: reason } = (error ?? {}) as { code?: string; error?: string };
  if (code === 'HOTEL_TIMES_CLEANING_LIMIT') {
    throw new HotelFieldError(reason ?? 'A entrada pode ficar no máximo 3 horas depois da saída.', 422, 'check_in_time');
  }
  if (response.status === 400 && reason?.startsWith('city_ibge_code')) {
    throw new HotelFieldError('A cidade não é do estado escolhido. Busque pelo CEP ou corrija o estado.', 400, 'city');
  }
  // O motivo do 400 vem com o nome técnico do campo, que não ajuda quem está na tela.
  if (response.status === 400) throw new ApiError('Algum dado não foi aceito. Confira os campos e salve de novo.', 400);
  if (response.status === 403) throw new ApiError('Só o administrador altera os dados do hotel.', 403);
  throw new ApiError('Não foi possível salvar os dados do hotel. Tente de novo.', response.status);
}

export async function findAddress(cep: string): Promise<Address> {
  const { data, response } = await api.GET('/address/{cep}', { params: { path: { cep: cep.replace(/\D/g, '') } } });
  if (response.ok && data) return data;
  if (response.status === 404 || response.status === 400) {
    throw new ApiError('CEP não encontrado. Confira o número ou digite o endereço.', response.status);
  }
  throw new ApiError('A busca de CEP não respondeu. Digite o endereço ou tente de novo.', response.status);
}
