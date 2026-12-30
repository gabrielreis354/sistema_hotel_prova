import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import sequelize from '../database/connections/sequelize.js';
import { createApp } from './helpers/createApp.js';
import { truncateAll } from './helpers/db.js';
import { registerAndLogin } from './helpers/auth.js';
import { nowInHotel } from '../app/utils/hotelTimezone.js';
import { cleaningGapError, effectiveCheckOutTime } from '../app/utils/hotelSchedule.js';

// SPEC-12, T-12.2, CA-12.s: horários do hotel e a regra das 3 horas de limpeza da
// Portaria MTur 28/2025 (diária de 24 horas, pelo menos 21 de uso).

const app = createApp();
let hotel;
const put = (body) => request(app).put('/tenants/me').set('Authorization', `Bearer ${hotel.jwt}`).send(body);

beforeAll(async () => {
    await truncateAll();
    hotel = await registerAndLogin(app, { tenantName: 'Hotel Horários' });
});

describe('hora do hotel', () => {
    it('converte para o horário de Brasília, inclusive na virada do dia', () => {
        // 02:30 UTC de 16/12 = 23:30 de 15/12 em Brasília
        expect(nowInHotel(new Date('2026-12-16T02:30:00Z'))).toEqual({ date: '2026-12-15', time: '23:30' });
        expect(nowInHotel(new Date('2026-12-16T03:05:00Z'))).toEqual({ date: '2026-12-16', time: '00:05' });
    });

    it('sem horário de saída cadastrado, a janela da chegada usa 12:00', () => {
        expect(effectiveCheckOutTime({ check_out_time: null })).toBe('12:00');
        expect(effectiveCheckOutTime({ check_out_time: '11:00' })).toBe('11:00');
    });
});

describe('regra das 3 horas de limpeza', () => {
    it.each([
        ['14:00', '12:00', true],
        ['15:00', '12:00', true],
        ['11:00', '12:00', true], // entrada antes da saída: o hóspede ganha tempo
        ['15:01', '12:00', false],
        ['16:00', '11:00', false],
    ])('entrada %s e saída %s → válido: %s', (checkIn, checkOut, valid) => {
        expect(cleaningGapError(checkIn, checkOut) === null).toBe(valid);
    });

    it('sem horário de saída, confere contra 12:00 e diz isso (decisão de 29/12)', () => {
        expect(cleaningGapError('15:00', null)).toBeNull();
        expect(cleaningGapError('15:01', null)?.error).toContain('sem horário cadastrado, vale 12:00');
        expect(cleaningGapError('16:00', '11:00')?.error).not.toContain('sem horário cadastrado');
    });

    it('sem horário de entrada não há regra a conferir', () => {
        expect(cleaningGapError(null, '10:00')).toBeNull();
    });
});

describe('PUT /tenants/me com os horários', () => {
    it('recusa entrada mais de 3 horas depois da saída, sem gravar nada', async () => {
        const res = await put({ check_in_time: '16:00', check_out_time: '11:00', city: 'Atibaia' });
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('HOTEL_TIMES_CLEANING_LIMIT');
        const atual = await request(app).get('/tenants/me').set('Authorization', `Bearer ${hotel.jwt}`);
        expect(atual.body).toMatchObject({ check_in_time: null, check_out_time: null, city: null });
    });

    it('confere o par com o horário já gravado (update parcial)', async () => {
        expect((await put({ check_in_time: '14:00', check_out_time: '12:00' })).status).toBe(200);
        const res = await put({ check_out_time: '10:00' });
        expect(res.status).toBe(422);
        expect(res.body.error).toContain('3 horas');
        expect((await put({ check_out_time: '11:00' })).status).toBe(200);
    });

    it('sem saída gravada, recusa entrada depois das 15:00; apagar a saída também confere', async () => {
        expect((await put({ check_in_time: '14:00', check_out_time: '' })).status).toBe(200);
        expect((await put({ check_in_time: '22:00' })).status).toBe(422);
        expect((await put({ check_in_time: '16:00', check_out_time: '13:00' })).status).toBe(200);
        expect((await put({ check_out_time: '' })).status).toBe(422);
        expect((await put({ check_in_time: '14:00', check_out_time: '11:00' })).status).toBe(200);
    });

    it('par antigo fora da regra não trava a troca de outro campo (🟡-4)', async () => {
        await sequelize.query("UPDATE tenants SET check_in_time = '16:00', check_out_time = '11:00' WHERE id = :id", { replacements: { id: hotel.tenantId } });
        try {
            expect((await put({ city: 'Atibaia' })).status).toBe(200);
            expect((await put({ check_in_time: '16:00' })).status).toBe(422);
        } finally {
            await sequelize.query("UPDATE tenants SET check_in_time = '14:00', check_out_time = '11:00' WHERE id = :id", { replacements: { id: hotel.tenantId } });
        }
    });

    it('grava a política de entrada antecipada e saída tardia, até 500 caracteres', async () => {
        const politica = 'Entrada a partir das 10h e saída até 16h: meia diária, conforme disponibilidade.';
        const res = await put({ off_hours_policy: politica });
        expect(res.status).toBe(200);
        expect(res.body.off_hours_policy).toBe(politica);
        expect((await put({ off_hours_policy: 'x'.repeat(501) })).status).toBe(400);
    });
});

describe('página pública', () => {
    it('mostra os horários e a política (CA-12.s)', async () => {
        const res = await request(app).get(`/public/${hotel.subdomain}/hotel`);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({
            check_in_time: '14:00',
            check_out_time: '11:00',
            off_hours_policy: expect.stringContaining('meia diária'),
        });
        // Continua sem dado sensível.
        expect(res.body).not.toHaveProperty('legal_id');
        expect(res.body).not.toHaveProperty('id');
    });
});
