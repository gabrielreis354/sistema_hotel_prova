import TenantModel from '../../Models/TenantModel.js';
import { fnrhStatus } from '../../services/fnrh/status.js';
import { logError } from '../../utils/logError.js';

const ISO_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/** Data e hora com fuso, e dia que existe: o `Date.parse` aceita 30/02 e passa para março. */
function isValidStart(value) {
    const match = typeof value === 'string' ? ISO_DATE_TIME.exec(value) : null;
    if (!match) return false;
    const [, year, month, day] = match.map(Number);
    const calendar = new Date(Date.UTC(year, month - 1, day));
    return calendar.getUTCMonth() === month - 1 && calendar.getUTCDate() === day && !Number.isNaN(Date.parse(value));
}

/**
 * PUT /tenants/me/fnrh — o ADMIN liga ou desliga o envio à FNRH do próprio hotel (SPEC-12 §5.3).
 *
 * Body: `{ enabled: true, starts_at?: "2027-01-10T08:00:00-03:00" }` ou `{ enabled: false }`.
 * Só entram na fila os check-ins feitos a partir de `starts_at` (padrão: agora). Ativar não envia
 * check-ins anteriores, e ligar de novo sem `starts_at` mantém a data que já valia (CA-12.al).
 * O fuso é obrigatório em `starts_at`: sem ele, a hora seria lida no fuso do servidor.
 */
export default async function UpdateFnrhActivationController(request, response) {
    try {
        const { enabled, starts_at: startsAt } = request.body ?? {};
        if (typeof enabled !== 'boolean') {
            return response.status(400).json({ error: 'enabled deve ser booleano' });
        }
        if (startsAt !== undefined && (!enabled || !isValidStart(startsAt))) {
            return response.status(400).json({ error: enabled
                ? 'starts_at deve ser data e hora ISO 8601 com fuso (ex.: 2027-01-10T08:00:00-03:00)'
                : 'starts_at só vale com enabled: true' });
        }

        const tenant = await TenantModel.findByPk(request.user.tenantId);
        if (!tenant) return response.status(404).json({ error: 'Hotel não encontrado' });

        let next = null;
        if (enabled) next = startsAt !== undefined ? new Date(startsAt) : (tenant.fnrh_starts_at ?? new Date());
        await tenant.update({ fnrh_starts_at: next });

        return response.status(200).json(await fnrhStatus(tenant.id));
    } catch (error) {
        logError('UpdateFnrhActivationController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
