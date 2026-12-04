# Project decisions

| Decision | Reason and trade-off |
| --- | --- |
| Deploy the application on Vercel. | Approved hosting target. Long recordings need direct uploads and processing outside the user request. |
| Keep private history in EU object storage for 30 days, without an application database. | Supports access across devices. The storage provider, job state, access rules, and deletion guarantees still require verification. |
| Delete audio once its processing finishes. | Reduces the amount of source data retained. Failed or abandoned jobs also need bounded cleanup. |
| Allow personal Gmail accounts on an explicit list. | Matches the approved login choice. Google OAuth credentials and the list must be configured before real sign-in can be tested. |
| Produce TXT and DOCX with generic speaker labels. | Matches the requested output without exposing inferred identities or timestamps. |
| Qualify nexos.ai before selecting a transcription model. | The [Audio API](https://docs.nexos.ai/gateway-api/audio) documents text and timestamps, with no speaker labels in the public schema and no confirmed two-hour request limit. The [model catalog](https://docs.nexos.ai/models/readme) lists Whisper 1 on Azure in the EU at USD 0.00012222 per audio second, about USD 0.88 for two hours of transcription alone. Provider selection is open until speaker attribution and the full recording length can both be supported. |
