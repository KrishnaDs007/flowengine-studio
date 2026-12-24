import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import * as oidc from 'openid-client';

const flowLifetimeSeconds = 300;
const flowCookieName = '__Host-flowengine-oidc';
const flowCookieAttributes = 'Path=/; Secure; HttpOnly; SameSite=Lax';

@Injectable()
export class OidcClientService {
  private settings?: Promise<{
    config: oidc.Configuration;
    redirectUri: string;
  }>;

  async startLogin() {
    const { config, redirectUri } = await this.getSettings();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const verifier = oidc.randomPKCECodeVerifier();
    const expiresAt = Date.now() + flowLifetimeSeconds * 1000;
    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid',
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
    });
    return {
      url: url.href,
      cookie: `${flowCookieName}=${state}.${nonce}.${verifier}.${expiresAt}; Max-Age=${flowLifetimeSeconds}; ${flowCookieAttributes}`,
    };
  }

  async verifyCallback(cookieHeader: string | undefined, query: string) {
    const flowCookies = (cookieHeader ?? '')
      .split(';')
      .map((cookie) => cookie.trim())
      .filter((cookie) => cookie.startsWith(`${flowCookieName}=`));
    const flow = flowCookies[0]?.slice(flowCookieName.length + 1);
    if (
      flowCookies.length !== 1 ||
      !flow ||
      !/^(?:[\w-]{43}\.){3}\d{13}$/.test(flow)
    ) {
      throw new UnauthorizedException();
    }

    const [state, nonce, verifier, expiresAt] = flow.split('.');
    if (Number(expiresAt) <= Date.now()) {
      throw new UnauthorizedException();
    }

    const { config, redirectUri } = await this.getSettings();
    const callback = new URL(redirectUri);
    callback.search = query;
    try {
      const tokens = await oidc.authorizationCodeGrant(config, callback, {
        pkceCodeVerifier: verifier,
        expectedState: state,
        expectedNonce: nonce,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (claims?.iss && claims.sub) {
        return { issuer: claims.iss, subject: claims.sub };
      }
    } catch {
      throw new UnauthorizedException();
    }
    throw new UnauthorizedException();
  }

  clearFlowCookie(): string {
    return `${flowCookieName}=; Max-Age=0; ${flowCookieAttributes}`;
  }

  private getSettings() {
    this.settings ??= this.discover().catch(() => {
      this.settings = undefined;
      throw new ServiceUnavailableException('OIDC is unavailable.');
    });
    return this.settings;
  }

  private async discover() {
    const {
      OIDC_ISSUER_URL,
      OIDC_CLIENT_ID,
      OIDC_CLIENT_SECRET,
      OIDC_REDIRECT_URI,
    } = process.env;
    if (
      !OIDC_ISSUER_URL ||
      !OIDC_CLIENT_ID ||
      !OIDC_CLIENT_SECRET ||
      !OIDC_REDIRECT_URI
    ) {
      throw new Error('OIDC configuration is incomplete.');
    }
    const issuer = new URL(OIDC_ISSUER_URL);
    const redirect = new URL(OIDC_REDIRECT_URI);
    if (
      [issuer, redirect].some(
        (url) =>
          url.protocol !== 'https:' ||
          url.username ||
          url.password ||
          url.search ||
          url.hash,
      ) ||
      redirect.pathname !== '/api/v1/auth/callback'
    ) {
      throw new Error('OIDC requires HTTPS and a configured callback URL.');
    }
    const config = await oidc.discovery(
      issuer,
      OIDC_CLIENT_ID,
      OIDC_CLIENT_SECRET,
    );
    oidc.enableNonRepudiationChecks(config);
    return { config, redirectUri: redirect.href };
  }
}
