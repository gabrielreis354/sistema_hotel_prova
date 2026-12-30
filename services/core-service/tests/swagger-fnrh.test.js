// Contrato OpenAPI da FNRH (T-12.4 A): o cliente tipado do frontend sai deste spec, e a tela da
// fase B lê a situação por ele. A resposta da API e o schema têm de bater.
import { describe, it, expect } from 'vitest';
import spec from '../config/swagger.js';
import { FNRH_STATUSES } from '../app/utils/fnrhEnums.js';

describe('Swagger — /tenants/me/fnrh', () => {
    const path = spec.paths['/tenants/me/fnrh'];
    const status = spec.components.schemas.FnrhStatus;

    it('GET e PUT respondem FnrhStatus', () => {
        for (const method of ['get', 'put']) {
            expect(path[method].responses[200].content['application/json'].schema).toEqual({ $ref: '#/components/schemas/FnrhStatus' });
            expect(path[method].responses[403]).toBeDefined();
        }
    });

    it('PUT exige enabled; starts_at é data e hora', () => {
        const body = path.put.requestBody.content['application/json'].schema;
        expect(body.required).toEqual(['enabled']);
        expect(body.properties.starts_at.format).toBe('date-time');
    });

    it('FnrhStatus lista todas as situações e nenhum dado de hóspede', () => {
        expect(Object.keys(status.properties.submissions.properties)).toEqual(FNRH_STATUSES);
        expect(Object.keys(status.properties).sort()).toEqual(['credential_configured', 'enabled', 'environment', 'stale', 'starts_at', 'submissions']);
    });
});
