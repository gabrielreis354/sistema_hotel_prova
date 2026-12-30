/** Erro de chamada à API com o status HTTP, para a UI decidir a mensagem. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** O registro sumiu (404): a tela mostra "não encontrado", não "erro de conexão". Subiu de rooms na T-08.6. */
export function isNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

/** Texto para qualquer erro de mutação: o da API, ou o de rede (fetch rejeitado). */
export function messageOf(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Sem resposta do servidor. Verifique a conexão e tente de novo.';
}
