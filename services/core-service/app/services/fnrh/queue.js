import { QueryTypes } from 'sequelize';
import sequelize from '../../../database/connections/sequelize.js';
import FnrhStayModel from '../../Models/FnrhStayModel.js';
import FnrhSubmissionModel from '../../Models/FnrhSubmissionModel.js';
import GuestModel from '../../Models/GuestModel.js';
import TenantModel from '../../Models/TenantModel.js';
import UserModel from '../../Models/UserModel.js';
import { FNRH_SEND_DELAY_MS, FNRH_STALE_AFTER_MS } from '../../utils/fnrhEnums.js';
import { activeFnrhEnvironment } from './index.js';
import { missingData } from './payload.js';

/**
 * Entrada e saída da fila da FNRH (SPEC-12 §5.1 a §5.4). Quem envia é o ./worker.js; daqui só
 * saem gravações no banco, sempre dentro da transação de quem chama.
 */

/** O hotel tem a FNRH ativada para um check-in feito em `at`? */
const activatedAt = (tenant, at) => Boolean(tenant?.fnrh_starts_at) && new Date(tenant.fnrh_starts_at) <= at;

/**
 * Check-in: cria a estadia e a ficha do titular, na mesma transação do check-in (CA-12.f).
 * Não faz nada com a FNRH desligada no servidor ou no hotel, nem para check-in anterior à
 * ativação (CA-12.al). A primeira tentativa espera 15 minutos (D-12).
 */
export async function enqueueCheckIn(reservation, { tenantId, userId, transaction, at = new Date(), env = process.env }) {
    const environment = activeFnrhEnvironment(env);
    if (!environment) return null;
    const tenant = await TenantModel.findByPk(tenantId, { attributes: ['id', 'fnrh_starts_at'], transaction });
    if (!activatedAt(tenant, at)) return null;

    // paranoid: false — o JWT de um usuário excluído ainda vale até expirar, e o check-in com a FNRH
    // ligada não pode responder diferente do check-in com ela desligada (🟡-6 do qa-redteam).
    const [guest, requester] = await Promise.all([
        GuestModel.findOne({ where: { id: reservation.guest_id, tenant_id: tenantId }, attributes: ['id', 'cpf'], paranoid: false, transaction }),
        UserModel.findOne({ where: { id: userId, tenant_id: tenantId }, attributes: ['id', 'cpf'], paranoid: false, transaction }),
    ]);
    if (!guest || !requester) throw new Error('Check-in sem hóspede ou usuário do hotel: a ficha da FNRH não pode nascer');

    const stay = await FnrhStayModel.create({
        tenant_id: tenantId,
        reservation_id: reservation.id,
        environment,
        reservation_number: reservation.id,
    }, { transaction });

    const missing = missingData({ guest, requester });
    // Hotel suspenso no ambiente: a ficha nova nasce suspensa e volta com as outras quando a
    // credencial nova for gravada (🟡-3 do qa-redteam). Sem isto, cada check-in ia ao MTur com a
    // chave já recusada.
    const blocked = missing.length ? null : await FnrhSubmissionModel.findOne({
        where: { tenant_id: tenantId, environment, status: 'BLOCKED' }, attributes: ['error_code'], transaction,
    });
    if (blocked) {
        return FnrhSubmissionModel.create({
            tenant_id: tenantId, stay_id: stay.id, guest_id: guest.id, requester_user_id: requester.id, environment,
            status: 'BLOCKED', error_code: blocked.error_code, next_attempt_at: null, checked_in_at: at,
        }, { transaction });
    }
    return FnrhSubmissionModel.create({
        tenant_id: tenantId,
        stay_id: stay.id,
        guest_id: guest.id,
        requester_user_id: requester.id,
        environment,
        status: missing.length ? 'INCOMPLETE' : 'PENDING',
        error_code: missing.length ? missing.join(',') : null,
        next_attempt_at: missing.length ? null : new Date(at.getTime() + FNRH_SEND_DELAY_MS),
        checked_in_at: at,
    }, { transaction });
}

/**
 * Check-out: grava a hora real da saída nas fichas da reserva (CA-12.l). A ficha já aceita
 * volta à fila na hora; a que ainda não saiu leva a saída junto quando for aceita, porque o
 * check-out só sai depois do check-in (SPEC-12 §5.4).
 */
