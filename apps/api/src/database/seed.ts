import { hashPassword } from '../common/crypto.js';
import { Team } from '../modules/teams/team.entity.js';
import { User } from '../modules/users/user.entity.js';
import { createDataSource } from './data-source.js';

const { SEED_ADMIN_PASSWORD, SEED_TEAM_PASSWORD } = process.env;
if (!SEED_ADMIN_PASSWORD || !SEED_TEAM_PASSWORD) {
  throw new Error('Set SEED_ADMIN_PASSWORD and SEED_TEAM_PASSWORD');
}

// Two teams, so that separation between teams can be tested.
const demoTeams = [
  { name: 'Customer Support', email: 'support@tomato.test' },
  { name: 'Restaurant Partners', email: 'partners@tomato.test' },
];

const db = await createDataSource().initialize();
try {
  await db.transaction(async (tx) => {
    const addUser = async (user: Pick<User, 'email' | 'role' | 'team_id'>, password: string) => {
      await tx.insert(User, { ...user, password_hash: await hashPassword(password) });
      console.log(`Created ${user.email}`);
    };
    // Existing users are left alone, so this is safe to run again.
    if (!(await tx.existsBy(User, { email: 'admin@tomato.test' }))) {
      await addUser({ email: 'admin@tomato.test', role: 'admin', team_id: null }, SEED_ADMIN_PASSWORD);
    }
    for (const { name, email } of demoTeams) {
      if (await tx.existsBy(User, { email })) continue;
      const team = await tx.save(Team, { name, rpm: 60, budget_inr: 500, budget_tokens: null });
      await addUser({ email, role: 'member', team_id: team.id }, SEED_TEAM_PASSWORD);
    }
  });
  console.log('Seed complete');
} finally {
  await db.destroy();
}
