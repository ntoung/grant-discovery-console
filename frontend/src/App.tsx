import { useEffect, useMemo, useState } from "react"
import {
  CheckCircle2,
  Compass,
  Database,
  FileSearch,
  Loader2,
  PenLine,
  ShieldCheck,
  Sparkles,
} from "lucide-react"

import { getApiBaseUrl } from "@/lib/api"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { useProfileStore } from "@/store/useProfileStore"

type AgentStatus = "idle" | "running" | "done"
type StageKey = "scout" | "auditor" | "strategist" | "wordsmith"
type PipelineStage = {
  key: StageKey
  title: string
  payload: Record<string, unknown>
  awaitingApproval: boolean
}
type ScoutOpportunity = {
  title?: string
  url?: string
  source?: string
  agency?: string
  openDate?: string
  closeDate?: string
}
type ScoutPagination = {
  page: number
  rowsPerPage: number
  total: number
  totalPages: number
}

const agents = [
  {
    key: "scout",
    name: "Scout",
    icon: Compass,
    summary: "Search & APIs",
    detail:
      "Surfaces RFPs from the open web, Grants.gov-style feeds, and curated directories.",
    tools: "Web search · Grants feeds · opportunity URLs",
  },
  {
    key: "auditor",
    name: "Auditor",
    icon: ShieldCheck,
    summary: "Truth Files (RAG)",
    detail:
      "Scores eligibility against embedded org docs: mission, 501(c)(3), programs, impact.",
    tools: "LlamaIndex ingestion · Pinecone vectors · citations",
  },
  {
    key: "strategist",
    name: "Strategist",
    icon: Sparkles,
    summary: "Funder voice",
    detail:
      "Maps tone and priorities from public materials—annual reports, awardees, leadership pages.",
    tools: "Targeted web research · stored source URLs",
  },
  {
    key: "wordsmith",
    name: "Wordsmith",
    icon: PenLine,
    summary: "Draft + queue",
    detail:
      "Writes human textured drafts with quotes from Truth Files; never auto-sends.",
    tools: "LLM draft · Slack / Sheet queue (HITL)",
  },
] as const

const stageIconMap: Record<StageKey, typeof Compass> = {
  scout: Compass,
  auditor: ShieldCheck,
  strategist: Sparkles,
  wordsmith: PenLine,
}
const stageOrder: StageKey[] = ["scout", "auditor", "strategist", "wordsmith"]

function statusBadge(status: AgentStatus) {
  switch (status) {
    case "running":
      return (
        <Badge variant="secondary" className="animate-pulse">
          Running
        </Badge>
      )
    case "done":
      return <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">Ready</Badge>
    default:
      return <Badge variant="outline">Idle</Badge>
  }
}

