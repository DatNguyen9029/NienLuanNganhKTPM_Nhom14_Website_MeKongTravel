import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { destinationImagePreviewPlugin } from './dev/destination-image-preview.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'API_PROXY_TARGET')
  const proxy = {
    '/api': {
      target: process.env.API_PROXY_TARGET || env.API_PROXY_TARGET || 'http://localhost:3001',
      changeOrigin: true,
    },
  }
  return {
    plugins: [react(), destinationImagePreviewPlugin()],
    server: { proxy },
    preview: { proxy },
  }
})
