// Caminho do `npm run setup:db`: db/schema.sql num banco vazio e, depois, `command.js migrate`.
// O globalSetup cria o banco de teste só pelos Models, então uma divergência entre os Models e o
// schema.sql não aparecia em teste nenhum (o migrate morria em event_quotes.status).
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import pg from 'pg';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const run = promisify(execFile);
const DATABASE = 'gestao_hotel_schema_sql_test';

const connect = async (database) => {
    const client = new pg.Client({
        host: process.env.POSTGRES_HOST,
        port: Number(process.env.POSTGRES_PORT) || 5432,
        user: process.env.POSTGRES_USER,
        password: process.env.POSTGRES_PASSWORD,
        database,
    });
    await client.connect();
    return client;
};

const onDatabase = async (database, action) => {
    const client = await connect(database);
    try {
        return await action(client);
    } finally {
        await client.end();
    }
};

const migrate = () => run(process.execPath, ['command.js', 'migrate'], {
    cwd: process.cwd(),
    env: { ...process.env, POSTGRES_DB: DATABASE },
});

const STATUS_COLUMNS = `
    SELECT table_name, udt_name, column_default, is_nullable
      FROM information_schema.columns
     WHERE column_name = 'status' AND table_name IN ('event_quotes', 'contracts', 'contract_installments')
     ORDER BY table_name`;

beforeAll(async () => {
    await onDatabase('postgres', async (client) => {
        await client.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
        await client.query(`CREATE DATABASE ${DATABASE}`);
    });
    await onDatabase(DATABASE, (client) => client.query(readFileSync('db/schema.sql', 'utf8')));
});

afterAll(() => onDatabase('postgres', (client) => client.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`)));

describe('setup:db — schema.sql seguido do migrate', () => {
    it('o migrate termina sem erro, cria as tabelas que faltam e pode rodar de novo', async () => {
        for (let round = 1; round <= 2; round += 1) {
            // Código de saída diferente de 0 rejeita a promessa, com o stderr na mensagem.
            const { stdout, stderr } = await migrate();
            expect(stdout).toContain('Migrations executadas com sucesso');
            expect(stderr).not.toContain('❌');
        }

        const { rows } = await onDatabase(DATABASE, (client) => client.query("SELECT to_regclass('outbox') AS outbox"));
        expect(rows[0].outbox).toBe('outbox');
    });

    it('as colunas de status ficam iguais às do banco criado só pelos Models', async () => {
        const fromSchemaSql = await onDatabase(DATABASE, (client) => client.query(STATUS_COLUMNS));
        const fromModels = await onDatabase(process.env.POSTGRES_DB, (client) => client.query(STATUS_COLUMNS));
        expect(fromSchemaSql.rows).toHaveLength(3);
        expect(fromSchemaSql.rows).toEqual(fromModels.rows);
    });

    it('status fora da lista continua recusado pelo banco', async () => {
        await expect(onDatabase(DATABASE, (client) => client.query("UPDATE event_quotes SET status = 'QUALQUER'")))
            .rejects.toThrow(/enum_event_quotes_status/);
    });
});
