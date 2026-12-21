import TenantModel from '../../Models/TenantModel.js';
import { parseHotelProfile, presentTenant, reconcileCityCode } from '../../utils/hotelProfile.js';
import { logError } from '../../utils/logError.js';
import { cleaningGapError } from '../../utils/hotelSchedule.js';

/**
 * PUT /tenants/me
 * Atualiza a configuração do próprio hotel (somente ADMIN).
 *
 * Campos editáveis: name, legal_id, booking_enabled, deposit_percent e os dados do hotel
 * listados em HOTEL_PROFILE_FIELDS (RF-054).
 * NÃO editáveis aqui: subdomain (identidade — quebraria URLs públicas) e
 * status (nível de sistema/billing).
 */
export default async function UpdateTenantController(request, response) {
    try {
        const tenantId = request.user.tenantId;
        const { name, legal_id, booking_enabled, deposit_percent } = request.body;

        const tenant = await TenantModel.findByPk(tenantId);
        if (!tenant) return response.status(404).json({ error: 'Hotel não encontrado' });

        // Validações apenas dos campos enviados (update parcial).
        if (name !== undefined && (typeof name !== 'string' || name.trim() === '')) {
            return response.status(400).json({ error: 'name não pode ser vazio' });
        }
        if (booking_enabled !== undefined && typeof booking_enabled !== 'boolean') {
            return response.status(400).json({ error: 'booking_enabled deve ser booleano' });
        }
        if (deposit_percent !== undefined) {
            const n = Number(deposit_percent);
            if (!Number.isInteger(n) || n < 0 || n > 100) {
                return response.status(400).json({ error: 'deposit_percent deve ser inteiro entre 0 e 100' });
            }
        }

        const profile = parseHotelProfile(request.body);
        if (profile.error) return response.status(400).json({ error: profile.error });
        const reconciled = reconcileCityCode(tenant, profile.values);
        if (reconciled.error) return response.status(400).json({ error: reconciled.error });
        // O par vale junto: o horário que não veio no corpo é o que já está gravado. Só confere
        // quando algum horário vem no corpo: um par antigo fora da regra não trava a troca do
        // endereço (🟡-4 do qa-redteam de 21/12).
        if (reconciled.values.check_in_time !== undefined || reconciled.values.check_out_time !== undefined) {
            const times = { check_in_time: tenant.check_in_time, check_out_time: tenant.check_out_time, ...reconciled.values };
            const gap = cleaningGapError(times.check_in_time, times.check_out_time);
            if (gap) return response.status(422).json(gap);
        }

        if (name !== undefined)            tenant.name = name.trim();
        if (legal_id !== undefined)        tenant.legal_id = legal_id;
        if (booking_enabled !== undefined) tenant.booking_enabled = booking_enabled;
        if (deposit_percent !== undefined) tenant.deposit_percent = deposit_percent;
        tenant.set(reconciled.values);

        await tenant.save();

        return response.status(200).json(presentTenant(tenant));
    } catch (error) {
        logError('UpdateTenantController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
