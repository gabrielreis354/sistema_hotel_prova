import { cadasturStatus } from './cadasturStatus.js';
import { todayInHotel } from './hotelTimezone.js';
import { isIsoDate } from './isIsoDate.js';

/**
 * Dados do hotel que as obrigações legais pedem (RF-054): identificação fiscal, endereço,
 * Cadastur e horários. Cada campo tem um `normalize`, que devolve o valor a gravar ou
 * `undefined` quando o valor é inválido. Todos são opcionais: vazio apaga.
 */
const UFS = new Set([
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
    'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

const text = { hint: 'deve ser texto', normalize: (value) => value };
const matching = (regex, hint) => ({ hint, normalize: (value) => (regex.test(value) ? value : undefined) });
const time = matching(/^([01]\d|2[0-3]):[0-5]\d$/, 'deve estar no formato HH:MM, de 00:00 a 23:59');

export const HOTEL_PROFILE_FIELDS = Object.freeze({
    legal_name: text,
    municipal_registration: text,
    zip_code: {
        hint: 'deve ser um CEP com 8 dígitos',
        normalize: (value) => (/^\d{5}-?\d{3}$/.test(value) ? value.replace('-', '') : undefined),
    },
    street: text,
    street_number: text,
    address_complement: text,
    neighborhood: text,
    city: text,
    state: {
        hint: 'deve ser a sigla de um estado',
        normalize: (value) => (UFS.has(value.toUpperCase()) ? value.toUpperCase() : undefined),
    },
    city_ibge_code: matching(/^\d{7}$/, 'deve ser o código IBGE do município, com 7 dígitos'),
    cadastur_number: text,
    cadastur_expires_at: {
        hint: 'deve ser uma data no formato AAAA-MM-DD',
        normalize: (value) => (isIsoDate(value) ? value : undefined),
    },
    check_in_time: time,
    check_out_time: time,
});

/**
 * Lê do corpo só os campos enviados (update parcial).
 * Devolve `{ values }` para gravar ou `{ error }` com o primeiro campo inválido.
 */
export function parseHotelProfile(body) {
    const values = {};
    for (const [field, { hint, normalize }] of Object.entries(HOTEL_PROFILE_FIELDS)) {
        const raw = body[field];
        if (raw === undefined) continue;
        if (raw === null) {
            values[field] = null;
            continue;
        }
        if (typeof raw !== 'string') return { error: `${field} ${hint}` };
        const trimmed = raw.trim();
        const normalized = trimmed === '' ? null : normalize(trimmed);
        if (normalized === undefined) return { error: `${field} ${hint}` };
        values[field] = normalized;
    }
    return { values };
}

/** Resposta de GET e PUT /tenants/me. Allowlist: coluna nova não vai para a API sozinha. */
export function presentTenant(tenant) {
    const profile = Object.fromEntries(
        Object.keys(HOTEL_PROFILE_FIELDS).map((field) => [field, tenant[field] ?? null])
    );
    return {
        id: tenant.id,
        name: tenant.name,
        subdomain: tenant.subdomain,
        legal_id: tenant.legal_id,
        status: tenant.status,
        booking_enabled: tenant.booking_enabled,
        deposit_percent: tenant.deposit_percent,
        ...profile,
        cadastur_status: cadasturStatus(tenant.cadastur_number, tenant.cadastur_expires_at, todayInHotel()),
    };
}
