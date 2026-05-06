import { logger } from "./logger.js"
import { searchScoutOpportunities } from "../providers/scoutProvider.js"

export type PipelineInput = {
  mission: string
  keywords: string
  location?: string
  page: number
  rowsPerPage: number
  approvedStages: PipelineStageKey[]
}

export type PipelineStageKey = "scout" | "auditor" | "strategist" | "wordsmith"

export type PipelineStageResult = {
  key: PipelineStageKey
  title: string
  payload: Record<string, unknown>
  awaitingApproval: boolean
}

export type PipelineRunResult = {
  stages: PipelineStageResult[]
  nextStageKey: PipelineStageKey | null
  isComplete: boolean
}

const STAGE_ORDER: PipelineStageKey[] = [
  "scout",
  "auditor",
  "strategist",
  "wordsmith",
]

type StageContext = {
  mission: string
  keywords: string
  location?: string
  page: number
  rowsPerPage: number
  scout?: Record<string, unknown>
  auditor?: Record<string, unknown>
  strategist?: Record<string, unknown>
  wordsmith?: Record<string, unknown>
}

function extractMissionKeywords(mission: string): string[] {
  const stopwords = new Set([
    "and",
    "the",
    "for",
    "with",
    "that",
    "this",
    "from",
    "into",
    "your",
    "our",
    "are",
    "you",
    "their",
    "them",
    "have",
    "has",
    "was",
    "were",
    "will",
    "shall",
    "into",
    "across",
    "through",
  ])
  const words = mission
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 3 && !stopwords.has(word))

  const counts = new Map<string, number>()
  for (const word of words) {
    counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word]) => word)
}

async function runScout(ctx: StageContext): Promise<Record<string, unknown>> {
  const userTerms = ctx.keywords
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
  const missionTerms = extractMissionKeywords(ctx.mission)
  const locationTerms = ctx.location ? [ctx.location] : []

  const terms = Array.from(
    new Set([...userTerms, ...missionTerms, ...locationTerms]),
  ).slice(0, 12)
  const scopedKeywords = terms.join(", ")

  const search = await searchScoutOpportunities({
    keywords: scopedKeywords,
    page: ctx.page,
    rowsPerPage: ctx.rowsPerPage,
  })
  return {
    terms,
    location: ctx.location ?? "",
    opportunities: search.opportunities,
    count: search.opportunities.length,
    warnings: search.warnings,
    trace: search.trace,
    pagination: search.pagination,
    refinement: {
      userTerms,
      missionTerms,
      locationTerms,
      finalTerms: terms,
    },
  }
}

function runAuditor(ctx: StageContext): Record<string, unknown> {
  const opportunities = Array.isArray(ctx.scout?.opportunities)
    ? ctx.scout?.opportunities
    : []
  const hasOpportunities = opportunities.length > 0
  const scoutWarnings = Array.isArray(ctx.scout?.warnings) ? ctx.scout?.warnings : []
  const checks = [
    {
      rule: "Scout returned at least one opportunity",
      pass: hasOpportunities,
      detail: hasOpportunities
        ? `${opportunities.length} opportunities returned`
        : "No opportunities returned",
    },
    {
      rule: "Scout did not hard-fail all providers",
      pass: scoutWarnings.length < 2,
      detail:
        scoutWarnings.length === 0
          ? "No provider warnings"
          : `${scoutWarnings.length} provider warning(s)`,
    },
  ]
  const passCount = checks.filter((c) => c.pass).length
  const score = Math.round((passCount / checks.length) * 100)
  return {
    checks,
    passCount,
    score,
    confirmed: score >= 50,
    note: "Auditor is currently a confirmation gate over Scout outputs.",
  }
}

function runStrategist(ctx: StageContext): Record<string, unknown> {
  const score = Number(ctx.auditor?.score ?? 0)
  const positioning =
    score >= 67
      ? "Lead with measurable outcomes and local partnership credibility."
      : "Refine eligibility alignment before narrative polish."
  return {
    positioning,
    tone: "Evidence-led, specific, mission-aligned",
    priorities: ["Impact metrics", "Target population clarity", "Budget realism"],
  }
}

function runWordsmith(ctx: StageContext): Record<string, unknown> {
  return {
    draftPreview: `Our organization advances ${ctx.mission.slice(0, 120)}...`,
    openingHook: "This proposal funds practical outcomes for underserved communities.",
    callToAction: "Approve for human editing and submission queue.",
  }
}

export async function runPipeline(
  input: PipelineInput,
): Promise<PipelineRunResult> {
  logger.debug("Running staged HITL pipeline", {
    missionLength: input.mission.length,
    keywordsLength: input.keywords.length,
    hasLocation: Boolean(input.location),
    page: input.page,
    rowsPerPage: input.rowsPerPage,
    approvedStages: input.approvedStages,
  })

  const approved = new Set<PipelineStageKey>(input.approvedStages)
  const stages: PipelineStageResult[] = []
  const context: StageContext = {
    mission: input.mission,
    keywords: input.keywords,
    location: input.location,
    page: input.page,
    rowsPerPage: input.rowsPerPage,
  }

  for (const key of STAGE_ORDER) {
    let payload: Record<string, unknown>
    if (key === "scout") payload = await runScout(context)
    else if (key === "auditor") payload = runAuditor(context)
    else if (key === "strategist") payload = runStrategist(context)
    else payload = runWordsmith(context)

    context[key] = payload

    const awaitingApproval = !approved.has(key)
    stages.push({
      key,
      title: key[0].toUpperCase() + key.slice(1),
      payload,
      awaitingApproval,
    })

    if (awaitingApproval) {
      return { stages, nextStageKey: key, isComplete: false }
    }
  }

  return { stages, nextStageKey: null, isComplete: true }
}
