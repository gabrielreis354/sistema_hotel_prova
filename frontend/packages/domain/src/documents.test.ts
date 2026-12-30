import { describe, it, expect } from 'vitest';
import { formatCnpj, formatCpf, isValidCnpj, isValidCpf } from './index.js';

describe('formatCpf', () => {
  it('11 digitos crus viram 000.000.000-00', () => {
    expect(formatCpf('30000000014')).toBe('300.000.000-14');
  });

  it('11 digitos com pontuacao parcial ou completa saem no mesmo formato', () => {
    expect(formatCpf('300.000.000-14')).toBe('300.000.000-14');
    expect(formatCpf('300000000-14')).toBe('300.000.000-14');
    expect(formatCpf('300.000.00014')).toBe('300.000.000-14');
    expect(formatCpf(' 300 000 000 14 ')).toBe('300.000.000-14');
  });

  it('fora de 11 digitos volta como veio', () => {
    expect(formatCpf('3000000001')).toBe('3000000001');
    expect(formatCpf('300000000140')).toBe('300000000140');
    expect(formatCpf('12.345.678/0001-90')).toBe('12.345.678/0001-90');
  });

  it('texto que nao e CPF volta como veio, mesmo com 11 digitos no meio', () => {
    expect(formatCpf('RG 30000000014')).toBe('RG 30000000014');
    expect(formatCpf('abc')).toBe('abc');
  });

  it('nulo, vazio ou so espacos vira null', () => {
    expect(formatCpf(null)).toBeNull();
    expect(formatCpf(undefined)).toBeNull();
    expect(formatCpf('')).toBeNull();
    expect(formatCpf('   ')).toBeNull();
  });
});

describe('CNPJ', () => {
  it('confere os dígitos, com ou sem pontuação', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11222333000181')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-82')).toBe(false);
    expect(isValidCnpj('11.222.333/0001-71')).toBe(false);
  });

  it('aceita o alfanumérico, inclusive em minúscula (exemplo da Receita)', () => {
    expect(isValidCnpj('12.ABC.345/01DE-35')).toBe(true);
    expect(isValidCnpj('12abc34501de35')).toBe(true);
    expect(isValidCnpj('12.ABC.345/01DE-36')).toBe(false);
  });

  it('recusa repetido, curto, comprido e vazio', () => {
    for (const v of ['00.000.000/0000-00', '1122233300018', '112223330001811', '', '11.222.333/0001-8A']) expect(isValidCnpj(v), v).toBe(false);
  });

  it('formata as 14 posições e devolve o resto como veio', () => {
    expect(formatCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatCnpj('12abc34501de35')).toBe('12.ABC.345/01DE-35');
    expect(formatCnpj('123')).toBe('123');
  });
});

describe('isValidCpf', () => {
  it('segue o backend: só os dois formatos, com os dígitos conferidos', () => {
    for (const v of ['52998224725', '529.982.247-25', ' 529.982.247-25 ']) expect(isValidCpf(v), v).toBe(true);
    for (const v of ['52998224726', '30000000014', '529982247-25', '11111111111', '5299822472', 'CPF 52998224725', '']) expect(isValidCpf(v), v).toBe(false);
  });
});
