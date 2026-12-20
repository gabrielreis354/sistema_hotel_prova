import { listCredentials } from '../../services/credentials/index.js';
import { logError } from '../../utils/logError.js';

/** GET /tenants/me/credentials — o que está configurado, nunca o segredo (CA-12.a). Só ADMIN. */
export default async function ListCredentialController(request, response) {
    try {
        return response.status(200).json(await listCredentials(request.user.tenantId));
    } catch (error) {
        logError('ListCredentialController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
