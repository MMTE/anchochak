# anchoochak — CLI reference

`anchoochak` transcribes audio files offline using tinyasr models. Text goes to stdout (or a file with `-o`).

## Flags

| Flag | Default | Description |
|------|---------|-------------|
| `INPUT` | — | Audio file. With ffmpeg on your `PATH`: ogg, mp3, m4a, and anything else ffmpeg reads. Without ffmpeg: only PCM16-LE 16 kHz mono WAV. |
| `-o OUT.txt` | stdout | Write the transcript to a file instead of stdout. |
| `--model en-fa\|fa\|<id>\|<path.tzf>` | `en-fa` | Model: a built-in id, any upstream model id, or a local `.tzf` file. The first use of a model id downloads it (~37 MB) plus `silero_vad.onnx` and `tinypar.tpar` into the OS cache directory; afterwards fully offline. |
| `--beam N` | `4` | Beam width for decoding. Higher = slower, potentially more accurate. |
| `--json` | off | Print `{"text": "...", "words": [...], "language": "..."}` with per-word timestamps. When set, output always goes to stdout and `-o` is ignored. |
| `--list-models` | off | List the built-in model ids and exit. |
| `--version` | off | Print the version and exit. |

## Transcribing a Telegram voice note

Save the voice note from Telegram Desktop (right-click the voice message → *Save as…* → `voice.ogg`), then:

```sh
./anchoochak voice.ogg
```

The first run downloads the `en-fa` model (~37 MB) into your cache directory; subsequent runs are fully offline.

## Batch conversion

```sh
for f in *.ogg; do ./anchoochak "$f" > "${f%.ogg}.txt"; done
```

## Choosing a model

- `en-fa` (default) — Persian with English fallback. Best choice when audio is Persian but may contain English words or code-switching.
- `fa` — Persian only. Slightly faster; use when the audio is guaranteed Persian.
- Any other upstream model id, or a local file via `--model /path/to/model.tzf`. Run `./anchoochak --list-models` to see what is available.

## JSON output

```sh
$ ./anchoochak voice.ogg --json
{
  "text": "سلام امروز هوا خیلی خوبه",
  "words": [
    { "text": "سلام", "start": 0.04, "end": 0.52, "...": "..." },
    { "text": "امروز", "start": 0.72, "end": 1.30, "...": "..." }
  ],
  "language": "fa"
}
```

(Abridged; each word entry carries its timing from the model.) Use this for subtitles, alignment, or any downstream tooling.
