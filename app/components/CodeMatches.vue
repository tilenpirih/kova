<script setup lang="ts">
import type { CodeSearch } from '#shared/types/git'

// What a code search found in one repository: a card per file, its lines, the text marked in them.
const props = defineProps<{ owner: string, name: string, at: string, files: CodeSearch['files'], q: string }>()
const needle = computed(() => codeQuery(props.q).text.toLowerCase())
const blob = (path: string, line?: number) => `${repoPath(props.owner, props.name, 'blob', props.at, path)}${line ? `#L${line}` : ''}`

/** The line cut around each place the text is, to mark them. */
function parts(text: string) {
  const lower = text.toLowerCase()
  const size = needle.value.length
  const out: { text: string, hit: boolean }[] = []
  let from = 0
  for (let i = size ? lower.indexOf(needle.value) : -1; i >= 0; i = lower.indexOf(needle.value, from)) {
    out.push({ text: text.slice(from, i), hit: false }, { text: text.slice(i, i + size), hit: true })
    from = i + size
  }
  out.push({ text: text.slice(from), hit: false })
  return out
}
</script>

<template>
  <v-card v-for="f in files" :key="f.path" variant="outlined" class="border-outline-variant" @click="followLink">
    <div class="px-4 py-2 hairline-b bg-surface-container-low">
      <a :href="blob(f.path)" class="font-code text-body-medium text-primary no-underline hover:underline break-all">{{ f.path }}</a>
    </div>
    <a
      v-for="m in f.matches" :key="m.line" :href="blob(f.path, m.line)"
      class="flex gap-3 px-4 py-0.5 font-code text-body-small text-on-surface no-underline hover:bg-surface-container"
    >
      <span class="text-medium-emphasis w-10 text-right shrink-0">{{ m.line }}</span>
      <span class="whitespace-pre overflow-hidden text-ellipsis"><template v-for="(p, i) in parts(m.text)" :key="i"><mark v-if="p.hit" class="bg-primary-container text-on-primary-container rounded-sm">{{ p.text }}</mark><template v-else>{{ p.text }}</template></template></span>
    </a>
  </v-card>
</template>
