import bcrypt from 'bcryptjs';
import UserModel from '../../Models/UserModel.js';
import { VALID_ROLES } from '../../utils/roles.js';
import { parseUserCpf } from '../../utils/userCpf.js';
import uniqueConstraintConflict from '../../utils/uniqueConstraintConflict.js';
import { logError } from '../../utils/logError.js';

export default async function CreateUserController(request, response) {
    try {
        const tenantId = request.user.tenantId;
        const { name, email, password, role } = request.body;

        const errors = [];
        if (!name)     errors.push('name obrigatório');
        if (!email)    errors.push('email obrigatório');
        if (!password) errors.push('password obrigatório');
        if (role !== undefined && !VALID_ROLES.includes(role)) {
            errors.push(`role inválido — use um de: ${VALID_ROLES.join(', ')}`);
        }
        const { cpf, error: cpfError } = parseUserCpf(request.body.cpf);
        if (cpfError) errors.push(cpfError);
        if (errors.length) return response.status(400).json({ errors });

        const existing = await UserModel.findOne({ where: { email, tenant_id: tenantId } });
        if (existing) return response.status(409).json({ error: 'E-mail já cadastrado neste tenant' });

        const password_hash = await bcrypt.hash(password, 10);
        const user = await UserModel.create({
            tenant_id: tenantId,
            name,
            email,
            password_hash,
            role: role || 'RECEPTIONIST',
            cpf: cpf ?? null
        });

        const { password_hash: _, ...data } = user.toJSON();
        return response.status(201).json(data);
    } catch (error) {
        // Race no check-then-act acima: o índice único barra a segunda gravação.
        // Sem isto o conflito do cliente viraria 500.
        const conflito = uniqueConstraintConflict(error, response);
        if (conflito) return conflito;
        logError('CreateUserController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
