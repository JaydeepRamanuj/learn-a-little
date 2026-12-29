---
paths:
  - "src/app/**/*.tsx"
  - "src/components/**/*.tsx"
  - "src/app/globals.css"
---

# Screens and components

- Look at the matching screen in `docs/design/mockup.html` first. Follow its layout and wording; build with shadcn.
- Colours, radii and shadows come from theme tokens. No raw hex in components. Amber (`--mark`) means "unclear" and nothing else.
- Every screen works at 390 px and 1280 px, in light and dark.
- Touch targets are at least 44 px. Everything works by keyboard, with visible focus. Icon-only buttons have an `aria-label`.
- Each screen handles: loading, empty, error, and very long titles. An empty state says what to do next.
- Wording is plain and short: "This episode didn't load", not "An error occurred". Say what happened and what to do.
- Don't show a control for a feature that isn't built.
- Server Components by default. `'use client'` goes as low in the tree as it can.
- Respect `prefers-reduced-motion`.
- Before calling a screen done, use the `verify-ui` skill.
