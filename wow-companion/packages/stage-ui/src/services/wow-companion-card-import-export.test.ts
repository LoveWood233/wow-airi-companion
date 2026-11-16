import type { ccv3 } from '@wow-companion/ccc'

import type { WowCompanionCard, WowCompanionExtension } from '../types/wow-companion-card'

import JSZip from 'jszip'

import { exportToJSON } from '@wow-companion/ccc'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DisplayModelFormat, useDisplayModelsStore } from '../stores/display-models'
import { exportWowCompanionCardPackage, importWowCompanionCardPackage } from './wow-companion-card-import-export'

describe('wow-companion card package import/export', () => {
  it('preserves all configured wake pronunciations while excluding local conflict ownership', async () => {
    setActivePinia(createPinia())
    const displayModelsStore = useDisplayModelsStore()
    const card = createCard()
    card.extensions.wowCompanion.defaultAvatarModelId = undefined
    card.extensions.wowCompanion.wakeWords = [{ text: 'wow-companion', modelId: 'kws-vocabulary', pronunciations: [['a', 'ri'], ['ai', 'li']] }]
    const exported = await exportWowCompanionCardPackage({ card, displayModelsStore })
    const imported = await importWowCompanionCardPackage({ file: new File([exported], 'voice-card.zip'), displayModelsStore })
    expect(wowCompanionFrom(imported).wakeWords).toEqual(card.extensions.wowCompanion.wakeWords)
    expect(wowCompanionFrom(imported)).not.toHaveProperty('pronunciationOwners')
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    vi.unstubAllGlobals()
  })

  it('exports shareable fields, sanitizes runtime state, and restores display models', async () => {
    const displayModelsStore = useDisplayModelsStore()
    const fetch = vi.fn(async () => new Response('preset-vrm-model'))
    vi.stubGlobal('fetch', fetch)
    vi.spyOn(displayModelsStore, 'getDisplayModel').mockResolvedValue({
      id: 'preset-vrm-1',
      format: DisplayModelFormat.VRM,
      type: 'url' as const,
      url: '/assets/avatar.vrm',
      name: 'AvatarSample_A',
      importedAt: 1,
    })
    mockAddDisplayModel(displayModelsStore, 'display-model-imported')

    const exported = await exportWowCompanionCardPackage({ card: createCard(), displayModelsStore })
    const zip = await JSZip.loadAsync(await exported.arrayBuffer())
    const cardJson = await readJson<ccv3.CharacterCardV3>(zip, 'card.json')
    const imported = await importWowCompanionCardPackage({ file: new File([exported], 'card.zip'), displayModelsStore })
    const wowCompanion = wowCompanionFrom(cardJson)

    expect(fetch).toHaveBeenCalledWith('/assets/avatar.vrm')
    expect(await readJson(zip, 'manifest.json')).toMatchObject({ format: 'wow-companion-character-card', version: 1, resources: { displayModel: { path: 'models/body-model.vrm', format: DisplayModelFormat.VRM, name: 'AvatarSample_A.vrm' } } })
    expect(await zip.file('models/body-model.vrm')?.async('string')).toBe('preset-vrm-model')
    expect(cardJson.data).toMatchObject({ name: 'wow-companion / Test Card', creator: '', tags: [], mes_example: '' })
    expect(wowCompanion.modules).toMatchObject({ consciousness: { provider: 'openai', model: 'gpt-4o' }, speech: { provider: 'elevenlabs', model: 'eleven', voice_id: 'alloy' } })
    expect(wowCompanion.modules).not.toHaveProperty('activeBackgroundId')
    expect(wowCompanion.modules.artistry).not.toHaveProperty('workflowId')
    expect(wowCompanion.agents).toEqual({})
    expect(displayModelsStore.addDisplayModel).toHaveBeenCalledWith(DisplayModelFormat.VRM, expect.objectContaining({ name: 'AvatarSample_A.vrm' }))
    expect(wowCompanionFrom(imported).avatarModels[0]).toMatchObject({ displayModelId: 'display-model-imported', type: 'vrm' })
    expect(wowCompanionFrom(imported).defaultAvatarModelId).toBe(wowCompanionFrom(imported).avatarModels[0].id)
  })

  it('keeps the selected Live2D control policy through package transfer', async () => {
    const displayModelsStore = useDisplayModelsStore()
    const card = createCard('local-live2d')
    card.extensions.wowCompanion.avatarModels = [{
      id: 'selected-avatar-model',
      displayModelId: 'local-live2d',
      type: 'live2d',
      config: { controls: {
        disabledExpressions: ['smile'],
        disabledMotions: ['motions/idle.motion3.json'],
      } },
    }]
    vi.spyOn(displayModelsStore, 'getDisplayModel').mockResolvedValue({
      id: 'local-live2d',
      format: DisplayModelFormat.Live2dZip,
      type: 'file',
      file: new File(['live2d-archive'], 'model.zip'),
      name: 'model.zip',
      importedAt: 1,
    })
    mockAddDisplayModel(displayModelsStore, 'imported-live2d')

    const exported = await exportWowCompanionCardPackage({ card, displayModelsStore })
    const zip = await JSZip.loadAsync(await exported.arrayBuffer())
    expect(await readJson(zip, 'manifest.json')).toMatchObject({
      resources: { displayModel: { controls: {
        disabledExpressions: ['smile'],
        disabledMotions: ['motions/idle.motion3.json'],
      } } },
    })
    expect(wowCompanionFrom(await readJson<ccv3.CharacterCardV3>(zip, 'card.json')).avatarModels).toEqual([])

    const imported = await importWowCompanionCardPackage({ file: new File([exported], 'card.zip'), displayModelsStore })
    expect(wowCompanionFrom(imported).avatarModels[0]).toMatchObject({
      displayModelId: 'imported-live2d',
      type: 'live2d',
      config: { controls: {
        disabledExpressions: ['smile'],
        disabledMotions: ['motions/idle.motion3.json'],
      } },
    })
    expect(wowCompanionFrom(imported).avatarModels[0].id).not.toBe('selected-avatar-model')
  })

  it('applies the share-field whitelist to externally edited package JSON', async () => {
    const displayModelsStore = useDisplayModelsStore()
    const source = exportToJSON(createCard('preset-live2d-1'))
    source.data.extensions.third_party = { token: 'do-not-import' }

    const imported = await importWowCompanionCardPackage({
      file: await packageFile(source),
      displayModelsStore,
    })
    const wowCompanion = wowCompanionFrom(imported)

    expect(imported.data).toMatchObject({
      name: 'wow-companion / Test Card',
      nickname: 'Tester',
      character_version: '1.2.3',
      description: 'Description',
      creator: '',
      tags: [],
      mes_example: '',
    })
    expect(imported.data.extensions).not.toHaveProperty('third_party')
    expect(wowCompanion.modules).not.toHaveProperty('activeBackgroundId')
    expect(wowCompanion.modules.artistry).not.toHaveProperty('workflowId')
    expect(wowCompanion.agents).toEqual({})
  })

  it('classifies invalid packages', async () => {
    const emptyZip = new JSZip()
    const invalidJsonZip = new JSZip()
    const displayModelsStore = useDisplayModelsStore()
    invalidJsonZip.file('manifest.json', '{')
    const cases = [
      [new File(['not zip'], 'card.zip'), { code: 'invalid-file', message: 'Invalid zip file' }],
      [new File([await emptyZip.generateAsync({ type: 'arraybuffer' })], 'empty.zip'), { code: 'missing-file' }],
      [new File([await invalidJsonZip.generateAsync({ type: 'arraybuffer' })], 'invalid-json.zip'), { cause: expect.any(SyntaxError), code: 'invalid-file' }],
      [await packageFile(exportToJSON(createCard()), { version: 2 }), { code: 'invalid-file' }],
    ] as const

    for (const [file, expected] of cases)
      await expect(importWowCompanionCardPackage({ file, displayModelsStore })).rejects.toMatchObject(expected)
  })

  it('preserves Tachie archives and their compound extension', async () => {
    const displayModelsStore = useDisplayModelsStore()
    vi.spyOn(displayModelsStore, 'getDisplayModel').mockResolvedValue({
      id: 'tachie-model',
      format: DisplayModelFormat.TachieZip,
      type: 'file',
      file: new File(['tachie-model'], 'character.tachie.zip'),
      name: 'character.tachie.zip',
      importedAt: 1,
    })
    mockAddDisplayModel(displayModelsStore, 'imported-tachie')

    const exported = await exportWowCompanionCardPackage({
      card: createCard('tachie-model'),
      displayModelsStore,
    })
    const zip = await JSZip.loadAsync(await exported.arrayBuffer())
    const imported = await importWowCompanionCardPackage({
      file: new File([exported], 'card.zip'),
      displayModelsStore,
    })

    expect(await readJson(zip, 'manifest.json')).toMatchObject({
      resources: {
        displayModel: {
          path: 'models/body-model.tachie.zip',
          format: DisplayModelFormat.TachieZip,
          name: 'character.tachie.zip',
        },
      },
    })
    expect(await zip.file('models/body-model.tachie.zip')?.async('string')).toBe('tachie-model')
    expect(displayModelsStore.addDisplayModel).toHaveBeenCalledWith(
      DisplayModelFormat.TachieZip,
      expect.objectContaining({ name: 'character.tachie.zip' }),
    )
    expect(wowCompanionFrom(imported).avatarModels[0]).toMatchObject({ displayModelId: 'imported-tachie', type: 'tachie' })
    expect(wowCompanionFrom(imported).defaultAvatarModelId).toBe(wowCompanionFrom(imported).avatarModels[0].id)
  })
})

