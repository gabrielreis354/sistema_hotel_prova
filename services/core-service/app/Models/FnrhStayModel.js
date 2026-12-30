import { DataTypes } from 'sequelize';
import sequelize from '../../database/connections/sequelize.js';

/**
 * Estadia enviada à FNRH Digital (SPEC-12 §5.2): uma linha por reserva com check-in feito depois
 * da ativação do hotel. Guarda o ambiente em que nasceu e o id da reserva no MTur, que só existe
 * depois do primeiro envio aceito. Os hóspedes ficam em fnrh_submissions, um por linha.
 *
 * `reservation_number` é o `numero_reserva` enviado: o id da reserva no Gesway. É por ele que o
 * worker confere, antes de toda nova tentativa, se o MTur já gravou (CA-12.h).
 */
const FnrhStayModel = sequelize.define('FnrhStay', {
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
    reservation_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'reservations', key: 'id' },
        onDelete: 'CASCADE'
    },
    environment: { type: DataTypes.TEXT, allowNull: false },
    reservation_number: { type: DataTypes.TEXT, allowNull: false },
    mtur_reservation_id: { type: DataTypes.TEXT, allowNull: true }
}, {
    tableName: 'fnrh_stays',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [{
        unique: true,
        fields: ['reservation_id'],
        name: 'fnrh_stays_reservation_unique'
    }]
});

export default FnrhStayModel;
