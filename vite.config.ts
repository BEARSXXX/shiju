import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({ plugins: [vue()], resolve: { alias: { '@runtime': fileURLToPath(new URL('./src/api.ts', import.meta.url)) } }, server: { proxy: { '/api': 'http://127.0.0.1:18765' } } })
