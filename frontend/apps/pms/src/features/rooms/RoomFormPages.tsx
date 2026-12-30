import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, EmptyState, ErrorState, Spinner } from '@hotel/ui';
import { RoomForm } from './RoomForm.js';
import {
  useCanWriteRooms,
  useCategories,
  useCreateRoom,
  useDeleteRoom,
  useRoom,
  useUpdateRoom,
} from './queries.js';
import { messageOf } from './errorMessages.js';
import { mutateOnce } from '../../lib/submitLock.js';
import { READ_ONLY_REASON, changedRoomFields, keepFirstSnapshot, roomDeleteBlockReason, toRoomInput } from './roomRules.js';
import type { RoomInput } from './roomsApi.js';
import { DeleteControl } from '../../components/DeleteControl.js';
import { ActionLink } from './components/Actions.js';
import { FormShell } from '../../components/FormShell.js';
import { LoadError } from '../../components/LoadError.js';

const BACK = { backTo: '/quartos', backLabel: 'Quartos' } as const;

/**
 * Quarto depende de categoria. Sem nenhuma, o formulário não teria o que escolher — o vazio
 * leva direto ao cadastro da categoria, em vez de um select vazio.
 */
function NoCategories() {
  return (
    <EmptyState
      title="Cadastre uma categoria antes"
      description="Todo quarto pertence a uma categoria, que define capacidade e diária."
      action={<ActionLink to="/quartos/categorias/nova">Nova categoria</ActionLink>}
    />
  );
}

export function RoomNewPage() {
  const navigate = useNavigate();
  const categories = useCategories();
  const create = useCreateRoom();
  const [serverError, setServerError] = useState<string | null>(null);
  // Um envio por vez (SPEC-11, CA-11.a): o 2º clique levava 409 num cadastro que deu certo.
  const lock = useRef(false);

  return (
    <FormShell title="Novo quarto" {...BACK}>
      {categories.isLoading && <Spinner label="Carregando categorias…" />}
      {categories.isError && (
        <ErrorState message="Não foi possível carregar as categorias. Verifique a conexão e tente de novo." onRetry={() => categories.refetch()} />
      )}
      {categories.data && categories.data.length === 0 && <NoCategories />}
      {categories.data && categories.data.length > 0 && (
        <Card className="p-4 sm:p-6">
          <RoomForm
            categories={categories.data}
            submitLabel="Cadastrar quarto"
            submitting={create.isPending}
            serverError={serverError}
            cancelTo="/quartos"
            onSubmit={(input) => {
              setServerError(null);
              mutateOnce(lock, create.mutate, input, {
                onSuccess: () => navigate('/quartos'),
                onError: (e) => setServerError(messageOf(e)),
              });
            }}
          />
        </Card>
      )}
    </FormShell>
  );
}

export function RoomEditPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const canWrite = useCanWriteRooms();
  const room = useRoom(id);
  const categories = useCategories();
  const update = useUpdateRoom(id);
  const del = useDeleteRoom();
  const [serverError, setServerError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const lock = useRef(false);

  const loading = room.isLoading || categories.isLoading;
  const failed = room.isError || categories.isError;

  // Base do diff congelada na primeira carga (keepFirstSnapshot): um refetch com o
  // formulário aberto não pode mudar o "original", senão o diff reenviaria o status velho.
  const [frozen, setFrozen] = useState<RoomInput | null>(null);
  const latest = room.data ? toRoomInput(room.data) : null;
  const original = keepFirstSnapshot(frozen, latest);
  useEffect(() => {
    if (!frozen && latest) setFrozen(latest);
  }, [frozen, latest]);
  const categoryAlive = !!original && !!categories.data?.some((c) => c.id === original.category_id);

  return (
    <FormShell title={room.data ? `Quarto ${room.data.number}` : 'Editar quarto'} {...BACK}>
      {loading && <Spinner label="Carregando quarto…" />}
      {/* A volta já está no topo do FormShell: o LoadError não repete. */}
      {failed && (
        <LoadError
          error={room.isError ? room.error : null /* só o 404 do quarto é "não encontrado" (redteam da T-08.6, 🟢4) */}
          notFound="Quarto não encontrado — ele pode ter sido excluído por outra pessoa."
          failed="Não foi possível carregar o quarto. Verifique a conexão e tente de novo."
          onRetry={() => {
            room.refetch();
            categories.refetch();
          }}
        />
      )}
      {original && categories.data && (
        <Card className="space-y-4 p-4 sm:p-6">
          {!categoryAlive && (
            <p role="status" className="rounded-md bg-gray-100 px-3 py-2 text-sm text-gray-700">
              A categoria deste quarto foi excluída. Escolha outra para salvar.
            </p>
          )}
          <RoomForm
            categories={categories.data}
            currentStatus={original.status}
            defaultValues={{
              number: original.number,
              floor: original.floor === null ? '' : String(original.floor),
              // Categoria excluída não está na lista: o campo começa vazio e a validação pede
              // outra, em vez de o select mostrar (e gravar) a primeira opção sem o admin ver.
              category_id: categoryAlive ? original.category_id : '',
              status: original.status,
            }}
            submitLabel="Salvar"
            submitting={update.isPending}
            serverError={serverError}
            cancelTo="/quartos"
            onSubmit={(input) => {
              setServerError(null);
              const changes = changedRoomFields(original, input);
              if (Object.keys(changes).length === 0) return navigate('/quartos');
              mutateOnce(
                lock,
                update.mutate,
                { changes, number: input.number },
                {
                  onSuccess: () => navigate('/quartos'),
                  onError: (e) => setServerError(messageOf(e)),
                },
              );
            }}
          />
          <DeleteControl
            // Exclusão olha o status VIVO (não a foto do formulário): ocupado agora, bloqueia agora.
            blockedReason={canWrite ? roomDeleteBlockReason(latest?.status ?? original.status) : READ_ONLY_REASON}
            what={`o quarto ${original.number}`}
            pending={del.isPending}
            error={deleteError}
            onConfirm={() => {
              setDeleteError(null);
              // Mesma trava do salvar (🟡2 do qa-redteam de 22/11): o 2º DELETE voltava 404 e
              // a tela dizia "excluído por outra pessoa" num quarto que o próprio admin apagou.
              mutateOnce(lock, del.mutate, id, {
                onSuccess: () => navigate('/quartos'),
                onError: (e) => setDeleteError(messageOf(e)),
              });
            }}
          />
        </Card>
      )}
    </FormShell>
  );
}
