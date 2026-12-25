# Deploy GD Sabha from GitHub

Use the same repository and the **repository root** on both platforms. Use the production Vercel URL for testing. Each deployment preview has a different origin and is intentionally excluded.

## 1. Render backend

For persistent accounts, saved transcripts and reports, import [render.yaml](render.yaml) as a Render Blueprint. It requests a **paid Starter instance and a 1 GB persistent disk**. Check the price before confirming. Keep a single instance because live rooms and socket tickets are stored in memory. The blueprint sets the database path, health check, Node version and both model names.

Enter these values in Render only.

| Variable | Value |
| --- | --- |
| APP_URL | Exact public frontend origin, e.g. https://gd-sabha.vercel.app |
| GEMINI_API_KEY | Gemini key from your local .env |
| GROQ_API_KEY | Groq key from your local .env |

If Vercel has not assigned a domain yet, start with your intended HTTPS frontend URL. Update APP_URL after step 2 if the actual domain differs. Use no path, hash or /api. Allow the Render service to restart after changes.

**Free trial setup with disposable data**. Instead of applying the blueprint, create a Web Service manually using Node, build command `npm ci`, start command `npm start`, and health check `/healthz`. Set NODE_VERSION to 24.14.0 and supply the three values above. Omit DB and the disk. Model defaults are in the code. The free filesystem can lose all accounts, sessions and reports when the service restarts, redeploys or spins down. Do not use this option for real user data. Cold starts may delay the first request.

Open https://YOUR-SERVICE.onrender.com/healthz and check for {"ok":true}. The backend root can show Cannot GET / because the UI is hosted separately.

## 2. Vercel frontend

Import the GitHub repository with root directory ./ and Node.js 24.x. Leave build settings at their defaults. [vercel.json](vercel.json) sets the Vite build, output directory frontend/dist, and external API rewrite.

Set **VITE_API_URL** in Vercel to the public Render origin, e.g. https://gd-sabha.onrender.com. Use the actual assigned hostname without /api. If you move the backend, also change rewrites[0].destination in vercel.json to the same origin followed by /api/:path* and redeploy. VITE_API_URL controls the live room connection. Do not put provider keys or TURN passwords in Vercel.

Copy the stable production URL from Vercel to APP_URL on Render. If you later switch to a custom frontend domain, update APP_URL again.

## 3. Verify on the production URL

1. Open /api/me on the Vercel domain. Expect JSON. If you get HTML, check the project root and rewrite.
2. Register, refresh and confirm you remain signed in. Test solo practice with a short recording and consent.
3. Create a room and join the invite from an incognito window. Test speech in both directions. A 403 or failed socket handshake can indicate an APP_URL mismatch.
4. On a persistent deployment, check a saved report after restarting Render. Existing local sabha.db data is not uploaded. Arrange backups separately.

HTTP requests use the Vercel /api rewrite, keeping the session cookie first-party and HttpOnly. Socket.IO connects directly to Render using WSS and a one-use, 30-second ticket. No wildcard CORS, shared cookie domain or VITE_SOCKET_URL is needed. The local npm run dev workflow uses one origin and requires no Vercel variables.

For password resets set SMTP_URL and SMTP_FROM on Render with a reachable mail service. For calls across restrictive networks configure TURN_URL, TURN_USERNAME and TURN_PASSWORD on Render. Verify provider limits before public use.

References: [Vercel rewrites](https://vercel.com/docs/rewrites), [Render disks](https://render.com/docs/disks), [Render WebSockets](https://render.com/docs/websocket).
