import { beforeEach, describe, expect, it, vi } from 'vitest';

// O cliente real (openapi-fetch + store de sessão) é trocado por dublês: aqui se testa só o
// que o módulo faz com cada resposta — o contrato 409/422 que a tela depende para falar com o balcão.
const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PUT: vi.fn() }));
vi.mock('../../lib/api.js', () => ({ api }));

import { ApiError } from '../../lib/http.js';
import {
  RoomConflictError,
  PAYMENT_OFFLINE_MESSAGE,
  PAYMENT_UNKNOWN_MESSAGE,
  createPayment,
  createReservation,
  listReservations,
  serverMessage,
  transitionReservation,
  type ReservationTransition,
} from './reservationsApi.js';

function reply(status: number, body: unknown) {
  const ok = status >= 200 && status < 300;
  return { data: ok ? body : undefined, error: ok ? undefined : body, response: { status, ok } };
}

const input = {
  guest_id: 'g1',
  room_id: 'r1',
  extra_room_ids: ['r2'],
  check_in_date: '2026-11-20',
  check_out_date: '2026-11-23',
};

beforeEach(() => {
  api.GET.mockReset();
  api.POST.mockReset();
  api.PUT.mockReset();
});

describe('serverMessage', () => {
  it('lê { error } e { errors: [] }, e ignora o que não reconhece', () => {
    expect(serverMessage({ error: 'Quarto não encontrado' })).toBe('Quarto não encontrado');
    expect(serverMessage({ errors: ['guest_id obrigatório', 'room_id obrigatório'] })).toBe(
      'guest_id obrigatório; room_id obrigatório',
    );
    expect(serverMessage({ errors: [] })).toBeUndefined();
    expect(serverMessage(null)).toBeUndefined();
    expect(serverMessage('texto')).toBeUndefined();
  });
});

describe('createReservation — 409 de corrida', () => {
  it('409 com room_ids vira RoomConflictError com os quartos perdidos', async () => {
    api.POST.mockResolvedValue(reply(409, { error: 'Quarto indisponível', room_ids: ['r2'] }));
    const err = await createReservation(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RoomConflictError);
    expect(err).toMatchObject({ status: 409, roomIds: ['r2'] });
    expect((err as Error).message).toMatch(/Outro atendimento/);
  });

  it('409 sem room_ids (deadlock repetido ou corrida barrada pelo EXCLUDE) pede para tentar de novo, sem acusar quarto ocupado', async () => {
    // Desde o PR 104 o backend repete a operação uma vez no deadlock (40P01) e, se ele se
    // repetir, responde 409 SEM room_ids. Nada foi gravado e o quarto pode estar livre: dizer
    // "outro atendimento reservou" mandava a recepção trocar de quarto à toa.
    for (const body of [
      { error: 'Outra operação está usando estes quartos agora — tente de novo' },
      { error: 'Quarto indisponível no período solicitado' },
    ]) {
      api.POST.mockResolvedValueOnce(reply(409, body));
      const err = await createReservation(input).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect(err).not.toBeInstanceOf(RoomConflictError);
      expect(err).toMatchObject({ status: 409 });
      expect((err as Error).message).toMatch(/nada foi gravado/i);
      expect((err as Error).message).toMatch(/tente de novo/i);
      expect((err as Error).message).not.toMatch(/acabou de reservar/);
    }
  });

  it('404 (quarto, categoria ou hóspede excluído ou de outro hotel) explica e não mostra o id cru', async () => {
    for (const body of [
      { error: 'Quarto extra não encontrado: 0b6f2a8e-1111-4c2d-9a3e-5f6a7b8c9d0e' },
      { error: 'Quarto não encontrado' },
      { error: 'Hóspede não encontrado' },
    ]) {
      api.POST.mockResolvedValueOnce(reply(404, body));
      const err = await createReservation(input).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect(err).toMatchObject({ status: 404 });
      expect((err as Error).message).toMatch(/não existe mais neste hotel/);
      expect((err as Error).message).toMatch(/escolha de novo/i);
      expect((err as Error).message).not.toMatch(/0b6f2a8e/);
    }
  });

  it('400 de validação traz as mensagens do servidor; 500 cai na mensagem genérica', async () => {
    api.POST.mockResolvedValueOnce(reply(400, { errors: ['check_out_date deve ser posterior a check_in_date'] }));
    await expect(createReservation(input)).rejects.toMatchObject({
      status: 400,
      message: 'check_out_date deve ser posterior a check_in_date',
    });
    api.POST.mockResolvedValueOnce(reply(500, {}));
    const err = await createReservation(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).not.toBeInstanceOf(RoomConflictError);
    expect(err).toMatchObject({ status: 500, message: 'Não foi possível criar a reserva.' });
  });

  it('201 devolve a reserva e manda principal e extras no corpo', async () => {
    api.POST.mockResolvedValue(reply(201, { id: 'res1', status: 'PENDING' }));
    await expect(createReservation(input)).resolves.toEqual({ id: 'res1', status: 'PENDING' });
    expect(api.POST).toHaveBeenCalledWith('/reservations', { body: input });
  });
});

