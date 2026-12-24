<script setup lang="ts">
// A step's lines of a CI log, numbered, in the colours the tools gave them. The runner's own marks (::group::, ::error::)
// read as headings and messages. Only the last lines of a long one until asked for all: each line is an element.
const props = defineProps<{ lines: { time: string, text: string }[], from: number, to: number }>()

const FEW = 1500
const everything = ref(false)
const MARKS: Record<string, string> = { error: 'text-error', warning: 'text-warning', notice: 'text-primary', debug: 'text-medium-emphasis', group: 'font-bold', command: 'text-primary' } // i18n: classes
const shown = computed(() => props.lines.slice(props.from, props.to)
  .map((line, i) => ({ n: props.from + i + 1, time: line.time, text: line.text }))
  .filter(l => l.text !== '::endgroup::' && l.text !== '##[endgroup]'))
const hidden = computed(() => everything.value ? 0 : Math.max(0, shown.value.length - FEW))
const rows = computed(() => shown.value.slice(hidden.value).map(l => {
  const [, mark, text] = /^(?:::|##\[)(error|warning|notice|debug|group|command)\b[^:\]]*(?:::|\])(.*)$/.exec(l.text) ?? []
  return { ...l, mark: mark && MARKS[mark], parts: ansiParts(text ?? l.text) }
}))
const color = (c?: string) => c && (c.startsWith('rgb') ? c : `var(--ansi-${c})`)
</script>

<template>
  <pre class="run-log font-code text-body-small bg-surface-container mx-2 sm:mx-4 mb-2 rounded p-2 overflow-x-auto"><v-btn v-if="hidden" variant="text" size="small" class="mb-1" :text="t('Show {count} earlier line | Show {count} earlier lines', hidden)" @click="everything = true" /><span
    v-for="l in rows" :key="l.n" class="line" :class="l.mark" :title="l.time"
  ><span class="number">{{ l.n }}</span><span v-for="(p, i) in l.parts" :key="i" :style="{ color: color(p.color), fontWeight: p.bold ? 600 : undefined, opacity: p.dim ? 0.7 : undefined, textDecoration: p.underline ? 'underline' : undefined }">{{ p.text }}</span></span><span v-if="lines.length < to" class="text-medium-emphasis">…</span></pre>
</template>

<style scoped>
/* The 16 colours, readable on this theme's surface. */
.run-log {
  --ansi-black: #5c5f66;
  --ansi-red: #c4314b;
  --ansi-green: #1a7f37;
  --ansi-yellow: #8a6100;
  --ansi-blue: #0b61d8;
  --ansi-magenta: #8e44ad;
  --ansi-cyan: #0e7490;
  --ansi-white: #5c5f66;
  --ansi-bright-black: #74777f;
  --ansi-bright-red: #d63b57;
  --ansi-bright-green: #1f8f3f;
  --ansi-bright-yellow: #966b00;
  --ansi-bright-blue: #2170e0;
  --ansi-bright-magenta: #9b51b8;
  --ansi-bright-cyan: #117f9c;
  --ansi-bright-white: inherit;
}
.v-theme--dark .run-log,
.v-theme--dark.run-log {
  --ansi-black: #8b8f99;
  --ansi-red: #ff8a8a;
  --ansi-green: #7ddb8a;
  --ansi-yellow: #e8c15c;
  --ansi-blue: #8ab8ff;
  --ansi-magenta: #dfa3f5;
  --ansi-cyan: #74d6e6;
  --ansi-white: #d8dae0;
  --ansi-bright-black: #9a9eaa;
  --ansi-bright-red: #ffa3a3;
  --ansi-bright-green: #97eba2;
  --ansi-bright-yellow: #f5d67c;
  --ansi-bright-blue: #a8caff;
  --ansi-bright-magenta: #e9bbfa;
  --ansi-bright-cyan: #95e4f0;
}
/* Lines out of view cost the browser nothing to lay out. */
.line {
  display: block;
  padding-left: 3.5rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  content-visibility: auto;
  contain-intrinsic-block-size: auto 1.35em;
}
.number {
  display: inline-block;
  width: 3rem;
  margin-left: -3.5rem;
  margin-right: 0.5rem;
  text-align: right;
  user-select: none;
  opacity: 0.6;
  color: rgb(var(--v-theme-on-surface));
  font-weight: 400;
}
</style>
