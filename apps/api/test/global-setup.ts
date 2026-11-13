import { execSync } from 'node:child_process';
import pg from 'pg';

/** Crea la base `kanimasave_test` si no existe y aplica las migraciones versionadas. */
export default async function setup(): Promise<void> {
  const url = new URL(process.env['DATABASE_URL']!);
  const dbName = url.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  admin.search = '';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (!exists.rowCount) await client.query(`CREATE DATABASE "${dbName}"`);
  await client.end();
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env } });
}
