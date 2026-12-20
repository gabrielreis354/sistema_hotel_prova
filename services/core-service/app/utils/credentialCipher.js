import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cifra das credenciais de terceiros (SPEC-12 §5.3, CA-12.a): AES-256-GCM com a CREDENTIALS_KEY.
 *
 * O contexto (hotel, provedor e ambiente) entra como dado autenticado: uma linha copiada para
 * outro hotel ou para outro ambiente não abre. Formato gravado: `v1.<iv>.<etiqueta>.<cifra>`, em
 * base64url. O `v1` deixa espaço para trocar o formato sem adivinhar o que está no banco.
 *
 * Nenhuma mensagem daqui traz a chave ou o segredo: elas chegam ao log.
 */
const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Cofre sem chave, ou credencial que esta chave não abre: configuração do servidor, não do hotel. */
export class CredentialVaultError extends Error {
    constructor(message) {
        super(message);
        this.name = 'CredentialVaultError';
    }
}

function readKey() {
    const value = (process.env.CREDENTIALS_KEY || '').trim();
    if (!value) return null;
    if (!/^[0-9a-f]{64}$/i.test(value)) {
        throw new CredentialVaultError('CREDENTIALS_KEY inválida: use 64 caracteres hexadecimais (openssl rand -hex 32)');
    }
    return Buffer.from(value, 'hex');
}

function requireKey() {
    const key = readKey();
    if (!key) throw new CredentialVaultError('CREDENTIALS_KEY não configurada');
    return key;
}

/** Para a subida do servidor: a ausência é aceita (só o cofre para); malformada, lança. */
export function assertCredentialsKey() {
    readKey();
}

const contextData = ({ tenantId, provider, environment }) => Buffer.from(JSON.stringify([tenantId, provider, environment]));

export function encryptSecret(secret, context) {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, requireKey(), iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(contextData(context));
    const data = Buffer.concat([cipher.update(JSON.stringify(secret), 'utf8'), cipher.final()]);
    return [VERSION, ...[iv, cipher.getAuthTag(), data].map((part) => part.toString('base64url'))].join('.');
}

export function decryptSecret(sealed, context) {
    const key = requireKey();
    try {
        const [version, ...parts] = sealed.split('.');
        if (version !== VERSION) throw new Error('versão desconhecida');
        const [iv, tag, data] = parts.map((part) => Buffer.from(part, 'base64url'));
        // authTagLength fixo: sem ele, o Node aceitaria uma etiqueta encurtada, mais fácil de forjar.
        const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
        decipher.setAAD(contextData(context));
        decipher.setAuthTag(tag);
        return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
    } catch {
        throw new CredentialVaultError('Não foi possível abrir a credencial: chave trocada ou registro adulterado');
    }
}
