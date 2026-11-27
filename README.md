# gandalf

An AI assistant for running tabletop RPG games.

- `server/`: TypeScript API (Fastify)
- `web/`: React front end (Vite)

```sh
npm install
npm run dev     # server on :3000, web on :5173 (proxies /api)
npm run lint && npm run typecheck && npm test && npm run build
```

Agent work runs through [actions-factory](https://github.com/arwagner/actions-factory): `.github/workflows/factory.yml` is the unedited stub, `factory.yml` is the config.
