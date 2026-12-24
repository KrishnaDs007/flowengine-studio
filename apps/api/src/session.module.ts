import { Module } from '@nestjs/common';
import { OidcClientService } from './oidc-client.service';
import { OidcController } from './oidc.controller';
import { PostgresModule } from './postgres.module';
import { SessionIssuanceService } from './session-issuance.service';

@Module({
  imports: [PostgresModule],
  controllers: [OidcController],
  providers: [OidcClientService, SessionIssuanceService],
  exports: [SessionIssuanceService],
})
export class SessionModule {}
