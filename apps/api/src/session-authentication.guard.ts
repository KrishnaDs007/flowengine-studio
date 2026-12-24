import {
  Injectable,
  UnauthorizedException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PostgresService } from './postgres.service';

export const authenticatedUserId = Symbol('authenticatedUserId');
const sessionCookie = '__Host-flowengine-session';

export type SessionRequest = {
  headers: { cookie?: string };
  [authenticatedUserId]?: string;
};

@Injectable()
export class SessionAuthenticationGuard implements CanActivate {
  constructor(private readonly postgres: PostgresService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const tokens = (request.headers.cookie ?? '')
      .split(';')
      .map((cookie) => cookie.trim())
      .filter((cookie) => cookie.startsWith(`${sessionCookie}=`));
    const token = tokens[0]?.slice(sessionCookie.length + 1);
    if (tokens.length !== 1 || !token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new UnauthorizedException();
    }

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const userId = await this.postgres.findActiveSessionUser(tokenHash);
    if (!userId) {
      throw new UnauthorizedException();
    }

    request[authenticatedUserId] = userId;
    return true;
  }
}

export function RequireSession() {
  return UseGuards(SessionAuthenticationGuard);
}
