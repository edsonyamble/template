# Wallet Service

Wallet service with GraphQL API, NestJS, PostgreSQL, Prisma ORM, Docker multi-stage build, and two app replicas behind nginx.

## Tech stack

- NestJS 12 + GraphQL (Apollo Server, code-first)
- Prisma ORM + PostgreSQL 16
- `NUMERIC(18, 2)` for monetary amounts (no floating-point rounding errors)
- `SELECT ... FOR UPDATE` row locking with accounts locked in ascending id order (deadlock prevention)
- Docker multi-stage build, two app replicas, separate migrate service
- nginx reverse proxy on port 3000

## Project structure

```
src/
  main.ts                      # NestJS bootstrap
  app.module.ts                # Root module
  prisma/
    prisma.service.ts          # PrismaService with @prisma/adapter-pg
    prisma.module.ts           # Global Prisma module
  wallet/
    wallet.module.ts           # Wallet module
    wallet.service.ts          # deposit, withdraw, transfer + balance/available/monthlyStats
    wallet.resolver.ts         # GraphQL queries and mutations
    dto/
      deposit.input.ts         # { accountId, amount }
      withdraw.input.ts        # { accountId, amount }
      transfer.input.ts        # { fromAccountId, toAccountId, amount }
    models/
      account.model.ts         # AccountModel (ObjectType)
      user.model.ts            # UserModel (ObjectType)
      transaction.model.ts     # TransactionModel (ObjectType, TransactionType enum)
      monthly-stat.model.ts    # MonthlyStatModel (ObjectType)
      transfer-result.model.ts # TransferResult (ObjectType, from + to)
      index.ts                 # Barrel exports
prisma/
  schema.prisma                # Prisma data model
  migrations/
    20261201132416_init/       # Create users, accounts, transactions tables
    20261201132417_add_type_and_numeric/  # Add type column, amount -> NUMERIC(18,2), indexes
    20261201132418_data/       # Seed: 10 users, 15 accounts, 70 transactions, setval
Dockerfile                     # Multi-stage: builder + runner
docker-compose.yml             # db, migrate, app_1, app_2, nginx
nginx.conf                     # Reverse proxy with upstream backend
.env.example                   # DATABASE_URL template
DECISIONS.md                   # Architecture decisions
```

## Local development

```bash
# Copy environment file
cp .env.example .env

# Install dependencies
npm install

# Generate Prisma client
npx prisma generate

# Run migrations
npx prisma migrate deploy

# Seed the database
npx prisma db seed

# Start in dev mode
npm run start:dev
```

GraphQL playground is disabled (`playground: false`). Use Apollo Studio Explorer or send HTTP POST requests to `http://localhost:3000/graphql`.

## Docker

```bash
docker compose up --build
```

Services:
- `db` — PostgreSQL 16 (port 5432)
- `migrate` — runs `prisma migrate deploy && prisma db seed`, exits on success
- `app_1` — NestJS replica 1 (port 3000)
- `app_2` — NestJS replica 2 (port 3000)
- `nginx` — reverse proxy on host port 3000, balances between `app_1` and `app_2`

App replicas start only after `migrate` completes successfully. Healthchecks verify `db` readiness and app `/graphql` endpoint.

## GraphQL API

All requests are `POST` to `http://localhost:3000/graphql` with `Content-Type: application/json`.

### Query: user

```graphql
query {
  user(name: "Alice") {
    name
    accounts {
      id
      currency
      balance
      available
      transactions {
        id
        type
        amount
        createdAt
      }
      monthlyStats {
        month
        income
        expense
        count
      }
    }
    monthlyStats {
      month
      income
      expense
      count
    }
  }
}
```

### Mutation: deposit

```graphql
mutation {
  deposit(input: { accountId: 101, amount: 100.00 }) {
    id
    currency
    balance
    available
  }
}
```

### Mutation: withdraw

```graphql
mutation {
  withdraw(input: { accountId: 101, amount: 50.00 }) {
    id
    currency
    balance
    available
  }
}
```

