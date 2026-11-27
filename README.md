# gandalf

An AI assistant for running tabletop RPG games.

- `server/`: TypeScript API (Fastify, SQLite)
- `web/`: React front end (Vite)

```sh
npm install
npm run dev     # server on :3000, web on :5173 (proxies /api)
npm run lint && npm run typecheck && npm test && npm run build
```

## Server settings

| Env var | Default | |
|---|---|---|
| `PORT` / `HOST` | `3000` / `127.0.0.1` | |
| `DATABASE_PATH` | `data/gandalf.db` | SQLite file (built-in `node:sqlite`) |
| `NODE_ENV` | | `production` makes the session cookie `Secure` |
| `TRUST_PROXY` | `0` | Number of proxies in front (rate limits key on the real client) |
| `STATIC_DIR` | | Serve the built web app from here (the Docker image sets it) |

## Deploy

Every push to main deploys to https://gandalf.vawagners.cloud (`.github/workflows/deploy.yml`): checks, then a `git archive` of the commit goes over SSH to the box, where [millwright](https://github.com/arwagner/millwright)'s `scripts/gandalf-deploy.sh` builds the `Dockerfile` and restarts the container, rolling back if `/api/health` fails. Secrets: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`.

Agent work runs through [actions-factory](https://github.com/arwagner/actions-factory): `.github/workflows/factory.yml` is the unedited stub, `factory.yml` is the config.
