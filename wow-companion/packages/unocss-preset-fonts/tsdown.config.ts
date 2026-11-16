import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: [
    './src/index.ts',
  ],
  noExternal: [
    '@wow-companion/font-cjkfonts-allseto',
    '@wow-companion/font-departure-mono',
    '@wow-companion/font-xiaolai',
  ],
  dts: true,
  sourcemap: true,
})
