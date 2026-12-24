import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PostgresService } from './postgres.service';
import { hashSessionToken, sessionCookieName } from './session-token';

@Injectable()
export class SessionIssuanceService {
  constructor(private readonly postgres: PostgresService) {}

  async issueForVerifiedUser(userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = await this.postgres.createSession(
      userId,
      hashSessionToken(token),
    );

    return `${sessionCookieName}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}`;
  }
}
