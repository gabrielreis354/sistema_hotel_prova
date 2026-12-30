import type { ReactNode } from 'react';
import { PageHeader } from '@hotel/ui';
import { TabNav } from '../../../components/TabNav.js';

const TABS = [
  { to: '/quartos', label: 'Quartos', end: true },
  { to: '/quartos/categorias', label: 'Categorias', end: false },
] as const;

/**
 * Cabeçalho das duas listas do módulo: título, troca Quartos ↔ Categorias e a ação principal.
 * Categorias moram dentro de Quartos para não ocupar mais uma aba na barra inferior do celular.
 */
export function RoomsHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="space-y-3">
      <PageHeader title={title} action={action} />
      <TabNav label="Quartos e categorias" tabs={TABS} />
    </div>
  );
}
