# Learn-a-little

A private app for learning from video series: watch, take timestamped notes, mark what was unclear, and have the main ideas brought back later. Each person has a library of their own. The admin lets people in with invite codes, and a series can be shared with one person or with everyone who has an account.

![The library: what to continue with, what is due for review, and what is still unclear](docs/images/library.png)

![An episode with its timeline, notes and unclear moments](docs/images/watch.png)

<p>
  <img src="docs/images/watch-phone.png" width="260" alt="The same episode on a phone, in the dark theme">
  <img src="docs/images/review-phone.png" width="260" alt="A question that came back for review, on a phone">
</p>

The pictures show made-up sample data.

## What it does

- **Watch** video and audio in long series: it goes on where you stopped, on any device, and starts the next episode by itself. Full screen on a phone, with double tap to skip and hold for 2×.
- **Write** notes at their moment without stopping the video, save a frame, and press one button for "Didn't get this" and say what wasn't clear. On a phone the note opens in a sheet above the keyboard. PDFs, pictures, links and texts stand beside an episode.
- **Find** any of it: search, tags, and an export of all notes as one file.
- **Remember:** a question at the end of each episode, quizzes that your own Claude writes from the transcript and your notes, and wrong answers that come back after 1, 7 and 30 days.
- **Ask** a series a question and get an answer with the moments it comes from.
- **Without a connection:** download an episode, and write notes on the train.
- **Share** a series by username or with everyone, and find others' in Discover. Whoever watches keeps notes of their own and sees nothing else.
- **Add** videos of any size in the app: one over 100 MB is sent in parts that play as one: up to 300 MB it is split in the browser without losing quality, and a larger one can be made smaller there. Add subtitles, or have the words written down.
- **Install** it on a phone or a laptop, like an app.

It is built to run on free plans: Next.js on Vercel, Supabase for the data and sign-in, Cloudinary for the files, and Gemini, which is optional, for transcripts and answers.

## Use it

| For | Read |
|---|---|
| Putting it online, step by step, and upgrading it | [docs/guides/deploy.md](docs/guides/deploy.md) |
| Adding a folder of videos from a laptop | [docs/guides/ingest.md](docs/guides/ingest.md) |
| Making transcripts, and asking questions | [docs/guides/transcribe.md](docs/guides/transcribe.md) |

## Run it on your own computer

Needs Linux or macOS with Docker running, Node 22, pnpm and ffmpeg. No account and no key.

```
./scripts/session-setup.sh
pnpm dev
```

Then open http://localhost:3000 and sign in as `owner@example.com` with `local-password`. Files are kept in a folder and the database runs in Docker. Transcribing and Ask need a Gemini key.

```
pnpm check    lint, types, unit and database tests, docs
pnpm e2e      browser tests against a production build
```

## How it is built

Start with [CLAUDE.md](CLAUDE.md) for how work happens here, then [the architecture](docs/specs/01-architecture.md) and [the decisions](docs/decisions.md). [docs/memory.md](docs/memory.md) lists what was checked against the real services, and what never was.
