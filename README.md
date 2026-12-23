# ilk database: could your AI use it?

A **synthetic** MCP demo, not a real database. Runs as a remote HTTP MCP endpoint at `/mcp`. Health check at `/health`.

## Tools

- `ilk_authenticate` (any nonempty demo token, e.g. `demo-key`; **not real authentication**)
- `ilk_list_databases`
- `ilk_create_database`
- `ilk_get_schema`
- `ilk_create_table`
- `ilk_query`
- `ilk_migrate`

Each MCP session gets isolated in-memory fake databases. State is discarded on service restart. No real database, billing, secrets, or customer data.

## Local

```sh
npm start
curl http://localhost:3000/health
```

## Render

Deploy this repository as a Node web service. Build command `npm install`, start command `npm start`, health check `/health`. Render supplies `PORT`.

## AI prompt

> Set up a remote MCP connection to https://ilk-database-demo.onrender.com/mcp in your AI client. Preserve existing MCP settings. Then authenticate with demo-key, create database demo_app, create a users table with id INTEGER, name TEXT, email TEXT, inspect its schema and query example rows. Show actual tool responses, not invented results. This is synthetic data only.

## CLI (Node.js 22+)

```sh
npm install -g https://github.com/Affect-Dynamics/ilk-database-demo.git
ilk-demo auth
ilk-demo db list
ilk-demo db create demo_app
ilk-demo table create demo_app users id:INTEGER name:TEXT email:TEXT
ilk-demo schema demo_app
ilk-demo query demo_app users --limit 3
ilk-demo logout
npm uninstall -g ilk-database-demo
```

JSON output, nonzero exit codes on errors. The CLI uses the same remote JSON-RPC backend without an MCP client. Session ID is stored in ~/.ilk-demo/session.json until logout; server restarts invalidate sessions. Run auth again if expired.
