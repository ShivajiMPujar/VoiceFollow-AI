# VoiceFollow AI

**VoiceFollow AI — Intelligent Voice Note to Payment Follow-up System**

VoiceFollow AI turns short post-call voice notes into editable payment follow-up drafts. It transcribes the recording, extracts customer and payment details, resolves dates relative to India Standard Time, and asks a person to review the result before saving it to Supabase.

## Key features

- Record audio in the browser or upload an audio file. Recordings stop at 60 seconds; upload size is limited to 10 MB.
- Automatically stop recording after two seconds of detected silence **after speech has been detected**. Manual stop and short speech are supported.
- Stream a provisional live transcript through a backend-proxied Sarvam realtime connection. A browser speech-recognition preview may be used when the realtime stream is unavailable and the browser supports it; that preview is provisional, not a provider transcript.
- Transcribe the complete recording with Sarvam Saaras v4 as the primary provider for supported REST clips. Groq Whisper Large V3 is the fallback and handles clips over Sarvam REST's 30-second limit.
- Use automatic language detection by default, with English, Hindi, and Kannada language selections. Original scripts and code-switching depend on provider recognition; verify names and amounts in the editable final transcript.
- Extract structured payment details with Groq GPT-OSS 120B, Zod schema validation, and transcript-evidence checks.
- Match customer names, contacts, and aliases against the customer list. Ambiguous or weak matches require review rather than silently selecting a customer.
- Register a customer from the review page, select the returned database record, and save a follow-up only after explicit confirmation.
- Keep promised, outstanding, and already-paid amounts separate. Missing values remain blank rather than being inferred.
- Resolve supported English, Hindi, and Kannada relative-date expressions using `Asia/Kolkata`; vague dates remain unresolved for human review.
- Edit the transcript and extracted fields before saving. Keep multiple review drafts in browser `localStorage`.
- Search and manage customers; filter, sort, update, and delete follow-ups. Dashboard figures and overdue status come from persisted records.
- Validate audio format and duration on the backend, and honor Groq rate-limit cooldowns.

## Technology

- **Frontend:** React 19, Vite 6, Tailwind CSS 4
- **Backend:** Node.js 20+, Express 5
- **Speech:** Sarvam AI SDK (Saaras v4 REST and realtime streaming); Groq Whisper Large V3 fallback
- **Structured extraction:** Groq GPT-OSS 120B, Zod 4
- **Data and matching:** Supabase PostgreSQL, `@supabase/supabase-js`, Fuse.js, `chrono-node`
- **Audio and transport:** MediaRecorder, Web Audio API, `music-metadata`, Multer, `ws`
- **Tests:** Node.js built-in test runner; Vite production build

## Architecture

```mermaid
flowchart TD
    U[User] --> B[Browser: React and Vite]
    B -->|MediaRecorder audio| E[Express backend]
    B -->|PCM audio frames over WebSocket| P[Realtime proxy in Express]
    P -->|Saaras v4 streaming| S[ Sarvam AI ]
    E -->|Complete audio, up to 30 seconds| S
    E -->|Fallback or clips over 30 seconds| W[Groq Whisper Large V3]
    E -->|Transcript for structured extraction| L[Groq GPT-OSS 120B]
    L --> V[Zod validation and evidence checks]
    V --> M[Customer matching and IST date resolution]
    M --> R[Human review in React]
    R -->|Confirmed customer and follow-up| D[(Supabase PostgreSQL)]
    R -->|Unconfirmed draft| LS[(Browser localStorage)]
    B -->|Customer and follow-up REST requests| E
    E --> D
```

The backend holds provider credentials and mediates both HTTP API calls and the realtime WebSocket connection. The complete recording remains the input to final transcription; realtime text is only a preview.

## Application workflow

