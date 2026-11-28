import os from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const tailscaleAddress = Object.values(os.networkInterfaces())
  .flat()
  .find((address) =>
    address &&
    address.family === 'IPv4' &&
    !address.internal &&
    address.address.startsWith('100.') &&
    Number(address.address.split('.')[1]) >= 64 &&
    Number(address.address.split('.')[1]) <= 127
  )?.address

export default defineConfig({
  plugins: [react()],
  server: {
    host: tailscaleAddress || '127.0.0.1',
    port: 3000,
    open: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:7777',
      },
      '/socket.io': {
        target: 'http://127.0.0.1:7777',
        ws: true,
      },
    },
  },
})
