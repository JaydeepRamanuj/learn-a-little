# Making transcripts

**In the app:** open an episode of your own, then its Transcript tab. **Add a subtitle file** takes an SRT or VTT file; anyone can do that, and nothing goes to Google. **Transcribe** lets Gemini listen to it, piece by piece, while the tab stays open; it is there for the admin and for those the admin switched Ask on for, because it uses the app's Gemini key. A stopped run goes on where it stopped. For those who may ask, a new transcript is made ready for questions at once; otherwise the Ask tab has **Prepare for questions**.

The rest of this guide is about the laptop commands, which only the admin can run.

A transcript shows what is said beside the video. You can read along, tap a line to go there, and search in it. One command writes down a whole series.

## Once: set up the laptop

Do the set-up in [Adding a folder of videos](ingest.md) first. Then get a Gemini key, which is free and needs no card:

1. Sign in to [Google AI Studio](https://aistudio.google.com/apikey) and make an API key.
2. Put it in `.env.local` as `GEMINI_API_KEY`.

**What Google does with it:** on the free plan Google may use what you send to improve its products. The script sends the sound without its title, and deletes it at Google when it is done. If you don't want to send a video at all, make the transcript yourself; see below.

## Every time

```
pnpm transcribe --series building-ai-agents
```

`building-ai-agents` is the last part of the series' address in the app, with or without the four characters newer addresses end in. Episodes that have a transcript are skipped, so run it again whenever you added some.

| Add | To |
|---|---|
| `--episode 3` | do only the third episode |
| `--force` | make a transcript again, in place of the one that is there |
| `--folder ./downloads` | use the videos on your laptop. Otherwise they are fetched from storage, which counts as streaming |
| `--srt talk.srt` | use an SRT or VTT file instead of listening |

For each episode it prints five lines with their times, from the beginning to the end. Compare them with the video. If the last one is off, the others may be too.

## Asking questions about a series

The Ask tab of a series answers from its transcripts, and shows the moments an answer comes from. After listening, `pnpm transcribe` makes a transcript ready for that by itself. For one that came from a file, or if that step was stopped, do it with:

```
pnpm embed --series building-ai-agents
```

Episodes that are ready are skipped. `--episode 3` does only the third, and `--force` makes it again. After a new transcript it has to be done again.

For the answers the app needs the key too: set `GEMINI_API_KEY` where the app runs.

**What goes to Google:** the words of the transcript, in pieces and without titles, when they are made ready. Then each question, with the few pieces that are nearest to it. On the free plan Google may use them to improve its products. If you don't want that for a series, don't run `pnpm embed` for it and don't ask about it.

## With a file of your own

Any program that writes SRT or VTT will do, for example [Whisper](https://github.com/openai/whisper) on your own laptop:

```
pnpm transcribe --series building-ai-agents --episode 3 --srt talk.srt
```

This needs no key and sends nothing to Google. Only `pnpm embed` would; see above.

## If something goes wrong

What was finished is kept, and the same command goes on from there. An episode that fails keeps the transcript it had.

| Message | What to do |
|---|---|
| Google's limit for this key is reached | Wait. The free plan takes about an hour of sound a minute, and 300 requests a day. One recording of much more than an hour may never fit in it: use a file of your own |
| Google refused the key | Make a new key, and put it in `.env.local` |
| The lines go on to …, but the episode ends at … | The file is for another video |
| Its transcript was replaced meanwhile | Run `pnpm embed` again |
| Not ready for questions yet | The transcript is saved. Run `pnpm embed` later |
| Google gave only part of the words | Run it again. If it stays so, use a file of your own |
