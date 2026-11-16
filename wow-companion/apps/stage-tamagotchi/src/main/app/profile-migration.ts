import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, existsSync, readdirSync } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

interface ProfileMigrationOptions {
  sourcePath: string
  targetPath: string
  /** The caller must close every source profile owner before it sets this flag. @default false */
  sourceIsOffline?: boolean
}

interface FileEntry {
  path: string
  bytes: number
  modified: number
}

interface ProfileMigrationResult {
  status: 'copied' | 'source-missing' | 'target-exists'
  sourcePath: string
  targetPath: string
  files: number
}

const rootLockNames = new Set(['lockfile', 'SingletonLock', 'SingletonCookie', 'SingletonSocket'])
const receiptName = 'wow-companion-identity-migration.json'

/**
 * Prevents an unprepared default profile from hiding an existing installation's saved data.
 * Explicit custom profiles remain independent. Migration must finish before Electron opens the new default profile.
 */
export function assertProfileMigrationComplete(targetPath: string, homePath: string, appDataPath: string) {
  const defaultPath = join(homePath, '.wow-companion')
  if (resolve(targetPath) !== resolve(defaultPath))
    return
  if (existsSync(defaultPath) && readdirSync(defaultPath).some(name => !rootLockNames.has(name)))
    return
  for (const previous of [join(homePath, '.airi-wow-companion'), join(appDataPath, '@proj-airi', 'stage-tamagotchi')]) {
    if (!existsSync(previous) || readdirSync(previous).length === 0)
      continue
    throw new Error(`Saved data exists at ${previous}. Close the previous application and run the offline profile migration to ${defaultPath}. The source profile will remain available for rollback.`)
  }
}

async function statIfPresent(path: string) {
  try {
    return await lstat(path)
  }
  catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return undefined
    throw error
  }
}

function isWithin(parent: string, child: string) {
  const path = relative(parent, child)
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`))
}

async function inventory(root: string, directory = ''): Promise<FileEntry[]> {
  const entries: FileEntry[] = []
  for (const name of (await readdir(join(root, directory))).sort()) {
    if (!directory && rootLockNames.has(name))
      continue
    const path = directory ? join(directory, name) : name
    const info = await lstat(join(root, path))
    if (info.isSymbolicLink())
      throw new Error(`Profile migration cannot copy a symbolic link: ${path}`)
    if (info.isDirectory()) {
      entries.push({ path: `${path}${sep}`, bytes: 0, modified: info.mtimeMs })
      entries.push(...await inventory(root, path))
    }
    else if (info.isFile()) {
      entries.push({ path, bytes: info.size, modified: info.mtimeMs })
    }
    else {
      throw new Error(`Profile migration cannot copy a special file: ${path}`)
    }
  }
  return entries
}

async function digest(path: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path))
    hash.update(chunk)
  return hash.digest('hex')
}

/**
 * Copies a closed profile through a verified staging directory, while retaining the source for rollback.
 * Existing destination data is authoritative. This boundary never merges profiles or opens browser databases.
 */
export class ProfileMigration {
  async run(options: ProfileMigrationOptions): Promise<ProfileMigrationResult> {
    const sourcePath = resolve(options.sourcePath)
    const targetPath = resolve(options.targetPath)
    if (isWithin(sourcePath, targetPath) || isWithin(targetPath, sourcePath))
      throw new Error('Profile migration requires separate source and destination directories')
    const result = { sourcePath, targetPath, files: 0 }
    const sourceInfo = await statIfPresent(sourcePath)
    if (!sourceInfo)
      return { ...result, status: 'source-missing' }
    if (!sourceInfo.isDirectory() || sourceInfo.isSymbolicLink())
      throw new Error('The source profile must be a regular directory')

    const targetInfo = await statIfPresent(targetPath)
    if (targetInfo && (!targetInfo.isDirectory() || targetInfo.isSymbolicLink()))
      throw new Error('The destination profile must be a regular directory')
    if (targetInfo && (await readdir(targetPath)).length > 0)
      return { ...result, status: 'target-exists' }
    if (!options.sourceIsOffline)
      throw new Error('Close all source profile processes before starting profile migration')

    const parent = dirname(targetPath)
    await mkdir(parent, { recursive: true })
    const actualSource = await realpath(sourcePath)
    const actualTarget = join(await realpath(parent), basename(targetPath))
    if (isWithin(actualSource, actualTarget) || isWithin(actualTarget, actualSource))
      throw new Error('Profile migration paths resolve to overlapping directories')
    const staging = join(parent, `.${basename(targetPath)}-migration-${randomUUID()}`)
    await mkdir(staging)
    try {
      const before = await inventory(sourcePath)
      for (const entry of before) {
        const destination = join(staging, entry.path)
        if (entry.path.endsWith(sep)) {
          await mkdir(destination, { recursive: true })
          continue
        }
        const source = join(sourcePath, entry.path)
        await copyFile(source, destination)
        if (await digest(source) !== await digest(destination))
          throw new Error(`The source profile changed while copying: ${entry.path}`)
        result.files++
      }
      if (JSON.stringify(before) !== JSON.stringify(await inventory(sourcePath)))
        throw new Error('The source profile changed during migration. Close its processes and try again')
      await writeFile(join(staging, receiptName), JSON.stringify({
        version: 1,
        sourcePath,
        completedAt: new Date().toISOString(),
        files: result.files,
      }), { flag: 'wx' })

      // An empty directory is the only destination that this operation can remove.
      // A concurrent creator makes rmdir or rename fail instead of replacing its data.
      if (await statIfPresent(targetPath))
        await rmdir(targetPath)
      await rename(staging, targetPath)
      return { ...result, status: 'copied' }
    }
    finally {
      // The unique staging path is a direct child of the verified destination parent.
      await rm(staging, { recursive: true, force: true })
    }
  }
}
