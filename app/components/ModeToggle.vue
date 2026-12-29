<script setup lang="ts">
import type { TravelMode } from '../../shared/types'

defineProps<{
  enabledModes: TravelMode[]
}>()

const emit = defineEmits<{
  toggle: [mode: TravelMode]
}>()

const modeItems: { label: string; value: TravelMode; icon: string }[] = [
  { label: 'Bus', value: 'bus', icon: 'i-lucide-bus' },
  { label: 'Walk', value: 'walk', icon: 'i-lucide-footprints' },
  { label: 'Bike', value: 'bike', icon: 'i-lucide-bike' },
]
</script>

<template>
  <div
    class="flex items-center gap-1 rounded-full bg-default/95 p-1 shadow-lg ring ring-default backdrop-blur"
    role="group"
    aria-label="Travel modes"
  >
    <span class="px-1.5 text-[10px] font-semibold uppercase tracking-wide text-dimmed">Modes</span>
    <UButton
      v-for="item in modeItems"
      :key="item.value"
      size="xs"
      :variant="enabledModes.includes(item.value) ? 'soft' : 'ghost'"
      :color="enabledModes.includes(item.value) ? 'primary' : 'neutral'"
      :icon="item.icon"
      :disabled="enabledModes.includes(item.value) && enabledModes.length === 1"
      :aria-pressed="enabledModes.includes(item.value)"
      :title="
        enabledModes.includes(item.value) && enabledModes.length === 1
          ? 'Keep at least one mode enabled'
          : undefined
      "
      :data-mode="item.value"
      @click="emit('toggle', item.value)"
    >
      {{ item.label }}
    </UButton>
  </div>
</template>
