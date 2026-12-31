const path = require('node:path')

async function buildRenderer(target) {
  if (!['desktop', 'admin', 'mobile'].includes(target)) throw new Error('请指定 desktop、admin 或 mobile')
  process.chdir(path.resolve(__dirname, target === 'admin' ? '../../admin' : '..'))
  const { build, loadEnv } = await import('vite')
  const mode = target === 'mobile' ? 'mobile' : 'desktop'
  if (mode === 'mobile' && process.argv.includes('--setup')) {
    process.env.VITE_API_BASE = 'setup'
  } else if (mode === 'mobile') {
    // Android serves the bundled UI at https://localhost without Vite's /api proxy.
    const api = loadEnv(mode, process.cwd()).VITE_API_BASE
    const url = URL.canParse(api) && new URL(api)
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        !url.pathname.endsWith('/api') || url.hostname === 'localhost') {
      throw new Error('请将 VITE_API_BASE 设为手机可访问的 HTTPS 网关地址，例如 https://example.org/api')
    }
    process.env.VITE_API_BASE = url.href
  } else {
    process.env.VITE_API_BASE = '/api'
  }
  await build({ mode, build: { outDir: 'dist/' + mode } })
}

buildRenderer(process.argv[2]).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
