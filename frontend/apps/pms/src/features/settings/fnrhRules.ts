import { z } from 'zod';
import type { FnrhEnvironment, FnrhStatus } from './fnrhApi.js';

/** O ambiente é do servidor (FNRH_PROVIDER); o administrador só precisa saber se é de verdade ou teste. */
export const ENVIRONMENT_LABEL: Record<FnrhEnvironment, string> = {
  simulator: 'Simulador do sistema. Nada é enviado ao governo.',
  homologation: 'Homologação: ambiente de testes do Ministério do Turismo.',
  production: 'Produção: as fichas vão para o Ministério do Turismo.',
};

type SubmissionStatus = keyof FnrhStatus['submissions'];

/** Situações da SPEC-12 §5.4 na ordem do que pede ação: primeiro o que o hotel precisa resolver. */
const SUBMISSION_LABELS: readonly { status: SubmissionStatus; label: string; help: string }[] = [
  { status: 'BLOCKED', label: 'Suspensas', help: 'A credencial falta ou foi recusada. Grave uma nova para retomar.' },
  { status: 'REJECTED', label: 'Recusadas', help: 'O Ministério do Turismo não aceitou os dados da ficha.' },
  { status: 'INCOMPLETE', label: 'Incompletas', help: 'Falta dado do hóspede ou o CPF de quem fez o check-in.' },
  { status: 'PENDING', label: 'Na fila', help: 'Saem 15 minutos depois do check-in.' },
  { status: 'SENT', label: 'Enviadas', help: 'Entrada aceita. A saída vai no check-out.' },
  { status: 'COMPLETED', label: 'Concluídas', help: 'Entrada e saída aceitas.' },
  { status: 'CLOSED', label: 'Encerradas', help: 'Fechadas pelo administrador, com justificativa.' },
];

export function submissionRows(submissions: FnrhStatus['submissions']) {
  return SUBMISSION_LABELS.map((s) => ({ ...s, total: submissions[s.status] ?? 0 }));
}

/** Fichas paradas há mais de 24 horas, somadas as situações. */
export function staleTotal(stale: FnrhStatus['stale']): number {
  return Object.values(stale).reduce<number>((n, v) => n + (v ?? 0), 0);
}

const MAX = 500;
// Mesma recusa do backend: caractere invisível é comum ao colar a chave de um PDF ou e-mail.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}]/u;
const secret = (missing: string) =>
  z
    .string()
    .trim()
    .min(1, missing)
    .max(MAX, `Até ${MAX} caracteres`)
    .refine((v) => !INVISIBLE.test(v), 'Há um caractere invisível no texto colado. Digite ou copie de novo');

export const credentialSchema = z.object({
  username: secret('Informe o usuário da chave').refine((v) => !v.includes(':'), 'O usuário não pode ter dois-pontos'),
  api_key: secret('Informe a chave'),
});

export type CredentialValues = z.infer<typeof credentialSchema>;

/** `datetime-local` vem sem fuso. O hotel usa o horário de Brasília, que não tem mais horário de verão. */
export function startsAtISO(local: string): string | undefined {
  return local ? `${local.slice(0, 16)}:00-03:00` : undefined;
}

/** Erro do início antes de ligar. O campo pela metade chega vazio, e vazio quer dizer "agora". */
export function startError(local: string, incomplete: boolean, now: Date): string | null {
  if (incomplete) return 'Complete o dia e a hora, ou apague o campo para começar agora';
  const iso = startsAtISO(local);
  // Um minuto de folga: escolher o minuto atual ainda vale.
  if (iso && Date.parse(iso) < now.getTime() - 60_000) return 'O início já passou. Escolha outro horário, ou apague o campo para começar agora';
  return null;
}

/**
 * Fichas que pedem ação do administrador (CA-12.ap): as suspensas, na hora, e as paradas há mais de 24
 * horas. As suspensas que também estão paradas contam uma vez.
 */
export function fnrhAttention(status: FnrhStatus | undefined): number {
  if (!status?.environment) return 0;
  return (status.submissions.BLOCKED ?? 0) + staleTotal({ ...status.stale, BLOCKED: 0 });
}
