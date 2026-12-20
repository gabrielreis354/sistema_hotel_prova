import { QueryTypes } from 'sequelize';
import sequelize from '../../../database/connections/sequelize.js';
import FnrhStayModel from '../../Models/FnrhStayModel.js';
import FnrhSubmissionModel from '../../Models/FnrhSubmissionModel.js';
import GuestModel from '../../Models/GuestModel.js';
import ReservationModel from '../../Models/ReservationModel.js';
import UserModel from '../../Models/UserModel.js';
import { getCredential } from '../credentials/index.js';
import { CredentialVaultError } from '../../utils/credentialCipher.js';
import { onlyDigits } from '../../utils/onlyDigits.js';
import { safeError } from '../../utils/logError.js';
import { createFnrhClient, DEFAULT_TIMEOUT_MS } from './FnrhClient.js';
import { FNRH_ERROR_KINDS, FnrhError } from './errors.js';
import { resolveFnrhConfig } from './index.js';
import { buildRegistration, missingData } from './payload.js';
import { blockTenant } from './queue.js';

/**
 * Worker da FNRH (SPEC-12 §5.1 e §5.4). Mesmo desenho do publicador do outbox, com duas
 * diferenças que o governo pede:
 *
 * 1. **Posse fora da chamada.** A linha é marcada numa transação curta, com `FOR UPDATE SKIP
 *    LOCKED` e um prazo de posse, e o MTur é chamado depois do commit. Governo lento não prende
 *    conexão do banco, e dois processos nunca pegam a mesma ficha (CA-12.i). Cada gravação final
 *    confere que a posse ainda é deste worker.
 * 2. **Consulta antes de toda nova tentativa.** O manual não oferece idempotência. Se a tentativa
 *    anterior não terminou (prazo esgotado, queda do processo), o worker pergunta ao MTur o que já
 *    foi gravado antes de enviar de novo (CA-12.h).
 *
 * Falha transitória espera cada vez mais, sem desistir. O erro de uma ficha não atrasa as outras:
 * a fila anda por `next_attempt_at` (CA-12.ap). Nenhum log traz nome, documento, CPF ou chave
 * (CA-12.m): só o id da ficha e o código.
 */
const BLOCKING_FORBIDDEN_USERS = 2;

class LeaseLostError extends Error {
    constructor() {
        super('posse da ficha perto de vencer');
        this.name = 'LeaseLostError';
    }
}

