import { useState } from 'react';
import { Button } from '@hotel/ui';
import { useKeepFocus } from '../lib/keepFocus.js';

/**
 * Exclusão em dois passos: "Excluir" arma, "Confirmar exclusão" executa. Ação de efeito
 * difícil de desfazer pede confirmação (DESIGN_PMS.md §5). Bloqueada por regra, mostra o
 * motivo escrito — botão desabilitado não exibe tooltip no toque.
 */
export function DeleteControl({
  blockedReason,
  hint,
  what,
  pending,
  error,
  onConfirm,
}: {
  blockedReason: string | null;
  /** Aviso que não bloqueia (ex.: "a categoria parece estar em uso"). */
  hint?: string | null;
  /** "o quarto 101", "a categoria Standard" — entra na pergunta de confirmação. */
  what: string;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  const ref = useKeepFocus<HTMLElement>(`${armed}-${pending}`);

  return (
    <section
      ref={ref}
      aria-label="Excluir"
      onKeyDown={(e) => e.key === 'Escape' && !pending && setArmed(false)}
      className="space-y-2 border-t border-gray-200 pt-4"
    >
      {!armed ? (
        <Button
          variant="danger"
          className="desk:h-8 desk:min-h-0 xl:px-3 xl:text-sm"
          disabled={!!blockedReason}
          onClick={() => setArmed(true)}
        >
          Excluir
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="w-full text-sm text-gray-700">Excluir {what}? Não dá para desfazer pela tela.</p>
          <Button variant="danger" disabled={pending} onClick={onConfirm}>
            {pending ? 'Excluindo…' : 'Confirmar exclusão'}
          </Button>
          <Button data-focus variant="ghost" disabled={pending} onClick={() => setArmed(false)}>
            Manter
          </Button>
        </div>
      )}
      {blockedReason && <p className="text-sm text-gray-600">{blockedReason}</p>}
      {!blockedReason && hint && <p className="text-sm text-gray-600">{hint}</p>}
      {error && (
        <p role="alert" className="text-sm text-status-maintenance">
          {error}
        </p>
      )}
    </section>
  );
}
