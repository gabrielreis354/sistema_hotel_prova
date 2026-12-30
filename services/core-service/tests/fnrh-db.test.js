// T-12.4 A (SPEC-12 §5.2 e §5.4): tabelas da fila da FNRH e a coluna de ativação do hotel.
// O banco é a segunda barreira: situação e ambiente fora da allowlist, ficha aceita sem o id
// do MTur e ficha repetida do mesmo hóspede na mesma estadia são recusados.
import { describe, it, expect, beforeAll } from 'vitest';
import { createApp } from './helpers/createApp.js';
import { truncateAll } from './helpers/db.js';
import { registerAndLogin } from './helpers/auth.js';
import { reservationReadyForCheckIn } from './helpers/fnrh.js';
import FnrhStayModel from '../app/Models/FnrhStayModel.js';
import FnrhSubmissionModel from '../app/Models/FnrhSubmissionModel.js';
import TenantModel from '../app/Models/TenantModel.js';

const app = createApp();
let hotel;
let stay;
let guestId;

const submission = (overrides = {}) => FnrhSubmissionModel.create({
    tenant_id: hotel.tenantId,
    stay_id: stay.id,
    guest_id: guestId,
    requester_user_id: hotel.userId,
    environment: 'simulator',
    checked_in_at: new Date(),
    ...overrides,
});

beforeAll(async () => {
    await truncateAll();
    hotel = await registerAndLogin(app, { tenantName: 'FNRH Banco' });
    const { reservation, guest } = await reservationReadyForCheckIn(app, hotel.jwt);
    guestId = guest.id;
    stay = await FnrhStayModel.create({
        tenant_id: hotel.tenantId,
        reservation_id: reservation.id,
        environment: 'simulator',
        reservation_number: reservation.id,
    });
});

describe('tabelas da FNRH', () => {
    it('hotel nasce com a FNRH desligada', async () => {
        const tenant = await TenantModel.findByPk(hotel.tenantId);
        expect(tenant.fnrh_starts_at).toBeNull();
    });

    it('ficha nasce PENDING, sem tentativas', async () => {
        const row = await submission();
        expect(row.status).toBe('PENDING');
        expect(row.attempts).toBe(0);
        await row.destroy();
    });

    it('a mesma estadia não tem duas fichas do mesmo hóspede', async () => {
        const first = await submission();
        await expect(submission()).rejects.toMatchObject({ name: 'SequelizeUniqueConstraintError' });
        await first.destroy();
    });

    it.each([
        ['situação fora da lista', { status: 'ENVIADA' }, /fnrh_submissions_status_allowlist/],
        ['ambiente fora da lista', { environment: 'staging' }, /fnrh_submissions_environment_allowlist/],
        ['aceita sem o id do hóspede no MTur', { status: 'SENT' }, /fnrh_submissions_sent_has_guest_id/],
        ['tentativas negativas', { attempts: -1 }, /fnrh_submissions_attempts_non_negative/],
    ])('o banco recusa ficha com %s', async (_, overrides, constraint) => {
        await expect(submission(overrides)).rejects.toThrow(constraint);
    });

    it('a estadia só aceita ambiente da lista, e uma por reserva', async () => {
        await expect(FnrhStayModel.create({
            tenant_id: hotel.tenantId,
            reservation_id: stay.reservation_id,
            environment: 'simulator',
            reservation_number: 'outra',
        })).rejects.toMatchObject({ name: 'SequelizeUniqueConstraintError' });

        const { reservation } = await reservationReadyForCheckIn(app, hotel.jwt);
        await expect(FnrhStayModel.create({
            tenant_id: hotel.tenantId,
            reservation_id: reservation.id,
            environment: 'qualquer',
            reservation_number: reservation.id,
        })).rejects.toThrow(/fnrh_stays_environment_allowlist/);
    });
});
