import { Controller, Get, Header, Redirect, Req, Res } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { OidcClientService } from './oidc-client.service';
import { PostgresService } from './postgres.service';
import { SessionIssuanceService } from './session-issuance.service';
import { readSessionToken } from './session-token';

type OidcRequest = {
  headers: { cookie?: string };
  originalUrl: string;
};

@Controller('auth')
export class OidcController {
  constructor(
    private readonly oidc: OidcClientService,
    private readonly postgres: PostgresService,
    private readonly sessions: SessionIssuanceService,
  ) {}

  @Get('login')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @Redirect(undefined, 303)
  async login(@Res({ passthrough: true }) response: ServerResponse) {
    const { url, cookie } = await this.oidc.startLogin();
    response.appendHeader('Set-Cookie', cookie);
    return { url };
  }

  @Get('callback')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @Redirect('/', 303)
  async callback(
    @Req() request: OidcRequest,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    response.appendHeader('Set-Cookie', this.oidc.clearFlowCookie());
    const query = request.originalUrl.indexOf('?');
    const { issuer, subject } = await this.oidc.verifyCallback(
      request.headers.cookie,
      query === -1 ? '' : request.originalUrl.slice(query),
    );
    const userId = await this.postgres.findOrEnrollIdentityUser(
      issuer,
      subject,
    );
    response.appendHeader(
      'Set-Cookie',
      await this.sessions.issueForVerifiedUser(
        userId,
        readSessionToken(request.headers.cookie),
      ),
    );
  }
}
