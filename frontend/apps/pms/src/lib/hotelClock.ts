import { useEffect, useState } from 'react';
import { nowTimeHHMM, todayISO } from '@hotel/domain';

/** De quanto em quanto tempo a tela confere o relógio do hotel. */
const CLOCK_REFRESH = 60_000;

export interface HotelClock {
  /** 'yyyy-MM-dd' no fuso do hotel. */
  today: string;
  /** 'HH:mm' no fuso do hotel. */
  time: string;
}

function readClock(): HotelClock {
  return { today: todayISO(), time: nowTimeHHMM() };
}

/**
 * O dia e a hora do hotel (America/Sao_Paulo), conferidos a cada minuto: a tela aberta à
 * meia-noite passa para o dia seguinte sozinha, e a chegada no dia da saída deixa de valer quando
 * passa o horário de saída do hotel (T-12.2). Usado pelo painel Hoje e pelo detalhe da reserva.
 */
export function useHotelClock(): HotelClock {
  const [clock, setClock] = useState(readClock);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(readClock()), CLOCK_REFRESH);
    return () => window.clearInterval(timer);
  }, []);
  return clock;
}
