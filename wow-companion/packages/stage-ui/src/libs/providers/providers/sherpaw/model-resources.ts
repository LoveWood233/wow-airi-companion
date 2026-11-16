import type { SherpawModelResource } from '@wow-companion/provider-inference'

import { sherpawModels } from '@wow-companion/provider-inference'
import { assets } from '@wow-companion/vite-plugin-sherpaw/assets'

/** Models that the host exposes as bundled files or pinned remote downloads. */
export const sherpawModelResources: SherpawModelResource[] = Object.values(sherpawModels).flatMap((model) => {
  const files = assets[model.id]
  return files ? [{ model, files }] : []
})

export const availableSherpawModels = sherpawModelResources.map(({ model }) => model)
