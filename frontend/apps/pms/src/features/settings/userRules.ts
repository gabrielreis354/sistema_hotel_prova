import { z } from 'zod';
import { formatCpf, isValidCpf } from '@hotel/domain';
import type { Role } from '../../types.js';
import type { User, UserInput } from './usersApi.js';

/** O que cada perfil alcança, em uma linha: quem escolhe não conhece os nomes técnicos. */
export const ROLES: readonly { value: Role; label: string; description: string }[] = [
  { value: 'RECEPTIONIST', label: 'Recepção', description: 'Reservas, hóspedes, check-in, check-out e comandas.' },
  { value: 'WAITER', label: 'Garçom', description: 'Só as comandas, pelo celular.' },
  { value: 'ADMIN', label: 'Administrador', description: 'Tudo, inclusive quartos, indicadores, usuários e configurações.' },
];

export const roleLabel = (role: Role | undefined) => ROLES.find((r) => r.value === role)?.label ?? '—';

/** O bcrypt, que grava a senha, só considera os 72 primeiros bytes. */
const fitsBcrypt = (v: string) => new TextEncoder().encode(v).length <= 72;
const PASSWORD_MIN = 8;
const NAME_MAX = 200;

export function userSchema(mode: 'create' | 'edit') {
  return z.object({
    name: z.string().trim().min(1, 'Informe o nome').max(NAME_MAX, `Até ${NAME_MAX} caracteres`),
    email: z.string().trim().min(1, 'Informe o e-mail').email('E-mail inválido'),
    role: z.enum(['ADMIN', 'RECEPTIONIST', 'WAITER']),
    cpf: z.string().trim().refine((v) => v === '' || isValidCpf(v), 'CPF inválido. Confira os números'),
    password: z
      .string()
      .refine((v) => (mode === 'edit' && v === '') || v.length >= PASSWORD_MIN, `A senha precisa de pelo menos ${PASSWORD_MIN} caracteres`)
      .refine(fitsBcrypt, 'Senha longa demais'),
  });
}

export type UserValues = z.infer<ReturnType<typeof userSchema>>;

export const EMPTY_USER: UserValues = { name: '', email: '', role: 'RECEPTIONIST', cpf: '', password: '' };

export function toUserValues(u: User): UserValues {
  return { name: u.name ?? '', email: u.email ?? '', role: u.role ?? 'RECEPTIONIST', cpf: formatCpf(u.cpf) ?? '', password: '' };
}

/**
 * O login compara o e-mail letra por letra. Gravado em minúsculas, `Maria@` e `maria@` não viram dois
 * acessos. A garantia para os e-mails antigos é da API (repasse de 29/12 ao Gabriel).
 */
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Só o que mudou. Senha vazia na edição mantém a atual; CPF vazio apaga. */
export function changedUserFields(original: UserValues, values: UserValues): Partial<UserInput> {
  const changes: Partial<UserInput> = {};
  if (values.name !== original.name) changes.name = values.name;
  if (values.email !== original.email) changes.email = normalizeEmail(values.email);
  if (values.role !== original.role) changes.role = values.role;
  if (values.cpf !== original.cpf) changes.cpf = values.cpf;
  if (values.password !== '') changes.password = values.password;
  return changes;
}

export function sortUsers(users: readonly User[]): User[] {
  return [...users].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'pt-BR'));
}

export const OWN_ROLE_REASON = 'Você não altera o próprio perfil, para o hotel não ficar sem administrador.';
export const OWN_DELETE_REASON = 'Você não exclui o próprio acesso. Peça a outro administrador.';
