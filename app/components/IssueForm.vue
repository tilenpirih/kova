<script setup lang="ts">
import type { IssueField } from '#shared/types/issues'
import type { Answers } from '#shared/utils/issueForm'

// An issue form's questions (.github/ISSUE_TEMPLATE/*.yml); the answers become the issue's text (formBody).
const props = defineProps<{ owner: string, repo: string, fields: IssueField[], /** Someone tried to send it: say what's missing. */ tried: boolean }>()
const emit = defineEmits<{ submit: [] }>()
const answers = defineModel<Answers>({ required: true })

const missing = computed(() => new Set(props.tried ? unanswered(props.fields, answers.value).map(f => f.id) : []))
const text = (f: IssueField) => String(answers.value[f.id] ?? '')
const list = (f: IssueField) => [answers.value[f.id] ?? []].flat()
const set = (f: IssueField, value: string | string[] | null) => answers.value = { ...answers.value, [f.id]: value ?? '' }
</script>

<template>
  <div class="flex flex-col gap-5">
    <template v-for="f in fields" :key="f.id">
      <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
      <article v-if="f.type === 'markdown'" class="markdown-body" v-html="f.html" />
      <div v-else :id="`field-${f.id}`" class="flex flex-col gap-1.5 scroll-mt-4" role="group" :aria-label="f.label">
        <span class="text-title-small">
          {{ f.label }}
          <span v-if="f.required" class="text-error" :title="t('Required')" aria-hidden="true">*</span>
        </span>
        <!-- eslint-disable-next-line vue/no-v-html -- sanitized on the server (server/utils/markdown.ts) -->
        <div v-if="f.html" class="markdown-body text-body-small text-medium-emphasis" v-html="f.html" />
        <v-text-field
          v-if="f.type === 'input'" :model-value="text(f)" :placeholder="f.placeholder" :aria-label="f.label" :error="missing.has(f.id)" density="compact" hide-details
          @update:model-value="set(f, $event)"
        />
        <v-textarea
          v-else-if="f.type === 'textarea' && f.render" :model-value="text(f)" :placeholder="f.placeholder" :aria-label="f.label" :error="missing.has(f.id)" rows="4" auto-grow max-rows="16" hide-details
          class="font-code" spellcheck="false" @update:model-value="set(f, $event)"
        />
        <markdown-editor
          v-else-if="f.type === 'textarea'" :model-value="text(f)" :owner="owner" :repo="repo" :placeholder="f.placeholder" :rows="4"
          @update:model-value="set(f, $event)" @submit="emit('submit')"
        />
        <v-select
          v-else-if="f.type === 'dropdown'" :model-value="f.multiple ? list(f) : text(f) || null" :items="f.options.map(o => o.label)" :multiple="f.multiple" :chips="f.multiple" :clearable="!f.required"
          :placeholder="t('Pick one')" :aria-label="f.label" :error="missing.has(f.id)" density="compact" hide-details @update:model-value="set(f, $event)"
        />
        <template v-else>
          <v-checkbox
            v-for="o in f.options" :key="o.label" :model-value="list(f)" :value="o.label" :label="o.required ? `${o.label} *` : o.label" :error="tried && o.required && !list(f).includes(o.label)"
            density="compact" hide-details @update:model-value="set(f, $event)"
          />
        </template>
        <span v-if="missing.has(f.id)" class="text-body-small text-error" role="alert">{{ f.type === 'checkboxes' ? t('Tick what\'s marked with a star.') : t('This one is needed.') }}</span>
      </div>
    </template>
  </div>
</template>
