import workerURL from '@sherpaw/xsai-transcription/worker?worker&url'
import messages from '@wow-companion/i18n/locales'

import { resolveSupportedLocale } from '@wow-companion/i18n'
import { createSherpawTranscriptionDefinition } from '@wow-companion/provider-inference'
import { isStageCapacitor } from '@wow-companion/stage-shared'

import { defineProvider } from '../registry'
import { fetchSherpawModel } from './model-assets'
import { sherpawModelResources } from './model-resources'

export { executeSherpawStream, SHERPAW_TRANSCRIPTION_PROVIDER_ID } from '@wow-companion/provider-inference'

function getInterfaceLanguage(): string {
  const language = globalThis.localStorage?.getItem('settings/language') || globalThis.navigator?.language || 'en'
  return resolveSupportedLocale(language, Object.keys(messages))
}

function isMobile(): boolean {
  return isStageCapacitor() || (globalThis.matchMedia?.('(max-width: 767px)').matches ?? false)
}

export const providerSherpawTranscription = defineProvider({
  ...createSherpawTranscriptionDefinition({
    models: sherpawModelResources,
    workerURL,
    fetchModel: fetchSherpawModel,
    getInterfaceLanguage,
    isMobile,
  }),
  // The settings live in the Hearing module, not under /settings/providers.
  to: '/settings/modules/hearing/transcriber',
  views: {
    hearing: () => import('./hearing-settings.vue'),
  },
})
