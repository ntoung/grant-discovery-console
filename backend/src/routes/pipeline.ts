import { Router } from "express"

import { runPipelineHandler } from "../controllers/pipelineController.js"

export const pipelineRouter = Router()

pipelineRouter.post("/run", runPipelineHandler)
