<script setup lang="ts">
import { computed } from 'vue'
import { formatMinutes as fmtMin } from '../theme/format'
import { timeColor } from '../../shared/color'
import { PLACE_ICON_LUCIDE, PLACE_MARKER_COLOR } from '../theme/placeIcons'
import type { DirectionResult, Place, PlaceResult } from '../../shared/types'
import PanelCard from './PanelCard.vue'

const props = defineProps<{
  places: Place[]
  results: PlaceResult[]
  weeklyTotalMin: number | null
  loading: boolean
  focusPlaceId: string | null
  activePlaceId: string | null
}>()

const emit = defineEmits<{
  add: []
  select: [placeId: string]
  focus: [placeId: string | null]
}>()

const SCALE_MAX = 80

const dirText = (dir: DirectionResult): string =>
  dir.min == null ? 'no route' : fmtMin(dir.min)

const modeIcon = (dir: DirectionResult): string =>
  dir.mode === 'bus'
    ? 'i-lucide-bus'
    : dir.mode === 'bike'
      ? 'i-lucide-bike'
      : 'i-lucide-footprints'

const rows = computed(() => {
  const byId = new Map(props.results.map((r) => [r.placeId, r]))
  return props.places
    .map((place) => ({ place, result: byId.get(place.id) ?? null }))
    .sort((a, b) => {
      const av = a.result?.roundTripMin
      const bv = b.result?.roundTripMin
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      return av - bv
    })
})
</script>

<template>
  <PanelCard class="max-h-[calc(100dvh-2rem)] w-full">
    <header class="border-b border-default px-4 py-3">
      <div class="flex items-baseline justify-between gap-2">
        <h1 class="text-sm font-semibold tracking-tight text-highlighted">My places</h1>
        <UBadge color="neutral" variant="soft" size="sm">{{ places.length }} places</UBadge>
      </div>
      <p class="mt-0.5 text-xs text-muted">
        <template v-if="loading">measuring…</template>
        <template v-else-if="weeklyTotalMin != null">
          <span class="font-semibold text-highlighted">{{ fmtMin(weeklyTotalMin) }}</span> best door-to-door / week
        </template>
        <template v-else>set a candidate, then add places</template>
      </p>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-3 py-2">
      <div v-if="loading && results.length === 0" class="space-y-1.5">
        <USkeleton v-for="i in 3" :key="i" class="h-14 w-full rounded-lg" />
      </div>

      <p v-else-if="places.length === 0" class="rounded-lg bg-elevated p-3 text-xs text-muted ring ring-default">
        Add work, gym, supermarket, school… to see how each one scores from this apartment.
      </p>

      <ul v-else class="space-y-1">
        <li v-for="row in rows" :key="row.place.id">
          <button
            type="button"
            class="w-full rounded-lg px-2 py-1.5 text-left transition"
            :class="
              activePlaceId === row.place.id
                ? 'bg-elevated ring ring-default'
                : focusPlaceId === row.place.id
                  ? 'bg-elevated'
                  : 'hover:bg-elevated'
            "
            @mouseenter="emit('focus', row.place.id)"
            @mouseleave="emit('focus', null)"
            @click="emit('select', row.place.id)"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="flex min-w-0 items-center gap-1.5 text-xs font-medium text-highlighted">
                <span
                  class="grid size-5 shrink-0 place-items-center rounded-full text-white"
                  :style="{ backgroundColor: PLACE_MARKER_COLOR }"
                >
                  <UIcon :name="PLACE_ICON_LUCIDE[row.place.icon]" class="size-3" />
                </span>
                <span class="truncate">{{ row.place.name }}</span>
              </span>
              <span class="shrink-0 text-xs font-semibold tabular-nums text-highlighted">
                <template v-if="row.result">
                  {{
                    row.result.roundTripMin != null ? fmtMin(row.result.roundTripMin) : '—'
                  }}
                </template>
                <template v-else>—</template>
              </span>
            </div>
            <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-accented">
              <div
                v-if="row.result && row.result.roundTripMin != null"
                class="h-full rounded-full"
                :style="{
                  width: `${Math.min(100, (row.result.roundTripMin / SCALE_MAX) * 100)}%`,
                  backgroundColor: timeColor(row.result.roundTripMin),
                }"
              />
            </div>
            <div v-if="row.result" class="mt-0.5 text-xs text-dimmed">
              <template v-if="row.result.out">
                there {{ dirText(row.result.out) }}<UIcon
                  v-if="row.result.out.mode != null"
                  :name="modeIcon(row.result.out)"
                  class="ml-0.5 inline-block size-3 align-middle text-muted"
                />
              </template>
              <template v-if="row.result.out && row.result.back"> · </template>
              <template v-if="row.result.back">
                back {{ dirText(row.result.back) }}<UIcon
                  v-if="row.result.back.mode != null"
                  :name="modeIcon(row.result.back)"
                  class="ml-0.5 inline-block size-3 align-middle text-muted"
                />
              </template>
            </div>
          </button>
        </li>
      </ul>
    </div>

    <footer class="border-t border-default px-3 py-2">
      <UButton block color="primary" size="sm" icon="i-lucide-plus" @click="emit('add')">
        Add place
      </UButton>
    </footer>
  </PanelCard>
</template>