describe('transitionReservation — 422 da máquina de estados', () => {
  it('422 explica que outro atendimento mudou a reserva, sem o código interno do status (CA-11.b)', async () => {
    const cases: [ReservationTransition, string][] = [
      ['check-in', "Check-in não permitido no status 'CHECKED_IN'"],
      ['check-out', 'Check-out só possível quando status for CHECKED_IN'],
      ['cancel', "Cancelamento não permitido no status 'NO_SHOW'"],
    ];
    for (const [action, error] of cases) {
      api.PUT.mockResolvedValue(reply(422, { error }));
      const err = (await transitionReservation('res1', action).catch((e: unknown) => e)) as Error;
      expect(err).toMatchObject({ status: 422 });
      expect(err.message).toMatch(/mudou de situação em outro atendimento/);
      expect(err.message).not.toMatch(/PENDING|CONFIRMED|CHECKED_IN|CHECKED_OUT|CANCELLED|status/);
    }
  });

  it('422 com texto do servidor sem código de status continua com o motivo (🟢3 do qa-redteam de 22/11)', async () => {
    for (const error of ['Reserva já encerrada', 'Reserva já cancelada', 'Não é possível cancelar uma reserva com hóspede no quarto']) {
      api.PUT.mockResolvedValue(reply(422, { error }));
      await expect(transitionReservation('res1', 'cancel')).rejects.toMatchObject({
        status: 422,
        message: expect.stringContaining(`(${error})`),
      });
    }
  });

  it('422 da janela de datas mostra a mensagem do servidor, sem culpar outro atendimento (🟡-2 do qa-redteam de 15/11)', async () => {
    const error = 'Reserva vencida: a saída era 12/09/2026. Cancele a reserva em vez de fazer o check-in';
    api.PUT.mockResolvedValue(reply(422, { code: 'RESERVATION_EXPIRED', error }));
    await expect(transitionReservation('res1', 'check-in')).rejects.toMatchObject({ status: 422, message: error });

    api.PUT.mockResolvedValue(reply(422, { code: 'CHECK_IN_TOO_EARLY', error: 'Check-in só a partir de 20/11/2026' }));
    await expect(transitionReservation('res1', 'check-in')).rejects.toMatchObject({
      message: expect.not.stringMatching(/outro atendimento/),
    });
  });

  it('422 de fora do horário do hotel diz o motivo, sem culpar outro atendimento (SPEC-12, CA-12.u)', async () => {
    api.PUT.mockResolvedValue(reply(422, { code: 'LATE_CHECK_OUT_DECISION_REQUIRED', scheduled_time: '12:00', error: 'x' }));
    await expect(transitionReservation('res1', 'check-out')).rejects.toMatchObject({
      status: 422,
      message: 'A saída é depois do horário do hotel (12:00). A decisão de cobrar a saída tardia ainda não está nesta tela.',
    });
    api.PUT.mockResolvedValue(reply(422, { code: 'EARLY_CHECK_IN_DECISION_REQUIRED', scheduled_time: '14:00', error: 'x' }));
    await expect(transitionReservation('res1', 'check-in')).rejects.toMatchObject({
      message: expect.stringContaining('antes do horário do hotel (14:00)'),
    });
  });

  it('chama o endpoint dedicado de cada ação — nunca PUT /reservations/{id}', async () => {
    api.PUT.mockResolvedValue(reply(200, { id: 'res1' }));
    await transitionReservation('res1', 'check-in');
    await transitionReservation('res1', 'check-out');
    await transitionReservation('res1', 'cancel');
    expect(api.PUT.mock.calls.map((c) => c[0])).toEqual([
      '/reservations/{id}/check-in',
      '/reservations/{id}/check-out',
      '/reservations/{id}/cancel',
    ]);
  });

  it('409 do cancelamento (reserva-bloco de contrato) mostra a mensagem do servidor', async () => {
    api.PUT.mockResolvedValue(reply(409, { error: 'Reserva-bloco de contrato: cancele pelo contrato' }));
    await expect(transitionReservation('res1', 'cancel')).rejects.toMatchObject({
      status: 409,
      message: 'Reserva-bloco de contrato: cancele pelo contrato',
    });
  });
});

