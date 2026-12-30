import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input } from '@hotel/ui';
import { messageOf } from '../../lib/http.js';
import { ButtonLink } from '../../components/links.js';
import { Select } from '../../components/Select.js';
import { OWN_ROLE_REASON, ROLES, roleLabel, userSchema, type UserValues } from './userRules.js';
import { UserFieldError } from './usersApi.js';

export interface UserFormProps {
  mode: 'create' | 'edit';
  defaultValues: UserValues;
  /** A pessoa editando o próprio acesso: o perfil fica travado, com o motivo. */
  self?: boolean;
  submitting: boolean;
  /** Chama `fail` com o erro da API: o que é de um campo aparece nele, e o resto no rodapé. */
  onSubmit: (values: UserValues, fail: (error: Error) => void) => void;
}

export function UserForm({ mode, defaultValues, self = false, submitting, onSubmit }: UserFormProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const passwordId = useId();
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<UserValues>({ resolver: zodResolver(userSchema(mode)), defaultValues });
  const role = watch('role');

  function submit(values: UserValues) {
    setServerError(null);
    onSubmit(values, (e) => {
      if (e instanceof UserFieldError) setError(e.field, { message: e.message }, { shouldFocus: true });
      else setServerError(messageOf(e));
    });
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <Field label="Nome" error={errors.name?.message}>
        <Input aria-invalid={!!errors.name} autoComplete="off" autoFocus {...register('name')} />
      </Field>
      <Field label="E-mail (usado para entrar)" error={errors.email?.message}>
        <Input type="email" aria-invalid={!!errors.email} autoComplete="off" {...register('email')} />
      </Field>

      {self ? (
        <div className="space-y-1">
          <p className="text-sm font-medium text-gray-700">Perfil</p>
          <p className="text-gray-900">{roleLabel(role)}</p>
          <p className="text-sm text-gray-600">{OWN_ROLE_REASON}</p>
        </div>
      ) : (
        <div className="space-y-1">
          <Field label="Perfil" error={errors.role?.message}>
            <Select aria-describedby={`${passwordId}-perfil`} {...register('role')}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <p id={`${passwordId}-perfil`} className="text-sm text-gray-600">
            {ROLES.find((r) => r.value === role)?.description}
          </p>
        </div>
      )}

      <div className="space-y-1">
        <Field label="CPF (opcional)" error={errors.cpf?.message}>
          <Input
            aria-invalid={!!errors.cpf}
            aria-describedby={`${passwordId}-cpf`}
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            {...register('cpf')}
          />
        </Field>
        <p id={`${passwordId}-cpf`} className="text-sm text-gray-600">
          O Ministério do Turismo exige o CPF de quem faz o check-in. Sem ele, as fichas dos hóspedes ficam incompletas.
        </p>
      </div>

      <Field label={mode === 'create' ? 'Senha' : 'Nova senha (vazia mantém a atual)'} htmlFor={passwordId} error={errors.password?.message}>
        <Input
          id={passwordId}
          type={showPassword ? 'text' : 'password'}
          aria-invalid={!!errors.password}
          autoComplete="new-password"
          {...register('password')}
        />
      </Field>
      <Button type="button" variant="ghost" aria-controls={passwordId} onClick={() => setShowPassword((v) => !v)}>
        {showPassword ? 'Ocultar senha' : 'Mostrar senha'}
      </Button>

      {serverError && (
        <p role="alert" className="text-sm text-status-maintenance">
          {serverError}
        </p>
      )}

      <div className="flex gap-2 pt-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Salvando…' : mode === 'create' ? 'Cadastrar usuário' : 'Salvar'}
        </Button>
        <ButtonLink variant="ghost" to="/config/usuarios">
          Cancelar
        </ButtonLink>
      </div>
    </form>
  );
}
