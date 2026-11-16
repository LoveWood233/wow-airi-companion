<script setup lang="ts">
import AccountSettingsPage from '@wow-companion/stage-pages/pages/settings/account/account-settings-page.vue'

import { useHostAuth } from '@wow-companion/stage-host-context'
import { signOut } from '@wow-companion/stage-ui/libs/auth'
import { useRouter } from 'vue-router'

const router = useRouter()
const { logout, startLogin } = useHostAuth()

async function handleLogin() {
  await startLogin()
}

async function handleLogout() {
  await signOut()
  await logout()
  router.push('/settings')
}
</script>

<template>
  <AccountSettingsPage @login="handleLogin" @logout="handleLogout" />
</template>

<route lang="yaml">
meta:
  layout: settings
  titleKey: settings.pages.account.title
  subtitleKey: settings.title
  descriptionKey: settings.pages.account.description
  icon: i-solar:user-circle-bold-duotone
  settingsEntry: false
  order: 0
  stageTransition:
    name: slide
</route>
