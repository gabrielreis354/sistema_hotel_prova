import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Tenant } from '../tenant/index.js';

vi.mock('../../lib/api.js', () => ({ api: {} }));
import { HotelForm } from './HotelForm.js';

const render = (over: Partial<Tenant>) =>
  renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <HotelForm tenant={{ id: 't', name: 'Hotel Aurora', booking_enabled: true, deposit_percent: 30, ...over }} />
    </QueryClientProvider>,
  );

describe('formulário do hotel na tela', () => {
  it('Cadastur vencido avisa e não desabilita o salvar', () => {
    const html = render({ cadastur_status: 'EXPIRED' });
    expect(html).toContain('O Cadastur venceu');
    expect(html).not.toContain(" disabled=\"\"");
  });

  it('cidade sem código do município explica como preencher; com código, não', () => {
    const falta = 'Falta o código do município';
    expect(render({ city: 'Atibaia', state: 'SP', city_ibge_code: null })).toContain(falta);
    expect(render({ city: 'Atibaia', state: 'SP', city_ibge_code: '3504107' })).not.toContain(falta);
    expect(render({})).not.toContain(falta);
  });
});
