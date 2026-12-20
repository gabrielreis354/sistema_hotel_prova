import bcrypt from 'bcryptjs';
import UserModel from '../../Models/UserModel.js';
import { VALID_ROLES } from '../../utils/roles.js';
import { parseUserCpf } from '../../utils/userCpf.js';
import uniqueConstraintConflict from '../../utils/uniqueConstraintConflict.js';
import { logError } from '../../utils/logError.js';

export default async function UpdateUserController(request, response) {
    try {
        const { id } = request.params;
        const tenantId = request.user.tenantId;
        const { name, email, password, role } = request.body;

        // Valida role no servidor — sem isso, um valor inválido só seria barrado
        // pelo CHECK do banco, virando 500 em vez de 400.
        if (role !== undefined && !VALID_ROLES.includes(role)) {
            return response.status(400).json({ error: `role inválido — use um de: ${VALID_ROLES.join(', ')}` });
        }

        const { cpf, error: cpfError } = parseUserCpf(request.body.cpf);
        if (cpfError) return response.status(400).json({ error: cpfError });

        const user = await UserModel.findOne({ where: { id, tenant_id: tenantId } });
        if (!user) return response.status(404).json({ error: 'Usuário não encontrado' });

        if (name)     user.name = name;
        if (email)    user.email = email;
        if (role)     user.role = role;
        if (password) user.password_hash = await bcrypt.hash(password, 10);

        if (cpf !== undefined) user.cpf = cpf;

        await user.save();
        const { password_hash: _, ...data } = user.toJSON();
        return response.json(data);
    } catch (error) {
        // Race no check-then-act acima: o índice único barra a segunda gravação.
        // Sem isto o conflito do cliente viraria 500.
        const conflito = uniqueConstraintConflict(error, response);
        if (conflito) return conflito;
        logError('UpdateUserController', error);
        return response.status(500).json({ error: 'Erro interno do servidor' });
    }
}
