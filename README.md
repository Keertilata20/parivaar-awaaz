# Parivaar Awaaz
### Communication Without Barriers

Parivaar Awaaz is a family messaging application designed around voice-first communication. It addresses a common limitation of conventional messaging interfaces: the assumption that everyone is comfortable typing, reading and navigating text-heavy interfaces.

The application treats the original voice recording as the message itself. Optional transcription and Hindi text-to-speech provide additional ways to understand and interact with messages, without making either a requirement for voice communication.

Parivaar Awaaz offers two experiences within one messenger:

- **Message-first:** A familiar conversation interface with text messaging.
- **Voice-first:** An interface that brings listening, recording, reviewing and sending voice messages forward.

Both experiences share the same profiles and conversations.

## Live application

- **Application:** https://parivaar-awaaz-production.up.railway.app
- **Health endpoint:** https://parivaar-awaaz-production.up.railway.app/api/health

The health endpoint returned HTTP 200 during the final readiness check.

**Demo safety notice:** The public deployment is configured for synthetic demonstration data. It does not implement authentication or per-user authorization. Visitors can access and modify shared demo data. Use synthetic names, text, photographs and recordings only. Do not enter personal or sensitive information. Profile codes are not passwords.

## Features

### Profiles and family connections
- Create profiles and connect family members using pairing codes.
- View family conversations through a shared messaging interface.

### Two messaging experiences
- Switch between Message-first and Voice-first modes.
- Access the same profiles and conversations in either mode.
- Send and receive text messages with updates delivered through polling.

### Original voice messaging
- Record audio directly in the browser.
- Review or discard a recording before sending.
- Upload and deliver the original recording as a voice message.
- Retrieve and play the original audio from the receiving conversation.
- Keep the recording independent of optional transcription.

### Speech and accessibility
- Optional, approximate speech transcription.
- Optional Hindi message and tutorial narration using browser-native speech synthesis.
- No automatic English narration when a Hindi voice is unavailable.
- Written tutorial instructions remain accessible without speech synthesis.

### Interactive tutorial
- Six instructional chapters covering the main application workflows.
- Chapter navigation and playback controls.
- An illustrative practice flow for learning the recording interaction. Practice actions do not create live messages or recordings.

### Responsive interface
- Layouts designed for desktop and mobile browsers.

## Technology and architecture

| Component | Technology and responsibility |
|---|---|
| Frontend | React, TypeScript and Vite |
| Backend | Node.js HTTP server |
| API | Same-origin `/api` endpoints |
| Voice capture | Browser `getUserMedia` and `MediaRecorder` |
| Audio playback | Native browser audio playback |
| Speech recognition | Browser-provided recognition, where available |
| Text-to-speech | Browser `speechSynthesis` |
| Persistence | Serialized JSON store and original media files |
| Optional rewriting | Configurable OpenAI-compatible endpoint |

The Node.js server serves the production frontend and API from one origin.

Application data is stored under `DATA_DIR`:
- `store.json`: profiles, contacts, conversations and message metadata.
- `media/`: original voice recordings.
- `staging/`: staged uploads.

The JSON persistence layer is intended for a single-process prototype. It is not a distributed database and must not be shared across multiple application replicas.

The optional rewriting endpoint is disabled unless configured. Core profile management, messaging, voice recording, delivery and playback do not require an external AI API key.

## Run locally

**Requirements:** Node.js 20.19 or later.

### Quick start with Docker Compose

With Docker Desktop running, clone the public repository and run one command from the repository root:

```bash
docker compose up --build
```

Open <http://localhost:3000>. Compose builds the React frontend and starts the Node.js API/static server together, maps port `3000:3000`, and mounts the named `parivaar-data` volume at `/data`. On a fresh volume, the app initializes synthetic Aarav and Mira demo profiles and a sample conversation. Choose one of the profiles in the app to enter the conversation screen. No `.env` file or API key is required; optional rewrite variables default to empty values. Compose includes a health check against `/api/health`.

To stop the foreground service, press `Ctrl+C`; `docker compose down` stops and removes the container while keeping the named data volume.

`.env.example` documents optional rewrite settings and contains no credentials. `.gitignore` excludes `.env` and `.env.*` files other than `.env.example`; `.dockerignore` excludes local `data/`, all private `.env*` files, tests, and other non-runtime content from the Docker build context.

