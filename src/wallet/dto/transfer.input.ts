import { Field, InputType } from '@nestjs/graphql';

@InputType()
export class TransferInput {
  @Field()
  fromAccountId!: number;

  @Field()
  toAccountId!: number;

  @Field()
  amount!: number;
}
