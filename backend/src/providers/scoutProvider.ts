import { env } from "../config/env.js"
import { logger } from "../services/logger.js"

export type ScoutOpportunity = {
  title: string
  url: string
  source: "exa" | "grants.gov"
  snippet?: string
  agency?: string
  opportunityNumber?: string
  openDate?: string
  closeDate?: string
}

export type ScoutTrace = {
  provider: "exa" | "grants.gov"
  ok: boolean
  elapsedMs: number
  resultCount: number
  warning?: string
}

export type ScoutSearchResult = {
  opportunities: ScoutOpportunity[]
  warnings: string[]
  trace: ScoutTrace[]
  pagination: {
    page: number
    rowsPerPage: number
    total: number
    totalPages: number
  }
}

const GRANTS_SEARCH_URL = "https://api.grants.gov/v1/api/search2"
const EXA_WEBSETS_BASE_URL = "https://api.exa.ai/websets/v0"

function normalizeUrl(raw: string): string {
  try {
    const parsed = new URL(raw.trim())
    parsed.hash = ""
    const kept = new URLSearchParams()
    parsed.searchParams.forEach((value, key) => {
      if (!key.toLowerCase().startsWith("utm_")) {
        kept.append(key, value)
      }
    })
    parsed.search = kept.toString() ? `?${kept.toString()}` : ""
    parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/"
    return parsed.toString()
  } catch {
    return raw.trim()
  }
}

async function queryExa(
  keyword: string,
  page: number,
  rowsPerPage: number,
): Promise<ScoutOpportunity[]> {
  if (env.exaApiKey === "") {
    throw new Error("EXA_API_KEY is not set")
  }

  // Websets are async: create -> wait until idle -> page through items.
  const targetCount = Math.max(1, Math.min(200, page * rowsPerPage))
  const createResponse = await fetch(`${EXA_WEBSETS_BASE_URL}/websets/`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "Content-Type": "application/json",
      "x-api-key": env.exaApiKey,
    },
    body: JSON.stringify({
      search: {
        query: keyword,
        count: targetCount,
      },
    }),
  })

  if (!createResponse.ok) {
    throw new Error(`Exa webset create failed with ${createResponse.status}`)
  }

  const webset = (await createResponse.json()) as {
    id?: string
    status?: string
  }
  const websetId = webset.id
  if (!websetId) {
    throw new Error("Exa webset create response missing id")
  }

  let status = webset.status ?? "running"
  const maxWaitMs = 60_000
  const startedAt = Date.now()
  while (status !== "idle") {
    if (Date.now() - startedAt > maxWaitMs) {
      throw new Error("Exa webset timed out waiting for idle state")
    }
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const statusResponse = await fetch(`${EXA_WEBSETS_BASE_URL}/websets/${websetId}`, {
      headers: {
        accept: "application/json",
        "x-api-key": env.exaApiKey,
      },
    })
    if (!statusResponse.ok) {
      throw new Error(`Exa webset status failed with ${statusResponse.status}`)
    }
    const statusBody = (await statusResponse.json()) as { status?: string }
    status = statusBody.status ?? "running"
  }

  let cursor: string | undefined
  let currentPage = 1
  let items: Array<{
    properties?: {
      url?: string
      description?: string
      company?: { name?: string }
      article?: { author?: string }
      researchPaper?: { author?: string }
      person?: { name?: string }
      custom?: { author?: string }
    }
  }> = []
  while (currentPage <= page) {
    const itemsUrl = new URL(`${EXA_WEBSETS_BASE_URL}/websets/${websetId}/items`)
    itemsUrl.searchParams.set("limit", String(rowsPerPage))
    if (cursor) {
      itemsUrl.searchParams.set("cursor", cursor)
    }
    const itemsResponse = await fetch(itemsUrl, {
      headers: {
        accept: "application/json",
        "x-api-key": env.exaApiKey,
      },
    })
    if (!itemsResponse.ok) {
      throw new Error(`Exa webset items failed with ${itemsResponse.status}`)
    }
    const itemsBody = (await itemsResponse.json()) as {
      data?: typeof items
      hasMore?: boolean
      nextCursor?: string | null
    }
    items = itemsBody.data ?? []
    if (currentPage === page) break
    if (!itemsBody.hasMore || !itemsBody.nextCursor) {
      items = []
      break
    }
    cursor = itemsBody.nextCursor
    currentPage += 1
  }

  const mapped: ScoutOpportunity[] = []
  for (const item of items) {
    const properties = item.properties ?? {}
    const url = properties.url
    if (!url) {
      continue
    }
    const title =
      properties.company?.name ??
      properties.person?.name ??
      properties.description ??
      "Exa result"
    mapped.push({
      title: title.trim(),
      url: normalizeUrl(url),
      source: "exa",
      snippet: properties.description?.slice(0, 260),
    })
  }
  return mapped
}

