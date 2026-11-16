import { expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-vue'
import { defineComponent, h, onMounted } from 'vue'
import { createMemoryHistory, createRouter, createWebHistory, RouterView } from 'vue-router'

import { useWowCompanionCardEditorPage } from './use-wow-companion-card-editor-page'

it('blocks route changes until the user discards dirty card edits', async () => {
  let editorPage: ReturnType<typeof useWowCompanionCardEditorPage> | undefined
  const editorRoute = defineComponent({
    setup() {
      editorPage = useWowCompanionCardEditorPage()
      onMounted(() => {
        editorPage!.isDirty.value = true
      })
      return () => h('div', 'Editor')
    },
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/edit', component: editorRoute },
      { path: '/list', component: { template: '<div>List</div>' } },
    ],
  })

  await router.push('/edit')
  render(defineComponent(() => () => h(RouterView)), {
    global: {
      plugins: [router],
    },
  })

  await vi.waitFor(() => expect(editorPage?.isDirty.value).toBe(true))
  await router.push('/list')

  expect(router.currentRoute.value.path).toBe('/edit')
  expect(editorPage?.showUnsavedChangesDialog.value).toBe(true)

  editorPage?.handleDiscardChanges()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/list'))
})

it('returns to the list without leaving a duplicate history entry', async () => {
  let editorPage: ReturnType<typeof useWowCompanionCardEditorPage> | undefined
  const editorRoute = defineComponent({
    setup() {
      editorPage = useWowCompanionCardEditorPage()
      return () => h('div', 'Editor')
    },
  })
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/before', component: { template: '<div>Before</div>' } },
      { path: '/settings/wow-companion-card', component: { template: '<div>List</div>' } },
      { path: '/settings/wow-companion-card/:cardId/edit', component: editorRoute },
    ],
  })

  await router.push('/before')
  await router.push('/settings/wow-companion-card')
  await router.push('/settings/wow-companion-card/card-1/edit')
  render(defineComponent(() => () => h(RouterView)), {
    global: {
      plugins: [router],
    },
  })

  await vi.waitFor(() => expect(editorPage).toBeDefined())
  editorPage?.handleBack()

  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/settings/wow-companion-card'))

  router.back()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/before'))
})