1. Record a voice note or upload an audio file.
2. During recording, the browser sends audio frames through the backend proxy to Sarvam realtime when available. A browser-native provisional preview is used only as a fallback where supported.
3. After recording or upload, send the complete audio to the backend for final transcription. Sarvam is used for supported clips; Groq Whisper is used as fallback and for clips beyond Sarvam REST's documented limit.
4. Review and edit the final transcript, then request structured extraction.
5. Review the customer match, amounts, date, agreement summary, evidence, and warnings. Resolve ambiguity or register and select a customer.
6. Save a follow-up only after selecting **Confirm & Save Follow-up**. Customer registration alone does not save the follow-up.
7. The backend inserts confirmed records into Supabase. Unsaved review drafts are stored in the current browser profile's `localStorage`.

## Project structure

```text
VoiceFollow-AI/
├── backend/
│   ├── src/
│   │   ├── config/          # Environment, providers, and Supabase client
│   │   ├── controllers/     # Customer, voice-note, and follow-up requests
│   │   ├── middleware/      # Upload, rate-limit, and error handling
│   │   ├── routes/          # REST endpoints
│   │   ├── schemas/         # Request and extraction validation
│   │   ├── services/        # Transcription, extraction, matching, dates, realtime
│   │   └── utils/
│   ├── tests/
│   ├── .env.example
│   └── package.json
├── docs/
│   └── sample-voice-notes.md # Ten reference scripts, not recordings
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── pages/
│   │   └── utils/
│   ├── .env.example
│   └── package.json
├── sample-audio/
│   └── README.md
├── supabase/
│   ├── migrations/
│   ├── schema.sql
│   └── seed.sql
├── .gitignore
├── README.md
└── TEST_REPORT.md
```

## Prerequisites

- Node.js 20 or later and npm
- A Supabase project
- Sarvam API credentials for Saaras transcription and realtime streaming
- Groq API credentials for structured extraction and fallback transcription
- A modern browser with microphone permission and MediaRecorder/Web Audio support for recording and streaming

The application binds to `127.0.0.1` by default. Its default frontend and backend ports are `5173` and `5000`.

## Local setup

### 1. Get the code and install dependencies

Replace the placeholder with the repository URL after it is created.

```powershell
git clone https://github.com/OWNER/REPOSITORY.git VoiceFollow-AI
Set-Location VoiceFollow-AI

Set-Location backend
npm ci
Copy-Item .env.example .env
Set-Location ..

Set-Location frontend
npm ci
Copy-Item .env.example .env
Set-Location ..
```

### 2. Configure Supabase

For a **new, empty project**, run `supabase/schema.sql` in the Supabase SQL Editor, then run `supabase/seed.sql` to add the fictional demo customers.

For an **existing database**, do not run the schema or seed script as a reset. If it still has the old unique normalized-customer-name index, apply `supabase/migrations/20261230200000_allow_same_name_customers.sql` once. Skip it if that migration has already been applied. It removes name-only uniqueness so identical names can be stored and surfaced for explicit matching.

### 3. Set environment variables

Edit `backend/.env` locally. Keep credentials out of source control. Configure Sarvam, Groq, and Supabase as described below. `frontend/.env` can usually remain at the example value for local development.

### 4. Start the application

Use two terminals:

```powershell
# Terminal 1
Set-Location VoiceFollow-AI\backend
npm run dev
```

```powershell
# Terminal 2
Set-Location VoiceFollow-AI\frontend
npm run dev
```

Open `http://127.0.0.1:5173/`. The backend health endpoint is `http://127.0.0.1:5000/api/health`.

## Environment variables

