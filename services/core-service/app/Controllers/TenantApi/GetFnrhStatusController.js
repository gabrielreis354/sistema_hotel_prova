import { fnrhStatus } from '../../services/fnrh/status.js';
import { logError } from '../../utils/logError.js';

/** GET /tenants/me/fnrh — ativação e situação das fichas do próprio hotel. Só ADMIN (SPEC-12, CA-12.ap). */
export default async function GetFnrhStatusController(request, response) {
    try {
        return response.status(200).json(await fnrhStatus(request.user.tenantId));
    } catch (error) {
        logError('GetFnrhStatusController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
