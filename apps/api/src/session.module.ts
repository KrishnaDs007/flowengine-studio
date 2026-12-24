import { Module } from '@nestjs/common';
import { OidcClientService } from './oidc-client.service';
import { OidcController } from './oidc.controller';
import { PostgresModule } from './postgres.module';
import { SessionIssuanceService } from './session-issuance.service';
import { SessionController } from './session.controller';

@Module({
  imports: [PostgresModule],
  controllers: [OidcController, SessionController],
  providers: [OidcClientService, SessionIssuanceService],
  exports: [SessionIssuanceService],
})
export class SessionModule {}
