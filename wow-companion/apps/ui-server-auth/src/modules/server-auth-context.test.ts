// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getServerAuthBootstrapContext, resolveStandaloneServerAuthContext } from './server-auth-context'

beforeEach(() => {
  vi.stubEnv('VITE_AUTH_API_SERVER_ORIGINS', 'https://api.wow-companion.test,https://api-dev.wow-companion.test,https://api-next.wow-companion.test')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('ui-server-auth bootstrap context', () => {
  it('uses the trusted API server origin carried by standalone server redirects', () => {
    expect(resolveStandaloneServerAuthContext(
      'https://accounts.wow-companion.test/ui/sign-in?api_server_url=https%3A%2F%2Fapi-dev.wow-companion.test%2Fapi%2Fauth&client_id=wow-companion-stage-web',
      'https://api.wow-companion.test',
    )).toEqual({
      apiServerUrl: 'https://api-dev.wow-companion.test',
      currentUrl: 'https://accounts.wow-companion.test/ui/sign-in?api_server_url=https%3A%2F%2Fapi-dev.wow-companion.test%2Fapi%2Fauth&client_id=wow-companion-stage-web',
    })
  })

  it('uses the trusted new Go backend origin carried by standalone server redirects', () => {
    const currentUrl = 'https://auth.wow-companion.test/ui/sign-in?api_server_url=https%3A%2F%2Fapi-next.wow-companion.test&client_id=wow-companion-stage-pocket'

    expect(resolveStandaloneServerAuthContext(
      currentUrl,
      'https://api.wow-companion.test',
    )).toEqual({
      apiServerUrl: 'https://api-next.wow-companion.test',
      currentUrl,
    })
  })

  it('ignores untrusted API server origins from crafted standalone auth URLs', () => {
    expect(resolveStandaloneServerAuthContext(
      'https://accounts.wow-companion.test/ui/sign-in?api_server_url=https%3A%2F%2Fevil.example&client_id=wow-companion-stage-web',
      'https://api.wow-companion.test',
    )).toBeNull()
  })

  it('allows localhost API origins for local development', () => {
    expect(resolveStandaloneServerAuthContext(
      'http://localhost:5173/ui/sign-in?api_server_url=http%3A%2F%2F127.0.0.1%3A3000',
      'https://api.wow-companion.test',
    )?.apiServerUrl).toBe('http://127.0.0.1:3000')
  })

  it('normalizes known production API hosts to HTTPS when typed with HTTP', () => {
    expect(resolveStandaloneServerAuthContext(
      'https://accounts.wow-companion.test/ui/sign-in?api_server_url=http%3A%2F%2Fapi.wow-companion.test',
      'http://localhost:3000',
    )?.apiServerUrl).toBe('https://api.wow-companion.test')
  })

  it('falls back to the standalone query context when the static placeholder script is still present', () => {
    document.body.innerHTML = '<script id="wow-companion-server-auth-context" type="application/json">__WOW_COMPANION_SERVER_AUTH_CONTEXT__</script>'
    window.history.replaceState(
      null,
      '',
      '/ui/sign-in?api_server_url=https%3A%2F%2Fapi-dev.wow-companion.test',
    )

    expect(getServerAuthBootstrapContext()?.apiServerUrl).toBe('https://api-dev.wow-companion.test')
  })
})
