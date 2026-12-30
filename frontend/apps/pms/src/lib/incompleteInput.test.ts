import { describe, expect, it } from 'vitest';
import { incompleteInput } from './incompleteInput.js';

describe('incompleteInput', () => {
  it('acha o primeiro campo pela metade; vazio de verdade e completo passam', () => {
    const f = (name: string, badInput: boolean) => ({ name, validity: { badInput } });
    expect(incompleteInput([f('a', false), f('b', true), f('c', true)])?.name).toBe('b');
    expect(incompleteInput([f('a', false)])).toBeNull();
    expect(incompleteInput([])).toBeNull();
  });
});
