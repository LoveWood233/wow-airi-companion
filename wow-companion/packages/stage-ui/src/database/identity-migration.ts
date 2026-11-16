import localforage from 'localforage'
import indexedDbDriver from 'unstorage/drivers/indexedb'

const completionKey = 'wow-companion/identity-migration/v1'
const legacyBrand = 'airi'
const identity = 'wow-companion'
const extensionIdentity = 'wowCompanion'

function migrateValue(value: unknown, parentKey = ''): unknown {
  if (typeof value === 'string') {
    for (const suffix of ['model', 'sherpaw']) {
      const previous = `${legacyBrand}-${suffix}:`
      if (value.startsWith(previous))
        return `${identity}-${suffix}:${value.slice(previous.length)}`
    }
    return value
  }
  if (Array.isArray(value))
    return value.map(item => migrateValue(item))
  if (typeof value !== 'object' || value === null || Object.getPrototypeOf(value) !== Object.prototype)
    return value

  const converted: Record<string, unknown> = {}
  for (const [key, member] of Object.entries(value)) {
    let destination = key
    if (parentKey === 'extensions' && key === legacyBrand) {
      if (Object.hasOwn(value, extensionIdentity))
        continue
      destination = extensionIdentity
    }
    else if (key === `/extensions/${legacyBrand}` || key.startsWith(`/extensions/${legacyBrand}/`)) {
      destination = `/extensions/${extensionIdentity}${key.slice(`/extensions/${legacyBrand}`.length)}`
      if (Object.hasOwn(value, destination))
        continue
    }
    Object.defineProperty(converted, destination, {
      value: migrateValue(member, destination),
      enumerable: true,
      configurable: true,
      writable: true,
    })
  }
  return converted
}

function migrateSavedText(text: string) {
  try {
    return JSON.stringify(migrateValue(JSON.parse(text)))
  }
  catch {
    // Plain strings are also valid storage values. Only known URL schemes change.
    return String(migrateValue(text))
  }
}

function migratePreferences() {
  const entries = Object.keys(localStorage).map(key => [key, localStorage.getItem(key)] as const)
  for (const [key, text] of entries) {
    if (text === null || key === completionKey)
      continue
    if (key.startsWith(`${legacyBrand}-`)) {
      const destination = `${identity}${key.slice(legacyBrand.length)}`
      if (localStorage.getItem(destination) === null)
        localStorage.setItem(destination, migrateSavedText(text))
    }
    else {
      const converted = migrateSavedText(text)
      // Preserve the exact bytes of unchanged values, including tokens and plain prompts.
      let originalValue: unknown = text
      try {
        originalValue = JSON.parse(text)
      }
      catch {
        // Plain strings keep their representation.
      }
      if (JSON.stringify(originalValue) !== JSON.stringify(migrateValue(originalValue)))
        localStorage.setItem(key, converted)
    }
  }
}

async function migrateIndexedRecords() {
  for (const namespace of ['local', 'sync-queue']) {
    const previousBase = `${legacyBrand}-${namespace}`
    const nextBase = `${identity}-${namespace}`
    const source = indexedDbDriver({ base: previousBase })
    const target = indexedDbDriver({ base: nextBase })
    const keys = await source.getKeys!('', {})
    for (const physicalKey of keys) {
      if (typeof physicalKey !== 'string' || !physicalKey.startsWith(`${previousBase}:`))
        continue
      const key = physicalKey.slice(previousBase.length + 1)
      if (await target.hasItem!(key, {}))
        continue
      await target.setItemRaw!(key, migrateValue(await source.getItemRaw!(key, {})), {})
    }
  }
}

async function migrateMedia(databaseNames: Set<string>) {
  for (const [suffix, stores] of [['chat-assets', ['assets']], ['stickers', ['entries', 'images']]] as const) {
    const previousName = `${legacyBrand}-${suffix}`
    if (!databaseNames.has(previousName))
      continue
    for (const storeName of stores) {
      const source = localforage.createInstance({ name: previousName, storeName })
      const target = localforage.createInstance({ name: `${identity}-${suffix}`, storeName })
      const existing = new Set(await target.keys())
      for (const key of await source.keys()) {
        if (!existing.has(key))
          await target.setItem(key, migrateValue(await source.getItem(key)))
      }
    }
  }
}

/**
 * Migrates saved identity keys once before application stores start.
 * An origin-wide lock serializes windows. Old records remain intact, and existing new records always win.
 */
export async function migrateBrowserIdentity() {
  await navigator.locks.request('wow-companion:identity-migration', async () => {
    if (localStorage.getItem(completionKey) === '1')
      return
    const databases = new Set((await indexedDB.databases()).flatMap(database => database.name ? [database.name] : []))
    if (databases.has('keyval-store'))
      await migrateIndexedRecords()
    await migrateMedia(databases)
    migratePreferences()
    localStorage.setItem(completionKey, '1')
  })
}
