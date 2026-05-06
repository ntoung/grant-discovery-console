import { create } from "zustand"
import { persist } from "zustand/middleware"

export type OrgProfile = {
  id: string
  name: string
  mission: string
  keywords: string
  location: string
  maxResults: number
  createdAt: number
  updatedAt: number
}

type ProfileStore = {
  mission: string
  keywords: string
  location: string
  maxResults: number
  profiles: OrgProfile[]
  activeProfileId: string | null
  setMission: (value: string) => void
  setKeywords: (value: string) => void
  setLocation: (value: string) => void
  setMaxResults: (value: number) => void
  saveProfile: (name: string) => { ok: boolean; error?: string; id?: string }
  loadProfile: (id: string) => void
  deleteProfile: (id: string) => void
}

const DEFAULT_MISSION =
  "Community-led housing stability and youth mentorship in underserved neighborhoods."
const DEFAULT_KEYWORDS =
  "community development grant 2026, youth mentorship, social impact funding"

function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

function clampMaxResults(value: number): number {
  if (!Number.isFinite(value)) return 10
  return Math.max(1, Math.min(50, Math.floor(value)))
}

export const useProfileStore = create<ProfileStore>()(
  persist(
    (set, get) => ({
      mission: DEFAULT_MISSION,
      keywords: DEFAULT_KEYWORDS,
      location: "",
      maxResults: 10,
      profiles: [],
      activeProfileId: null,
      setMission: (value) => set({ mission: value }),
      setKeywords: (value) => set({ keywords: value }),
      setLocation: (value) => set({ location: value }),
      setMaxResults: (value) => set({ maxResults: clampMaxResults(value) }),
      saveProfile: (name) => {
        const trimmed = normalizeName(name)
        if (trimmed === "") {
          return { ok: false, error: "Profile name is required." }
        }

        const state = get()
        const existing = state.profiles.find(
          (profile) => profile.name.toLowerCase() === trimmed.toLowerCase(),
        )
        const now = Date.now()

        if (existing) {
          const updated: OrgProfile = {
            ...existing,
            mission: state.mission,
            keywords: state.keywords,
            location: state.location,
            maxResults: state.maxResults,
            updatedAt: now,
          }
          set({
            profiles: state.profiles.map((profile) =>
              profile.id === existing.id ? updated : profile,
            ),
            activeProfileId: existing.id,
          })
          return { ok: true, id: existing.id }
        }

        const id = `profile-${now}`
        const profile: OrgProfile = {
          id,
          name: trimmed,
          mission: state.mission,
          keywords: state.keywords,
          location: state.location,
          maxResults: state.maxResults,
          createdAt: now,
          updatedAt: now,
        }
        set({
          profiles: [profile, ...state.profiles],
          activeProfileId: id,
        })
        return { ok: true, id }
      },
      loadProfile: (id) => {
        const state = get()
        const profile = state.profiles.find((entry) => entry.id === id)
        if (!profile) return
        set({
          mission: profile.mission,
          keywords: profile.keywords,
          location: profile.location,
          maxResults: clampMaxResults(profile.maxResults),
          activeProfileId: profile.id,
        })
      },
      deleteProfile: (id) => {
        const state = get()
        const remaining = state.profiles.filter((profile) => profile.id !== id)
        set({
          profiles: remaining,
          activeProfileId:
            state.activeProfileId === id ? null : state.activeProfileId,
        })
      },
    }),
    {
      name: "grant-console-profile-store",
      version: 1,
    },
  ),
)
