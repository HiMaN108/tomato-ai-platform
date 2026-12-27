# Deploy

One Linux server runs everything: HTTPS, dashboards, API, worker, Postgres and Redis. Use at least 2 CPUs, 4 GB of memory and 20 GB of disk.

## First time

1. Install [Docker with Compose](https://docs.docker.com/engine/install/). Open ports 80 and 443.
2. Point a domain name at the server. HTTPS certificates are then issued automatically.
3. Get the code and create the settings:

   ```sh
   git clone https://github.com/HiMaN108/tomato-ai-platform.git && cd tomato-ai-platform
   sh deploy/create-env.sh <domain> <admin email>
   ```

4. Open `.env.production` and add **at least two provider keys**. The API reports itself unhealthy with fewer. Check `DAILY_CAP_INR`: it is the most that all teams together can spend in a day.
5. Start. The first build takes several minutes.

   ```sh
   docker compose --env-file .env.production -f compose.production.yml up -d --build --wait
   ```

Open `https://<domain>`. The admin and team passwords are in `.env.production`.

## Check it

```sh
curl https://<domain>/api/health            # {"status":"ok"}
curl https://<domain>/api/eval/providers    # at least two names
```

Then run the black-box tests from any computer. They call real models and cost a little.

```sh
cd testing
BASE_URL=https://<domain> ADMIN_EMAIL=<admin email> ADMIN_PASSWORD=<...> TEAM_PASSWORD=<...> npm test
```

## Test hooks

`EVAL_HOOKS=true` lets **anyone** create a team and spend up to the daily cap. The graders need this. When grading ends, set it to `false` and run the start command again.

## Look after it

In these commands, `dc` is short for the long command:

```sh
alias dc='docker compose --env-file .env.production -f compose.production.yml'
```

| Task | Command |
|---|---|
| See logs | `dc logs -f api worker` |
| Update | `git pull`, then `dc up -d --build --wait` |
| Change a setting | Edit `.env.production`, then `dc up -d --wait` |
| Back up | `dc exec -T database pg_dump -U tomato_owner -d tomato -Fc > backup.dump` |
| Restore | `dc stop api worker`, then `dc exec -T database pg_restore -U tomato_owner -d tomato --clean --if-exists < backup.dump`, then `dc up -d --wait` |
| Stop, keep data | `dc down` |

- **Never run `dc down -v`:** it deletes the database.
- `TOMATO_DB_PASSWORD` and `REDIS_PASSWORD` can be changed in `.env.production`. `POSTGRES_PASSWORD` cannot: change it inside Postgres first.
- `SEED_*` passwords apply only when a login is first created.

## Railway

The live link runs here, from four services in one region. Keep the service names, because the addresses below use them.

| Service | Source | Volume | Important settings |
|---|---|---|---|
| `database` | `pgvector/pgvector:pg18` | `/var/lib/postgresql` | `POSTGRES_*`, as in the Compose file |
| `redis` | `redis:8-alpine` | `/data` | A password, append-only file on, `noeviction` |
| `api` | This repo, `APP=api` | None | `SERVICE_ROLE=all`, `PORT=8080`, `HOST=::`, `TRUST_PROXY_HOPS=2`, health check `/api/health` |
| `web` | This repo, `APP=web` | None | `API_URL=http://api.railway.internal:8080`, `PORT=3000`, `HOSTNAME=::`, health check `/login`. The only public service |

- `api` needs the same settings as in the Compose file. Its `DATABASE_URL` uses the limited `tomato_runtime` login.
- Pre-deploy command for `api`: run `node dist/database/migrate.js`, then `node dist/database/seed.js`, with `DATABASE_URL` set to the owner login. The start command removes the owner login and seed passwords before the app starts.
- Release from a clean checkout: `railway up --service api`, then `railway up --service web`.
- `railway redeploy` reuses the old settings. After changing a setting, use `railway up`.
- The API and the background worker share one process because the trial plan allows five services. On a paid plan, add a second copy of `api` with `SERVICE_ROLE=worker`, and set the first to `SERVICE_ROLE=api`.
- On a 500 MB volume, start Postgres with `-c max_wal_size=128MB`, or its log can fill the disk.

## Other hosts

The `Dockerfile` builds `api` or `web`: choose a target, or set the build argument `APP`. Watch for:

- `API_URL` is fixed when the web image is **built**. The default is `http://api:8080`.
- Migrations and the seed run before the API starts.
- Set `TRUST_PROXY_HOPS` to the number of proxies in front of the API, or login limits apply to everyone together.
