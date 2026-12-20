import TenantCredentialModel from '../../Models/TenantCredentialModel.js';
import { decryptSecret, encryptSecret } from '../../utils/credentialCipher.js';
import { CREDENTIAL_PROVIDERS } from './providers.js';

/**
 * Cofre de credenciais por hotel (SPEC-12, D-8). Única porta para a tabela tenant_credentials.
 * O segredo só sai por getCredential(), que é para os clientes HTTP dos provedores: nenhum
 * controller deve chamá-la.
 */
const slot = ({ tenantId, provider, environment }) => ({ tenant_id: tenantId, provider, environment });

const present = (provider, environment, row) => ({
    provider,
    environment,
    configured: Boolean(row),
    updated_at: row?.updated_at ?? null,
});

/** Todos os ambientes possíveis, com a situação de cada um. */
export async function listCredentials(tenantId) {
    const rows = await TenantCredentialModel.findAll({
        where: { tenant_id: tenantId },
        attributes: ['provider', 'environment', 'updated_at'],
    });
    return Object.entries(CREDENTIAL_PROVIDERS).flatMap(([provider, { environments }]) => (
        environments.map((environment) => present(
            provider,
            environment,
            rows.find((row) => row.provider === provider && row.environment === environment),
        ))
    ));
}

/** Grava ou substitui. ON CONFLICT: duas gravações simultâneas não duplicam nem dão erro. */
export async function saveCredential(context, secret) {
    const [row] = await TenantCredentialModel.upsert(
        { ...slot(context), secret: encryptSecret(secret, context) },
        { fields: ['secret', 'updated_at'], conflictFields: ['tenant_id', 'provider', 'environment'] },
    );
    return present(context.provider, context.environment, row);
}

/** Devolve `true` se havia credencial para apagar. */
export async function removeCredential(context) {
    return (await TenantCredentialModel.destroy({ where: slot(context) })) > 0;
}

/** O segredo aberto, ou `null` se o hotel não tem credencial neste ambiente. */
export async function getCredential(context) {
    const row = await TenantCredentialModel.findOne({ where: slot(context) });
    return row ? decryptSecret(row.secret, context) : null;
}
