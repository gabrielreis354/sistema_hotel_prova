import { Card, ErrorState, Notice, Section, Spinner } from '@hotel/ui';
import { InfoNotice } from '../../components/InfoNotice.js';
import { useOnline } from '../../lib/online.js';
import { ActivationSection } from './components/ActivationSection.js';
import { CredentialSection } from './components/CredentialSection.js';
import { SettingsHeader } from './components/SettingsHeader.js';
import type { Credential, FnrhStatus } from './fnrhApi.js';
import { ENVIRONMENT_LABEL, staleTotal, submissionRows } from './fnrhRules.js';
import { useCredentials, useFnrhStatus } from './queries.js';

/** Configurações → FNRH (T-05.8, CA-12.a e CA-12.ap): credencial, ativação e situação das fichas. */
export function FnrhSettingsPage() {
  const status = useFnrhStatus();
  const credentials = useCredentials();
  const online = useOnline();
  const failed = (status.isError && !status.data) || (credentials.isError && !credentials.data);

  return (
    <div className="space-y-4">
      <SettingsHeader />
      <div className="max-w-xl">
        {status.data && credentials.data ? (
          <FnrhPanel status={status.data} credentials={credentials.data} />
        ) : failed ? (
          <ErrorState
            message="Não foi possível carregar a FNRH. Verifique a conexão e tente de novo."
            onRetry={() => {
              void status.refetch();
              void credentials.refetch();
            }}
          />
        ) : online ? (
          <Spinner label="Carregando FNRH…" />
        ) : (
          <p className="text-sm text-gray-700">Sem conexão. A situação da FNRH aparece quando a rede voltar.</p>
        )}
      </div>
    </div>
  );
}

export function FnrhPanel({ status, credentials }: { status: FnrhStatus; credentials: Credential[] }) {
  const { environment } = status;
  const stale = staleTotal(status.stale);
  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-section text-gray-800">Ficha Nacional de Registro de Hóspedes</h2>
        <p className="text-sm text-gray-700">O sistema envia ao Ministério do Turismo a ficha de cada hóspede, na entrada e na saída.</p>
        {environment && <p className="text-sm text-gray-600">{ENVIRONMENT_LABEL[environment]}</p>}
      </div>
      {!environment ? (
        <InfoNotice>O envio está desligado neste servidor. Até ser ligado pelo suporte do sistema, registre os hóspedes no portal do Ministério do Turismo.</InfoNotice>
      ) : (
        <>
          <CredentialSection
            environment={environment}
            blocked={status.submissions.BLOCKED ?? 0}
            credential={credentials.find((c) => c.provider === 'fnrh' && c.environment === environment)}
          />
          <ActivationSection status={status} />
          <Section title="Situação das fichas">
            {stale > 0 && (
              <Notice tone="error">
                {stale === 1 ? '1 ficha está parada' : `${stale} fichas estão paradas`} há mais de 24 horas.
              </Notice>
            )}
            <dl className="divide-y divide-gray-100 text-sm">
              {submissionRows(status.submissions).map((r) => (
                <div key={r.status} className="flex items-baseline justify-between gap-4 py-2">
                  <dt>
                    <span className="font-medium text-gray-900">{r.label}</span>
                    <span className="block text-gray-600">{r.help}</span>
                  </dt>
                  <dd className="font-semibold tabular-nums text-gray-900">{r.total}</dd>
                </div>
              ))}
            </dl>
          </Section>
        </>
      )}
    </Card>
  );
}
