import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { myTenantOptions, tenantKeys } from '../tenant/index.js';
import { useAuthStore } from '../../stores/auth.js';
import { findAddress, updateHotel } from './settingsApi.js';
import { getFnrhStatus, listCredentials, removeCredential, saveCredential, setFnrhActivation, type FnrhEnvironment } from './fnrhApi.js';
import type { CredentialValues } from './fnrhRules.js';
import { createUser, deleteUser, getUser, listUsers, updateUser, type UserInput } from './usersApi.js';

/**
 * O hotel para editar. O resto do sistema aceita o cache de uma hora; o formulário não, porque mostraria
 * o que outra pessoa já trocou.
 */
export function useHotelToEdit() {
  return useQuery({ ...myTenantOptions(), staleTime: 0 });
}

/** Salvar atualiza o cache na hora: menu, comprovante e janela do check-in leem o mesmo hotel. */
export function useUpdateHotel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateHotel,
    onSuccess: (tenant) => qc.setQueryData(tenantKeys.me, tenant),
  });
}

export function useFindAddress() {
  return useMutation({ mutationFn: findAddress });
}

export const userKeys = {
  all: ['users'] as const,
  one: (id: string) => ['users', id] as const,
};

export function useUsers() {
  return useQuery({ queryKey: userKeys.all, queryFn: listUsers });
}

export function useUser(id: string) {
  return useQuery({ queryKey: userKeys.one(id), queryFn: () => getUser(id), staleTime: 0, enabled: id !== '' });
}

/** `gcTime: 0`: a mutação guarda o que foi enviado, e a senha não pode ficar na memória depois da tela. */
export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: createUser, gcTime: 0, onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.all }) });
}

export function useUpdateUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (changes: Partial<UserInput>) => updateUser(id, changes),
    gcTime: 0,
    onSuccess: (user) => {
      // Quem altera o próprio nome vê o novo no menu sem precisar sair e entrar.
      const { token, user: me, setSession } = useAuthStore.getState();
      if (token && me?.id === id) setSession(token, { ...me, name: user.name ?? me.name, email: user.email ?? me.email });
      return qc.invalidateQueries({ queryKey: userKeys.all });
    },
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteUser,
    // Só a lista: a ficha excluída ainda está na tela e buscá-la de novo daria 404.
    onSuccess: () => qc.invalidateQueries({ queryKey: userKeys.all, exact: true }),
  });
}

export const fnrhKeys = {
  all: ['fnrh'] as const,
  status: ['fnrh', 'status'] as const,
  credentials: ['fnrh', 'credentials'] as const,
};

export function useFnrhStatus() {
  return useQuery({ queryKey: fnrhKeys.status, queryFn: getFnrhStatus, staleTime: 0 });
}

export function useCredentials() {
  return useQuery({ queryKey: fnrhKeys.credentials, queryFn: listCredentials, staleTime: 0 });
}

/** `gcTime: 0` pelo mesmo motivo da senha: a chave enviada não pode ficar guardada na mutação (CA-12.a). */
export function useSaveCredential(environment: FnrhEnvironment) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: CredentialValues) => saveCredential(environment, values),
    gcTime: 0,
    onSuccess: () => qc.invalidateQueries({ queryKey: fnrhKeys.all }),
  });
}

export function useRemoveCredential(environment: FnrhEnvironment) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => removeCredential(environment),
    onSuccess: () => qc.invalidateQueries({ queryKey: fnrhKeys.all }),
  });
}

export function useFnrhActivation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: setFnrhActivation, onSuccess: (status) => qc.setQueryData(fnrhKeys.status, status) });
}
