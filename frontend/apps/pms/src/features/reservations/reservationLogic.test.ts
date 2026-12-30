import { describe, it, expect } from 'vitest';
import {
  shortPeriod,
  nextTab,
  primaryAction,
  buildBillTimeline,
  guestDraftFromTerm,
  maskCpf,
  officialBalanceCents,
  pageCount,
  presetRange,
  quoteStay,
  receiptEntries,
  reservationActions,
  roomConflictMessage,
  splitLodging,
  pastCheckInError,
} from './reservationLogic.js';

const standard = { id: 'r1', number: '101', category: { name: 'Standard', price_per_night: '150.00' } };
const luxo = { id: 'r2', number: '201', category: { name: 'Luxo', price_per_night: '333.33' } };

describe('quoteStay — valor e diárias antes de confirmar', () => {
  it('multiplica a tarifa de cada quarto pelas noites, em centavos', () => {
    const q = quoteStay([standard, luxo], '2026-10-22', '2026-10-25');
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    expect(q.nights).toBe(3);
    expect(q.lines.map((l) => l.subtotalCents)).toEqual([45000, 99999]);
    expect(q.totalCents).toBe(144999);
  });

  it('conta noites como dias de calendário do hotel, inclusive na virada de mês e de ano', () => {
    expect(quoteStay([standard], '2026-10-30', '2026-11-02')).toMatchObject({ ok: true, nights: 3 });
    expect(quoteStay([standard], '2026-12-31', '2027-01-01')).toMatchObject({ ok: true, nights: 1, totalCents: 15000 });
  });

  it('recusa período invertido, data vazia e falta de quarto com o motivo', () => {
    expect(quoteStay([standard], '2026-10-25', '2026-10-22')).toEqual({
      ok: false,
      reason: 'A saída precisa ser depois da entrada.',
    });
    expect(quoteStay([standard], '', '2026-10-22')).toMatchObject({ ok: false });
    expect(quoteStay([], '2026-10-22', '2026-10-23')).toEqual({ ok: false, reason: 'Escolha ao menos um quarto.' });
  });

  it('recusa quarto sem tarifa em vez de somar zero', () => {
    const q = quoteStay([{ id: 'x', number: '9', category: null }], '2026-10-22', '2026-10-23');
    expect(q).toMatchObject({ ok: false });
  });
});

describe('reservationActions — ação desabilitada sempre traz o motivo', () => {
  it('CONFIRMED: check-in e cancelar habilitados; check-out com motivo', () => {
    const a = reservationActions('CONFIRMED');
    expect(a.checkIn).toEqual({ enabled: true });
    expect(a.cancel).toEqual({ enabled: true });
    expect(a.checkOut.enabled).toBe(false);
    expect(a.checkOut.reason).toMatch(/depois do check-in/);
  });

  it('CHECKED_IN: só check-out; cancelar explica que o hóspede está no quarto', () => {
    const a = reservationActions('CHECKED_IN');
    expect(a.checkOut.enabled).toBe(true);
    expect(a.checkIn.enabled).toBe(false);
    expect(a.cancel.reason).toMatch(/Hóspede no quarto/);
  });

  it('estados finais desabilitam tudo, cada um com motivo', () => {
    for (const status of ['CHECKED_OUT', 'CANCELLED']) {
      const a = reservationActions(status);
      for (const s of [a.checkIn, a.checkOut, a.cancel]) {
        expect(s.enabled).toBe(false);
        expect(s.reason?.length).toBeGreaterThan(0);
      }
    }
  });

  it('PENDING habilita check-in direto (walk-in, decisão de 24/10/2026) e cancelar', () => {
    const a = reservationActions('PENDING');
    expect(a.checkIn).toEqual({ enabled: true });
    expect(a.cancel).toEqual({ enabled: true });
    expect(a.checkOut).toEqual({ enabled: false, reason: 'Check-out só depois do check-in.' });
  });

  it('status desconhecido é fail-safe: tudo desabilitado', () => {
    const a = reservationActions('NO_SHOW');
    expect([a.checkIn.enabled, a.checkOut.enabled, a.cancel.enabled]).toEqual([false, false, false]);
    expect(reservationActions(undefined).checkIn.reason).toMatch(/desconhecida/);
  });
});

