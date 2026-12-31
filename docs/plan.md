# Build plan

**Goal:** all five phases of Learn-a-little on one branch, then a pull request. Deployment is the owner's step and is not part of this build.

**How it runs:** one session at a time, each doing one handoff. A coordinator session checks each result and starts the next. See `docs/handoffs/README.md` for the status table and the rules.

| Session | Delivers | Spec | Needs from the owner |
|---|---|---|---|
| 01 Foundation | App shell, theme, schema, access rules, login, CI | phase 1 | nothing |
| 02 Storage | Storage module, live Cloudinary proof, two-part playback | phase 1 | Cloudinary keys |
| 03 Library | Series, episodes, browser upload, origin details | phase 1 | |
| 04 Player | Player, progress, next episode, audio, shortcuts | phase 1 | |
| 05 Laptop script | Compress, split, upload, safe to rerun | phase 1 | |
| 06 Phase 1 finish | Storage meter, daily job, installable, phase check | phase 1 | |
| 07 Notes and marks | Notes, "Didn't get this", unclear list | phase 2 | |
| 08 Frames and materials | Frame to note, PDF, image, link, markdown | phase 2 | PDF delivery switched on in Cloudinary (done) |
| 09 Find and export | Tags, search, export, phase check | phase 2 | |
| 10 Recap and transcript | Recap prompt, transcript script and tab | phase 3 | Gemini key (optional) |
| 11 MCP | MCP server, tokens, quiz saving | phase 3 | |
| 12 Review | Quiz, spaced review, phase check | phase 3 | |
| 13 Ask and goal | Ask a series, weekly goal | phase 4 | Gemini key (optional) |
| 14 Offline | Service worker, downloads, sync, phase check | phase 4 | |
| 15 Share | Invitations, viewer access, phase check | phase 5 | |
| 16 Release | Full review, deployment guide, pull request, **stop** | all | nothing: `main` exists |

## Phases 6 to 8: several people

Added on 30 December 2026. Same way of working, on `claude/gallant-meitner-xdq93h`. No pull request unless the owner asks.

| Session | Delivers | Spec | Needs from the owner |
|---|---|---|---|
| 17 Shrink trial | Whether the browser can shrink and split large videos | phase 8 | nothing |
| 18 Accounts | Profiles, invite codes, registering, passwords, People screen, disabling | phase 6 | nothing |
| 19 Own libraries | Everyone can make and fill series; Ask switch; unique addresses; phase check | phase 6 | |
| 20 Sharing and Discover | Share by username or with everyone, Discover, phase check | phase 7 | |
| 21 Large uploads | Videos over 100 MB without a laptop | phase 8 | |
| 22 Transcripts | Subtitle files and transcribing in the app, phase check | phase 8 | Gemini key (optional) |
| 22b Watching and writing | Full screen, gestures, writing on a phone | phase 9 | a look on a real phone |
| 22c Polish | Installing, pictures, menus, sign out, spinners, phase check | phase 9 | |
| 23 Second release | Full review, deployment guide for the upgrade, **stop** | all | |

### Review focus for phases 6 to 8

1. **Someone else's data shows up** in library, search, export, MCP or a download once many people exist. Sessions 19, 20.
2. **A way in without a code**: an email invitation by a non-admin, Supabase's own sign-up, the last use of a code taken twice. Sessions 18, 20.
3. **A disabled or removed person still reads** with a session, token or download they already have. Sessions 18, 20.
4. **A long conversion is interrupted** (tab closed, phone locked, memory full): no half episode, no orphan files. Session 21.
5. **The owner's deployed data survives the upgrade**: migrations run over existing series, members and settings. Sessions 18, 19, 23.

## Order

Each session relies on the ones before it, so they run in number order and never at the same time. Sessions may be split (`07b`) when one runs long; they are not merged.

## If a key is missing

Work continues. Everything is built and tested against the local storage driver, or recorded API responses, and `docs/memory.md` lists what is still **unproven live**. Any later session that finds the key runs the live tests first. Session 16 puts whatever is still unproven at the top of the pull request.

## Global constraints

These apply to every task in every session.

- shadcn components from the start (Select, Dialog, Sheet, Tabs, Command, Slider), never native equivalents.
- Only `src/lib/storage` knows Cloudinary. Original files only, no transformations.
- All times stored in episode seconds.
- Every table has an owner and row-level security.
- Secrets never reach browser code or Git. This repository is public.
- No paid service, and nothing that needs a card.
- Test first. No test is skipped or weakened to get to green.

## Review focus

Inputs and failures most likely to bite, with where each is pinned by a test:

1. **Phone locks or the tab closes mid-episode:** the position is saved within the last 10 seconds. Session 04.
2. **Two devices, one stale:** an old tab waking up must not overwrite a newer position. Sessions 04, 14.
3. **The upload finishes but saving the episode fails:** no orphan file and no half-made episode. Sessions 02, 03, 05.
4. **A signed URL goes stale or the file is gone while the page is open:** a clear message and a retry. Session 04.
5. **Hinglish and Devanagari** in titles, file names, notes and search. Sessions 03, 05, 09.
