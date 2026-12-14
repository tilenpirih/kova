<script setup lang="ts">
import { mdiClose, mdiLockOutline, mdiPlus } from '@mdi/js'

const props = defineProps<{ busy?: boolean, isNew?: boolean }>()
const emit = defineEmits<{ save: [], cancel: [] }>()
const { t } = useI18n({ useScope: 'local' })
const { t: tg } = useI18n({ useScope: 'global' })

// A snippet's title, files and who sees it: for a new one (with whose it is) and for changes.
export interface SnippetDraft { owner: string, title: string, description: string, private: boolean, files: { name: string, content: string }[] }
const draft = defineModel<SnippetDraft>({ required: true })
const user = useUser()
const { data: orgs } = useFetch('/api/me/orgs', { immediate: !!props.isNew, default: () => [] })
const owners = computed(() => [user.value!.name, ...orgs.value.map(o => o.name)])
const addFile = () => draft.value.files.push({ name: `file${draft.value.files.length + 1}.txt`, content: '' })
</script>

<template>
  <v-form class="flex flex-col gap-3" @submit.prevent="emit('save')">
    <div class="flex flex-wrap gap-2">
      <v-select v-if="isNew" v-model="draft.owner" :items="owners" :label="t('Whose')" hide-details class="w-56 grow-0" />
      <v-text-field v-model="draft.title" :label="tg('Title')" hide-details autofocus class="min-w-64 flex-1" />
    </div>
    <v-text-field v-model="draft.description" :label="tg('Description (optional)')" hide-details />
    <v-card v-for="(f, i) in draft.files" :key="i" variant="outlined" class="border-outline-variant overflow-hidden">
      <div class="flex items-center gap-2 px-2 py-1 hairline-b bg-surface-container-low">
        <v-text-field v-model="f.name" :placeholder="t('name.ext')" density="compact" variant="plain" hide-details class="font-code" :aria-label="t('File name')" />
        <v-btn v-if="draft.files.length > 1" :icon="mdiClose" variant="text" size="small" :aria-label="tg('Remove {name}', { name: f.name })" @click="draft.files.splice(i, 1)" />
      </div>
      <!-- A new editor when the extension changes, so its highlighting follows (as the repo's file editor does). -->
      <code-editor :key="f.name.split('.').at(-1)" v-model="f.content" :name="f.name" class="min-h-16 max-h-[32rem]" />
    </v-card>
    <div class="flex flex-wrap items-center gap-2">
      <v-btn :prepend-icon="mdiPlus" variant="text" :text="t('Add a file')" @click="addFile" />
      <v-spacer />
      <v-checkbox v-model="draft.private" :true-icon="mdiLockOutline" :label="tg('Private')" density="compact" hide-details :title="t('Only you (an organization\'s: its members) see it')" />
      <v-btn variant="text" :text="tg('Cancel')" @click="emit('cancel')" />
      <v-btn type="submit" color="primary" :loading="busy" :disabled="!draft.title.trim() || draft.files.some(f => !f.name.trim())" :text="isNew ? t('Create snippet') : tg('Save')" />
    </div>
  </v-form>
</template>

<i18n lang="json">
{
  "en": {
    "Add a file": "Add a file",
    "Create snippet": "Create snippet",
    "File name": "File name",
    "Only you (an organization's: its members) see it": "Only you (an organization's: its members) see it",
    "Whose": "Whose",
    "name.ext": "name.ext"
  },
  "sl": {
    "Add a file": "Dodaj datoteko",
    "Create snippet": "Ustvari izrezek",
    "File name": "Ime datoteke",
    "Only you (an organization's: its members) see it": "Vidite ga samo vi (pri organizaciji: njeni člani)",
    "Whose": "Čigav",
    "name.ext": "ime.konč"
  }
}
</i18n>
