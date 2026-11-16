import type { Config } from '../config/types'
import type { Context } from '../core/browser/context'
import type { MCPAdapter } from './mcp-adapter'
import type { WowCompanionAdapter } from './wow-companion-adapter'

import { logger } from '../utils/logger'

export function useAdapter() {
  const adapters: { wowCompanion?: WowCompanionAdapter, mcp?: MCPAdapter } = {}

  async function initAdapters(config: Config, ctx: Context): Promise<{ wowCompanion?: WowCompanionAdapter, mcp?: MCPAdapter }> {
    if (config.adapters.wowCompanion?.enabled) {
      logger.main.log('Starting WowCompanion adapter...')
      const { WowCompanionAdapter } = await import('./wow-companion-adapter')

      adapters.wowCompanion = new WowCompanionAdapter(ctx, {
        url: config.adapters.wowCompanion.url,
        token: config.adapters.wowCompanion.token,
        credentials: config.credentials || {},
      })

      await adapters.wowCompanion.start()
      logger.main.log('WowCompanion adapter started')
    }

    if (config.adapters.mcp?.enabled) {
      logger.main.log('Starting MCP adapter...')
      const { MCPAdapter } = await import('./mcp-adapter')

      adapters.mcp = new MCPAdapter(config.adapters.mcp.port, ctx)

      await adapters.mcp.start()
      logger.main.log('MCP adapter started')
    }

    return adapters
  }

  return {
    adapters,
    initAdapters,
  }
}
