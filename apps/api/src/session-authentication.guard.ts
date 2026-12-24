import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { PostgresService } from './postgres.service';
import { hashSessionToken, readSessionToken } from './session-token';

export const authenticatedSession = Symbol('authenticatedSession');
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

export type SessionRequest = {
  method: string;
  headers: { cookie?: string; origin?: string };
  [authenticatedSession]?: { userId: string; tokenHash: string };
};

@Injectable()
export class SessionAuthenticationGuard implements CanActivate {
  constructor(private readonly postgres: PostgresService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const token = readSessionToken(request.headers.cookie);
    if (!token) {
      throw new UnauthorizedException();
    }

    if (!safeMethods.has(request.method)) {
      const trustedOrigin = URL.parse(process.env.WEB_ORIGIN ?? '');
      if (
        !trustedOrigin ||
        !['https:', 'http:'].includes(trustedOrigin.protocol) ||
        trustedOrigin.href !== `${trustedOrigin.origin}/`
      ) {
        throw new ServiceUnavailableException('Browser origin is unavailable.');
      }
      if (request.headers.origin !== trustedOrigin.origin) {
        throw new ForbiddenException();
      }
    }

    const tokenHash = hashSessionToken(token);
    const userId = await this.postgres.findActiveSessionUser(tokenHash);
    if (!userId) {
      throw new UnauthorizedException();
    }

    request[authenticatedSession] = { userId, tokenHash };
    return true;
  }
}

export function RequireSession() {
  return UseGuards(SessionAuthenticationGuard);
}
