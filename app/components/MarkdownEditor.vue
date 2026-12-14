<script setup lang="ts">
import { mdiCodeTags, mdiFormatBold, mdiFormatHeader2, mdiFormatItalic, mdiFormatListBulleted, mdiFormatListChecks, mdiFormatListNumbered, mdiFormatQuoteClose, mdiImageOutline, mdiLinkVariant } from '@mdi/js'

// Markdown as typed, the way a forge keeps it (code, ```suggestion blocks and tables survive as they are): a textarea
// with a toolbar and shortcuts, pictures pasted, dropped or attached, and a Preview the server renders as it will show.
// wiki: previewed as a page of the repo's wiki ([[links]], links between pages).
const props = defineProps<{ owner: string, repo: string, placeholder?: string, rows?: number, autofocus?: boolean, wiki?: boolean }>()
const emit = defineEmits<{ submit: [] }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

const text = defineModel<string>({ required: true })
const tab = ref('write')
const preview = ref('')
watch(tab, async t => {
  if (t === 'preview')
    preview.value = (await $fetch<{ html: string }>(`/api/repos/${props.owner}/${props.repo}/markdown`, { method: 'POST', body: { text: text.value, wiki: props.wiki } })).html
})

const field = useTemplateRef<{ $el: HTMLElement }>('field')
const textarea = () => field.value?.$el.querySelector('textarea')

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
  { icon: mdiCodeTags, label: tg('Code'), key: 'e', run: () => text.value.slice(textarea()!.selectionStart, textarea()!.selectionEnd).includes('\n') ? wrap('```\n', '\n```', '') : wrap('`', '`', t('code')) },
  { icon: mdiLinkVariant, label: t('Link'), key: 'k', run: link },
  { icon: mdiFormatQuoteClose, label: t('Quote'), run: () => prefix(() => '> ') },
  { icon: mdiFormatListBulleted, label: t('Bulleted list'), run: () => prefix(() => '- ') },
  { icon: mdiFormatListNumbered, label: t('Numbered list'), run: () => prefix(i => `${i + 1}. `) },
  { icon: mdiFormatListChecks, label: t('Task list'), run: () => prefix(() => '- [ ] ') },
]
const mod = /Mac|iPhone|iPad/.test(import.meta.client ? navigator.platform : '') ? '⌘' : 'Ctrl+'

