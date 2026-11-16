import { Buffer } from 'node:buffer'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { assertProfileMigrationComplete, ProfileMigration } from './profile-migration'

describe('offline profile migration', () => {
  let directory: string
  let sourcePath: string
  let targetPath: string
  const migration = new ProfileMigration()

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'wow-companion-profile-migration-'))
    sourcePath = join(directory, 'previous-profile')
    targetPath = join(directory, 'new-profile')
    await mkdir(sourcePath)
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('copies databases, SQLite sidecars, and empty directories while retaining the source', async () => {
    await mkdir(join(sourcePath, 'Local Storage', 'leveldb'), { recursive: true })
    await mkdir(join(sourcePath, 'empty'))
    const bytes = Buffer.from([0, 255, 1, 128, 0, 42])
    await writeFile(join(sourcePath, 'Local Storage', 'leveldb', 'data.ldb'), bytes)
    await writeFile(join(sourcePath, 'wow-companion-items.sqlite-wal'), bytes)
    await writeFile(join(sourcePath, 'app-config.json'), '{"setting":"preserved"}')
    await writeFile(join(sourcePath, 'lockfile'), '')

    const result = await migration.run({ sourcePath, targetPath, sourceIsOffline: true })

    expect(result.status).toBe('copied')
    expect(result.files).toBe(3)
    expect(await readFile(join(targetPath, 'Local Storage', 'leveldb', 'data.ldb'))).toEqual(bytes)
    expect(await readFile(join(targetPath, 'wow-companion-items.sqlite-wal'))).toEqual(bytes)
    expect(await readFile(join(sourcePath, 'app-config.json'), 'utf8')).toBe('{"setting":"preserved"}')
    expect(await readdir(join(targetPath, 'empty'))).toEqual([])
    expect(await readdir(targetPath)).not.toContain('lockfile')
    expect(await readdir(targetPath)).toContain('wow-companion-identity-migration.json')
  })

  it('requires the caller to confirm the source is closed before copying', async () => {
    await expect(migration.run({ sourcePath, targetPath })).rejects.toThrow('Close all source profile processes')
    expect(await readdir(directory)).toEqual(['previous-profile'])
  })

  it('preserves an existing destination and makes a second run harmless', async () => {
    await writeFile(join(sourcePath, 'settings.json'), 'previous')
    await migration.run({ sourcePath, targetPath, sourceIsOffline: true })
    await writeFile(join(targetPath, 'settings.json'), 'current')

    expect((await migration.run({ sourcePath, targetPath, sourceIsOffline: true })).status).toBe('target-exists')
    expect(await readFile(join(targetPath, 'settings.json'), 'utf8')).toBe('current')
    expect(await readFile(join(sourcePath, 'settings.json'), 'utf8')).toBe('previous')
  })

  it('accepts an empty destination but rejects nested profile paths', async () => {
    await mkdir(targetPath)
    expect((await migration.run({ sourcePath, targetPath, sourceIsOffline: true })).status).toBe('copied')
    await expect(migration.run({ sourcePath, targetPath: join(sourcePath, 'nested'), sourceIsOffline: true })).rejects.toThrow('separate source')
    await expect(migration.run({ sourcePath, targetPath: directory, sourceIsOffline: true })).rejects.toThrow('separate source')
  })

  it('rejects a source junction without copying data from its target', async () => {
    const outside = join(directory, 'outside')
    await mkdir(outside)
    await writeFile(join(outside, 'private.json'), 'outside')
    await symlink(outside, join(sourcePath, 'linked'), 'junction')

    await expect(migration.run({ sourcePath, targetPath, sourceIsOffline: true })).rejects.toThrow('symbolic link')
    expect(await readdir(directory)).not.toContain('new-profile')
    expect((await readdir(directory)).some(name => name.includes('-migration-'))).toBe(false)
    expect(await readFile(join(outside, 'private.json'), 'utf8')).toBe('outside')
  })

  it('reports an absent source without creating a destination', async () => {
    await rm(sourcePath, { recursive: true })
    expect((await migration.run({ sourcePath, targetPath, sourceIsOffline: true })).status).toBe('source-missing')
    expect(await readdir(directory)).toEqual([])
  })

  it('blocks an empty default profile when old data exists and accepts a completed copy', async () => {
    const home = join(directory, 'home')
    const appData = join(directory, 'app-data')
    const previous = join(home, '.airi-wow-companion')
    const next = join(home, '.wow-companion')
    await mkdir(previous, { recursive: true })
    await writeFile(join(previous, 'app-config.json'), '{}')

    expect(() => assertProfileMigrationComplete(next, home, appData)).toThrow('offline profile migration')
    expect(() => assertProfileMigrationComplete(targetPath, home, appData)).not.toThrow()
    await migration.run({ sourcePath: previous, targetPath: next, sourceIsOffline: true })
    expect(() => assertProfileMigrationComplete(next, home, appData)).not.toThrow()
  })
})
