# react_fallingmine_https_5

Configures the production messenger to serve **only**
`fallingmine.ddns.net`:

- HTTPS site, API, and WebSocket on TCP 443.
- HTTP on TCP 80 redirects to the same HTTPS URL.
- Requests for other hostnames are rejected.
- Session cookies are marked `Secure`.
- Development mode stays available locally for testing.

## Certificate setup (Windows)

The installer deliberately does not guess where Certbot stored the
certificate. Find the actual `fullchain.pem` and `privkey.pem` on the
computer that runs the messenger, then edit `.env` in the project root:

```dotenv
CERT_FULLCHAIN_PATH=C:\actual\path\to\fullchain.pem
CERT_PRIVATE_KEY_PATH=C:\actual\path\to\privkey.pem
HTTP_PORT=80
HTTPS_PORT=443
```

Keep the private key secret. `.env` is added to `.gitignore`. Do not commit the
private key or put it inside a public GitHub repository.

If Certbot ran on another machine or inside WSL, the certificate files must be
securely copied to the Windows host, or the app must be deployed where Certbot
can supply the paths. A completed Certbot challenge by itself does not tell
this Node server where the certificate files are.

## Apply

1. Stop the existing server with `Ctrl+C`.
2. Extract the complete archive into the project root beside `package.json`.
3. Run in PowerShell:

   ```powershell
   node .\patch.js
   ```

4. Copy `.env.example` to `.env`, then set the actual certificate paths there:

   ```powershell
   Copy-Item .\.env.example .\.env
   notepad .\.env
   ```

5. Run:

   ```powershell
   npm run build
   npm start
   ```

On Windows, binding ports 80 and 443 may require starting PowerShell with
administrator rights. The router must forward **TCP 80 → this PC:80** and
**TCP 443 → this PC:443**. UDP forwarding is not used. Allow inbound TCP 80
and 443 in Windows Firewall. Stop any other program already using these ports.

After Certbot renews the certificate, restart `npm start` to load the renewed
files. Verify `http://fallingmine.ddns.net` redirects to
`https://fallingmine.ddns.net` and that the HTTPS certificate is valid for
that exact hostname.
