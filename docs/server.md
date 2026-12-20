# anchoochak-server

`anchoochak-server` exposes an OpenAI-compatible transcription endpoint backed by tinyasr. Audio never leaves your machine.

## Running

```sh
anchoochak-server [--host 127.0.0.1] [--port 8080] [--model en-fa] [--token SECRET] [--max-body-mb 100]
```

| Flag | Default | Description |
|------|---------|-------------|
| `--host` | `127.0.0.1` | Address to bind. The loopback default keeps the endpoint private; pass `0.0.0.0` (and set a `--token`) to expose it to your network. |
| `--port` | `8080` | TCP port to listen on. |
| `--model` | `en-fa` | Default model, loaded at startup. First launch downloads it (~37 MB) into the OS cache directory. |
| `--token` | none | If set, requests must send `Authorization: Bearer SECRET`; otherwise they get `401`. |
| `--token-file PATH` | none | Read the token from a file (trailing newline trimmed) instead of the command line. Use either `--token` or `--token-file`, not both. |
| `--max-body-mb` | `100` | Request body limit; larger uploads get `413`. |

## Endpoints

- `GET /health` → `ok`
- `POST /v1/audio/transcriptions` — multipart form with `file` (required). An optional `model` field overrides the default model. OpenAI's `language` field is accepted and ignored.

Success response: `{"text": "..."}`. Errors are JSON: `{"error":{"message":"..."}}` with status 400 (bad request), 401 (bad token), 413 (body too large), or 500 (transcription failure). Authentication is checked before the request body is read, so oversized uploads without a valid token cost nothing.

**One job at a time:** the server transcribes one request at a time; concurrent requests queue. If you need more throughput, run more instances behind a load balancer.

## curl

```sh
curl -F file=@voice.ogg \
     -H "Authorization: Bearer my-secret" \
     http://localhost:8080/v1/audio/transcriptions
```

## OpenAI Python SDK

Swap the base URL and API key; everything else stays the same:

```python
from openai import OpenAI

client = OpenAI(base_url="http://localhost:8080/v1", api_key="my-secret")
result = client.audio.transcriptions.create(model="en-fa", file=open("voice.ogg", "rb"))
print(result.text)
```

## Browser fetch

```js
const form = new FormData();
form.append("file", fileInput.files[0]);
const res = await fetch("http://localhost:8080/v1/audio/transcriptions", {
  method: "POST",
  headers: { Authorization: "Bearer my-secret" },
  body: form,
});
const { text } = await res.json();
```

## systemd unit

Store the token as a credential rather than on the command line:

```ini
[Unit]
Description=Anchoochak offline STT server
After=network.target

[Service]
ExecStart=/usr/local/bin/anchoochak-server --host 0.0.0.0 --port 8080 --token-file %d/anchoochak/token
LoadCredential=anchoochak/token:/path/to/token
DynamicUser=yes
Restart=always

[Install]
WantedBy=multi-user.target
```

If you don't need the OpenAI HTTP API at all, tinyasr's browser WASM demo (https://dkaraush.github.io/tinyasr/web/) runs transcription entirely in the browser with no server.
