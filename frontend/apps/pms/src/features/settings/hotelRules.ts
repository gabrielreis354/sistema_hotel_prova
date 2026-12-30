import { z } from 'zod';
import { DEFAULT_CHECK_OUT_TIME, formatCnpj, isValidCnpj } from '@hotel/domain';
import type { Tenant } from '../tenant/index.js';
import type { Address, HotelUpdate } from './settingsApi.js';

/** Siglas dos estados, na ordem da lista de escolha. */
export const STATES = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR',
  'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
] as const;

const MAX_TEXT = 200;
export const POLICY_MAX = 500;
const MAX_CLEANING_MINUTES = 180;

const text = z.string().trim().max(MAX_TEXT, `Até ${MAX_TEXT} caracteres`);
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Mesma regra do backend (hotelSchedule.js): entrada no máximo 3 horas depois da saída, ou das 12:00 sem ela. */
export function cleaningGapMessage(checkIn: string, checkOut: string): string | null {
  if (!checkIn || minutes(checkIn) - minutes(checkOut || DEFAULT_CHECK_OUT_TIME) <= MAX_CLEANING_MINUTES) return null;
  const base = checkOut ? '' : `Sem horário de saída, vale ${DEFAULT_CHECK_OUT_TIME}. `;
  return base + 'A entrada pode ficar no máximo 3 horas depois da saída. A Portaria MTur 28/2025 limita a limpeza a 3 horas da diária.';
}

const fields = z.object({
  name: text.min(1, 'Informe o nome do hotel'),
  legal_name: text,
  legal_id: z.string().trim(),
  municipal_registration: text,
  zip_code: z.string().trim().refine((v) => v === '' || /^\d{5}-?\d{3}$/.test(v), 'Digite o CEP com 8 números'),
  street: text,
  street_number: text,
  address_complement: text,
  neighborhood: text,
  city: text,
  state: z.string(),
  city_ibge_code: z.string(),
  cadastur_number: text,
  // O campo de data aceita ano com 5 ou 6 dígitos, que a API recusa sem dizer o campo.
  cadastur_expires_at: z.string().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data inválida. Confira o ano'),
  check_in_time: z.string(),
  check_out_time: z.string(),
  off_hours_policy: z.string().trim().max(POLICY_MAX, `Até ${POLICY_MAX} caracteres`),
  booking_enabled: z.enum(['true', 'false']),
  deposit_percent: z
    .string()
    .trim()
    .refine((v) => /^\d{1,3}$/.test(v) && Number(v) <= 100, 'Digite um número inteiro de 0 a 100'),
});

export type HotelValues = z.infer<typeof fields>;

/**
 * CNPJ e horários só são conferidos quando mudam: um valor antigo fora da regra não pode impedir o
 * administrador de corrigir o endereço. O backend segue o mesmo critério nos horários.
 */
export function hotelSchema(saved: Pick<HotelValues, 'legal_id' | 'check_in_time' | 'check_out_time'>) {
  return fields.superRefine((v, ctx) => {
    if (v.legal_id !== '' && v.legal_id !== saved.legal_id.trim() && !isValidCnpj(v.legal_id)) {
      ctx.addIssue({ code: 'custom', path: ['legal_id'], message: 'CNPJ inválido. Confira os números' });
    }
    const timesChanged = v.check_in_time !== saved.check_in_time || v.check_out_time !== saved.check_out_time;
    const gap = timesChanged ? cleaningGapMessage(v.check_in_time, v.check_out_time) : null;
    if (gap) ctx.addIssue({ code: 'custom', path: ['check_in_time'], message: gap });
  });
}

