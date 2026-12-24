import { Module } from '@nestjs/common';
import { PostgresModule } from './postgres.module';
import { SessionIssuanceService } from './session-issuance.service';

@Module({
  imports: [PostgresModule],
  providers: [SessionIssuanceService],
  exports: [SessionIssuanceService],
})
export class SessionModule {}