function onKeydown(event: KeyboardEvent) {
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

// Pictures (in a wiki, any file, kept in the wiki itself): a placeholder at the cursor while it uploads, then its link.
const fileInput = ref<HTMLInputElement>()
async function upload(files: File[]) {
  for (const file of files) {
    const name = file.name.replace(/\.\w+$/, '').replace(/[[\]]/g, '') || 'picture'
    const mark = `![Uploading ${name}…]()`
    const el = textarea()!
    // On a line of its own.
    const newline = el.selectionStart && text.value[el.selectionStart - 1] !== '\n' ? '\n' : ''
    replace(el.selectionStart, el.selectionEnd, `${newline}${mark}\n`)
    try {
      const form = new FormData()
      form.append('file', file)
      const { url, image = true } = await $fetch<{ url: string, image?: boolean }>(`/api/repos/${props.owner}/${props.repo}/${props.wiki ? 'wiki/files' : 'uploads'}`, { method: 'POST', body: form })
      text.value = text.value.replace(mark, image ? `![${name}](${url})` : `[${file.name}](${url})`)
    }
    catch (e) {
      text.value = text.value.replace(`${mark}\n`, '')
      toast.error(e)
    }
  }
}
const pictures = (list?: FileList | null) => [...list ?? []].filter(f => props.wiki || f.type.startsWith('image/'))
function onPaste(event: ClipboardEvent) {
  const files = pictures(event.clipboardData?.files)
  if (files.length) {
    event.preventDefault()
    upload(files)
  }
}
function onDrop(event: DragEvent) {
  const files = pictures(event.dataTransfer?.files)
  if (files.length) {
    event.preventDefault()
    textarea()?.focus()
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
  <v-sheet border rounded="lg" @paste="onPaste" @dragover="($event.dataTransfer?.types.includes(tg('Files'))) && $event.preventDefault()" @drop="onDrop">
    <div class="flex flex-wrap items-center hairline-b">
      <v-tabs v-model="tab" density="compact" color="primary" class="shrink-0">
        <v-tab value="write" :text="tg('Write')" />
        <v-tab value="preview" :text="t('Preview')" />
      </v-tabs>
      <div v-if="tab === 'write'" class="flex items-center overflow-x-auto max-w-full px-1 ml-auto" role="toolbar" :aria-label="t('Formatting')">
        <v-btn
          v-for="tool in TOOLS" :key="tool.label" v-tooltip="tool.key ? `${tool.label} (${mod}${tool.key.toUpperCase()})` : tool.label"
          :icon="tool.icon" :aria-label="tool.label" variant="text" size="small" density="comfortable" @click="tool.run"
        />
        <v-btn
          v-tooltip="wiki ? t('A picture or file: or paste or drop one') : t('Picture: or paste or drop one')" :icon="mdiImageOutline"
          :aria-label="wiki ? t('Attach a file') : t('Attach a picture')" variant="text" size="small" density="comfortable" @click="fileInput?.click()"
        />
        <input ref="fileInput" type="file" :accept="wiki ? undefined : 'image/png,image/jpeg,image/gif,image/webp'" multiple hidden @change="onPick">
      </div>
    </div>
    <v-textarea
      v-if="tab === 'write'" ref="field" v-model="text" :placeholder="placeholder ?? t('Markdown: **bold**, `code`, - lists, #12 for an issue, {\'@\'}name for a person')"
      :rows="rows ?? 6" :autofocus="autofocus" auto-grow variant="plain" hide-details class="px-3" @keydown="onKeydown"
    />
    <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
    <div v-else v-highlight class="markdown-body px-4 py-3 min-h-24" v-html="preview || `<p>${t('Nothing to preview')}</p>`" />
  </v-sheet>
</template>

<i18n lang="json">
{
  "en": {
    "A picture or file: or paste or drop one": "A picture or file: or paste or drop one",
    "Attach a file": "Attach a file",
    "Attach a picture": "Attach a picture",
    "Bold": "Bold",
    "Bulleted list": "Bulleted list",
    "Formatting": "Formatting",
    "Heading": "Heading",
    "Italic": "Italic",
    "Link": "Link",
    "Markdown: **bold**, `code`, - lists, #12 for an issue, {'@'}name for a person": "Markdown: **bold**, `code`, - lists, #12 for an issue, {'@'}name for a person",
    "Nothing to preview": "Nothing to preview",
    "Numbered list": "Numbered list",
    "Picture: or paste or drop one": "Picture: or paste or drop one",
    "Preview": "Preview",
    "Quote": "Quote",
    "Task list": "Task list",
    "bold": "bold",
    "code": "code",
    "italic": "italic"
  },
  "sl": {
    "A picture or file: or paste or drop one": "Slika ali datoteka: lahko jo tudi prilepite ali spustite sem",
    "Attach a file": "Priloži datoteko",
    "Attach a picture": "Priloži sliko",
    "Bold": "Krepko",
    "Bulleted list": "Seznam z oznakami",
    "Formatting": "Oblikovanje",
    "Heading": "Naslov",
    "Italic": "Ležeče",
    "Link": "Povezava",
    "Markdown: **bold**, `code`, - lists, #12 for an issue, {'@'}name for a person": "Markdown: **krepko**, `koda`, - seznami, #12 za zadevo, {'@'}ime za osebo",
    "Nothing to preview": "Ničesar ni za predogled",
    "Numbered list": "Oštevilčen seznam",
    "Picture: or paste or drop one": "Slika: lahko jo tudi prilepite ali spustite sem",
    "Preview": "Predogled",
    "Quote": "Citat",
    "Task list": "Seznam opravil",
    "bold": "krepko",
    "code": "koda",
    "italic": "ležeče"
  }
}
</i18n>
