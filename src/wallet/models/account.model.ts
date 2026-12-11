import { Field, ObjectType } from '@nestjs/graphql';
import { MonthlyStatModel } from './monthly-stat.model.js';
import { TransactionModel } from './transaction.model.js';

@ObjectType()
export class AccountModel {
  @Field()
  id!: number;

  @Field()
  currency!: string;

  @Field()
  balance!: number;

  @Field()
  available!: number;

  @Field(() => [TransactionModel])
  transactions!: TransactionModel[];

  @Field(() => [MonthlyStatModel])
  monthlyStats!: MonthlyStatModel[];
}
