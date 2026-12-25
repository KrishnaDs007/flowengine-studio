import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { HealthController } from './health.controller';
import { HttpErrorFilter } from './http-error.filter';
import { SessionModule } from './session.module';
import { WorkspaceAuditModule } from './workspace-audit.module';

@Module({
  imports: [SessionModule, WorkspaceAuditModule],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: HttpErrorFilter },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        forbidUnknownValues: true,
        disableErrorMessages: true,
      }),
    },
  ],
})
export class AppModule {}
