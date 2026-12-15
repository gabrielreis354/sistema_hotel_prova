import { DataTypes } from 'sequelize';
import sequelize from '../../database/connections/sequelize.js';

/**
 * Credencial de terceiro do hotel (SPEC-12, D-8). `secret` só guarda o texto cifrado por
 * app/utils/credentialCipher.js. Sem soft delete: credencial removida tem de sair do banco.
 * Acesso só por app/services/credentials/index.js.
 */
const TenantCredentialModel = sequelize.define('TenantCredential', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    tenant_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'tenants', key: 'id' },
        onDelete: 'CASCADE'
    },
    provider: { type: DataTypes.TEXT, allowNull: false },
    environment: { type: DataTypes.TEXT, allowNull: false },
    secret: { type: DataTypes.TEXT, allowNull: false }
}, {
    tableName: 'tenant_credentials',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [{
        unique: true,
        fields: ['tenant_id', 'provider', 'environment'],
        name: 'tenant_credentials_slot_unique'
    }]
});

export default TenantCredentialModel;
