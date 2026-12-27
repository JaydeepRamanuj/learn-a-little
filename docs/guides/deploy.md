# Putting the app online

For the owner, by hand, once. It takes about an hour. Everything here is on free plans and needs no card. The dashboards were checked against their documentation on 27 December 2026; a button may have moved since.

You need a GitHub account with this repository, and accounts at [Supabase](https://supabase.com), [Cloudinary](https://cloudinary.com) and [Vercel](https://vercel.com). On your laptop: Node 22, pnpm and a copy of the repository, as in [Adding a folder of videos](ingest.md).

**Keep every key out of the repository, which is public.** They belong in Vercel, in `.env.local` on your laptop, and in your password manager.

## 1. The code

Merge the pull request into `main`. In GitHub, under Settings → General, make `main` the default branch.

On your laptop:

```
git checkout main
git pull
pnpm install
```

## 2. The database: Supabase

1. **Make a project.** Choose the region nearest to you, and remember it for step 4. Keep the database password in your password manager.
2. **Send it the tables.** The project's reference is the 20 letters in its address in the dashboard.

   ```
   pnpm exec supabase login
   pnpm exec supabase link --project-ref YOUR_REFERENCE
   pnpm exec supabase db push --remote --dry-run
   pnpm exec supabase db push --remote
   ```

   The dry run must list every file in `supabase/migrations`, and nothing else. Don't add `--include-seed`: it makes two people whose password is public. Don't use `supabase config push` either: the settings in the repository are for tests.

3. **Turn off sign-up.** Authentication → Sign In / Providers → switch off **Allow new users to sign up**. The setting in the repository doesn't reach this project. Without this step anyone can make an account. They would see nothing of yours, but they shouldn't be there. Inviting people goes on working.
4. **Set the shortest password to 10.** In the same place, under Email. Leave the Email provider itself on.
5. **Copy three values** from Settings → API Keys and the Connect button: the project's address (`https://….supabase.co`), the **publishable** key (`sb_publishable_…`) and a **secret** key (`sb_secret_…`). Don't use the old `anon` and `service_role` keys.

## 3. The files: Cloudinary

1. Copy the cloud name, the API key and the API secret from the dashboard.
2. Settings → Security → **Allow delivery of PDF and ZIP files**. Without it, PDFs beside an episode don't open.

Leave everything else as it is. The app makes its own folder, `learn-a-little`, and never touches files outside it.

## 4. The app: Vercel

1. **Add New → Project**, and import the repository. Vercel recognises Next.js; change nothing about the build.
2. **Add these variables before the first deployment**, for **Production** only. Mark the secret ones as Sensitive.

   | Name | Value | Secret |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | the address from step 2 | |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key | |
   | `SUPABASE_SECRET_KEY` | the secret key | yes |
   | `STORAGE_DRIVER` | `cloudinary` | |
   | `CLOUDINARY_CLOUD_NAME` | the cloud name | |
   | `CLOUDINARY_API_KEY` | the API key | yes |
   | `CLOUDINARY_API_SECRET` | the API secret | yes |
   | `CRON_SECRET` | a random text you make yourself: `openssl rand -hex 32` | yes |
   | `GEMINI_API_KEY` | optional, for the Ask tab: [how to get one](transcribe.md) | yes |

   Leave out `CLOUDINARY_FOLDER` and `INGEST_OWNER_EMAIL`. A variable that is changed later counts only after a new deployment.

3. **Deploy.** Then check three settings of the project:
   - **Settings → Environments → Production:** the branch is `main`. Otherwise work in progress would go live.
   - **Settings → Functions:** the region nearest to the one of your Supabase project. Every page asks the database, so the distance is felt. Deploy again after changing it.
   - **Settings → Deployment Protection:** Standard Protection. It leaves your real address open, which invited people and Claude need, and closes the others. Don't choose All Deployments.
4. **The daily job** is in `vercel.json` and needs no setting up. It clears away files that are no longer used, and keeps Supabase from pausing the project after a quiet week. Under Settings → Cron Jobs, run `/api/cron/daily` once by hand. The log must show 200. A 401 means that `CRON_SECRET` is missing, or was added after the last deployment.

## 5. Your account

On your laptop, copy `.env.example` to `.env.local` and fill it in with the same values, and with your own address as `INGEST_OWNER_EMAIL`. If there is an `.env.local` from the tests, move it away first. Then:

```
pnpm owner:create you@example.com
```

It asks for a password twice. Open the app's address and sign in.

**From now on this copy works on your real library.** The tests refuse to run with it, on purpose. `pnpm dev` doesn't, and would change real things.

## 6. The first series

Try a small one first: make a series in the app and add one short video. Then use the script for the rest: [Adding a folder of videos](ingest.md). Transcripts come after that: [Making transcripts](transcribe.md).

Storage and streaming share 25 credits. One is 1 GB stored, or 1 GB streamed in 30 days. Settings in the app shows how much is used.

## 7. Claude

In the app: Settings → Claude → Make a token. The page then shows what to paste where, for Claude on the web and for Claude Code. In Claude's dialog choose **API key** and send it as `Authorization: Bearer`. If the dialog has no such choice, choose No sign-in and add a request header `authorization` with the value `Bearer`, a space, and the token.

Then ask Claude for a quiz for an episode that has a transcript, and look for "Take the quiz" under the video.

Whoever has the token can read your notes. Revoke it in the same place.

## 8. Check what nobody could check before

These need the real address or a real phone, and were never tried. [docs/memory.md](../memory.md) has the whole list.

- [ ] On the phone: sign in, add the app to the home screen, watch across the end of an episode into the next, lock the screen while a recording plays.
- [ ] On the phone: write a note, save a frame, open a PDF.
- [ ] Download an episode, switch on airplane mode, watch it and write a note. The note must be there on the laptop afterwards.
- [ ] Invite a second address of your own, and open the link in another browser. Only that series may be there. Then remove it again.
- [ ] A day later: Vercel's log shows that the daily job ran by itself.
- [ ] With a Gemini key: transcribe one episode and compare the five lines it prints with the video. Ask something the series covers, and something it doesn't.

## Later

**A new version.** Before anything that brings new files in `supabase/migrations`, make a copy of the database. The free plan has no backups, and this needs Docker:

```
pnpm exec supabase db dump --remote -f ../schema.sql
pnpm exec supabase db dump --remote --data-only --use-copy -f ../data.sql
```

They hold your notes and people's addresses, so keep them out of the repository. Do the same now and then in any case. Videos aren't in them; keep the originals.

Then `pnpm exec supabase db push --remote` first, and merge into `main` after it, which deploys the app.

**Going back.** In Vercel: the project → Deployments → the one before → Instant Rollback. On the free plan only the one just before can be chosen. It takes seconds. After that, new merges don't go live by themselves until you promote one, so do that once it is mended. Variables go back too: a deployment keeps the ones it was built with.

The database doesn't go back with it. A migration is never undone, only mended by a new one. If data was lost, make a new Supabase project, load the copy into it, and give Vercel its keys.

**A forgotten password.** Nobody can set a new one in the app. You can, for yourself and for people you invited: Supabase → Authentication → Users → the person.

**A key that got out.** Make a new one where it came from, put it in Vercel and in `.env.local`, deploy again, and then delete the old one.

## If something is wrong

| What you see | What to do |
|---|---|
| Every page fails, and the log says "These environment values are missing or wrong" | Add the names it lists, for Production, and deploy again |
| "Couldn't reach Learn-a-little" when signing in | The address of Supabase is wrong, or the project is paused. Supabase's dashboard can start it again |
| Signing in works, but there is no "New series" | This account isn't the owner. Run `pnpm owner:create` with its address; its password stays the same |
| "This page didn't load", just after an update | The migrations weren't sent. Do `supabase db push --remote` |
| Videos don't play, or uploads fail | One of the three Cloudinary values is wrong, or the credits are used up |
| "PDF" materials don't open | Step 3, the setting for PDF files |
| A push to `main` doesn't deploy | Vercel says why under Deployments. It may not accept the author of the last commit; merge through a pull request |
| An invited person sees a page of Vercel asking to sign in | Step 4, Deployment Protection. Or the link was made on another address than the real one |
