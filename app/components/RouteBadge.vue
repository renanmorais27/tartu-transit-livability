<script setup lang="ts">
defineProps<{
  /** Bus route label, e.g. "1" or "12". */
  route: string
}>()
</script>

<template>
  <span
    class="inline-flex h-4 min-w-6 shrink-0 items-center justify-center rounded-full bg-default px-1.5 text-[10px] font-semibold leading-none tabular-nums text-highlighted ring ring-default"
  >
    {{ route }}
  </span>
</template>
