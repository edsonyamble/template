import { Field, InputType } from '@nestjs/graphql';

@InputType()
export class WithdrawInput {
  @Field()
  accountId!: number;

  @Field()
  amount!: number;
}
