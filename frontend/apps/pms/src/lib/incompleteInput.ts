/**
 * Campo de data ou hora preenchido pela metade ("10/01/2027 --:--"). O navegador devolve `''`, igual ao
 * campo vazio, e só o `validity.badInput` diz a diferença. Sem conferir, a tela apagava o horário gravado
 * ou começava "agora" (🟡1 e 🟡2 do qa-redteam de 29/12). Devolve o primeiro campo assim, ou `null`.
 */
export function incompleteInput<T extends { validity: Pick<ValidityState, 'badInput'> }>(inputs: Iterable<T>): T | null {
  for (const input of inputs) if (input.validity.badInput) return input;
  return null;
}
