import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { HealthController } from './health.controller';
import { HttpErrorFilter } from './http-error.filter';
import { SessionModule } from './session.module';
import { WorkflowDraftModule } from './workflow-draft.module';
import { WorkspaceMembershipModule } from './workspace-membership.module';

@Module({
  imports: [SessionModule, WorkspaceMembershipModule, WorkflowDraftModule],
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
