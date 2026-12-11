import { Field, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class MonthlyStatModel {
  @Field()
  month!: string;

  @Field()
  currency!: string;

  @Field()
  income!: number;

  @Field()
  expense!: number;

  @Field()
  count!: number;
}
