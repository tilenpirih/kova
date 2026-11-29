<script setup lang="ts">
import { mdiSourceRepository } from '@mdi/js'

// Repositories on disk the database doesn't know (copied in, or from before accounts): adopting registers them.
const { data: unadopted, refresh } = await useFetch('/api/admin/unadopted')
const error = ref('')
async function adopt(owner: string, name: string) {
  error.value = ''
  await $fetch('/api/admin/adopt', { method: 'POST', body: { owner, name } }).catch(e => error.value = errorMessage(e))
  await refresh()
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-body-medium text-medium-emphasis">
      Bare repositories in the data folder (<code>repos/&lt;owner&gt;/&lt;name&gt;.git</code>) that aren't registered yet. Adopted ones
      start private; an owner that doesn't exist becomes an organization you own.
    </p>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" :text="error" />
    <v-card v-if="unadopted?.length" variant="outlined" class="border-outline-variant">
      <v-list class="py-0">
        <v-list-item v-for="r in unadopted" :key="`${r.owner}/${r.name}`" :prepend-icon="mdiSourceRepository" :title="`${r.owner}/${r.name}`" class="hairline-b">
          <template #append>
            <v-btn color="primary" variant="tonal" size="small" text="Adopt" @click="adopt(r.owner, r.name)" />
          </template>
        </v-list-item>
      </v-list>
    </v-card>
    <v-alert v-else type="info" variant="tonal" text="Every repository on disk is registered." />
  </div>
</template>
