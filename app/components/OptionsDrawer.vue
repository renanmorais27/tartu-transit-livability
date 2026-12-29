<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatClock as fmtTime, formatMinutes as fmtMin } from '../theme/format'
import { DAY_LABELS } from '../theme/placeIcons'
import { hhmmToMinutes } from '../../shared/time'
import type {
  DirectionalMinutes,
  Place,
  PlaceAlternatives,
  RouteAlternative,
  TravelMode,
} from '../../shared/types'
import PanelCard from './PanelCard.vue'
import JourneyTimeline from './JourneyTimeline.vue'
import RouteBadge from './RouteBadge.vue'

const props = defineProps<{
  place: Place
  day: number
  alternatives: PlaceAlternatives | null
  loading: boolean
  /** Modes the user allows. */
  enabledModes: TravelMode[]
  /** Direct walking minutes, directional (out = candidate → place, back = place → candidate). */
  walkMin: DirectionalMinutes | null
  /** Direct walking distance (metres) per direction. */
  walkDistanceM: { out: number | null; back: number | null } | null
  /** Direct cycling minutes, directional (out = candidate → place, back = place → candidate). */
  bikeMin: DirectionalMinutes | null
  /** Direct cycling distance (metres) per direction. */
  bikeDistanceM: { out: number | null; back: number | null } | null
}>()

const emit = defineEmits<{
  'day-change': [day: number]
  hover: [payload: { alt: RouteAlternative; direction: 'out' | 'back' } | null]
  'hover-walk': [direction: 'out' | 'back' | null]
  'hover-bike': [direction: 'out' | 'back' | null]
}>()

const view = ref<TravelMode>('bus')
const allViewItems: { label: string; value: TravelMode; icon: string }[] = [
  { label: 'Bus', value: 'bus', icon: 'i-lucide-bus' },
  { label: 'Walk', value: 'walk', icon: 'i-lucide-footprints' },
  { label: 'Bike', value: 'bike', icon: 'i-lucide-bike' },
]
const viewItems = computed(() =>
  allViewItems.filter((item) => props.enabledModes.includes(item.value)),
)

function clearHover() {
  emit('hover', null)
  emit('hover-walk', null)
  emit('hover-bike', null)
}

function setView(value: unknown) {
  if (value !== 'bus' && value !== 'walk' && value !== 'bike') return
  if (!props.enabledModes.includes(value)) return
  view.value = value
  clearHover()
}

watch(
  () => props.enabledModes,
  (modes) => {
    if (!modes.includes(view.value)) {
      view.value = modes[0] ?? 'bus'
      clearHover()
    }
  },
  { immediate: true, deep: true },
)

const dayItems = DAY_LABELS.map((label, i) => ({ label: label.slice(0, 2), value: i }))