export function createFnrhWorker({
    environment,
    baseUrl,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    leaseMs = 60000,
    batchSize = 10,
    intervalMs = 5000,
    retryBaseMs = 30000,
    retryMaxMs = 60 * 60 * 1000,
    clientFactory = createFnrhClient,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    logger = console,
} = {}) {
    let running = false;

    const retryDelay = (attempts) => Math.min(retryBaseMs * 2 ** Math.max(0, attempts - 1), retryMaxMs);

    /**
     * Marca `limit` fichas vencidas como deste worker. Devolve `{ id, tenant_id, attempts, lease_until }`.
     * A rodada pega uma por vez: a posse de uma ficha não corre enquanto o worker envia as outras
     * do lote (🔴-1 do qa-redteam de 20/12).
     */
    async function claim(limit = 1) {
        const transaction = await sequelize.transaction();
        try {
            const rows = await sequelize.query(`
                WITH due AS (
                    SELECT id FROM fnrh_submissions
                     WHERE environment = :environment
                       AND status IN ('PENDING', 'SENT')
                       AND next_attempt_at <= now()
                       AND (lease_until IS NULL OR lease_until < now())
                     ORDER BY next_attempt_at
                     LIMIT :limit
                       FOR UPDATE SKIP LOCKED)
                UPDATE fnrh_submissions AS s
                   SET lease_until = date_trunc('milliseconds', now() + make_interval(secs => :leaseSeconds)),
                       attempts = s.attempts + 1
                  FROM due WHERE s.id = due.id
                RETURNING s.id, s.tenant_id, s.attempts, s.lease_until`, {
                replacements: { environment, limit, leaseSeconds: leaseMs / 1000 },
                type: QueryTypes.SELECT,
                transaction,
            });
            await transaction.commit();
            return rows;
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    }

    /** Grava o resultado se a posse ainda for deste worker. `stayChanges` vai junto, na mesma transação. */
    async function finish(claimed, changes, stayChanges = null) {
        const transaction = await sequelize.transaction();
        try {
            const [count] = await FnrhSubmissionModel.update(
                { ...changes, lease_until: null },
                { where: { id: claimed.id, lease_until: claimed.lease_until }, transaction },
            );
            if (count === 0) {
                await transaction.rollback();
                logger.warn(`FNRH: ficha ${claimed.id} mudou de dono durante o envio; resultado descartado.`);
                return false;
            }
            if (stayChanges) {
                await FnrhStayModel.update(stayChanges.values, { where: { id: stayChanges.id, tenant_id: claimed.tenant_id }, transaction });
            }
            await transaction.commit();
            return true;
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    }

    async function load(claimed) {
        const submission = await FnrhSubmissionModel.findOne({ where: { id: claimed.id, tenant_id: claimed.tenant_id } });
        const where = (modelId) => ({ where: { id: modelId, tenant_id: submission.tenant_id }, paranoid: false });
        const stay = await FnrhStayModel.findOne({ where: { id: submission.stay_id, tenant_id: submission.tenant_id } });
        const [reservation, guest, requester] = await Promise.all([
            ReservationModel.findOne(where(stay.reservation_id)),
            GuestModel.findOne(where(submission.guest_id)),
            // Usuário excluído com ficha em andamento: o CPF dele ainda vale para ela (CA-12.ae).
            UserModel.findOne(where(submission.requester_user_id)),
        ]);
        return { submission, stay, reservation, guest, requester };
    }

    /**
     * Antes de toda escrita no MTur: sobra posse para a chamada inteira? Sem isso, um worker lento
     * enviaria uma ficha que outro já pegou (🔴-1 do qa-redteam de 20/12). Sem posse, solta a ficha
     * sem enviar; quem pegar depois consulta o MTur antes, porque `attempts` já passou de 1.
     */
    // O prazo vem do now() do Postgres e é comparado com o relógio do app: os dois ficam sincronizados
    // por NTP, e a folga de `timeoutMs` cobre diferença de milissegundos, não de segundos.
    function assertLease(claimed) {
        if (Date.now() + timeoutMs >= new Date(claimed.lease_until).getTime()) throw new LeaseLostError();
    }

    async function credentialFor(tenantId) {
        try {
            return { credential: await getCredential({ tenantId, provider: 'fnrh', environment }) };
        } catch (error) {
            if (error instanceof CredentialVaultError) return { credential: null, code: 'CREDENTIAL_UNREADABLE' };
            throw error;
        }
    }

    /** Hóspede já gravado no MTur, procurado pelo documento. */
    async function findRecordedGuest(client, mturReservationId, guest) {
        const document = onlyDigits(guest.cpf);
        const recorded = await client.listReservationGuests(mturReservationId);
        return recorded.find((g) => g.documentNumber === document) ?? null;
    }

    async function register(claimed, { submission, stay, reservation, guest, requester }, client) {
        const missing = missingData({ guest, requester });
        if (missing.length) {
            return finish(claimed, { status: 'INCOMPLETE', error_code: missing.join(','), error_message: null, next_attempt_at: null });
        }

        let mturReservationId = stay.mtur_reservation_id;
        let recorded = null;
        if (!mturReservationId && claimed.attempts > 1) {
            // A tentativa anterior pode ter chegado ao MTur sem a resposta chegar aqui (CA-12.h).
            const found = await client.findReservation(stay.reservation_number);
            if (found) mturReservationId = found.reserva_id;
        }
        if (mturReservationId) {
            recorded = await findRecordedGuest(client, mturReservationId, guest);
            if (!recorded) {
                // Hóspede que entra numa reserva já registrada no MTur pede POST /reservas/{id}/hospedes,
                // que chega com os acompanhantes (fase B). Fica parada e aparece no aviso de 24 horas.
                return finish(claimed, { error_code: 'ADD_GUEST_NOT_SUPPORTED', error_message: null, next_attempt_at: null },
                    { id: stay.id, values: { mtur_reservation_id: mturReservationId } });
            }
        } else {
            const body = buildRegistration({ stay, reservation, guest, checkedInAt: submission.checked_in_at });
            assertLease(claimed);
            const result = await client.registerStay(body, onlyDigits(requester.cpf));
            mturReservationId = result.reservationId;
            recorded = { guestId: result.guestIds[0] };
        }

        return finish(claimed, {
            status: 'SENT',
            mtur_guest_id: recorded.guestId,
            sent_at: new Date(),
            attempts: 0,
            error_code: null,
            error_message: null,
            // Saiu antes de a ficha ser aceita: a saída vai logo depois (SPEC-12 §5.4, "Ordem"). Decidido
            // no banco, na gravação: o check-out pode ter chegado durante a chamada (🔴-2 do qa-redteam).
            next_attempt_at: sequelize.literal('CASE WHEN checked_out_at IS NOT NULL THEN now() ELSE NULL END'),
        }, { id: stay.id, values: { mtur_reservation_id: mturReservationId } });
    }

    async function checkOut(claimed, { submission, stay }, client) {
        const completed = () => finish(claimed, { status: 'COMPLETED', completed_at: new Date(), error_code: null, error_message: null, next_attempt_at: null });
        if (claimed.attempts > 1) {
            const recorded = (await client.listReservationGuests(stay.mtur_reservation_id))
                .find((g) => g.guestId === submission.mtur_guest_id);
            if (recorded?.situation === 'CHECKOUT_REALIZADO') return completed();
        }
        assertLease(claimed);
        await client.checkoutGuest(submission.mtur_guest_id, submission.checked_out_at);
        return completed();
    }

    async function handleFailure(claimed, submission, error) {
        if (error instanceof LeaseLostError) {
            logger.warn(`FNRH: ficha ${claimed.id} solta sem envio: a posse venceria durante a chamada.`);
            return false;
        }
        if (!(error instanceof FnrhError)) {
            logger.error(`FNRH: ficha ${claimed.id} falhou por erro interno; nova tentativa.`, safeError(error));
            return finish(claimed, { error_code: 'INTERNAL_ERROR', next_attempt_at: new Date(Date.now() + retryDelay(claimed.attempts)) });
        }
        logger.warn(`FNRH: ficha ${claimed.id} → ${error.kind} (${error.code}).`);

        if (error.kind === FNRH_ERROR_KINDS.CREDENTIAL) {
            await finish(claimed, { status: 'BLOCKED', error_code: 'CREDENTIAL_REJECTED', error_message: null, next_attempt_at: null });
            await blockTenant({ tenantId: submission.tenant_id, environment, code: 'CREDENTIAL_REJECTED' });
            return true;
        }
        if (error.kind === FNRH_ERROR_KINDS.FORBIDDEN) {
            await finish(claimed, { status: 'REJECTED', error_code: 'FORBIDDEN', error_message: error.detail, next_attempt_at: null });
            // 403 pode ser da chave ou do CPF de quem registrou: só bloqueia o hotel quando dois usuários
            // diferentes recebem (SPEC-12 §5.4). A conferir na homologação.
            const users = await FnrhSubmissionModel.count({
                where: { tenant_id: submission.tenant_id, environment, status: 'REJECTED', error_code: 'FORBIDDEN' },
                distinct: true,
                col: 'requester_user_id',
            });
            if (users >= BLOCKING_FORBIDDEN_USERS) await blockTenant({ tenantId: submission.tenant_id, environment, code: 'FORBIDDEN' });
            return true;
        }
        if (error.kind === FNRH_ERROR_KINDS.REJECTED) {
            return finish(claimed, { status: 'REJECTED', error_code: error.code, error_message: error.detail, next_attempt_at: null });
        }
        return finish(claimed, { error_code: error.code, error_message: null, next_attempt_at: new Date(Date.now() + retryDelay(claimed.attempts)) });
    }

    async function processClaimed(claimed) {
        const loaded = await load(claimed);
        const { submission } = loaded;
        try {
            const { credential, code } = await credentialFor(submission.tenant_id);
            if (!credential) {
                await finish(claimed, { status: 'BLOCKED', error_code: code ?? 'CREDENTIAL_MISSING', error_message: null, next_attempt_at: null });
                await blockTenant({ tenantId: submission.tenant_id, environment, code: code ?? 'CREDENTIAL_MISSING' });
                return;
            }
            const client = clientFactory({ baseUrl, credential, timeoutMs });
            if (submission.status === 'PENDING') await register(claimed, loaded, client);
            else if (submission.status === 'SENT' && submission.checked_out_at) await checkOut(claimed, loaded, client);
            else await finish(claimed, { next_attempt_at: null });
        } catch (error) {
            await handleFailure(claimed, submission, error);
        }
    }

    /** Uma rodada: até `batchSize` fichas, cada uma com a própria posse. Devolve quantas foram pegas. */
    async function runOnce() {
        let count = 0;
        while (count < batchSize) {
            const [row] = await claim(1);
            if (!row) break;
            count += 1;
            try {
                await processClaimed(row);
            } catch (error) {
                // Falha do banco ao gravar o resultado: a posse vence e outra rodada consulta o MTur antes de reenviar.
                logger.error(`FNRH: ficha ${row.id} sem resultado gravado.`, safeError(error));
            }
        }
        return count;
    }

    async function start() {
        running = true;
        let lastError = null;
        while (running) {
            try {
                const count = await runOnce();
                if (lastError) logger.info('FNRH: envio retomado.');
                lastError = null;
                if (count === batchSize) continue;
                await sleep(intervalMs);
            } catch (error) {
                if (error.message !== lastError) {
                    logger.warn('FNRH: rodada falhou; nova tentativa em seguida.', safeError(error));
                    lastError = error.message;
                }
                await sleep(intervalMs);
            }
        }
    }

    function stop() {
        running = false;
    }

    return { claim, runOnce, start, stop };
}

/** Liga o worker quando a FNRH está ligada no servidor; senão, avisa e não faz nada. */
export function startFnrhWorkerFromEnv(env = process.env, logger = console) {
    const config = resolveFnrhConfig(env);
    if (!config.environment) {
        logger.info('FNRH: FNRH_PROVIDER=off — nenhuma ficha é enviada.');
        return null;
    }
    const worker = createFnrhWorker({ environment: config.environment, baseUrl: config.baseUrl, logger });
    worker.start();
    logger.info(`FNRH: enviando fichas ao ambiente ${config.environment}.`);
    return worker;
}
