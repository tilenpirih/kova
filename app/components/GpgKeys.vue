<script setup lang="ts">
import { mdiDeleteOutline, mdiKeyChainVariant } from '@mdi/js'

// Settings → Keys: the GPG keys commits are signed with, below the SSH ones.
const dates = useDates()
const { data: keys, refresh } = await useLiveFetch('/api/me/gpg-keys')
const armored = ref('')
// i18n: a command, and how what it prints starts
const [command, start] = ['gpg --armor --export you@acme.com', '-----BEGIN PGP PUBLIC KEY BLOCK-----']
/** As gpg prints it: in fours. */
const spaced = (fingerprint: string) => fingerprint.replace(/(.{4})(?=.)/g, '$1 ')
const busy = ref(false)
async function add() {
  busy.value = true
  try {
    const { fingerprint } = await $fetch<{ fingerprint: string }>('/api/me/gpg-keys', { method: 'POST', body: { key: armored.value } })
    armored.value = ''
    toast.success(t('Key added: {fingerprint}', { fingerprint: spaced(fingerprint) }))
    await refresh()
  }
  catch (e) {
    toast.error(e)
  }
  finally {
    busy.value = false
  }
}
async function remove(id: number, name: string) {
  if (!await confirmed({ title: t('Delete {name}?', { name }), text: t('Commits signed with it no longer show as verified.'), action: t('Delete') }))
    return
  await $fetch(`/api/me/gpg-keys/${id}`, { method: 'DELETE' }).catch(toast.error)
  await refresh()
}
const expiry = (at: string) => new Date(at) > new Date() ? t('expires {when}', { when: dates.date(at) }) : t('expired {when}', { when: dates.date(at) })
</script>

<template>
  <v-card variant="outlined" class="border-outline-variant" :title="t('GPG keys')" :subtitle="t('Commits you sign with one show as verified, when their committer\'s address is your account\'s.')">
    <div class="flex flex-col gap-3 px-4 pb-4">
      <v-list v-if="keys?.length" density="compact" class="py-0 [&_.v-list-item-subtitle]:line-clamp-none">
        <v-list-item
          v-for="k in keys" :key="k.id" :prepend-icon="mdiKeyChainVariant" :title="k.name" lines="three"
          :subtitle="[t('added {when}', { when: dates.ago(k.createdAt) }), k.expiresAt && expiry(k.expiresAt), spaced(k.fingerprint)].filter(Boolean).join(' · ')"
        >
          <template #append>
            <v-btn :icon="mdiDeleteOutline" variant="text" size="small" :title="t('Delete {name}', { name: k.name })" :aria-label="t('Delete {name}', { name: k.name })" @click="remove(k.id, k.name)" />
          </template>
        </v-list-item>
      </v-list>
      <v-form class="flex flex-col items-start gap-2" @submit.prevent="add">
        <v-textarea
          v-model="armored" :label="t('Public key')" :placeholder="start" rows="3" max-rows="10" auto-grow class="font-code w-full"
          :hint="t('Everything this prints: {command}. The same key again, with a later expiry or a new subkey, replaces it.', { command })" persistent-hint
        />
        <v-btn type="submit" color="primary" :loading="busy" :disabled="!armored.trim()" :text="t('Add key')" />
      </v-form>
    </div>
  </v-card>
</template>
