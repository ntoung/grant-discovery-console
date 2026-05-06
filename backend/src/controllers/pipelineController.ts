import type { Request, Response } from "express"

import { runPipeline, type PipelineStageKey } from "../services/pipelineService.js"
import { logger } from "../services/logger.js"

export async function runPipelineHandler(req: Request, res: Response) {
  const mission = typeof req.body?.mission === "string" ? req.body.mission : ""
  const keywords =
    typeof req.body?.keywords === "string" ? req.body.keywords : ""
  const location =
    typeof req.body?.location === "string" ? req.body.location.trim() : ""
  const pageRaw =
    typeof req.body?.page === "number"
      ? req.body.page
      : Number(req.body?.page)
  const page =
    Number.isFinite(pageRaw) && pageRaw > 0
      ? Math.floor(pageRaw)
      : 1
  const rowsPerPageRaw =
    typeof req.body?.rowsPerPage === "number"
      ? req.body.rowsPerPage
      : Number(req.body?.rowsPerPage)
  const rowsPerPage =
    Number.isFinite(rowsPerPageRaw) && rowsPerPageRaw > 0
      ? Math.min(50, Math.floor(rowsPerPageRaw))
      : 10
  const approvedStagesRaw: unknown[] = Array.isArray(req.body?.approvedStages)
    ? (req.body.approvedStages as unknown[])
    : []
  const approvedStages = approvedStagesRaw.filter(
    (value): value is PipelineStageKey =>
      value === "scout" ||
      value === "auditor" ||
      value === "strategist" ||
      value === "wordsmith",
  )

  logger.info("Pipeline run requested", {
    requestId: res.locals.requestId,
    missionLength: mission.length,
    keywordsLength: keywords.length,
    hasLocation: location !== "",
    page,
    rowsPerPage,
    approvedStages,
  })

  const body = await runPipeline({
    mission,
    keywords,
    location: location || undefined,
    page,
    rowsPerPage,
    approvedStages,
  })
  logger.info("Pipeline run completed", {
    requestId: res.locals.requestId,
    nextStageKey: body.nextStageKey,
    isComplete: body.isComplete,
  })
  res.json(body)
}
