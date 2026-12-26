// Runs the laptop script's work with small limits, for browser tests. They can't import server code themselves.
import { ingest, type IngestOptions } from '../../scripts/ingest/run'

const options = JSON.parse(process.argv[2]!) as Omit<IngestOptions, 'say'>
ingest({ ...options, say: () => {} }).then((rows) => console.log(JSON.stringify(rows)))
