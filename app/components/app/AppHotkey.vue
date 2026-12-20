<script setup lang="ts">
const props = defineProps<{ keys: string }>()

// The server can't tell a Mac: Ctrl there, ⌘ once the page knows (useHotkey's cmd is meta on a Mac, ctrl elsewhere).
const mac = ref(false)
onMounted(() => mac.value = /Mac|iPhone|iPad/.test(navigator.userAgent))
const names = computed(() => props.keys.split('+').map(key => key === 'cmd' ? (mac.value ? '⌘' : 'Ctrl') : key.toUpperCase()))
</script>

<template>
  <span class="hotkey" role="img" :aria-label="t('Keyboard shortcut, {keys}', { keys: names.join(' + ') })">
    <template v-for="(name, i) in names" :key="i">
      <span v-if="i" class="hotkey__divider" aria-hidden="true">+</span>
      <kbd class="hotkey__key" aria-hidden="true">{{ name }}</kbd>
    </template>
  </span>
</template>

<style>
@layer components {
  .hotkey {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    vertical-align: middle;
    line-height: 1.5;
  }
  .hotkey__divider {
    opacity: var(--v-medium-emphasis-opacity);
  }
  .hotkey__key {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.5em;
    margin: 0 1px;
    padding: 0.2rem;
    border: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: 4px;
    background: rgb(var(--v-theme-kbd));
    color: rgb(var(--v-theme-on-kbd));
    box-shadow:
      0 1px 2px 0 rgba(var(--v-shadow-color), 0.3),
      0 1px 3px 1px rgba(var(--v-shadow-color), 0.15);
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 400;
    line-height: 1.5;
  }
}
</style>
