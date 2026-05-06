/**
 * Central place for process.env reads (add Zod later if you want startup validation).
 */
export const env = {
  port: Number(process.env.PORT ?? 3001),
  frontendOrigin:
    process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? "",
  exaApiKey: process.env.EXA_API_KEY ?? "",
  gcsBucketName: process.env.GCS_BUCKET_NAME ?? "",
  gcsProjectId: process.env.GCP_PROJECT_ID ?? "",
  clamAvHost: process.env.CLAMAV_HOST ?? "127.0.0.1",
  clamAvPort: Number(process.env.CLAMAV_PORT ?? 3310),
  pineconeApiKey: process.env.PINECONE_API_KEY ?? "",
  /** Pinecone Local / custom controller (optional). */
  pineconeControllerHostUrl:
    process.env.PINECONE_CONTROLLER_HOST_URL ?? "",
  llamaCloudApiKey: process.env.LLAMA_CLOUD_API_KEY ?? "",
} as const
