import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { PostgresService } from './postgres.service';
import {
  authenticatedSession,
  RequireSession,
  type SessionRequest,
} from './session-authentication.guard';
import { sessionCookieAttributes, sessionCookieName } from './session-token';

@Controller('auth')
export class SessionController {
  constructor(private readonly postgres: PostgresService) {}

  @Get('session')
  @RequireSession()
  @Header('Cache-Control', 'no-store')
  getSession(@Req() request: SessionRequest) {
    const session = request[authenticatedSession];
    if (!session) {
      throw new UnauthorizedException();
    }
    return { userId: session.userId };
  }

  @Post('logout')
  @RequireSession()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    const session = request[authenticatedSession];
    if (!session) {
      throw new UnauthorizedException();
    }

    await this.postgres.revokeSession(session.userId, session.tokenHash);
    response.appendHeader(
      'Set-Cookie',
      `${sessionCookieName}=; ${sessionCookieAttributes}; Max-Age=0`,
    );
  }
}
