import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DEFAULT_CHECK_OUT_TIME, formatDateBR, type CheckInClock } from '@hotel/domain';
import { Button, ErrorState, Notice, PageHeader, Spinner, cn } from '@hotel/ui';

import { useOccupancy } from '../analytics/index.js';
import { useMyTenant } from '../tenant/index.js';
import { REFRESH, useArrivals, useInHouse, useTodayAlerts } from './queries.js';
import { arrivalRows, departureRows, departuresError, formatPercent, inHouseRows, isStale, loadState, soldToday } from './todayLogic.js';
import { TodayBlock } from './components/TodayBlock.js';
import { StaleNotice } from './components/StaleNotice.js';
import { TodayCounters, type Counter } from './components/TodayCounters.js';
import { ArrivalItem, CleaningItem, DepartureItem, InHouseItem, RowList, type Feedback } from './components/rows.js';
import { ButtonLink } from '../../components/links.js';
import { ConnectionBanner, OfflineStrip } from '../../components/ConnectionBanner.js';
import { useOnline } from '../../lib/online.js';
import { useHotelClock } from '../../lib/hotelClock.js';

const NO_IDS: ReadonlySet<string> = new Set();

/**
 * Painel "Hoje" (T-05.3, CA-05.3.a a g) — a tela inicial da recepção, que o gerente também abre
 * no celular. Ordem dos blocos FIXA (D-4): números do dia, atenção, chegadas, saídas, na casa,
 * em limpeza. Cada bloco carrega e falha sozinho.
 */
