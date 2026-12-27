# Phase 4: extend

**Done when:** a question about a series gets an answer with correct timestamps, and an episode plays in airplane mode.

Sessions 13 and 14.

## Data model

| Table | Columns beyond the common ones |
|---|---|
| `transcript_chunks` | episode_id, start_seconds, end_seconds, text, embedding `vector(768)` |

`watch_log` and `user_settings.weekly_goal_minutes` exist since phase 1.

## Session 13: ask a series, weekly goal

**Ask**

- Chunks of about 60 to 90 seconds of transcript, cut at segment ends, overlapping by one segment. Made by `pnpm transcribe` after saving, or `pnpm embed --series <slug>`. A transcript from a file isn't sent by itself (D103). Changing a transcript removes its chunks; they are made again in the same way.
- Embeddings: `gemini-embedding-2` at 768 dimensions. It takes the task inside the text (`task: question answering | query: …`, `title: none | text: …`; titles aren't sent, D102), not a `task_type` setting. Send each chunk as its own request in `batchEmbedContents`, or the API returns one combined vector. Check the current docs first.
- A question is embedded, the best 8 chunks **of that series** are found by cosine distance through a function that runs as the caller, and a current Gemini Flash model answers **only from those chunks**, returning JSON: answer, chunk numbers used, and whether the series covers it.
- Every answer shows the moments it used as buttons that open the video there. Numbers that don't match a chunk are dropped. **An answer left with no valid moment is shown as "This series doesn't cover that"**, never as an answer without sources. The same when the best match is too far away.
- Transcript text is data in the prompt; instructions inside it are not followed.
- The last 20 questions per series are kept on the device only.
- Without `GEMINI_API_KEY`, or without transcripts, the tab explains what is missing. Rate limits get a plain message, and the question stays in the box.

**Weekly goal**

- Settings slider, 30 to 300 minutes in steps of 15. Library shows "52 of 90 minutes this week" with a bar. Weeks start on Monday in the person's time zone. Past the goal, the bar stays full and the number keeps counting. No streaks, no messages about missed weeks.

## Session 14: offline

- Service worker with Serwist (Turbopack setup; check the current docs). It precaches the app shell and `/offline` only. **It never caches signed media URLs or pages holding someone's data.** Signing out clears downloads and queued changes after a warning.
- Download on an episode: fetches all parts, poster, pictures in notes, notes, marks and transcript into IndexedDB (covers are drawn, so there is nothing to fetch), with progress and cancel. A part that fails means the episode is not marked as downloaded. Ask for persistent storage. Show the free space first when the browser reports it.
- `/offline` is a client page that lists downloads and plays them with the same `PlayerController`, using object URLs. Opening the app with no connection lands there.
- Offline, the person can watch, write notes and mark moments. These go to a queue with ids made on the device, so a retried sync never duplicates. Progress carries its age, from which the server works out `recorded_at` (D37), so a newer position from another device wins.
- On reconnect the queue is sent in order. An item the server refuses for good (its episode was deleted) is set aside and shown, not retried for ever.
- On every start, check that downloads are still there. If the browser cleared one, mark it "Removed by the browser" with a way to download again.
- Settings: what is downloaded, sizes, remove one, remove all.
- Streaming from Cloudinary for a download counts toward the credits. Say the size before starting.
- Run the `phase-check` skill for phase 4.

## Tests this phase must have

Answer citing a chunk that wasn't given · question the series doesn't cover · another owner's series · a transcript that says "ignore your instructions" · download interrupted halfway · play with the network off in a real browser, seeking across a join · note made offline and synced twice gives one note · older offline position doesn't replace a newer one · download cleared by the browser · week boundary on Sunday night in a time zone ahead of UTC
