import { resolveTenantBySubdomain } from '../../utils/resolveTenantBySubdomain.js';
import { logError } from '../../utils/logError.js';

/**
 * GET /public/:subdomain/hotel
 * Dados públicos do hotel para o cabeçalho da página de reservas.
 * Não expõe nada sensível — nome, subdomínio, % de sinal e os horários com a política de
 * entrada antecipada e saída tardia, que a Portaria MTur 28/2025 manda informar antes da
 * contratação (SPEC-12, CA-12.s).
 */
export default async function GetHotelController(request, response) {
    try {
        const { subdomain } = request.params;
        const { tenant, error } = await resolveTenantBySubdomain(subdomain);
        if (error) return response.status(error.status).json({ error: error.message });

        return response.status(200).json({
            name: tenant.name,
            subdomain: tenant.subdomain,
            deposit_percent: tenant.deposit_percent,
            check_in_time: tenant.check_in_time ?? null,
            check_out_time: tenant.check_out_time ?? null,
            off_hours_policy: tenant.off_hours_policy ?? null
        });
    } catch (error) {
        logError('GetHotelController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