| Variable | Location | Required | Purpose |
|---|---|---:|---|
| `PORT` | Backend | No | HTTP port; defaults to `5000`. |
| `HOST` | Backend | No | Bind address; defaults to `127.0.0.1`. |
| `APP_TIMEZONE` | Backend | No | Date handling and dashboard timezone; defaults to `Asia/Kolkata`. |
| `FRONTEND_ORIGIN` | Backend | No | Allowed local browser origin; defaults to `http://localhost:5173`. |
| `SARVAM_API_KEY` | Backend | For Sarvam | Server-side key for final and realtime Sarvam transcription. If absent, final transcription may use Groq; Sarvam streaming is unavailable. |
| `SARVAM_STT_MODEL` | Backend | No | Sarvam REST model; defaults to `saaras:v4`. |
| `STT_PROVIDER` | Backend | No | Primary final transcription provider; `sarvam` by default. |
| `STT_FALLBACK_PROVIDER` | Backend | No | Final transcription fallback; currently `groq`. |
| `GROQ_API_KEY` | Backend | Yes | Used for GPT-OSS extraction and Whisper fallback. |
| `GROQ_STT_MODEL` | Backend | No | Fallback transcription model; defaults to `whisper-large-v3`. |
| `GROQ_LLM_MODEL` | Backend | No | Extraction model; defaults to `openai/gpt-oss-120b`. |
| `SUPABASE_URL` | Backend | Yes | Supabase project URL. |
| `SUPABASE_SECRET_KEY` | Backend | Yes | Server-only Supabase secret key. Never expose it to the frontend. |
| `VITE_API_BASE_URL` | Frontend | No | Backend REST base URL; defaults to `http://127.0.0.1:5000/api`. |

Use the checked-in `.env.example` files as the variable-name reference. Do not copy real credentials into examples, documentation, or tests.

## Database design

The application uses two PostgreSQL tables:

- **`customers`** — UUID primary key, name, contact person, phone, city, multilingual aliases, outstanding balance, active flag, and timestamps. Names are not unique; matching must disambiguate duplicate and similar names.
- **`follow_ups`** — UUID primary key and nullable `customer_id` foreign key to `customers.id` (`ON DELETE SET NULL`). Stores match and call-result statuses, separately validated promised/outstanding/paid amounts, date expression and resolved date, original and edited transcript, detected language, audio source/duration, notes, evidence, lifecycle status, and timestamps.

Only confirmed follow-ups are inserted. The backend uses the Supabase secret key; browser code does not connect directly to PostgreSQL. The schema enables RLS and revokes direct `anon` and `authenticated` table access. The same-name migration changes the customer-name index from unique to non-unique; matching code then requires explicit selection for duplicates.

`supabase/seed.sql` contains 14 fictional customers, including similar-name clusters and multilingual aliases. It inserts no follow-ups.

## API endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health and non-secret configuration status |
| `GET` | `/api/customers` | List/search active customers |
| `GET` | `/api/customers/:id` | Customer and linked follow-ups |
| `POST` | `/api/customers` | Create and return a customer record |
| `POST` | `/api/customers/match` | Match a spoken customer name |
| `POST` | `/api/voice-notes/transcribe` | Validate and transcribe uploaded/recorded audio |
| `POST` | `/api/voice-notes/analyze` | Extract structured fields from transcript text |
| `GET` | `/api/follow-ups` | List follow-ups with filters and summary |
| `GET` | `/api/follow-ups/:id` | Read a follow-up |
| `POST` | `/api/follow-ups` | Persist a reviewed follow-up |
| `PATCH` | `/api/follow-ups/:id` | Update a follow-up or lifecycle status |
| `DELETE` | `/api/follow-ups/:id` | Delete a follow-up after user confirmation |

The realtime connection is `ws://127.0.0.1:5000/ws/sarvam?language_code=auto` in local HTTP development, or `wss://.../ws/sarvam?language_code=auto` behind HTTPS. The backend authenticates to Sarvam; the browser never receives the provider key. The frontend streams PCM frames and sends an end event; provider events are relayed to the browser. Supported language selections are `auto`, `en-IN`, `hi-IN`, and `kn-IN`.

## Sample usage

Ten reference voice note scripts are provided to demonstrate different multilingual and payment follow-up scenarios. Pre-recorded sample audio files are not bundled with the repository. Users can record or upload audio directly through the application.

The examples below illustrate expected review behavior; they are not claims of successful recognition for those exact recordings.