describe('splitLodging', () => {
  it('distribui o resto em centavos pelas primeiras noites e soma o total', () => {
    expect(splitLodging(100000, 3)).toEqual([33334, 33333, 33333]);
    expect(splitLodging(45000, 3)).toEqual([15000, 15000, 15000]);
    expect(splitLodging(45000, 0)).toEqual([]);
  });
});

describe('buildBillTimeline — conta em linha do tempo', () => {
  const bill = {
    status: 'CHECKED_IN',
    check_in_date: '2026-10-22',
    check_out_date: '2026-10-24',
    room_total: 300,
    balance_due: 235.5,
    consumptions: [{ id: 'c1', description: 'Água', amount: 5.5, consumed_at: '2026-10-22T18:30:00.000Z' }],
    payments: [
      { id: 'p1', amount: 70, method: 'CASH', kind: 'DEPOSIT', status: 'PAID', paid_at: '2026-10-22T15:00:00.000Z' },
      { id: 'p2', amount: 50, method: 'PIX', kind: 'BALANCE', status: 'PENDING', paid_at: null },
    ],
  };

  it('ordena diárias, consumos e pagamentos no tempo, com saldo correndo', () => {
    const t = buildBillTimeline(bill);
    expect(t.entries.map((e) => e.key)).toEqual([
      'lodging-2026-10-22',
      'payment-p1',
      'consumption-c1',
      'lodging-2026-10-23',
      'payment-p2',
    ]);
    expect(t.entries.map((e) => e.balanceCents)).toEqual([15000, 8000, 8550, 23550, 23550]);
  });

  it('pagamento não confirmado aparece, mas não abate o saldo', () => {
    const t = buildBillTimeline(bill);
    const pix = t.entries.find((e) => e.key === 'payment-p2');
    expect(pix?.notCounted).toBe(true);
    expect(pix?.label).toMatch(/aguardando confirmação/);
    expect(t.pendingCents).toBe(5000);
    expect(t.paidCents).toBe(7000);
    expect(t.chargesCents).toBe(30550);
  });

  it('PIX expirado ou falho aparece, não abate e NÃO soma em "aguardando" (igual ao total_pending)', () => {
    const t = buildBillTimeline({
      ...bill,
      payments: [
        { id: 'e1', amount: 100, method: 'PIX', kind: 'DEPOSIT', status: 'EXPIRED', paid_at: null },
        { id: 'f1', amount: 40, method: 'PIX', kind: 'BALANCE', status: 'FAILED', paid_at: null },
        { id: 'k1', amount: 100, method: 'CASH', kind: 'FULL', status: 'PAID', paid_at: '2026-10-22T15:00:00.000Z' },
      ],
    });
    expect(t.pendingCents).toBe(0);
    expect(t.paidCents).toBe(10000);
    const expired = t.entries.find((e) => e.key === 'payment-e1');
    expect(expired).toMatchObject({ notCounted: true, awaiting: false });
    expect(expired?.label).toMatch(/expirado/);
    expect(t.entries.find((e) => e.key === 'payment-f1')?.label).toMatch(/falhou/);
    expect(t.balanceCents).toBe(30550 - 10000);
  });

  it('estorno (VOIDED): rótulo "estornado" com o motivo, não abate, não soma e fica fora do comprovante', () => {
    const t = buildBillTimeline({
      ...bill,
      payments: [
        {
          id: 'v1',
          amount: 200,
          method: 'CARTAO_CREDITO',
          kind: 'FULL',
          status: 'VOIDED',
          paid_at: '2026-10-22T14:00:00.000Z',
          void_reason: 'lançado no quarto errado',
        },
        { id: 'k1', amount: 200, method: 'DINHEIRO', kind: 'FULL', status: 'PAID', paid_at: '2026-10-22T15:00:00.000Z' },
        { id: 'e1', amount: 50, method: 'PIX', kind: 'DEPOSIT', status: 'EXPIRED', paid_at: null },
        { id: 'p1', amount: 30, method: 'PIX', kind: 'BALANCE', status: 'PENDING', paid_at: null },
      ],
    });
    const voided = t.entries.find((e) => e.key === 'payment-v1');
    expect(voided).toMatchObject({ voided: true, notCounted: true, awaiting: false, onReceipt: false });
    expect(voided?.label).toBe('Pagamento · Cartão de crédito (estornado: lançado no quarto errado)');
    expect(t.paidCents).toBe(20000);
    expect(t.pendingCents).toBe(3000);
    expect(t.balanceCents).toBe(30550 - 20000);
    // Comprovante: diárias, consumo, o PAID e o PIX pendente; nada de estorno nem de PIX morto.
    expect(receiptEntries(t).map((e) => e.key)).toEqual([
      'lodging-2026-10-22',
      'payment-k1',
      'consumption-c1',
      'lodging-2026-10-23',
      'payment-p1',
    ]);
  });

  // QA de 24/11 (🟡-1): "Caipirinha R$ 66,00" para 3 caipirinhas de R$ 22,00 parecia preço errado.
  it('consumo com mais de uma unidade diz a quantidade no rótulo; uma unidade fica como antes', () => {
    const t = buildBillTimeline({
      ...bill,
      consumptions: [
        { id: 'c3', description: 'Caipirinha', quantity: 3, unit_price: 22, amount: 66, consumed_at: '2026-10-22T19:00:00.000Z' },
        { id: 'c4', description: 'Água', quantity: 1, unit_price: 5.5, amount: 5.5, consumed_at: '2026-10-22T19:05:00.000Z' },
        { id: 'c5', description: 'Suco', amount: 8, consumed_at: '2026-10-22T19:10:00.000Z' },
      ],
      voided_consumptions: [
        { id: 'x9', description: 'Vinho', quantity: 2, amount: 180, consumed_at: '2026-10-22T20:00:00.000Z', deleted_by: { name: 'Ana' } },
      ],
    });
    const label = (key: string) => t.entries.find((e) => e.key === key)?.label;
    expect(label('consumption-c3')).toBe('3 × Caipirinha');
    expect(label('consumption-c4')).toBe('Água');
    expect(label('consumption-c5')).toBe('Suco'); // resposta sem quantity (versão antiga do servidor)
    expect(label('voided-consumption-x9')).toBe('2 × Vinho (estornado por Ana)');
  });

  // CA-05.2.j: consumo estornado aparece para a equipe com quem autorizou, mas nunca pesa na conta.
  describe('consumo estornado (CA-05.2.j)', () => {
    const voided = {
      ...bill,
      voided_consumptions: [
        {
          id: 'x1',
          description: 'Jantar',
          amount: 120,
          consumed_at: '2026-10-22T20:00:00.000Z',
          deleted_at: '2026-10-23T09:00:00.000Z',
          deleted_by: { id: 'u-1', name: 'Ana' },
        },
        {
          id: 'x2',
          description: 'Frigobar',
          amount: 15,
          consumed_at: '2026-10-23T10:00:00.000Z',
          deleted_at: '2026-10-23T11:00:00.000Z',
          deleted_by: null,
        },
      ],
    };

    it('aparece na data do lançamento, riscado, com quem autorizou', () => {
      const t = buildBillTimeline(voided);
      const jantar = t.entries.find((e) => e.key === 'voided-consumption-x1');
      expect(jantar).toMatchObject({
        kind: 'consumption',
        label: 'Jantar (estornado por Ana)',
        amountCents: 12000,
        voided: true,
        notCounted: true,
        awaiting: false,
        onReceipt: false,
      });
      expect(jantar?.at?.toISOString()).toBe('2026-10-22T20:00:00.000Z');
      expect(t.entries.map((e) => e.key)).toEqual([
        'lodging-2026-10-22',
        'payment-p1',
        'consumption-c1',
        'voided-consumption-x1',
        'lodging-2026-10-23',
        'voided-consumption-x2',
        'payment-p2',
      ]);
    });

    it('sem registro de quem autorizou, diz isso em vez de inventar um nome', () => {
      const t = buildBillTimeline(voided);
      expect(t.entries.find((e) => e.key === 'voided-consumption-x2')?.label).toBe(
        'Frigobar (estornado, sem registro de quem autorizou)',
      );
    });

    it('nome em branco vale como sem registro, e consumo sem descrição vira "Consumo"', () => {
      const t = buildBillTimeline({
        ...bill,
        voided_consumptions: [
          { id: 'x3', amount: 10, consumed_at: '2026-10-22T21:00:00.000Z', deleted_by: { name: '   ' } },
        ],
      });
      expect(t.entries.find((e) => e.key === 'voided-consumption-x3')?.label).toBe(
        'Consumo (estornado, sem registro de quem autorizou)',
      );
    });

    it('lista vazia, como a API manda sem estorno, não muda nada', () => {
      expect(buildBillTimeline({ ...bill, voided_consumptions: [] })).toEqual(buildBillTimeline(bill));
    });

    it('não entra em cobranças, no saldo nem no comprovante', () => {
      const semEstorno = buildBillTimeline(bill);
      const t = buildBillTimeline(voided);
      expect(t.chargesCents).toBe(semEstorno.chargesCents);
      expect(t.balanceCents).toBe(semEstorno.balanceCents);
      expect(t.entries.find((e) => e.key === 'voided-consumption-x1')?.balanceCents).toBe(8550);
      expect(receiptEntries(t).map((e) => e.key)).toEqual(receiptEntries(semEstorno).map((e) => e.key));
    });
  });

  it('métodos da T-06.13 e status desconhecido nunca saem como enum cru', () => {
    const t = buildBillTimeline({
      ...bill,
      payments: [
        { id: 'd1', amount: 10, method: 'CARTAO_DEBITO', kind: 'FULL', status: 'PAID', paid_at: '2026-10-22T15:00:00.000Z' },
        { id: 'x1', amount: 10, method: 'PIX', kind: 'FULL', status: 'REFUNDED', paid_at: '2026-10-22T16:00:00.000Z' },
      ],
    });
    expect(t.entries.find((e) => e.key === 'payment-d1')?.label).toBe('Pagamento · Cartão de débito');
    expect(t.entries.find((e) => e.key === 'payment-x1')?.label).toBe('Pagamento · PIX (situação desconhecida)');
  });

  it('o saldo da linha do tempo bate com o balance_due do servidor', () => {
    expect(buildBillTimeline(bill).balanceCents).toBe(officialBalanceCents(bill));
  });

  it('reserva cancelada (room_total 0) não gera diária', () => {
    const t = buildBillTimeline({ ...bill, room_total: 0, consumptions: [], payments: [] });
    expect(t.entries).toEqual([]);
    expect(t.balanceCents).toBe(0);
  });
});

