import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma, TransactionType } from '../generated/prisma/client.js';
import type {
  AccountModel,
  MonthlyStatModel,
  UserModel,
} from './models/index.js';

type TransactionClient = Prisma.TransactionClient;

const ACCOUNT_INCLUDE = {
  incoming: {
    where: { status: 'COMPLETED' },
    orderBy: { createdAt: 'desc' },
  },
  outgoing: {
    where: { status: { in: ['COMPLETED', 'HELD'] } },
    orderBy: { createdAt: 'desc' },
    include: { children: { select: { id: true } } },
  },
} satisfies Prisma.AccountInclude;

type AccountWithTransactions = Prisma.AccountGetPayload<{
  include: typeof ACCOUNT_INCLUDE;
}>;

type Money = Prisma.Decimal | number;

// Amounts have 2 decimal places, so integer cents are exact in JS numbers.
const toCents = (amount: Money): number => Math.round(Number(amount) * 100);
const fromCents = (cents: number): number => cents / 100;
const sumCents = (items: { amount: Money }[]): number =>
  items.reduce((sum, t) => sum + toCents(t.amount), 0);

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getUser(name: string): Promise<UserModel> {
    const user = await this.prisma.user.findUnique({
      where: { name },
      include: {
        accounts: {
          include: ACCOUNT_INCLUDE,
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`User ${name} not found`);
    }

    return {
      name: user.name,
      accounts: user.accounts.map((account) => this.toAccountModel(account)),
      monthlyStats: this.buildMonthlyStats(user.accounts),
    };
  }

  async deposit(accountId: number, amount: number): Promise<AccountModel> {
    this.assertAmount(amount);

    return this.prisma.$transaction(async (tx) => {
      await this.lockAccounts(tx, [accountId]);

      await tx.transaction.create({
        data: {
          accountToId: accountId,
          amount,
          type: 'DEPOSIT',
          status: 'COMPLETED',
        },
      });

      return this.getAccountModel(tx, accountId);
    });
  }

  async withdraw(accountId: number, amount: number): Promise<AccountModel> {
    this.assertAmount(amount);

    return this.prisma.$transaction(async (tx) => {
      await this.lockAccounts(tx, [accountId]);
      const available = await this.availableCents(tx, accountId);

      if (available < toCents(amount)) {
        throw new BadRequestException('Insufficient available funds');
      }

      await tx.transaction.create({
        data: {
          accountFromId: accountId,
          amount,
          type: 'WITHDRAWAL',
          status: 'COMPLETED',
        },
      });

      return this.getAccountModel(tx, accountId);
    });
  }

  async transfer(
    fromAccountId: number,
    toAccountId: number,
    amount: number,
  ): Promise<{ from: AccountModel; to: AccountModel }> {
    this.assertAmount(amount);

    if (fromAccountId === toAccountId) {
      throw new BadRequestException('Cannot transfer to the same account');
    }

    return this.prisma.$transaction(async (tx) => {
      const currencies = await this.lockAccounts(tx, [
        fromAccountId,
        toAccountId,
      ]);

      if (currencies.get(fromAccountId) !== currencies.get(toAccountId)) {
        throw new BadRequestException(
          'Cannot transfer between accounts with different currencies',
        );
      }

      const available = await this.availableCents(tx, fromAccountId);
      if (available < toCents(amount)) {
        throw new BadRequestException('Insufficient available funds');
      }

      await tx.transaction.create({
        data: {
          accountFromId: fromAccountId,
          accountToId: toAccountId,
          amount,
          type: 'TRANSFER',
          status: 'COMPLETED',
        },
      });

      return {
        from: await this.getAccountModel(tx, fromAccountId),
        to: await this.getAccountModel(tx, toAccountId),
      };
    });
  }

  private assertAmount(amount: number): void {
    const cents = amount * 100;
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      Math.abs(cents - Math.round(cents)) > 1e-6
    ) {
      throw new BadRequestException(
        'Amount must be positive with at most 2 decimal places',
      );
    }
  }

  // Locks are always taken in ascending id order, so two
  // transfers between the same accounts cannot deadlock.
  private async lockAccounts(
    tx: TransactionClient,
    ids: number[],
  ): Promise<Map<number, string>> {
    const currencies = new Map<number, string>();

    for (const id of [...new Set(ids)].sort((a, b) => a - b)) {
      const rows = await tx.$queryRaw<{ currency: string }[]>`
        SELECT currency FROM accounts WHERE id = ${id} FOR UPDATE
      `;

      if (rows.length === 0) {
        throw new NotFoundException(`Account ${id} not found`);
      }

      currencies.set(id, rows[0].currency);
    }

    return currencies;
  }

  // A hold is open while it has no child transaction (capture or release).
  private async availableCents(
    tx: TransactionClient,
    accountId: number,
  ): Promise<number> {
    const incoming = await tx.transaction.aggregate({
      where: { accountToId: accountId, status: 'COMPLETED' },
      _sum: { amount: true },
    });

    const outgoing = await tx.transaction.aggregate({
      where: { accountFromId: accountId, status: 'COMPLETED' },
      _sum: { amount: true },
    });

    const openHolds = await tx.transaction.aggregate({
      where: {
        accountFromId: accountId,
        status: 'HELD',
        children: { none: {} },
      },
      _sum: { amount: true },
    });

    return (
      toCents(incoming._sum.amount ?? 0) -
      toCents(outgoing._sum.amount ?? 0) -
      toCents(openHolds._sum.amount ?? 0)
    );
  }

  private async getAccountModel(
    tx: TransactionClient,
    accountId: number,
  ): Promise<AccountModel> {
    const account = await tx.account.findUnique({
      where: { id: accountId },
      include: ACCOUNT_INCLUDE,
    });

    if (!account) {
      throw new NotFoundException(`Account ${accountId} not found`);
    }

    return this.toAccountModel(account);
  }

  private toAccountModel(account: AccountWithTransactions): AccountModel {
    const completedOut = account.outgoing.filter(
      (t) => t.status === 'COMPLETED',
    );
    const openHolds = account.outgoing.filter(
      (t) => t.status === 'HELD' && t.children.length === 0,
    );

    const balanceCents = sumCents(account.incoming) - sumCents(completedOut);
    const availableCents = balanceCents - sumCents(openHolds);

    // Incoming amounts are positive, outgoing amounts are negative.
    const transactions: {
      id: number;
      type: TransactionType;
      amount: number;
      createdAt: Date;
    }[] = [
      ...account.incoming.map((t) => ({
        id: t.id,
        type: t.type,
        amount: fromCents(toCents(t.amount)),
        createdAt: t.createdAt,
      })),
      ...completedOut.map((t) => ({
        id: t.id,
        type: t.type,
        amount: -fromCents(toCents(t.amount)),
        createdAt: t.createdAt,
      })),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return {
      id: account.id,
      currency: account.currency,
      balance: fromCents(balanceCents),
      available: fromCents(availableCents),
      transactions,
      monthlyStats: this.buildMonthlyStats([account]),
    };
  }

  // Grouped by UTC month and currency. Transfers between the user's own
  // accounts are skipped: they are neither income nor expense.
  private buildMonthlyStats(
    accounts: AccountWithTransactions[],
  ): MonthlyStatModel[] {
    const ownIds = new Set(accounts.map((a) => a.id));
    const stats = new Map<
      string,
      {
        month: string;
        currency: string;
        income: number;
        expense: number;
        count: number;
      }
    >();

    const add = (
      currency: string,
      date: Date,
      kind: 'income' | 'expense',
      amount: Money,
    ): void => {
      const month = date.toISOString().slice(0, 7);
      const key = `${month}|${currency}`;
      const entry = stats.get(key) ?? {
        month,
        currency,
        income: 0,
        expense: 0,
        count: 0,
      };
      entry[kind] += toCents(amount);
      entry.count += 1;
      stats.set(key, entry);
    };

    for (const account of accounts) {
      for (const t of account.incoming) {
        if (t.accountFromId !== null && ownIds.has(t.accountFromId)) continue;
        add(account.currency, t.createdAt, 'income', t.amount);
      }

      for (const t of account.outgoing) {
        if (t.status !== 'COMPLETED') continue;
        if (t.accountToId !== null && ownIds.has(t.accountToId)) continue;
        add(account.currency, t.createdAt, 'expense', t.amount);
      }
    }

    return [...stats.values()]
      .sort(
        (a, b) =>
          b.month.localeCompare(a.month) ||
          a.currency.localeCompare(b.currency),
      )
      .map((s) => ({
        ...s,
        income: fromCents(s.income),
        expense: fromCents(s.expense),
      }));
  }
}
