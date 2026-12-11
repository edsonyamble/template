import { Field, ObjectType } from '@nestjs/graphql';
import { AccountModel } from './account.model.js';
import { MonthlyStatModel } from './monthly-stat.model.js';

@ObjectType()
export class UserModel {
  @Field()
  name!: string;

  @Field(() => [AccountModel])
  accounts!: AccountModel[];

  @Field(() => [MonthlyStatModel])
  monthlyStats!: MonthlyStatModel[];
}
