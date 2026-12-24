<script setup lang="ts">
import type { Label } from '#shared/types/issues'
import { mdiDeleteOutline } from '@mdi/js'

// A repo's labels, for people with write access: add, change (a click on one puts it in the form) and delete.
const props = defineProps<{ owner: string, name: string, labels: (Label & { issues: number, removeOnClose: boolean })[] }>()
const emit = defineEmits<{ changed: [] }>()
const open = defineModel<boolean>({ required: true })

const api = computed(() => `/api/repos/${encodeURIComponent(props.owner)}/${props.name}/labels`)
const EMPTY = { id: undefined as number | undefined, name: '', color: '#3f51b5', description: '', removeOnClose: false }
const form = reactive({ ...EMPTY })
const error = ref('')
const busy = ref(false)
watch(open, () => {
  Object.assign(form, EMPTY)
  error.value = ''
})
async function save(body: object) {
  if (busy.value)
    return
  busy.value = true
  error.value = ''
  try {
    await $fetch(api.value, { method: 'POST', body })
    Object.assign(form, EMPTY)
    emit('changed')
  }
  catch (e) {
    error.value = errorMessage(e)
  }
  finally {
    busy.value = false
  }
}
async function remove(label: Label) {
  if (!await confirmed({ title: t('Delete the label {name}?', { name: label.name }), text: t('It comes off every issue and pull request that has it.'), action: t('Delete'), color: 'error' }))
    return
  try {
    await $fetch(`${api.value}/${label.id}`, { method: 'DELETE' })
    if (form.id === label.id)
      Object.assign(form, EMPTY)
    emit('changed')
  }
  catch (e) {
    toast.error(e)
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="640" scrollable>
    <v-card :title="t('Labels')">
      <v-card-text class="flex flex-col gap-3 px-4 pt-0 pb-2">
        <v-list density="compact" class="py-0 bg-transparent">
          <v-list-item
            v-for="l in labels" :key="l.id" rounded="lg" :active="form.id === l.id"
            @click="Object.assign(form, { id: l.id, name: l.name, color: l.color, description: l.description, removeOnClose: l.removeOnClose })"
          >
            <!-- The description under the label on phones, beside it where there's room. -->
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <issue-label :name="l.name" :color="l.color" />
              <span class="text-body-small text-medium-emphasis min-w-40 flex-1">
                {{ l.description }}<template v-if="l.removeOnClose">{{ l.description ? ' · ' : '' }}{{ t('comes off when closed') }}</template>
              </span>
            </div>
            <template #append>
              <span class="text-body-small text-medium-emphasis mr-2 whitespace-nowrap">{{ t('{issues} open', { issues: l.issues }) }}</span>
              <v-btn :icon="mdiDeleteOutline" size="small" variant="text" :aria-label="t('Delete {name}', { name: l.name })" @click.stop="remove(l)" />
            </template>
          </v-list-item>
        </v-list>
        <v-btn v-if="!labels.length" variant="tonal" :loading="busy" :text="t('Add the starting set (bug, feature, …)')" @click="save({ defaults: true })" />
      </v-card-text>
      <v-divider />
      <v-form class="flex flex-col gap-3 p-4" @submit.prevent="form.name.trim() && save(form)">
        <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
        <div class="flex flex-wrap items-center gap-2">
          <input v-model="form.color" type="color" :aria-label="t('Colour')" class="w-10 h-10 rounded cursor-pointer border-0 bg-transparent">
          <v-text-field v-model="form.name" :label="t('Name')" density="compact" hide-details maxlength="50" class="min-w-36" />
          <v-text-field v-model="form.description" :label="t('Description')" density="compact" hide-details maxlength="200" class="min-w-48" />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <v-checkbox
            v-model="form.removeOnClose" :label="t('Comes off when closed')" density="compact" hide-details
            :title="t('For labels such as “in progress”: closing the issue takes it off')"
          />
          <v-spacer />
          <v-btn v-if="form.id" variant="text" :text="t('Cancel')" @click="Object.assign(form, EMPTY)" />
          <v-btn v-else variant="text" :text="t('Close')" @click="open = false" />
          <v-btn type="submit" color="primary" :loading="busy" :disabled="!form.name.trim()" :text="form.id ? t('Save') : t('Add')" />
        </div>
      </v-form>
    </v-card>
  </v-dialog>
</template>
