/**
 * Ambiente da FNRH deste servidor (SPEC-12 §5.3), pelo FNRH_PROVIDER:
 *   off          nada entra na fila (padrão)
 *   simulator    envia ao FNRH_SIMULATOR_URL (tests/helpers/fnrhSimulator.js)
 *   homologation envia à homologação do Serpro
 *   production   envia ao governo; só com FNRH_PRODUCTION_ALLOWED=true
 *
 * Os endereços do governo ficam fixos aqui: endereço livre permitiria desviar dado de hóspede e
 * credencial do hotel para outro servidor. Valor desconhecido impede o boot (allowlist, mesmo
 * padrão do PIX_PROVIDER), e a mensagem não repete o valor lido.
 */
export const FNRH_GOVERNMENT_URLS = Object.freeze({
    homologation: 'https://hom-lowcode.serpro.gov.br/FNRH_API/rest/v2',
    production: 'https://fnrh.turismo.serpro.gov.br/FNRH_API/rest/v2',
});

const PROVIDERS = ['off', 'simulator', 'homologation', 'production'];
const OFF = Object.freeze({ provider: 'off', environment: null, baseUrl: null });

function simulatorUrl(env) {
    const value = (env.FNRH_SIMULATOR_URL || '').trim();
    let url;
    try {
        url = new URL(value);
    } catch {
        throw new Error('FNRH_SIMULATOR_URL ausente ou inválida: obrigatória com FNRH_PROVIDER=simulator');
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('FNRH_SIMULATOR_URL deve ser http ou https');
    }
    return value.replace(/\/+$/, '');
}

/** `{ provider, environment, baseUrl }` do ambiente pedido. Lança se a configuração não vale. */
export function resolveFnrhConfig(env = process.env) {
    const provider = (env.FNRH_PROVIDER || '').trim().toLowerCase() || 'off';
    if (!PROVIDERS.includes(provider)) {
        throw new Error(`FNRH_PROVIDER desconhecido. Use um destes: ${PROVIDERS.join(', ')}`);
    }
    if (provider === 'off') return OFF;
    if (provider === 'production' && env.FNRH_PRODUCTION_ALLOWED !== 'true') {
        throw new Error('FNRH_PROVIDER=production exige FNRH_PRODUCTION_ALLOWED=true');
    }
    if (!(env.CREDENTIALS_KEY || '').trim()) {
        throw new Error('CREDENTIALS_KEY é obrigatória com a FNRH ligada: a credencial de cada hotel fica cifrada no cofre');
    }
    const baseUrl = provider === 'simulator' ? simulatorUrl(env) : FNRH_GOVERNMENT_URLS[provider];
    return Object.freeze({ provider, environment: provider, baseUrl });
}

/** Ambiente ativo, ou `null` com a FNRH desligada. É o que o check-in grava na ficha. */
export function activeFnrhEnvironment(env = process.env) {
    return resolveFnrhConfig(env).environment;
}
