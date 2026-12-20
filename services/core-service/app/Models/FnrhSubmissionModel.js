import { DataTypes } from 'sequelize';
import sequelize from '../../database/connections/sequelize.js';

/**
 * Ficha de um hóspede na fila da FNRH Digital (SPEC-12 §5.2 e §5.4). Uma linha por hóspede da
 * estadia. Não guarda cópia do corpo enviado: o worker monta na hora, a partir do cadastro, e não
 * sobra uma segunda cópia de dado pessoal para proteger e apagar.
 *
 * - `requester_user_id`: quem fez o check-in. O CPF dele vai no cabeçalho `cpf_solicitante`;
 *   o de outra pessoa nunca é usado (CA-12.am).
 * - `next_attempt_at`: quando há trabalho a fazer (o primeiro envio, uma nova tentativa ou a
 *   saída). Nulo = nada a enviar agora.
 * - `lease_until`: prazo de posse do worker que pegou a linha. Vencido, outro pode pegar; antes
 *   de reenviar, ele consulta o que o MTur já gravou (CA-12.h).
 * - `error_code` e `error_message`: o motivo da última falha. A mensagem é a do MTur, mostrada à
 *   recepção; nunca vai ao log.
 */
const FnrhSubmissionModel = sequelize.define('FnrhSubmission', {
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
    stay_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'fnrh_stays', key: 'id' },
        onDelete: 'CASCADE'
    },
    guest_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'guests', key: 'id' }
    },
    requester_user_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'users', key: 'id' }
    },
    environment: { type: DataTypes.TEXT, allowNull: false },
    status: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'PENDING' },
    attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    next_attempt_at: { type: DataTypes.DATE, allowNull: true },
    lease_until: { type: DataTypes.DATE, allowNull: true },
    error_code: { type: DataTypes.TEXT, allowNull: true },
    error_message: { type: DataTypes.TEXT, allowNull: true },
    mtur_guest_id: { type: DataTypes.TEXT, allowNull: true },
    checked_in_at: { type: DataTypes.DATE, allowNull: false },
    checked_out_at: { type: DataTypes.DATE, allowNull: true },
    sent_at: { type: DataTypes.DATE, allowNull: true },
    completed_at: { type: DataTypes.DATE, allowNull: true }
}, {
    tableName: 'fnrh_submissions',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
        {
            unique: true,
            fields: ['stay_id', 'guest_id'],
            name: 'fnrh_submissions_stay_guest_unique'
        },
        {
            fields: ['environment', 'next_attempt_at'],
            name: 'fnrh_submissions_due'
        },
        {
            fields: ['tenant_id', 'status'],
            name: 'fnrh_submissions_tenant_status'
        }
    ]
});

export default FnrhSubmissionModel;
