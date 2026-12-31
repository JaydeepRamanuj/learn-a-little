# Adding a folder of videos from your laptop

For videos that are too large for the browser (over 100 MB), or for many at once. One command shrinks what is too large, splits what is still too large, uploads everything and adds it to a series.

## Once: set up the laptop

1. **ffmpeg.** It does the shrinking and splitting.

   | System | Install |
   |---|---|
   | macOS | `brew install ffmpeg` ([Homebrew](https://brew.sh)) |
   | Windows | `winget install Gyan.FFmpeg`, then open a new terminal |
   | Ubuntu, Debian | `sudo apt install ffmpeg` |
   | Fedora | `sudo dnf install ffmpeg-free`. If it reports `Unknown encoder 'libx264'`, use the full build from [RPM Fusion](https://rpmfusion.org) |

   `ffmpeg -version` and `ffprobe -version` must both answer.

2. **This project.** Install [Node](https://nodejs.org) 22 and [pnpm](https://pnpm.io/installation), get a copy of this repository, and run `pnpm install` in it.

3. **Your keys.** Copy `.env.example` to `.env.local` and fill in:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | From your Supabase project, under API keys |
   | `STORAGE_DRIVER` | `cloudinary` |
   | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | From your Cloudinary dashboard |
   | `INGEST_OWNER_EMAIL` | The email address of the account the videos are for: yours, or that of someone you run it for |

   These keys open everything. `.env.local` stays on your laptop: git ignores it, and nobody else should get a copy.

## Every time

Put the videos in a folder, then look at what would happen:

```
pnpm ingest ./downloads --series building-ai-agents --dry-run
```

Without `--dry-run` it does the work. `building-ai-agents` is the last part of the series' address in the app. Newer addresses end in four characters, like `building-ai-agents-k3f9`; the name without them finds the series too, unless two of yours start the same way. If the series isn't there yet, add `--create "Building AI agents"`: it gets an ending of its own, and the command prints the whole address.

- **Order:** by file name, with 2 before 10. The title is the file name without its number: `03 - What tools are.mp4` becomes "What tools are".
- **Taken:** mp4, webm, mov, m4a, mp3 and wav. Other files and folders inside the folder are left alone.
- **Time:** files up to 95 MB go as they are. Shrinking a larger one can take as long as watching a good part of it, so leave the laptop plugged in and awake.
- **Space:** the smaller copies go in the system's folder for temporary files while it works, and are removed afterwards. Your own files are never changed.

## If it stops

Run the same command again. It skips what is done and goes on with the first missing part. That also holds after Ctrl-C, a lost connection or a file that failed. Parts that waited more than a day are sent again.

It keeps notes in `.learn-a-little.json` in the folder. They hold no keys. Without them it recognises episodes by title and length.

An episode you deleted in the app is added again while its file is in the folder. Take the file out to prevent that.

| Message | What to do |
|---|---|
| It can't be read. It may be damaged, or not finished downloading | Download the file again |
| The connection was lost | Run the command again |
| Even parts of 30 seconds are over 95 MB | Make a smaller copy yourself, and use that |
