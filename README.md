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
          "balance": 5723.68,
          "available": 5423.68,
          "transactions": [
            {
              "id": 29,
              "type": "TRANSFER",
              "amount": -9.97,
              "createdAt": "2026-12-01T08:00:00.000Z"
            },
            {
              "id": 31,
              "type": "TRANSFER",
              "amount": 500,
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "id": 28,
              "type": "TRANSFER",
              "amount": 2500.1,
              "createdAt": "2026-03-12T09:00:00.000Z"
            },
            {
              "id": 24,
              "type": "TRANSFER",
              "amount": -64.5,
              "createdAt": "2026-03-07T10:00:00.000Z"
            },
            {
              "id": 21,
              "type": "TRANSFER",
              "amount": 100,
              "createdAt": "2026-02-28T22:00:00.000Z"
            },
            {
              "id": 19,
              "type": "TRANSFER",
              "amount": -1100,
              "createdAt": "2026-02-20T12:00:00.000Z"
            },
            {
              "id": 18,
              "type": "TRANSFER",
              "amount": 75.25,
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "id": 16,
              "type": "TRANSFER",
              "amount": -33.33,
              "createdAt": "2026-02-12T10:00:00.000Z"
            },
            {
              "id": 15,
              "type": "TRANSFER",
              "amount": -33.33,
              "createdAt": "2026-02-11T10:00:00.000Z"
            },
            {
              "id": 14,
              "type": "TRANSFER",
              "amount": -33.33,
              "createdAt": "2026-02-10T10:00:00.000Z"
            },
            {
              "id": 13,
              "type": "TRANSFER",
              "amount": 49.99,
              "createdAt": "2026-02-03T11:00:00.000Z"
            },
            {
              "id": 11,
              "type": "TRANSFER",
              "amount": -12.34,
              "createdAt": "2026-02-01T04:30:00.000Z"
            },
            {
              "id": 12,
              "type": "DEPOSIT",
              "amount": 0.3,
              "createdAt": "2026-02-01T00:00:00.000Z"
            },
            {
              "id": 10,
              "type": "WITHDRAWAL",
              "amount": -20,
              "createdAt": "2026-01-31T23:59:59.999Z"
            },
            {
              "id": 9,
              "type": "TRANSFER",
              "amount": 50,
              "createdAt": "2026-01-25T11:00:00.000Z"
            },
            {
              "id": 8,
              "type": "TRANSFER",
              "amount": -199.99,
              "createdAt": "2026-01-20T14:00:00.000Z"
            },
            {
              "id": 7,
              "type": "TRANSFER",
              "amount": 2500.1,
              "createdAt": "2026-01-15T09:00:00.000Z"
            },
            {
              "id": 6,
              "type": "TRANSFER",
              "amount": -1000,
              "createdAt": "2026-01-10T12:00:00.000Z"
            },
            {
              "id": 5,
              "type": "TRANSFER",
              "amount": -45.67,
              "createdAt": "2026-01-06T03:00:00.000Z"
            },
            {
              "id": 3,
              "type": "DEPOSIT",
              "amount": 0.2,
              "createdAt": "2026-01-02T10:05:00.000Z"
            },
            {
              "id": 2,
              "type": "DEPOSIT",
              "amount": 0.1,
              "createdAt": "2026-01-02T10:00:00.000Z"
            },
            {
              "id": 1,
              "type": "TRANSFER",
              "amount": 2500.1,
              "createdAt": "2025-12-15T09:00:00.000Z"
            }
          ]
        },
        {
          "id": 102,
          "currency": "USD",
          "balance": 501.23,
          "available": 301.23,
          "transactions": [
            {
              "id": 31,
              "type": "TRANSFER",
              "amount": -500,
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "id": 30,
              "type": "DEPOSIT",
              "amount": 1.23,
              "createdAt": "2026-02-01T00:00:01.000Z"
            },
            {
              "id": 6,
              "type": "TRANSFER",
              "amount": 1000,
              "createdAt": "2026-01-10T12:00:00.000Z"
            }
          ]
        },
        {
          "id": 103,
          "currency": "EUR",
          "balance": 972.62,
          "available": 972.62,
          "transactions": [
            {
              "id": 38,
              "type": "TRANSFER",
              "amount": -0.1,
              "createdAt": "2026-03-26T10:00:00.000Z"
            },
            {
              "id": 37,
              "type": "TRANSFER",
              "amount": 0.7,
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "id": 36,
              "type": "TRANSFER",
              "amount": 19.99,
              "createdAt": "2026-03-03T10:00:00.000Z"
            },
            {
              "id": 35,
              "type": "TRANSFER",
              "amount": -19.99,
              "createdAt": "2026-02-24T10:00:00.000Z"
            },
            {
              "id": 34,
              "type": "TRANSFER",
              "amount": -19.99,
              "createdAt": "2026-02-23T10:00:00.000Z"
            },
            {
              "id": 33,
              "type": "TRANSFER",
              "amount": -19.99,
              "createdAt": "2026-02-22T10:00:00.000Z"
            },
            {
              "id": 20,
              "type": "TRANSFER",
              "amount": 1012,
              "createdAt": "2026-02-20T12:00:00.000Z"
            }
          ]
        },
        {
          "id": 104,
          "currency": "GBP",
          "balance": 0,
          "available": 0,
          "transactions": []
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-12",
          "currency": "USD",
          "income": 0,
          "expense": 9.97,
          "count": 1
        },
        {
          "month": "2026-03",
          "currency": "EUR",
          "income": 20.69,
          "expense": 0.1,
          "count": 3
        },
        {
          "month": "2026-03",
          "currency": "USD",
          "income": 2500.1,
          "expense": 64.5,
          "count": 2
        },
        {
          "month": "2026-02",
          "currency": "EUR",
          "income": 1012,
          "expense": 59.97,
          "count": 4
        },
        {
          "month": "2026-02",
          "currency": "USD",
          "income": 226.77,
          "expense": 1212.33,
          "count": 10
        },
        {
          "month": "2026-01",
          "currency": "USD",
          "income": 2550.4,
          "expense": 265.66,
          "count": 7
        },
        {
          "month": "2025-12",
          "currency": "USD",
          "income": 2500.1,
          "expense": 0,
          "count": 1
        }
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
          "balance": 620.57,
          "available": 560.57,
          "transactions": [
            {
              "id": 53,
              "type": "TRANSFER",
              "amount": -400,
              "createdAt": "2026-04-20T10:00:00.000Z"
            },
            {
              "id": 52,
              "type": "TRANSFER",
              "amount": 400,
              "createdAt": "2026-04-05T10:00:00.000Z"
            },
            {
              "id": 51,
              "type": "TRANSFER",
              "amount": 10,
              "createdAt": "2026-03-19T10:00:00.000Z"
            },
            {
              "id": 49,
              "type": "WITHDRAWAL",
              "amount": -0.1,
              "createdAt": "2026-03-17T10:00:00.000Z"
            },
            {
              "id": 48,
              "type": "WITHDRAWAL",
              "amount": -0.1,
              "createdAt": "2026-03-16T10:00:00.000Z"
            },
            {
              "id": 47,
              "type": "WITHDRAWAL",
              "amount": -0.1,
              "createdAt": "2026-03-15T10:00:00.000Z"
            },
            {
              "id": 46,
              "type": "TRANSFER",
              "amount": -400,
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "id": 45,
              "type": "TRANSFER",
              "amount": -88.88,
              "createdAt": "2026-03-01T07:59:59.999Z"
            },
            {
              "id": 43,
              "type": "TRANSFER",
              "amount": -500,
              "createdAt": "2026-02-18T12:00:00.000Z"
            },
            {
              "id": 18,
              "type": "TRANSFER",
              "amount": -75.25,
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "id": 42,
              "type": "TRANSFER",
              "amount": 125,
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "id": 41,
              "type": "TRANSFER",
              "amount": -250,
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "id": 40,
              "type": "TRANSFER",
              "amount": 1800,
              "createdAt": "2026-01-15T09:00:00.000Z"
            }
          ]
        },
        {
          "id": 202,
          "currency": "EUR",
          "balance": 309.4,
          "available": 309.4,
          "transactions": [
            {
              "id": 38,
              "type": "TRANSFER",
              "amount": 0.1,
              "createdAt": "2026-03-26T10:00:00.000Z"
            },
            {
              "id": 37,
              "type": "TRANSFER",
              "amount": -0.7,
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "id": 55,
              "type": "TRANSFER",
              "amount": 50,
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "id": 54,
              "type": "TRANSFER",
              "amount": -200,
              "createdAt": "2026-02-19T10:00:00.000Z"
            },
            {
              "id": 44,
              "type": "TRANSFER",
              "amount": 460,
              "createdAt": "2026-02-18T12:00:00.000Z"
            }
          ]
        },
        {
          "id": 203,
          "currency": "EUR",
          "balance": 150,
          "available": 116.67,
          "transactions": [
            {
              "id": 55,
              "type": "TRANSFER",
              "amount": -50,
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "id": 54,
              "type": "TRANSFER",
              "amount": 200,
              "createdAt": "2026-02-19T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-04",
          "currency": "USD",
          "income": 400,
          "expense": 400,
          "count": 2
        },
        {
          "month": "2026-03",
          "currency": "EUR",
          "income": 0.1,
          "expense": 0.7,
          "count": 2
        },
        {
          "month": "2026-03",
          "currency": "USD",
          "income": 10,
          "expense": 489.18,
          "count": 6
        },
        {
          "month": "2026-02",
          "currency": "EUR",
          "income": 460,
          "expense": 0,
          "count": 1
        },
        {
          "month": "2026-02",
          "currency": "USD",
          "income": 125,
          "expense": 575.25,
          "count": 3
        },
        {
          "month": "2026-01",
          "currency": "USD",
          "income": 1800,
          "expense": 250,
          "count": 2
        }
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
          "available": 1047.23,
          "transactions": [
            {
              "id": 62,
              "type": "TRANSFER",
              "amount": 120,
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "id": 61,
              "type": "TRANSFER",
              "amount": -120,
              "createdAt": "2026-02-06T10:00:00.000Z"
            },
            {
              "id": 42,
              "type": "TRANSFER",
              "amount": -125,
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "id": 59,
              "type": "TRANSFER",
              "amount": -77.77,
              "createdAt": "2026-01-22T10:00:00.000Z"
            },
            {
              "id": 41,
              "type": "TRANSFER",
              "amount": 250,
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "id": 58,
              "type": "DEPOSIT",
              "amount": 1000,
              "createdAt": "2026-01-01T01:00:00.000Z"
            }
          ]
        },
        {
          "id": 302,
          "currency": "GBP",
          "balance": 0,
          "available": 0,
          "transactions": []
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-03",
          "currency": "USD",
          "income": 120,
          "expense": 0,
          "count": 1
        },
        {
          "month": "2026-02",
          "currency": "USD",
          "income": 0,
          "expense": 245,
          "count": 2
        },
        {
          "month": "2026-01",
          "currency": "USD",
          "income": 1250,
          "expense": 77.77,
          "count": 3
        }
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
        "balance": 5623.68,
        "available": 5323.68
      },
      "to": {
        "id": 201,
        "currency": "USD",
        "balance": 720.57,
        "available": 660.57
      }
    }
  }
}
```

## Key design decisions

See [`DECISIONS.md`](./DECISIONS.md) for the full rationale behind:
- `NUMERIC(18, 2)` instead of `Float` for money
- `balance` vs `available` (HELD funds subtracted)
- `monthlyStats` at user level, UTC months, grouped by currency, self-transfers excluded
- Sorted-id row locking to prevent deadlocks across replicas
- Separate `migrate` service for one-time migration execution
- Multi-stage Dockerfile for smaller production images
