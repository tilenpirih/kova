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
  <span class="user-avatar" :style="look" :title="tooltip === false ? undefined : name">
    <img v-if="version" :src="`/avatars/${name}?v=${version}`" alt="" :width="size" :height="size" loading="lazy">
    <template v-else>{{ initials(name) }}</template>
  </span>
</template>

<style>
.user-avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 50%;
  color: #fff;
  font-weight: 500;
  line-height: 1;
  vertical-align: middle;
  user-select: none;
}
.user-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
