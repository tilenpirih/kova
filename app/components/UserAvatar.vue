<script setup lang="ts">
// A person as a picture: their profile picture, else their initials on a colour of their own (nameColor). Plain
// elements, not v-avatar (its picture is a v-img): lists show one a row and a blame one a hunk, and each Vuetify
// component costs the server's render more than this whole one.
const props = withDefaults(defineProps<{ name: string, size?: number | string, tooltip?: boolean }>(), { size: 28 })
const { data: avatars } = useNuxtData<Record<string, string>>('avatars')
const version = computed(() => avatars.value?.[props.name])
const look = computed(() => {
  const px = Number(props.size)
  return { width: `${px}px`, height: `${px}px`, fontSize: `${Math.round(px * 0.4)}px`, background: version.value ? undefined : nameColor(props.name) }
})
</script>

<template>
  <span
    class="user-avatar inline-flex flex-none items-center justify-center overflow-hidden rounded-full text-white font-500 leading-none align-middle select-none"
    :style="look" :title="tooltip === false ? undefined : name"
  >
    <img v-if="version" :src="`/avatars/${name}?v=${version}`" alt="" :width="size" :height="size" loading="lazy" class="size-full object-cover">
    <template v-else>{{ initials(name) }}</template>
  </span>
</template>
