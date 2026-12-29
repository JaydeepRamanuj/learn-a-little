---
paths:
  - "src/lib/storage/**"
  - "src/app/api/uploads/**"
  - "src/app/api/dev-storage/**"
  - "scripts/ingest/**"
  - "tests/live/**"
---

# Storage

- The rest of the app sees only `StorageDriver`. A `StorageId` is opaque outside this folder.
- `type: 'authenticated'` on every upload. Signed URLs, original files, no transformations.
- Signed URLs don't expire. Sign only after reading the row as the signed-in person. Never log or store a signed URL.
- The browser's word is not trusted: type and size are checked when the ticket is made, and again with the provider before saving.
- A ticket creates a pending row in `storage_deletions`; saving claims it in a trigger, and is refused if the row isn't there or belongs to someone else. No path may leave a file that nothing knows about.
- `remove` treats "not found" as done.
- Both drivers pass the same contract tests. A change to one is a change to both.
- The local driver must be impossible to reach in a deployment.
- Live tests: small files, the `learn-a-little-test` folder, cleaned up in `finally`.
