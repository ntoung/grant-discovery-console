/** Base URL for the Express API (see root `.env` / `backend` CORS). */
export function getApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_URL
  if (raw === undefined || raw === "") {
    return ""
  }
  return raw.replace(/\/$/, "")
}