describe('filtro de período e paginação', () => {
  it('presets partem de hoje', () => {
    expect(presetRange('today', '2026-10-21')).toEqual({ from: '2026-10-21', to: '2026-10-21' });
    expect(presetRange('next7', '2026-10-28')).toEqual({ from: '2026-10-28', to: '2026-11-04' });
  });

  it('pageCount nunca devolve zero', () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(41, 20)).toBe(3);
  });
});

describe('roomConflictMessage — 409 fala o número do quarto', () => {
  const selected = [
    { id: 'r1', number: '101' },
    { id: 'r2', number: '201' },
  ];
  it('nomeia um ou vários quartos perdidos', () => {
    expect(roomConflictMessage(selected, ['r2'])).toBe(
      'Outro atendimento acabou de reservar o quarto 201 neste período. Escolha outro quarto livre.',
    );
    expect(roomConflictMessage(selected, ['r1', 'r2'])).toMatch(/os quartos 101, 201/);
  });
  it('sem room_ids conhecidos devolve null (vale a mensagem genérica)', () => {
    expect(roomConflictMessage(selected, [])).toBeNull();
    expect(roomConflictMessage(selected, ['outro'])).toBeNull();
  });
});

describe('maskCpf — comprovante não imprime o CPF inteiro', () => {
  it('mostra só os seis dígitos do meio, com ou sem máscara de entrada', () => {
    expect(maskCpf('123.456.789-00')).toBe('***.456.789-**');
    expect(maskCpf('12345678900')).toBe('***.456.789-**');
  });

  it('omite o que não é CPF de 11 dígitos', () => {
    expect(maskCpf('1234')).toBeNull();
    // Um dígito a menos ou a mais não é CPF: omitir, nunca imprimir uma fatia errada.
    expect(maskCpf('1234567890')).toBeNull();
    expect(maskCpf('123456789001')).toBeNull();
    expect(maskCpf('')).toBeNull();
    expect(maskCpf(null)).toBeNull();
    expect(maskCpf(undefined)).toBeNull();
  });
});

