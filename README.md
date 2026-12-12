# QR voice doorbell prototype

Anyone visiting the page can record up to 15 seconds and send it to the selected Echo. No visitor account required. This uses Amazon's unofficial Alexa API. Brave authentication and spoken/chime playback worked on jack's Echo Pop. The converted hello.wav was fetched successfully by Amazon; audible recording playback still needs confirmation.

## Setup

Install Python 3.10+, uv and ffmpeg, then:

```sh
uv sync
uv run python doorbell.py devices
uv run python doorbell.py send --device 'Kitchen Echo' --text 'Someone is at the door'
uv run python doorbell.py send --device 'Kitchen Echo' --audio-url 'https://your-domain.example/test.mp3'
```

Default region is UK; use `--region us` or `--region de` before the subcommand if needed. The tool reads only the selected Amazon domain's cookies from Brave locally. It does not save or print cookie values. You may need to unlock your desktop keyring. Alternatively, pass `--cookies /path/to/local.cookies` before the subcommand with an exported Netscape cookie file. Keep this file private; never upload credentials to this app or commit them. A missing Alexa session requires separate Alexa authentication; shopping cookies are not guaranteed to work.

## Resend hello.wav to jack's Echo Pop

Run everything with one command (requires `uv`, `ffmpeg`, and `curl`):

```sh
./send-hello.sh
```

The script converts `hello.wav` to an Alexa-compatible MP3, uploads it anonymously to Catbox, prints the direct HTTPS link, and sends it to jack's Echo Pop. No tunnel or local audio server is needed. The uploaded recording is public to anyone with its link and remains on Catbox; cleanup deletes only the local converted copy. No automatic upload or playback retries are made.

To choose another recording or Echo:

```sh
./send-hello.sh other.wav "jack's 2nd Echo"
```

Set `ALEXA_REGION=us` or `ALEXA_REGION=de` before the command for another region. Amazon accepting a command does not confirm audible playback. Catbox API documentation: https://catbox.moe/tools.php

## Recording page

The static arcade-themed page is ready for GitHub Pages. It uploads each MP3 directly to AISENSE temporary storage (24-hour expiry, no billing setup), then asks the Cloudflare Worker to play the returned link on the Echo. See [publishing and backend setup](docs/README.md). Recordings are accessible to anyone who has their storage URL. A 30-second cooldown limits rings; anyone who has the page URL can send audio.

The local Python backend and `send-hello.sh` remain available for manual tests; those scripts still upload to Catbox. The static page uses the Worker and AISENSE storage instead.

## Printable doorstep QR sign

Generate a matching black-and-yellow arcade sign once you know your GitHub Pages URL:

```sh
uv run python make_qr_sign.py 'https://YOUR-USERNAME.github.io/YOUR-REPO/'
```

This writes `doorstep-qr.png`: a landscape **6 × 4 inch, 1800 × 1200 pixel, 300 DPI** PNG. The URL is encoded exactly, including its path and query string. Quote the URL in your shell. Nothing is uploaded; generation runs locally. `doorstep-qr-example.png` demonstrates the design with a placeholder URL—do not print that example as your actual doorbell.

Optional output, size and resolution:

```sh
uv run python make_qr_sign.py 'https://YOUR-USERNAME.github.io/YOUR-REPO/' --output my-doorbell.png --size 7x5 --dpi 600
```

Available landscape sizes: `6x4`, `7x5`, `8x6`; resolutions: 300 or 600 DPI. The script keeps square QR modules and a white quiet zone, and rejects excessively dense URLs. It uses the same locally bundled pixel font as the recording page.

At Boots, select the matching photo size and landscape orientation, preserve the full image, and avoid additional zoom/cropping. Boots lists [6×4 inch photo prints](https://www.bootsphoto.com/photo-printing/6x4-photo-print.html) and [in-store print sizes](https://www.bootsphoto.com/photo-printing/in-store-prints.html). Scan the actual print before putting it outside. Changing the destination later requires a new print unless the original URL redirects to the new page.

## Validation in this workspace

CLI help and Python compilation pass. Dependencies installed successfully after network permissions were raised. Brave authentication, ffmpeg conversion, and temporary HTTPS delivery were exercised. Spoken/chime playback was confirmed by the owner; Amazon fetched the converted hello.wav successfully. The recording-page handlers were checked with real WAV-to-MP3 conversion and mocked Catbox/Amazon calls, including the cooldown and origin check. JavaScript syntax checks pass. Live microphone-to-Echo delivery and Cloudflare deployment remain untested.

References: https://alexapy.readthedocs.io/en/latest/api/alexaapi/playback.html and https://github.com/thorsten-gehrig/alexa-remote-control
