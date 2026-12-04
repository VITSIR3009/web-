# Project decisions

| Decision | Reason and trade-off |
| --- | --- |
| Host the complete experience on Vercel and poll from a Windows worker. | Supports access remotely while reusing the PC for speaker diarization. Jobs wait while the worker is offline. |
| Use private S3 in an EU region for temporary data, without history or a database. | Supports direct large uploads. Audio is deleted at job completion, and the transcript is deleted on browser acknowledgment or expiry. |
| Allow personal Gmail accounts on an explicit list. | Matches the approved login choice. Google OAuth credentials and the list must be configured before real sign-in can be tested. |
| Produce TXT and DOCX with generic speaker labels. | Takes segment timestamps from the transcription and selects the local speaker turn with the largest overlap. |
| Use nexos.ai for Whisper and pyannote Community-1 on Windows for speaker turns. | The [Audio API](https://docs.nexos.ai/gateway-api/audio) documents text and timestamps, without speaker labels in the public schema. The [model catalog](https://docs.nexos.ai/models/readme) lists Whisper 1 on Azure in the EU at USD 0.00012222 per audio second. Live credentials, model selection, and full-length performance remain to be verified. |
