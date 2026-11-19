# परिवार आवाज़ (Parivaar Awaaz)

**परिवार आवाज़** is a mobile-first, elderly-friendly family messaging prototype. It presents family members as large, simple avatar buttons and uses Hindi text, speech, and voice controls to make reading and replying easier.

The application is currently delivered as a single self-contained HTML file: [`parivaar-awaaz.html`](./parivaar-awaaz.html).

## What the prototype does

- Shows five family contacts as large circular avatars.
- Highlights contacts with a red notification dot and an animated glow when a new message arrives.
- Converts predefined Hinglish messages into short, simple Hindi for an elderly reader.
- Reads messages aloud with the browser's Hindi text-to-speech voice (`hi-IN`).
- Lets the user replay an incoming message or a sent voice message.
- Records replies through the microphone and uses Hindi speech recognition when the browser supports it.
- Asks for confirmation before sending a recognized reply: **हाँ** or **नहीं**.
- Falls back to sending a voice-only message when speech recognition is unavailable or confidence is low.
- Queues voice replies while offline and labels them as pending.
- Includes a small developer/demo panel for simulating incoming messages and opening **Family View**.
- Supports light and dark themes, including automatic dark mode based on the operating system preference.
- Uses safe-area spacing and a narrow layout intended for mobile screens.

## User flow

1. Open the page to see the family contact grid.
2. Use the hidden developer message button (`📨`) to simulate an incoming message.
3. Tap the glowing contact to open the conversation.
4. The message is simplified and read aloud. The user can tap **🔊 सुनिए** to hear it again.
5. Tap the large microphone button and speak a reply.
6. Confirm the recognized text with **✔ हाँ** or **✖ नहीं**.
7. The reply is stored locally in the current page session as either recognized text plus audio or as a voice-only message.
8. Tap **👪** to inspect sent replies in the recipient-side Family View.

## Running it locally

No build step or package installation is required. Serve the repository with any static web server, for example:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/parivaar-awaaz.html> in a modern browser.

Opening the file directly may work for basic display, but microphone access and some browser APIs are more reliable when the page is served over `http://localhost` or HTTPS.

## Browser capabilities

The page uses these browser features:

- React 18 and ReactDOM loaded from the Cloudflare CDN.
- `SpeechSynthesis` for Hindi playback.
- `SpeechRecognition` / `webkitSpeechRecognition` for Hindi transcription when available.
- `MediaDevices.getUserMedia` and `MediaRecorder` for voice recording.
- `navigator.onLine` for online/offline behavior.
- `AudioContext` for detecting whether the user is still speaking.

Speech recognition and microphone recording depend on browser support, network availability, and microphone permission. If permission is denied, the interface displays **माइक चालू नहीं है**.

## Editing family contacts

Contact data is defined near the top of the script in the `CONTACTS` array. Each entry contains:

- `name`: Hindi name spoken when a message arrives.
- `fam`: Name shown in Family View.
- `photo`: A real image URL or data URI. Leave it empty to use the generated avatar.
- `col`: Two fallback colors for the generated avatar.
- `orig`: Original Hinglish message.
- `hi`: Pre-written Hindi fallback used when no language model is available.

To add or replace a contact, update `CONTACTS` and keep each `id` unique. The current interface is designed around five contacts, although the grid can accommodate additional entries.

## Message rewriting

`rewrite()` first attempts to use an optional `window.claude` integration with the prompt stored in `PROMPT`. If that integration is unavailable or produces invalid output, the app uses the contact's predefined `hi` translation. The fallback keeps the demo usable without an AI service.

## Data and privacy

This prototype does not include a backend, authentication, database, or persistent message storage. Messages and recorded audio exist only in the current browser session. Audio object URLs are created in memory and are not uploaded by the page.

The page does load React, ReactDOM, and the Noto Sans Devanagari font from third-party CDNs. Speech recognition and any optional language-model integration may send data to the browser or external service according to that service's behavior and settings.

## Project status

This is a front-end demonstration/prototype rather than a production messaging application. A production version would need a secure backend, real contact and message delivery, durable storage, authentication, accessibility testing, error reporting, and explicit privacy controls.
