import { Field, InputType } from '@nestjs/graphql';

@InputType()
export class DepositInput {
  @Field()
  accountId!: number;

  @Field()
  amount!: number;
}
