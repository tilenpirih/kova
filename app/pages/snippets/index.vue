<script setup lang="ts">
import { mdiCodeBraces, mdiLockOutline, mdiPlus } from '@mdi/js'

// Snippets: yours and your organizations' (?mine), or every one you can see.
const route = useRoute()
const user = useUser()
useHead({ title: t('Snippets') })
const mine = computed({
  get: () => !!user.value && route.query.all === undefined,
  set: m => navigateTo({ query: m ? {} : { all: '' } }, { replace: true }),
})
const { data: snippets } = await useFetch('/api/snippets', { query: computed(() => (mine.value ? { mine: '' } : {})), default: () => [] })
const dates = useDates()
</script>

<template>
  <div class="page-container py-6 flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-headline-small">
        {{ t('Snippets') }}
      </h1>
      <div class="flex-grow-1" />
      <app-btn-toggle v-if="user" v-model="mine" mandatory density="compact" variant="outlined" divided color="primary">
        <app-btn :value="true" :text="t('Yours')" size="small" />
        <app-btn :value="false" :text="t('All')" size="small" />
      </app-btn-toggle>
      <app-btn v-if="user" to="/snippets/new" :prepend-icon="mdiPlus" color="primary" :text="t('New snippet')" />
    </div>
    <app-card v-if="snippets.length" variant="outlined" class="border-outline-variant">
      <app-list class="py-0">
        <app-list-item v-for="s in snippets" :key="s.id" :to="`/snippets/${s.id}`" :prepend-icon="mdiCodeBraces" class="hairline-b py-2">
          <div class="list-item-title flex items-center gap-2">
            <span class="truncate">{{ s.title }}</span>
            <app-icon v-if="s.private" :icon="mdiLockOutline" size="14" class="text-medium-emphasis" :aria-label="t('Private')" />
          </div>
          <div class="list-item-subtitle">
            {{ s.owner }} · {{ s.files.join(', ') }} · <span :title="dates.datetime(s.updatedAt)">{{ dates.ago(s.updatedAt) }}</span>
          </div>
        </app-list-item>
      </app-list>
    </app-card>
    <app-empty-state
      v-else :icon="mdiCodeBraces" :headline="t('No snippets yet')"
      :text="t('A few files to keep or share that don\'t need a repository: a script, a config, notes. Each has its history and clones like a repository.')"
    />
  </div>
</template>
