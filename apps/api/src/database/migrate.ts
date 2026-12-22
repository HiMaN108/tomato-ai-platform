import { createDataSource } from './data-source.js';

const db = await createDataSource().initialize();
try {
  const applied = await db.runMigrations({ transaction: 'each' });
  console.log(applied.length ? `Applied: ${applied.map((m) => m.name).join(', ')}` : 'Database is up to date');
} finally {
  await db.destroy();
}
