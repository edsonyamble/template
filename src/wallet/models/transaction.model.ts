import { Field, ObjectType, registerEnumType } from '@nestjs/graphql';
import { TransactionType } from '../../generated/prisma/client.js';

registerEnumType(TransactionType, {
  name: 'TransactionType',
});

@ObjectType()
export class TransactionModel {
  @Field()
  id!: number;

  @Field(() => TransactionType)
  type!: TransactionType;

  @Field()
  amount!: number;

  @Field()
  createdAt!: Date;
}
