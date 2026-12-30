import { onlyDigits } from '../../utils/onlyDigits.js';

/**
 * Corpo do POST /hospedagem/registrar (manual da API v2, páginas 46 a 49), montado na hora do
 * envio a partir do cadastro. Nada disto é gravado: a fila não guarda segunda cópia de dado pessoal.
 *
 * Fase A (T-12.4 A): usa o que o cadastro já tem, que é nome, CPF, e-mail e telefone. O que ainda
 * não existe no cadastro vai vazio, nunca inventado; nascimento, nacionalidade, endereço e o resto
 * da ficha entram com a T-05.10, e a lista completa de obrigatórios com o CA-12.g (fase B).
 * Gênero, raça e deficiência saem como "não informado", os valores do próprio domínio do MTur:
 * o hóspede decide se informa (CA-12.an).
 */
const NOT_INFORMED = Object.freeze({ gender: 'NAOINFORMADO', race: 'NAOINFORMAR', disability: 'NAOINFORMAR' });

/** Códigos do que falta para enviar. Vazio = pronta. */
export function missingData({ guest, requester }) {
    const missing = [];
    if (!onlyDigits(guest?.cpf)) missing.push('GUEST_DOCUMENT_MISSING');
    if (!onlyDigits(requester?.cpf)) missing.push('REQUESTER_CPF_MISSING');
    return missing;
}

export function buildRegistration({ stay, reservation, guest, checkedInAt }) {
    return {
        reserva: {
            numero_reserva: stay.reservation_number,
            numero_reserva_ota: '',
            data_entrada: reservation.check_in_date,
            data_saida: reservation.check_out_date,
            quantidade_hospede_adulto: 1,
            quantidade_hospede_menor: 0,
            origem_reserva_id: 'MEIOHOSPEDAGEM',
        },
        dados_hospede: [{
            is_principal: true,
            situacao_hospede: 'CHECKIN_REALIZADO',
            check_in_em: new Date(checkedInAt).toISOString(),
            check_out_em: '',
            dados_pessoais: {
                nome: guest.full_name,
                nome_social: '',
                PaisNacionalidade_id: '',
                genero_id: NOT_INFORMED.gender,
                GeneroDescricao: '',
                data_nascimento: '',
                raca_id: NOT_INFORMED.race,
                deficiencia_id: NOT_INFORMED.disability,
                tipo_deficiencia_id: '',
                documento_id: { numero_documento: onlyDigits(guest.cpf), tipo_documento_id: 'CPF' },
                contato: {
                    email: guest.email ?? '',
                    telefone: onlyDigits(guest.phone) ?? '',
                    cep: '',
                    logradouro: '',
                    numero: '',
                    complemento: '',
                    bairro: '',
                    PaisResidencia_id: '',
                    cidade_id: null,
                    estado_id: '',
                },
            },
            responsavel: { numero_documento: '', tipo_documento_id: '' },
            dados_ficha: { motivo_viagem_id: '', meio_transporte_id: '' },
        }],
    };
}
