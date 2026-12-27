# Run Tomato AI Platform locally

Open the [dashboard](http://localhost:3000/login) to sign in. The [API health check](http://localhost:8080/api/health) should return `{"status":"ok"}` when NestJS can query PostgreSQL.

Run all commands from the repository root. For a fresh checkout, complete [first-time setup](#first-time-setup) before starting the servers.

## Start and stop

Start PostgreSQL and Docker Desktop, then run the following commands in a terminal.

```sh
docker compose up -d redis
npm run dev
```

Keep the terminal open. The command starts Next.js on port 3000 and NestJS on port 8080. If both are already running, open the dashboard directly.

To stop both servers, press **Ctrl+C** in that terminal. To stop the project's Redis container while keeping its data, run `docker compose stop redis`.

## Demo accounts

These are the default local logins created by the database seed script.

| Dashboard | Email | Password |
| --- | --- | --- |
| Admin | `admin@tomato.test` | `Admin@12345` |
| Customer Support | `support@tomato.test` | `Team@12345` |
| Restaurant Partners | `partners@tomato.test` | `Team@12345` |

If you changed the seed passwords before setup, use those values. Running setup again leaves existing users and passwords unchanged.

## First-time setup

Install Node.js 24, npm, PostgreSQL with its command-line tools and the [pgvector extension](https://github.com/pgvector/pgvector#installation), and Docker with Compose. Start PostgreSQL and Docker.

1. Install dependencies and create the API configuration if it is missing.

   ```sh
   npm ci
   cp -n apps/api/.env.example apps/api/.env
   ```

2. Edit `apps/api/.env`. Check that `DATABASE_URL` points to your local database. The defaults use PostgreSQL on port 5432 and Redis on port 6380. For live gateway requests and fallback, configure at least two of `GROQ_API_KEY`, `GEMINI_API_KEY`, and `OPENAI_API_KEY`. Keep keys out of version control.

3. Create the default database if it does not already exist.

   ```sh
   createdb -h localhost tomato_ai
   ```

4. Download the cache model, apply migrations, create demo accounts, and start the app.

   ```sh
   docker compose up -d redis
   npm run model:setup
   npm run db:setup
   npm run dev
   ```

Stop the development servers before rerunning `npm run db:setup`, since both commands rebuild the backend.

## Verify the app

With the servers running, open a second terminal and check each service.

```sh
curl -fsS http://localhost:8080/api/health
docker compose exec -T redis redis-cli ping
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:3000/login
```

Expect `{"status":"ok"}`, `PONG`, and `200`, respectively. Sign in as Admin and open **Activity**. Sign out, then repeat with the Customer Support account to check the team dashboard.

### Automated checks

Stop `npm run dev` before building. Leave Redis running. The API tests clear Redis database 15 on localhost port 6380, so reserve that database for tests.

```sh
npm run lint
npm test
npm --prefix testing run selftest
npm run build
```

The self-test deliberately breaks features on a mock server. Lines marked `ok` mean the suite detected the expected behavior, even when the line reports failed cases.

See the [testing guide](testing/README.md) before running the full integration suites. Dashboard tests create persistent test records, and live model tests can consume provider credits.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| API cannot connect to PostgreSQL | Run `pg_isready -h localhost -p 5432`. Check the database name and credentials in `apps/api/.env`. |
| `extension "vector" is not available` | Install pgvector for your PostgreSQL version, then run `npm run db:setup` again. |
| The cache never matches a rephrased question | Run `npm run model:setup`, then restart the API. |
| Redis is unavailable | Start Docker Desktop, run `docker compose up -d redis`, then repeat the Redis ping. |
| Next.js cannot download Geist fonts | Allow access to Google Fonts and retry `npm run build -w web`. |
| Turbopack reports a port permission error | Stop the servers and use a terminal that permits local worker ports. If the error persists, move the generated cache aside with the commands below. |

```sh
backup_dir=$(mktemp -d) && mv apps/web/.next/cache/turbopack "$backup_dir/"
npm run build -w web
```

The latest test results are in the [testing guide](testing/README.md).
