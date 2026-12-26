# Decisions

Newest last. Add an entry when a choice would surprise someone reading the specs, or when a spec changes. Never rewrite an old entry; add a new one that replaces it.

Format: what was decided, why, and who decided (**owner** or **agent**). The owner can overturn any agent decision.

| # | Date | Decision | Why | By |
|---|---|---|---|---|
| D1 | 2026-12-26 | The app is called Learn-a-little. "Manan" in the mockup was a working name. | Owner's choice | owner |
| D2 | 2026-12-26 | Build all five phases, then one pull request. The pause after phase 2 is dropped. | Owner's choice, knowing later phases are built without feedback from real use | owner |
| D3 | 2026-12-26 | A new Supabase project of its own, created by the owner at deployment. Sessions use local Supabase. | Owner's choice | owner |
| D4 | 2026-12-26 | Compress and split are built in phase 1. | Some videos are over 100 MB | owner |
| D5 | 2026-12-26 | Sessions may test against the owner's real Cloudinary account, with small clips in `learn-a-little-test`, deleted afterwards. | Owner agreed to add the keys | owner |
| D6 | 2026-12-26 | Cloudinary free plan for media; no R2, YouTube, Supabase Storage or HLS. | From the brief | owner |
| D7 | 2026-12-26 | Signed URLs that don't expire. | Cloudinary's expiring tokens need its Advanced plan (docs checked). Its time-limited download link costs double the bandwidth. | agent |
| D8 | 2026-12-26 | A local storage driver with the same ticket shape as Cloudinary. | Every session can test uploads and playback without keys or credits | agent |
| D9 | 2026-12-26 | Posters are captured on the device (browser or ffmpeg), not made by Cloudinary. | Transformations use credits | agent |
| D10 | 2026-12-26 | Origin details are their own table, `episode_origins`. | Row-level security works on rows. In phase 5 viewers must see episodes but not the Google account or prompt | agent |
| D11 | 2026-12-26 | `watch_log` moves to phase 1. | The brief offers this so the weekly goal counts from the beginning | agent |
| D12 | 2026-12-26 | Email and password login. | Supabase's built-in email sends 2 an hour, only to the project's own team, so magic links would lock people out | agent |
| D13 | 2026-12-26 | Phase 5 invitations are links the owner copies and sends. | Same email limit. Custom email sending can be added later | agent |
| D14 | 2026-12-26 | Transcribe each episode in one request with `gemini-transcribe-1`, not 10-minute pieces. | It handles up to 8 hours with word timestamps, so pieces and offset correction aren't needed | agent |
| D15 | 2026-12-26 | "90% watched" means playback reached 90%, not a seek. | Jumping to the end to check something shouldn't finish an episode | agent |
| D16 | 2026-12-26 | The weekly goal counts real time spent, not video time. | 30 minutes of video at 2x is 15 minutes of learning time | agent |
| D17 | 2026-12-26 | Invited people don't get quizzes, tags, Ask or MCP. | Quizzes are written from the owner's private notes and marks; Ask uses the owner's key | agent |
| D18 | 2026-12-26 | No service worker until phase 4. The manifest alone makes the app installable. | A caching worker before it is needed only causes stale pages | agent |
| D19 | 2026-12-26 | A coordinator session starts each build session. | Sessions that start each other can only go 8 deep, and there are 16 | agent |
| D20 | 2026-12-26 | A stored file must be claimed from the person's own pending upload before a row can point to it. | File ids show in playback URLs, so an invited viewer could otherwise attach, and then delete, the owner's video | agent |
