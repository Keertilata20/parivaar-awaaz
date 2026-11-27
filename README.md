# Parivaar Awaaz (परिवार आवाज़)

**Communication without barriers.**

Parivaar Awaaz is one adaptive messenger with a familiar standard conversation view and a photo-led voice-first view. Each uses the same conversations. A recipient can receive adapted Hindi text, listen to it, and reply with original voice plus an explicitly approximate transcript.

## Current prototype milestone

- One shared conversation model powers both preview experiences.
- The standard conversation view can send Hinglish messages into the voice-first experience.
- The voice-first view presents a sender photo, adapted message, read-aloud control, and a large recording control.
- Replies preserve the original recording and can attach approximate recognized text.
- Demo controls simulate an incoming message and a voice reply for judging without microphone permissions.
- Optional LLM rewriting runs server-side. Prepared demo messages work without API credentials.

## Run locally

Requires Node.js 20 or later.

```bash
node server.js
```

Open http://localhost:3000 in Chrome. Microphone access requires localhost or HTTPS.

## Run with Docker

```bash
docker compose up --build
```

Open http://localhost:3000.

## Optional AI rewriting

Copy `.env.example` to `.env`, fill in an OpenAI-compatible provider's key and model, then run `docker compose up --build` again. Keep `.env` private and never commit it. The app falls back to prepared Hindi rewrites when the service is not configured or unavailable.

## Project structure

```text
public/
  index.html
  css/
    tokens.css             Design tokens
    app.css                Family and voice-first presentation
  js/
    app.js                 Shared application state and event orchestration
    components/
      familyView.js        Family-side messenger UI
      motherView.js        Photo-first voice UI (legacy module name)
    data/
      contacts.js          Demo family contacts
      messages.js          Seed conversations
    services/
      speech.js            Speech synthesis, recording and recognition
      rewrite.js           Message adaptation and offline fallbacks
server.js                  Static server and optional rewrite endpoint
Dockerfile
docker-compose.yml
```

## Important language limitation

The browser's `hi-IN` speech recognition is not dedicated Maithili recognition. Transcribed text is therefore treated as approximate. The original voice recording remains the primary reply and must never be discarded because recognition is uncertain. Hindi speech playback depends on the voices installed in the browser or operating system; the app falls back to the browser's `hi-IN` voice selection and keeps a manual replay control available.

The browser may block automatic speech until the user interacts with the page. If an incoming message is not spoken automatically, use **संदेश सुनें** to replay it.

## Demo controls

- **Simulate incoming message:** adds a conversation message and opens the voice-first experience.
- **Simulate voice reply:** opens the reply-review state without requesting microphone access.
- **Reset demo:** restores the seeded conversation state.

## Current scope

This is a hackathon prototype, not a production messaging service. Conversations are held in browser memory in this milestone. Cross-device accounts, persistent message storage, real-time delivery, push notifications, secure media storage and production privacy controls remain future work.
