# Static voice doorbell

This folder is ready for GitHub Pages. It contains only public frontend files; do not add Amazon credentials here.

## Publish

1. Push the project to GitHub.
2. Open **Settings → Pages → Build and deployment**.
3. Choose **Deploy from a branch**, select your branch and the **/docs** folder, then Save.
4. Open the HTTPS Pages URL and make your QR code point to it.

The bundled pixel font and relative asset paths work on both `username.github.io` and `username.github.io/repository/`. No build, CDN, paid domain or frontend account is needed. Microphone access requires HTTPS or localhost.

## Send recordings

When a visitor taps Send, the page uploads the MP3 directly to AISENSE temporary storage, then sends the returned link to the Cloudflare Worker. The storage API allows cross-origin browser uploads and needs no account, API key, or billing setup. It deletes recordings after 24 hours; links are public to anyone who has them. Its published limits are 80 MB stored per source IP per day and 5,000 API requests per IP per day. These limits and availability are controlled by the third-party service.

The Worker accepts only HTTPS audio URLs from the AISENSE storage endpoint, then asks Alexa to play that URL. Keep `ALEXA_COOKIE` in the Worker secret store; do not put Amazon credentials in this static site.

Deploy from the `worker/` directory:

```sh
cd worker
cf deploy
```

## Local preview

From the project root:

```sh
uv run python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Open http://localhost:8080. The app asks for the microphone only when Record is pressed and uploads only when Send is pressed. The production Worker allows the GitHub Pages origin, so local preview sends are intentionally blocked.

Font: Press Start 2P, bundled under the SIL Open Font License in `fonts/OFL.txt`.
