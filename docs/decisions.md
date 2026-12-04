# Project decisions

| Decision | Reason and trade-off |
| --- | --- |
| Host the complete experience on Vercel and poll from a Windows worker. | Supports access remotely while reusing the PC for speaker diarization. Jobs wait while the worker is offline. |
| Use private S3 in an EU region for temporary data, without history or a database. | Supports direct large uploads. Audio is deleted at job completion, and the transcript is deleted on browser acknowledgment or expiry. |
| Allow personal Gmail accounts on an explicit list. | Matches the approved login choice. Google OAuth credentials and the list must be configured before real sign-in can be tested. |
| Produce TXT and DOCX with generic speaker labels. | Takes segment timestamps from the transcription and selects the local speaker turn with the largest overlap. |
| Call OpenRouter from Vercel and run pyannote Community-1 on Windows. | The API key lives in Vercel. The authenticated worker sends bounded audio chunks; the cloud function restricts routing to the European Mistral endpoint and returns timestamped segments. [OpenRouter Audio API](https://openrouter.ai/docs/guides/overview/multimodal/stt) |
