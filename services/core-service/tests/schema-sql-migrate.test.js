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

// `consumptions` é legada: só existe no schema.sql, o Model saiu do código (D-27).
// O default uuid_generate_v4() dos ids também: nos Models, quem gera o UUID é a aplicação.
const COLUMNS = `
    SELECT table_name, column_name, udt_name, character_maximum_length, is_nullable,
           NULLIF(column_default, 'uuid_generate_v4()') AS column_default
      FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name <> 'consumptions'
     ORDER BY table_name, column_name`;

const ENUM_VALUES = `
    SELECT t.typname, e.enumlabel
      FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
     ORDER BY t.typname, e.enumsortorder`;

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

    it.each([['colunas', COLUMNS], ['valores dos ENUMs', ENUM_VALUES]])('%s iguais às do banco criado só pelos Models', async (_, query) => {
        const fromSchemaSql = await onDatabase(DATABASE, (client) => client.query(query));
        const fromModels = await onDatabase(process.env.POSTGRES_DB, (client) => client.query(query));
        expect(fromModels.rows.length).toBeGreaterThan(0);
        expect(fromSchemaSql.rows).toEqual(fromModels.rows);
    });

    it('status fora da lista continua recusado pelo banco', async () => {
        await expect(onDatabase(DATABASE, (client) => client.query("UPDATE event_quotes SET status = 'QUALQUER'")))
            .rejects.toThrow(/enum_event_quotes_status/);
    });
});
