---
paths:
  - "tests/**"
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "playwright.config.ts"
  - "vitest.config.ts"
---

# Tests

Follow `docs/testing.md`. In short: watch each test fail first; try to break in as a second person; fix the clock; wait for conditions, not time; make media with ffmpeg; never pass by skipping.

A test name says what a person gets: "resumes where the phone left off", not "calls saveProgress".