async function queryGrantsGov(
  keyword: string,
  maxResults: number,
): Promise<ScoutOpportunity[]> {
  const response = await fetch(GRANTS_SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      rows: maxResults,
      keyword,
      oppStatuses: "forecasted|posted",
      agencies: "",
      eligibilities: "",
      aln: "",
      fundingCategories: "",
    }),
  })

  if (!response.ok) {
    throw new Error(`Grants.gov request failed with ${response.status}`)
  }

  const data = (await response.json()) as {
    data?: {
      oppHits?: Array<{
        id?: string
        number?: string
        title?: string
        agencyName?: string
        openDate?: string
        closeDate?: string
      }>
    }
  }
  const hits = data.data?.oppHits ?? []
  return hits.map((hit) => {
    const number = hit.number ?? hit.id ?? "unknown"
    return {
      title: hit.title?.trim() || `Grant opportunity ${number}`,
      url: normalizeUrl(`https://www.grants.gov/search-results-detail/${number}`),
      source: "grants.gov" as const,
      agency: hit.agencyName,
      opportunityNumber: hit.number,
      openDate: hit.openDate,
      closeDate: hit.closeDate,
    }
  })
}

export async function searchScoutOpportunities(input: {
  keywords: string
  page: number
  rowsPerPage: number
}): Promise<ScoutSearchResult> {
  const keyword = input.keywords.trim()
  const page = Math.max(1, Math.floor(input.page))
  const rowsPerPage = Math.max(1, Math.min(50, Math.floor(input.rowsPerPage)))
  const providerFetchSize = Math.min(100, page * rowsPerPage)

  const trace: ScoutTrace[] = []
  const warnings: string[] = []
  const all: ScoutOpportunity[] = []

  const providers: Array<{
    name: "exa" | "grants.gov"
    run: () => Promise<ScoutOpportunity[]>
  }> = [
    { name: "exa", run: () => queryExa(keyword, page, rowsPerPage) },
    { name: "grants.gov", run: () => queryGrantsGov(keyword, providerFetchSize) },
  ]

  for (const provider of providers) {
    const started = Date.now()
    try {
      const opportunities = await provider.run()
      trace.push({
        provider: provider.name,
        ok: true,
        elapsedMs: Date.now() - started,
        resultCount: opportunities.length,
      })
      all.push(...opportunities)
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown provider error"
      const warning = `${provider.name} failed: ${message}`
      warnings.push(warning)
      trace.push({
        provider: provider.name,
        ok: false,
        elapsedMs: Date.now() - started,
        resultCount: 0,
        warning,
      })
      logger.warn("Scout provider failed", {
        provider: provider.name,
        warning,
      })
    }
  }

  const deduped = new Map<string, ScoutOpportunity>()
  for (const opportunity of all) {
    const key = normalizeUrl(opportunity.url)
    if (!deduped.has(key)) {
      deduped.set(key, { ...opportunity, url: key })
    }
  }

  const dedupedValues = Array.from(deduped.values())
  const total = dedupedValues.length
  const totalPages = Math.max(1, Math.ceil(total / rowsPerPage))
  const start = (page - 1) * rowsPerPage
  const opportunities = dedupedValues.slice(start, start + rowsPerPage)

  return {
    opportunities,
    warnings,
    trace,
    pagination: {
      page,
      rowsPerPage,
      total,
      totalPages,
    },
  }
}
