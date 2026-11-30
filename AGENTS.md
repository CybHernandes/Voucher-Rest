# AGENTS.md

## Project Context

This project is a React + Vite frontend with an Express API and SQLite database. Keep changes focused, preserve existing behavior, and follow the conventions in the codebase.

Start with `README.md` for local setup, environment variables, and operational notes.

## Key Files

- `src/`: frontend application source.
- `src/api/authClient.js`: frontend client for the local Express API.
- `server/index.js`: Express routes and middleware.
- `server/db.js`: SQLite schema, migrations, and password hashing.
- `vite.config.js`: frontend configuration and local `/api` proxy.
- `.env.local`: local-only environment values; never commit secrets.

## Working Notes

- Use `npm run dev:all` to start the local API and frontend together.
- Run the relevant checks from `package.json` before finishing code changes.
