import { en as $vuetify } from 'vuetify/locale'
import messages from './en.json' with { type: 'json' }

// The shared catalog (pnpm i18n:extract writes en.json) and Vuetify's own labels, which vuetify-nuxt-module reads
// through vue-i18n once @nuxtjs/i18n is installed: without them a component shows "$vuetify.close".
export default { ...messages, $vuetify }
