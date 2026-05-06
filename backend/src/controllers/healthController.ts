import type { Request, Response } from "express"
import { getPinecone } from "../clients/pineconeClient.js"
import { createLlamaParseReader } from "../clients/llamaCloud.js"
import { logger } from "../services/logger.js"
import { env } from "../config/env.js"

async function withTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  return await Promise.race([
    task,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs),
    ),
  ])
}

export async function healthCheckHandler(_req: Request, res: Response) {
  logger.info("Health check requested", { requestId: res.locals.requestId })

  let pineconeOk = false
  let pineconeMessage = "not checked"
  try {
    if (env.pineconeApiKey === "") {
      pineconeMessage = "PINECONE_API_KEY not set"
    } else {
      const pinecone = getPinecone()
      await withTimeout(pinecone.listIndexes(), 3000)
      pineconeOk = true
      pineconeMessage = "reachable"
    }
  } catch (error) {
    pineconeMessage =
      error instanceof Error ? error.message : "Unknown Pinecone health error"
  }

  let llamaIndexOk = false
  let llamaIndexMessage = "not checked"
  try {
    createLlamaParseReader()
    llamaIndexOk = true
    llamaIndexMessage =
      env.llamaCloudApiKey === ""
        ? "llamaindex available (LLAMA_CLOUD_API_KEY missing)"
        : "available"
  } catch (error) {
    llamaIndexMessage =
      error instanceof Error ? error.message : "Unknown LlamaIndex health error"
  }

  const ok = pineconeOk && llamaIndexOk
  res.json({
    ok,
    service: "grant-backend",
    dependencies: {
      pinecone: { ok: pineconeOk, message: pineconeMessage },
      llamaindex: { ok: llamaIndexOk, message: llamaIndexMessage },
    },
  })
}
