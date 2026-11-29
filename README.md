# Parivaar Awaaz · परिवार आवाज़

**Communication without barriers.** A mobile-first family messenger where the original recording is the message. Transcription and browser speech are optional helpers; neither is needed to send or receive a voice note.

## Start locally

Requires Node.js 20.19 or later.

For frontend development, install dependencies once, then use two terminals:

```sh
npm install
node server.js
```

```sh
npm run dev
```

Open <http://localhost:5173>. Vite forwards `/api` requests to the Node service at port 3000.

For the production application served by Node:

```sh
npm run build
npm start
```

Then open <http://localhost:3000>. The production bundle is in `dist/`. The prior vanilla application is retained in `archive/vanilla-frontend/` and can be restored from Git history as well.

## Create and connect profiles

A new data store starts with no sample people. Create your profile, then share the family code shown in the conversation list. Another person can enter that code under **अपने परिवार से जुड़ें**. Their browser remembers the profile selected there after refresh. A profile code is a prototype pairing convenience, not a password or verified identity.

Existing data files are preserved. The older Aarav and Mira sample set is available only when initializing an empty data directory with `ENABLE_DEMO_PROFILES=true`. For example, in PowerShell:

```powershell
$env:ENABLE_DEMO_PROFILES = 'true'
node server.js
```

The server stores data in `data/store.json` and media in `data/media/` by default. Set `DATA_DIR` to use another location. Docker Compose stores data in its named volume and leaves demo profiles disabled unless explicitly enabled.

## Tests

```sh
npm test
```

The tests cover profile creation and pairing, first-run empty state, conversations, text delivery, voice-only and transcribed voice uploads, retry handling, received media, staged-upload cleanup, and persistence after restart.

## Architecture

- `frontend/src/product/`: React screens and reusable onboarding, conversation, settings, and recording components.
- `frontend/src/services/`: TypeScript speech and rewrite adapters, preserving the existing browser speech, capture, and offline adaptation behavior.
- `frontend/src/styles.css`: shared editorial identity and phone-first responsive layout.
- `server.js`: unchanged Node HTTP/API contracts plus production static-file serving from `dist/` (falls back to the archived-era `public/` client before a build).
- `server/store.js`: persistent profiles, contacts, conversations, messages, and media references.
- `public/js/` and `public/css/`: prior vanilla client source, retained as a recoverable fallback; active source is separately held under `archive/vanilla-frontend/`.
- `test/`: API integration tests for voice delivery and fresh profile pairing.

## Prototype limits

The service has no authentication or private account authorization. Anyone who can reach the server can view profiles and use profile codes to pair. Do not expose it publicly with personal data. Production use needs authenticated accounts, access controls, TLS, abuse limits, backups, and durable multi-user storage. Delivery uses polling. Hindi speech and speech recognition depend on installed browser/OS capabilities and permissions; Maithili recognition is not claimed. Android playback and microphone behavior still require a real-device test on the target HTTPS deployment.

No LLM key is required. An optional rewrite endpoint may be configured, but the original text/audio remain usable without it.