| Spoken note | Expected review behavior |
|---|---|
| “Spoke to Sharma Traders. They will pay forty thousand next Friday.” | Candidate customer, promised amount `40000`, and a resolved date relative to the call date; review before save. |
| “मैंने वर्मा मेडिकल्स से बात की। वे पंद्रह हजार रुपये परसों भेज देंगे।” | Hindi text should remain in Devanagari where recognized; customer alias, `15000`, and relative date are reviewable. |
| “ಕಾವೇರಿ ಅಗ್ರೋ ಟೆಕ್ ಅವರೊಂದಿಗೆ ಮಾತನಾಡಿದೆ. ಅವರು ನಾಳೆ ಇಪ್ಪತ್ತು ಸಾವಿರ ರೂಪಾಯಿ ಕೊಡುವುದಾಗಿ ಹೇಳಿದ್ದಾರೆ.” | Kannada text should remain in Kannada script where recognized; customer alias, `20000`, and relative date are reviewable. |
| “Patel se baat hui. Abhi unka bill sixty-four thousand pending hai, par twenty thousand agle somwar ko transfer kar denge.” | Patel may be ambiguous; keep `64000` as outstanding and `20000` as promised. |
| “Rao avaru phone etidru. Month end ge thirty thousand pay madthare anta helidru.” | Rao may be ambiguous; review the `30000` promise and date before saving. |

If a customer, amount, or date is missing or unclear, leave it unresolved and ask the user to verify it. Ambiguous matches must not be silently selected.

## Testing

Run the current automated checks from the respective package directories:

```powershell
Set-Location backend
npm test

Set-Location ..\frontend
npm test
npm run build
```

The commands and results verified for this repository are recorded in [`TEST_REPORT.md`](TEST_REPORT.md). Unit tests do not establish acoustic accuracy.

## Accuracy and reliability

- Saaras v4 is configured as the primary final transcription model; Groq Whisper Large V3 is the fallback. Groq also runs structured extraction.
- Realtime text is provisional. Partial streaming output can differ from the final complete-audio transcript; the final transcript is authoritative and editable.
- Automatic language detection is the default. Native-script and mixed-language fidelity depend on the audio and provider behavior and are not guaranteed.
- Customer matching can return ambiguous, suggested, or unmatched results. The user must verify uncertain matches.
- Extraction validates field shapes and checks supporting transcript evidence, but those checks do not prove the model heard the audio correctly.
- Missing amounts and dates remain empty. Relative-date resolution uses the configured timezone and original call/reference date; vague expressions require user input.
- Groq rate-limit errors honor the provider cooldown. Users should retry after the displayed cooldown rather than repeatedly submitting requests.

## Limitations

- Speech recognition can be affected by accent, pronunciation, microphone quality, noise, and provider limitations. Do not treat recognized names or financial values as guaranteed.
- Realtime partials may change or differ from the final transcript. Browser-native fallback speech recognition is browser/provider dependent and provisional.
- Sarvam REST transcription is used for supported clips up to 30 seconds. Longer supported recordings use Groq Whisper; provider availability, quotas, and network access can affect results.
- Drafts are stored in the current browser profile's `localStorage`; they are not synchronized or encrypted by this application and can be cleared with browser site data.
- The project is a local, single-team demo and does not implement user authentication or multi-tenant access control. Do not expose the backend publicly without adding appropriate access controls.
- Audio is processed in memory by the backend and sent to the configured transcription provider. The application does not persist the audio file as a database record.

## Security and privacy

Keep all actual credentials in ignored local environment files. Sarvam, Groq, and Supabase keys are read by the backend only; they are not configured in frontend variables. The backend uses Helmet, restricted local CORS, upload validation, and a realtime WebSocket origin check. Supabase RLS and grants are configured in `supabase/schema.sql`.

This is not an authenticated public service. Microphone audio and transcript text are sent to external providers for processing, and review drafts remain in browser storage. Use fictional or otherwise approved test data and review any recording before publishing it.

## Author

Shivaji M Pujar
