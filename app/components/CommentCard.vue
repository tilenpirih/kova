<script setup lang="ts">
import type { Reaction } from '#shared/types/issues'
import { mdiContentCopy, mdiDeleteOutline, mdiDotsHorizontal, mdiEmoticonOutline, mdiFormatQuoteClose, mdiLinkVariant, mdiPencilOutline } from '@mdi/js'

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
  <v-card :id="anchor" variant="outlined" class="comment-card border-outline-variant" :class="{ linked }">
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
        <v-menu v-if="user && reactions" location="bottom end">
          <template #activator="{ props: menu }">
            <v-btn v-bind="menu" :icon="mdiEmoticonOutline" size="x-small" variant="text" :aria-label="t('React')" />
          </template>
          <v-card class="flex gap-1 p-1">
            <button
              v-for="emoji in REACTIONS" :key="emoji" type="button" class="pick" :class="{ mine: reactions.some(r => r.emoji === emoji && r.mine) }"
              :aria-label="emoji" @click="emit('react', emoji, !reactions.some(r => r.emoji === emoji && r.mine))"
            >
              {{ emoji }}
            </button>
          </v-card>
        </v-menu>
        <v-menu location="bottom end">
          <template #activator="{ props: menu }">
            <v-btn v-bind="menu" :icon="mdiDotsHorizontal" size="x-small" variant="text" :aria-label="t('More')" @pointerdown="remember" />
          </template>
          <v-list density="compact">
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

<style scoped>
/* Clear of the window's edge when a link leads to it. */
.comment-card {
  scroll-margin-top: 1rem;
}
.comment-card.linked {
  border-color: rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 1px rgb(var(--v-theme-primary));
}
.pick {
  width: 2.25rem;
  height: 2.25rem;
  border: 0;
  border-radius: 8px;
  background: none;
  font-size: 1.125rem;
  cursor: pointer;
}
.pick:hover {
  background: rgba(var(--v-theme-on-surface), var(--v-hover-opacity));
}
.pick.mine {
  background: rgba(var(--v-theme-primary), 0.16);
}
</style>
