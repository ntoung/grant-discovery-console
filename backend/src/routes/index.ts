import type { Express } from "express"

import { healthRouter } from "./health.js"
import { locationRouter } from "./location.js"
import { pipelineRouter } from "./pipeline.js"
import { contextFilesRouter } from "./contextFiles.js"
import { logger } from "../services/logger.js"

export function registerRoutes(app: Express) {
  logger.info("Registering routes")
  app.use("/api/health", healthRouter)
  app.use("/api/location", locationRouter)
  app.use("/api/context-files", contextFilesRouter)
  app.use("/api/pipeline", pipelineRouter)
}
