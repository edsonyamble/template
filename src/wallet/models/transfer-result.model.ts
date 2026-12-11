import { Field, ObjectType } from '@nestjs/graphql';
import { AccountModel } from './account.model.js';

@ObjectType()
export class TransferResult {
  @Field(() => AccountModel)
  from!: AccountModel;

  @Field(() => AccountModel)
  to!: AccountModel;
}
