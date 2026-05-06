import type { Request, Response } from "express"

import { uploadContextFile } from "../services/contextFileService.js"
import { logger } from "../services/logger.js"

type MulterFile = Express.Multer.File

export async function uploadContextFilesHandler(req: Request, res: Response) {
  const files = (req.files as MulterFile[] | undefined) ?? []
  const profileName =
    typeof req.body?.profileName === "string" ? req.body.profileName : undefined

  if (files.length === 0) {
    res.status(400).json({ ok: false, error: "No files provided" })
    return
  }

  const uploaded: Array<{
    originalName: string
    mimeType: string
    size: number
    gcsUri: string
    objectPath: string
    virusScan: string
  }> = []

  for (const file of files) {
    try {
      const result = await uploadContextFile({
        profileName,
        fileName: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
      })
      uploaded.push({
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        gcsUri: result.gcsUri,
        objectPath: result.objectPath,
        virusScan: result.scan.details,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed"
      logger.warn("Context file upload failed", {
        requestId: res.locals.requestId,
        originalName: file.originalname,
        message,
      })
      res.status(422).json({
        ok: false,
        error: `File "${file.originalname}" rejected: ${message}`,
        uploaded,
      })
      return
    }
  }

  res.json({
    ok: true,
    count: uploaded.length,
    files: uploaded,
  })
}
