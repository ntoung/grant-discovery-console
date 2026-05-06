import { VectorStoreIndex } from "llamaindex"
import { SimpleDirectoryReader } from "@llamaindex/readers/directory"

import { createLlamaParseReader } from "../clients/llamaCloud.js"
import { logger } from "./logger.js"

const DEFAULT_GRANT_DIR = "./data/grant_applications"

/**
 * Domain orchestration for LlamaIndex + LlamaParse — **not** HTTP.
 * Call from routes, workers, or CLI scripts.
 */
export async function runGrantDocumentIngestionDemo(options?: {
  directoryPath?: string
  query?: string
}) {
  const directoryPath = options?.directoryPath ?? DEFAULT_GRANT_DIR
  const query =
    options?.query ??
    "What are the eligibility requirements for the 2026 Community Grant?"

  const parser = createLlamaParseReader()
  const reader = new SimpleDirectoryReader()
  const fileExtractor = { ".pdf": parser }

  logger.info("Starting OCR and ingestion", { directoryPath })

  const documents = await reader.loadData({
    directoryPath,
    fileExtToReader: fileExtractor,
  })
  logger.info("Documents loaded for ingestion", { count: documents.length })

  const index = await VectorStoreIndex.fromDocuments(documents)
  const queryEngine = index.asQueryEngine()
  const response = await queryEngine.query({ query })

  logger.info("Ingestion demo query completed", {
    query,
    responsePreview: response.toString().slice(0, 200),
  })
}
