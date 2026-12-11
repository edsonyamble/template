import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { WalletService } from './wallet.service.js';
import { DepositInput } from './dto/deposit.input.js';
import { TransferInput } from './dto/transfer.input.js';
import { WithdrawInput } from './dto/withdraw.input.js';
import { AccountModel } from './models/account.model.js';
import { TransferResult } from './models/transfer-result.model.js';
import { UserModel } from './models/user.model.js';

@Resolver(() => UserModel)
export class WalletResolver {
  constructor(private readonly walletService: WalletService) {}

  @Query(() => UserModel)
  async user(@Args('name') name: string): Promise<UserModel> {
    return this.walletService.getUser(name);
  }

  @Mutation(() => AccountModel)
  async deposit(@Args('input') input: DepositInput): Promise<AccountModel> {
    return this.walletService.deposit(input.accountId, input.amount);
  }

  @Mutation(() => AccountModel)
  async withdraw(@Args('input') input: WithdrawInput): Promise<AccountModel> {
    return this.walletService.withdraw(input.accountId, input.amount);
  }

  @Mutation(() => TransferResult)
  async transfer(@Args('input') input: TransferInput): Promise<TransferResult> {
    const result = await this.walletService.transfer(
      input.fromAccountId,
      input.toAccountId,
      input.amount,
    );
    return result;
  }
}
