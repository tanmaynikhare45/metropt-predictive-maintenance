import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const API_TARGET = process.env.VITE_API_TARGET || 'http://127.0.0.1:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/health': API_TARGET,
      '/config': API_TARGET,
      '/failures': API_TARGET,
      '/latest': API_TARGET,
      '/alerts': API_TARGET,
      '/sensors': API_TARGET,
      '/predictions': API_TARGET,
      '/forecast': API_TARGET,
      '/simulation': API_TARGET,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.js',
    globals: true,
  },
})
