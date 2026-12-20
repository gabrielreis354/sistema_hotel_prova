/**
 * Provedores que o cofre aceita, com os ambientes e os campos de cada um (allowlist).
 * FNRH: HTTP Basic com usuário e chave, por hotel. Os ambientes são os do FNRH_PROVIDER, sem `off`.
 * O PIX por hotel entra aqui na T-12.8.
 */
const MAX_LENGTH = 500;
// Controle, formatação invisível (espaço de largura zero, comum ao colar) e substituto solto.
const INVALID_CHARS = /[\p{Cc}\p{Cf}\p{Cs}]/u;

const textError = (field, value) => {
    if (typeof value !== 'string' || value.trim() === '') return `${field} é obrigatório`;
    if (value.length > MAX_LENGTH) return `${field} deve ter até ${MAX_LENGTH} caracteres`;
    if (INVALID_CHARS.test(value)) return `${field} tem caractere inválido`;
    return null;
};

export const CREDENTIAL_PROVIDERS = Object.freeze({
    fnrh: {
        environments: ['simulator', 'homologation', 'production'],
        fields: {
            // No HTTP Basic, o primeiro ":" separa o usuário da chave.
            username: (value) => textError('username', value) ?? (value.includes(':') ? 'username não pode ter ":"' : null),
            api_key: (value) => textError('api_key', value),
        },
    },
});

export function isCredentialSlot(provider, environment) {
    return Object.hasOwn(CREDENTIAL_PROVIDERS, provider)
        && CREDENTIAL_PROVIDERS[provider].environments.includes(environment);
}

/** Lê do corpo só os campos do provedor. Devolve `{ secret }` ou `{ error }`, sem repetir o valor. */
export function parseCredential(provider, body) {
    const secret = {};
    for (const [field, check] of Object.entries(CREDENTIAL_PROVIDERS[provider].fields)) {
        const error = check(body[field]);
        if (error) return { error };
        secret[field] = body[field].trim();
    }
    return { secret };
}
