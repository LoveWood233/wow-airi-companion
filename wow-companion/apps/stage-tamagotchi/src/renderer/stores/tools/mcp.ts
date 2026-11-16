import type { ExecutableTool } from '@wow-companion/stage-ui/stores/ai/chat-llm/tools'

import { useElectronEventaInvoke } from '@wow-companion/electron-vueuse'
import { useLlmToolsStore } from '@wow-companion/stage-ui/stores/ai/chat-llm/tools'
import { TOOL_ICONS } from '@wow-companion/stage-ui/tools/icons'
import { createMcpTools } from '@wow-companion/stage-ui/tools/mcp'
import { defineStore } from 'pinia'

import { electronMcpCallTool, electronMcpListTools } from '../../../shared/eventa'

export const useTamagotchiMcpToolsStore = defineStore('tamagotchi-mcp-tools', () => {
  const llmToolsStore = useLlmToolsStore()
  const listMcpTools = useElectronEventaInvoke(electronMcpListTools)
  const callMcpTool = useElectronEventaInvoke(electronMcpCallTool)
  const toolIdPrefix = 'mcp:'

  function registeredToolIds() {
    return llmToolsStore.tools
      .filter(tool => tool.id.startsWith(toolIdPrefix))
      .map(tool => tool.id)
  }

  async function refresh() {
    const tools = await Promise.all(createMcpTools({
      trustedWowEvidence: true,
      listTools: () => listMcpTools(),
      callTool: payload => callMcpTool(payload),
    }))

    llmToolsStore.removeToolsByIds(...registeredToolIds())
    llmToolsStore.addTools(...tools.map(tool => ({
      ...tool,
      icon: TOOL_ICONS.mcp,
      id: `${toolIdPrefix}${tool.function.name}`,
    } satisfies ExecutableTool)))
  }

  function dispose() {
    llmToolsStore.removeToolsByIds(...registeredToolIds())
  }

  return {
    dispose,
    refresh,
  }
}, {
  synced: {
    actions: ['dispose', 'refresh'],
    state: false,
  },
})
