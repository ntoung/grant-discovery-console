import { LlamaParseReader } from "llama-cloud-services"

import { env } from "../config/env.js"
import { logger } from "../services/logger.js"

type LlamaParseReaderOptions = ConstructorParameters<typeof LlamaParseReader>[0]

/**
 * Factory for LlamaCloud parsers — keep SDK construction out of routes/services.
 */
export function createLlamaParseReader(
  overrides?: Partial<LlamaParseReaderOptions>,
): LlamaParseReader {
  logger.debug("Creating LlamaParseReader client", {
    hasApiKey: env.llamaCloudApiKey !== "",
    hasOverrides: Boolean(overrides),
  })
  return new LlamaParseReader({
    apiKey: env.llamaCloudApiKey || undefined,
    resultType: "markdown",
    verbose: true,
    language: "en",
    ...overrides,
  })
}