const fmtDistance = (meters: number): string =>
  meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`

function onDay(value: unknown) {
  if (typeof value === 'number') emit('day-change', value)
}

const groups = computed(() => {
  const result: { key: 'out' | 'back'; label: string; target: string; alts: RouteAlternative[] }[] = []
  if (props.place.out) {
    result.push({
      key: 'out',
      label: 'There',
      target:
        props.place.out.mode === 'arriveBy'
          ? `arrive by ${props.place.out.time}`
          : `depart at ${props.place.out.time}`,
      alts: props.alternatives?.out ?? [],
    })
  }
  if (props.place.back) {
    result.push({
      key: 'back',
      label: 'Back',
      target:
        props.place.back.mode === 'arriveBy'
          ? `arrive by ${props.place.back.time}`
          : `depart at ${props.place.back.time}`,
      alts: props.alternatives?.back ?? [],
    })
  }
  return result
})

function buildDirectGroups(
  times: DirectionalMinutes | null,
  distances: { out: number | null; back: number | null } | null,
) {
  if (!times) return []
  const rows: {
    key: 'out' | 'back'
    label: string
    target: string
    durationMin: number
    distanceM: number | null
    departMin: number
    arriveMin: number
  }[] = []
  for (const key of ['out', 'back'] as const) {
    const event = props.place[key]
    if (!event) continue
    const durationMin = times[key]
    const target = hhmmToMinutes(event.time)
    rows.push({
      key,
      label: key === 'out' ? 'There' : 'Back',
      target: event.mode === 'arriveBy' ? `arrive by ${event.time}` : `depart at ${event.time}`,
      durationMin,
      distanceM: distances?.[key] ?? null,
      departMin: event.mode === 'arriveBy' ? target - durationMin : target,
      arriveMin: event.mode === 'arriveBy' ? target : target + durationMin,
    })
  }
  return rows
}

const walkGroups = computed(() => buildDirectGroups(props.walkMin, props.walkDistanceM))
const bikeGroups = computed(() => buildDirectGroups(props.bikeMin, props.bikeDistanceM))
const isBike = computed(() => view.value === 'bike')
const directTimes = computed(() => (isBike.value ? props.bikeMin : props.walkMin))
const directGroups = computed(() => (isBike.value ? bikeGroups.value : walkGroups.value))

function hoverDirect(direction: 'out' | 'back' | null) {
  if (isBike.value) emit('hover-bike', direction)
  else emit('hover-walk', direction)
}
</script>

<template>
  <PanelCard class="max-h-[40vh] w-full">
    <header class="flex items-center justify-between gap-2 border-b border-default px-3 py-2">
      <UTabs
        :model-value="view"
        :items="viewItems"
        size="xs"
        variant="pill"
        @update:model-value="setView"
      />
      <UToggleGroup
        v-if="view === 'bus'"
        :model-value="day"
        :items="dayItems"
        size="xs"
        attached
        @update:model-value="onDay"
      />
    </header>

    <!-- Bus options -->
    <div v-if="view === 'bus'" class="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
      <div v-if="loading" class="space-y-1.5">
        <USkeleton v-for="i in 4" :key="i" class="h-10 w-full rounded-lg" />
      </div>

      <template v-else>
        <div v-for="group in groups" :key="group.key">
          <div class="mb-1 flex items-baseline justify-between gap-2">
            <h3 class="text-xs font-semibold uppercase tracking-wide text-dimmed">{{ group.label }}</h3>
            <span class="text-xs text-muted">{{ group.target }}</span>
          </div>

          <p v-if="group.alts.length === 0" class="rounded-lg bg-elevated px-2.5 py-1.5 text-xs text-muted ring ring-default">
            No bus options found for this day and time.
          </p>

          <ul v-else class="space-y-1">
            <li
              v-for="(alt, i) in group.alts.slice(0, 5)"
              :key="i"
              tabindex="0"
              class="group cursor-pointer rounded-lg bg-elevated px-2.5 py-1.5 ring ring-default transition outline-none hover:bg-accented focus-visible:ring-2 focus-visible:ring-primary"
              @mouseenter="emit('hover', { alt, direction: group.key })"
              @mouseleave="emit('hover', null)"
              @focus="emit('hover', { alt, direction: group.key })"
              @blur="emit('hover', null)"
            >
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span class="flex shrink-0 items-center gap-0.5">
                  <template v-for="(ride, j) in alt.routeShort.split('→')" :key="j">
                    <UIcon v-if="j" name="i-lucide-arrow-right" class="size-3 text-dimmed" />
                    <RouteBadge :route="ride.trim()" />
                  </template>
                </span>
                <span class="whitespace-nowrap font-semibold tabular-nums text-highlighted">
                  {{ fmtTime(alt.departMin) }} → {{ fmtTime(alt.arriveMin) }}
                </span>
                <span class="whitespace-nowrap font-semibold tabular-nums text-highlighted">
                  {{ fmtMin(alt.totalMin) }}
                </span>
                <span class="ml-auto whitespace-nowrap text-right text-[11px] leading-tight text-dimmed">
                  <template v-if="alt.headwayMin != null">every {{ Math.round(alt.headwayMin) }}′</template>
                  <template v-if="alt.lastDepartMin != null"> · last {{ fmtTime(alt.lastDepartMin) }}</template>
                </span>
              </div>

              <!-- Expands on hover: chronological door-to-door timeline -->
              <div
                class="grid grid-rows-[0fr] transition-all duration-200 group-hover:grid-rows-[1fr] group-focus-within:grid-rows-[1fr]"
              >
                <div class="overflow-hidden">
                  <JourneyTimeline
                    :alt="alt"
                    :direction="group.key"
                    :place-name="place.name"
                    class="mt-2 border-t border-default pt-2"
                  />
                </div>
              </div>
            </li>
          </ul>
        </div>
      </template>
    </div>

    <!-- Walking / cycling options -->
    <div v-else class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
      <p v-if="directTimes == null" class="rounded-lg bg-elevated px-2.5 py-1.5 text-xs text-muted ring ring-default">
        Set an apartment location to see {{ isBike ? 'cycling' : 'walking' }} times.
      </p>

      <template v-else>
        <p class="mb-2 text-xs text-muted">
          {{ isBike ? 'By bike, door to door — no bus needed.' : 'On foot, door to door — no bus needed.' }}
        </p>

        <div v-for="group in directGroups" :key="group.key" class="mb-3 last:mb-0">
          <div class="mb-1 flex items-baseline justify-between gap-2">
            <h3 class="text-xs font-semibold uppercase tracking-wide text-dimmed">{{ group.label }}</h3>
            <span class="text-xs text-muted">{{ group.target }}</span>
          </div>

          <div
            tabindex="0"
            class="cursor-pointer rounded-lg bg-elevated px-2.5 py-1.5 ring ring-default transition outline-none hover:bg-accented focus-visible:ring-2 focus-visible:ring-primary"
            @mouseenter="hoverDirect(group.key)"
            @mouseleave="hoverDirect(null)"
            @focus="hoverDirect(group.key)"
            @blur="hoverDirect(null)"
          >
            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <UIcon
                :name="isBike ? 'i-lucide-bike' : 'i-lucide-footprints'"
                class="size-3.5 shrink-0 text-muted"
              />
              <span class="font-semibold tabular-nums text-highlighted">
                {{ fmtTime(group.departMin) }} → {{ fmtTime(group.arriveMin) }}
              </span>
              <span class="font-semibold text-highlighted">{{ fmtMin(group.durationMin) }}</span>
              <span v-if="group.distanceM != null" class="ml-auto text-xs text-dimmed">
                {{ fmtDistance(group.distanceM) }}
              </span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </PanelCard>
</template>
