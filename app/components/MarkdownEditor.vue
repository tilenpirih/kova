<script setup lang="ts">
import { mdiAccountGroupOutline, mdiAlertCircleOutline, mdiCheckCircleOutline, mdiCodeTags, mdiFormatBold, mdiFormatHeader2, mdiFormatItalic, mdiFormatListBulleted, mdiFormatListChecks, mdiFormatListNumbered, mdiFormatQuoteClose, mdiImageOutline, mdiLinkVariant, mdiSourcePull } from '@mdi/js'

// Markdown as typed, the way a forge keeps it (code, ```suggestion blocks and tables survive as they are): a textarea
// with a toolbar and shortcuts, pictures pasted, dropped or attached, and a Preview the server renders as it will show.
// Typing @ or # offers people and issues, and Enter goes on with a list.
const props = defineProps<{
  owner: string
  repo: string
  placeholder?: string
  rows?: number
  autofocus?: boolean
  /** Previewed as a page of the repo's wiki ([[links]], links between pages). */
  wiki?: boolean
  /** Those in the conversation: first in the list after an @. */
  people?: string[]
}>()
const emit = defineEmits<{ submit: [] }>()

const text = defineModel<string>({ required: true })
const user = useUser()
const tab = ref('write')
const preview = ref<string>()
watch(tab, async now => {
  if (now !== 'preview')
    return
  preview.value = undefined
  const { html } = await $fetch<{ html: string }>(`/api/repos/${props.owner}/${props.repo}/markdown`, { method: 'POST', body: { text: text.value, wiki: props.wiki } }).catch(e => {
    toast.error(e)
    return { html: '' }
  })
  preview.value = html
})

const field = useTemplateRef<{ $el: HTMLElement }>('field')
const textarea = () => field.value?.$el.querySelector('textarea')
/** To write at the end of the text, wherever the page is. */
async function focus() {
  tab.value = 'write'
  await nextTick()
  const el = textarea()
  el?.focus()
  el?.setSelectionRange(el.value.length, el.value.length)
  el?.scrollIntoView({ block: 'nearest' })
}
defineExpose({ focus })

/** Replaces start…end with `value` and selects its part from…to. */
function replace(start: number, end: number, value: string, from = value.length, to = from) {
  const el = textarea()
  if (!el)
    return
  el.focus()
  el.setSelectionRange(start, end)
  // execCommand keeps the browser's undo (Ctrl+Z) working; setRangeText where it's gone.
  if (!document.execCommand('insertText', false, value)) {
    el.setRangeText(value)
    el.dispatchEvent(new Event('input'))
  }
  el.setSelectionRange(start + from, start + to)
}
/** **selection**, or the markers around a placeholder that's left selected. */
function wrap(before: string, after: string, placeholder: string) {
  const el = textarea()!
  const selected = text.value.slice(el.selectionStart, el.selectionEnd) || placeholder
  replace(el.selectionStart, el.selectionEnd, before + selected + after, before.length, before.length + selected.length)
}
/** Each selected line (or the cursor's) starting with `prefix(i)`. */
function prefix(make: (i: number) => string) {
  const el = textarea()!
  const start = el.selectionStart ? text.value.lastIndexOf('\n', el.selectionStart - 1) + 1 : 0
  const lines = text.value.slice(start, el.selectionEnd).split('\n').map((line, i) => make(i) + line).join('\n')
  replace(start, el.selectionEnd, lines)
}
function link() {
  const el = textarea()!
  const label = text.value.slice(el.selectionStart, el.selectionEnd)
  replace(el.selectionStart, el.selectionEnd, `[${label}](url)`, label.length + 3, label.length + 6)
}

const TOOLS = [
  { icon: mdiFormatHeader2, label: t('Heading'), run: () => prefix(() => '## ') },
  { icon: mdiFormatBold, label: t('Bold'), key: 'b', run: () => wrap('**', '**', t('bold')) },
  { icon: mdiFormatItalic, label: t('Italic'), key: 'i', run: () => wrap('_', '_', t('italic')) },
  { icon: mdiCodeTags, label: t('Code'), key: 'e', run: () => text.value.slice(textarea()!.selectionStart, textarea()!.selectionEnd).includes('\n') ? wrap('```\n', '\n```', '') : wrap('`', '`', t('code')) },
  { icon: mdiLinkVariant, label: t('Link'), key: 'k', run: link },
  { icon: mdiFormatQuoteClose, label: t('Quote'), run: () => prefix(() => '> ') },
  { icon: mdiFormatListBulleted, label: t('Bulleted list'), run: () => prefix(() => '- ') },
  { icon: mdiFormatListNumbered, label: t('Numbered list'), run: () => prefix(i => `${i + 1}. `) },
  { icon: mdiFormatListChecks, label: t('Task list'), run: () => prefix(() => '- [ ] ') },
]
const mod = /Mac|iPhone|iPad/.test(import.meta.client ? navigator.platform : '') ? '⌘' : 'Ctrl+'

