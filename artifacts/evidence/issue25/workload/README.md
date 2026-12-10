# Local history verification

Use an isolated copy of the tested source and a dedicated loopback PostgreSQL cluster. Prepare distinct fresh, migrated and seeded databases for the load and restart runs. Set `TEST_DATABASE_URL` to the relevant disposable database and keep `DATABASE_URL` unset or pointing to a distinct unused name. Set a synthetic account limiter secret, direct IP mode and synthetic demo passwords. Use the same Operator seed password in the workload process.

Build the server, then copy `verify-history.mjs` to `server/scripts/` in the isolated copy and run from `server/`.

```sh
node scripts/verify-history.mjs load
node scripts/verify-history.mjs restart /path/to/dedicated-disposable-pgdata
```

The load command emits timing and correctness results on stdout and PostgreSQL plans on stderr. The restart command verifies the test database data directory before restarting its PostgreSQL cluster.
