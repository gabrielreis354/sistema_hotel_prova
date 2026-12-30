import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, Spinner } from '@hotel/ui';
import { DeleteControl } from '../../components/DeleteControl.js';
import { FormShell } from '../../components/FormShell.js';
import { LoadError } from '../../components/LoadError.js';
import { messageOf } from '../../lib/http.js';
import { useOnline } from '../../lib/online.js';
import { mutateOnce } from '../../lib/submitLock.js';
import { useAuthStore } from '../../stores/auth.js';
import { UserForm } from './UserForm.js';
import { useCreateUser, useDeleteUser, useUpdateUser, useUser } from './queries.js';
import { EMPTY_USER, OWN_DELETE_REASON, changedUserFields, normalizeEmail, toUserValues, type UserValues } from './userRules.js';

const LIST = '/config/usuarios';
const BACK = { backTo: LIST, backLabel: 'Usuários' } as const;

/** O aviso que a lista mostra uma vez ao voltar. */
const listNotice = (notice: string) => ({ state: { notice } });

export function UserNewPage() {
  const navigate = useNavigate();
  const create = useCreateUser();
  const lock = useRef(false);
  return (
    <FormShell title="Novo usuário" {...BACK}>
      <Card className="p-4 sm:p-6">
        <UserForm
          mode="create"
          defaultValues={EMPTY_USER}
          submitting={create.isPending}
          onSubmit={(values, fail) => {
            mutateOnce(lock, create.mutate, { ...values, email: normalizeEmail(values.email) }, {
              onSuccess: () => navigate(LIST, listNotice(`${values.name} já pode entrar no sistema.`)),
              onError: fail,
            });
          }}
        />
      </Card>
    </FormShell>
  );
}

export function UserEditPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const self = useAuthStore((s) => s.user?.id === id);
  const user = useUser(id);
  const online = useOnline();
  const update = useUpdateUser(id);
  const del = useDeleteUser();
  const lock = useRef(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Abre com o que veio do servidor agora; uma nova busca não troca o que está sendo digitado.
  const [opened, setOpened] = useState<UserValues | null>(null);
  const fresh = user.isFetchedAfterMount && !user.isError ? user.data : undefined;
  useEffect(() => {
    if (!opened && fresh) setOpened(toUserValues(fresh));
  }, [opened, fresh]);

  return (
    <FormShell title={opened ? opened.name : 'Editar usuário'} {...BACK}>
      {!opened && user.isError && (
        <LoadError
          error={user.error}
          notFound="Usuário não encontrado. Outra pessoa pode ter excluído este acesso."
          failed="Não foi possível carregar o usuário. Verifique a conexão e tente de novo."
          onRetry={() => user.refetch()}
        />
      )}
      {!opened && !user.isError && (online ? <Spinner label="Carregando usuário…" /> : <p className="text-sm text-gray-700">Sem conexão. O usuário aparece quando a rede voltar.</p>)}
      {opened && (
        <Card className="space-y-4 p-4 sm:p-6">
          <UserForm
            mode="edit"
            defaultValues={opened}
            self={self}
            submitting={update.isPending}
            onSubmit={(values, fail) => {
              const changes = changedUserFields(opened, values);
              if (Object.keys(changes).length === 0) return navigate(LIST);
              const text = changes.password ? `Dados e senha de ${values.name} salvos.` : `Dados de ${values.name} salvos.`;
              mutateOnce(lock, update.mutate, changes, { onSuccess: () => navigate(LIST, listNotice(text)), onError: fail });
            }}
          />
          <DeleteControl
            blockedReason={self ? OWN_DELETE_REASON : null}
            hint="Quem já está com o sistema aberto continua com acesso até a sessão vencer, em no máximo 8 horas."
            what={`o acesso de ${opened.name}`}
            pending={del.isPending}
            error={deleteError}
            onConfirm={() => {
              setDeleteError(null);
              mutateOnce(lock, del.mutate, id, {
                onSuccess: () => navigate(LIST, listNotice(`Acesso de ${opened.name} excluído.`)),
                onError: (e) => setDeleteError(messageOf(e)),
              });
            }}
          />
        </Card>
      )}
    </FormShell>
  );
}
