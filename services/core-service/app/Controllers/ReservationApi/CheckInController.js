import sequelize from '../../../database/connections/sequelize.js';
import ReservationModel from '../../Models/ReservationModel.js';
import RoomModel from '../../Models/RoomModel.js';
import ReservationRoomModel from '../../Models/ReservationRoomModel.js';
import { openStayAccount } from '../../utils/reservationRoomAccount.js';
import { ROOM_ERROR_CODES, roomError } from '../../utils/roomErrors.js';
import cancelPendingCharges from '../../services/pix/cancelPendingCharges.js';
import { nowInHotel } from '../../utils/hotelTimezone.js';
import { effectiveCheckOutTime } from '../../utils/hotelSchedule.js';
import TenantModel from '../../Models/TenantModel.js';
import { CHECK_IN_WINDOW, checkInWindow, checkInWindowError } from '../../utils/checkInWindow.js';
import { logError } from '../../utils/logError.js';
import { enqueueCheckIn } from '../../services/fnrh/queue.js';
import {
    OFF_HOURS_KINDS, isEarlyCheckIn, offHoursDecisionRequiredError, parseOffHoursDecision, recordOffHours,
} from '../../utils/offHours.js';

const CHECK_IN_FROM = 'AVAILABLE';

const UNAVAILABLE_LABEL = { OCCUPIED: 'ainda ocupado', CLEANING: 'em limpeza', MAINTENANCE: 'em manutenção' };

function unavailableMessage(room) {
    return `Quarto ${room.number} ${UNAVAILABLE_LABEL[room.status] ?? 'indisponível'}: o check-in precisa do quarto livre`;
}

export default async function CheckInController(request, response) {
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
    // Formato antes de abrir a transação: corpo inválido não trava reserva.
    const offHours = parseOffHoursDecision(request.body?.off_hours);
    if (offHours.error) return response.status(400).json({ error: offHours.error });
    try {
        transaction = await sequelize.transaction();
        const reservation = await ReservationModel.findOne({ where: { id, tenant_id: tenantId }, lock: transaction.LOCK.UPDATE, transaction });
        if (!reservation) return await fail(404, { error: 'Reserva não encontrada' });

        if (!['PENDING', 'CONFIRMED'].includes(reservation.status)) {
            return await fail(422, { error: `Check-in não permitido no status '${reservation.status}'` });
        }

        // Datas antes dos quartos: reserva vencida ou adiantada não chega a travar quarto. No dia
        // da saída, a chegada vale até o horário de saída do hotel (SPEC-12, CA-12.t).
        const tenant = await TenantModel.findOne({ where: { id: tenantId }, attributes: ['check_in_time', 'check_out_time', 'off_hours_policy'], transaction });
        const now = nowInHotel();
        const today = now.date;
        const checkOutTime = effectiveCheckOutTime(tenant);
        const window = checkInWindow(reservation.check_in_date, reservation.check_out_date, today, { time: now.time, checkOutTime });
        if (window !== CHECK_IN_WINDOW.OPEN) {
            return await fail(422, checkInWindowError(window, reservation, today, reservation.check_out_date === today ? checkOutTime : undefined));
        }
        // Antes do horário de entrada (SPEC-12, CA-12.u, D-5): avisa e a recepção decide se cobra.
        // Decisão enviada fora do caso (o horário passou enquanto a tela perguntava) é ignorada.
        const early = isEarlyCheckIn(reservation, tenant, now);
        if (early && !offHours.value) {
            return await fail(422, offHoursDecisionRequiredError(OFF_HOURS_KINDS.EARLY_CHECK_IN, tenant.check_in_time));
        }

        const pivotRows = await ReservationRoomModel.findAll({ where: { reservation_id: reservation.id }, transaction });
        const extraRoomIds = pivotRows
            .map(r => r.room_id)
            .filter(rid => rid !== reservation.room_id);

        // Quartos travados em ordem de id: dois check-ins que dividem quartos não se bloqueiam em
        // ciclo, e um release ou edição simultânea espera este status ser gravado.
        const rooms = await RoomModel.findAll({
            where: { id: [reservation.room_id, ...extraRoomIds], tenant_id: tenantId },
            order: [['id', 'ASC']],
            lock: transaction.LOCK.UPDATE,
            transaction,
        });
        const room = rooms.find(r => r.id === reservation.room_id);
        if (!room) return await fail(404, { error: 'Quarto da reserva não encontrado' });

        // Allowlist (CLAUDE.md §3 e §7): o check-in só leva AVAILABLE → OCCUPIED. Sem isto, a
        // chegada entrava no quarto de uma saída atrasada e o check-out do primeiro hóspede
        // devolvia o quarto à venda com o segundo dentro (🔴 do qa-redteam da T-05.3).
        const blocked = rooms.find(r => r.status !== CHECK_IN_FROM);
        if (blocked) {
            return await fail(409, roomError(ROOM_ERROR_CODES.ROOM_NOT_AVAILABLE, unavailableMessage(blocked)));
        }

        const wasPending = reservation.status === 'PENDING';
        reservation.status = 'CHECKED_IN';
        room.status = 'OCCUPIED';
        await reservation.save({ transaction });
        await room.save({ transaction });

        if (extraRoomIds.length > 0) {
            await RoomModel.update(
                { status: 'OCCUPIED' },
                { where: { id: extraRoomIds, tenant_id: tenantId }, transaction }
            );
        }

        // A conta da suíte nasce com o check-in, na mesma transação (T-04.6, D-58): falhou a
        // conta, o check-in volta inteiro (CA-04.6.c). A resposta segue sendo a reserva (D-59).
        const stayAccount = await openStayAccount(reservation, room, transaction);
        if (early) {
            await recordOffHours({
                reservation, kind: OFF_HOURS_KINDS.EARLY_CHECK_IN, decision: offHours.value, account: stayAccount,
                userId: request.user.userId, scheduledTime: tenant.check_in_time, transaction,
            });
        }

        // Ficha da FNRH na mesma transação (SPEC-12, CA-12.f): check-in desfeito não deixa envio.
        // Só grava no banco; quem chama o governo é o worker, então a FNRH fora do ar não muda a
        // resposta nem o tempo do check-in (CA-12.e). Hotel não ativado não gera ficha (CA-12.al).
        await enqueueCheckIn(reservation, { tenantId, userId: request.user.userId, transaction });

        await transaction.commit();
        // Walk-in de reserva online (regra de 24/10): a recepção cobra no balcão, e o QR do sinal
        // ainda pagável cobraria o hóspede duas vezes (🟢 do qa-redteam de 11/11). Só o sinal sai.
        if (wasPending) await cancelPendingCharges(reservation, { kinds: ['DEPOSIT'] });
        return response.json(reservation);
    } catch (error) {
        if (transaction && !transaction.finished) await transaction.rollback().catch(() => {});
        logError('CheckInController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
