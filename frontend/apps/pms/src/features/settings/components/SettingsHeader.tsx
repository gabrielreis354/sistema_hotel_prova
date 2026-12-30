import type { ReactNode } from 'react';
import { PageHeader } from '@hotel/ui';
import { TabNav } from '../../../components/TabNav.js';

const TABS = [
  { to: '/config/hotel', label: 'Hotel' },
  { to: '/config/usuarios', label: 'Usuários' },
  { to: '/config/fnrh', label: 'FNRH' },
] as const;

/** Cabeçalho das telas de Configurações: título, abas e a ação principal. */
export function SettingsHeader({ action }: { action?: ReactNode }) {
  return (
    <div className="space-y-3">
      <PageHeader title="Configurações" action={action} />
      <TabNav label="Configurações" tabs={TABS} />
    </div>
  );
}
