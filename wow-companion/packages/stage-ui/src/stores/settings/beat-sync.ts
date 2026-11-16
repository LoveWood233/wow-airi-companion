import type { AnalyserWorkletParameters, BeatSyncSpectrumScale } from '@wow-companion/stage-shared/beat-sync'

import { DEFAULT_BEAT_SYNC_PARAMETERS } from '@wow-companion/stage-shared/beat-sync'
import { useLocalStorageManualReset } from '@wow-companion/stage-shared/composables'
import { defineStore } from 'pinia'

export const useSettingsBeatSync = defineStore('settings-beat-sync', () => {
  const parameters = useLocalStorageManualReset<AnalyserWorkletParameters>(
    'settings/beat-sync/parameters',
    { ...DEFAULT_BEAT_SYNC_PARAMETERS },
  )
  const spectrumScale = useLocalStorageManualReset<BeatSyncSpectrumScale>(
    'settings/beat-sync/spectrum-scale',
    'logarithm',
  )

  function resetState() {
    parameters.reset()
    spectrumScale.reset()
  }

  return {
    parameters,
    spectrumScale,
    resetState,
  }
})
