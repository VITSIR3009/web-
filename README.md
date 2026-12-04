# Verbale

Verbale is a Vercel-targeted web application for audio transcription. The current increment includes a demo workspace with synthetic meeting transcripts, client-side file selection checks, history search, speaker turns, TXT and DOCX exports, and personal Gmail sign-in for an explicit list of permitted addresses.

## Local development

Use Node.js 22 or 24, then run:

```sh
npm ci
npm run dev
npm test
npm run build
```

Open `/demo` to try the workspace without credentials. Selecting audio checks the name, claimed type and size in the browser. The demo sends no recording to a server and uses sample transcripts for its exports.

## Google sign-in

Create a Google web OAuth client. For local use, add `http://localhost:3000/auth/callback` as an authorized redirect URI. For Vercel, add the same path under the application's production HTTPS origin. Set these server-side environment variables in `.env.local` for local work, or in the Vercel environment settings for deployment.

| Variable | Value |
| --- | --- |
| `APP_ORIGIN` | Exact public origin, without a path. Use HTTPS except on local loopback. |
| `GOOGLE_CLIENT_ID` | OAuth web application client ID. |
| `GOOGLE_CLIENT_SECRET` | OAuth web application client secret. |
| `SESSION_SECRET` | 32 random bytes, hex encoded. For example, generate it locally with `openssl rand -hex 32`. |
| `ALLOWED_GMAILS` | Comma-separated list of permitted personal Gmail addresses. |

In Google OAuth testing mode, add the permitted Gmail accounts as test users. The app verifies the Google identity, requires a verified Gmail address, and checks its allowlist on each session read.

## Integration status

The authenticated workspace currently starts with an empty history. Production ingestion, private EU object storage, background transcription, deletion scheduling, and administrative cost tracking require provider integrations. No external transcription call is configured. The demo only contains synthetic data.

Before adapting the workspace for real audio, confirm the approved providers, verify isolation and retention on real storage, and test the login flow with both a permitted and an unlisted test account.
