# Parivaar Awaaz (परिवार आवाज़)

**Communication without barriers.** One adaptive messenger with two presentations: a familiar Standard conversation view and a speech-centred Voice-first view. Both use the same profiles, contacts, conversations and messages.

## Run locally

Requires Node.js 20 or later. No npm install or LLM key is required.

```sh
node server.js
```

Open <http://localhost:3000>. Data is stored in `data/store.json`; uploaded profile photos and voice notes are stored as binary files under `data/media/`. The directory is created on first run and is ignored by Git. Set `DATA_DIR` to choose another persistent location.

Run the dependency-free voice pipeline integration test with:

```sh
node --test test/voice-message-pipeline.test.cjs
```

## Try messaging between sessions

The initial local store has two sample profiles, Aarav and Mira, linked as contacts. Open the app in two separate browser sessions (for example, a normal and private window), choose a different profile in each session, and send a message. The other session receives updates through a 2.5 second workspace poll. Each session remembers its selected profile for that tab. Create more profiles and contacts from **Profile & preferences**. These prototype identities are not protected accounts and are visible to anyone who can reach the server; use only trusted local/demo environments.

Text, profile/contact changes, preferences, message read state and attachments persist across reloads and server restarts. Voice recordings upload to a temporary staging area and are moved into durable media storage when the message is committed. Stable upload/message identifiers make retries idempotent; discarding a failed draft removes staged bytes, and abandoned staged uploads expire after 24 hours.

## Docker

```sh
docker compose up --build
```

Docker Compose mounts the `parivaar-data` named volume at `/data`, so app data survives container replacement. Back up that volume to preserve conversations and media. Optional LLM variables can be set in `.env`; see `.env.example`. Without them, a small set of known phrases has offline Hindi adaptations; for other text the original is retained and shown if adaptation is unavailable.

## Experiences and preferences

Use the Standard / Voice-first selector to change the active profile's saved presentation. Voice-first emphasizes the selected contact, incoming message, Hindi speech replay and recording controls; its expandable conversation list reaches the same Standard conversation data. Preferences control incoming adaptation, script, speech language and rate. Latin-script Hindi uses approximate transliteration. The original text remains stored and can be viewed. Browser speech availability and speech-recognition language support vary by device.

The browser's `hi-IN` recognition is best-effort and is not dedicated Maithili recognition. Transcription is marked approximate; the original audio remains the primary voice reply, including when no transcript is available.

## Architecture

- `server.js`: dependency-free Node HTTP server, static files and JSON/media APIs.
- `server/store.js`: versioned JSON file store, serialized atomic writes, profiles, contacts, conversations, messages and durable media.
- `public/js/app.js`: application orchestration, profile selection, polling, message submission, adaptation, speech and recording.
- `public/js/services/api.js`: browser API client.
- `public/js/services/speech.js`: existing Hindi speech, microphone recording and approximate recognition service.
- `test/voice-message-pipeline.test.cjs`: API integration test for voice-only/transcribed sends, retries, receiving-profile retrieval, discard cleanup and persistence across restart.
- `public/js/services/rewrite.js`: optional server rewrite request and offline phrase fallback/transliteration.
- `public/js/components/`: Standard conversation, Voice-first and profile/settings views.
- `archive/parivaar-awaaz-legacy.html`: unserved standalone React prototype retained for reference; the app is served only from `public/`.

## Prototype scope and limitations

The JSON store and polling API provide a simple shared demo backend, not production-grade messaging. Profiles are not authenticated, requests are not authorized per account, the API is not encrypted beyond whatever TLS a deployment provides, and polling is not push delivery. Use localhost or a trusted private deployment; production use needs authentication, access controls, transport security, rate limits, backups and a stronger database/delivery service. Adaptation is optional and not guaranteed for arbitrary languages or messages. Hindi synthesis depends on browser/OS voices and user/browser autoplay policies.
