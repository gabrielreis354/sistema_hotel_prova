import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, EmptyState, ErrorState, Input, PageHeader, Spinner } from '@hotel/ui';
import { useOpenAccounts } from './queries.js';
import { useAuthStore } from '../../stores/auth.js';
import { useQueueEntries, useQueueRunner } from './queueStore.js';
import { pendingFor } from './queueCore.js';
import { filterAccounts, openedAtLabel, sortAccounts } from './accountFilter.js';
import { receiveLabel } from './accountTotals.js';
import { InfoNotice } from '../../components/InfoNotice.js';
import { OpenAccountForm } from './components/OpenAccountForm.js';
import { StickyFooter } from './components/StickyFooter.js';

/**
 * Tela inicial do garçom: as contas abertas, sem tela intermediária (CA-05.5.a). Um toque na
 * conta abre o cardápio. "Abrir conta" fica embaixo, ao alcance do polegar (CA-05.5.i).
 *
 * Ordem estável (contas do turno antes das suítes; a mais antiga primeiro dentro de cada grupo)
 * e a hora de abertura em cada linha: duas "Mesa 3" ficam distinguíveis e a lista não se mexe
 * quando alguém abre conta (P1 da revisão Impeccable, 🟡-5 do qa-redteam).
 */
export function AccountsListPage() {
  useQueueRunner();
  const navigate = useNavigate();
  const location = useLocation();
  // Aviso de "conta fechada" que o fechamento deixa ao voltar, com o saldo e o caminho para a
  // conta fechada (🟡-1). Lido uma vez e tirado do histórico, para não reaparecer num recarregar.
  const [closed] = useState(() => location.state as { notice?: string; closedId?: string; receiveAt?: string | null } | null);
  const notice = closed?.notice;
  useEffect(() => {
    if (notice) navigate(location.pathname, { replace: true, state: null });
  }, [notice, navigate, location.pathname]);
  const { data, isLoading, isError, fetchStatus, refetch } = useOpenAccounts();
  const userId = useAuthStore((s) => s.user?.id);
  const entries = useQueueEntries();
  const mine = useMemo(() => entries.filter((e) => e.ownerId === userId), [entries, userId]);
  // Lançamentos de outro usuário neste aparelho só saem quando ele logar de novo (🟡-4).
  const others = entries.filter((e) => e.ownerId !== userId && pendingFor([e], e.accountId).length > 0);
  const othersWaiting = others.length;
  // Em quais contas (o rótulo é da conta, sem dado do hóspede — D-15).
  // Só com a lista carregada: antes disso, uma conta que ainda não chegou pareceria fechada.
  const othersAccounts = data
    ? [...new Set(others.map((e) => data.find((a) => a.id === e.accountId)?.label ?? 'conta já fechada'))]
    : [];
  const [term, setTerm] = useState('');
  const [opening, setOpening] = useState(false);
  // Ao cancelar o formulário, o foco volta ao "Abrir conta" visível (cabeçalho no lg+, pé abaixo
  // disso); antes caía no body (repasse de 26/11 e 🟢 do qa-redteam da largura das listas).
  const headerOpenRef = useRef<HTMLButtonElement>(null);
  const footerOpenRef = useRef<HTMLButtonElement>(null);
  const [returnFocus, setReturnFocus] = useState(false);
  useEffect(() => {
    if (!returnFocus || opening) return;
    setReturnFocus(false);
    const visible = [headerOpenRef.current, footerOpenRef.current].find((b) => b && b.offsetParent !== null);
    visible?.focus();
  }, [returnFocus, opening]);
  const filtered = useMemo(() => sortAccounts(filterAccounts(data ?? [], term)), [data, term]);


  return (
    // Na coluna inteira, como o Hoje (R-7 revista em 26/11). No computador as contas viram grade e o
    // "Abrir conta" sobe para o cabeçalho, como o "Nova reserva"; no celular e no tablet segue no pé.
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Comanda"
        // O invólucro some junto abaixo do lg: vazio, ele somava o gap embaixo do título (🟢 do qa-redteam).
        actionClassName="hidden lg:flex"
        action={
          (data?.length ?? 0) > 0 && !opening ? (
            <Button ref={headerOpenRef} size="compact" onClick={() => setOpening(true)}>
              Abrir conta
            </Button>
          ) : undefined
        }
      />

      {notice && (
        <InfoNotice focus>
          {notice}{' '}
          {closed?.closedId && (
            <Link to={`/comanda/${closed.closedId}`} className="inline-flex min-h-touch items-center font-medium text-brand underline">
              Ver conta fechada
            </Link>
          )}
          {/* Saldo em aberto: o caminho para receber, na reserva (C-19) ou na própria mesa (16/11). */}
          {closed?.receiveAt && (
            <Link to={closed.receiveAt} className="ml-3 inline-flex min-h-touch items-center font-medium text-brand underline">
              {receiveLabel(closed.receiveAt)}
            </Link>
          )}
        </InfoNotice>
      )}

      {othersWaiting > 0 && (
        <InfoNotice>
          {othersWaiting === 1 ? 'Há 1 lançamento' : `Há ${othersWaiting} lançamentos`} de outro usuário
          esperando neste aparelho{othersAccounts.length > 0 && ` (${othersAccounts.join(', ')})`}. Eles só são enviados quando essa pessoa entrar de
          novo — não feche essas contas antes.
        </InfoNotice>
      )}

      {/* Rede ruim não apaga a lista já carregada (🟡-3): só avisa. */}
      {!data && isLoading && <Spinner label="Carregando contas…" />}
      {!data && fetchStatus === 'paused' && (
        <ErrorState message="Sem conexão. As contas aparecem quando a rede voltar." onRetry={() => refetch()} />
      )}
      {!data && isError && <ErrorState message="Não foi possível carregar as contas." onRetry={() => refetch()} />}
      {data && (isError || fetchStatus === 'paused') && (
        <p role="status" className="text-xs text-gray-600">Sem conexão com o sistema: mostrando a última lista.</p>
      )}

      {data && data.length === 0 && !opening && (
        <EmptyState
          title="Nenhuma conta aberta"
          description="Abra uma mesa ou um balcão. A conta da suíte abre sozinha no check-in."
          action={<Button onClick={() => setOpening(true)}>Abrir conta</Button>}
        />
      )}

      {data && data.length > 0 && (
        <>
          <Input
            type="search"
            aria-label="Buscar conta"
            placeholder="Buscar por mesa, suíte ou nome"
            className="min-h-touch lg:max-w-xl"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          {filtered.length === 0 ? (
            <p className="px-1 text-sm text-gray-500">Nenhuma conta corresponde à busca.</p>
          ) : (
            <ul
              aria-label="Contas abertas"
              className="divide-gray-100 rounded-lg border border-gray-200 bg-white max-lg:divide-y lg:grid lg:grid-cols-2 lg:gap-3 lg:border-0 lg:bg-transparent xl:grid-cols-3"
            >
              {filtered.map((account) => {
                const waiting = pendingFor(mine, account.id ?? '').length;
                return (
                  <li key={account.id} className="lg:rounded-lg lg:border lg:border-gray-200 lg:bg-white">
                    <Link
                      to={`/comanda/${account.id}`}
                      className="flex min-h-touch items-center justify-between gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand active:bg-gray-100 lg:rounded-lg [@media(hover:hover)]:hover:bg-gray-50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{account.label}</span>
                        <span className="text-xs text-gray-600">{openedAtLabel(account.opened_at)}</span>
                      </span>
                      {waiting > 0 && (
                        <span className="shrink-0 text-xs text-gray-600">
                          {waiting} na fila
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {/* O formulário abre no fim da lista, no fluxo (o autoFocus o traz à vista). O botão fica preso ao pé
          da tela, ao alcance do polegar com qualquer número de contas (CA-05.5.i; P1 do critique da F6). */}
      {opening ? (
        // Formulário com largura de leitura mesmo com a lista na coluna inteira (R-7; 🟡1 do qa-redteam).
        <div className="pt-1 lg:max-w-xl">
          <OpenAccountForm
            openAccounts={data ?? []}
            onCancel={() => {
              setOpening(false);
              setReturnFocus(true);
            }}
            onOpened={(account) => navigate(`/comanda/${account.id}`)}
          />
        </div>
      ) : (
        (data?.length ?? 0) > 0 && (
          <StickyFooter className="lg:hidden">
            <Button ref={footerOpenRef} block onClick={() => setOpening(true)}>
              Abrir conta
            </Button>
          </StickyFooter>
        )
      )}
    </div>
  );
}
