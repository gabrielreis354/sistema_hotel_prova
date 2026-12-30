import { useEffect, useRef, type RefObject } from 'react';

/**
 * Quando a etapa muda e o botão com o foco some ou é desabilitado, o navegador joga o foco no `<body>`, e
 * quem usa o teclado se perde. Aqui ele vai para o `[data-focus]` do trecho ou, sem um, para o primeiro
 * controle ativo. Se o foco está em outro lugar, a pessoa já seguiu e nada muda.
 */
export function useKeepFocus<T extends HTMLElement>(step: string): RefObject<T> {
  const ref = useRef<T>(null);
  const last = useRef(step);
  useEffect(() => {
    if (last.current === step) return;
    last.current = step;
    if (document.activeElement && document.activeElement !== document.body) return;
    const find = (selector: string) => ref.current?.querySelector<HTMLElement>(selector);
    (find('[data-focus]:not(:disabled)') ?? find('input:not(:disabled), button:not(:disabled)'))?.focus();
  }, [step]);
  return ref;
}
