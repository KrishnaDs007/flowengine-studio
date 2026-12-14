# Threat model and controls

Trust boundaries include the browser, public webhook ingress, tenant application data, queued work, worker egress, provider APIs and operational logs. Assume malicious workflow inputs, compromised user sessions and untrusted provider responses.

| Threat | Control and verification |
| --- | --- |
| Cross-tenant reads, writes or events | Resolve membership and role on the server, scope queries and streams, enforce tenant relationships with composite foreign keys, and test hostile cross-scope IDs on every endpoint. |
| Session theft or CSRF | Use opaque server-side sessions, hashed tokens, secure HttpOnly cookies, rotation after authentication, expiry, revocation and CSRF protection for browser mutations. Require TLS in production. |
| HTTP-node SSRF | Allow HTTPS by policy, validate the destination and redirects, block private and reserved destinations for IPv4 and IPv6, constrain network egress, bind validated DNS results to the connection and limit response bytes and time. |
| Forged webhooks or replay | Verify signature over raw body with per-trigger secret, timestamp and replay window. Compare signatures in constant time and persist delivery identity. |
| Secret exposure | Envelope-encrypt using authenticated encryption and per-version key material. Bind workspace, credential and version as associated data, restrict decryption capability and log only metadata. Redact outputs, request headers and errors. |
| Resource exhaustion | Enforce limits on request bodies, graph size, simultaneous runs, provider calls, time, output volume and stream connections. Rate-limit on actor, tenant and webhook identity where applicable. |
| Supply chain or provider leakage | Pin lockfile, scan dependencies and images, keep provider payloads minimal, treat model output as data and exclude arbitrary code execution. |

Test member revocation during replay and an active stream. Use private subnets or equivalent network isolation for PostgreSQL and Redis. Require production key storage and recovery drills before exposing real credentials.
