import { defineConfig, loadEnv, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

function netlifyDevApiPlugin(): Plugin {
  return {
    name: 'netlify-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api')) {
          return next()
        }

        try {
          // Charger dynamiquement la fonction Netlify
          const { default: handler } = await server.ssrLoadModule('/netlify/functions/api.ts')

          const protocol = req.headers['x-forwarded-proto'] || 'http'
          const host = req.headers.host || 'localhost:5173'
          const fullUrl = `${protocol}://${host}${req.url}`

          const headers = new Headers()
          for (const [key, val] of Object.entries(req.headers)) {
            if (val) {
              if (Array.isArray(val)) {
                val.forEach(v => headers.append(key, v))
              } else {
                headers.set(key, val)
              }
            }
          }

          let body: any = null
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks: Buffer[] = []
            for await (const chunk of req) {
              chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
            }
            body = Buffer.concat(chunks)
          }

          const webReq = new Request(fullUrl, {
            method: req.method,
            headers,
            body: body && body.length > 0 ? body : undefined,
          })

          const webRes: Response = await handler(webReq, {} as any)

          res.statusCode = webRes.status
          webRes.headers.forEach((val, key) => {
            res.setHeader(key, val)
          })

          const resBuffer = await webRes.arrayBuffer()
          res.end(Buffer.from(resBuffer))
        } catch {
          console.error('Erreur API locale (statut 500)')
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Erreur interne du serveur' }))
        }
      })
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of [
    'NETLIFY_DB_URL',
    'NETLIFY_DATABASE_URL',
    'DATABASE_URL',
    'JWT_SECRET',
    'BREVO_API_KEY',
    'EMAIL_FROM',
    'EMAIL_FROM_NAME',
    'URL',
    'DEPLOY_URL',
  ]) {
    if (env[key] && !process.env[key]) process.env[key] = env[key]
  }

  return {
  plugins: [
    react(),
    netlifyDevApiPlugin(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,txt}'],
        navigateFallbackDenylist: [/^\/api\//],
        skipWaiting: false,
        clientsClaim: false
      },
      includeAssets: ['favicon.ico', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'FitTrack - Suivi Musculation',
        short_name: 'FitTrack',
        description: 'Application de suivi de séances de musculation',
        theme_color: '#1f2937',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
  }
})
