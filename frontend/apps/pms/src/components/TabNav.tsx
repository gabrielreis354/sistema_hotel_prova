import { NavLink } from 'react-router-dom';
import { cn } from '@hotel/ui';

/** Abas de um módulo com mais de uma tela. São links: abrem em nova aba e o voltar do navegador funciona. */
export function TabNav({ label, tabs }: { label: string; tabs: readonly { to: string; label: string; end?: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex gap-1 border-b border-gray-200">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            cn(
              '-mb-px inline-flex min-h-touch items-center border-b-2 px-4 text-sm desk:min-h-0 xl:py-2',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
              isActive ? 'border-brand font-medium text-brand' : 'border-transparent text-gray-600 hover:text-gray-900',
            )
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
