import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

function normalizeForPrefixMatch(targetPath: string): string {
  return targetPath.replace(/\\/g, '/').toLowerCase()
}

const distDir = normalizeForPrefixMatch(
  path.resolve(import.meta.dirname, 'dist'),
)
const eirFixturesDir = normalizeForPrefixMatch(
  path.resolve(import.meta.dirname, 'public/eir-fixtures'),
)
const templatesDir = normalizeForPrefixMatch(
  path.resolve(import.meta.dirname, 'public/templates'),
)

function isIgnoredBuildOrStaticAsset(watchedPath: string): boolean {
  const normalized = normalizeForPrefixMatch(watchedPath)
  return (
    normalized === distDir ||
    normalized.startsWith(`${distDir}/`) ||
    normalized === eirFixturesDir ||
    normalized.startsWith(`${eirFixturesDir}/`) ||
    normalized === templatesDir ||
    normalized.startsWith(`${templatesDir}/`)
  )
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    watch: {
      // Vite 8 passes disableGlobbing: true to Chokidar and escapes paths with `(1)`,
      // which leaves Windows dist/ and public/eir-fixtures/*.pdf watched unless matched explicitly.
      ignored: [
        '**/dist/**',
        '**/public/eir-fixtures/**',
        '**/public/templates/**',
        isIgnoredBuildOrStaticAsset,
      ],
    },
  },
})
