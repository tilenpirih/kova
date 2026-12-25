<script setup lang="ts">
import type { Reaction } from '#shared/types/issues'
import { mdiContentCopy, mdiDeleteOutline, mdiFormatQuoteClose, mdiLinkVariant, mdiPencilOutline } from '@mdi/js'

// One text of a conversation: an issue's own or a comment, with who wrote it, its reactions, and a menu to link to,
// quote, edit or delete it. The page saves; while it's `editing`, the editor in the default slot takes the text's place.
const props = defineProps<{
  /** Its element's id, which links to it end in: #comment-12. */
  anchor: string
  author: string | null
  createdAt: string
  source: string
  html: string
  /** What stands there without any text. */
  empty?: string
  reactions?: Reaction[]
  /** Its tasks can be ticked. */
  ticking?: boolean
  canEdit?: boolean
  canDelete?: boolean
  edited?: boolean
  editing?: boolean
}>()
const emit = defineEmits<{ react: [emoji: string, on: boolean], quote: [text: string], edit: [], remove: [], tick: [event: Event] }>()

const user = useUser()
const route = useRoute()
const { copy } = useClipboard({ legacy: true })
async function copyLink() {
  await copy(`${location.origin}${route.path}#${props.anchor}`)
  toast.success(t('Link copied'))
}
async function copyText() {
  await copy(props.source)
  toast.success(t('Copied'))
}
// Its two menus, made at the button pressed as it's first pressed: a hundred comments have none on arriving.
const menu = ref<{ of: 'react' | 'more', at: Element }>()
const menuOpen = ref(false)
function show(e: Event, of: 'react' | 'more') {
  menu.value = { of, at: e.currentTarget as Element }
  menuOpen.value = true
}
/** What's selected in it, else all of it, as a quote. */
const text = useTemplateRef<HTMLElement>('text')
let selected = ''
// Remembered as the menu opens: the click that picks an item clears the selection.
function remember() {
  const selection = getSelection()
  selected = selection?.anchorNode && text.value?.contains(selection.anchorNode) ? selection.toString().trim() : ''
}
const quote = () => emit('quote', `${(selected || props.source).split('\n').map(line => `> ${line}`.trimEnd()).join('\n')}\n\n`)

// Followed to this one: marked. In the browser only, as the server doesn't get the part after "#".
const mounted = useMounted()
const linked = computed(() => mounted.value && route.hash === `#${props.anchor}`)
</script>

<template>
  <v-card :id="anchor" variant="outlined" class="scroll-mt-4" :class="linked ? 'border-primary ring-1 ring-primary' : 'border-outline-variant'">
    <!-- Wraps phrase by phrase on a phone, rather than squeezing "approved these changes" into a column. -->
    <div class="flex items-start gap-1 pl-4 pr-1 py-1 bg-surface-container-low text-body-small hairline-b">
      <div class="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 min-h-7 whitespace-nowrap">
        <user-avatar v-if="author" :name="author" :size="22" />
        <nuxt-link v-if="author" :to="`/${author}`" class="text-on-surface font-600 no-underline hover:underline">{{ author }}</nuxt-link>
        <b v-else>{{ t('Someone') }}</b>
        <slot name="verdict" />
        <a :href="`#${anchor}`" class="text-medium-emphasis no-underline hover:underline" :title="fullDate(createdAt)">{{ timeAgo(createdAt) }}</a>
        <slot name="about" />
        <span v-if="edited" class="text-medium-emphasis">{{ t('· edited') }}</span>
      </div>
      <template v-if="!editing">
        <button v-if="user && reactions" type="button" class="round-button size-7!" aria-haspopup="menu" :aria-label="t('React')" :title="t('React')" @click="show($event, 'react')">
          <span class="i-mdiEmoticonOutline size-4.5" />
        </button>
        <button type="button" class="round-button size-7!" aria-haspopup="menu" :aria-label="t('More')" :title="t('More')" @pointerdown="remember" @click="show($event, 'more')">
          <span class="i-mdiDotsHorizontal size-4.5" />
        </button>
        <v-menu v-if="menu" v-model="menuOpen" :target="menu.at" location="bottom end">
          <v-card v-if="menu.of === 'react' && reactions" class="flex gap-1 p-1">
            <button
              v-for="emoji in REACTIONS" :key="emoji" type="button"
              class="size-9 border-0 rounded-lg text-[1.125rem] cursor-pointer" :class="reactions.some(r => r.emoji === emoji && r.mine) ? 'bg-primary/16' : 'bg-transparent hover:bg-on-surface/4'"
              :aria-label="emoji" @click="emit('react', emoji, !reactions.some(r => r.emoji === emoji && r.mine))"
            >
              {{ emoji }}
            </button>
          </v-card>
          <v-list v-else density="compact">
            <v-list-item :prepend-icon="mdiLinkVariant" :title="t('Copy link')" @click="copyLink" />
            <v-list-item v-if="source" :prepend-icon="mdiContentCopy" :title="t('Copy text')" @click="copyText" />
            <v-list-item v-if="user && source" :prepend-icon="mdiFormatQuoteClose" :title="t('Quote reply')" @click="quote" />
            <v-list-item v-if="canEdit" :prepend-icon="mdiPencilOutline" :title="t('Edit')" @click="emit('edit')" />
            <v-list-item v-if="canDelete" :prepend-icon="mdiDeleteOutline" base-color="error" :title="t('Delete')" @click="emit('remove')" />
          </v-list>
        </v-menu>
      </template>
    </div>
    <div v-if="editing" class="p-3 flex flex-col gap-2">
      <slot />
    </div>
    <template v-else>
      <div ref="text">
        <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
        <article v-if="html" v-highlight class="markdown-body px-4 py-3" @change="emit('tick', $event)" v-html="ticking ? tickable(html) : html" />
        <p v-else-if="empty" class="px-4 py-3 text-body-medium text-medium-emphasis italic">
          {{ empty }}
        </p>
      </div>
      <reaction-bar :reactions="reactions ?? []" :disabled="!user" :class="{ 'pt-3': !html && !empty }" @react="(emoji, on) => emit('react', emoji, on)" />
    </template>
  </v-card>
</template>
