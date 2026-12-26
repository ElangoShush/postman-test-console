# SHUSH CURL TEST TOOL— deployment candidate 1.0

Static web app for running HTTP requests directly from the tester's browser. No API execution service, database, credentials API, cloud proxy or telemetry. The shared website is delivered by Nginx; the browser makes the API calls. This is not Postman Desktop or a complete Postman runtime.

## 1. Included functionality and limits

- Shared catalog derived from Lab - Meta-release Spring25: 15 top-level folders, 1,734 indexed requests.
- 29 Number Verification v2.0.0 templates enabled. Curated standard authorization-code parameters, token requests with optional Web Crypto JWT signing, verification and device phone-number requests. Original scripts are never evaluated. The original hardcoded authorize IP is intentionally omitted; set IP_ADDRESS if the gateway requires it. This is not a full translation of test logic. Review request editor before sending.
- Other 1,705 entries are catalog-only by default; import the original collection locally to use manual HTTP mode, or see section 6. No claim of full collection test compatibility.
- Import multiple Postman environments, choose in dropdown, change/disable/add/delete values, rename, export. Only browser RAM stores the values, independently per environment and tab. No automatic persistence; reload clears them. Export includes secrets; store securely. Only upload/import trusted files. Do not share the browser session with other users.
- Collection import in browser supports nested folders, local collection variables, explicit/inherited bearer/basic/API-key auth, raw and x-www-form-urlencoded body. Other auth/body formats and browser-managed headers require manual adaptation. Pre/post scripts and advanced Postman runtime, runner, dynamic variables, DPoP, signed request objects, PKCE automation, mTLS setup, arbitrary redirects and full schema/response assertions are NOT implemented. Expected status and selected NV response checks only.
- Authorization redirects use new-tab browser navigation; paste callback URL/code back into selected environment. Standard OAuth state and redirect validation when full URL is provided. Manual bare code requires explicit confirmation; signed request object mode is not supported.
- Requests use redirect:manual, credentials:omit, 30-second timeout, explicit confirmation of destination. Browser controls TLS, networking, CORS, DNS and transport. No cURL binary; equivalent Fetch API request. Never use this console with a collection or origin you do not trust.
- Public IP / public source port display only if API ingress provides X-Client-IP and X-Client-Port for the actual request. Do not infer it from WebRTC, a third-party IP check or a different connection. VPN/proxy/CGNAT/LB can change the observed tuple.
- Shared catalog contains no collection scripts, saved response examples, collection-variable values or original environment values. Default environment template is blank. The packaged NV request shapes retain original nonsecret synthetic negative-case data. Review before external publication. Other folders' names are indexed; if those are sensitive, remove them from web/data/collection.json.

## 2. GCP VM deployment (Ubuntu/Debian, with Docker installed)

Prerequisites: public DNS name pointing to the VM IP (e.g. console.example.com), a supported Docker Engine + Compose plugin, Nginx on VM, ports TCP 80/443 allowed from intended testers in GCP VPC firewall and VM firewall. For production use a restricted VPN / IP allowlist or organization authentication on the console delivery origin. Port 8080 stays bound to loopback. Do not open Docker port 8080 on the Internet. No API credentials on the VM.

Upload this archive using your normal SCP/SSH workflow and run:
```bash
unzip camara-test-console.zip
cd camara-test-console
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:8080/ | head -c 300
```

If Docker is not installed, you can serve the files directly instead (section 3).

On a dedicated Ubuntu/Debian VM (avoid replacing any existing service or site):
```bash
sudo apt-get update
sudo apt-get install -y nginx certbot python3-certbot-nginx
DOMAIN=console.example.com     # CHANGE THIS
sed "s/console.example.com/$DOMAIN/g" deploy/host-nginx.conf.example | sudo tee /etc/nginx/sites-available/camara-console >/dev/null
sudo ln -s /etc/nginx/sites-available/camara-console /etc/nginx/sites-enabled/camara-console
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d "$DOMAIN"
curl -I "https://$DOMAIN/"
```

The host Nginx proxy serves only application static assets on the container loopback port. It is NOT an API request proxy. Use HTTPS; Web Crypto is unavailable on an ordinary non-secure HTTP origin. Docker image pull and apt packages require VM outbound Internet. Docker image tag is intentionally not digest-pinned in this example; pin approved image before production.

## 3. Alternative: native Nginx static deployment (no Docker)

On a dedicated Ubuntu/Debian VM, install nginx/certbot as above. Copy static files to a new directory:
```bash
sudo mkdir -p /var/www/camara-console
sudo cp -a web/. /var/www/camara-console/
DOMAIN=console.example.com     # CHANGE THIS
sed -e 's/listen 8080;/listen 80;/' -e "s/server_name _;/server_name $DOMAIN;/" -e 's@/usr/share/nginx/html@/var/www/camara-console@' deploy/nginx.conf | sudo tee /etc/nginx/sites-available/camara-console >/dev/null
sudo ln -s /etc/nginx/sites-available/camara-console /etc/nginx/sites-enabled/camara-console
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d "$DOMAIN"
```
Use either section 2 or section 3, not both. Do not overwrite an existing Nginx site. Validate that HTTPS UI works and callback access logging stays disabled.

## 4. Tester workflow