describe('guestDraftFromTerm — o que foi digitado na busca vira o campo do cadastro', () => {
  it('reconhece e-mail, CPF, telefone e nome', () => {
    expect(guestDraftFromTerm('ana@x.com').email).toBe('ana@x.com');
    expect(guestDraftFromTerm('123.456.789-00').cpf).toBe('123.456.789-00');
    expect(guestDraftFromTerm('12345678900').cpf).toBe('12345678900');
    expect(guestDraftFromTerm('(11) 98888-7777').phone).toBe('(11) 98888-7777');
    expect(guestDraftFromTerm('Maria Souza').full_name).toBe('Maria Souza');
    expect(guestDraftFromTerm('  ')).toEqual({ full_name: '', cpf: '', phone: '', email: '' });
  });
});

describe('reservationActions — check-in pela janela de datas (regra de 15/11/2026)', () => {
  const hoje = '2026-11-15';
  it('reserva vencida: check-in desabilitado, motivo manda cancelar, cancelar segue habilitado', () => {
    const a = reservationActions('PENDING', { check_in_date: '2026-09-10', check_out_date: '2026-09-12' }, hoje);
    expect(a.checkIn.enabled).toBe(false);
    expect(a.checkIn.reason).toBe('Reserva vencida: a saída era 12/09/2026. Cancele a reserva em vez de fazer o check-in.');
    expect(a.cancel).toEqual({ enabled: true });
  });
  it('entrada no futuro: check-in desabilitado com a data de entrada', () => {
    const a = reservationActions('CONFIRMED', { check_in_date: '2026-11-20', check_out_date: '2026-11-22' }, hoje);
    expect(a.checkIn).toEqual({ enabled: false, reason: 'Check-in só a partir de 20/11/2026.' });
  });
  it('chegada de hoje e chegada atrasada dentro do período: habilitado', () => {
    expect(reservationActions('PENDING', { check_in_date: hoje, check_out_date: '2026-11-16' }, hoje).checkIn).toEqual({ enabled: true });
    expect(reservationActions('CONFIRMED', { check_in_date: '2026-11-14', check_out_date: '2026-11-16' }, hoje).checkIn).toEqual({ enabled: true });
  });
  it('saída hoje: vencida, e o motivo diz que a saída é hoje', () => {
    const a = reservationActions('PENDING', { check_in_date: '2026-11-14', check_out_date: hoje }, hoje);
    expect(a.checkIn.reason).toBe('Reserva vencida: a saída é hoje. Cancele a reserva em vez de fazer o check-in.');
  });
  it('o motivo do status vem antes do das datas', () => {
    const a = reservationActions('CHECKED_OUT', { check_in_date: '2026-09-10', check_out_date: '2026-09-12' }, hoje);
    expect(a.checkIn.reason).toBe('Estadia encerrada.');
  });
  it('saída hoje com o relógio: madrugada habilita até o horário de saída do hotel (T-12.2)', () => {
    const stay = { check_in_date: '2026-11-14', check_out_date: hoje };
    expect(reservationActions('CONFIRMED', stay, hoje, { time: '01:30', checkOutTime: '12:00' }).checkIn).toEqual({ enabled: true });
    expect(reservationActions('CONFIRMED', stay, hoje, { time: '12:00', checkOutTime: '12:00' }).checkIn.enabled).toBe(false);
  });
});


