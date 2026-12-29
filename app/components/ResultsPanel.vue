<script setup lang="ts">
import { computed } from 'vue'
import type { AccessibilityAnalysis, DistanceMode } from '../../shared/types'
import PanelCard from './PanelCard.vue'

const props = defineProps<{
  result: AccessibilityAnalysis | null
  loading: boolean
  showRadius: boolean
  stopCount: number
  mode: DistanceMode
}>()

const emit = defineEmits<{
  'toggle-radius': []
  clear: []
  'change-mode': [mode: DistanceMode]
}>()

const modeItems = [
  { label: 'Walking', value: 'walking' },
  { label: 'Straight line', value: 'straight' },
]

function onMode(value: unknown) {
  if (value === 'walking' || value === 'straight') emit('change-mode', value)
}

function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(2)} km`
}

const distanceLabel = computed(() => {
  if (!props.result) return ''
  if (props.result.fellBack) return 'nearest stop · straight-line (router unavailable)'
  return props.result.distanceKind === 'walking'
    ? 'nearest stop · walking distance'
    : 'nearest stop · straight-line distance'
})

const countsKind = computed(() => {
  if (!props.result) return ''
  return props.result.distanceKind === 'walking' ? 'walking' : 'straight-line'
})

const radiusBands = [
  { key: 'within250', label: '250 m' },
  { key: 'within500', label: '500 m' },
  { key: 'within1000', label: '1 km' },
] as const
</script>

<template>
  <PanelCard class="w-full">
    <header class="flex items-start justify-between gap-3 border-b border-default px-5 py-4">
      <div>
        <h1 class="text-base font-semibold tracking-tight text-highlighted">Tartu Transit Access</h1>
        <p class="mt-0.5 text-xs text-muted">Explore bus-stop accessibility across Tartu</p>
      </div>
      <UBadge color="neutral" variant="soft" size="sm">{{ stopCount }} stops</UBadge>
    </header>

    <div class="space-y-3 px-5 py-4">
      <UToggleGroup
        :model-value="mode"
        :items="modeItems"
        size="sm"
        attached
        class="w-full"
        @update:model-value="onMode"
      />

      <UAlert
        v-if="result?.fellBack"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        title="Street routing unavailable"
        description="Showing straight-line distance instead."
      />

      <UAlert
        v-if="!result && !loading"
        color="primary"
        variant="subtle"
        icon="i-lucide-map-pin"
        title="Click anywhere on the map"
        description="Measure proximity to nearby bus stops."
      />

      <div v-else-if="loading" class="flex items-center gap-2 text-sm text-muted">
        <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
        Measuring accessibility…
      </div>

      <template v-else-if="result">
        <div class="flex items-center justify-between gap-3">
          <UBadge
            size="lg"
            class="font-semibold text-inverted"
            :style="{ backgroundColor: result.rating.color }"
          >
            {{ result.rating.label }}
          </UBadge>
          <span class="text-xs text-muted">Proximity rating</span>
        </div>
        <p class="text-xs leading-relaxed text-muted">{{ result.rating.hint }}</p>

        <div class="rounded-lg bg-elevated p-3 ring ring-default">
          <div class="flex items-baseline justify-between gap-2">
            <span class="min-w-0 truncate text-sm font-medium text-highlighted">
              {{ result.nearest?.stop.name ?? '—' }}
            </span>
            <span class="shrink-0 text-lg font-semibold tabular-nums text-highlighted">
              {{ result.nearest ? formatDistance(result.nearest.distance) : '—' }}
            </span>
          </div>
          <p class="mt-0.5 text-xs text-dimmed">{{ distanceLabel }}</p>
        </div>

        <div>
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium uppercase tracking-wide text-dimmed">Stops within</span>
            <span class="text-xs text-dimmed">{{ countsKind }}</span>
          </div>
          <div class="mt-1 grid grid-cols-3 gap-2">
            <div
              v-for="band in radiusBands"
              :key="band.key"
              class="rounded-lg bg-elevated px-2 py-2 text-center ring ring-default"
            >
              <div class="text-lg font-semibold tabular-nums text-highlighted">
                {{ result.counts[band.key] }}
              </div>
              <div class="text-xs text-muted">{{ band.label }}</div>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-between">
          <UCheckbox
            :model-value="showRadius"
            label="Show 500 m radius"
            size="sm"
            @update:model-value="emit('toggle-radius')"
          />
          <UButton variant="ghost" color="neutral" size="xs" icon="i-lucide-x" @click="emit('clear')">Clear</UButton>
        </div>
      </template>
    </div>

    <footer class="border-t border-default bg-elevated px-5 py-2.5 text-xs leading-relaxed text-dimmed">
      Walking distances via self-hosted OSRM. Stops from Estonian GTFS open data · Map ©
      OpenStreetMap contributors
    </footer>
  </PanelCard>
</template>
