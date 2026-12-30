import { describe, expect, it } from 'vitest';
import type { Tenant } from '../tenant/index.js';
import { addressValues, cadasturNotice, changedHotelFields, cityCodeFor, cleaningGapMessage, hotelSchema, toHotelValues } from './hotelRules.js';

const TENANT: Tenant = {
  id: 't1', name: 'Hotel Aurora', legal_id: '00.000.000/0001-01', booking_enabled: true, deposit_percent: 30,
  zip_code: '12940000', city: 'Atibaia', state: 'SP', city_ibge_code: '3504107', check_in_time: null, check_out_time: null,
};
const base = toHotelValues(TENANT);
const errorsOf = (over: object, saved = base) => {
  const r = hotelSchema(saved).safeParse({ ...base, ...over });
  return r.success ? {} : r.error.flatten().fieldErrors as Record<string, string[]>;
};

describe('formulário do hotel (T-05.8)', () => {
  it('nulo vira vazio, e o CEP aparece com hífen', () => {
    expect(base).toMatchObject({ zip_code: '12940-000', legal_name: '', check_in_time: '', booking_enabled: 'true', deposit_percent: '30' });
  });

  it('CNPJ antigo inválido não trava o resto; CNPJ novo precisa ser válido', () => {
    expect(errorsOf({ city: 'Bragança Paulista' })).toEqual({});
    expect(errorsOf({ legal_id: '11.222.333/0001-82' })).toHaveProperty('legal_id');
    expect(errorsOf({ legal_id: '11222333000181' })).toEqual({});
    expect(errorsOf({ legal_id: '' })).toEqual({});
  });

  it.each(['', '-1', '101', '30.5', 'abc'])('percentual do sinal "%s" é recusado na tela (a API responde 500 no vazio)', (deposit_percent) => {
    expect(errorsOf({ deposit_percent })).toHaveProperty('deposit_percent');
  });

  it('entrada até 3 horas depois da saída vale; mais do que isso mostra o motivo no campo da entrada', () => {
    expect(cleaningGapMessage('15:00', '12:00')).toBeNull();
    expect(cleaningGapMessage('15:01', '12:00')).toContain('3 horas');
    expect(cleaningGapMessage('11:00', '12:00')).toBeNull();
    // Sem saída cadastrada vale 12:00 (decisão de 29/12). Sem entrada não há o que conferir.
    expect(cleaningGapMessage('15:00', '')).toBeNull();
    expect(cleaningGapMessage('22:00', '')).toContain('vale 12:00');
    expect(cleaningGapMessage('', '10:00')).toBeNull();
    expect(errorsOf({ check_in_time: '16:00', check_out_time: '12:00' })).toHaveProperty('check_in_time');
  });

  it('validade do Cadastur com ano de 5 dígitos é recusada no campo', () => {
    expect(errorsOf({ cadastur_expires_at: '20270-01-01' })).toHaveProperty('cadastur_expires_at');
    expect(errorsOf({ cadastur_expires_at: '' })).toEqual({});
  });

  it('par antigo fora da regra não trava o resto do formulário, mas mexer nele confere', () => {
    const antigo = { ...base, check_in_time: '16:00', check_out_time: '11:00' };
    expect(errorsOf({ ...antigo, street: 'Rua Nova' }, antigo)).toEqual({});
    expect(errorsOf({ ...antigo, check_in_time: '15:00' }, antigo)).toHaveProperty('check_in_time');
  });

  it('o código do município acompanha a cidade: digitou outra, some; voltou, volta', () => {
    const known = { city: 'Atibaia', state: 'SP', city_ibge_code: '3504107' };
    expect(cityCodeFor(known, 'Atibai', 'SP')).toBe('');
    expect(cityCodeFor(known, 'Atibaia', 'MG')).toBe('');
    expect(cityCodeFor(known, 'Atibaia ', 'SP')).toBe('3504107');
  });

  it('envia só o que mudou, com os tipos que a API espera', () => {
    expect(changedHotelFields(base, base)).toEqual({});
    expect(changedHotelFields(base, { ...base, deposit_percent: '0', booking_enabled: 'false', legal_id: '11222333000181' })).toEqual({
      deposit_percent: 0, booking_enabled: false, legal_id: '11.222.333/0001-81',
    });
  });

  it('cidade nova sem código não manda código; com o mesmo código, manda para a API não apagar', () => {
    expect(changedHotelFields(base, { ...base, city: 'Atibaia SP', city_ibge_code: '3504107' })).toEqual({ city: 'Atibaia SP', city_ibge_code: '3504107' });
    expect(changedHotelFields(base, { ...base, city: 'Jarinu', city_ibge_code: '' })).toEqual({ city: 'Jarinu', city_ibge_code: '' });
  });

  it('cidade de CEP único: mantém a rua na mesma cidade e apaga a antiga quando a cidade muda', () => {
    expect(addressValues({ street: '', neighborhood: '', city: 'Jarinu', state: 'SP', city_ibge_code: '3525201' }, 'Jarinu')).toEqual({
      city: 'Jarinu', state: 'SP', city_ibge_code: '3525201',
    });
    expect(addressValues({ city: 'Jarinu', state: 'SP', city_ibge_code: null }, 'Atibaia')).toEqual({
      street: '', street_number: '', address_complement: '', neighborhood: '', city: 'Jarinu', state: 'SP', city_ibge_code: '',
    });
  });

  it('Cadastur: avisa quando falta, vai vencer ou venceu; em dia não diz nada', () => {
    expect(cadasturNotice('VALID')).toBeNull();
    expect(cadasturNotice(undefined)).toBeNull();
    expect(cadasturNotice('EXPIRING')).toContain('30 dias');
    expect(cadasturNotice('EXPIRED')).toContain('venceu');
    expect(cadasturNotice('MISSING')).toContain('Informe');
  });
});
