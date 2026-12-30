import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ GET: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock('../../lib/api.js', () => ({ api }));
import { FnrhPanel } from './FnrhSettingsPage.js';
import { removeCredential, saveCredential, type FnrhStatus } from './fnrhApi.js';
import { credentialSchema, staleTotal, startsAtISO, submissionRows } from './fnrhRules.js';

const STATUS: FnrhStatus = { enabled: false, starts_at: null, environment: 'simulator', credential_configured: false, submissions: {}, stale: {} };
const render = (over: Partial<FnrhStatus>, configured = false) =>
  renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <FnrhPanel
        status={{ ...STATUS, credential_configured: configured, ...over }}
        credentials={[{ provider: 'fnrh', environment: 'simulator', configured, updated_at: configured ? '2026-12-29T15:00:00Z' : null }]}
      />
    </QueryClientProvider>,
  );
beforeEach(() => vi.resetAllMocks());

describe('tela da FNRH (T-05.8)', () => {
  it('FNRH desligada no servidor: explica e não oferece credencial nem ligar', () => {
    const html = render({ environment: null });
    expect(html).toContain('desligado neste servidor');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('<input');
  });

  it('sem credencial não liga, e diz por quê; com credencial liga', () => {
    expect(render({})).toContain('Grave a credencial do hotel antes de ligar');
    expect(render({})).toMatch(/ disabled=""[^>]*>Ligar envio/);
    expect(render({}, true)).not.toMatch(/ disabled=""[^>]*>Ligar envio/);
  });

  it('credencial gravada: mostra a data no fuso do hotel e nenhum campo de chave', () => {
    const html = render({}, true);
    expect(html).toContain('Configurada em 29/12/2026 12:00');
    expect(html).not.toContain('type="password"');
  });

  it('ligada sem credencial avisa que as fichas não saem; paradas há 24 horas aparecem somadas', () => {
    const html = render({ enabled: true, starts_at: '2026-12-01T12:00:00Z', stale: { PENDING: 2, BLOCKED: 1 } });
    expect(html).toContain('não saem até você gravar');
    expect(html).toContain('3 fichas estão paradas');
    expect(staleTotal({})).toBe(0);
  });

  it('situação que a API não mandou conta zero', () => {
    expect(submissionRows({ SENT: 4 }).map((r) => r.total)).toEqual([0, 0, 0, 0, 4, 0, 0]);
  });

  it('usuário com dois-pontos e caractere invisível colado são recusados, como no backend', () => {
    expect(credentialSchema.safeParse({ username: 'a:b', api_key: 'x' }).success).toBe(false);
    expect(credentialSchema.safeParse({ username: 'a', api_key: 'x\u200by' }).success).toBe(false);
    expect(credentialSchema.parse({ username: ' a ', api_key: ' x ' })).toEqual({ username: 'a', api_key: 'x' });
  });

  it('o início vai no horário de Brasília; vazio não vai', () => {
    expect(startsAtISO('2027-01-10T08:00')).toBe('2027-01-10T08:00:00-03:00');
    expect(startsAtISO('')).toBeUndefined();
  });

  it('erro ao gravar nunca repete a chave; cofre sem chave tem mensagem própria; remover duas vezes não é erro', async () => {
    for (const status of [400, 500, 503]) {
      api.PUT.mockResolvedValueOnce({ error: { error: 'segredo-123' }, response: { ok: false, status } });
      const e = await saveCredential('simulator', { username: 'u', api_key: 'segredo-123' }).catch((x) => x);
      expect(e.message).not.toContain('segredo-123');
      if (status === 503) expect(e.message).toContain('suporte');
    }
    api.DELETE.mockResolvedValueOnce({ response: { ok: false, status: 404 } });
    await expect(removeCredential('simulator')).resolves.toBeUndefined();
  });
});
