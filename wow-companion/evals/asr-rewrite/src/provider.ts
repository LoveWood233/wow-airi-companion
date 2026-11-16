import type { ChatReasoningMode, GenerationProvider } from '@wow-companion/provider-inference'
import type { OpenRouterChatModelRuntimeConfig } from 'vieval/plugins/chat-models'

import { getDefinedProvider, getGenerationProvider, withReasoning } from '@wow-companion/provider-inference'

/**
 * Adapts the OpenRouter model that vieval selected to the provider interface of core-agent.
 *
 * It uses the OpenRouter definition of wow-companion, so the request carries the same reasoning fields as the product.
 */
export async function generationProviderFrom(config: OpenRouterChatModelRuntimeConfig, reasoning: ChatReasoningMode): Promise<GenerationProvider> {
  const definition = getDefinedProvider('openrouter-ai')
  if (!definition)
    throw new Error('The provider registry has no OpenRouter definition')

  const provider = getGenerationProvider(await definition.createProvider({ apiKey: config.apiKey, baseUrl: config.baseURL || undefined }))
  if (!provider)
    throw new Error('The OpenRouter provider does not support generation')

  return withReasoning(provider, { reasoning })
}
