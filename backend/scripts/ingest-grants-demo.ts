/**
 * CLI entry — thin wrapper around the ingestion **service**.
 * Run: npm run demo:ingest
 */
import { runGrantDocumentIngestionDemo } from "../src/services/ingestionService.js"

await runGrantDocumentIngestionDemo()
