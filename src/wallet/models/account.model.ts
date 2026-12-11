import { Field, Float, Int, ObjectType } from '@nestjs/graphql';
import { MonthlyStatModel } from './monthly-stat.model.js';
import { TransactionModel } from './transaction.model.js';

@ObjectType()
export class AccountModel {
  @Field(() => Int)
  id!: number;

  @Field()
  currency!: string;

  @Field(() => Float)
  balance!: number;

  @Field(() => Float)
  available!: number;

  @Field(() => [TransactionModel])
  transactions!: TransactionModel[];

  @Field(() => [MonthlyStatModel])
  monthlyStats!: MonthlyStatModel[];
}
