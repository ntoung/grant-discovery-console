import { Router } from "express"
import multer from "multer"

import { uploadContextFilesHandler } from "../controllers/contextFileController.js"

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 10,
  },
})

export const contextFilesRouter = Router()

contextFilesRouter.post("/upload", upload.array("files"), uploadContextFilesHandler)
