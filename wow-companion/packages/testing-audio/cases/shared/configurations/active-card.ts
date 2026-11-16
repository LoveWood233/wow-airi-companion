import type { WowCompanionCard, WowCompanionExtension } from '@wow-companion/stage-ui/types'

import type { AudioInputSession } from '../../../src/types'

type ActiveCardModules = Partial<Pick<WowCompanionExtension['modules'], 'consciousness' | 'speech'>>

/** Updates Provider selections that the active wow-companion Card reapplies during application startup. */
export async function configureActiveCardModules(
  runtime: AudioInputSession,
  modules: ActiveCardModules,
): Promise<void> {
  await runtime.runtimePage.evaluate(({ configuredModules }) => {
    const serializedCards = localStorage.getItem('wow-companion-cards')
    if (!serializedCards)
      throw new Error('The wow-companion Card store is not initialized.')

    // The active Character is runtime state. Audio test sessions configure the
    // built-in startup Character before the application creates its stores.
    const activeCardId = 'default'
    const cards = JSON.parse(serializedCards) as Array<[string, WowCompanionCard]>
    const activeCard = cards.find(([cardId]) => cardId === activeCardId)?.[1]
    if (!activeCard)
      throw new Error(`The active wow-companion Card "${activeCardId}" does not exist.`)

    const currentModules = activeCard.extensions.wowCompanion.modules
    activeCard.extensions.wowCompanion.modules = {
      ...currentModules,
      ...(configuredModules.consciousness
        ? { consciousness: configuredModules.consciousness }
        : {}),
      ...(configuredModules.speech
        ? { speech: { ...currentModules.speech, ...configuredModules.speech } }
        : {}),
    }
    localStorage.setItem('wow-companion-cards', JSON.stringify(cards))
  }, { configuredModules: modules })
}
