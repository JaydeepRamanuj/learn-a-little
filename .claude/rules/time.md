---
paths:
  - "src/lib/timeline/**"
  - "src/lib/review/**"
  - "src/lib/capture/**"
  - "src/components/player/**"
  - "src/components/capture/**"
---

# Time

- Episode seconds everywhere. A part's own seconds exist only inside `src/lib/timeline` and `PlayerController`.
- A time exactly on a join belongs to the later part.
- Real part durations come from `ffprobe` or the provider, never from the length asked for.
- `src/lib/timeline` and `src/lib/review` are pure: no clock, no network. "Today" and "now" are passed in.
- Calendar days use the person's time zone from `user_settings`, never the server's.
- Every change here comes with tests on both sides of the boundary it touches.
