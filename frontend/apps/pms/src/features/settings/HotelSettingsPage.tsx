import { useEffect, useState } from 'react';
import { ErrorState, Spinner } from '@hotel/ui';
import { useOnline } from '../../lib/online.js';
import type { Tenant } from '../tenant/index.js';
import { SettingsHeader } from './components/SettingsHeader.js';
import { HotelForm } from './HotelForm.js';
import { useHotelToEdit } from './queries.js';

/** Configurações → Hotel (T-05.8, CA-05.8.b). Só ADMIN: a rota é travada no App.tsx e a API recusa os demais. */
export function HotelSettingsPage() {
  const query = useHotelToEdit();
  const online = useOnline();
  // O formulário abre com o hotel que veio do servidor agora, e não com o do cache. Depois de aberto, uma
  // nova busca não troca o que a pessoa está digitando.
  const [opened, setOpened] = useState<Tenant | null>(null);
  const fresh = query.isFetchedAfterMount && !query.isError ? query.data : undefined;
  useEffect(() => {
    if (!opened && fresh) setOpened(fresh);
  }, [opened, fresh]);

  return (
    <div className="space-y-4">
      <SettingsHeader />
      <div className="max-w-xl">
      {opened ? (
        <HotelForm tenant={opened} />
      ) : query.isError ? (
        <ErrorState message="Não foi possível carregar os dados do hotel. Verifique a conexão e tente de novo." onRetry={() => query.refetch()} />
      ) : online ? (
        <Spinner label="Carregando dados do hotel…" />
      ) : (
        <p className="text-sm text-gray-700">Sem conexão. Os dados do hotel aparecem quando a rede voltar.</p>
      )}
      </div>
    </div>
  );
}
