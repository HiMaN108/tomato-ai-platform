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
  if (process.env.PROVISION_RUNTIME_GRANTS === 'true') {
    // The Compose database creates this role at initialization. Only this startup job owns DDL.
    await runner.query(`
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
