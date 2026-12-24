<script setup lang="ts">
import type { SignatureState } from '#shared/types/git'
import { mdiCheckDecagram, mdiSealVariant } from '@mdi/js'

// A signed commit's badge: verified or not, and why when it's opened.
const { signature } = defineProps<{ signature: SignatureState }>()
const why = computed(() => {
  const { verified, by, kind } = signature
  if (kind === 'gpg') {
    return verified
      ? t('Signed with {name}\'s GPG key, and the committer\'s address is theirs.', { name: by! })
      : by
        ? t('Signed with {name}\'s GPG key, but the committer\'s address isn\'t the one of their account.', { name: by })
        : t('Signed with a GPG key no one here has in their settings, one that had expired, or the commit was changed after it was signed.')
  }
  if (verified)
    return t('Signed with {name}\'s SSH key, and the committer\'s address is theirs.', { name: by! })
  if (by)
    return t('Signed with {name}\'s SSH key, but the committer\'s address isn\'t the one of their account.', { name: by })
  return kind
    ? t('Signed with an SSH key no one here has in their settings, or the commit was changed after it was signed.')
    : t('Signed with a kind of key that can\'t be checked here: SSH and GPG keys can.')
})
</script>

<template>
  <v-menu location="bottom" max-width="360">
    <template #activator="{ props: menu }">
      <v-chip
        v-bind="menu" size="small" variant="tonal" :color="signature.verified ? 'success' : undefined" :prepend-icon="signature.verified ? mdiCheckDecagram : mdiSealVariant"
        :text="signature.verified ? t('Verified') : signature.by ? t('Signed') : t('Not verified')"
      />
    </template>
    <v-card class="p-4 flex flex-col gap-2 text-body-medium">
      {{ why }}
      <code v-if="signature.fingerprint" class="font-code text-body-small text-medium-emphasis wrap-anywhere">{{ signature.fingerprint }}</code>
    </v-card>
  </v-menu>
</template>
