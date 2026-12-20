import { INVALID_CPF, isBlankCpf } from './guestCpf.js';
import { isValidCpf } from './isValidCpf.js';
import { onlyDigits } from './onlyDigits.js';

/**
 * CPF do usuário do sistema (RF-054, SPEC-12 CA-12.b): a FNRH Digital exige o CPF de quem faz o
 * registro. É opcional, e a mesma pessoa pode ter dois acessos no hotel, por isso não é único.
 *
 * Devolve `{ cpf }` para gravar (`undefined` = não enviado, `null` = apagar) ou `{ error }`.
 */
export function parseUserCpf(value) {
    if (value === undefined) return { cpf: undefined };
    if (isBlankCpf(value)) return { cpf: null };
    return isValidCpf(value) ? { cpf: onlyDigits(value) } : { error: INVALID_CPF };
}