Clone the repository and install dependencies:

```bash
git clone https://github.com/Keertilata20/parivaar-awaaz.git
cd parivaar-awaaz
npm ci
```

### Development mode

Start the backend in one terminal:

```bash
node server.js
```

Start the Vite development server in another:

```bash
npm run dev
```

Open:

```text
http://localhost:5173
```

Vite proxies `/api` requests to the Node.js backend on port 3000.

A new local store is empty by default. To initialize a new empty store with synthetic Aarav and Mira profiles, set:

```text
ENABLE_DEMO_PROFILES=true
```

before the first server start. Existing stores are not overwritten by the initializer.

### Production build

Build the frontend:

```bash
npm run build
```

Start the production server:

```bash
npm start
```

Open:

```text
http://localhost:3000
```

### Tests

Run:

```bash
npm test
```

The test command runs the production frontend build followed by the Node.js API and speech-helper tests.

## Railway deployment

The public demonstration is deployed on Railway using the repository-root Dockerfile and a persistent volume.

| Configuration | Value |
|---|---|
| Volume mount path | `/data` |
| `DATA_DIR` | `/data` |
| `ENABLE_DEMO_PROFILES` | `true` |
| Health-check path | `/api/health` |
| Replicas | `1` |
| `PORT` | Leave unset; Railway injects it |
| Start command | Dockerfile default: `node server.js` |

Persistent application files are stored at:

```text
/data/store.json
/data/media/
/data/staging/
```

When `ENABLE_DEMO_PROFILES=true`, an empty volume is initialized with synthetic Aarav and Mira profiles, reciprocal contacts, one conversation and a text example.

Existing volumes are not reseeded or overwritten. A clean initialization requires a new empty volume.

The JSON store requires one server process. Scaling the service to multiple replicas is not supported by the current persistence design.

## Verification

### Manual device testing

The following workflows were personally tested using separate synthetic Mira and Aarav profiles on desktop and Android:

- Opening the deployed application on both devices.
- Sending text messages in both directions.
- Recording and sending a voice message from Android.
- Receiving the original Android recording on desktop.
- Playing original voice recordings on both devices.
- Refreshing both devices and confirming that messages and original audio remained available.

Hindi narration was also tested in the following environments:

| Environment | Result |
|---|---|
| Android Chrome with a compatible Hindi voice configured | Worked |
| Windows Chrome with a browser-visible Hindi voice | Worked |
| Tested Windows Edge environment without an exposed Hindi voice | Unavailable |

The written tutorial and original voice messaging remained available when Hindi narration was unavailable.

### Automated testing

The current automated suite contains **8 tests** covering:

- Fresh profile creation, pairing and text exchange.
- Voice-only and transcribed uploads.
- Upload retries and delivery.
- Media retrieval and persistence.
- Hindi voice selection and delayed voice discovery.
- English fallback rejection.
- Speech utterance configuration.
- No-voice guidance messaging.

The test command also runs the production frontend build.

Automated tests do not simulate physical microphones or establish hosted cross-device behaviour. Those workflows were verified separately through manual device testing.

## Limitations and security considerations

### Browser and speech compatibility
- Hindi text-to-speech depends on compatible voices exposed by the browser and operating system.
- Browser speech recognition may be unavailable, inaccurate or dependent on a browser/vendor service.
- Maithili speech recognition is not guaranteed.
- Universal browser and device compatibility has not been established.

### Application security
- Authentication and per-user authorization are not implemented.
- Profiles and conversations are not privately isolated.
- Anyone who can access the public service can read or modify shared demonstration data.
- The prototype does not provide production-grade access control, abuse prevention, retention and deletion workflows, or backup and restore operations.

**The public deployment is intended for synthetic demonstrations, not private personal conversations or production use.**

### Deployment verification
The Railway application is deployed and its health endpoint is responding. A separate local Docker image build and execution have not been verified in the current environment.

## Project

**Parivaar Awaaz**

*Communication Without Barriers.*

Repository: https://github.com/Keertilata20/parivaar-awaaz
Live demo: https://parivaar-awaaz-production.up.railway.app
