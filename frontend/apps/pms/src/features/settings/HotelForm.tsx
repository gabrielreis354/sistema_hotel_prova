import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Card, Field, Input, Notice, Section } from '@hotel/ui';
import { Select } from '../../components/Select.js';
import { TextArea } from '../../components/TextArea.js';
import { InfoNotice } from '../../components/InfoNotice.js';
import { mutateOnce } from '../../lib/submitLock.js';
import type { Tenant } from '../tenant/index.js';
import {
  STATES,
  addressValues,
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
  const [cadastur, setCadastur] = useState(tenant.cadastur_status);
  const [result, setResult] = useState<Result | null>(null);
  const [cepError, setCepError] = useState<string | null>(null);
  const update = useUpdateHotel();
  const address = useFindAddress();
  const lock = useRef(false);
  const cepLock = useRef(false);
  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    setError,
    trigger,
    reset,
    watch,
    formState: { errors },
  } = useForm<HotelValues>({ resolver: zodResolver(hotelSchema(saved.legal_id)), defaultValues: saved });

  const [city, cityCode] = watch(['city', 'city_ibge_code']);
  const warning = cadasturNotice(cadastur);
  // Cidade ou estado digitados à mão: o código do município era do endereço anterior.
  const clearCityCode = () => setValue('city_ibge_code', '');

  async function searchCep() {
    setCepError(null);
    if (getValues('zip_code').trim() === '') return setCepError('Digite o CEP para buscar');
    if (!(await trigger('zip_code'))) return;
    mutateOnce(cepLock, address.mutate, getValues('zip_code'), {
      onSuccess: (found) => {
        for (const [key, value] of Object.entries(addressValues(found))) {
          setValue(key as keyof HotelValues, value, { shouldValidate: true });
        }
      },
      onError: (e) => setCepError(e.message),
    });
  }

  function save(values: HotelValues) {
    setResult(null);
    const changes = changedHotelFields(saved, values);
    if (Object.keys(changes).length === 0) return setResult({ tone: 'success', text: 'Nada mudou: os dados já estavam salvos.' });
    mutateOnce(lock, update.mutate, changes, {
      onSuccess: (updated) => {
        const next = toHotelValues(updated);
        setSaved(next);
        setCadastur(updated.cadastur_status);
        reset(next);
        setResult({ tone: 'success', text: 'Dados do hotel salvos.' });
      },
      onError: (e) => {
        if (e instanceof HotelFieldError) return setError(e.field, { message: e.message }, { shouldFocus: true });
        setResult({ tone: 'error', text: e.message });
      },
    });
  }

  return (
    <Card className="p-4 sm:p-6">
      <form onSubmit={handleSubmit(save, () => setResult(null))} className="space-y-6" noValidate>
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
              <Input aria-invalid={!!errors.city} {...register('city', { onChange: clearCityCode })} />
            </Field>
            <Field label="Estado" error={errors.state?.message}>
              <Select aria-invalid={!!errors.state} {...register('state', { onChange: clearCityCode })}>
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
              <Input type="date" aria-invalid={!!errors.cadastur_expires_at} {...register('cadastur_expires_at')} />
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

        <div className="space-y-3">
          {result && <Notice tone={result.tone}>{result.text}</Notice>}
          <Button type="submit" className="w-full sm:w-auto" disabled={update.isPending}>
            {update.isPending ? 'Salvando…' : 'Salvar dados do hotel'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
