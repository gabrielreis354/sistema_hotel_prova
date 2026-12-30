import { cadasturStatus } from './cadasturStatus.js';
import { todayInHotel } from './hotelTimezone.js';
import { isIsoDate } from './isIsoDate.js';

/**
 * Dados do hotel que as obrigações legais pedem (RF-054): identificação fiscal, endereço,
 * Cadastur e horários. Cada campo tem um `normalize`, que devolve o valor a gravar ou
 * `undefined` quando o valor é inválido. Todos são opcionais: vazio apaga.
 */
// Sigla do estado → os 2 primeiros dígitos do código IBGE dos municípios dele.
const IBGE_PREFIX_BY_STATE = Object.freeze({
    RO: '11', AC: '12', AM: '13', RR: '14', PA: '15', AP: '16', TO: '17',
    MA: '21', PI: '22', CE: '23', RN: '24', PB: '25', PE: '26', AL: '27', SE: '28', BA: '29',
    MG: '31', ES: '32', RJ: '33', SP: '35', PR: '41', SC: '42', RS: '43',
    MS: '50', MT: '51', GO: '52', DF: '53',
});

// A linha do hotel é lida em toda requisição autenticada: texto sem limite pesaria em todas.
const MAX_TEXT_LENGTH = 200;
const text = {
    hint: `deve ser texto de até ${MAX_TEXT_LENGTH} caracteres`,
    // O Postgres não guarda o caractere nulo.
    normalize: (value) => (value.length <= MAX_TEXT_LENGTH && !value.includes('\0') ? value : undefined),
};
// A política de entrada antecipada e saída tardia é um parágrafo curto, não um campo de nome.
const POLICY_MAX_LENGTH = 500;
const policy = {
    hint: `deve ser texto de até ${POLICY_MAX_LENGTH} caracteres`,
    normalize: (value) => (value.length <= POLICY_MAX_LENGTH && !value.includes('\0') ? value : undefined),
};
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
        normalize: (value) => (Object.hasOwn(IBGE_PREFIX_BY_STATE, value.toUpperCase()) ? value.toUpperCase() : undefined),
    },
    city_ibge_code: matching(/^\d{7}$/, 'deve ser o código IBGE do município, com 7 dígitos'),
    cadastur_number: text,
    cadastur_expires_at: {
        hint: 'deve ser uma data no formato AAAA-MM-DD',
        normalize: (value) => (isIsoDate(value) ? value : undefined),
    },
    check_in_time: time,
    check_out_time: time,
    // Regra e valores de entrada antecipada e saída tardia, mostrados na página pública. A
    // Portaria MTur 28/2025 só permite cobrar o que foi informado antes ao hóspede (T-12.2).
    off_hours_policy: policy,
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

/**
 * O código IBGE precisa ser do município gravado: é ele que a FNRH recebe. Mudar cidade ou estado
 * sem mandar o código apaga o antigo, e código de outro estado é recusado.
 * Recebe o hotel atual e os valores de parseHotelProfile; devolve `{ values }` ou `{ error }`.
 */
export function reconcileCityCode(tenant, values) {
    const changed = (field) => values[field] !== undefined && values[field] !== (tenant[field] ?? null);
    const result = { ...values };
    if (values.city_ibge_code === undefined && (changed('city') || changed('state'))) {
        result.city_ibge_code = null;
    }
    const { state, city_ibge_code: code } = { state: tenant.state, city_ibge_code: tenant.city_ibge_code, ...result };
    if (state && code && !code.startsWith(IBGE_PREFIX_BY_STATE[state])) {
        return { error: 'city_ibge_code não é de um município do estado informado' };
    }
    return { values: result };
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