describe('listReservations', () => {
  it('pede período e página ao servidor e normaliza { data, total, page, limit }', async () => {
    api.GET.mockResolvedValue(reply(200, { data: [{ id: 'a' }], total: 41, page: 2, limit: 20 }));
    const page = await listReservations({ from: '2026-10-01', to: '2026-10-31', page: 2, limit: 20 });
    expect(page).toEqual({ data: [{ id: 'a' }], total: 41, page: 2, limit: 20 });
    expect(api.GET).toHaveBeenCalledWith('/reservations', {
      params: { query: { from: '2026-10-01', to: '2026-10-31', page: 2, limit: 20 } },
    });
  });
});

describe('createPayment — registro do pagamento no check-out (M5-b)', () => {
  const body = { reservation_id: 'res-1', amount: '150.00', method: 'PIX' as const };

  it('201 devolve o pagamento e manda o corpo como veio', async () => {
    api.POST.mockResolvedValue(reply(201, { id: 'p1', amount: '150.00', status: 'PAID' }));
    await expect(createPayment(body)).resolves.toMatchObject({ id: 'p1' });
    expect(api.POST).toHaveBeenCalledWith('/payments', { body });
  });

  it('404: a reserva sumiu e nada foi registrado', async () => {
    api.POST.mockResolvedValue(reply(404, { error: 'Reserva não encontrada.' }));
    const err = await createPayment(body).catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 404 });
    expect((err as Error).message).toMatch(/nada foi registrado/i);
  });

  it('400 e 422 trazem o motivo do servidor', async () => {
    api.POST.mockResolvedValue(reply(422, { error: 'Conta PAID já está quitada.' }));
    await expect(createPayment(body)).rejects.toMatchObject({ status: 422, message: 'Conta PAID já está quitada.' });
  });

  it('502/503/504 sem resposta do backend (gateway): o pagamento pode ter gravado — manda conferir (🟡-2 do qa-redteam)', async () => {
    for (const status of [502, 503, 504]) {
      api.POST.mockResolvedValue(reply(status, undefined));
      await expect(createPayment(body), String(status)).rejects.toMatchObject({ status, message: PAYMENT_UNKNOWN_MESSAGE });
    }
  });

  it('503 do próprio backend (consumo em migração, antes de gravar) segue com o motivo dele', async () => {
    api.POST.mockResolvedValue(reply(503, { error: 'Consumos desta reserva em migração — conta temporariamente indisponível' }));
    await expect(createPayment(body)).rejects.toMatchObject({ status: 503, message: expect.stringMatching(/migração/) });
  });

  it('5xx sem corpo cai na mensagem padrão', async () => {
    api.POST.mockResolvedValue(reply(500, undefined));
    await expect(createPayment(body)).rejects.toMatchObject({ status: 500 });
  });

  it('navegador sem rede: nem tenta, e diz que o pagamento NÃO foi registrado', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    try {
      const err = await createPayment(body).catch((e: unknown) => e);
      expect(err).toMatchObject({ status: 0, message: PAYMENT_OFFLINE_MESSAGE });
      expect(PAYMENT_OFFLINE_MESSAGE).toMatch(/não foi registrado/);
      expect(api.POST).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sem resposta (rede caiu) não diz que falhou: pede para conferir a conta antes de repetir', async () => {
    // O pedido pode ter chegado e gravado. Dizer "falhou" leva a recepção a registrar de novo
    // e cobrar duas vezes (D7).
    api.POST.mockRejectedValue(new TypeError('Failed to fetch'));
    const err = await createPayment(body).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 0, message: PAYMENT_UNKNOWN_MESSAGE });
    expect(PAYMENT_UNKNOWN_MESSAGE).toMatch(/confira a conta/i);
  });
});
