import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Card, Field, Input, Notice, Section } from '@hotel/ui';
import { Select } from '../../components/Select.js';
import { TextArea } from '../../components/TextArea.js';
import { InfoNotice } from '../../components/InfoNotice.js';
import { messageOf } from '../../lib/http.js';
import { incompleteInput } from '../../lib/incompleteInput.js';
import { useKeepFocus } from '../../lib/keepFocus.js';
import { mutateOnce } from '../../lib/submitLock.js';
import type { Tenant } from '../tenant/index.js';
import {
  STATES,
  addressValues,
  cityCodeFor,
  cadasturNotice,
  changedHotelFields,
  hotelSchema,
  toHotelValues,
  type HotelValues,
} from './hotelRules.js';
import { useFindAddress, useUpdateHotel } from './queries.js';
import { HotelFieldError } from './settingsApi.js';

type Result = { tone: 'success' | 'error'; text: string };

/** Dados do hotel (RF-054, RF-061, RF-062). Um formulário só, com um botão: salva o que mudou. */
export function HotelForm({ tenant }: { tenant: Tenant }) {
  // A base da comparação é o que estava na tela, e muda só quando a própria pessoa salva.
  const [saved, setSaved] = useState(() => toHotelValues(tenant));
  // O mesmo valor, lido na hora: com a resposta entre dois cliques, a trava já soltou e a tela ainda não
  // redesenhou. Comparar com o `saved` daquele desenho mandava o PUT de novo (qa-explorador, 29/12).
  const savedNow = useRef(saved);
  const [cadastur, setCadastur] = useState(tenant.cadastur_status);
  const [result, setResult] = useState<Result | null>(null);
  const [cepError, setCepError] = useState<string | null>(null);
  const update = useUpdateHotel();
  const address = useFindAddress();
  const lock = useRef(false);
  const footerRef = useKeepFocus<HTMLDivElement>(String(update.isPending));
  const cepLock = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  // O endereço conferido por último (o gravado ou o da busca): é dele que o código do município vale.
  const [known, setKnown] = useState(saved);
  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    setError,
    setFocus,
    trigger,
    reset,
    watch,
    formState: { errors },
  } = useForm<HotelValues>({ resolver: zodResolver(hotelSchema(saved)), defaultValues: saved });

  const [city, cityCode, zip] = watch(['city', 'city_ibge_code', 'zip_code']);
  const digits = (cep: string) => cep.replace(/\D/g, '');
  const zipNotSearched = digits(zip) !== '' && digits(zip) !== digits(known.zip_code);
  const warning = cadasturNotice(cadastur);
  const syncCityCode = () => setValue('city_ibge_code', cityCodeFor(known, getValues('city'), getValues('state')));

  async function searchCep() {
    setCepError(null);
    if (getValues('zip_code').trim() === '') return setCepError('Digite o CEP para buscar');
    if (!(await trigger('zip_code'))) return;
    mutateOnce(cepLock, address.mutate, getValues('zip_code'), {
      onSuccess: (found) => {
        for (const [key, value] of Object.entries(addressValues(found, getValues('city')))) {
          setValue(key as keyof HotelValues, value, { shouldValidate: true });
        }
        setKnown(getValues());
      },
      onError: (e) => setCepError(messageOf(e)),
    });
  }

  function save(values: HotelValues) {
    setResult(null);
    const partial = incompleteInput(formRef.current?.querySelectorAll('input') ?? []);
    if (partial) {
      const what = partial.type === 'date' ? 'a data' : 'o horário';
      return setError(partial.name as keyof HotelValues, { message: `Complete ${what} ou apague o campo inteiro` }, { shouldFocus: true });
    }
    const changes = changedHotelFields(savedNow.current, values);
    if (Object.keys(changes).length === 0) return setResult({ tone: 'success', text: 'Nada mudou: os dados já estavam salvos.' });
    mutateOnce(lock, update.mutate, changes, {
      onSuccess: (updated) => {
        const next = toHotelValues(updated);
        savedNow.current = next;
        setSaved(next);
        setKnown(next);
        setCadastur(updated.cadastur_status);
        reset(next);
        setResult({ tone: 'success', text: 'Dados do hotel salvos.' });
      },
      onError: (e) => {
        if (e instanceof HotelFieldError) {
          setError(e.field, { message: e.message });
          // Depois do quadro em que os campos voltam a aceitar foco (o fieldset sai do disabled).
          window.setTimeout(() => setFocus(e.field));
          return;
        }
        setResult({ tone: 'error', text: messageOf(e) });
      },
    });
  }

  return (
    <Card className="p-4 sm:p-6">
      <form ref={formRef} onSubmit={handleSubmit(save, () => setResult(null))} noValidate>
        {/* Travado enquanto grava: o que fosse digitado agora se perderia quando a resposta chegasse. */}
        <fieldset disabled={update.isPending} className="min-w-0 space-y-6">
        <section className="space-y-3">
          <h2 className="text-section text-gray-800">Identificação</h2>
          <Field label="Nome do hotel" error={errors.name?.message}>
            <Input aria-invalid={!!errors.name} {...register('name')} />
          </Field>
          <Field label="Nome empresarial (opcional)" error={errors.legal_name?.message}>
            <Input aria-invalid={!!errors.legal_name} {...register('legal_name')} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="CNPJ (opcional)" error={errors.legal_id?.message}>
              <Input aria-invalid={!!errors.legal_id} placeholder="00.000.000/0000-00" autoComplete="off" {...register('legal_id')} />
            </Field>
            <Field label="Inscrição municipal (opcional)" error={errors.municipal_registration?.message}>
              <Input aria-invalid={!!errors.municipal_registration} autoComplete="off" {...register('municipal_registration')} />
            </Field>
          </div>
        </section>

        <Section title="Endereço">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1 sm:max-w-48">
              <Field label="CEP" error={errors.zip_code?.message ?? cepError ?? undefined}>
                <Input
                  aria-invalid={!!errors.zip_code || !!cepError}
                  inputMode="numeric"
                  placeholder="00000-000"
                  {...register('zip_code', { onChange: () => setCepError(null) })}
                />
              </Field>
            </div>
            {/* 28 px: a altura do rótulo com o espaço, para o botão alinhar com o campo e não com a mensagem de erro. */}
            <Button type="button" variant="secondary" className="mt-7 shrink-0 desk:h-[42px] desk:min-h-0" disabled={address.isPending} onClick={searchCep}>
              {address.isPending ? 'Buscando…' : 'Buscar CEP'}
            </Button>
          </div>
          {zipNotSearched && <p className="text-sm text-gray-600">O CEP mudou. Busque para conferir o endereço.</p>}
          <Field label="Rua" error={errors.street?.message}>
            <Input aria-invalid={!!errors.street} {...register('street')} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Número" error={errors.street_number?.message}>
              <Input aria-invalid={!!errors.street_number} {...register('street_number')} />
            </Field>
            <Field label="Complemento" error={errors.address_complement?.message}>
              <Input aria-invalid={!!errors.address_complement} {...register('address_complement')} />
            </Field>
          </div>
          <Field label="Bairro" error={errors.neighborhood?.message}>
            <Input aria-invalid={!!errors.neighborhood} {...register('neighborhood')} />
          </Field>
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <Field label="Cidade" error={errors.city?.message}>
              <Input aria-invalid={!!errors.city} {...register('city', { onChange: syncCityCode })} />
            </Field>
            <Field label="Estado" error={errors.state?.message}>
              <Select aria-invalid={!!errors.state} {...register('state', { onChange: syncCityCode })}>
                <option value="">—</option>
                {STATES.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {city.trim() !== '' && !cityCode && (
            <p className="text-sm text-gray-600">
              Falta o código do município, que o Ministério do Turismo exige nas fichas. Ele é preenchido pela busca do CEP.
            </p>
          )}
        </Section>

        <Section title="Cadastur">
          {warning && <InfoNotice>{warning}</InfoNotice>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Número do Cadastur" error={errors.cadastur_number?.message}>
              <Input aria-invalid={!!errors.cadastur_number} autoComplete="off" {...register('cadastur_number')} />
            </Field>
            <Field label="Válido até" error={errors.cadastur_expires_at?.message}>
              <Input type="date" max="9999-12-31" aria-invalid={!!errors.cadastur_expires_at} {...register('cadastur_expires_at')} />
            </Field>
          </div>
        </Section>

        <Section title="Horários">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Entrada a partir de" error={errors.check_in_time?.message}>
              <Input type="time" aria-invalid={!!errors.check_in_time} {...register('check_in_time')} />
            </Field>
            <Field label="Saída até" error={errors.check_out_time?.message}>
              <Input type="time" aria-invalid={!!errors.check_out_time} {...register('check_out_time')} />
            </Field>
          </div>
          <p className="text-sm text-gray-600">Sem horário de saída, vale 12:00. A entrada pode ficar até 3 horas depois.</p>
          <Field label="Entrada antecipada e saída tardia" error={errors.off_hours_policy?.message}>
            <TextArea
              aria-invalid={!!errors.off_hours_policy}
              aria-describedby="politica-ajuda"
              placeholder="Ex.: saída até 18h, meia diária, conforme disponibilidade"
              {...register('off_hours_policy')}
            />
          </Field>
          <p id="politica-ajuda" className="text-sm text-gray-600">
            Regra e valores aparecem na página de reserva. O hotel só pode cobrar entrada antecipada ou saída tardia se a regra estiver escrita aqui.
          </p>
        </Section>

        <Section title="Reserva pela internet">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Página de reserva" error={errors.booking_enabled?.message}>
              <Select {...register('booking_enabled')}>
                <option value="true">Ligada</option>
                <option value="false">Desligada</option>
              </Select>
            </Field>
            <Field label="Sinal por PIX (% da reserva)" error={errors.deposit_percent?.message}>
              <Input aria-invalid={!!errors.deposit_percent} inputMode="numeric" {...register('deposit_percent')} />
            </Field>
          </div>
        </Section>

        <div ref={footerRef} className="space-y-3">
          {result && <Notice tone={result.tone}>{result.text}</Notice>}
          <Button type="submit" className="w-full sm:w-auto" disabled={update.isPending || address.isPending}>
            {update.isPending ? 'Salvando…' : 'Salvar dados do hotel'}
          </Button>
        </div>
        </fieldset>
      </form>
    </Card>
  );
}
