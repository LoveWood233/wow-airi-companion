import { useLocalStorageManualReset } from '@wow-companion/stage-shared/composables'
import { defineStore } from 'pinia'

export const useSettingsAnalytics = defineStore('settings-analytics', () => {
  const analyticsEnabled = useLocalStorageManualReset<boolean>('settings/analytics/enabled', false)

  function resetState() {
    analyticsEnabled.reset()
  }

  return {
    analyticsEnabled,
    resetState,
  }
})
