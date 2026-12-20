import { saveCredential } from '../../services/credentials/index.js';
import { resumeBlockedTenant } from '../../services/fnrh/queue.js';
import { isCredentialSlot, parseCredential } from '../../services/credentials/providers.js';
import { CredentialVaultError } from '../../utils/credentialCipher.js';
import { logError } from '../../utils/logError.js';

/** PUT /tenants/me/credentials/:provider/:environment — grava ou substitui. Só ADMIN (CA-12.a). */
export default async function SaveCredentialController(request, response) {
    try {
        const { provider, environment } = request.params;
        if (!isCredentialSlot(provider, environment)) {
            return response.status(404).json({ error: 'Provedor ou ambiente não encontrado' });
        }

        const { secret, error } = parseCredential(provider, request.body);
        if (error) return response.status(400).json({ error });

        const context = { tenantId: request.user.tenantId, provider, environment };
        const saved = await saveCredential(context, secret);
        // Credencial nova retoma os envios suspensos do hotel naquele ambiente (SPEC-12, CA-12.j).
        if (provider === 'fnrh') await resumeBlockedTenant({ tenantId: context.tenantId, environment });
        return response.status(200).json(saved);
    } catch (error) {
        logError('SaveCredentialController', error);
        if (error instanceof CredentialVaultError) {
            return response.status(503).json({ error: 'Cofre de credenciais indisponível. Avise o suporte.' });
        }
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
