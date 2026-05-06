import { Pinecone } from "@pinecone-database/pinecone"

import { env } from "../config/env.js"
import { logger } from "../services/logger.js"

/**
 * SDK wiring — **not** business logic.
 * Lazy singleton so importing this module does not throw before first use.
 */
let client: Pinecone | null = null

export function getPinecone(): Pinecone {
  if (!client) {
    logger.info("Initializing Pinecone client", {
      hasApiKey: env.pineconeApiKey !== "",
      hasControllerHost: env.pineconeControllerHostUrl !== "",
    })
    const apiKey = env.pineconeApiKey || "pclocal"
    client =
      env.pineconeControllerHostUrl !== ""
        ? new Pinecone({
            apiKey,
            controllerHostUrl: env.pineconeControllerHostUrl,
          })
        : new Pinecone({ apiKey })
  } else {
    logger.debug("Reusing existing Pinecone client")
  }
  return client
}
