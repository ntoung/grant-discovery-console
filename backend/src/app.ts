import cors from "cors"
import express from "express"
import type { NextFunction, Request, Response } from "express"

import { env } from "./config/env.js"
import { requestLoggingMiddleware } from "./middleware/requestLogging.js"
import { registerRoutes } from "./routes/index.js"
import { logger } from "./services/logger.js"

export function createApp() {
  const app = express()
  app.use(requestLoggingMiddleware)
  app.use(
    cors({
      origin: env.frontendOrigin,
      credentials: true,
    }),
  )
  app.use(express.json())
  registerRoutes(app)
  app.use((req: Request, res: Response) => {
    logger.warn("Route not found", {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.originalUrl,
    })
    res.status(404).json({ error: "Not Found" })
  })
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const requestId = res.locals.requestId
      logger.error("Unhandled error", {
        requestId,
        error: err instanceof Error ? err.message : String(err),
      })
      res.status(500).json({ error: "Internal Server Error", requestId })
    },
  )
  return app
}
