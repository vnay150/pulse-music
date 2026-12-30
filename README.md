# Pulse

Pulse is an ad-free, phone-friendly music player built with browser audio, IndexedDB and a Node.js server. The server handles Google sign-in, email codes and sessions. Audio files and listening history stay on the device. No CDN, ad SDK or music service is required.

![Pulse desktop player with Daily Mix and Quick Picks](preview/home.png)

<p align="center">
  <img src="preview/home-phone.png" alt="Pulse music library on a phone" width="270">
  <img src="preview/record-phone.png" alt="Now playing with the vinyl player" width="270">
</p>

## Try it

- **Local preview** — Run `node server.mjs --demo` with Node 22.13+ or launch `start-demo.cmd` on Windows. Open [Pulse](http://localhost:4173). All runtime files are included. No package installation is needed to run the server.
- **Sign-in preview** — In local demo mode open [the verification screen](http://localhost:4173/signin) and choose **Try demo verification**. The sample code is displayed on the screen and never emailed. This uses a separate sample profile.
- **Portable preview** — Open `Pulse-Offline-Demo.html` as a local file in a compatible browser. This version works without a server or an account. It only runs from a file URL. It has a separate library and cannot sign in. Some phone file viewers block scripts or local storage. Use the hosted version for installation.

The local demo binds to the computer's loopback interface. The demo command refuses to start with live credentials. Stop an existing server before switching modes or choose another port for live mode.

## Add music

Use **Import music** (the folder icon on phones) to select files or an entire music folder where available. Browsers need you to choose what to import. They cannot scan the whole phone automatically. Protected streaming downloads and unsupported codecs will not play. Test MP3, M4A, WAV, FLAC, OGG and other formats with your target browser.

The app stores a copy in this browser's IndexedDB. Keep original files. Clearing site data or removing the browser profile can erase the library. If storage is unavailable, Pulse reports how many songs are available only in the current tab. Removing a song in Pulse leaves the original file alone. Playlists, likes and history are local to the browser, site origin and profile. Signing out does not erase files from the device.

Tap a song to play, tap the bottom track to open the vinyl player, and use the three-dot menu to edit the queue or add the song to a playlist. The account menu opens settings for motion and demo audio. The desktop search shortcut is `/`.

## Enable Google and email verification

1. Create a **Web application** OAuth client following [Google's web server guide](https://developers.google.com/identity/protocols/oauth2/web-server). Configure the consent screen and any required test users. Register the exact callback URL. For local development, use `http://localhost:4173/auth/callback`. For a phone deployment, use your real HTTPS origin followed by `/auth/callback`.
2. Set up a verified sender domain and a sending key for [Resend's email API](https://resend.com/docs/api-reference/emails/send-email).
3. Copy `.env.example` to `.env` on the server. Fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY` and `MAIL_FROM`. Set `APP_ORIGIN` to the exact browser origin with scheme and port, without a path. Keep keys outside the public folder and version control. Environment variables can also be provided by the host.
4. Run `node server.mjs` without the demo flag. Use the configured URL. The server rejects incomplete auth settings. After Google sign-in, it reads the verified account from [Google UserInfo](https://developers.google.com/identity/openid-connect/openid-connect) with the server-obtained access token. It sends the code to that email only. The browser gets a player session after successful verification.
5. Test with a real account and inbox before rollout. Verify code delivery, expired and incorrect codes, resend, logout and a fresh login. This project was checked with simulated provider responses. No live credentials are bundled.

Email codes last 5 minutes with a 60-second resend cooldown and 5 guesses per challenge. The pending login expires after 15 minutes. Verified sessions last up to 7 days. State, codes, rate limits and sessions are in memory. Restarting the server signs users out. Use one process for this build. Before scaling to multiple processes, use shared expiring storage and configure rate limiting for your proxy.

## Use on a phone

Host the Node service at the root of an HTTPS origin and preserve the external Host header at the reverse proxy. The default bind address is `127.0.0.1`. Set `HOST=0.0.0.0` only if your hosting platform needs a network bind. Use the live command above and protect the upstream port. Serve the app through Node so the session checks run. Never publish the project directory, offline preview, or secrets as a static site.

Visit the hosted URL on your phone, then use **Settings → Install Pulse**, or **Add to Home Screen** in the browser or iOS Share menu. The live app needs the server to open and check the session. It only caches public artwork and fonts in the service worker. Local tracks already imported can play in an open session without streaming. Lock-screen controls and background playback depend on the OS and browser. This is a web app, not a native APK or iOS package.

## Tests and packaging

- Run `node --test test/auth.test.mjs` for the five automated tests with provider stubs.
- With Playwright and Chrome installed, run `node test/browser.cjs` against the local preview and `node test/gate.cjs` for the isolated live-mode session check. The latter uses a temporary local server on port 48193 and intercepts provider requests.
- Run `node tools/portable.mjs` to rebuild the self-contained preview after changes.
- [Artwork and credits](ARTWORK.md) lists the visual prompts, audio source, and third-party licenses.
