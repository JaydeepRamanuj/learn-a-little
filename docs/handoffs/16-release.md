# Handoff 16: release

**Spec:** all of [`docs/specs/`](../specs/00-product.md)
**Size:** one session. If it runs long, split it with `finish-session`; don't rush the end.

## Goal

The branch is ready for the owner to merge and deploy, and nothing is left unsaid.

## State when you arrive

All five phases are built. `pnpm check` and `pnpm e2e` pass. In session 15 the Cloudinary keys were set and `GEMINI_API_KEY` was still missing.

**First thing to do:** `./scripts/session-setup.sh`, let it finish, then `pnpm check`, and `pnpm e2e` after it, not beside it.

- Session 15: `src/server/share.ts`, `src/server/join.ts` and `src/server/member-rows.ts` hold sharing; `tests/db/share-grid.test.ts` shows what each kind of person may do. The code review of phase 5 was done by reading only, so give it a full one here.
- For the deploy guide: public sign-up must be **off** in the hosted Supabase project, or anyone could make an account (they would see nothing, but still). The local setting in `supabase/config.jsonc` doesn't reach it. The minimum password length is 10 there too. Try an invitation once from another browser.
- For the deploy guide: nobody can reset a password in the app. The owner does it in Supabase's dashboard, for invited people too.
- For the pull request: a video address that someone saved keeps working after they are removed, until the file is deleted (D7). The share dialog says so.
- A claude.ai connector was never tried: it needs the deployed address. Put it in the deploy guide as a step to check, with "Settings, Claude" in the app. Vercel's Deployment Protection must not cover the address that Claude uses.

## Tasks

- [x] **1.** If keys are set, run every live test. Update the "not proven live" table.
- [x] **2.** Read each phase spec against the code once more. Close gaps or list them.
- [x] **3.** `security-review` and `code-review` on the whole branch. Fix what is real.
- [x] **4.** Walk through the app from an empty database to a shared series, on both sizes, both themes. Run the `accessibility-review` skill on library, watch and review.
- [x] **5.** Measure the library and watch pages in a production build. Fix anything a phone would feel.
- [x] **6.** `docs/guides/deploy.md`, for the owner to follow by hand: Supabase project, migrations, sign-up off, owner account; Cloudinary PDF setting; Vercel project, variables, daily job; first ingest; adding the MCP server; how to roll back.
- [x] **7.** Update `README.md`: what it is, how to run it, screenshots with sample data only.
- [x] **8.** Open the pull request into `main`. Top of the description: what is unproven, what the owner must do, what was left out. Then the features by phase.
- [x] **9.** **Stop.** Don't merge, don't deploy, and report to the coordinator, who tells the owner. No session follows.

## Not in this session

- Deploying anything
- New features

## Watch out for

- `main` exists, made from `3c34d41` with the owner's permission. GitHub's default branch is still `claude/cool-fermat-4pidmx`, so name `main` as the base of the pull request. Never push to it.
- The history is long. Don't rewrite it.

## Done when

- The pull request is open, its checks are green, and it says plainly what isn't proven
- A person who has never seen the project could deploy it from the guide
- No next session was started

## Outcome

**The pull request:** [number 1](https://github.com/JaydeepRamanuj/learn-a-little/pull/1), into `main`. Nothing was merged or deployed.

**What was done**

- **Live tests.** All for Cloudinary pass (25). The two files for Gemini were skipped: there is still no key.
- **Specs against the code.** Every behaviour and every line of "Tests this phase must have" was matched with a test by name, for all five phases. No gap was found. What only a phone, a key or the real address can show is in `docs/memory.md`.
- **Security review,** by reading, without subagents: migrations, policies, functions and their grants, both storage drivers, every route, MCP, and where text becomes a page. Nothing was found that someone could use.
- **Code review,** with the skill: first phase 5, then the whole branch. It found eleven real problems, and a test on GitHub a twelfth. All were mended, with tests:

| What was wrong | Now |
|---|---|
| Someone removed from a series deleted a note and was told it was done | It comes back, with a message |
| What they had written offline disappeared when it couldn't be sent any more | It is set aside in Settings |
| A new link was refused because of guesses at the old one | It starts afresh (`20261227200000_a_new_link_starts_anew.sql`) |
| An invited person's download told them to run a command on the owner's laptop | It doesn't |
| Deleting an episode didn't say that notes of invited people go too | It does, and for a series also after they were removed |
| The join page asked for a new password after the account was already made | It asks for the one that was chosen |
| A note changed on the page of a series could be saved as someone else's, who had signed in meanwhile. The same for the place in a video | Both say whose they are |
| Pressing the last line of a transcript could end the episode | It plays that line |
| With more than 100 downloads none was kept up to date, or removed | They are asked for in groups |
| Signing out deleted what someone else had left unsaved, without a word | It says so first |
| On a busy server an older place could win from the one a closing page sent. GitHub's browser tests showed it | The time counts from when a request arrives |
| A short hiccup after an upload meant sending the whole file again | The file is kept |

- **Walk-through** in a production build, from `pnpm owner:create` and an empty library to an invited person watching: 36 screens, at both sizes, in light and dark. No errors in the console, nothing scrolls sideways.
- **Accessibility,** with axe on every page: pale tabs in the light theme, a button without a name in Settings, and two buttons that were called something else than what is written on them. All mended, and `tests/e2e/accessibility.spec.ts` watches it.
- **Speed** on an imitated slow phone: nothing to mend. The numbers are in `docs/memory.md`.
- **`docs/guides/deploy.md`** and a new `README.md` with pictures of made-up data.
- **History:** all 90-odd commits and 949 files in them were searched for keys (also the real ones of this container), signed addresses, email addresses and names. Only `example.com` addresses and the public password of the local test people are there. Two early commits hold the public address of this repository.

**"Done when"**

- _The pull request is open, its checks are green, and it says plainly what isn't proven:_ yes.
- _A person who has never seen the project could deploy it from the guide:_ written for that, and checked against the current documentation of Supabase, Vercel and Claude. Nobody has followed it yet, because sessions don't deploy.
- _No next session was started:_ right.

**Left out:** nothing that was planned. Ideas are in `docs/backlog.md`.
