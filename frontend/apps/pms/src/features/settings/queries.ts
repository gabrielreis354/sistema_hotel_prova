import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { myTenantOptions, tenantKeys } from '../tenant/index.js';
import { findAddress, updateHotel } from './settingsApi.js';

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
