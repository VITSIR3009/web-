# Verbale

Verbale transcribes uploaded recordings through nexos.ai and labels speaker turns with a worker running on Windows. The application runs on Vercel, with temporary objects in a private S3 bucket in the EU. No database or transcript history is required.

A signed-in user uploads an audio file directly to S3, then waits for processing and downloads TXT or DOCX from the results page. The Windows worker polls Vercel by HTTPS. It uses FFmpeg to decode and measure the audio, pyannote Community-1 for speaker turns, and Whisper through nexos.ai for transcription with segment timestamps. Keep the Windows PC on for the worker. If it is offline, submitted jobs can wait for up to 24 hours.

## Development

Use Node.js 22 or 24, then run `npm ci`, `npm test` and `npm run build`. Set `VERBALE_ENABLE_DEMO=1` when running `npm run dev` to see synthetic sample transcripts at `/demo`. Leave the demo disabled in production.

## Vercel

1. Import the GitHub repository into Vercel as a Next.js project.
2. In AWS, create a dedicated general-purpose S3 bucket in the EU, for example `eu-central-1` (Frankfurt). Keep public access blocked, use default server-side encryption, and leave object versioning and Object Lock disabled. Otherwise deletion can retain object versions.
3. Apply the CORS settings in `deploy/s3-cors.example.json` after replacing the origin with the final Vercel HTTPS origin. Apply the lifecycle rules in `deploy/s3-lifecycle.json`. In the S3 console, use the rules as the configuration for the listed prefixes.
4. Create an AWS identity for the app with the permissions in `deploy/s3-iam.example.json` after replacing the placeholder bucket name. Add its credentials to the Vercel project as server-only variables.
5. Register a Google web OAuth client with the redirect URI `https://<your-vercel-host>/auth/callback`. For Google OAuth testing mode, add the invited personal Gmail addresses as test users.
6. Set the variables from `.env.example` on Vercel before the production deployment. `APP_ORIGIN` must be the exact production HTTPS origin. Set `ALLOWED_GMAILS` to the comma-separated allowed addresses. Generate independent random secrets for `SESSION_SECRET` (32 bytes, hex), `VERBALE_WORKER_SECRET` (at least 32 characters), and `CRON_SECRET` (at least 32 characters). The worker shares only `VERBALE_WORKER_SECRET` with Vercel.
7. Deploy, then verify allowed and unauthorized Google accounts, the Windows worker, the named EU model and the real S3 bucket with a non-sensitive test audio file.

The default request quota is five jobs per allowed user per UTC day. Change `VERBALE_DAILY_LIMIT` to adjust it. Configure a separate spending limit for the nexos.ai key before processing real recordings.

## Windows worker

Install Git, Node.js 22 or 24, Python 3.12 and FFmpeg with `ffmpeg` and `ffprobe` on PATH. Accept the model conditions for [pyannote Community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) and create a Hugging Face read token for the worker to download the model. Processing by pyannote runs on the PC and uses a GPU if the installed PyTorch build supports it.

From the repository folder in PowerShell:

```powershell
py -3.12 -m venv worker/.venv
.\worker\.venv\Scripts\python.exe -m pip install -r worker/requirements.txt
Copy-Item worker/.env.example worker/.env.local
notepad worker/.env.local
.\worker\start.ps1
```

Set `NEXOS_MODEL` to the exact enabled Whisper model identifier for the Azure EU deployment in the organization's nexos.ai Gateway. Keep `NEXOS_API_KEY` and the model download token on Windows. The worker does not need S3 credentials or inbound network ports. Benchmark up to 120 minutes on the target PC and verify the provider accepts the ten-minute MP3 chunks. The longest recordings and speaker assignment when people interrupt each other need live validation.

## Temporary files

- The app validates file format and size before upload. The worker checks the actual decoded duration before invoking nexos.ai.
- The worker deletes its working files at the end of each run, and checks for stale working folders at startup and periodically while waiting for jobs. Vercel replaces the S3 audio with an empty marker before exposing the result. The marker blocks reuse of the short-lived upload URL and is removed by S3 lifecycle expiry.
- Once the browser receives the transcript, it acknowledges receipt and Vercel deletes the result. Save both formats before closing or reloading the results page. The tab tracks only the current job ID while awaiting delivery.
- A result that was not retrieved becomes inaccessible after 15 minutes. Unfinished uploads expire after one hour. The worker and Vercel Cron remove expired objects, with S3 lifecycle expiry as a fallback. S3 lifecycle physical deletion is asynchronous. These deletion rules apply to Verbale-controlled copies. Review the selected nexos.ai deployment and gateway retention settings before sending private recordings.
