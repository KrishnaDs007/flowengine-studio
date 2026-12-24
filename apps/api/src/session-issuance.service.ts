import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PostgresService } from './postgres.service';
import {
  hashSessionToken,
  sessionCookieAttributes,
  sessionCookieName,
} from './session-token';

@Injectable()
export class SessionIssuanceService {
  constructor(private readonly postgres: PostgresService) {}

  async issueForVerifiedUser(
    userId: string,
    previousToken: string | null = null,
  ): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = await this.postgres.createSession(
      userId,
      hashSessionToken(token),
      previousToken ? hashSessionToken(previousToken) : null,
    );

    return `${sessionCookieName}=${token}; ${sessionCookieAttributes}; Expires=${expiresAt.toUTCString()}`;
  }
}
