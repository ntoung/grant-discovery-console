import { Storage } from "@google-cloud/storage"
import { randomUUID } from "node:crypto"
import net from "node:net"

import { env } from "../config/env.js"

export type VirusScanResult = {
  clean: boolean
  details: string
}

let storageClient: Storage | null = null

function getStorageClient(): Storage {
  if (!storageClient) {
    storageClient = new Storage(
      env.gcsProjectId !== "" ? { projectId: env.gcsProjectId } : undefined,
    )
  }
  return storageClient
}

function scanBufferWithClamAv(buffer: Buffer): Promise<VirusScanResult> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(
      { host: env.clamAvHost, port: env.clamAvPort },
      () => {
        socket.write("zINSTREAM\0")
        const chunkSize = 64 * 1024
        for (let offset = 0; offset < buffer.length; offset += chunkSize) {
          const chunk = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length))
          const size = Buffer.alloc(4)
          size.writeUInt32BE(chunk.length, 0)
          socket.write(size)
          socket.write(chunk)
        }
        const zero = Buffer.alloc(4)
        zero.writeUInt32BE(0, 0)
        socket.write(zero)
      },
    )

    let response = ""
    socket.setTimeout(10_000)
    socket.on("data", (chunk) => {
      response += chunk.toString("utf8")
    })
    socket.on("timeout", () => {
      socket.destroy()
      reject(new Error("Virus scan timed out"))
    })
    socket.on("error", (error) => {
      reject(error)
    })
    socket.on("end", () => {
      const normalized = response.trim()
      if (normalized.includes("FOUND")) {
        resolve({ clean: false, details: normalized })
        return
      }
      if (normalized.includes("OK")) {
        resolve({ clean: true, details: normalized })
        return
      }
      reject(new Error(`Unexpected ClamAV response: ${normalized || "empty"}`))
    })
  })
}

export async function uploadContextFile(input: {
  profileName?: string
  fileName: string
  mimeType: string
  buffer: Buffer
}): Promise<{ objectPath: string; gcsUri: string; scan: VirusScanResult }> {
  if (env.gcsBucketName === "") {
    throw new Error("GCS_BUCKET_NAME is not configured")
  }

  const scan = await scanBufferWithClamAv(input.buffer)
  if (!scan.clean) {
    throw new Error(`Virus detected: ${scan.details}`)
  }

  const safeProfile =
    input.profileName?.trim().replace(/[^a-zA-Z0-9-_]+/g, "-").replace(/^-+|-+$/g, "") ||
    "unsaved-profile"
  const safeFileName = input.fileName
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
  const objectPath = `context-files/${safeProfile}/${Date.now()}-${randomUUID()}-${safeFileName}`

  const storage = getStorageClient()
  const bucket = storage.bucket(env.gcsBucketName)
  const object = bucket.file(objectPath)
  await object.save(input.buffer, {
    resumable: false,
    metadata: {
      contentType: input.mimeType || "application/octet-stream",
    },
  })

  return {
    objectPath,
    gcsUri: `gs://${env.gcsBucketName}/${objectPath}`,
    scan,
  }
}
