# Static voice doorbell

This folder is ready for GitHub Pages. It contains only public frontend files; do not add Amazon credentials here.

## Publish

1. Push the project to GitHub.
2. Open **Settings → Pages → Build and deployment**.
3. Choose **Deploy from a branch**, select your branch and the **/docs** folder, then Save.
4. Open the HTTPS Pages URL and make your QR code point to it.

The bundled pixel font and relative asset paths work on both `username.github.io` and `username.github.io/repository/`. No build, CDN, paid domain or frontend account is needed. Microphone access requires HTTPS or localhost.

## Connect Send

Set `endpoint` in `config.js` to the public HTTPS URL of your recording backend:

```js
window.DOORBELL_CONFIG = Object.freeze({
  endpoint: 'https://your-backend.example/recordings'
});
```

Until configured, recording, preview, and downloading work; Send stays disabled. GitHub Pages does not run Python or keep secrets. The refresh token belongs only in your backend's private secret storage. The Cloudflare Worker and token renewal have not been implemented yet.

The existing Python backend can accept the page's requests. Run it behind HTTPS:

```sh
uv run python app.py --device "jack's Echo Pop" \
  --public-url https://your-backend.example \
  --page-origin https://YOUR-USERNAME.github.io
```

The allowed page origin has **no repository path or trailing slash**. The backend needs `ffmpeg`, `curl`, and its Amazon authentication. Its current authentication uses Brave or a cookie file. It converts recordings to MP3, uploads to Catbox and asks the Echo to play the returned URL. Audio is publicly accessible to anyone with its Catbox link.

### Backend contract for a future Worker

- `OPTIONS /recordings`: allow the exact Pages origin, POST and the Content-Type header.
- `POST /recordings`: JSON `{ "audio": "<base64 browser recording>" }`.
- Browser recordings may be WebM/Opus, MP4/AAC, or Ogg/Opus; the backend must convert them to an Alexa-compatible MP3. Browser MP3 encoding is not implemented.
- Success: HTTP 200 with JSON `{ "message": "Amazon accepted your message for playback." }`.
- Failure: an appropriate HTTP status and JSON `{ "message": "Helpful error" }`.
- Include `Access-Control-Allow-Origin: https://YOUR-USERNAME.github.io` on both success and error responses.
- Enforce audio size/duration limits, a fixed Echo destination, and a cooldown on the server. CORS alone does not prevent non-browser clients from calling a public endpoint.

## Local preview

From the project root:

```sh
uv run python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Open http://localhost:8080. The app asks for the microphone only when Record is pressed and uploads only when Send is pressed. A configured production backend must explicitly allow your localhost origin if you want to send from a local preview.

Font: Press Start 2P, bundled under the SIL Open Font License in `fonts/OFL.txt`.