### Mutation: transfer

```graphql
mutation {
  transfer(input: { fromAccountId: 101, toAccountId: 201, amount: 150.00 }) {
    from {
      id
      currency
      balance
      available
    }
    to {
      id
      currency
      balance
      available
    }
  }
}
```

## Real query results (Alice / Bob / Charlie)

These results were obtained from a running instance with the seeded database.

### Alice (`user(name: "Alice")`)

Real result from running instance:

```json
{
  "data": {
    "user": {
      "name": "Alice",
      "accounts": [
        {
          "id": 101,
          "currency": "USD",
          "balance": 5698.68,
          "available": 5698.68
        },
        {
          "id": 102,
          "currency": "USD",
          "balance": 501.23,
          "available": 501.23
        },
        {
          "id": 103,
          "currency": "EUR",
          "balance": 972.62,
          "available": 972.62
        },
        {
          "id": 104,
          "currency": "GBP",
          "balance": 0,
          "available": 0
        }
      ],
      "monthlyStats": [
        { "month": "2026-12", "income": 0, "expense": 34.97, "count": 2 },
        { "month": "2026-03", "income": 3020.79, "expense": 564.6, "count": 7 },
        { "month": "2026-02", "income": 1238.77, "expense": 1272.3, "count": 14 },
        { "month": "2026-01", "income": 3550.4, "expense": 1265.66, "count": 9 },
        { "month": "2025-12", "income": 2500.1, "expense": 0, "count": 1 }
      ]
    }
  }
}
```

### Bob (`user(name: "Bob")`)

```json
{
  "data": {
    "user": {
      "name": "Bob",
      "accounts": [
        {
          "id": 201,
          "currency": "USD",
          "balance": 645.57,
          "available": 645.57
        },
        {
          "id": 202,
          "currency": "EUR",
          "balance": 309.4,
          "available": 309.4
        },
        {
          "id": 203,
          "currency": "EUR",
          "balance": 150,
          "available": 150
        }
      ],
      "monthlyStats": [
        { "month": "2026-12", "income": 25, "expense": 0, "count": 1 },
        { "month": "2026-04", "income": 400, "expense": 400, "count": 2 },
        { "month": "2026-03", "income": 60.1, "expense": 539.88, "count": 10 },
        { "month": "2026-02", "income": 785, "expense": 775.25, "count": 6 },
        { "month": "2026-01", "income": 1800, "expense": 250, "count": 2 }
      ]
    }
  }
}
```

### Charlie (`user(name: "Charlie")`)

```json
{
  "data": {
    "user": {
      "name": "Charlie",
      "accounts": [
        {
          "id": 301,
          "currency": "USD",
          "balance": 1047.23,
          "available": 1047.23
        },
        {
          "id": 302,
          "currency": "GBP",
          "balance": 0,
          "available": 0
        }
      ],
      "monthlyStats": [
        { "month": "2026-03", "income": 120, "expense": 0, "count": 1 },
        { "month": "2026-02", "income": 0, "expense": 245, "count": 2 },
        { "month": "2026-01", "income": 1250, "expense": 77.77, "count": 3 }
      ]
    }
  }
}
```

### Example transfer mutation result (101 → 201, 100.00)

```json
{
  "data": {
    "transfer": {
      "from": {
        "id": 101,
        "currency": "USD",
        "balance": 5598.68,
        "available": 5598.68
      },
      "to": {
        "id": 201,
        "currency": "USD",
        "balance": 745.57,
        "available": 745.57
      }
    }
  }
}
```

## Key design decisions

See [`DECISIONS.md`](./DECISIONS.md) for the full rationale behind:
- `NUMERIC(18, 2)` instead of `Float` for money
- `balance` vs `available` (HELD funds subtracted)
- `monthlyStats` at user level, UTC months, all accounts aggregated
- Sorted-id row locking to prevent deadlocks across replicas
- Separate `migrate` service for one-time migration execution
- Multi-stage Dockerfile for smaller production images
