/**
 * Máquinas de estado de reserva e quarto — a MESMA verdade do backend (CLAUDE.md §3),
 * replicada no frontend para habilitar/desabilitar ações na UI antes de bater no servidor.
 *
 * Regra de ouro: ALLOWLIST (fail-safe). Uma transição não listada é proibida por padrão.
 * O servidor continua sendo a autoridade; isto é só para o botão certo aparecer.
 */

export const RESERVATION_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'CHECKED_IN',
  'CHECKED_OUT',
  'CANCELLED',
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

// PENDING → CONFIRMED → CHECKED_IN → CHECKED_OUT ; PENDING/CONFIRMED → CANCELLED.
// PENDING → CHECKED_IN: hóspede que chega ao balcão sem sinal pago (walk-in). Decisão do
// Gabriel em 24/10/2026, alinhada ao backend (CheckInController aceita PENDING e CONFIRMED).
const RESERVATION_TRANSITIONS: Record<ReservationStatus, ReservationStatus[]> = {
  PENDING: ['CONFIRMED', 'CHECKED_IN', 'CANCELLED'],
  CONFIRMED: ['CHECKED_IN', 'CANCELLED'],
  CHECKED_IN: ['CHECKED_OUT'],
  CHECKED_OUT: [],
  CANCELLED: [],
};

export function canTransitionReservation(from: ReservationStatus, to: ReservationStatus): boolean {
  return RESERVATION_TRANSITIONS[from].includes(to);
}

/** Só PENDING e CONFIRMED podem cancelar (CLAUDE.md). */
export function canCancelReservation(status: ReservationStatus): boolean {
  return canTransitionReservation(status, 'CANCELLED');
}

export function canCheckIn(status: ReservationStatus): boolean {
  return canTransitionReservation(status, 'CHECKED_IN');
}

export function canCheckOut(status: ReservationStatus): boolean {
  return canTransitionReservation(status, 'CHECKED_OUT');
}

/**
 * Janela do check-in pelas datas (regra de 15/11/2026, igual ao backend em
 * app/utils/checkInWindow.js): só quando a entrada já chegou e a saída ainda não. Chegada
 * atrasada dentro do período vale. Datas 'yyyy-MM-dd'; `today` no fuso do hotel (todayISO).
 *
 * No dia da saída, a chegada vale até o horário de saída do hotel (SPEC-12, CA-12.t): passe
 * `time` (agora, 'HH:MM' no fuso do hotel) e `checkOutTime` (o do hotel, ou DEFAULT_CHECK_OUT_TIME).
 * Sem `time`, vale a regra só por data.
 */
export type CheckInWindow = 'OPEN' | 'TOO_EARLY' | 'EXPIRED';

/** Sem horário de saída cadastrado, a chegada de madrugada conta até 12:00 (igual ao backend). */
export const DEFAULT_CHECK_OUT_TIME = '12:00';

/** A hora de agora e o horário de saída do hotel, ambos 'HH:MM' no fuso do hotel. */
export interface CheckInClock {
  time?: string;
  checkOutTime?: string;
}

export function checkInWindow(
  checkIn: string,
  checkOut: string,
  today: string,
  { time, checkOutTime }: CheckInClock = {},
): CheckInWindow {
  if (today < checkIn) return 'TOO_EARLY';
  if (today < checkOut) return 'OPEN';
  if (today === checkOut && time && checkOutTime && time < checkOutTime) return 'OPEN';
  return 'EXPIRED';
}

export const ROOM_STATUSES = ['AVAILABLE', 'OCCUPIED', 'CLEANING', 'MAINTENANCE'] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

// AVAILABLE → OCCUPIED (check-in) → CLEANING (check-out) → AVAILABLE (limpeza concluída).
// MAINTENANCE é bloqueio manual; entra/sai de AVAILABLE, e entra também de CLEANING (defeito
// achado na limpeza — decisão do Gabriel de 04/11/2026).
const ROOM_TRANSITIONS: Record<RoomStatus, RoomStatus[]> = {
  AVAILABLE: ['OCCUPIED', 'MAINTENANCE'],
  OCCUPIED: ['CLEANING'],
  CLEANING: ['AVAILABLE', 'MAINTENANCE'],
  MAINTENANCE: ['AVAILABLE'],
};

export function canTransitionRoom(from: RoomStatus, to: RoomStatus): boolean {
  return ROOM_TRANSITIONS[from].includes(to);
}

/**
 * Chaves dos tokens de cor de status do design system (`status.<key>` em
 * `packages/config/tailwind-preset.js`). Tipadas para que um token inexistente seja erro de
 * compilação, e não um ponto sem cor no build.
 */
export const STATUS_TONES = ['free', 'booked', 'occupied', 'cleaning', 'maintenance'] as const;
export type StatusTone = (typeof STATUS_TONES)[number];

/**
 * Metadados de exibição de cada status de quarto: rótulo PT-BR e a chave do token de cor
 * do design system (`status.<key>` no preset do Tailwind). A cor NUNCA vai sozinha — o
 * componente sempre acompanha o `label`.
 */
export const ROOM_STATUS_META: Record<RoomStatus, { label: string; token: StatusTone }> = {
  AVAILABLE: { label: 'Livre', token: 'free' },
  OCCUPIED: { label: 'Ocupado', token: 'occupied' },
  CLEANING: { label: 'Limpeza', token: 'cleaning' },
  MAINTENANCE: { label: 'Manutenção', token: 'maintenance' },
};

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  PENDING: 'Pendente',
  CONFIRMED: 'Confirmada',
  CHECKED_IN: 'Hospedado',
  CHECKED_OUT: 'Finalizada',
  CANCELLED: 'Cancelada',
};
