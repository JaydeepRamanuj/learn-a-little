---
name: verify-ui
description: Use before calling any screen or component in this project done. Opens it in a real browser at phone and laptop size, in light and dark, and compares it with the mockup.
---

# Check a screen

1. Run the app with the local storage driver and the seeded people.
2. With Playwright (already installed; don't install a browser), take screenshots at 390 × 844 and 1280 × 900, light and dark. Save them in the scratchpad, not the repository.
3. **Look at them.** Open the same screen of `docs/design/mockup.html` at the same size and compare: spacing, hierarchy, wording, what is missing.
4. Check these states: empty, loading, error, one item, many items, a 120-character title, a Devanagari title.
5. Use it without a mouse: reach everything with Tab, see the focus, close dialogs with Escape, and have focus return to where it was.
6. Check that the console has no errors and that nothing scrolls sideways on the phone size.
7. For the player and timeline: drag, tap and use the arrow keys.

Fix what you find, then look again. In the handoff, say which screens were checked.
