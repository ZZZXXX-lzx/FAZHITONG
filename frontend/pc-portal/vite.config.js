import {readFileSync} from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { previewAssets } from '../shared/preview-assets.mjs'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

const chi=path.resolve(import.meta.dirname,'node_modules/@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz')
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, path.resolve(import.meta.dirname, '../..'), ['GATEWAY_PORT', 'PC_PORTAL_PORT'])
  const proxy = {
    '/api': { target: 'http://127.0.0.1:' + (env.GATEWAY_PORT || 8080), changeOrigin: true },
  }
  const server = { host: '127.0.0.1', port: Number(env.PC_PORTAL_PORT || 3000), strictPort: true, proxy }
  return {
    plugins: [
      previewAssets,
      {
        name: 'local-chinese-ocr',
        generateBundle(){
          this.emitFile({type:'asset',fileName:'ocr/chi_sim.traineddata.gz',source:readFileSync(chi)})
        },
        configureServer(server){
          server.middlewares.use('/ocr/chi_sim.traineddata.gz',(_,res)=>res.end(readFileSync(chi)))
        }
      },
      vue(),
      Components({ dts: false, resolvers: [ElementPlusResolver({ importStyle: command === 'serve' ? false : 'css' })] }),
      mode !== 'desktop' && mode !== 'mobile' && VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'pwa-192x192.svg', 'pwa-512x512.svg'],
        manifest: {
          name: '法智通 - 智能法律服务平台',
          short_name: '法智通',
          description: 'AI驱动的一站式法律解决方案',
          theme_color: '#07594f',
          background_color: '#07594f',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          icons: [
            { src: '/pwa-192x192.svg', sizes: '192x192', type: 'image/svg+xml' },
            { src: '/pwa-512x512.svg', sizes: '512x512', type: 'image/svg+xml' },
            { src: '/pwa-512x512.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'maskable' },
          ],
        },
        workbox: {
          importScripts: ['/device-push.js'],
          globIgnores: ['**/tesseract-core*.js','**/worker.min-*.js'],
          // Fresh HTML on reload, with a precached shell only when offline.
          navigateFallback: null,
          directoryIndex: null,
          globPatterns: ['**/*.{js,css,html,jpg,svg,png,ico,woff2}'],
          runtimeCaching: [
            {
              // Never replay authenticated responses across user sessions.
              urlPattern: ({ url }) => /^\/api(?:\/|$)/.test(url.pathname),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({ request, sameOrigin }) => sameOrigin && request.mode === 'navigate',
              handler: 'NetworkOnly',
              options: { precacheFallback: { fallbackURL: '/index.html' } },
            },
          ],
        },
      }),
    ],
    resolve: {
      dedupe: ['vue', 'element-plus'],
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
      },
    },
    optimizeDeps: {
      include: ['element-plus/es', 'element-plus/es/locale/lang/zh-cn', '@element-plus/icons-vue', 'docx', 'diff'],
    },
    server: { ...server, fs: { allow: [import.meta.dirname, path.resolve(import.meta.dirname, '../shared')] } },
    preview: { host: server.host, proxy },
  }
})