describe('nextTab — abas da reserva pelo teclado (W3C, decisão de 15/11)', () => {
  it('setas andam em círculo entre Resumo e Conta', () => {
    expect(nextTab('resumo', 'ArrowRight')).toBe('conta');
    expect(nextTab('conta', 'ArrowRight')).toBe('resumo');
    expect(nextTab('resumo', 'ArrowLeft')).toBe('conta');
    expect(nextTab('conta', 'ArrowLeft')).toBe('resumo');
  });

  it('Home vai para a primeira e End para a última', () => {
    expect(nextTab('conta', 'Home')).toBe('resumo');
    expect(nextTab('resumo', 'End')).toBe('conta');
  });

  it('outras teclas não trocam de aba (Tab, Enter e letras seguem o comportamento normal)', () => {
    for (const key of ['Tab', 'Enter', ' ', 'a', 'ArrowDown']) expect(nextTab('resumo', key)).toBeNull();
  });
});

describe('primaryAction — uma ação principal na reserva (T-08.3, CA-08.e e CA-08.f)', () => {
  const today = '2026-12-10';
  const naJanela = { check_in_date: '2026-12-10', check_out_date: '2026-12-12' };
  const futura = { check_in_date: '2026-12-20', check_out_date: '2026-12-22' };
  const primary = (status: string | undefined, stay = naJanela) => primaryAction(reservationActions(status, stay, today));

  it('PENDING (walk-in) e CONFIRMED na janela: o check-in é a principal', () => {
    expect(primary('PENDING')).toBe('check-in');
    expect(primary('CONFIRMED')).toBe('check-in');
  });

  it('CHECKED_IN: o check-out é a principal', () => {
    expect(primary('CHECKED_IN')).toBe('check-out');
  });

  it('fora da janela, encerrada, cancelada ou status desconhecido: nenhuma principal', () => {
    expect(primary('CONFIRMED', futura)).toBeNull();
    expect(primary('CHECKED_OUT')).toBeNull();
    expect(primary('CANCELLED')).toBeNull();
    expect(primary(undefined)).toBeNull();
    expect(primary('QUALQUER')).toBeNull();
  });

  it('CHECKED_IN com saldo a receber: o pagamento é a principal, o check-out desce (decisão de 16/11, CA-08.e)', () => {
    const a = reservationActions('CHECKED_IN', naJanela, today);
    expect(primaryAction(a, { paymentDue: true })).toBeNull();
    expect(primaryAction(a, { paymentDue: false })).toBe('check-out');
  });

  it('saldo a receber não muda o check-in (PENDING e CONFIRMED não recebem pela conta)', () => {
    expect(primaryAction(reservationActions('CONFIRMED', naJanela, today), { paymentDue: true })).toBe('check-in');
  });

  it('cancelar nunca é a principal, mesmo sendo a única ação possível', () => {
    const a = reservationActions('CONFIRMED', futura, today);
    expect(a.cancel.enabled).toBe(true);
    expect(primaryAction(a)).toBeNull();
  });

  it('toda ação indisponível tem motivo em texto (CA-08.f)', () => {
    for (const s of ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', undefined]) {
      const a = reservationActions(s, futura, today);
      for (const st of [a.checkIn, a.checkOut, a.cancel]) if (!st.enabled) expect(st.reason, String(s)).toBeTruthy();
    }
  });
});

