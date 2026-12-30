# Phase 8: large videos and transcripts without a laptop

**Done when:** a person adds a video over 100 MB and a transcript using only the app.

Sessions 17 (trial), 21 and 22. The laptop scripts stay as they are. Nobody but the admin ever gets the database's secret key.

## The trial comes first (session 17)

[Mediabunny](https://mediabunny.dev) converts and cuts media in the browser with WebCodecs. Before anything is built on it, find out:

1. Can it turn a large MP4 or MOV into H.264 and AAC at most 720 lines high, in parts that each fit under `LIMITS.mediaBytes`, with memory that doesn't grow with the file?
2. Do the parts play, one after the other, in the app's player, with the right total length?
3. How long does a ten minute 1080p video take?
4. What happens in a browser that can't encode H.264 or AAC? (There is an AAC encoder extension.)

The container has only Chromium. Safari and phones stay unproven. **Go** if 1 and 2 hold in Chromium. **No go** means session 21 builds the other way: personal tokens for `pnpm ingest` (see below). Write the answer and its numbers in the handoff and as a decision.

## Large videos (session 21, if go)

- A file over the limit is no longer refused with a command. The app offers to make it smaller and says it takes a while and the tab has to stay open.
- The same rules as the script: at most 720 lines, never enlarged, sound AAC 96 kbit/s, split only when still over the limit. Conversion runs in a worker.
- Each part gets its own upload ticket just before it is sent. The episode is saved once, with all parts (`create_episode` takes them), after the server confirmed each. Cancelled or closed halfway: no episode, and the daily job removes the files.
- Progress for converting and sending, and Cancel. Warn before leaving the page.
- A browser that can't convert gets a plain message and the laptop command, as today.

**Instead, if no go:** `pnpm ingest --url <app> --token <token>`. A person makes a token in Settings; the server hands out upload tickets and saves episodes for that person only. Tokens are hashed, can be revoked, and reach nothing else.

## Transcripts (session 22)

- **Add a subtitle file** (`.srt`, `.vtt`) to an episode of one's own, in the Transcript tab. Parsed with `src/lib/transcript`, checked and saved by the server through `replace_transcript` after it checked ownership. For everyone; needs no key.
- **Transcribe** button, only with `may_ask()`, because it uses the admin's Gemini key. The browser takes the sound out in pieces; the server sends each to Google and joins them. Follow what `scripts/transcribe` does. Check the request size and time limits of Vercel and the limits of Gemini in their current docs first. A stopped run can be continued or started again without doubling lines.
- After a transcript is saved, and the owner `may_ask()`, the server prepares it for questions. When Ask is switched on later, the Ask tab offers "Prepare for questions".
- The empty Transcript and Ask tabs no longer tell anyone but the admin to run a command.

## Tests this phase must have

Browser: a generated video larger than the limit (the test lowers the limit) becomes an episode of several parts that plays through · cancel halfway leaves no episode · a person can't save parts that aren't their own pending uploads · a subtitle file: good, broken, huge, someone else's episode · Transcribe and prepare are refused without `may_ask()` before Google is asked · Gemini answered from recorded replies; `pnpm test:live` when there is a key.
