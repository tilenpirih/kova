<script setup lang="ts">
import { mdiKeyboardSpace } from '@mdi/js'

// How a page's diffs are drawn: whether changes of nothing but spaces show, and side by side or one under the other.
const { chosen, narrow, hideSpace } = useDiffStyle()
</script>

<template>
  <div class="flex items-center gap-2">
    <v-btn
      :icon="mdiKeyboardSpace" size="small" density="comfortable" :variant="hideSpace ? 'tonal' : 'text'" :color="hideSpace ? 'primary' : undefined"
      :title="hideSpace ? t('Show changes of spaces') : t('Hide changes of spaces')" :aria-label="t('Hide changes of spaces')" :aria-pressed="hideSpace" @click="hideSpace = !hideSpace"
    />
    <v-btn-toggle v-if="!narrow" v-model="chosen" mandatory density="compact" variant="outlined" divided color="primary">
      <v-btn value="split" :text="t('Split')" size="small" />
      <v-btn value="unified" :text="t('Unified')" size="small" />
    </v-btn-toggle>
  </div>
</template>
