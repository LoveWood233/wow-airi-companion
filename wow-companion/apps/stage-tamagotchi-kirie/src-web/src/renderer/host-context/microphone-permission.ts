import type { KirieEventaContext } from '@gd-kirie/ipc-eventa'
import type { DeepReadonly, Ref } from 'vue'

import type {
  WowCompanionMicrophonePermissionDecision,
  WowCompanionMicrophonePermissionPromptPayload,
  WowCompanionMicrophonePermissionState,
} from '../../shared/eventa'

import { defineInvoke } from '@moeru/eventa'
import { shallowReadonly, shallowRef } from 'vue'

import {
  wowCompanionMicrophonePermissionGetPrompt,
  wowCompanionMicrophonePermissionGetState,
  wowCompanionMicrophonePermissionPromptDismissed,
  wowCompanionMicrophonePermissionPromptRequested,
  wowCompanionMicrophonePermissionReset,
  wowCompanionMicrophonePermissionResolvePrompt,
  wowCompanionMicrophonePermissionStateChanged,
} from '../../shared/eventa'
import { initializeHostContext } from './owner'

export interface HostMicrophonePermission {
  prompt: DeepReadonly<Ref<WowCompanionMicrophonePermissionPromptPayload | undefined>>
  status: DeepReadonly<Ref<WowCompanionMicrophonePermissionState>>
  refresh: () => Promise<WowCompanionMicrophonePermissionState>
  reset: () => Promise<void>
  resolvePrompt: (decision: WowCompanionMicrophonePermissionDecision) => Promise<void>
}

function createHostMicrophonePermission(context: KirieEventaContext): HostMicrophonePermission {
  const status = shallowRef<WowCompanionMicrophonePermissionState>('not-determined')
  const prompt = shallowRef<WowCompanionMicrophonePermissionPromptPayload>()
  const getState = defineInvoke(context, wowCompanionMicrophonePermissionGetState)
  const getPrompt = defineInvoke(context, wowCompanionMicrophonePermissionGetPrompt)
  const resetPermission = defineInvoke(context, wowCompanionMicrophonePermissionReset)
  const resolvePrompt = defineInvoke(context, wowCompanionMicrophonePermissionResolvePrompt)

  context.on(wowCompanionMicrophonePermissionStateChanged, ({ body }) => {
    if (body?.permission === 'microphone')
      status.value = body.state
  })
  context.on(wowCompanionMicrophonePermissionPromptRequested, ({ body }) => {
    if (body?.permission === 'microphone')
      prompt.value = body
  })
  context.on(wowCompanionMicrophonePermissionPromptDismissed, ({ body }) => {
    if (body?.promptId === prompt.value?.promptId)
      prompt.value = undefined
  })

  async function refresh() {
    const [stateSnapshot, promptSnapshot] = await Promise.all([
      getState({}),
      getPrompt({}),
    ])
    status.value = stateSnapshot.state
    prompt.value = promptSnapshot.promptId
      ? { permission: 'microphone', promptId: promptSnapshot.promptId }
      : undefined
    return stateSnapshot.state
  }

  return {
    prompt: shallowReadonly(prompt),
    status: shallowReadonly(status),
    refresh,
    async reset() {
      const snapshot = await resetPermission({})
      status.value = snapshot.state
    },
    async resolvePrompt(decision) {
      const currentPrompt = prompt.value
      if (!currentPrompt)
        return

      await resolvePrompt({
        decision,
        promptId: currentPrompt.promptId,
      })
      if (prompt.value?.promptId === currentPrompt.promptId)
        prompt.value = undefined
    },
  }
}

let microphonePermission: HostMicrophonePermission | undefined
let microphonePermissionContext: KirieEventaContext | undefined

/** Returns the renderer bridge for wow-companion-owned Kirie microphone permission state. */
export function useHostMicrophonePermission(): HostMicrophonePermission {
  const host = initializeHostContext()
  if (!microphonePermission || microphonePermissionContext !== host.context) {
    microphonePermission = createHostMicrophonePermission(host.context)
    microphonePermissionContext = host.context
  }

  return microphonePermission
}
