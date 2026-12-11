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

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getUser(name: string): Promise<UserModel> {
    const user = await this.prisma.user.findUnique({
      where: { name },
      include: {
        accounts: {
          include: {
            incoming: {
              where: { status: 'COMPLETED' },
              orderBy: { createdAt: 'desc' },
            },
            outgoing: {
              where: { status: 'COMPLETED' },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`User ${name} not found`);
    }

    return {
      name: user.name,
      accounts: user.accounts.map((account) => this.toAccountModel(account)),
      monthlyStats: this.buildUserMonthlyStats(user.accounts),
    };
  }

  async deposit(accountId: number, amount: number): Promise<AccountModel> {
    if (amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockAccountById(tx, accountId);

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
    if (amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockAccountById(tx, accountId);
      const available = await this.computeAvailable(tx, accountId);

      if (available < amount) {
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
    if (amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }

    if (fromAccountId === toAccountId) {
      throw new BadRequestException('Cannot transfer to the same account');
    }

    // Lock accounts in consistent order by id to prevent deadlocks.
    const [firstId, secondId] =
      fromAccountId < toAccountId
        ? [fromAccountId, toAccountId]
        : [toAccountId, fromAccountId];

    return this.prisma.$transaction(async (tx) => {
      const first = await this.lockAccountById(tx, firstId);
      const second = await this.lockAccountById(tx, secondId);

      const fromAccount = firstId === fromAccountId ? first : second;
      const toAccount = firstId === toAccountId ? first : second;

      if (fromAccount.currency !== toAccount.currency) {
        throw new BadRequestException(
          'Cannot transfer between accounts with different currencies',
        );
      }

      const available = await this.computeAvailable(tx, fromAccountId);
      if (available < amount) {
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

  private async lockAccountById(
    tx: TransactionClient,
    accountId: number,
  ): Promise<{
    id: number;
    userId: number;
    currency: string;
  }> {
    const rows = await tx.$queryRaw<
      { id: number; user_id: number; currency: string }[]
    >`
      SELECT id, user_id, currency
      FROM accounts
      WHERE id = ${accountId}
      FOR UPDATE
    `;

    if (rows.length === 0) {
      throw new NotFoundException(`Account ${accountId} not found`);
    }

    return {
      id: rows[0].id,
      userId: rows[0].user_id,
      currency: rows[0].currency,
    };
  }

  private async computeAvailable(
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

    const heldOutgoing = await tx.transaction.aggregate({
      where: { accountFromId: accountId, status: 'HELD' },
      _sum: { amount: true },
    });

    const income = Number(
      (incoming as { _sum: { amount: unknown } | null })._sum?.amount ?? 0,
    );
    const expense = Number(
      (outgoing as { _sum: { amount: unknown } | null })._sum?.amount ?? 0,
    );
    const held = Number(
      (heldOutgoing as { _sum: { amount: unknown } | null })._sum?.amount ?? 0,
    );

    return Math.round((income - expense - held) * 100) / 100;
  }

  private async getAccountModel(
    tx: TransactionClient,
    accountId: number,
  ): Promise<AccountModel> {
    const account = await tx.account.findUnique({
      where: { id: accountId },
      include: {
        incoming: {
          where: { status: 'COMPLETED' },
          orderBy: { createdAt: 'desc' },
        },
        outgoing: {
          where: { status: 'COMPLETED' },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!account) {
      throw new NotFoundException('Account not found');
    }

    return this.toAccountModel(account);
  }

  private toAccountModel(account: {
    id: number;
    currency: string;
    incoming: { id: number; amount: unknown; type: unknown; createdAt: Date }[];
    outgoing: { id: number; amount: unknown; type: unknown; createdAt: Date }[];
  }): AccountModel {
    const balance =
      Math.round(
        (account.incoming.reduce((sum, t) => sum + Number(t.amount), 0) -
          account.outgoing.reduce((sum, t) => sum + Number(t.amount), 0)) *
          100,
      ) / 100;

    const allTransactions = [...account.incoming, ...account.outgoing].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );

    return {
      id: account.id,
      currency: account.currency,
      balance,
      available: balance,
      transactions: allTransactions.map((t) => ({
        id: t.id,
        type: t.type as TransactionType,
        amount: Number(t.amount),
        createdAt: t.createdAt,
      })),
      monthlyStats: this.buildMonthlyStats(account.incoming, account.outgoing),
    };
  }

  private buildUserMonthlyStats(
    accounts: {
      currency: string;
      incoming: { amount: unknown; createdAt: Date }[];
      outgoing: { amount: unknown; createdAt: Date }[];
    }[],
  ): MonthlyStatModel[] {
    const stats = new Map<
      string,
      Map<string, { income: number; expense: number; count: number }>
    >();

    const add = (
      currencyMap: Map<
        string,
        { income: number; expense: number; count: number }
      >,
      month: string,
      key: 'income' | 'expense',
      amount: number,
    ) => {
      const current = currencyMap.get(month) ?? {
        income: 0,
        expense: 0,
        count: 0,
      };
      current[key] = Math.round((current[key] + amount) * 100) / 100;
      current.count += 1;
      currencyMap.set(month, current);
    };

    for (const account of accounts) {
      const currency = account.currency;
      if (!stats.has(currency)) {
        stats.set(currency, new Map());
      }
      const currencyMap = stats.get(currency)!;

      for (const tx of account.incoming) {
        const month = this.toMonth(tx.createdAt);
        add(currencyMap, month, 'income', Number(tx.amount));
      }

      for (const tx of account.outgoing) {
        const month = this.toMonth(tx.createdAt);
        add(currencyMap, month, 'expense', Number(tx.amount));
      }
    }

    const allStats = new Map<
      string,
      { income: number; expense: number; count: number }
    >();
    for (const currencyMap of stats.values()) {
      for (const [month, values] of currencyMap) {
        const current = allStats.get(month) ?? {
          income: 0,
          expense: 0,
          count: 0,
        };
        current.income =
          Math.round((current.income + values.income) * 100) / 100;
        current.expense =
          Math.round((current.expense + values.expense) * 100) / 100;
        current.count += values.count;
        allStats.set(month, current);
      }
    }

    return Array.from(allStats.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, values]) => ({
        month,
        income: values.income,
        expense: values.expense,
        count: values.count,
      }));
  }

  private buildMonthlyStats(
    incoming: { amount: unknown; createdAt: Date }[],
    outgoing: { amount: unknown; createdAt: Date }[],
  ): MonthlyStatModel[] {
    const stats = new Map<
      string,
      { income: number; expense: number; count: number }
    >();

    const add = (month: string, key: 'income' | 'expense', amount: number) => {
      const current = stats.get(month) ?? { income: 0, expense: 0, count: 0 };
      current[key] = Math.round((current[key] + amount) * 100) / 100;
      current.count += 1;
      stats.set(month, current);
    };

    for (const tx of incoming) {
      const month = this.toMonth(tx.createdAt);
      add(month, 'income', Number(tx.amount));
    }

    for (const tx of outgoing) {
      const month = this.toMonth(tx.createdAt);
      add(month, 'expense', Number(tx.amount));
    }

    return Array.from(stats.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, values]) => ({
        month,
        income: values.income,
        expense: values.expense,
        count: values.count,
      }));
  }

  private toMonth(date: Date): string {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }
}