export function TodayPage() {
  const { today, time } = useHotelClock();
  // Horário de saída do hotel: sem ele, a chegada no dia da saída vale até 12:00, como no backend.
  const checkOutTime = useMyTenant().data?.check_out_time ?? DEFAULT_CHECK_OUT_TIME;
  const clock = useMemo<CheckInClock>(() => ({ time, checkOutTime }), [time, checkOutTime]);
  const inHouse = useInHouse();
  const arrivals = useArrivals(today);
  const alerts = useTodayAlerts();
  // Mesmo ritmo das outras consultas do painel (CA-11.g): sem isso, os cartões só mudavam com a
  // ação feita nesta aba, e o check-in de outro recepcionista não aparecia.
  const occupancy = useOccupancy(today, { refetchInterval: REFRESH });
  const online = useOnline();
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  // Sucesso some sozinho (a lista já mostra o novo estado); erro fica até a pessoa fechar.
  useEffect(() => {
    if (feedback?.kind !== 'success') return;
    const timer = window.setTimeout(() => setFeedback(null), 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const noShowIds = alerts.data?.noShowIds ?? NO_IDS;
  const arrivalList = useMemo(() => arrivalRows(arrivals.data?.data ?? [], today, noShowIds, clock), [arrivals.data, today, noShowIds, clock]);
  const departureList = useMemo(() => departureRows(inHouse.data?.data ?? [], today), [inHouse.data, today]);
  const inHouseList = useMemo(() => inHouseRows(inHouse.data?.data ?? []), [inHouse.data]);
  const cleaning = alerts.data?.cleaning ?? [];

  const occ = occupancy.data;
  const counters: Counter[] = [
    {
      id: 'sold',
      label: 'Vendidos hoje',
      value: occ?.occupied !== undefined && arrivals.data ? String(soldToday(occ.occupied, arrivalList)) : null,
      hint: 'ocupados + chegadas de hoje',
    },
    { id: 'occupied', label: 'Ocupados', value: occ?.occupied !== undefined ? String(occ.occupied) : null, hint: 'agora' },
    { id: 'free', label: 'Livres', value: occ?.available !== undefined ? String(occ.available) : null, hint: 'prontos para vender' },
    { id: 'cleaning', label: 'Em limpeza', value: occ?.cleaning !== undefined ? String(occ.cleaning) : null, hint: 'saíram, não liberados' },
    {
      id: 'rate',
      label: 'Ocupação',
      value: occ?.occupancy_rate !== undefined ? formatPercent(occ.occupancy_rate) : null,
      hint: occ?.total_rooms !== undefined ? `de ${occ.total_rooms} quartos` : 'do hotel',
    },
  ];

  // Sem rede (CA-11.h): bloco sem dado diz "sem conexão" em vez de "Carregando…" sem fim. O erro
  // também só aparece sem dado: com Wi-Fi sem internet o onlineManager diz online, o refetch do
  // minuto falha, e a lista já carregada era trocada pelo erro (🟡-2 do qa-redteam de 22/11).
  const arrivalsLoad = loadState(arrivals);
  const inHouseLoad = loadState(inHouse);
  const alertsLoad = loadState(alerts);
  const occupancyLoad = loadState(occupancy);
  // A outra metade do 🟡-2: o dado fica, mas o bloco avisa que pode estar velho (isStale).
  const stale = (q: Parameters<typeof isStale>[0]) => isStale(q, online);

  const noShowCount = arrivalList.filter((a) => a.noShowRisk).length;
  const lateDepartures = departureList.filter((d) => d.late).length;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader title="Hoje" context={formatDateBR(today)} />

      {/* Mesmo tom e ícone da faixa da comanda; o texto é do painel, que não tem fila. */}
      <ConnectionBanner offline={!online}>
        <OfflineStrip>
          <span className="font-semibold">Sem conexão:</span> o painel mostra o último dado carregado e atualiza quando a rede voltar.
        </OfflineStrip>
      </ConnectionBanner>

      <TodayCounters
        counters={counters}
        busy={occupancyLoad.isLoading || arrivalsLoad.isLoading}
        offline={occupancyLoad.isOffline}
        error={occupancy.data ? null : occupancy.error}
        stale={stale(occupancy)}
        onRetry={() => occupancy.refetch()}
      />

      {/* Fixo no alto da área visível: no celular a ação acontece lá embaixo da lista, e o
          resultado precisa aparecer onde o olho está — a linha some quando a lista recarrega. */}
      {feedback && (
        <div className="sticky top-2 z-20 flex items-start gap-2 rounded-md bg-white shadow-md">
          <div className="min-w-0 flex-1">
            <Notice tone={feedback.kind === 'error' ? 'error' : 'success'}>{feedback.text}</Notice>
          </div>
          <Button variant="ghost" className="shrink-0 xl:h-9 xl:min-h-0 xl:text-sm" onClick={() => setFeedback(null)}>
            Fechar
          </Button>
        </div>
      )}

      {/* Atenção (CA-05.3.c): o que pede ação agora, com cor + rótulo. */}
      <section aria-labelledby="atencao-titulo" className="rounded-lg border border-gray-200 bg-white p-4">
        <h2 id="atencao-titulo" className="text-section text-gray-900">
          Atenção
        </h2>
        {alertsLoad.isOffline ? (
          <p className="py-2 text-sm text-gray-700">Sem conexão. Os alertas aparecem quando a rede voltar.</p>
        ) : alerts.isPending ? (
          <Spinner label="Carregando alertas…" />
        ) : alerts.isError && !alerts.data ? (
          <ErrorState message={alerts.error.message} onRetry={() => alerts.refetch()} />
        ) : (
          <>
            {stale(alerts) && <StaleNotice onRetry={() => alerts.refetch()} />}
            <ul className="mt-2 flex flex-col gap-1 text-sm text-gray-800 sm:flex-row sm:flex-wrap sm:gap-x-6">
              <AttentionItem tone="maintenance" count={noShowCount} href="#chegadas-titulo" one="chegada sem pagamento — risco de no-show" many="chegadas sem pagamento — risco de no-show" />
              <AttentionItem tone="cleaning" count={lateDepartures} href="#saidas-titulo" one="saída atrasada" many="saídas atrasadas" />
              <AttentionItem tone="cleaning" count={cleaning.length} href="#limpeza-titulo" one="quarto em limpeza" many="quartos em limpeza" />
              <AttentionItem tone="booked" count={alerts.data.pendingTooLong} to="/reservas" one="reserva pendente há mais de 48 h" many="reservas pendentes há mais de 48 h" />
              {noShowCount + lateDepartures + cleaning.length + alerts.data.pendingTooLong === 0 && (
                <li className="py-2 text-gray-700">Nada pedindo atenção agora.</li>
              )}
            </ul>
          </>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <TodayBlock
          id="chegadas"
          title="Chegadas"
          caption="Entrada hoje, ainda sem check-in — e as atrasadas"
          count={arrivals.data ? arrivalList.length : undefined}
          isLoading={arrivalsLoad.isLoading}
          isOffline={arrivalsLoad.isOffline}
          error={arrivals.data ? null : arrivals.error}
          stale={stale(arrivals)}
          onRetry={() => arrivals.refetch()}
          isEmpty={arrivalList.length === 0}
          empty={{
            title: 'Nenhuma chegada para hoje.',
            description: 'Quem chegar sem reserva entra por uma reserva nova.',
            action: <ButtonLink to="/reservas/nova">Nova reserva</ButtonLink>,
          }}
          truncated={arrivals.data && { shown: arrivals.data.data.length, total: arrivals.data.total }}
        >
          <RowList items={arrivalList}>
            {(row) => <ArrivalItem key={row.reservation.id} row={row} today={today} clock={clock} onResult={setFeedback} />}
          </RowList>
        </TodayBlock>

        <TodayBlock
          id="saidas"
          title="Saídas"
          caption="Saída hoje — e as atrasadas, que continuam na casa"
          count={inHouse.data ? departureList.length : undefined}
          isLoading={inHouseLoad.isLoading}
          isOffline={inHouseLoad.isOffline}
          error={inHouse.data ? null : departuresError(inHouse.error)}
          stale={stale(inHouse)}
          onRetry={() => inHouse.refetch()}
          isEmpty={departureList.length === 0}
          empty={{ title: 'Nenhuma saída hoje.', description: 'Os hóspedes com saída marcada para hoje aparecem aqui.' }}
          truncated={inHouse.data && { shown: inHouse.data.data.length, total: inHouse.data.total }}
        >
          <RowList items={departureList}>
            {(row) => <DepartureItem key={row.reservation.id} row={row} onResult={setFeedback} />}
          </RowList>
        </TodayBlock>

        <TodayBlock
          id="na-casa"
          title="Na casa"
          caption="Hóspedes com check-in feito"
          count={inHouse.data ? inHouseList.length : undefined}
          isLoading={inHouseLoad.isLoading}
          isOffline={inHouseLoad.isOffline}
          error={inHouse.data ? null : inHouse.error}
          stale={stale(inHouse)}
          onRetry={() => inHouse.refetch()}
          isEmpty={inHouseList.length === 0}
          empty={{ title: 'Nenhum hóspede na casa.', description: 'Quem fizer check-in aparece aqui.' }}
        >
          <RowList items={inHouseList}>
            {(r) => <InHouseItem key={r.id} reservation={r} />}
          </RowList>
        </TodayBlock>

        <TodayBlock
          id="limpeza"
          title="Em limpeza"
          caption="Quartos que saíram e ainda não voltaram para a venda"
          count={alerts.data ? cleaning.length : undefined}
          isLoading={alertsLoad.isLoading}
          isOffline={alertsLoad.isOffline}
          error={alerts.data ? null : alerts.error}
          stale={stale(alerts)}
          onRetry={() => alerts.refetch()}
          isEmpty={cleaning.length === 0}
          empty={{ title: 'Nenhum quarto em limpeza.', description: 'O quarto entra aqui no check-out.' }}
        >
          <RowList items={cleaning}>
            {(room) => <CleaningItem key={room.id} room={room} onResult={setFeedback} />}
          </RowList>
        </TodayBlock>
      </div>
    </div>
  );
}

const DOT = { maintenance: 'bg-status-maintenance', cleaning: 'bg-status-cleaning', booked: 'bg-status-booked' } as const;

/** Uma linha da faixa de atenção: ponto + contagem + rótulo; zero não aparece. */
function AttentionItem({
  tone,
  count,
  one,
  many,
  href,
  to,
}: {
  tone: keyof typeof DOT;
  count: number;
  one: string;
  many: string;
  href?: string;
  to?: string;
}) {
  if (count === 0) return null;
  const content = (
    <>
        <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', DOT[tone])} aria-hidden="true" />
        <span>
          <strong className="tabular-nums">{count}</strong> {count === 1 ? one : many}
        </span>
    </>
  );
  const linkClass = 'inline-flex min-h-touch items-center gap-2 hover:underline xl:min-h-0 xl:py-1';
  return (
    <li>
      {to ? (
        <Link to={to} className={linkClass}>
          {content}
        </Link>
      ) : (
        <a href={href} className={linkClass}>
          {content}
        </a>
      )}
    </li>
  );
}
