import { DataTypes } from 'sequelize';
import sequelize from '../../database/connections/sequelize.js';

const TenantModel = sequelize.define(
    'TenantModel',
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        name: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        subdomain: {
            type: DataTypes.TEXT,
            allowNull: false,
            unique: true
        },
        legal_id: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        status: {
            type: DataTypes.TEXT,
            allowNull: false,
            defaultValue: 'ACTIVE'
        },
        // Motor de reserva direta: liga/desliga a página pública de reservas do hotel.
        booking_enabled: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true
        },
        // Percentual da reserva cobrado como sinal/depósito no PIX online.
        // Ex.: 30 = cobra 30% no ato; o restante é pago no check-in.
        deposit_percent: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 30,
            validate: { min: 0, max: 100 }
        },
        // Dados que as obrigações legais pedem (RF-054). Formato validado em app/utils/hotelProfile.js.
        legal_name: { type: DataTypes.TEXT, allowNull: true },
        municipal_registration: { type: DataTypes.TEXT, allowNull: true },
        zip_code: { type: DataTypes.TEXT, allowNull: true },
        street: { type: DataTypes.TEXT, allowNull: true },
        street_number: { type: DataTypes.TEXT, allowNull: true },
        address_complement: { type: DataTypes.TEXT, allowNull: true },
        neighborhood: { type: DataTypes.TEXT, allowNull: true },
        city: { type: DataTypes.TEXT, allowNull: true },
        state: { type: DataTypes.TEXT, allowNull: true },
        city_ibge_code: { type: DataTypes.TEXT, allowNull: true },
        cadastur_number: { type: DataTypes.TEXT, allowNull: true },
        cadastur_expires_at: { type: DataTypes.DATEONLY, allowNull: true },
        check_in_time: { type: DataTypes.TEXT, allowNull: true },
        check_out_time: { type: DataTypes.TEXT, allowNull: true },
        off_hours_policy: { type: DataTypes.TEXT, allowNull: true },
        // Ativação da FNRH pelo ADMIN (SPEC-12 §5.3): só check-ins a partir daqui entram na fila.
        // Nulo = desligada. Gravar a chave não basta, e ativar não envia check-ins anteriores.
        fnrh_starts_at: { type: DataTypes.DATE, allowNull: true }
    },
    {
        tableName: 'tenants',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    }
);

export default TenantModel;
