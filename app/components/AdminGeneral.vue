<script setup lang="ts">
import type { Site } from '#shared/types/site'

// Who gets in and how, and a line at the top of every page. Each saves as it's changed; the announcement with its button.
const site = useSite()
const TWO_FACTOR = [
  { value: 'optional', title: t('Up to each person') },
  { value: 'admins', title: t('Site admins need it') },
  { value: 'everyone', title: t('Everyone needs it') },
]
const KINDS = [{ value: 'info', title: t('Information') }, { value: 'warning', title: t('Warning') }]

const busy = ref(false)
async function save(body: Partial<Pick<Site, 'registration' | 'twoFactor'>> & { announcement?: { text: string, kind: string } }, done = t('Saved')) {
  busy.value = true
  try {
    site.value = { ...site.value, ...await $fetch<Site>('/api/admin/general', { method: 'PUT', body }) }
    toast.success(done)
  }
  catch (e) {
    toast.error(e)
  }
  busy.value = false
}
const line = reactive({ text: site.value.announcement?.text ?? '', kind: site.value.announcement?.kind ?? 'info' })
async function takeDown() {
  line.text = ''
  await save({ announcement: line }, t('Taken down'))
}
</script>

<template>
  <v-card variant="outlined" class="border-outline-variant" :title="t('Signing in')">
    <div class="flex flex-col gap-4 px-4 pb-4">
      <v-switch
        :model-value="site.registration === 'open'" :label="t('Anyone can create an account')" color="primary" hide-details :disabled="busy"
        @update:model-value="open => save({ registration: open ? 'open' : 'closed' })"
      />
      <v-select
        :model-value="site.twoFactor" :items="TWO_FACTOR" :label="t('Two-factor sign-in')" :disabled="busy" class="max-w-120" persistent-hint
        :hint="t('Those without it set it up before anything else opens. Their access tokens and SSH keys keep working; their password no longer does for git.')"
        @update:model-value="(twoFactor: Site['twoFactor']) => save({ twoFactor })"
      />
    </div>
  </v-card>
  <v-card variant="outlined" class="border-outline-variant" :title="t('Announcement')" :subtitle="t('A line at the top of every page, signed in or not, until each person puts it away.')">
    <v-form class="flex flex-col gap-3 px-4 pb-4" @submit.prevent="save({ announcement: line })">
      <v-text-field v-model="line.text" :label="t('Text')" :placeholder="t('Down for maintenance on Saturday from 8:00')" maxlength="500" persistent-hint :hint="t('Markdown works: links, **bold**.')" />
      <div class="flex flex-wrap items-center gap-2">
        <v-select v-model="line.kind" :items="KINDS" :label="t('Kind')" density="compact" hide-details class="max-w-48" />
        <v-btn type="submit" color="primary" :disabled="!line.text.trim()" :loading="busy" :text="site.announcement ? t('Save') : t('Announce')" />
        <v-btn v-if="site.announcement" variant="text" :disabled="busy" :text="t('Take it down')" @click="takeDown" />
      </div>
    </v-form>
  </v-card>
</template>
