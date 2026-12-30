import { DataTypes } from 'sequelize';
import sequelize from '../../database/connections/sequelize.js';

/**
 * Entrada antes do horário de entrada ou saída depois do de saída (SPEC-12, CA-12.u, D-5, D-6).
 * O sistema avisa e não cobra sozinho: a recepção decide, e a decisão fica aqui, com quem decidiu.
 * Cobrar lança o valor na conta da estadia (`account_item_id`); o total da reserva não muda.
 *
 * Uma linha por reserva e tipo. `scheduled_time` é o horário do hotel naquele momento: se o hotel
 * mudar o horário depois, a decisão continua explicada.
 */
const ReservationOffHoursModel = sequelize.define('ReservationOffHours', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    tenant_id: {
        type: DataTypes.UUID, allowNull: false,
        references: { model: 'tenants', key: 'id' }, onDelete: 'CASCADE'
    },
    reservation_id: {
        type: DataTypes.UUID, allowNull: false,
        references: { model: 'reservations', key: 'id' }, onDelete: 'CASCADE'
    },
    kind: { type: DataTypes.TEXT, allowNull: false },
    decision: { type: DataTypes.TEXT, allowNull: false },
    amount: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    account_item_id: {
        type: DataTypes.UUID, allowNull: true,
        references: { model: 'account_items', key: 'id' }, onDelete: 'RESTRICT'
    },
    scheduled_time: { type: DataTypes.TEXT, allowNull: false },
    decided_by: {
        type: DataTypes.UUID, allowNull: false,
        references: { model: 'users', key: 'id' }, onDelete: 'RESTRICT'
    }
}, {
    tableName: 'reservation_off_hours',
    timestamps: true,
    createdAt: 'decided_at',
    updatedAt: 'updated_at',
    indexes: [{ unique: true, fields: ['reservation_id', 'kind'], name: 'reservation_off_hours_kind_unique' }]
});

export default ReservationOffHoursModel;