export async function markCheckOut(reservation, { tenantId, transaction, at = new Date() }) {
    await sequelize.query(`
        UPDATE fnrh_submissions AS s
           SET checked_out_at  = :at,
               next_attempt_at = CASE WHEN s.status = 'SENT' THEN :at ELSE s.next_attempt_at END
          FROM fnrh_stays AS st
         WHERE st.id = s.stay_id
           AND st.reservation_id = :reservationId
           AND s.tenant_id = :tenantId
           AND s.checked_out_at IS NULL`, {
        replacements: { at, reservationId: reservation.id, tenantId },
        transaction,
    });
}

/**
 * Suspende os envios do hotel naquele ambiente (401, credencial ausente ou que não abre, ou 403
 * de dois usuários). A ficha mantém o que já foi aceito: `mtur_guest_id` diz, na retomada, se
 * ela volta a registrar ou só a enviar a saída.
 */
export async function blockTenant({ tenantId, environment, code }) {
    const [, result] = await sequelize.query(`
        UPDATE fnrh_submissions
           SET status = 'BLOCKED', error_code = :code, error_message = NULL, lease_until = NULL, next_attempt_at = NULL
         WHERE tenant_id = :tenantId AND environment = :environment
           AND (status = 'PENDING' OR (status = 'SENT' AND checked_out_at IS NOT NULL))`, {
        replacements: { tenantId, environment, code },
    });
    return result.rowCount;
}

/**
 * Credencial nova gravada (CA-12.j): o que estava suspenso volta à fila na hora. Ficha que o MTur
 * já aceitou volta a SENT, nunca a PENDING, para não registrar a hospedagem de novo.
 *
 * As recusadas por 403 voltam junto: o 403 pode ser da chave, e a contagem de "dois usuários"
 * recomeça do zero com a credencial nova (🟡-3 e 🟡-4 do qa-redteam).
 */
export async function resumeBlockedTenant({ tenantId, environment }) {
    const [, result] = await sequelize.query(`
        UPDATE fnrh_submissions
           SET status = CASE WHEN mtur_guest_id IS NULL THEN 'PENDING' ELSE 'SENT' END,
               error_code = NULL, error_message = NULL, next_attempt_at = now()
         WHERE tenant_id = :tenantId AND environment = :environment
           AND (status = 'BLOCKED' OR (status = 'REJECTED' AND error_code = 'FORBIDDEN'))`, {
        replacements: { tenantId, environment },
    });
    return result.rowCount;
}

const STALE_STATUSES = ['INCOMPLETE', 'PENDING', 'BLOCKED', 'REJECTED'];
// Ficha aceita cuja saída não foi aceita há mais de 24 horas (🟡-5 do qa-redteam).
const CHECKOUT_PENDING = 'CHECKOUT_PENDING';

/**
 * Fichas paradas há mais de 24 horas (CA-12.ap), por situação: as que nasceram e não foram aceitas,
 * e as aceitas cuja saída não foi. Só as do ambiente pedido (padrão: o ativo), para a ficha de um
 * ambiente desligado não aparecer para sempre. Com `tenantId`, só as do hotel.
 */
export async function countStaleSubmissions({ tenantId = null, environment = activeFnrhEnvironment() } = {}) {
    if (!environment) return Object.fromEntries([...STALE_STATUSES, CHECKOUT_PENDING].map((s) => [s, 0]));
    const rows = await sequelize.query(`
        SELECT CASE WHEN status = 'SENT' THEN :checkoutPending ELSE status END AS status, count(*)::int AS total
          FROM fnrh_submissions
         WHERE environment = :environment
           AND (CAST(:tenantId AS uuid) IS NULL OR tenant_id = CAST(:tenantId AS uuid))
           AND ((status IN (:statuses) AND created_at < now() - make_interval(secs => :staleSeconds))
             OR (status = 'SENT' AND checked_out_at < now() - make_interval(secs => :staleSeconds)))
         GROUP BY 1`, {
        replacements: { statuses: STALE_STATUSES, staleSeconds: FNRH_STALE_AFTER_MS / 1000, tenantId, environment, checkoutPending: CHECKOUT_PENDING },
        type: QueryTypes.SELECT,
    });
    return Object.fromEntries([...STALE_STATUSES, CHECKOUT_PENDING].map((status) => [status, rows.find((r) => r.status === status)?.total ?? 0]));
}
