import { MigrationExecutor } from 'typeorm';
import { createDataSource } from './data-source.js';

const db = await createDataSource().initialize();
const runner = db.createQueryRunner();
try {
  await runner.connect();
  // Serialize startup across replicas and keep the lock on the same connection as the migrations.
  await runner.query("SELECT pg_advisory_lock(hashtext('tomato.schema'))");
  const executor = new MigrationExecutor(db, runner);
  executor.transaction = 'each';
  const applied = await executor.executePendingMigrations();
  const password = process.env.RUNTIME_DB_PASSWORD;
  if (password !== undefined) {
    // The API and worker cannot change the schema: only this startup job connects as the owner.
    // It runs on every start, so a half-finished install repairs itself and the password can be rotated.
    if (!/^[\w-]{32,}$/.test(password)) throw new Error('TOMATO_DB_PASSWORD must be 32 or more URL-safe characters');
    const [role] = await runner.query("SELECT 1 FROM pg_roles WHERE rolname='tomato_runtime'") as unknown[];
    await runner.query(`${role ? 'ALTER' : 'CREATE'} ROLE tomato_runtime LOGIN PASSWORD '${password}'`);
    await runner.query(`
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      GRANT USAGE ON SCHEMA public, refund_demo TO tomato_runtime;
      GRANT SELECT,INSERT,UPDATE ON public.teams,public.api_keys,public.prompts,
        public.eval_runs,public.eval_results,public.traffic_experiments TO tomato_runtime;
      GRANT SELECT,INSERT,DELETE ON public.sessions,public.traces TO tomato_runtime;
      GRANT SELECT,INSERT,UPDATE,DELETE ON public.cache_entries TO tomato_runtime;
      GRANT SELECT,INSERT ON public.users,public.usage_ledger,public.prompt_versions,public.prompt_deployments,
        public.datasets,public.dataset_items,refund_demo.refunds TO tomato_runtime;
      GRANT USAGE ON SEQUENCE public.prompt_deployments_id_seq TO tomato_runtime;
      GRANT SELECT ON refund_demo.orders TO tomato_runtime;
    `);
  }
  console.log(applied.length ? `Applied migrations ${applied.map((m) => m.name).join(', ')}` : 'Database is up to date');
} finally {
  await runner.query("SELECT pg_advisory_unlock(hashtext('tomato.schema'))").catch(() => undefined);
  await runner.release();
  await db.destroy();
}
