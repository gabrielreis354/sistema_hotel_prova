import { Router } from 'express';
import authMiddleware from '../../middlewares/auth.middleware.js';
import tenantMiddleware from '../../middlewares/tenant.middleware.js';
import { requireRole } from '../../middlewares/role.middleware.js';

import GetTenantController from '../../app/Controllers/TenantApi/GetTenantController.js';
import UpdateTenantController from '../../app/Controllers/TenantApi/UpdateTenantController.js';
import ListCredentialController from '../../app/Controllers/CredentialApi/ListCredentialController.js';
import SaveCredentialController from '../../app/Controllers/CredentialApi/SaveCredentialController.js';
import DeleteCredentialController from '../../app/Controllers/CredentialApi/DeleteCredentialController.js';
import GetFnrhStatusController from '../../app/Controllers/TenantApi/GetFnrhStatusController.js';
import UpdateFnrhActivationController from '../../app/Controllers/TenantApi/UpdateFnrhActivationController.js';

// Auto-gestão do hotel (tenant do JWT). /me em vez de /:id: o admin só administra
// o próprio hotel — impossível referenciar outro tenant, sem risco de IDOR.
export default (() => {
    const router = Router();

    router.use(authMiddleware, tenantMiddleware);

    router.get('/me', GetTenantController);
    router.put('/me', requireRole('ADMIN'), UpdateTenantController);

    router.get('/me/credentials', requireRole('ADMIN'), ListCredentialController);
    router.put('/me/credentials/:provider/:environment', requireRole('ADMIN'), SaveCredentialController);
    router.delete('/me/credentials/:provider/:environment', requireRole('ADMIN'), DeleteCredentialController);

    // FNRH Digital (SPEC-12 §5.3): ativação pelo ADMIN e situação das fichas do hotel.
    router.get('/me/fnrh', requireRole('ADMIN'), GetFnrhStatusController);
    router.put('/me/fnrh', requireRole('ADMIN'), UpdateFnrhActivationController);

    return router;
})();
