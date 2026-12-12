import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  worker: { format: 'es' },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'maplibre', test: /maplibre-gl/ }] },
      },
    },
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'node',
  },
})
