# Parivaar Awaaz · परिवार आवाज़

**Communication without barriers.** A mobile-first family messenger where the original recording is the message. Transcription and browser speech are optional helpers; neither is needed to send or receive a voice note.

## Public hackathon demo: synthetic data only

This prototype has **no authentication or private account authorization**. Anyone who can open a public deployment can view its profiles and conversations, create profiles and contacts, change profile/contact settings, send messages, and upload or retrieve media. Profile codes are pairing conveniences, not passwords. The API currently has no profile or message deletion endpoint. Data remains on the attached volume until an operator replaces or deletes that volume.

Use the public deployment only with the supplied synthetic Aarav and Mira demo identities. Do not enter real names, contact details, profile photos, messages, transcripts, or recordings. Other visitors can see or change anything submitted to the shared demo. The demo can be vandalized or filled with uploads; it is not a private or production messenger.

## Clone and run

Requires Node.js 20.19 or later.

```sh
git clone https://github.com/Keertilata20/parivaar-awaaz.git
cd parivaar-awaaz
npm ci
npm test
npm run build
npm start
```

Open <http://localhost:3000>. `npm test` builds the production React app and runs the API integration tests. To develop the frontend with Vite, run `node server.js` in one terminal and `npm run dev` in another, then open <http://localhost:5173>.

By default, a fresh local store has no sample people. To intentionally initialize a **new empty local data directory** with synthetic demo profiles, start the server with `ENABLE_DEMO_PROFILES=true`. Existing stores are loaded as-is; changing this variable does not replace existing data.

## Deploy a synthetic-only demo to Railway

The repository-root Dockerfile builds the React frontend and runs the Node server. The server serves the production frontend, `/api`, and voice media from one origin. Create one Railway service from the public GitHub repository, use its root `Dockerfile`, and attach a **new empty volume** to that service.

Railway references: [volumes](https://docs.railway.com/volumes), [Dockerfiles](https://docs.railway.com/builds/dockerfiles), and [health checks](https://docs.railway.com/deployments/healthchecks).

Configure these service settings before its first deployment:

| Setting | Value |
| --- | --- |
| Volume mount path | `/data` |
| `DATA_DIR` | `/data` |
| `ENABLE_DEMO_PROFILES` | `true` |
| Health-check path | `/api/health` |
| Replicas | `1` |
| Start command | Leave unset to use Dockerfile `CMD`; if an override is required, `node server.js` |
| `PORT` | Do not set a fixed value; Railway injects it and the Node server listens on `process.env.PORT` |

`DATA_DIR=/data` makes the app store JSON at `/data/store.json`, original audio at `/data/media/`, and in-progress uploads at `/data/staging/`. The Dockerfile also defaults `DATA_DIR` to `/data`; set the Railway service variable explicitly so the volume and app configuration are visibly aligned. No LLM variables or secrets are required. Leave optional `LLM_API_KEY` and `LLM_MODEL` unset for the demo.

On first start only, an absent `/data/store.json` plus `ENABLE_DEMO_PROFILES=true` creates synthetic Aarav and Mira profiles, reciprocal contacts, one conversation and one synthetic text message. It creates no real profiles or sample recordings. The server does not overwrite an existing store. To start over, create and attach a **different new empty volume**; do not clear a volume containing data you need.

Keep one replica: the current JSON store serializes writes only within one Node process. Railway's volume mount is runtime storage, not build-time storage. Keep the volume mounted at `/data` on every deployment. The image listens on Railway's injected `PORT` and serves frontend/API/media on the same HTTPS origin, which is needed for browser microphone access.

### Post-deployment smoke test

1. Open `https://<your-railway-domain>/api/health`; expect HTTP 200 and `{"ok":true,"service":"parivaar-awaaz"}`.
2. Open `https://<your-railway-domain>/`; confirm the production React application loads. Open DevTools Network and confirm API requests use the same domain.
3. Open `/api/profiles`; on a newly initialized volume, confirm only the synthetic Aarav and Mira profiles appear.
4. In two separate browser sessions, select the two synthetic profiles and send a text message in each direction.
5. Record and send a synthetic voice note, receive it in the other session, play the original audio, refresh, and play it again. This checks upload, media retrieval, and persistence on the mounted volume.
6. Confirm the Railway service has exactly one replica and the volume remains attached at `/data`.

Do not interpret a passing health check as continuous monitoring: Railway uses it to gate deployment activation. The hosted two-session, voice, HTTPS microphone, and persistence checks must still be performed after deployment; no hosted deployment is claimed by this repository preparation.

## Data and configuration

Local JSON and media live under `data/` by default. Set `DATA_DIR` to change the storage root. Docker Compose mounts its named volume at `/data` and disables demo seeding by default. `.gitignore` excludes `.env` files and local `data/`; `.dockerignore` also excludes those files from the image build context. `.env.example` contains blank optional rewrite settings only; it is not needed to run the app.

## Architecture

- `frontend/src/product/`: React screens and reusable onboarding, conversation, settings, and recording components.
- `frontend/src/services/`: TypeScript speech and rewrite adapters, preserving browser speech, capture, and offline adaptation behavior.
- `frontend/src/styles.css`: shared editorial identity and phone-first responsive layout.
- `server.js`: dependency-free Node HTTP API and production static-file server; API health is `GET /api/health`.
- `server/store.js`: persistent profiles, contacts, conversations, messages, staged uploads, and media references.
- `test/`: API integration tests for voice delivery and fresh profile pairing.

## Prototype limits

Delivery uses polling. Hindi speech and speech recognition depend on installed browser/OS capabilities and permissions; Maithili recognition is not claimed. Android playback, microphone behavior, and the hosted app must be verified on the actual HTTPS deployment. No external TTS service or LLM key is required.
