import { Router } from "express"

import { healthCheckHandler } from "../controllers/healthController.js"

export const healthRouter = Router()

healthRouter.get("/", healthCheckHandler)
