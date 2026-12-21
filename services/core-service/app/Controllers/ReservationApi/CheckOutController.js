import sequelize from '../../../database/connections/sequelize.js';
import ReservationModel from '../../Models/ReservationModel.js';
import RoomModel from '../../Models/RoomModel.js';
import ReservationRoomModel from '../../Models/ReservationRoomModel.js';
import closeReservationAccounts from '../../utils/closeReservationAccounts.js';
import { logError } from '../../utils/logError.js';
import { markCheckOut } from '../../services/fnrh/queue.js';
import AccountModel from '../../Models/AccountModel.js';
import TenantModel from '../../Models/TenantModel.js';
import { nowInHotel } from '../../utils/hotelTimezone.js';
import {
    OFF_HOURS_DECISIONS, OFF_HOURS_KINDS, isLateCheckOut, offHoursDecisionRequiredError, parseOffHoursDecision, recordOffHours,
} from '../../utils/offHours.js';

export default async function CheckOutController(request, response) {
    const { id } = request.params;
    const tenantId = request.user.tenantId;

    // Reserva e quartos lidos com lock DENTRO da transação: um cancelamento de contrato (ou
    // outra transição) simultâneo não pode gravar por cima — antes, a leitura era feita fora,
    // e um check-in podia sobrescrever um CANCELLED recém-confirmado.
    // `return await fail(...)`, e a transação aberta DENTRO do try: uma falha do banco (pool
    // esgotado, rollback que falha) cai no catch e vira 500 — sem isso, a rejeição escapava do
    // handler e o Node encerrava o processo inteiro (reauditoria de 10/10, N2).
    let transaction;
    const fail = async (status, body) => {
        await transaction.rollback();
        return response.status(status).json(body);
    };
    const offHours = parseOffHoursDecision(request.body?.off_hours);
    if (offHours.error) return response.status(400).json({ error: offHours.error });
    try {
        transaction = await sequelize.transaction();
        const reservation = await ReservationModel.findOne({ where: { id, tenant_id: tenantId }, lock: transaction.LOCK.UPDATE, transaction });
        if (!reservation) return await fail(404, { error: 'Reserva não encontrada' });

        if (!['CHECKED_IN'].includes(reservation.status)) {
            return await fail(422, { error: 'Check-out só possível quando status for CHECKED_IN' });
        }

        // Depois do horário de saída (SPEC-12, CA-12.u, D-6): avisa e a recepção decide se cobra.
        const tenant = await TenantModel.findOne({ where: { id: tenantId }, attributes: ['check_out_time', 'off_hours_policy'], transaction });
        const late = isLateCheckOut(reservation, tenant, nowInHotel());
        if (late && !offHours.value) {
            return await fail(422, offHoursDecisionRequiredError(OFF_HOURS_KINDS.LATE_CHECK_OUT, tenant.check_out_time));
        }
        // A cobrança vai para a conta da estadia ainda aberta, antes de ela fechar abaixo.
        let stayAccount = null;
        if (late && offHours.value.decision === OFF_HOURS_DECISIONS.CHARGE) {
            stayAccount = await AccountModel.findOne({
                where: { tenant_id: tenantId, reservation_id: reservation.id, charges_lodging: true, status: 'OPEN' },
                order: [['opened_at', 'ASC']], transaction,
            });
            if (!stayAccount) {
                return await fail(422, { code: 'NO_OPEN_STAY_ACCOUNT', error: 'A conta da estadia já foi fechada: lance a saída tardia numa conta aberta' });
            }
        }

        const room = await RoomModel.findOne({ where: { id: reservation.room_id, tenant_id: tenantId }, transaction });
        if (!room) return await fail(404, { error: 'Quarto da reserva não encontrado' });

        reservation.status = 'CHECKED_OUT';
        room.status = 'CLEANING';
        await reservation.save({ transaction });
        await room.save({ transaction });

        const pivotRows = await ReservationRoomModel.findAll({ where: { reservation_id: reservation.id }, transaction });
        const extraRoomIds = pivotRows
            .map(r => r.room_id)
            .filter(rid => rid !== reservation.room_id);

        if (extraRoomIds.length > 0) {
            await RoomModel.update(
                { status: 'CLEANING' },
                { where: { id: extraRoomIds, tenant_id: tenantId }, transaction }
            );
        }

        if (late) {
            await recordOffHours({
                reservation, kind: OFF_HOURS_KINDS.LATE_CHECK_OUT, decision: offHours.value, account: stayAccount,
                userId: request.user.userId, scheduledTime: tenant.check_out_time, transaction,
            });
        }

        // O hóspede saiu: as contas da estadia fecham junto (SPEC-04, T-04.3, D-36).
        await closeReservationAccounts(reservation, transaction);

        // A hora real da saída vai à FNRH pelo worker (SPEC-12, CA-12.l). Sem ficha, não faz nada.
        await markCheckOut(reservation, { tenantId, transaction });

        await transaction.commit();
        return response.json(reservation);
    } catch (error) {
        if (transaction && !transaction.finished) await transaction.rollback().catch(() => {});
        logError('CheckOutController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
