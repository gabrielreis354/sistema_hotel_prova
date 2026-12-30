import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { isValidCpf } from '../../app/utils/isValidCpf.js';

/**
 * Simulador da API v2 da FNRH Digital (SPEC-12 §5.1), pelo manual do MTur/Serpro
 * (docs/referencias/fnrh/texto/api-v2-4-2.txt). É um servidor HTTP à parte, não um objeto falso
 * dentro do código: o cliente testado (app/services/fnrh/FnrhClient.js) é o mesmo que falará
 * com o governo. Integrar de verdade é trocar o endereço e a credencial.
 *
 * Rotas da fase A: POST /hospedagem/registrar, GET /reservas, GET /reservas/{id}/hospedes e
 * PATCH /hospedes/{id}/checkout. A validação do corpo cobre o que a fase A envia; a lista
 * completa das páginas 46 a 49 (CA-12.g) entra na fase B.
 *
 * Leitura nossa, a conferir na homologação: o manual não diz o que acontece com `numero_reserva`
 * repetido nem com 403. Aqui o repetido dá 400 e o 403 só sai por falha injetada.
 *
 * Falhas injetadas, por rota (`registrar`, `listarReservas`, `hospedesDaReserva`, `checkoutHospede`):
 *   { status: 500 }          responde o status, sem fazer nada
 *   { hangMs: 5000 }         demora mais que o prazo do cliente, sem fazer nada
 *   { hangAfterWriteMs }     grava e só então demora: o "MTur gravou, nós não soubemos" (CA-12.h)
 *
 * Também roda sozinho para desenvolvimento:
 *   FNRH_SIMULATOR_PORT=4010 FNRH_SIMULATOR_CREDENTIALS=usuario:chave node tests/helpers/fnrhSimulator.js
 */
export const SIMULATOR_BASE_PATH = '/FNRH_API/rest/v2';

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DOCUMENT_TYPES = ['CPF', 'PASSAPORTE'];
const GUEST_SITUATIONS = ['PRECHECKIN_PENDENTE', 'PRECHECKIN_REALIZADO', 'CHECKIN_REALIZADO'];

const error = (codigo, erro, mensagem) => ({ status: codigo, body: { erro, mensagem, codigo } });
const ok = (body) => ({ status: 200, body });
const bad = (mensagem) => error(400, 'Bad Request', mensagem);

function parseBasic(header) {
    const match = /^Basic\s+(.+)$/i.exec(header || '');
    if (!match) return null;
    const decoded = Buffer.from(match[1], 'base64').toString('utf8');
    const colon = decoded.indexOf(':');
    return colon < 0 ? null : { username: decoded.slice(0, colon), apiKey: decoded.slice(colon + 1) };
}

function validateRegistration(body) {
    const reserva = body?.reserva;
    if (!reserva || typeof reserva !== 'object') return 'reserva é obrigatória';
    if (!reserva.numero_reserva) return 'numero_reserva é obrigatório';
    if (!DATE.test(reserva.data_entrada ?? '')) return 'data_entrada inválida (YYYY-MM-DD)';
    if (!DATE.test(reserva.data_saida ?? '')) return 'data_saida inválida (YYYY-MM-DD)';
    if (reserva.data_saida <= reserva.data_entrada) return 'data_saida deve ser posterior à data_entrada';
    const guests = body.dados_hospede;
    if (!Array.isArray(guests) || guests.length === 0) return 'dados_hospede é obrigatório';
    if (guests.filter((g) => g.is_principal === true).length !== 1) return 'informe um hóspede principal';
    for (const guest of guests) {
        if (!GUEST_SITUATIONS.includes(guest.situacao_hospede)) return 'situacao_hospede inválida';
        if (guest.situacao_hospede === 'CHECKIN_REALIZADO' && !ISO_UTC.test(guest.check_in_em ?? '')) {
            return 'check_in_em obrigatório (ISO 8601 UTC) para CHECKIN_REALIZADO';
        }
        const pessoais = guest.dados_pessoais;
        if (!pessoais?.nome) return 'nome é obrigatório';
        const documento = pessoais.documento_id;
        if (!DOCUMENT_TYPES.includes(documento?.tipo_documento_id)) return 'tipo_documento_id inválido';
        if (!documento.numero_documento) return 'numero_documento é obrigatório';
        if (documento.tipo_documento_id === 'CPF' && !isValidCpf(documento.numero_documento)) return 'CPF inválido';
    }
    return null;
}