1. Open HTTPS console URL on the actual mobile device, connect to the desired mobile data network (disable Wi-Fi and unrelated VPN if appropriate).
2. Import your own .postman_environment.json file(s). Select active environment. Manage variables as needed. Values are never uploaded to the static web host.
3. Select Number Verification v2.0.0; select the relevant request (verify or device-phone-number flow).
4. Set HOST, AUTHORIZATION_ENDPOINT, TOKEN_ENDPOINT, INPUT_CLIENT_ID, INPUT_SCOPE_DPV_PURPOSE, INPUT_REDIRECT_URI, STATE (generated if blank), and desired test phone inputs. API paths are from the supplied collection. Modify URL editor for deployment-specific path prefixes.
5. For authorization, select "Authorize - Generate auth code" and click "Open authorization in new tab". Use the registered redirect URL. Optional: register https://YOUR-CONSOLE/callback.html as the client redirect URI on the auth server; it displays a copy instruction for the URL without executing API calls. Paste the callback URL using the console's Import OAuth callback URL/code action.
6. Select matching token request. Provide INPUT_PRIVATE_KEY (unencrypted PKCS#8 PEM) and INPUT_JWT_SIGNING_ALGORITHM (RS256, PS256, ES256 supported), optional INPUT_JWT_KID and INPUT_JWT_AUDIENCE, OR supply a freshly generated compatible assertion in GENERATED_CLIENT_ASSERTION_FOR_AUTHCODE_FLOW. Web Crypto signs locally; no server receives key except actual protocol data (signed assertion only). Use authorized test credentials on trusted devices. Token is stored in the correct active environment.
7. Select verify/device-phone-number request. Inspect headers and body. The supplied verify100 template has X-POP headers; set X_POP_CONSUMER_ID and X_POP_PHONE_HASH if required, or remove them if the environment does not require POP. Hash generation uses SHA-256 hex; validate against your provider's expected encoding. Any unsupported pre-request logic must be done manually. Click Send and verify destination in confirmation.
8. Check HTTP status, response, elapsed time, limited test checks, and gateway source IP/port if enabled. Sensitive response data remains visible on the device; never share logs or screenshots containing tokens/phone numbers.
9. Switch environment or export updated environment securely. Reload clears session. Test only on authorized lab/sandbox endpoints first.

## 5. Kong / ingress integration required

Allow the exact console HTTPS origin using your controlled route-specific Kong CORS configuration. Example intent (adapt to installed Kong version and route):
```yaml
name: cors
config:
  origins:
    - https://console.example.com
  methods: [GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD]
  headers: [Authorization, Content-Type, Accept, x-correlator, X-POP-Consumer-ID, X-POP-Phone-Hash]
  exposed_headers: [x-correlator, X-Client-IP, X-Client-Port]
  credentials: false
  preflight_continue: false
```
Apply via existing controlled Kong deployment process on test routes, not globally without review. CORS must work for errors and OPTIONS; auth must not block valid preflights. Avoid an API proxy or disabling Chrome security. If additional uploaded request headers exist, explicitly approve them.

For diagnostics: observe actual incoming IP and source port at ingress. In your existing trusted diagnostic/test plugin, use Kong PDK kong.client.get_forwarded_ip() and get_forwarded_port() only with correctly configured trusted_ips/real_ip_header and a load balancer preserving IP AND port. For a directly connected client, use get_ip()/get_port(). Set diagnostic headers on actual API response (test routes only):
```lua
-- In a compatible header_filter phase; evaluate actual topology first.
kong.response.set_header("X-Client-IP", kong.client.get_forwarded_ip())
kong.response.set_header("X-Client-Port", tostring(kong.client.get_forwarded_port()))
```
If no trusted forwarding exists, do not label peer values as device/CGNAT values. Never use untrusted client-supplied headers to infer source identity. Correlate request, timestamp, public source IP, port and protocol to CGNAT logs. Connection reuse / IPv6 / HTTP3 / VPN may affect correlation. Validate against gateway and CGNAT logs before asserting successful device identity. No Kong or GCP changes are made by this app.

## 6. Make additional folders shared (administrator, after audit)

The original collection is not copied to the public web root automatically. To index a revised collection:
```bash
python3 tools/prepare_shared.py '/private/path/collection.postman_collection.json' web/data/collection.json
```
For all manual request templates, ONLY after reviewing every literal URL, header, body, query, embedded credential and subscriber value in the original collection and regenerated JSON:
```bash
python3 tools/prepare_shared.py '/private/path/approved.collection.json' web/data/collection.json --reviewed-full
```
This is a manual-mode export, NOT full collection runtime compatibility. The generator strips scripts/examples/collection values and replaces selected sensitive literal headers; it is not a general-purpose secrets scanner. Do not enable --reviewed-full until an authorized reviewer has sanitized the input and reviewed output. Rebuild Docker or recopy static assets. Alternatively clients can import original files locally without publishing them.

## 7. Validation

```bash
node --test tests/engine.test.mjs
node --check web/app.mjs
node --check web/engine.mjs
```
Optional browser test (requires Playwright and a Chromium browser):
```bash
npm install --no-save playwright
npx playwright install chromium
node tests/browser-smoke.cjs
# Or CHROMIUM_PATH=/path/to/chrome node tests/browser-smoke.cjs
```
The unit tests passed 7/7 in the build workspace. Browser smoke test could not run there because the installed Chromium wrapper points to a missing executable. Browser test uses two loopback HTTP origins, no real telecom endpoint. Live GCP deployment, CORS, OAuth integration and exact CGNAT port visibility have not been tested. Complete the smoke test and a mobile lab test before allowing external users.

## 8. Rollback and updates

Docker: docker compose down (stops only this compose project). Remove/disable only the added Nginx site if required, nginx -t and reload. To update, back up current directory, replace reviewed static artifacts and run docker compose up -d --build. Native: back up web root, recopy files, verify HTTPS. No persistent user data needs migration.
