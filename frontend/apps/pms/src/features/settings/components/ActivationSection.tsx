import { useRef, useState } from 'react';
import { formatDateTimeBR } from '@hotel/domain';
import { Button, Field, Input, Notice, Section } from '@hotel/ui';
import { InfoNotice } from '../../../components/InfoNotice.js';
import { messageOf } from '../../../lib/http.js';
import { incompleteInput } from '../../../lib/incompleteInput.js';
import { useKeepFocus } from '../../../lib/keepFocus.js';
import { mutateOnce } from '../../../lib/submitLock.js';
import type { FnrhStatus } from '../fnrhApi.js';
import { startError, startsAtISO } from '../fnrhRules.js';
import { useFnrhActivation } from '../queries.js';

/** Liga e desliga o envio do hotel (SPEC-12 §5.3). Ligar não envia check-ins anteriores (CA-12.al). */
export function ActivationSection({ status }: { status: FnrhStatus }) {
  const [startsAt, setStartsAt] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const activation = useFnrhActivation();
  const lock = useRef(false);
  const pending = activation.isPending;

  const ref = useKeepFocus<HTMLDivElement>(`${status.enabled}-${confirming}-${pending}`);

  function send(body: { enabled: boolean; starts_at?: string }) {
    setError(null);
    mutateOnce(lock, activation.mutate, body, {
      onSuccess: () => {
        setConfirming(false);
        setStartsAt('');
      },
      onError: (e) => setError(messageOf(e)),
    });
  }

  function turnOn() {
    const partial = incompleteInput(inputRef.current ? [inputRef.current] : []) !== null;
    const problem = startError(startsAt, partial, new Date());
    setFieldError(problem);
    if (problem) return inputRef.current?.focus();
    send({ enabled: true, starts_at: startsAtISO(startsAt) });
  }

  const future = status.starts_at !== null && new Date(status.starts_at).getTime() > Date.now();

  return (
    <div ref={ref} onKeyDown={(e) => e.key === 'Escape' && !pending && setConfirming(false)}>
    <Section title="Envio das fichas">
      {error && <Notice tone="error">{error}</Notice>}
      {status.enabled ? (
        <>
          <p className="text-sm text-gray-700">
            <strong className="font-semibold text-gray-900">{future ? 'Ligado, ainda não começou.' : 'Ligado.'}</strong>{' '}
            {status.starts_at && `Vale para os check-ins feitos a partir de ${formatDateTimeBR(status.starts_at)}.`}
          </p>
          {!status.credential_configured && <InfoNotice>Falta a credencial: as fichas entram na fila, mas não saem até você gravar uma.</InfoNotice>}
          {confirming ? (
            <div className="space-y-2">
              <p className="text-sm text-gray-700">
                Desligar o envio? Os próximos check-ins não geram ficha, e você precisará registrá-los no portal do Ministério do Turismo. As fichas que já estão na fila continuam saindo.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" disabled={pending} onClick={() => send({ enabled: false })}>
                  {pending ? 'Desligando…' : 'Sim, desligar envio'}
                </Button>
                <Button data-focus variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
                  Manter ligado
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setConfirming(true)}>
              Desligar envio
            </Button>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-gray-700">
            <strong className="font-semibold text-gray-900">Desligado.</strong> Ao ligar, só os check-ins feitos a partir do início geram ficha. Quem já está hospedado precisa ser registrado no portal do Ministério do Turismo.
          </p>
          <div className="sm:max-w-64">
            <Field label="Começar em (vazio começa agora)" error={fieldError ?? undefined}>
              <Input
                ref={inputRef}
                type="datetime-local"
                aria-invalid={!!fieldError}
                value={startsAt}
                onChange={(e) => { setStartsAt(e.target.value); setFieldError(null); }}
                disabled={pending || !status.credential_configured}
              />
            </Field>
          </div>
          <Button disabled={pending || !status.credential_configured} onClick={turnOn}>
            {pending ? 'Ligando…' : 'Ligar envio'}
          </Button>
          {!status.credential_configured && <p className="text-sm text-gray-600">Grave a credencial do hotel antes de ligar.</p>}
        </>
      )}
    </Section>
    </div>
  );
}
