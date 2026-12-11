import {
  Field,
  Float,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { TransactionType } from '../../generated/prisma/client.js';

registerEnumType(TransactionType, {
  name: 'TransactionType',
});

@ObjectType()
export class TransactionModel {
  @Field(() => Int)
  id!: number;

  @Field(() => TransactionType)
  type!: TransactionType;

  @Field(() => Float)
  amount!: number;

  @Field()
  createdAt!: Date;
}
