import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { previewAssets } from '../shared/preview-assets.mjs'
import path from 'node:path'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, path.resolve(import.meta.dirname, '../..'), ['GATEWAY_PORT', 'ADMIN_PORT'])
  const proxy = {
    '/api': { target: 'http://127.0.0.1:' + (env.GATEWAY_PORT || 8080), changeOrigin: true },
  }
  const server = { host: '127.0.0.1', port: Number(env.ADMIN_PORT || 3001), strictPort: true, proxy }
  return {
    plugins: [
      previewAssets,
      vue(),
      Components({ dts: false, resolvers: [ElementPlusResolver({ importStyle: command === 'serve' ? false : 'css' })] }),
    ],
    resolve: {
      dedupe: ['vue', 'element-plus'],
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
      },
    },
    optimizeDeps: {
      include: ['element-plus/es', 'element-plus/es/locale/lang/zh-cn', '@element-plus/icons-vue'],
    },
    server: { ...server, fs: { allow: [import.meta.dirname, path.resolve(import.meta.dirname, '../shared')] } },
    preview: { host: server.host, proxy },
  }
})
