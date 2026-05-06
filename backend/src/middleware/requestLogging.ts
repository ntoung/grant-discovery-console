import type { NextFunction, Request, Response } from "express"
import { randomUUID } from "node:crypto"

import { logger } from "../services/logger.js"

function getOrCreateRequestId(req: Request): string {
  const existing = req.header("x-request-id")
  if (existing && existing.trim() !== "") {
    return existing
  }
  return randomUUID()
}

export function requestLoggingMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const requestId = getOrCreateRequestId(req)
  const startedAt = Date.now()

  res.setHeader("x-request-id", requestId)
  res.locals.requestId = requestId

  logger.info("Request started", {
    requestId,
    method: req.method,
    path: req.originalUrl,
    ip: req.ip,
  })

  res.on("finish", () => {
    logger.info("Request finished", {
      requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    })
  })

  next()
}
