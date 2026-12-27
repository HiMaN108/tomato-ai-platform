import { isEmail } from 'class-validator';
import { hashPassword } from '../common/crypto.js';
import { env } from '../config/env.js';
import { Team } from '../modules/teams/team.entity.js';
import { User } from '../modules/users/user.entity.js';
import { createDataSource } from './data-source.js';

const { SEED_ADMIN_PASSWORD, SEED_TEAM_PASSWORD } = process.env;
const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? (env.production ? '' : 'admin@tomato.test')).trim().toLowerCase();
const demo = process.env.SEED_DEMO_USERS === 'true' || (!env.production && process.env.SEED_DEMO_USERS === undefined);
const demoTeams = [
  { name: 'Customer Support', email: 'support@tomato.test' },
  { name: 'Restaurant Partners', email: 'partners@tomato.test' },
];
if (!isEmail(adminEmail) || (demo && demoTeams.some((team) => team.email === adminEmail))) {
  throw new Error('Set SEED_ADMIN_EMAIL to a valid, unique administrator address');
}
function validate(password: string | undefined, variable: string): asserts password is string {
  const minimum = env.production ? 16 : 10;
  if (!password || password.trim().length < minimum || password.length > 200) {
    throw new Error(`Set ${variable} to a unique password of ${minimum}–200 characters`);
  }
}

const db = await createDataSource().initialize();
try {
  await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('tomato.seed'))");
    const existing = await tx.findOneBy(User, { email: adminEmail });
    if (existing && existing.role !== 'admin') throw new Error('The administrator email belongs to a team login');
    if (!existing) {
      validate(SEED_ADMIN_PASSWORD, 'SEED_ADMIN_PASSWORD');
      await tx.insert(User, { email: adminEmail, role: 'admin', team_id: null, password_hash: await hashPassword(SEED_ADMIN_PASSWORD) });
    }
    if (!demo) return;
    for (const { name, email } of demoTeams) {
      if (await tx.existsBy(User, { email })) continue;
      validate(SEED_TEAM_PASSWORD, 'SEED_TEAM_PASSWORD');
      if (SEED_TEAM_PASSWORD === SEED_ADMIN_PASSWORD) throw new Error('Administrator and demo credentials must differ');
      const team = await tx.save(Team, { name, rpm: 60, budget_inr: 500, budget_tokens: null });
      await tx.insert(User, { email, role: 'member', team_id: team.id, password_hash: await hashPassword(SEED_TEAM_PASSWORD) });
    }
  });
  console.log('Bootstrap complete. Existing logins were preserved.');
} finally {
  await db.destroy();
}
