import { errorMessageFrom } from '@moeru/std'
import { isAuthenticationServerErrorMessage } from '@wow-companion/server-shared'

interface WowCompanionClientLike {
  connect: () => Promise<void>
}

interface LoggerLike {
  log: (message: string) => void
  warn: (message: string) => void
  withFields: (fields: Record<string, unknown>) => LoggerLike
}

/** Starts a background connection and reports each failure category once until the connection succeeds. */
export function startWowCompanionClientConnection(client: WowCompanionClientLike, deps: {
  logger: LoggerLike
  url: string
}) {
  let unavailableReported = false
  let authenticationReported = false

  const reportAuthenticationFailure = (error: unknown) => {
    const message = errorMessageFrom(error) ?? 'Unknown error'
    if (!isAuthenticationServerErrorMessage(message))
      return false

    if (!authenticationReported) {
      authenticationReported = true
      deps.logger.withFields({ url: deps.url, error: message }).warn(
        'wow-companion authentication failed. Copy the token from wow-companion Settings -> Connection. Set WOW_COMPANION_WS_TOKEN in integrations/minecraft/.env.local to that token. Then restart the bot.',
      )
    }
    return true
  }

  const reportUnavailable = (error: unknown) => {
    if (reportAuthenticationFailure(error))
      return

    if (unavailableReported)
      return

    unavailableReported = true
    deps.logger.withFields({
      url: deps.url,
      error: errorMessageFrom(error) ?? 'Unknown error',
    }).warn('wow-companion server is unavailable. Continuing startup without wow-companion and retrying in background')
  }

  const reportDisconnected = () => {
    deps.logger.withFields({
      url: deps.url,
    }).warn('wow-companion server connection closed. Retrying in background')
  }

  void client.connect()
    .then(() => {
      deps.logger.withFields({
        url: deps.url,
      }).log(
        unavailableReported
          ? 'Connected to wow-companion server after background retry'
          : 'Connected to wow-companion server',
      )
      unavailableReported = false
      authenticationReported = false
    })
    .catch((error) => {
      if (reportAuthenticationFailure(error))
        return

      deps.logger.withFields({
        url: deps.url,
        error: errorMessageFrom(error) ?? 'Unknown error',
      }).warn('wow-companion client stopped retrying')
    })

  return {
    reportUnavailable,
    reportDisconnected,
  }
}
