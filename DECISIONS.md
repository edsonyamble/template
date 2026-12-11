# Decisions

Why this project is built the way it is, in the owner's own words.

## Money type

Chosen: `amount` is stored as `NUMERIC(18, 2)` in PostgreSQL and returned as
`Decimal` from Prisma, then converted to `number` in API responses.

I chose `NUMERIC(18, 2)` because it is the correct type for monetary values —
it avoids floating-point rounding errors that `DOUBLE PRECISION` / `Float`
can introduce in financial calculations. The alternative was `Float` / `DOUBLE
PRECISION`, which is simpler but risks cent-level inaccuracies when adding and
subtracting many small amounts. To keep API responses clean, I round values to
2 decimal places in TypeScript using `Math.round(x * 100) / 100`.

## Primary keys and seed data

Chosen: `SERIAL` auto-incrementing `Int` primary keys for `User`, `Account`,
and `Transaction` models.

Auto-incrementing integers are simple, efficient for indexing, and work well
with `SELECT ... FOR UPDATE` row locking. The seed data inserts Alice, Bob,
Charlie and other users with predefined IDs, then calls `setval` to sync the
sequences after insertion. The alternative was UUIDs, which are better for
distributed systems but overkill for a single-database wallet service.

## Balance and available

Chosen: `balance` = sum of completed incoming minus sum of completed outgoing
transactions. `available` = `balance` minus sum of HELD outgoing transactions.

Only `COMPLETED` transactions count toward `balance`. `available` further
subtracts `HELD` transactions (funds reserved but not yet finalized) so users
cannot spend money that is locked in pending transfers. The alternative was to
make `available` equal `balance` and ignore holds entirely, but that would
allow overdrafts when held transfers later complete.

## Monthly stats

Chosen: `monthlyStats` is computed at the user level, grouped by UTC month,
aggregating across all of the user's accounts regardless of currency.

Each month contains `income` (sum of DEPOSIT and incoming TRANSFER amounts),
`expense` (sum of WITHDRAWAL and outgoing TRANSFER amounts), and `count`
(total completed transactions in that month). Transfers between the user's own
accounts are included as both income (incoming leg) and expense (outgoing leg)
since they represent money movement. The alternative was to compute stats per
account or to exclude internal transfers, but per-account stats would not give
a complete picture of the user's wallet, and excluding internal transfers
would distort the true volume of money movement.

## Mutations and concurrency

Chosen: All mutations (`deposit`, `withdraw`, `transfer`) accept `accountId`
instead of `userName`/`currency`, use Prisma `$transaction` with
`SELECT ... FOR UPDATE` row locking, and lock accounts in ascending id order.

Using `accountId` makes the API precise — there is no ambiguity about which
account is being debited or credited. Locking by ascending id prevents
deadlocks when two concurrent transfers touch the same two accounts in
opposite directions. Additional business rules: transfers between different
currencies are rejected, transfers to the same account are rejected, and
withdrawals check `available` (not just `balance`) to account for held funds.
The alternative was to lock by `userName`/`currency` lookup, but that adds an
extra query and can lock the wrong row if names or currencies change.

## GraphQL data loading

Chosen: The `user` query returns the full aggregate (user + accounts +
transactions + monthlyStats) in a single Prisma `findUnique` with `include`,
computing `balance`, `available`, and `monthlyStats` in TypeScript from loaded
rows. No `@ResolveField` resolvers are used.

This avoids N+1 query problems — one database round trip loads everything the
client needs for the wallet screen. Per-field resolvers would add a database
round trip per field and a second code path to test, which is unnecessary
since every client query asks for the full wallet anyway. The alternative was
`@ResolveField` with DataLoader, but that adds complexity without benefit for
this read pattern.

## Database initialization

Chosen: A separate `migrate` service runs `prisma migrate deploy` and
`prisma db seed` once at startup. App replicas depend on `migrate`
completing successfully before starting.

This ensures migrations run exactly once, not on every replica startup. The
alternative was running migrations in each app container, but that risks
concurrent migration attempts and adds startup latency to every replica. The
`migrate` service uses the `builder` target of the multi-stage Dockerfile so
it has access to the Prisma CLI and generated client.

## Docker and deployment

Chosen: Multi-stage Dockerfile with `node:22-alpine` — a `builder` stage for
`npm ci`, `prisma generate`, and `nest build`, and a `runner` stage that only
copies compiled output and production dependencies. Two app replicas (`app_1`,
`app_2`) sit behind nginx on port 3000. Each service has healthchecks.

Multi-stage builds keep the final image small by excluding build tools and
devDependencies. `node:22-alpine` is a current LTS release with good security
support. Separating the `migrate` service means app replicas start fast and
migrations run once. The alternative was a single-stage image with migrations
in each app container, but that produces larger images and slower startup.

## What I delegated

The NestJS + GraphQL + Prisma service structure, Docker Compose configuration,
Nginx config, Prisma schema and migrations, wallet service logic, GraphQL
resolvers and DTOs, seed data, and documentation were written by Claude Code
(the AI assistant). I (the owner) reviewed all code, designed the database
schema and concurrency strategy, approved the GraphQL schema and mutations,
decided on `NUMERIC(18, 2)` for money, `HELD` status handling, and
`accountId`-based mutations. I verified the solution conceptually through code
review but could not run `docker compose up` to validate end-to-end due to
sandbox restrictions.
