import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { formatDateTimeBR } from '@hotel/domain';
import { Button, Field, Input, Notice, Section } from '@hotel/ui';
import { InfoNotice } from '../../../components/InfoNotice.js';
import { messageOf } from '../../../lib/http.js';
import { useKeepFocus } from '../../../lib/keepFocus.js';
import { mutateOnce } from '../../../lib/submitLock.js';
import type { Credential, FnrhEnvironment } from '../fnrhApi.js';
import { credentialSchema, type CredentialValues } from '../fnrhRules.js';
import { useRemoveCredential, useSaveCredential } from '../queries.js';

type Result = { tone: 'success' | 'error'; text: string };

/** Credencial da FNRH (CA-12.a). A chave só entra: a API nunca a devolve, e a tela a esquece ao gravar. */
export function CredentialSection({
  environment,
  credential,
  blocked,
}: {
  environment: FnrhEnvironment;
  credential: Credential | undefined;
  /** Fichas suspensas: com credencial gravada, é sinal de que ela foi recusada. */
  blocked: number;
}) {
  const [mode, setMode] = useState<'view' | 'replace' | 'remove'>('view');
  const [result, setResult] = useState<Result | null>(null);
  const save = useSaveCredential(environment);
  const remove = useRemoveCredential(environment);
  const lock = useRef(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CredentialValues>({ resolver: zodResolver(credentialSchema), defaultValues: { username: '', api_key: '' } });

  const configured = credential?.configured ?? false;
  const editing = !configured || mode === 'replace';

  const busy = save.isPending || remove.isPending;
  const ref = useKeepFocus<HTMLDivElement>(`${configured}-${mode}-${busy}`);

  function close(next: Result | null) {
    reset();
    save.reset();
    setMode('view');
    setResult(next);
  }

  return (
    <div ref={ref} onKeyDown={(e) => e.key === 'Escape' && !busy && mode !== 'view' && close(null)}>
    <Section title="Credencial do hotel">
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
      <p className="text-sm text-gray-700">
        {configured
          ? `Configurada${credential?.updated_at ? ` em ${formatDateTimeBR(credential.updated_at)}` : ''}. Por segurança, a chave não pode ser vista de novo.`
          : 'Não configurada. O usuário e a chave são gerados no portal da FNRH Digital.'}
      </p>

      {configured && blocked > 0 && (
        <InfoNotice>Há fichas suspensas: a credencial pode ter sido recusada. Confira no portal da FNRH Digital e grave uma nova.</InfoNotice>
      )}

      {editing && (
        <form
          className="space-y-4"
          noValidate
          onSubmit={handleSubmit((values) => {
            setResult(null);
            mutateOnce(lock, save.mutate, values, {
              onSuccess: () => close({ tone: 'success', text: 'Credencial gravada. As fichas suspensas voltaram para a fila.' }),
              onError: (e) => setResult({ tone: 'error', text: messageOf(e) }),
            });
          })}
        >
          <Field label="Usuário da chave" error={errors.username?.message}>
            <Input aria-invalid={!!errors.username} autoComplete="off" {...register('username')} />
          </Field>
          <Field label="Chave" error={errors.api_key?.message}>
            <Input type="password" aria-invalid={!!errors.api_key} autoComplete="new-password" {...register('api_key')} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant={configured ? 'primary' : 'secondary'} disabled={save.isPending}>
              {save.isPending ? 'Gravando…' : 'Gravar credencial'}
            </Button>
            {configured && (
              <Button type="button" variant="ghost" disabled={save.isPending} onClick={() => close(null)}>
                Manter a atual
              </Button>
            )}
          </div>
        </form>
      )}

      {configured && mode === 'view' && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => { setResult(null); setMode('replace'); }}>
            Trocar credencial
          </Button>
          <Button variant="ghost" onClick={() => { setResult(null); setMode('remove'); }}>
            Remover
          </Button>
        </div>
      )}

      {configured && mode === 'remove' && (
        <div className="space-y-2">
          <p className="text-sm text-gray-700">Remover a credencial? As fichas que estão na fila param de sair até você gravar outra.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() =>
                mutateOnce(lock, remove.mutate, undefined, {
                  onSuccess: () => close({ tone: 'success', text: 'Credencial removida.' }),
                  onError: (e) => setResult({ tone: 'error', text: messageOf(e) }),
                })
              }
            >
              {remove.isPending ? 'Removendo…' : 'Sim, remover credencial'}
            </Button>
            <Button data-focus variant="ghost" disabled={remove.isPending} onClick={() => setMode('view')}>
              Manter credencial
            </Button>
          </div>
        </div>
      )}
    </Section>
    </div>
  );
}
