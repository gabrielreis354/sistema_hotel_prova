import { QueryTypes } from 'sequelize';
import sequelize from '../../../database/connections/sequelize.js';
import TenantModel from '../../Models/TenantModel.js';
import { FNRH_STATUSES } from '../../utils/fnrhEnums.js';
import { listCredentials } from '../credentials/index.js';
import { activeFnrhEnvironment } from './index.js';
import { countStaleSubmissions } from './queue.js';

/**
 * Situação da FNRH do hotel, para o ADMIN (SPEC-12 §5.3 e CA-12.ap): ativação, ambiente do
 * servidor, se há credencial nele, as fichas por situação e as paradas há mais de 24 horas.
 * Só contagens: nenhum dado de hóspede sai daqui.
 */
export async function fnrhStatus(tenantId) {
    const environment = activeFnrhEnvironment();
    const [tenant, credentials, rows, stale] = await Promise.all([
        TenantModel.findByPk(tenantId, { attributes: ['fnrh_starts_at'] }),
        listCredentials(tenantId),
        sequelize.query(
            `SELECT status, count(*)::int AS total FROM fnrh_submissions
              WHERE tenant_id = :tenantId AND (CAST(:environment AS text) IS NULL OR environment = :environment)
              GROUP BY status`,
            { replacements: { tenantId, environment }, type: QueryTypes.SELECT },
        ),
        countStaleSubmissions({ tenantId }),
    ]);
    return {
        enabled: Boolean(tenant?.fnrh_starts_at),
        starts_at: tenant?.fnrh_starts_at ?? null,
        environment,
        credential_configured: environment
            ? credentials.some((c) => c.provider === 'fnrh' && c.environment === environment && c.configured)
            : false,
        submissions: Object.fromEntries(FNRH_STATUSES.map((s) => [s, rows.find((r) => r.status === s)?.total ?? 0])),
        stale,
    };
}
