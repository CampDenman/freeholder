<!-- Copyright (C) 2026 Tony Aly; SPDX-License-Identifier: Apache-2.0 -->
# Freeholder Passport

Share customer and member sign-in across independent Freeholder sites.
Every site keeps its own database, contacts, sessions and staff login.
Standalone is the default. The playground always disables Passport.

## Connect sites

1. Set APP_URL to each site's HTTPS origin. Configure separate SESSION_SECRET
   and CREDENTIAL_KEY values per installation. Back up the keys securely.
   Set up customer magic links or passkeys on the hub.
2. As owner, open Settings, then Passport sign-in. Verify your identity
   when prompted. Choose Passport Hub and name your network.
3. Add each site by exact origin. Give its one-time settings privately to
   its operator. Each site needs a different credential.
4. On the other installation choose Connected site. Enter the hub URL,
   network name, client ID and secret, then test the connection. Trust
   only a hub that verifies email ownership. It can sign customers into
   matching local accounts. Owner and staff accounts remain local.
5. Test in a fresh browser. Sign in as a customer, visit another site,
   sign out there and inspect recent sign-out deliveries on the hub.

## Docker Compose

Merge these environment entries into the respective services. Supply secrets
through private deployment settings. Keep credentials out of logs and images.

```yaml
services:
  accounts:
    environment:
      APP_URL: https://accounts.example
      FREEHOLDER_PASSPORT_MODE: hub
      FREEHOLDER_PASSPORT_NETWORK_NAME: Cooperative
  shop:
    environment:
      APP_URL: https://shop.example
      FREEHOLDER_PASSPORT_MODE: spoke
      FREEHOLDER_PASSPORT_NETWORK_NAME: Cooperative
      FREEHOLDER_PASSPORT_HUB_URL: https://accounts.example
      FREEHOLDER_PASSPORT_CLIENT_ID: ${SHOP_CLIENT_ID}
      FREEHOLDER_PASSPORT_CLIENT_SECRET: ${SHOP_CLIENT_SECRET}
      FREEHOLDER_PASSPORT_PROBE: "1"
```

Repeat the shop settings with unique credentials for each spoke. Explicit
mode (including `off`) overrides database settings. Remove it to return
control to the admin. Database changes take effect without a restart.
Hub registrations remain in the database. Replace a secret at the hub
and update the spoke immediately. Sign customers out before disconnecting.
A paused site can resume. Revocation is permanent.

## Browser and server behavior

On the first eligible document visit the proxy or server layout starts
a top-level round trip to check the hub session before rendering. An
anonymous result suppresses checks for ten minutes. Explicit sign-in
remains available. Use probe value 0 for opt-in sign-in. Host-only,
first-party SameSite=Lax cookies avoid relying on third-party cookies
or frames under Safari ITP and Firefox ETP. Clearing cookies may require
a new sign-in.

Authorization uses exact callbacks, signed state, a nonce, S256 PKCE and
single-use 60-second codes. Exchanges travel server to server. The hub
stores a salted credential hash and encrypted signing material. Database
spokes also encrypt credentials. Discovery uses /api/passport/well-known.
Allow HTTPS between sites. Exclude Passport routes from caching and query
logs. Local HTTP is limited to development loopback.

Global logout revokes hub sessions and advances a customer revocation epoch.
Active and paused sites receive signed notifications with a five-minute clock window.
Keep clocks synchronized. The initiating site clears its linked sessions
and contacts the hub directly before sending the browser to clear its hub
cookie. This works even if the hub session has expired. Pausing blocks new
sign-ins. A paused site can still initiate logout and receive retries.
Revoked sites cannot participate in logout.
Receivers deduplicate notifications and reject stale exchanges. Code reuse
also triggers revocation. The five-minute maintenance job retries failed
deliveries up to three times, clears expired codes and removes logout records
after 90 days unless delivery is still pending. Verify your identity and retry failed deliveries in Passport
sign-in after an outage. Remote sessions may remain valid until delivery.

Use eager sign-in only for a trusted network where the hub can see first
visits. Disable the first-visit check on each spoke that requires explicit
sign-in consent. The ten-minute check cookie is set before leaving the
site, so a return visit can proceed even if the hub is unavailable.
Probe state includes the signed relative path and query so a lost cookie
does not lose the destination. The hub can read this information.

Local fallback logins create independent sessions.
