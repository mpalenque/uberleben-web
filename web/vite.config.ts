import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        locura: resolve(__dirname, 'locura.html'),
        control: resolve(__dirname, 'control.html'),
        online: resolve(__dirname, 'online.html'),
        cincuenta: resolve(__dirname, 'cincuenta.html'),
      },
    },
  },
})
