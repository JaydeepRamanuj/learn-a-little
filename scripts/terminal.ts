/** Lines that stay, one line that changes, and Ctrl-C. */
export function terminal() {
  const stop = new AbortController()
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(name, () => {
      // A second time: at once.
      if (stop.signal.aborted) process.exit(130)
      // Stops ffmpeg and removes the temporary files before it returns. What was sent to Google is deleted after that,
      // and then the command ends with an error.
      stop.abort()
      console.error('\nStopped. Run the same command again to go on.')
    })
  const live = process.stdout.isTTY
  const wipe = () => void (live && process.stdout.write('\r\x1b[K'))
  return {
    signal: stop.signal,
    wipe,
    say: (line: string) => {
      wipe()
      console.log(line)
    },
    busy: (text: string) => {
      if (!live) return
      wipe()
      process.stdout.write(text.slice(0, process.stdout.columns - 1))
    },
  }
}
