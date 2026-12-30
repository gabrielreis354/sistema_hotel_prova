import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn() }));
vi.mock('../../lib/api.js', () => ({ api }));

import { HotelFieldError, findAddress, updateHotel } from './settingsApi.js';

const answer = (status: number, body?: unknown) => ({
  data: status < 300 ? body : undefined,
  error: status >= 300 ? body : undefined,
  response: { ok: status < 300, status },
});

beforeEach(() => vi.resetAllMocks());

describe('salvar o hotel', () => {
  it('422 dos horários aponta o campo da entrada, com o motivo do servidor', async () => {
    api.PUT.mockResolvedValue(answer(422, { code: 'HOTEL_TIMES_CLEANING_LIMIT', error: 'A entrada (16:00) fica…' }));
    const e = await updateHotel({}).catch((x) => x);
    expect(e).toBeInstanceOf(HotelFieldError);
    expect(e).toMatchObject({ field: 'check_in_time', message: 'A entrada (16:00) fica…' });
  });

  it('cidade de outro estado aponta a cidade; outro 400 não mostra o nome técnico do campo', async () => {
    api.PUT.mockResolvedValueOnce(answer(400, { error: 'city_ibge_code não é de um município do estado informado' }));
    await expect(updateHotel({})).rejects.toMatchObject({ field: 'city' });
    api.PUT.mockResolvedValueOnce(answer(400, { error: 'zip_code deve ser um CEP com 8 dígitos' }));
    await expect(updateHotel({})).rejects.toThrow(/^Algum dado não foi aceito/);
  });
});

describe('buscar o CEP', () => {
  it('manda só os números', async () => {
    api.GET.mockResolvedValue(answer(200, { city: 'Atibaia' }));
    await findAddress('12940-000');
    expect(api.GET).toHaveBeenCalledWith('/address/{cep}', { params: { path: { cep: '12940000' } } });
  });

  it('não achado e fora do ar têm mensagens diferentes, e as duas deixam digitar', async () => {
    api.GET.mockResolvedValueOnce(answer(404));
    await expect(findAddress('00000000')).rejects.toThrow('CEP não encontrado. Confira o número ou digite o endereço.');
    api.GET.mockResolvedValueOnce(answer(503));
    await expect(findAddress('12940000')).rejects.toThrow(/não respondeu\. Digite o endereço/);
  });
});