// @ and #: who, or which issue, in a list under the cursor as they're typed. Not in a wiki, where they link to nothing.
// :ta gives 🎉, everywhere.
interface Suggestion { insert: string, title: string, subtitle?: string, icon?: string, emoji?: string }
const suggestions = shallowRef<{ items: Suggestion[], start: number, left: number, top: number }>()
const active = ref(0)
const writing = useTemplateRef<HTMLElement>('writing')
/** The word being typed before the cursor, when it starts with @, # or : (and two letters: a colon alone is a colon). */
function typed(el: HTMLTextAreaElement) {
  const before = el.value.slice(0, el.selectionStart)
  const word = /(?:^|[\s(])(?:([@#])([\w./-]*)|(:)([\w+-]{2,}))$/.exec(before)
  const [sign, q] = [word?.[1] ?? word?.[3], word?.[2] ?? word?.[4] ?? '']
  // In a code block it stays text.
  if (!sign || (sign !== ':' && (props.wiki || !user.value)) || el.selectionStart !== el.selectionEnd || before.split('\n').filter(line => /^\s{0,3}```/.test(line)).length % 2)
    return
  return { sign, q, start: el.selectionStart - q.length - 1 }
}
// The teams of the repository's organization, for its members: asked for with the first @.
let teams: Promise<{ name: string, description: string }[]> | undefined
const loadTeams = () => teams ??= $fetch<{ teams: { name: string, description: string }[] }>(`/api/owners/${encodeURIComponent(props.owner)}/teams`).then(r => r.teams, () => [])

async function find(sign: string, q: string): Promise<Suggestion[]> {
  if (sign === ':') {
    const { default: emoji } = await import('markdown-it-emoji/lib/data/full.mjs')
    const names = Object.keys(emoji).filter(name => name.includes(q.toLowerCase()))
    // Those that start with it first, the shortest (the plainest) on top; one emoji once, whatever its other names.
    const rank = (name: string) => (name.startsWith(q.toLowerCase()) ? 0 : 100) + name.length
    const best = Map.groupBy(names.sort((a, b) => rank(a) - rank(b)), name => emoji[name]!)
    return [...best].slice(0, 8).map(([char, [name]]) => ({ insert: char, title: `:${name}:`, emoji: char }))
  }
  if (sign === '#') {
    const found = await $fetch<{ number: number, title: string, closed: number, pull: number }[]>(`/api/repos/${props.owner}/${props.repo}/issues/suggest`, { query: { q } })
    return found.map(i => ({ insert: `#${i.number}`, title: i.title, subtitle: `#${i.number}`, icon: i.pull ? mdiSourcePull : i.closed ? mdiCheckCircleOutline : mdiAlertCircleOutline }))
  }
  const here = (props.people ?? []).filter(name => name.toLowerCase().startsWith(q.toLowerCase()))
  const [found, groups] = await Promise.all([$fetch<{ name: string, fullName: string }[]>('/api/users', { query: { q } }), loadTeams()])
  const others = found.filter(u => !here.includes(u.name))
  // By the team's own name too: @back for acme/backend.
  const named = groups.map(g => ({ team: g.name.replaceAll(' ', '-'), ...g })).filter(g => q && [g.team, `${props.owner}/${g.team}`].some(n => n.toLowerCase().startsWith(q.toLowerCase())))
  return [
    ...named.slice(0, 3).map(g => ({ insert: `@${props.owner}/${g.team}`, title: `${props.owner}/${g.team}`, subtitle: g.description, icon: mdiAccountGroupOutline })),
    ...[...here.map(name => ({ name, fullName: found.find(u => u.name === name)?.fullName ?? '' })), ...others].map(u => ({ insert: `@${u.name}`, title: u.name, subtitle: u.fullName })),
  ].slice(0, 8)
}
const suggest = useDebounceFn(async () => {
  const el = textarea()
  const word = el && typed(el)
  if (!word)
    return suggestions.value = undefined
  const items = await find(word.sign, word.q).catch((): Suggestion[] => [])
  // Typed on, or gone elsewhere, while it was looked up.
  const now = typed(el)
  if (now?.start !== word.start || now.q !== word.q || document.activeElement !== el)
    return
  const at = caretPosition(el, word.start)
  const [box, area] = [writing.value!.getBoundingClientRect(), el.getBoundingClientRect()]
  active.value = 0
  suggestions.value = items.length
    // Kept inside the box on the right: the list is 18rem wide.
    ? { items, start: word.start, left: Math.max(0, Math.min(area.left - box.left + at.left, box.width - 288)), top: area.top - box.top + at.top + at.height + 4 }
    : undefined
}, 120)
function choose(item: Suggestion) {
  const el = textarea()!
  replace(suggestions.value!.start, el.selectionStart, `${item.insert} `)
  suggestions.value = undefined
}
/** The keys of the open list; whether it took this one. */
function onListKey(event: KeyboardEvent) {
  const { items } = suggestions.value!
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    active.value = (active.value + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length
  else if (event.key === 'Enter' || event.key === 'Tab')
    choose(items[active.value]!)
  else if (event.key === 'Escape')
    suggestions.value = undefined
  else
    return false
  event.preventDefault()
  event.stopPropagation()
  return true
}
/** Enter at the end of a list's line: another item, or out of the list from an empty one. */
function onEnter(event: KeyboardEvent) {
  const el = textarea()!
  const start = el.value.lastIndexOf('\n', el.selectionStart - 1) + 1
  const atEnd = el.selectionStart === el.selectionEnd && [undefined, '\n'].includes(el.value[el.selectionStart])
  const next = atEnd ? nextItem(el.value.slice(start, el.selectionStart)) : undefined
  if (next === undefined)
    return
  event.preventDefault()
  if (next)
    replace(el.selectionStart, el.selectionStart, `\n${next}`)
  else
    replace(start, el.selectionStart, '')
}

function onKeydown(event: KeyboardEvent) {
  // Composing a character (Chinese, Japanese …): the keys are the input method's.
  if (event.isComposing || (suggestions.value && !event.ctrlKey && !event.metaKey && onListKey(event)))
    return
  if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey)
    return onEnter(event)
  if (!(event.ctrlKey || event.metaKey))
    return
  if (event.key === 'Enter') {
    event.preventDefault()
    emit('submit')
    return
  }
  const tool = TOOLS.find(t => t.key === event.key.toLowerCase())
  if (tool && !event.shiftKey && !event.altKey) {
    event.preventDefault()
    tool.run()
  }
}

// Pictures and videos (in a wiki, any file, kept in the wiki itself): a placeholder at the cursor while it uploads, then its link.
const fileInput = ref<HTMLInputElement>()
let uploads = 0
async function upload(files: File[]) {
  // Dropped on the preview.
  if (files.length && tab.value !== 'write')
    await focus()
  for (const file of files) {
    const name = file.name.replace(/\.\w+$/, '').replace(/[[\]]/g, '') || t('picture')
    // Numbered: pasted pictures are all called "image".
    const mark = `![${t('Uploading {name}…', { name })}](#${++uploads})`
    const el = textarea()!
    // On a line of its own.
    const newline = el.selectionStart && text.value[el.selectionStart - 1] !== '\n' ? '\n' : ''
    replace(el.selectionStart, el.selectionEnd, `${newline}${mark}\n`)
    try {
      const form = new FormData()
      form.append('file', file)
      const { url, image = true } = await $fetch<{ url: string, image?: boolean }>(`/api/repos/${props.owner}/${props.repo}/${props.wiki ? 'wiki/files' : 'uploads'}`, { method: 'POST', body: form })
      text.value = text.value.replace(mark, () => image ? `![${name}](${url})` : `[${file.name}](${url})`)
    }
    catch (e) {
      text.value = text.value.replace(`${mark}\n`, '')
      toast.error(e)
    }
  }
}
const pictures = (list?: FileList | null) => [...list ?? []].filter(f => props.wiki || /^(?:image|video)\//.test(f.type))
function onPaste(event: ClipboardEvent) {
  const files = pictures(event.clipboardData?.files)
  if (files.length) {
    event.preventDefault()
    upload(files)
  }
}
const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') // i18n: the browser's word for them
function onDrop(event: DragEvent) {
  const files = pictures(event.dataTransfer?.files)
  if (files.length) {
    event.preventDefault()
    upload(files)
  }
}
function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  upload(pictures(input.files))
  input.value = ''
}
</script>

<template>
  <v-sheet border rounded="lg" @paste="onPaste" @dragover="hasFiles($event) && $event.preventDefault()" @drop="onDrop">
    <div class="flex flex-wrap items-center hairline-b">
      <v-tabs v-model="tab" density="compact" color="primary" class="shrink-0">
        <v-tab value="write" :text="t('Write')" />
        <v-tab value="preview" :text="t('Preview')" />
      </v-tabs>
      <div v-if="tab === 'write'" class="flex items-center overflow-x-auto max-w-full px-1 ml-auto" role="toolbar" :aria-label="t('Formatting')">
        <v-btn
          v-for="tool in TOOLS" :key="tool.label" :title="tool.key ? `${tool.label} (${mod}${tool.key.toUpperCase()})` : tool.label"
          :icon="tool.icon" :aria-label="tool.label" variant="text" size="small" density="comfortable" @click="tool.run"
        />
        <v-btn
          :title="wiki ? t('A picture or file: or paste or drop one') : t('Picture or video: or paste or drop one')" :icon="mdiImageOutline"
          :aria-label="wiki ? t('Attach a file') : t('Attach a picture or video')" variant="text" size="small" density="comfortable" @click="fileInput?.click()"
        />
        <input ref="fileInput" type="file" :accept="wiki ? undefined : 'image/png,image/jpeg,image/gif,image/webp,video/mp4,video/quicktime,video/webm'" multiple hidden @change="onPick">
      </div>
    </div>
    <div v-if="tab === 'write'" ref="writing" class="relative">
      <v-textarea
        ref="field" v-model="text" :placeholder="placeholder ?? t('Markdown: **bold**, `code`, - lists, #12 for an issue, {\'@\'}name for a person')"
        :rows="rows ?? 6" :autofocus="autofocus" auto-grow variant="plain" hide-details class="px-3" @keydown="onKeydown" @input="suggest()"
        @click="suggestions = undefined" @blur="suggestions = undefined"
      />
      <!-- Pressing the mouse on it would take the focus, and with it the list, before the click. -->
      <v-card v-if="suggestions" elevation="4" class="absolute z-5 w-[min(18rem,100%)] py-1 bg-surface-container" role="listbox" :style="{ left: `${suggestions.left}px`, top: `${suggestions.top}px` }" @mousedown.prevent>
        <div
          v-for="(item, i) in suggestions.items" :key="item.insert" role="option" :aria-selected="i === active" class="flex items-center gap-2 px-3 py-1.5 text-body-medium cursor-pointer"
          :class="{ 'bg-secondary-container text-on-secondary-container': i === active }" @mousemove="active = i" @click="choose(item)"
        >
          <span v-if="item.emoji" class="w-5 text-center shrink-0" aria-hidden="true">{{ item.emoji }}</span>
          <v-icon v-else-if="item.icon" :icon="item.icon" size="18" class="shrink-0" />
          <user-avatar v-else :name="item.title" :size="20" :tooltip="false" />
          <!-- What it's picked by stays whole: a person's or team's name, an issue's number. Not a pixel less, or the
               ellipsis takes three letters. -->
          <span class="truncate" :class="{ 'shrink-0 max-w-4/5': !item.insert.startsWith('#') }">{{ item.title }}</span>
          <span class="text-body-small truncate ml-auto opacity-75" :class="{ 'shrink-0': item.insert.startsWith('#') }">{{ item.subtitle }}</span>
        </div>
      </v-card>
    </div>
    <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
    <div v-else-if="preview" v-highlight class="markdown-body px-4 py-3 min-h-24" v-html="preview" />
    <p v-else class="px-4 py-3 min-h-24 text-body-medium text-medium-emphasis">
      {{ preview === undefined ? t('Loading…') : t('Nothing to preview') }}
    </p>
  </v-sheet>
</template>
