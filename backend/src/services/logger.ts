type LogLevel = "debug" | "info" | "warn" | "error"

type LogMeta = Record<string, unknown>

function serializeMeta(meta?: LogMeta): string {
  if (!meta || Object.keys(meta).length === 0) {
    return ""
  }
  try {
    return ` ${JSON.stringify(meta)}`
  } catch {
    return ' {"meta":"[unserializable]"}'
  }
}

function write(level: LogLevel, message: string, meta?: LogMeta) {
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}${serializeMeta(meta)}`
  if (level === "error") {
    console.error(line)
    return
  }
  if (level === "warn") {
    console.warn(line)
    return
  }
  console.log(line)
}

export const logger = {
  debug(message: string, meta?: LogMeta) {
    write("debug", message, meta)
  },
  info(message: string, meta?: LogMeta) {
    write("info", message, meta)
  },
  warn(message: string, meta?: LogMeta) {
    write("warn", message, meta)
  },
  error(message: string, meta?: LogMeta) {
    write("error", message, meta)
  },
}
