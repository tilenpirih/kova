<script setup lang="ts">
import type { SnippetDraft } from '~/components/SnippetForm.vue'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'New snippet' })
const user = useUser()
const route = useRoute()
const draft = ref<SnippetDraft>({ owner: String(route.query.owner ?? user.value!.name), title: '', description: '', private: false, files: [{ name: 'snippet.txt', content: '' }] })
const busy = ref(false)
async function save() {
  busy.value = true
  try {
    const { id } = await $fetch<{ id: number }>('/api/snippets', { method: 'POST', body: draft.value })
    await navigateTo(`/snippets/${id}`)
  }
  catch (e) {
    toast.error(e)
  }
  busy.value = false
}
</script>

<template>
  <div class="page-container py-6 max-w-[64rem] flex flex-col gap-4">
    <h1 class="text-headline-small">
      New snippet
    </h1>
    <snippet-form v-model="draft" is-new :busy="busy" @save="save" @cancel="$router.back()" />
  </div>
</template>
