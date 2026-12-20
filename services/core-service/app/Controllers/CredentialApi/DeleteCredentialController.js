import { removeCredential } from '../../services/credentials/index.js';
import { isCredentialSlot } from '../../services/credentials/providers.js';
import { logError } from '../../utils/logError.js';

/** DELETE /tenants/me/credentials/:provider/:environment — apaga de vez. Só ADMIN. */
export default async function DeleteCredentialController(request, response) {
    try {
        const { provider, environment } = request.params;
        if (!isCredentialSlot(provider, environment)) {
            return response.status(404).json({ error: 'Provedor ou ambiente não encontrado' });
        }

        const removed = await removeCredential({ tenantId: request.user.tenantId, provider, environment });
        if (!removed) return response.status(404).json({ error: 'Credencial não configurada' });
        return response.status(204).send();
    } catch (error) {
        logError('DeleteCredentialController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