/** Do hotel gravado para os campos: nulo vira vazio. */
export function toHotelValues(t: Tenant): HotelValues {
  return {
    name: t.name ?? '',
    legal_name: t.legal_name ?? '',
    legal_id: t.legal_id ?? '',
    municipal_registration: t.municipal_registration ?? '',
    zip_code: (t.zip_code ?? '').replace(/^(\d{5})(\d{3})$/, '$1-$2'),
    street: t.street ?? '',
    street_number: t.street_number ?? '',
    address_complement: t.address_complement ?? '',
    neighborhood: t.neighborhood ?? '',
    city: t.city ?? '',
    state: t.state ?? '',
    city_ibge_code: t.city_ibge_code ?? '',
    cadastur_number: t.cadastur_number ?? '',
    cadastur_expires_at: t.cadastur_expires_at ?? '',
    check_in_time: t.check_in_time ?? '',
    check_out_time: t.check_out_time ?? '',
    off_hours_policy: t.off_hours_policy ?? '',
    booking_enabled: t.booking_enabled ? 'true' : 'false',
    deposit_percent: String(t.deposit_percent ?? 0),
  };
}

/**
 * Só o que mudou vai no PUT: outra pessoa pode ter alterado outro campo com o formulário aberto. Vazio apaga
 * na API. O percentual vai como número, porque texto passa na validação dela e quebra no banco.
 */
export function changedHotelFields(original: HotelValues, values: HotelValues): HotelUpdate {
  const changes: Record<string, string | number | boolean> = {};
  for (const key of Object.keys(original) as (keyof HotelValues)[]) {
    if (values[key] === original[key]) continue;
    if (key === 'booking_enabled') changes[key] = values[key] === 'true';
    else if (key === 'deposit_percent') changes[key] = Number(values[key]);
    else if (key === 'legal_id') changes[key] = formatCnpj(values[key]);
    else changes[key] = values[key];
  }
  // Cidade nova sem código: a API apaga o antigo sozinha. Cidade nova com o MESMO código (volta ao CEP
  // gravado depois de editar) precisa mandá-lo, senão ela apaga um código que vale.
  if (('city' in changes || 'state' in changes) && values.city_ibge_code) changes.city_ibge_code = values.city_ibge_code;
  return changes as HotelUpdate;
}

/**
 * O que o CEP preenche. Cidade de CEP único não traz rua nem bairro: na mesma cidade, fica o que estava
 * digitado; em outra, são apagados com o número e o complemento, porque eram do endereço antigo.
 */
export function addressValues(a: Address, currentCity: string): Partial<HotelValues> {
  const found: Partial<HotelValues> = {
    street: a.street,
    neighborhood: a.neighborhood,
    city: a.city,
    state: a.state,
  };
  const filled = Object.fromEntries(Object.entries(found).filter(([, v]) => v)) as Partial<HotelValues>;
  const moved = Boolean(a.city) && a.city !== currentCity.trim();
  return { ...(moved ? { street: '', street_number: '', address_complement: '', neighborhood: '' } : {}), ...filled, city_ibge_code: a.city_ibge_code ?? '' };
}

type KnownCity = Pick<HotelValues, 'city' | 'state' | 'city_ibge_code'>;

/** O código do município só vale para a cidade de onde ele veio: digitou outra, some; voltou, volta. */
export function cityCodeFor(known: KnownCity, city: string, state: string): string {
  return city.trim() === known.city.trim() && state === known.state ? known.city_ibge_code : '';
}

export type CadasturStatus = NonNullable<Tenant['cadastur_status']>;

/** Aviso do Cadastur (RF-061, CA-12.r). `null` quando está em dia. Nunca bloqueia a operação. */
export function cadasturNotice(status: CadasturStatus | undefined): string | null {
  switch (status) {
    case 'EXPIRED':
      return 'O Cadastur venceu. Renove no portal do Ministério do Turismo e atualize a validade aqui. O hotel continua operando normalmente.';
    case 'EXPIRING':
      return 'O Cadastur vence em até 30 dias. Renove no portal do Ministério do Turismo e atualize a validade aqui.';
    case 'MISSING':
      return 'Informe o número e a validade do Cadastur. Ele é exigido para enviar as fichas dos hóspedes ao Ministério do Turismo.';
    default:
      return null;
  }
}
