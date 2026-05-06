import type { Request, Response } from "express"

import { env } from "../config/env.js"
import { logger } from "../services/logger.js"

type LocationResolveResult = {
  ok: boolean
  provider: "google-maps" | "openstreetmap"
  query: string
  formattedAddress: string
  lat: number
  lng: number
}

type LocationSuggestion = {
  label: string
  provider: "google-maps" | "openstreetmap"
}

async function resolveWithGoogleMaps(query: string): Promise<LocationResolveResult> {
  const apiKey = env.googleMapsApiKey
  if (!apiKey) {
    throw new Error("GOOGLE_MAPS_API_KEY is not set")
  }

  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json")
  url.searchParams.set("address", query)
  url.searchParams.set("key", apiKey)

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Google Maps geocode failed with ${response.status}`)
  }

  const data = (await response.json()) as {
    status?: string
    results?: Array<{
      formatted_address?: string
      geometry?: { location?: { lat?: number; lng?: number } }
    }>
  }

  if (data.status !== "OK" || !data.results?.length) {
    throw new Error(`Google Maps geocode returned status: ${data.status ?? "UNKNOWN"}`)
  }

  const first = data.results[0]
  const lat = first.geometry?.location?.lat
  const lng = first.geometry?.location?.lng
  if (typeof lat !== "number" || typeof lng !== "number") {
    throw new Error("Google Maps geocode result missing coordinates")
  }

  return {
    ok: true,
    provider: "google-maps",
    query,
    formattedAddress: first.formatted_address ?? query,
    lat,
    lng,
  }
}

async function resolveWithOpenStreetMap(query: string): Promise<LocationResolveResult> {
  const url = new URL("https://nominatim.openstreetmap.org/search")
  url.searchParams.set("q", query)
  url.searchParams.set("format", "jsonv2")
  url.searchParams.set("limit", "1")

  const response = await fetch(url, {
    headers: { "User-Agent": "grant-discovery-console/0.1" },
  })
  if (!response.ok) {
    throw new Error(`OpenStreetMap geocode failed with ${response.status}`)
  }

  const data = (await response.json()) as Array<{
    display_name?: string
    lat?: string
    lon?: string
  }>
  if (!data.length) {
    throw new Error("No location match found")
  }

  const first = data[0]
  const lat = Number(first.lat)
  const lng = Number(first.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("OpenStreetMap geocode result missing coordinates")
  }

  return {
    ok: true,
    provider: "openstreetmap",
    query,
    formattedAddress: first.display_name ?? query,
    lat,
    lng,
  }
}

async function suggestWithGoogleMaps(query: string): Promise<LocationSuggestion[]> {
  const apiKey = env.googleMapsApiKey
  if (!apiKey) {
    throw new Error("GOOGLE_MAPS_API_KEY is not set")
  }

  const url = new URL("https://maps.googleapis.com/maps/api/place/autocomplete/json")
  url.searchParams.set("input", query)
  url.searchParams.set("key", apiKey)

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Google Places autocomplete failed with ${response.status}`)
  }

  const data = (await response.json()) as {
    status?: string
    predictions?: Array<{ description?: string }>
  }
  if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
    throw new Error(`Google Places autocomplete returned status: ${data.status ?? "UNKNOWN"}`)
  }

  return (data.predictions ?? [])
    .map((p) => p.description?.trim() ?? "")
    .filter((label) => label !== "")
    .slice(0, 5)
    .map((label) => ({ label, provider: "google-maps" as const }))
}

async function suggestWithOpenStreetMap(query: string): Promise<LocationSuggestion[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search")
  url.searchParams.set("q", query)
  url.searchParams.set("format", "jsonv2")
  url.searchParams.set("limit", "5")

  const response = await fetch(url, {
    headers: { "User-Agent": "grant-discovery-console/0.1" },
  })
  if (!response.ok) {
    throw new Error(`OpenStreetMap suggest failed with ${response.status}`)
  }

  const data = (await response.json()) as Array<{ display_name?: string }>
  return data
    .map((item) => item.display_name?.trim() ?? "")
    .filter((label) => label !== "")
    .map((label) => ({ label, provider: "openstreetmap" as const }))
}

export async function resolveLocationHandler(req: Request, res: Response) {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : ""
  if (!query) {
    res.status(400).json({ ok: false, error: "query is required" })
    return
  }

  logger.info("Location resolve requested", {
    requestId: res.locals.requestId,
    queryLength: query.length,
  })

  try {
    const result =
      env.googleMapsApiKey !== ""
        ? await resolveWithGoogleMaps(query)
        : await resolveWithOpenStreetMap(query)
    res.json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Location resolve failed"
    logger.warn("Location resolve failed", {
      requestId: res.locals.requestId,
      message,
    })
    res.status(502).json({ ok: false, error: message })
  }
}

export async function suggestLocationHandler(req: Request, res: Response) {
  const query = typeof req.query?.q === "string" ? req.query.q.trim() : ""
  if (query.length < 2) {
    res.json({ ok: true, suggestions: [] as LocationSuggestion[] })
    return
  }

  try {
    const suggestions =
      env.googleMapsApiKey !== ""
        ? await suggestWithGoogleMaps(query)
        : await suggestWithOpenStreetMap(query)
    res.json({ ok: true, suggestions })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Location suggest failed"
    logger.warn("Location suggest failed", {
      requestId: res.locals.requestId,
      message,
    })
    res.status(502).json({ ok: false, error: message, suggestions: [] })
  }
}
