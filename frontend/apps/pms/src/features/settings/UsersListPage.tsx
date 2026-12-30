import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ErrorState, Notice, Spinner, Table, Td, Th, THead, Tr } from '@hotel/ui';
import { ButtonLink } from '../../components/links.js';
import { useOnline } from '../../lib/online.js';
import { useAuthStore } from '../../stores/auth.js';
import { SettingsHeader } from './components/SettingsHeader.js';
import { useUsers } from './queries.js';
import { roleLabel, sortUsers } from './userRules.js';

/** Configurações → Usuários (T-05.8, CA-05.8.a). Sem estado vazio: quem abre a tela já é um usuário. */
export function UsersListPage() {
  const { data, isError, refetch } = useUsers();
  const online = useOnline();
  const me = useAuthStore((s) => s.user?.id);
  const navigate = useNavigate();
  const location = useLocation();
  // Lido uma vez e tirado do histórico, para não reaparecer num recarregar (como na lista de contas).
  const [notice] = useState(() => (location.state as { notice?: string } | null)?.notice);
  useEffect(() => {
    if (notice) navigate(location.pathname, { replace: true, state: null });
  }, [notice, navigate, location.pathname]);
  const users = useMemo(() => sortUsers(data ?? []), [data]);

  return (
    <div className="space-y-4">
      <SettingsHeader
        action={
          <ButtonLink size="compact" to="/config/usuarios/novo">
            Novo usuário
          </ButtonLink>
        }
      />
      {notice && <Notice tone="success">{notice}</Notice>}
      {!data && isError && (
        <ErrorState message="Não foi possível carregar os usuários. Verifique a conexão e tente de novo." onRetry={() => refetch()} />
      )}
      {!data && !isError && (online ? <Spinner label="Carregando usuários…" /> : <p className="text-sm text-gray-700">Sem conexão. Os usuários aparecem quando a rede voltar.</p>)}
      {data && (
        <Table caption="Usuários do hotel">
          <THead>
            <Th>Nome</Th>
            <Th className="hidden sm:table-cell">Perfil</Th>
            <Th className="hidden sm:table-cell">CPF</Th>
            <Th>
              <span className="sr-only">Ações</span>
            </Th>
          </THead>
          <tbody>
            {users.map((u) => (
              <Tr key={u.id}>
                <Td>
                  <span className="font-medium [overflow-wrap:anywhere]">{u.name}</span>
                  {u.id === me && <span className="text-gray-600"> (você)</span>}
                  <span className="block break-all text-gray-600">{u.email}</span>
                  {/* No celular o perfil e a falta do CPF descem para cá: com mais colunas o e-mail quebrava no meio. */}
                  <span className="block text-gray-600 sm:hidden">
                    {roleLabel(u.role)}
                    {!u.cpf && ' · falta o CPF'}
                  </span>
                </Td>
                <Td className="hidden sm:table-cell">{roleLabel(u.role)}</Td>
                {/* Só se foi informado: o número é dado pessoal e a lista não precisa dele. */}
                <Td className="hidden text-gray-600 sm:table-cell">{u.cpf ? 'Informado' : 'Falta informar'}</Td>
                <Td align="right">
                  <ButtonLink variant="ghost" size="compact" to={`/config/usuarios/${u.id}/editar`} aria-label={`Editar ${u.name}`}>
                    Editar
                  </ButtonLink>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