export default function App() {
  const mission = useProfileStore((state) => state.mission)
  const keywords = useProfileStore((state) => state.keywords)
  const location = useProfileStore((state) => state.location)
  const maxResults = useProfileStore((state) => state.maxResults)
  const profiles = useProfileStore((state) => state.profiles)
  const activeProfileId = useProfileStore((state) => state.activeProfileId)
  const setMission = useProfileStore((state) => state.setMission)
  const setKeywords = useProfileStore((state) => state.setKeywords)
  const setLocation = useProfileStore((state) => state.setLocation)
  const setMaxResults = useProfileStore((state) => state.setMaxResults)
  const saveProfile = useProfileStore((state) => state.saveProfile)
  const loadProfile = useProfileStore((state) => state.loadProfile)
  const deleteProfile = useProfileStore((state) => state.deleteProfile)

  const [profileName, setProfileName] = useState("")
  const [profileStatus, setProfileStatus] = useState<string | null>(null)
  const [contextFiles, setContextFiles] = useState<File[]>([])
  const [uploadingContextFiles, setUploadingContextFiles] = useState(false)
  const [contextUploadStatus, setContextUploadStatus] = useState<string | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [locationSuggestions, setLocationSuggestions] = useState<
    Array<{ label: string; provider: string }>
  >([])
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false)
  const [approvedStages, setApprovedStages] = useState<StageKey[]>([])
  const [pipelineStages, setPipelineStages] = useState<PipelineStage[]>([])
  const [nextStageKey, setNextStageKey] = useState<StageKey | null>(null)
  const [runComplete, setRunComplete] = useState(false)
  const [apiOk, setApiOk] = useState<boolean | null>(null)
  const [pineconeOk, setPineconeOk] = useState<boolean | null>(null)
  const [llamaIndexOk, setLlamaIndexOk] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeMainTab, setActiveMainTab] = useState("workspace")
  const [resultsPage, setResultsPage] = useState(1)

  useEffect(() => {
    const base = getApiBaseUrl()
    if (!base) {
      setApiOk(false)
      setPineconeOk(false)
      setLlamaIndexOk(false)
      return
    }
    fetch(`${base}/api/health`)
      .then(async (r) => {
        if (!r.ok) {
          setApiOk(false)
          setPineconeOk(false)
          setLlamaIndexOk(false)
          return
        }
        const data = (await r.json()) as {
          ok: boolean
          dependencies?: {
            pinecone?: { ok: boolean }
            llamaindex?: { ok: boolean }
          }
        }
        setApiOk(data.ok)
        setPineconeOk(data.dependencies?.pinecone?.ok ?? false)
        setLlamaIndexOk(data.dependencies?.llamaindex?.ok ?? false)
      })
      .catch(() => {
        setApiOk(false)
        setPineconeOk(false)
        setLlamaIndexOk(false)
      })
  }, [])

  useEffect(() => {
    const base = getApiBaseUrl()
    const query = location.trim()
    if (!base || query.length < 2) {
      setLocationSuggestions([])
      return
    }

    const timer = setTimeout(() => {
      fetch(`${base}/api/location/suggest?q=${encodeURIComponent(query)}`)
        .then(async (r) => {
          if (!r.ok) return
          const data = (await r.json()) as {
            ok: boolean
            suggestions?: Array<{ label: string; provider: string }>
          }
          if (data.ok) {
            setLocationSuggestions(data.suggestions ?? [])
          }
        })
        .catch(() => {
          setLocationSuggestions([])
        })
    }, 300)

    return () => clearTimeout(timer)
  }, [location])

  async function runPipeline(approved: StageKey[], pageOverride?: number) {
    const base = getApiBaseUrl()
    const page = pageOverride ?? resultsPage
    setLoading(true)
    setError(null)
    try {
      if (!base) {
        throw new Error(
          "VITE_API_URL is not set. Add it to frontend/.env.development.",
        )
      }
      const res = await fetch(`${base}/api/pipeline/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mission,
          keywords,
          location,
          page,
          rowsPerPage: maxResults,
          approvedStages: approved,
        }),
      })
      if (!res.ok) {
        throw new Error(await res.text())
      }
      const data = (await res.json()) as {
        stages: PipelineStage[]
        nextStageKey: StageKey | null
        isComplete: boolean
      }
      setPipelineStages(data.stages)
      setNextStageKey(data.nextStageKey)
      setRunComplete(data.isComplete)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed")
      setPipelineStages([])
      setNextStageKey(null)
      setRunComplete(false)
    } finally {
      setLoading(false)
    }
  }

  function onSaveProfile() {
    const targetName = profileName.trim() || activeProfile?.name || ""
    const result = saveProfile(targetName)
    if (!result.ok) {
      setProfileStatus(result.error ?? "Failed to save profile.")
      return
    }
    setProfileStatus("Profile saved.")
    setProfileName(targetName)
  }

  async function resolveLocation(queryOverride?: string) {
    const query = (queryOverride ?? location).trim()
    if (!query) {
      setLocationError("Enter a location first.")
      return
    }

    const base = getApiBaseUrl()
    if (!base) {
      setLocationError("VITE_API_URL is not set. Add it to frontend/.env.development.")
      return
    }

    setLocationError(null)
    try {
      const res = await fetch(`${base}/api/location/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      })
      if (!res.ok) {
        throw new Error(await res.text())
      }
      const data = (await res.json()) as {
        ok: boolean
        formattedAddress?: string
        provider?: string
      }
      if (!data.ok || !data.formattedAddress) {
        throw new Error("Could not resolve location")
      }
    } catch (e) {
      setLocationError(e instanceof Error ? e.message : "Location resolve failed")
    }
  }

  function startPipeline(pageOverride = 1) {
    setResultsPage(pageOverride)
    setApprovedStages([])
    void runPipeline([], pageOverride)
  }

  function runGrantSearch() {
    setActiveMainTab("workspace")
    startPipeline(1)
    setTimeout(() => {
      const section = document.getElementById("grant-search-results")
      section?.scrollIntoView({ behavior: "smooth", block: "start" })
    }, 120)
  }

  async function uploadContextFiles(
    filesArg?: File[],
    profileNameForUpload?: string,
  ) {
    const files = filesArg ?? contextFiles
    if (files.length === 0) {
      setContextUploadStatus("Select files first.")
      return
    }
    const base = getApiBaseUrl()
    if (!base) {
      setContextUploadStatus("VITE_API_URL is not set. Add it to frontend/.env.development.")
      return
    }

    const profileField =
      profileNameForUpload?.trim() ||
      activeProfile?.name ||
      profileName.trim() ||
      "unsaved-profile"

    const formData = new FormData()
    for (const file of files) {
      formData.append("files", file)
    }
    formData.append("profileName", profileField)

    setUploadingContextFiles(true)
    setContextUploadStatus(null)
    try {
      const res = await fetch(`${base}/api/context-files/upload`, {
        method: "POST",
        body: formData,
      })
      const data = (await res.json()) as {
        ok: boolean
        count?: number
        error?: string
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Upload failed")
      }
      setContextUploadStatus(`Uploaded ${data.count ?? files.length} file(s) to storage.`)
    } catch (e) {
      setContextUploadStatus(e instanceof Error ? e.message : "Upload failed")
    } finally {
      setUploadingContextFiles(false)
    }
  }

  /** Saves profile to local store (same rules as “Save this profile”) and returns the name for GCS upload. */
  function persistProfileForBackendUpload(): string | null {
    const { profiles, activeProfileId, saveProfile } = useProfileStore.getState()
    const active = profiles.find((p) => p.id === activeProfileId) ?? null
    const targetName = profileName.trim() || active?.name || ""
    const result = saveProfile(targetName)
    if (!result.ok) {
      setProfileStatus(result.error ?? "Failed to save profile.")
      setContextUploadStatus(
        result.error ?? "Enter a profile name (or load one) before uploading.",
      )
      return null
    }
    setProfileStatus("Profile saved.")
    setProfileName(targetName)
    return targetName
  }

  function approveCurrentStage() {
    if (!nextStageKey) return
    const nextApproved = [...approvedStages, nextStageKey]
    setApprovedStages(nextApproved)
    void runPipeline(nextApproved)
  }

  function resetPipeline() {
    setApprovedStages([])
    setPipelineStages([])
    setNextStageKey(null)
    setRunComplete(false)
    setError(null)
  }

  const agentStates = useMemo(() => {
    if (pipelineStages.length === 0) {
      return {
        scout: "idle" as AgentStatus,
        auditor: "idle" as AgentStatus,
        strategist: "idle" as AgentStatus,
        wordsmith: "idle" as AgentStatus,
      }
    }
    const states = {
      scout: "idle" as AgentStatus,
      auditor: "idle" as AgentStatus,
      strategist: "idle" as AgentStatus,
      wordsmith: "idle" as AgentStatus,
    }
    for (const stage of pipelineStages) {
      states[stage.key] = stage.awaitingApproval ? "running" : "done"
    }
    if (runComplete) {
      states.wordsmith = "done"
    }
    return states
  }, [pipelineStages, runComplete])

  const stageSummary = useMemo(() => {
    if (pipelineStages.length === 0) return "No stages executed yet."
    if (runComplete) return "All stages completed and reviewed."
    return {
      scout: "Waiting for Scout approval",
      auditor: "Waiting for Auditor approval",
      strategist: "Waiting for Strategist approval",
      wordsmith: "Waiting for Wordsmith approval",
    }[nextStageKey ?? "scout"]
  }, [pipelineStages, runComplete, nextStageKey])

  const completedPercent = useMemo(() => {
    if (pipelineStages.length === 0) return 0
    if (runComplete) return 100
    const done = pipelineStages.filter((s) => !s.awaitingApproval).length
    return Math.round((done / 4) * 100)
  }, [pipelineStages, runComplete])

  const stageByKey = useMemo(() => {
    const map: Partial<Record<StageKey, PipelineStage>> = {}
    for (const stage of pipelineStages) {
      map[stage.key] = stage
    }
    return map
  }, [pipelineStages])
  const activeProfile = useMemo(
    () => profiles.find((profile) => profile.id === activeProfileId) ?? null,
    [profiles, activeProfileId],
  )
  const scoutOpportunities = useMemo(() => {
    const scoutPayload = stageByKey.scout?.payload
    if (!scoutPayload || !Array.isArray(scoutPayload.opportunities)) return []
    return scoutPayload.opportunities as ScoutOpportunity[]
  }, [stageByKey])
  const scoutPagination = useMemo(() => {
    const scoutPayload = stageByKey.scout?.payload as
      | { pagination?: ScoutPagination }
      | undefined
    return (
      scoutPayload?.pagination ?? {
        page: resultsPage,
        rowsPerPage: maxResults,
        total: scoutOpportunities.length,
        totalPages: Math.max(1, Math.ceil(scoutOpportunities.length / maxResults)),
      }
    )
  }, [stageByKey, resultsPage, maxResults, scoutOpportunities.length])

  function visiblePages(totalPages: number, current: number): Array<number | "..."> {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, idx) => idx + 1)
    }
    const pages: Array<number | "..."> = [1]
    if (current > 3) pages.push("...")
    const start = Math.max(2, current - 1)
    const end = Math.min(totalPages - 1, current + 1)
    for (let i = start; i <= end; i += 1) pages.push(i)
    if (current < totalPages - 2) pages.push("...")
    pages.push(totalPages)
    return pages
  }

  return (
    <div className="bg-background flex min-h-svh flex-col">
      <header className="border-b bg-card/40 backdrop-blur supports-[backdrop-filter]:bg-card/30">
        <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-2 px-4 py-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              LangGraph-ready · Human-in-the-loop
            </p>
            <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
              Grant discovery console
            </h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              A single view of the Scout → Auditor → Strategist → Wordsmith pipeline, aligned
              with your ingestion stack and approval queue.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge
              variant={
                apiOk === true
                  ? "default"
                  : apiOk === false
                    ? "destructive"
                    : "secondary"
              }
              className={
                apiOk === true
                  ? "gap-1 bg-emerald-600 text-white hover:bg-emerald-600"
                  : "gap-1"
              }
            >
              API{" "}
              {apiOk === null
                ? "…"
                : apiOk
                  ? "connected"
                  : "offline"}
            </Badge>
            <Badge
              variant={
                pineconeOk === true
                  ? "default"
                  : pineconeOk === false
                    ? "destructive"
                    : "secondary"
              }
              className={
                pineconeOk === true
                  ? "gap-1 bg-emerald-600 text-white hover:bg-emerald-600"
                  : "gap-1"
              }
            >
              <Database className="size-3.5" aria-hidden />
              Pinecone
            </Badge>
            <Badge
              variant={
                llamaIndexOk === true
                  ? "default"
                  : llamaIndexOk === false
                    ? "destructive"
                    : "secondary"
              }
              className={
                llamaIndexOk === true
                  ? "gap-1 bg-emerald-600 text-white hover:bg-emerald-600"
                  : "gap-1"
              }
            >
              <FileSearch className="size-3.5" aria-hidden />
              LlamaIndex
            </Badge>
          </div>
        </div>
      </header>

      <nav className="border-b bg-card/20">
        <div className="mx-auto flex w-full max-w-[1600px] items-center gap-2 px-4 py-3">
          <Button
            type="button"
            variant={activeMainTab === "workspace" ? "secondary" : "ghost"}
            onClick={() => setActiveMainTab("workspace")}
          >
            Workspace
          </Button>
          <Button
            type="button"
            variant={activeMainTab === "notebook" ? "secondary" : "ghost"}
            onClick={() => setActiveMainTab("notebook")}
          >
            Stage notebook
          </Button>
          <Button
            type="button"
            variant={activeMainTab === "about" ? "secondary" : "ghost"}
            onClick={() => setActiveMainTab("about")}
          >
            About
          </Button>
        </div>
      </nav>

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6">
        <Tabs
          value={activeMainTab}
          onValueChange={setActiveMainTab}
          className="space-y-6"
        >
          <TabsContent value="workspace" className="space-y-8">
            <section className="grid gap-6 lg:grid-cols-2">
              <Card className="h-fit">
                <CardHeader>
                  <CardTitle>Profiles</CardTitle>
                  <CardDescription>
                    Save and switch full org context snapshots (all inputs below).
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="profile-name"
                      value={profileName}
                      onChange={(e) => {
                        setProfileName(e.target.value)
                        setProfileStatus(null)
                      }}
                      placeholder="e.g. South LA youth grants"
                      className="min-w-[220px] flex-1"
                    />
                  </div>

                  {profiles.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No saved profiles yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {profiles.map((profile) => {
                        const isActive = activeProfileId === profile.id
                        return (
                          <div
                            key={profile.id}
                            role="button"
                            tabIndex={0}
                            className={cn(
                              "flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-md border p-2",
                              isActive && "border-primary bg-primary/5",
                            )}
                            onClick={() => {
                              loadProfile(profile.id)
                              setProfileName(profile.name)
                              setLocationError(null)
                              setProfileStatus(`Loaded profile: ${profile.name}`)
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ") return
                              event.preventDefault()
                              loadProfile(profile.id)
                              setProfileName(profile.name)
                              setLocationError(null)
                              setProfileStatus(`Loaded profile: ${profile.name}`)
                            }}
                          >
                            <div>
                              <p className="text-sm font-medium">{profile.name}</p>
                              <p className="text-muted-foreground text-xs">
                                Updated {new Date(profile.updatedAt).toLocaleString()}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={(event) => {
                                  event.stopPropagation()
                                  deleteProfile(profile.id)
                                  if (activeProfileId === profile.id) {
                                    setProfileName("")
                                  }
                                  setProfileStatus(`Deleted profile: ${profile.name}`)
                                }}
                              >
                                Delete
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {profileStatus ? (
                    <p className="text-sm text-muted-foreground">{profileStatus}</p>
                  ) : null}
                </CardContent>
              </Card>
              <Card className="h-fit">
                <CardHeader>
                  <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
                    {activeProfile?.name || profileName.trim() || "Unsaved draft"}
                  </h1>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="mission">Mission & programs</Label>
                    <Textarea
                      id="mission"
                      rows={4}
                      value={mission}
                      onChange={(e) => setMission(e.target.value)}
                      className="resize-y"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="keywords">Discovery keywords</Label>
                    <Input
                      id="keywords"
                      value={keywords}
                      onChange={(e) => setKeywords(e.target.value)}
                      placeholder="e.g. community grant 2026, workforce development"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="location">Location (optional)</Label>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        id="location"
                        value={location}
                        onChange={(e) => {
                          setLocation(e.target.value)
                          setLocationError(null)
                          setShowLocationSuggestions(true)
                        }}
                        onFocus={() => setShowLocationSuggestions(true)}
                        placeholder="e.g. Los Angeles, CA"
                        className="min-w-[240px] flex-1"
                      />
                    </div>
                    {showLocationSuggestions && locationSuggestions.length > 0 ? (
                      <div className="rounded-md border bg-background p-1">
                        {locationSuggestions.map((suggestion) => (
                          <button
                            key={`${suggestion.provider}:${suggestion.label}`}
                            type="button"
                            className="hover:bg-muted w-full rounded-sm px-2 py-1.5 text-left text-sm"
                            onClick={() => {
                              setLocation(suggestion.label)
                              setShowLocationSuggestions(false)
                              setLocationError(null)
                              void resolveLocation(suggestion.label)
                            }}
                          >
                            <span>{suggestion.label}</span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                    {locationError ? (
                      <p className="text-sm text-destructive" role="alert">
                        {locationError}
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="max-results">Scout max results</Label>
                    <Input
                      id="max-results"
                      type="number"
                      min={1}
                      max={50}
                      value={maxResults}
                      onChange={(e) => {
                        const value = Number(e.target.value)
                        if (Number.isFinite(value)) {
                          setMaxResults(value)
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="context-files">Context files (optional)</Label>
                    <Input
                      id="context-files"
                      type="file"
                      multiple
                      accept=".pdf,.txt,.md,.doc,.docx"
                      onChange={(e) => {
                        const selected = e.target.files
                          ? Array.from(e.target.files)
                          : []
                        setContextFiles(selected)
                        setContextUploadStatus(null)
                        if (selected.length === 0) return
                        const name = persistProfileForBackendUpload()
                        if (!name) return
                        void uploadContextFiles(selected, name)
                      }}
                    />
                    {contextFiles.length > 0 ? (
                      <div className="rounded-md border p-2 text-sm">
                        <p className="font-medium">Selected files</p>
                        <ul className="mt-1 list-inside list-disc text-muted-foreground">
                          {contextFiles.map((file) => (
                            <li key={`${file.name}-${file.size}`}>{file.name}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Choosing files saves your profile and uploads to storage automatically (needs a
                        profile name or a loaded profile).
                      </p>
                    )}
                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const name = persistProfileForBackendUpload()
                          if (!name) return
                          void uploadContextFiles(undefined, name)
                        }}
                        disabled={uploadingContextFiles || contextFiles.length === 0}
                      >
                        {uploadingContextFiles ? "Uploading..." : "Upload again"}
                      </Button>
                    </div>
                    {contextUploadStatus ? (
                      <p className="text-sm text-muted-foreground">{contextUploadStatus}</p>
                    ) : null}
                  </div>
                  <div className="pt-2 sm:flex sm:items-center sm:justify-between">
                    <Button type="button" className="w-full sm:w-auto" onClick={onSaveProfile}>
                      Save this profile
                    </Button>
                    <Button
                      type="button"
                      className="mt-2 w-full sm:mt-0 sm:w-auto"
                      onClick={runGrantSearch}
                    >
                      Grant Search
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </section>

            <section id="grant-search-results" className="scroll-mt-24">
              <Card>
                <CardHeader>
                  <CardTitle>Grant search results</CardTitle>
                  <CardDescription>
                    Results from the Scout stage. Click Grant Search to refresh.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {scoutOpportunities.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No results yet. Run Grant Search to populate this table.
                    </p>
                  ) : (
                    <>
                      <div className="overflow-x-auto rounded-md border">
                        <table className="w-full text-sm">
                          <thead className="bg-muted/50">
                            <tr className="text-left">
                              <th className="px-3 py-2 font-medium">Title</th>
                              <th className="px-3 py-2 font-medium">Source</th>
                              <th className="px-3 py-2 font-medium">Agency</th>
                              <th className="px-3 py-2 font-medium">Dates</th>
                            </tr>
                          </thead>
                          <tbody>
                            {scoutOpportunities.map((row, index) => (
                              <tr key={`${row.url ?? row.title ?? "row"}-${index}`} className="border-t">
                                <td className="px-3 py-2">
                                  {row.url ? (
                                    <a
                                      href={row.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-primary hover:underline"
                                    >
                                      {row.title ?? row.url}
                                    </a>
                                  ) : (
                                    row.title ?? "Untitled"
                                  )}
                                </td>
                                <td className="px-3 py-2 capitalize">{row.source ?? "—"}</td>
                                <td className="px-3 py-2">{row.agency ?? "—"}</td>
                                <td className="px-3 py-2">
                                  {row.openDate || row.closeDate
                                    ? `${row.openDate ?? "?"} - ${row.closeDate ?? "?"}`
                                    : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex items-center justify-between">
                        <p className="text-sm text-muted-foreground">
                          Page {scoutPagination.page} of {scoutPagination.totalPages} ({scoutPagination.total} total)
                        </p>
                        <Pagination className="justify-end">
                          <PaginationContent>
                            <PaginationItem>
                              <PaginationPrevious
                                onClick={() => {
                                  const prev = Math.max(1, scoutPagination.page - 1)
                                  setResultsPage(prev)
                                  void runPipeline(approvedStages, prev)
                                }}
                                disabled={scoutPagination.page <= 1 || loading}
                              />
                            </PaginationItem>
                            {visiblePages(
                              scoutPagination.totalPages,
                              scoutPagination.page,
                            ).map((entry, idx) => (
                              <PaginationItem key={`${entry}-${idx}`}>
                                {entry === "..." ? (
                                  <PaginationEllipsis />
                                ) : (
                                  <PaginationLink
                                    isActive={entry === scoutPagination.page}
                                    onClick={() => {
                                      setResultsPage(entry)
                                      void runPipeline(approvedStages, entry)
                                    }}
                                  >
                                    {entry}
                                  </PaginationLink>
                                )}
                              </PaginationItem>
                            ))}
                            <PaginationItem>
                              <PaginationNext
                                onClick={() => {
                                  const next = Math.min(
                                    scoutPagination.totalPages,
                                    scoutPagination.page + 1,
                                  )
                                  setResultsPage(next)
                                  void runPipeline(approvedStages, next)
                                }}
                                disabled={
                                  scoutPagination.page >= scoutPagination.totalPages || loading
                                }
                              />
                            </PaginationItem>
                          </PaginationContent>
                        </Pagination>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </section>
          </TabsContent>

          <TabsContent value="notebook" className="space-y-4">
            <Card className="border-primary/20">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Pipeline & HITL</CardTitle>
                <CardDescription>
                  Run stages and approve each handoff before the next agent executes.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    onClick={() => startPipeline()}
                    disabled={loading}
                  >
                    {loading ? (
                      <>
                        <Loader2
                          className="mr-2 size-4 animate-spin"
                          aria-hidden
                        />
                        Running…
                      </>
                    ) : (
                      "Run stage 1 (Scout)"
                    )}
                  </Button>
                  <Button type="button" variant="outline" onClick={resetPipeline}>
                    Reset pipeline
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium">Pipeline progress</span>
                  <span className="text-muted-foreground tabular-nums">{completedPercent}%</span>
                </div>
                <Separator />
                <div className="space-y-1 text-sm">
                  <p className="font-medium">Current status</p>
                  <p className="text-muted-foreground">{stageSummary}</p>
                </div>
                <Button
                  variant="secondary"
                  className="w-full"
                  disabled={!nextStageKey || loading}
                  onClick={approveCurrentStage}
                >
                  {nextStageKey
                    ? `Approve ${nextStageKey} & run next stage`
                    : runComplete
                      ? "Pipeline complete"
                      : "Approve handoff"}
                </Button>
                <p className="text-muted-foreground text-xs">
                  Backend: POST{" "}
                  <code className="bg-muted rounded px-1 py-0.5">/api/pipeline/run</code>{" "}
                  with <code className="bg-muted rounded px-1 py-0.5">approvedStages</code>.
                </p>
                {error ? (
                  <p className="text-destructive text-sm" role="alert">
                    {error}
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Tabs defaultValue="scout" className="space-y-4">
              <TabsList className="h-auto w-full flex-wrap gap-2 bg-transparent p-0">
                {stageOrder.map((key) => {
                  const stage = stageByKey[key]
                  const isComplete = Boolean(stage && !stage.awaitingApproval)
                  const Icon = stageIconMap[key]
                  return (
                    <TabsTrigger
                      key={key}
                      value={key}
                      className="data-[state=active]:bg-muted border"
                    >
                      <span className="flex items-center gap-1.5">
                        <Icon className="size-3.5" aria-hidden />
                        <span className="capitalize">{key}</span>
                        {isComplete ? (
                          <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden />
                        ) : null}
                      </span>
                    </TabsTrigger>
                  )
                })}
              </TabsList>

              {stageOrder.map((key, index) => {
                const stage = stageByKey[key]
                const Icon = stageIconMap[key]
                const isComplete = Boolean(stage && !stage.awaitingApproval)
                return (
                  <TabsContent key={key} value={key}>
                    {!stage ? (
                      <Card className="border-dashed">
                        <CardContent className="text-muted-foreground py-8 text-sm">
                          Stage not executed yet. Start the pipeline to populate this stage.
                        </CardContent>
                      </Card>
                    ) : (
                      <Card>
                        <CardHeader className="pb-3">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="text-base">
                              <span className="flex items-center gap-2">
                                <Icon className="size-4" aria-hidden />
                                Cell {index + 1}: {stage.title}
                                {isComplete ? (
                                  <CheckCircle2
                                    className="size-4 text-emerald-600"
                                    aria-hidden
                                  />
                                ) : null}
                              </span>
                            </CardTitle>
                            <Badge variant={stage.awaitingApproval ? "secondary" : "default"}>
                              {stage.awaitingApproval ? "Awaiting approval" : "Approved"}
                            </Badge>
                          </div>
                          <CardDescription>Agent handoff payload</CardDescription>
                        </CardHeader>
                        <CardContent className="pt-0">
                          <pre className="bg-muted max-h-[min(420px,50vh)] overflow-auto rounded-lg p-3 font-mono text-xs leading-relaxed">
                            {JSON.stringify(stage.payload, null, 2)}
                          </pre>
                        </CardContent>
                      </Card>
                    )}
                  </TabsContent>
                )
              })}
            </Tabs>
          </TabsContent>

          <TabsContent value="about" className="space-y-6">
            <section>
              <Tabs defaultValue="agents">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-heading text-xl font-semibold tracking-tight">
                      Multi-agent mesh
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Roles map directly to the blueprint you sketched.
                    </p>
                  </div>
                  <TabsList>
                    <TabsTrigger value="agents">Agents</TabsTrigger>
                    <TabsTrigger value="policies">Policies</TabsTrigger>
                  </TabsList>
                </div>

                <TabsContent value="agents" className="mt-6">
                  <div className="grid gap-4 sm:grid-cols-2">
                    {agents.map((agent) => {
                      const status =
                        agentStates[agent.key as keyof typeof agentStates]
                      const Icon = agent.icon
                      return (
                        <Card
                          key={agent.key}
                          className={cn(
                            "transition-shadow",
                            status === "running" && "ring-2 ring-ring/60",
                          )}
                        >
                          <CardHeader className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-2">
                                <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
                                  <Icon className="size-4" aria-hidden />
                                </span>
                                <div>
                                  <CardTitle className="text-lg">{agent.name}</CardTitle>
                                  <CardDescription>{agent.summary}</CardDescription>
                                </div>
                              </div>
                              {statusBadge(status)}
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-3 text-sm text-muted-foreground">
                            <p>{agent.detail}</p>
                            <p className="text-xs font-medium uppercase tracking-wide text-foreground/80">
                              {agent.tools}
                            </p>
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                </TabsContent>

                <TabsContent value="policies" className="mt-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>Guardrails</CardTitle>
                      <CardDescription>
                        Encode these as Auditor checks before the Wordsmith runs.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm text-muted-foreground">
                      <ul className="list-inside list-disc space-y-2">
                        <li>Scan RFPs for AI-use disclosure requirements.</li>
                        <li>Strip or mask donor PII before any cloud LLM call.</li>
                        <li>
                          Require at least one beneficiary quote or explicit “needs human story” flag.
                        </li>
                      </ul>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </section>
          </TabsContent>
        </Tabs>
      </main>

      <footer className="border-t py-8 text-center text-xs text-muted-foreground">
        frontend · Vite + React + shadcn/ui · backend Express API (
        <code className="rounded bg-muted px-1 py-0.5">
          {import.meta.env.VITE_API_URL ?? "set VITE_API_URL"}
        </code>
        )
      </footer>
    </div>
  )
}
