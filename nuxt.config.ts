export default defineNuxtConfig({
  modules: ['@nuxt/ui', '@pinia/nuxt'],
  ssr: false,
  css: ['leaflet/dist/leaflet.css', '~/assets/css/main.css'],
  ui: {
    colorMode: false,
  },
  app: {
    head: {
      title: 'Tartu Transit Livability',
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
  typescript: {
    strict: true,
  },
  devtools: { enabled: false },
})
