import { createApp } from "./app.js"
import { env } from "./config/env.js"
import { logger } from "./services/logger.js"

const app = createApp()

app.listen(env.port, () => {
  logger.info("API server started", {
    url: `http://localhost:${env.port}`,
    corsAllowedOrigin: env.frontendOrigin,
  })
})
