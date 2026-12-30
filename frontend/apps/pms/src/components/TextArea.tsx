import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '@hotel/ui';

/** Texto de mais de uma linha, com o mesmo visual do `Input`. O elemento nativo cru fica só aqui. */
export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea // qa-allow: ui
      ref={ref}
      rows={3}
      className={cn(
        'w-full rounded-md border border-gray-300 px-3 py-2 text-base placeholder:text-gray-500',
        'focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand',
        'aria-[invalid=true]:border-status-maintenance aria-[invalid=true]:ring-status-maintenance',
        className,
      )}
      {...props}
    />
  ),
);
TextArea.displayName = 'TextArea';
