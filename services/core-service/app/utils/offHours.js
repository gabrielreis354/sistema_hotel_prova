import AccountItemModel from '../Models/AccountItemModel.js';
import ReservationOffHoursModel from '../Models/ReservationOffHoursModel.js';
import { OFF_HOURS_DECISIONS, OFF_HOURS_KINDS } from './offHoursEnums.js';
import { MAX_PRICE } from './productValidation.js';

export { OFF_HOURS_DECISIONS, OFF_HOURS_KINDS };

/**
 * Entrada antecipada e saída tardia (SPEC-12, CA-12.u, D-5, D-6; Portaria MTur 28/2025).
 *
 * Só conta quando o hotel CADASTROU o horário correspondente E a política (off_hours_policy): a
 * portaria só permite cobrar o que foi informado antes ao hóspede, e é a política, mostrada na
 * página pública, que o informa (🟡-1 e 🟡-2 do qa-redteam de 21/12). O padrão de 12:00
 * (hotelSchedule.js) serve só para estender a chegada. Sem os dois, check-in e check-out seguem
 * como antes — inclusive para quem já gravou horário pelo Swagger antes desta regra.
 *
 * Datas 'YYYY-MM-DD' e horas 'HH:MM', comparadas como texto. `now` vem de nowInHotel().
 */
/** Check-in no dia da entrada, antes do horário de entrada do hotel. */
export function isEarlyCheckIn(reservation, tenant, now) {
    return Boolean(tenant?.check_in_time && tenant.off_hours_policy) && now.date === reservation.check_in_date && now.time < tenant.check_in_time;
}

/** Check-out depois do horário de saída do dia da saída, ou num dia depois dele. */
export function isLateCheckOut(reservation, tenant, now) {
    if (!tenant?.check_out_time || !tenant.off_hours_policy) return false;
    if (now.date > reservation.check_out_date) return true;
    return now.date === reservation.check_out_date && now.time > tenant.check_out_time;
}

/**
 * Lê `off_hours` do corpo: `{ decision: 'CHARGE', amount }` ou `{ decision: 'WAIVE' }`.
 * Ausente → `{ value: null }`. Devolve `{ value }` ou `{ error }`.
 */
export function parseOffHoursDecision(raw) {
    if (raw === undefined || raw === null) return { value: null };
    if (typeof raw !== 'object' || Array.isArray(raw)) return { error: 'off_hours deve ser um objeto com decision' };
    const { decision, amount } = raw;
    if (!Object.values(OFF_HOURS_DECISIONS).includes(decision)) {
        return { error: `off_hours.decision deve ser ${Object.values(OFF_HOURS_DECISIONS).join(' ou ')}` };
    }
    if (decision === OFF_HOURS_DECISIONS.WAIVE) {
        if (amount !== undefined && amount !== null) return { error: 'off_hours.amount só vale com decision CHARGE' };
        return { value: { decision, amount: null } };
    }
    // Número, não texto: o valor vai para a conta do hóspede.
    const cents = Math.round(amount * 100);
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > MAX_PRICE || Math.abs(cents - amount * 100) > 1e-6) {
        return { error: 'off_hours.amount deve ser um valor positivo com até 2 casas decimais' };
    }
    return { value: { decision, amount: cents / 100 } };
}

export const OFF_HOURS_DECISION_REQUIRED = Object.freeze({
    EARLY_CHECK_IN: 'EARLY_CHECK_IN_DECISION_REQUIRED',
    LATE_CHECK_OUT: 'LATE_CHECK_OUT_DECISION_REQUIRED',
});

/** Corpo do 422 que pede a decisão da recepção, com o horário para a tela mostrar. */
export function offHoursDecisionRequiredError(kind, scheduledTime) {
    const early = kind === OFF_HOURS_KINDS.EARLY_CHECK_IN;
    return {
        code: OFF_HOURS_DECISION_REQUIRED[kind],
        scheduled_time: scheduledTime,
        error: early
            ? `Entrada antes do horário de entrada (${scheduledTime}). Informe em off_hours se cobra ou não`
            : `Saída depois do horário de saída (${scheduledTime}). Informe em off_hours se cobra ou não`,
    };
}

const DESCRIPTION = {
    EARLY_CHECK_IN: (time) => `Entrada antecipada (antes das ${time})`,
    LATE_CHECK_OUT: (time) => `Saída tardia (depois das ${time})`,
};

/**
 * Grava a decisão e, se for cobrar, lança o valor na conta da estadia, na transação de quem chama.
 * O total da reserva não muda: a cobrança é um lançamento da conta, como um consumo.
 */
export async function recordOffHours({ reservation, kind, decision, account, userId, scheduledTime, transaction }) {
    let item = null;
    if (decision.decision === OFF_HOURS_DECISIONS.CHARGE) {
        item = await AccountItemModel.create({
            tenant_id: reservation.tenant_id,
            account_id: account.id,
            description: DESCRIPTION[kind](scheduledTime),
            quantity: 1,
            unit_price: decision.amount,
            total: decision.amount,
            created_by: userId,
        }, { transaction });
    }
    return ReservationOffHoursModel.create({
        tenant_id: reservation.tenant_id,
        reservation_id: reservation.id,
        kind,
        decision: decision.decision,
        amount: decision.amount,
        account_item_id: item?.id ?? null,
        scheduled_time: scheduledTime,
        decided_by: userId,
    }, { transaction });
}
