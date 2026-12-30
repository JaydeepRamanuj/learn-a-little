# Handoff 17: shrink trial

**Spec:** [`09-phase-8-uploads-for-everyone.md`](../specs/09-phase-8-uploads-for-everyone.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

Know, with numbers, whether a browser can make a large video fit, before anything is built on it.

## State when you arrive

- All of phases 1 to 5 is built and merged into `main`. This branch starts from that merge. [Handoff 16](16-release.md) says what was checked and what isn't proven.
- Nothing of phases 6 to 8 exists yet. Specs 07 to 09 and `docs/plan.md` describe them.
- First thing to do: `./scripts/session-setup.sh`, then `pnpm check`, and `pnpm e2e` after it, not beside it.

## Tasks

- [x] **1.** Read Mediabunny's current docs. Add it as a dependency only if the answer is go.
- [x] **2.** A throwaway page or script, in Chromium through Playwright, on generated media (`tests/helpers/media.ts`, ffmpeg): answer the four questions of the spec. Try the full browser (`channel: 'chromium'`) if the small one can't encode.
- [x] **3.** Play the parts in the app's player with the local storage driver.
- [x] **4.** Write go or no go with the numbers in Outcome, add a decision, and correct spec 09 and handoff 21 to match. Delete the throwaway code.

## Not in this session

- Building the feature

## Watch out for

- A generated video is not the owner's video. Say what was and wasn't shown.
- Chromium's test browser may lack encoders that a person's browser has. That is not a no go by itself: find out which.

## Done when

- The four questions are answered in Outcome, each with how it was found out
- The decision is recorded and handoff 21 matches it

## Outcome

**Go.** Decisions D149 and D150; spec 09 and handoff 21 are corrected to match. `mediabunny` and `@mediabunny/aac-encoder` 1.66.8 are dependencies now, unused until session 21.

How it was tried: a throwaway page and worker in the scratchpad (deleted), driven by Playwright. The page gives the worker a `File`; the worker reads it with `BlobSource`, makes each part with its own `Conversion` (`trim`, H.264 at 1.5 Mbit/s, AAC at 96 kbit/s, at most 720 lines), writes it with `StreamTarget` into the origin private file system (`fastStart: 'reserve'`), and posts it to a small server afterwards. Inputs were made with ffmpeg: 10 minutes of 1080p at 30 frames a second with moving pictures, noise, a clock drawn on it and stereo sound (465 MB), the same three times over (30 minutes, 1.4 GB), and 30 seconds as MP4, as MOV and as HEVC in a MOV. The container has four cores and no graphics card.

1. **Yes.** 465 MB became two parts of 91.7 and 30.3 MB, 1.4 GB four parts of 90.9 to 91.8 MB, each H.264 High 1280×720 and AAC LC 48 kHz stereo, the index at the front. Memory was sampled every 2 seconds from `/proc` for each browser process. Over the 30-minute run the page's process stayed between 850 and 960 MB and the browser's at 263 MB, with no trend; all processes together peaked at 1.54 GB (1.82 GB in the full browser). The first runs did grow, by about the bytes written: Playwright's usual context is off the record, so the private file system lay in memory. Discarding the output, or a profile on disk, made it flat. A MOV with H.264 converted like the MP4.
2. **Yes.** The two parts of the 10 minutes, added with the local storage driver as one episode, in a temporary browser test at laptop and phone size: the timeline was 600.02 seconds long, playing from 7:28 went over the join at 7:31 into the second file without stopping, and the clock drawn in the picture said 00:07:33.8 when the page said 7:33. Played from 9:57 it reached 599.6.
3. **2 minutes 49 seconds** in Playwright's small browser, 2 minutes 42 in the full one (`channel: 'chromium'`), about 3.6 times faster than playing it. The 30 minutes took 9 minutes 4 seconds. Encoding is in software here; a person's computer may use its graphics chip.
4. Neither browser here can encode AAC (both list H.264, VP8, VP9 and AV1 for video, only Opus and PCM for sound), so every run above used the AAC extension. Without it, Mediabunny doesn't fail: it leaves the sound out (`no_encodable_target_codec`) and makes a silent video. With H.264 hidden from `VideoEncoder.isConfigSupported` it left the picture out the same way and made only sound. HEVC in a MOV can't be read here (`undecodable_source_codec`): only the sound came out. So the app must check `discardedTracks` and refuse with the laptop command (D150).

What wasn't shown: a real recording (a phone's HEVC, rotation, variable frame rate, a long talk with little movement), Safari, phones, Chrome on Windows or macOS, and how hot or slow a phone gets. A fixed 1.5 Mbit/s is more than the script's `-crf 26` gives a talk with slides, and less than it gives a busy picture; the generated picture is busier than most lessons.

Found on the way: `pnpm check` and `pnpm e2e` passed before anything was changed (315 passed, 7 skipped as before). The local storage driver throws an uncaught `ERR_INVALID_STATE` when a browser drops a range request of a 90 MB file; noted in handoff 21.
