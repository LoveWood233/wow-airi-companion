import process from 'node:process'

import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

// NOTICE:
// This offline tool runs before dependencies are installed, using Node's TypeScript loader.
// Node requires the extension for this unbundled relative source import.
// Source: the direct Node invocation in WOWAddons/Start-WoWCompanion.ps1.
// Remove this suppression if the offline tool becomes a bundled executable.
// eslint-disable-next-line no-restricted-syntax
import { ProfileMigration } from '../src/main/app/profile-migration.ts'

/**
 * Copies a closed profile without opening its databases.
 *
 * Call stack:
 *
 * node scripts/migrate-profile.mjs
 *   -> {@link ProfileMigration.run}
 *     -> verify staged files
 *     -> publish the new profile
 */
async function main() {
  const { values } = parseArgs({
    options: {
      'source': { type: 'string' },
      'target': { type: 'string', default: join(homedir(), '.wow-companion') },
      'source-closed': { type: 'boolean', default: false },
    },
  })
  if (!values.source)
    throw new Error('Pass --source with the closed profile directory')
  const migration = new ProfileMigration()
  const result = await migration.run({
    sourcePath: values.source,
    targetPath: values.target,
    sourceIsOffline: values['source-closed'],
  })
  console.info(JSON.stringify(result))
}

void main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