export async function startFnrhSimulator({ port = 0, credentials = [], acceptAnyCredential = false } = {}) {
    const accepted = new Map(credentials.map(({ username, apiKey }) => [username, apiKey]));
    const faults = new Map();
    const reservations = new Map();   // reserva_id → reserva
    const guests = new Map();         // hospede_id → { reserva_id, pessoa, situacao, checkout_em }
    const requests = [];
    const sockets = new Set();

    const takeFault = (route) => {
        const queue = faults.get(route);
        return queue?.length ? queue.shift() : null;
    };

    const routes = [
        ['POST', /^\/hospedagem\/registrar$/, 'registrar', (req) => {
            const message = validateRegistration(req.json);
            if (message) return bad(message);
            const { reserva } = req.json;
            const repeated = [...reservations.values()].some((r) => r.owner === req.owner && r.numero_reserva === reserva.numero_reserva);
            if (repeated) return bad('numero_reserva já cadastrado para este meio de hospedagem');

            const reservaId = randomUUID();
            const record = {
                owner: req.owner,
                reserva_id: reservaId,
                numero_reserva: reserva.numero_reserva,
                numero_reserva_ota: reserva.numero_reserva_ota ?? '',
                situacao_reserva_id: 'CRIADA',
                origem_reserva_id: reserva.origem_reserva_id ?? 'MEIOHOSPEDAGEM',
                data_entrada: reserva.data_entrada,
                data_saida: reserva.data_saida,
                quantidade_hospede_adulto: reserva.quantidade_hospede_adulto ?? req.json.dados_hospede.length,
            };
            reservations.set(reservaId, record);
            const dadosHospedes = req.json.dados_hospede.map((guest) => {
                const hospedeId = randomUUID();
                const documento = guest.dados_pessoais.documento_id;
                guests.set(hospedeId, {
                    reserva_id: reservaId,
                    pessoa_id: randomUUID(),
                    nome: guest.dados_pessoais.nome,
                    numero: documento.numero_documento,
                    tipo_documento_id: documento.tipo_documento_id,
                    situacao: guest.situacao_hospede,
                    is_principal: guest.is_principal === true,
                    checkin_em: guest.check_in_em || null,
                    checkout_em: null,
                    cpf_solicitante: req.cpfSolicitante,
                });
                if (guest.situacao_hospede === 'CHECKIN_REALIZADO') record.situacao_reserva_id = 'EM_ANDAMENTO';
                return {
                    hospede_id: hospedeId,
                    hospede: {
                        is_principal: guest.is_principal === true,
                        pessoa_id: guests.get(hospedeId).pessoa_id,
                        reserva_id: reservaId,
                        situacao_hospede_id: guest.situacao_hospede,
                    },
                };
            });
            const { owner, ...publicRecord } = record;
            return ok({ dados: { reserva: { ...publicRecord, link_precheckin: `https://simulador.invalid/precheckin/${reservaId}` }, dados_hospedes: dadosHospedes } });
        }],
        ['GET', /^\/reservas$/, 'listarReservas', (req) => {
            const page = Number(req.query.get('page_number'));
            if (!Number.isInteger(page) || page < 1) return bad('page_number é obrigatório e começa em 1');
            // O manual não diz se o filtro é exato. O simulador usa o pior caso, por trecho: "R-1"
            // traz também "R-10", e o cliente tem de comparar por igualdade.
            const code = req.query.get('codigo_reserva');
            const dados = [...reservations.values()]
                .filter((r) => r.owner === req.owner && (!code || r.numero_reserva.includes(code)))
                .map(({ owner, quantidade_hospede_adulto, ...r }) => r);
            const pageSize = 200;
            return ok({
                pagination: { TamanhoPagina: pageSize, PaginaAtual: page, TotalRegistros: dados.length, TotalPaginas: Math.max(1, Math.ceil(dados.length / pageSize)) },
                dados: dados.slice((page - 1) * pageSize, page * pageSize),
            });
        }],
        ['GET', /^\/reservas\/([^/]+)\/hospedes$/, 'hospedesDaReserva', (req, [reservaId]) => {
            const reservation = reservations.get(reservaId);
            if (!reservation || reservation.owner !== req.owner) return error(404, 'Not Found', 'Reserva não encontrada');
            const dados = [...guests.entries()]
                .filter(([, g]) => g.reserva_id === reservaId)
                .map(([hospedeId, g]) => ({
                    pessoa: { pessoa_id: g.pessoa_id, nome: g.nome, numero: g.numero, tipo_documento_id: g.tipo_documento_id },
                    hospede: {
                        hospede_id: hospedeId,
                        reserva_id: reservaId,
                        pessoa_id: g.pessoa_id,
                        situacao_hospede_id: g.situacao,
                        responsavel_quarto: g.is_principal,
                        checkin_em: g.checkin_em,
                        checkout_em: g.checkout_em,
                    },
                }));
            return ok({ dados });
        }],
        ['PATCH', /^\/hospedes\/([^/]+)\/checkout$/, 'checkoutHospede', (req, [hospedeId]) => {
            const guest = guests.get(hospedeId);
            if (!guest || reservations.get(guest.reserva_id)?.owner !== req.owner) return error(404, 'Not Found', 'Hóspede não encontrado');
            if (!/^text\/plain/i.test(req.headers['content-type'] || '')) return bad('informe a data e hora em texto puro, não JSON');
            const when = req.raw.trim();
            if (!ISO_UTC.test(when)) return bad('data_hora inválida: ISO 8601 com timezone UTC (Z)');
            if (guest.situacao !== 'CHECKIN_REALIZADO') return bad('check-out só depois do check-in');
            guest.situacao = 'CHECKOUT_REALIZADO';
            guest.checkout_em = when;
            const pending = [...guests.values()].some((g) => g.reserva_id === guest.reserva_id && g.situacao !== 'CHECKOUT_REALIZADO');
            if (!pending) reservations.get(guest.reserva_id).situacao_reserva_id = 'FINALIZADA';
            return ok({ dados: { hospede_id: hospedeId, situacao_id: 'CHECKOUT_REALIZADO', data_hora: when } });
        }],
    ];

    function authorize(req) {
        const basic = parseBasic(req.headers.authorization);
        if (!basic || !basic.username || !basic.apiKey) return null;
        if (acceptAnyCredential) return basic.username;
        return accepted.get(basic.username) === basic.apiKey ? basic.username : null;
    }

    const server = createServer((request, response) => {
        const chunks = [];
        request.on('data', (chunk) => chunks.push(chunk));
        request.on('end', async () => {
            const url = new URL(request.url, 'http://simulador');
            const send = ({ status, body }) => {
                if (response.destroyed) return;
                response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
                response.end(JSON.stringify(body));
            };
            if (!url.pathname.startsWith(SIMULATOR_BASE_PATH)) return send(error(404, 'Not Found', 'Rota não encontrada'));
            const path = url.pathname.slice(SIMULATOR_BASE_PATH.length) || '/';
            const route = routes.find(([method, pattern]) => method === request.method && pattern.test(path));
            if (!route) return send(error(404, 'Not Found', 'Rota não encontrada'));
            const [, pattern, name, handler] = route;

            const raw = Buffer.concat(chunks).toString('utf8');
            const req = { headers: request.headers, query: url.searchParams, raw, json: null, owner: null, cpfSolicitante: null };
            requests.push({ route: name, method: request.method, path, headers: { ...request.headers }, body: raw });

            const owner = authorize(req);
            if (!owner) return send(error(401, 'Unauthorized', 'Credenciais inválidas ou ausentes'));
            req.owner = owner;

            const fault = takeFault(name);
            if (fault?.status) return send(error(fault.status, 'Simulated', `falha simulada ${fault.status}`));
            if (fault?.hangMs) return setTimeout(() => send(error(500, 'Simulated', 'resposta atrasada')), fault.hangMs);

            if (name === 'registrar') {
                const cpf = request.headers.cpf_solicitante;
                if (!cpf || !isValidCpf(String(cpf))) return send(bad('cabeçalho cpf_solicitante obrigatório, com CPF válido'));
                req.cpfSolicitante = String(cpf);
                try {
                    req.json = JSON.parse(raw);
                } catch {
                    return send(bad('corpo JSON inválido'));
                }
            }

            const result = handler(req, pattern.exec(path).slice(1));
            if (fault?.hangAfterWriteMs) return setTimeout(() => send(error(500, 'Simulated', 'resposta perdida')), fault.hangAfterWriteMs);
            return send(result);
        });
    });
    server.on('connection', (socket) => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
    });

    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
    const { port: actualPort } = server.address();

    return {
        url: `http://127.0.0.1:${actualPort}${SIMULATOR_BASE_PATH}`,
        requests,
        reservations,
        guests,
        addCredential(username, apiKey) {
            accepted.set(username, apiKey);
        },
        revokeCredential(username) {
            accepted.delete(username);
        },
        /** Próximas `times` chamadas da rota falham do jeito pedido. */
        failNext(route, fault, times = 1) {
            const queue = faults.get(route) ?? [];
            for (let i = 0; i < times; i += 1) queue.push(fault);
            faults.set(route, queue);
        },
        reset() {
            faults.clear();
            reservations.clear();
            guests.clear();
            requests.length = 0;
        },
        close() {
            for (const socket of sockets) socket.destroy();
            return new Promise((resolve) => server.close(resolve));
        },
    };
}

// Execução direta: simulador para desenvolvimento, fora da suíte.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const credentials = (process.env.FNRH_SIMULATOR_CREDENTIALS || '')
        .split(',')
        .filter(Boolean)
        .map((pair) => {
            const colon = pair.indexOf(':');
            return { username: pair.slice(0, colon), apiKey: pair.slice(colon + 1) };
        });
    const simulator = await startFnrhSimulator({
        port: Number(process.env.FNRH_SIMULATOR_PORT || 4010),
        credentials,
        acceptAnyCredential: credentials.length === 0,
    });
    console.log(`Simulador da FNRH em ${simulator.url}${credentials.length ? '' : ' (aceita qualquer credencial)'}`);
}