describe('pastCheckInError — entrada no passado avisada no campo (QA 24/11, 🟢-5)', () => {
  it('data antes de hoje traz a mensagem; hoje, futuro e campo incompleto não', () => {
    expect(pastCheckInError('2026-11-20', '2026-11-24')).toBe('A entrada (20/11/2026) já passou. Escolha hoje ou uma data futura.');
    expect(pastCheckInError('2026-11-24', '2026-11-24')).toBeNull();
    expect(pastCheckInError('2026-12-01', '2026-11-24')).toBeNull();
    expect(pastCheckInError('', '2026-11-24')).toBeNull();
  });
});

describe('confirmar check-out com saldo em aberto (critique da F4, P1)', async () => {
  const { checkOutConfirmVariant } = await import('./reservationLogic.js');
  it('com saldo a receber e alguém que recebe: secundário, o primário da tela é o pagamento', () => {
    expect(checkOutConfirmVariant(12500, true)).toBe('secondary');
  });
  it('quitada, a devolver, sem quem receba ou sem a conta: primário', () => {
    expect(checkOutConfirmVariant(0, true)).toBe('primary');
    expect(checkOutConfirmVariant(-500, true)).toBe('primary');
    expect(checkOutConfirmVariant(12500, false)).toBe('primary');
    expect(checkOutConfirmVariant(null, true)).toBe('primary');
  });
});

describe('shortPeriod — o ano só aparece quando a virada do ano entra no jogo (decisão de 25/11, F5)', () => {
  it('período e estadia no mesmo ano: sem o ano', () => {
    expect(shortPeriod('2026-11-24', '2026-11-26', '2026-11-20', '2026-11-27')).toBe('24/11 → 26/11');
  });
  it('a estadia atravessa o ano: ano com dois dígitos nas duas pontas', () => {
    expect(shortPeriod('2026-12-30', '2027-01-02', '2027-01-01', '2027-01-07')).toBe('30/12/26 → 02/01/27');
  });
  it('o período filtrado atravessa o ano: todas as linhas ganham o ano, inclusive as de um ano só', () => {
    expect(shortPeriod('2026-12-20', '2026-12-22', '2026-12-15', '2027-01-15')).toBe('20/12/26 → 22/12/26');
  });
  it('sem data: travessão', () => {
    expect(shortPeriod(undefined, '2026-11-26', '2026-11-20', '2026-11-27')).toBe('—');
  });
});
