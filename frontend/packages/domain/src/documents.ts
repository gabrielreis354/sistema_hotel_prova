/**
 * Documentos do hóspede, só para EXIBIÇÃO. Nada aqui altera o que é gravado: o formulário
 * continua mandando o CPF do jeito que o balcão digitou (normalizar o gravado é outro trabalho).
 */

/** Só dígitos e a pontuação usual de CPF (ponto, hífen, espaço). Letra ou barra não é CPF. */
const CPF_CHARS = /^[\d.\-\s]+$/;

/**
 * CPF no formato único da tela, `000.000.000-00`, para o mesmo hóspede aparecer igual na
 * lista, no detalhe, na reserva e na busca (SPEC-09, CA-09.c).
 *
 * - 11 dígitos, com ou sem pontuação: formatado.
 * - Qualquer outra entrada não vazia: volta como veio (a recepção vê o que foi gravado).
 * - Nulo, vazio ou só espaços: `null`, para a tela decidir o `'—'`.
 *
 * Não valida dígito verificador: é formatação, não validação.
 */
export function formatCpf(cpf: string | null | undefined): string | null {
  if (cpf == null || cpf.trim() === '') return null;
  const trimmed = cpf.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!CPF_CHARS.test(trimmed) || digits.length !== 11) return cpf;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/** Dígito verificador de módulo 11 (CPF e CNPJ). */
const mod11 = (sum: number) => (sum % 11 < 2 ? 0 : 11 - (sum % 11));

/** Mesma regra do backend (isValidCpf.js): 11 dígitos, puros ou no formato 000.000.000-00, e os verificadores. */
export function isValidCpf(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d{11}$/.test(trimmed) && !/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  if (/^(\d)\1{10}$/.test(digits)) return false;
  const digit = (size: number) => {
    let sum = 0;
    for (let i = 0; i < size; i += 1) sum += Number(digits[i]) * (size + 1 - i);
    return mod11(sum);
  };
  return digit(9) === Number(digits[9]) && digit(10) === Number(digits[10]);
}

/**
 * CNPJ com ou sem pontuação, com os dígitos verificadores conferidos. Desde julho de 2026 a Receita emite
 * CNPJ alfanumérico (IN RFB 2.229/2024): letras nas 12 primeiras posições, dígitos nas 2 últimas. O valor
 * de cada caractere é o código ASCII menos 48, então o CNPJ só de números dá o mesmo resultado de sempre.
 */
export function isValidCnpj(value: string): boolean {
  const raw = value.toUpperCase().replace(/[.\-/\s]/g, '');
  if (!/^[0-9A-Z]{12}\d{2}$/.test(raw) || /^(.)\1{13}$/.test(raw)) return false;
  const digit = (size: number) => {
    let sum = 0;
    for (let i = 0; i < size; i += 1) sum += (raw.charCodeAt(i) - 48) * (((size - 1 - i) % 8) + 2);
    return mod11(sum);
  };
  return digit(12) === Number(raw[12]) && digit(13) === Number(raw[13]);
}

/** CNPJ no formato `00.000.000/0000-00`. Entrada que não tem 14 posições volta como veio. */
export function formatCnpj(value: string): string {
  const raw = value.toUpperCase().replace(/[.\-/\s]/g, '');
  if (!/^[0-9A-Z]{12}\d{2}$/.test(raw)) return value;
  return `${raw.slice(0, 2)}.${raw.slice(2, 5)}.${raw.slice(5, 8)}/${raw.slice(8, 12)}-${raw.slice(12)}`;
}
