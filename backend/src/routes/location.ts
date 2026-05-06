import { Router } from "express"

import {
  resolveLocationHandler,
  suggestLocationHandler,
} from "../controllers/locationController.js"

export const locationRouter = Router()

locationRouter.get("/suggest", suggestLocationHandler)
locationRouter.post("/resolve", resolveLocationHandler)
