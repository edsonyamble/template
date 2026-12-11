import { Module } from '@nestjs/common';
import { WalletService } from './wallet.service.js';
import { WalletResolver } from './wallet.resolver.js';

@Module({
  providers: [WalletService, WalletResolver],
  exports: [WalletService],
})
export class WalletModule {}