function mockAddDisplayModel(store: ReturnType<typeof useDisplayModelsStore>, id = 'unused') {
  return vi.spyOn(store, 'addDisplayModel').mockImplementation(async (format, file) => ({
    id,
    format,
    type: 'file' as const,
    file,
    name: file.name,
    importedAt: 1,
  }))
}

function createCard(displayModelId = 'preset-vrm-1'): WowCompanionCard {
  return {
    name: 'wow-companion / Test Card',
    nickname: 'Tester',
    version: '1.2.3',
    description: 'Description',
    creator: 'Hidden creator',
    messageExample: [['{{user}}: hidden']],
    tags: ['hidden'],
    extensions: {
      wowCompanion: {
        avatarModels: [{ id: 'selected-avatar-model', displayModelId, type: displayModelId === 'tachie-model' ? 'tachie' : 'vrm', config: {} }],
        defaultAvatarModelId: 'selected-avatar-model',
        modules: {
          consciousness: { provider: 'openai', model: 'gpt-4o' },
          vision: { provider: 'ollama', model: 'llava' },
          speech: { provider: 'elevenlabs', model: 'eleven', voice_id: 'alloy', pitch: 1 },
          activeBackgroundId: 'background-secret',
          artistry: { provider: 'replicate', model: 'flux', workflowId: 'workflow-secret' },
        },
        agents: { minecraft: { prompt: 'secret', enabled: true } },
      },
    },
  }
}

async function packageFile(cardJson: ccv3.CharacterCardV3, manifestOverrides: Record<string, unknown> = {}) {
  const zip = new JSZip()
  zip.file('manifest.json', JSON.stringify({
    format: 'wow-companion-character-card',
    version: 1,
    card: { path: 'card.json', spec: 'chara_card_v3' },
    ...manifestOverrides,
  }))
  zip.file('card.json', JSON.stringify(cardJson))
  return new File([await zip.generateAsync({ type: 'arraybuffer' })], 'card.zip')
}

async function readJson<T = Record<string, unknown>>(zip: JSZip, path: string): Promise<T> {
  return JSON.parse(await zip.file(path)!.async('string')) as T
}

function wowCompanionFrom(card: ccv3.CharacterCardV3): WowCompanionExtension {
  return card.data.extensions.wowCompanion as WowCompanionExtension
}
