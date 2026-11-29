<script setup lang="ts">
// A person as a picture: their profile picture, else their initials on a colour of their own (nameColor).
// Initials go in the `text` prop, not the default slot: v-avatar shows `image` only when it has no slot at all.
const props = withDefaults(defineProps<{ name: string, size?: number | string, tooltip?: boolean }>(), { size: 28 })
const { data: avatars } = useNuxtData<Record<string, string>>('avatars')
const version = computed(() => avatars.value?.[props.name])
const fontSize = computed(() => `${Math.round(Number(props.size) * 0.4)}px`)
</script>

<template>
  <v-avatar
    :size="size" :color="version ? undefined : nameColor(name)" :image="version ? `/avatars/${name}?v=${version}` : undefined"
    :text="version ? undefined : initials(name)" :title="tooltip === false ? undefined : name" class="user-avatar shrink-0 font-500 text-white"
    :style="{ fontSize }"
  />
</template>
