import { DataSource, type DataSourceOptions } from 'typeorm';
import { env } from '../config/env.js';
import { ApiKey } from '../modules/api-keys/api-key.entity.js';
import { Session } from '../modules/auth/session.entity.js';
import { Team } from '../modules/teams/team.entity.js';
import { Trace } from '../modules/traces/trace.entity.js';
import { UsageEntry } from '../modules/usage/usage-entry.entity.js';
import { User } from '../modules/users/user.entity.js';
import { Initial1766361600000 } from './migrations/1766361600000-initial.js';
import { BlockedTopics1766448000000 } from './migrations/1766448000000-blocked-topics.js';
import { RoutingPolicy1766484000000 } from './migrations/1766484000000-routing-policy.js';
import { TestTeams1766487600000 } from './migrations/1766487600000-test-teams.js';
import { UsageLedger1766491200000 } from './migrations/1766491200000-usage-ledger.js';
import { Traces1766494800000 } from './migrations/1766494800000-traces.js';

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: env.databaseUrl,
  entities: [ApiKey, Session, Team, Trace, UsageEntry, User],
  migrations: [
    Initial1766361600000,
    BlockedTopics1766448000000,
    RoutingPolicy1766484000000,
    TestTeams1766487600000,
    UsageLedger1766491200000,
    Traces1766494800000,
  ],
  // The schema changes only through migrations.
  synchronize: false,
};

export const createDataSource = () => new DataSource(dataSourceOptions);
