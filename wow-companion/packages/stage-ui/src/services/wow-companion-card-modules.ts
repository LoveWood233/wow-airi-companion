import type { WowCompanionExtension } from '../types/wow-companion-card'

/** Persisted defaults, separate from the selections applied by the active card. */
export type CardModuleDefaults = Pick<WowCompanionExtension['modules'], 'consciousness' | 'vision' | 'speech'>

/**
 * Resolves a card selection without borrowing a model from another provider.
 * An empty model remains unconfigured when the card changes provider.
 * The caller must ask for a model or use that provider's own default.
 */
export function resolveModuleSelection(
  selection: WowCompanionExtension['modules']['consciousness'],
  defaults: WowCompanionExtension['modules']['consciousness'],
): WowCompanionExtension['modules']['consciousness'] {
  const provider = selection.provider || defaults.provider
  const model = selection.model || (provider === defaults.provider ? defaults.model : '')
  return { provider, model }
}
