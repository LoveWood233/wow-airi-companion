import { SERVER_URL } from '@wow-companion/stage-ui/libs/server'

import { isLoopbackUrl } from './loopback'

export interface ServerAuthBootstrapContext {
  apiServerUrl: string
  currentUrl: string
  oidcCallback?: {
    code: string
    error: string
    errorDescription: string
    state: string
  }
}

const SCRIPT_ID = 'wow-companion-server-auth-context'
const API_SERVER_URL_QUERY_PARAM = 'api_server_url'

let cachedContext: ServerAuthBootstrapContext | null | undefined

export function getServerAuthBootstrapContext(): ServerAuthBootstrapContext | null {
  if (cachedContext !== undefined)
    return cachedContext

  const element = document.getElementById(SCRIPT_ID)
  if (!element) {
    cachedContext = resolveStandaloneServerAuthContext(window.location.href, SERVER_URL)
    return cachedContext
  }

  try {
    const parsed = JSON.parse(element.textContent ?? '') as Partial<ServerAuthBootstrapContext>
    cachedContext = {
      apiServerUrl: parsed.apiServerUrl ?? SERVER_URL,
      currentUrl: parsed.currentUrl ?? window.location.href,
      oidcCallback: parsed.oidcCallback,
    }
    return cachedContext
  }
  catch {
    cachedContext = resolveStandaloneServerAuthContext(window.location.href, SERVER_URL)
    return cachedContext
  }
}

/**
 * Resolves API-server context carried by server redirects into static auth UI.
 *
 * Use when:
 * - The standalone auth UI serves environments listed in VITE_AUTH_API_SERVER_ORIGINS.
 *
 * Expects:
 * - The server-owned `/auth/*` redirect sets `api_server_url`.
 * - Only known wow-companion API origins and localhost development origins are accepted.
 *
 * Returns:
 * - A bootstrap context using the trusted API origin, or null when no trusted
 *   override is present.
 */
export function resolveStandaloneServerAuthContext(currentUrl: string, fallbackApiServerUrl: string): ServerAuthBootstrapContext | null {
  const url = new URL(currentUrl)
  const apiServerUrl = normalizeTrustedApiServerUrl(
    url.searchParams.get(API_SERVER_URL_QUERY_PARAM),
    fallbackApiServerUrl,
  )

  if (!apiServerUrl)
    return null

  return {
    apiServerUrl: apiServerUrl ?? fallbackApiServerUrl,
    currentUrl,
  }
}

function normalizeTrustedApiServerUrl(value: string | null, fallbackApiServerUrl: string): string | null {
  if (!value)
    return null

  try {
    const url = new URL(value)
    const origin = url.origin
    if (isLoopbackUrl(url))
      return origin

    // The configured backend and optional deployment origins replace upstream host registrations.
    const trustedOrigins = [fallbackApiServerUrl, ...(import.meta.env.VITE_AUTH_API_SERVER_ORIGINS ?? '').split(',')]
    for (const trustedOrigin of trustedOrigins) {
      try {
        const trusted = new URL(trustedOrigin.trim())
        if (trusted.protocol === 'https:' && url.hostname === trusted.hostname && url.port === trusted.port)
          return trusted.origin
      }
      catch {
        // An invalid deployment entry grants no trust.
      }
    }

    return null
  }
  catch {
    return null
  }
}
