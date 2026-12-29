<script setup lang="ts">
import { computed } from 'vue'
import { formatClock as fmtTime, formatMinutes as fmtMin } from '../theme/format'
import { Time } from '@internationalized/date'
import { timeColor } from '../../shared/color'
import { DAY_LABELS, PLACE_ICON_LUCIDE, PLACE_ICON_OPTIONS, PLACE_MARKER_COLOR } from '../theme/placeIcons'
import type {
  EventSpec,
  LegResult,
  Place,
  PlaceDraft,
  PlaceResult,
  TimeMode,
  TravelMode,
} from '../../shared/types'
import PanelCard from './PanelCard.vue'
import RouteBadge from './RouteBadge.vue'

const props = defineProps<{
  draft: PlaceDraft | null
  place: Place | null
  result: PlaceResult | null
  /** Modes the user allows. */
  enabledModes: TravelMode[]
  /** Shrink the card when it shares the right column with the bus-options card. */
  compact?: boolean
}>()

const emit = defineEmits<{
  close: []
  edit: [place: Place]
  remove: [id: string]
  save: [place: Place]
  cancel: []
  patch: [partial: Partial<PlaceDraft>]
  'update-event': [payload: { which: 'out' | 'back'; enabled?: boolean; time?: string; mode?: TimeMode }]
}>()

const DIRECTION_GROUPS = [
  { dir: 'outbound' as const, label: 'There' },
  { dir: 'inbound' as const, label: 'Back' },
]

function directTimeLabel(times: PlaceResult['walkMin']): string {
  const out = Math.round(times.out)
  const back = Math.round(times.back)
  if (out === back) return fmtMin(times.out)
  if (out < 60 && back < 60) return `${out} / ${back} min`
  return `${fmtMin(times.out)} / ${fmtMin(times.back)}`
}

const modeItems = [
  { label: 'Arrive by', value: 'arriveBy' },
  { label: 'Depart at', value: 'departAt' },
]

const dayItems = DAY_LABELS.map((label, i) => ({ label: label.slice(0, 2), value: i }))

function dayLabel(index: number): string {
  return DAY_LABELS[index] ?? ''
}

interface DayRun {
  start: number
  end: number
}

function dayRuns(days: number[]): DayRun[] {
  const set = new Set(days)
  const runs: DayRun[] = []
  let i = 0
  while (i < 7) {
    if (!set.has(i)) {
      i++
      continue
    }
    let j = i
    while (j + 1 < 7 && set.has(j + 1)) j++
    runs.push({ start: i, end: j })
    i = j + 1
  }
  return runs
}

function daysText(days: number[]): string {
  return dayRuns(days)
    .map(({ start, end }) =>
      end > start ? `${dayLabel(start)}–${dayLabel(end)}` : dayLabel(start),
    )
    .join(', ')
}

const modeText = (event: EventSpec): string =>
  event.mode === 'arriveBy' ? `arrive by ${event.time}` : `depart ≥ ${event.time}`

function scheduleText(place: Place): string {
  const parts = [daysText(place.days)]
  if (place.out) parts.push(`there ${modeText(place.out)}`)
  if (place.back) parts.push(`back ${modeText(place.back)}`)
  return parts.join(' · ')
}

function legsFor(direction: 'outbound' | 'inbound') {
  if (!props.result) return [] as LegResult[]
  return props.result.legs.filter((leg) => leg.direction === direction)
}

/** Compact day label, e.g. "Mon–Fri" or "Mon,Wed". */
function daysLabel(days: number[]): string {
  return dayRuns(days)
    .flatMap(({ start, end }) =>
      end - start >= 2
        ? [`${dayLabel(start)}–${dayLabel(end)}`]
        : Array.from({ length: end - start + 1 }, (_, offset) => dayLabel(start + offset)),
    )
    .join(',')
}

interface LegGroup {
  key: string
  days: number[]
  leg: LegResult
}

/** Collapse legs that resolve to the same journey into one row with a day range. */
function legGroups(direction: 'outbound' | 'inbound'): LegGroup[] {
  const groups: LegGroup[] = []
  for (const leg of legsFor(direction)) {
    const key = [
      leg.mode,
      leg.departMin,
      leg.arriveMin,
      Math.round(leg.totalMin),
      leg.routeShort,
      leg.transferStop,
      Math.round(leg.headwayMin ?? 0),
    ].join('|')
    const existing = groups.find((group) => group.key === key)
    if (existing) existing.days.push(leg.day)
    else groups.push({ key, days: [leg.day], leg })
  }
  return groups.map((group) => ({ ...group, days: [...group.days].sort((a, b) => a - b) }))
}

function legTitle(leg: LegResult): string {
  const parts: string[] = []
  if (leg.boardStop) parts.push(`board ${leg.boardStop}`)
  if (leg.transferStop) parts.push(`change at ${leg.transferStop}`)
  if (leg.alightStop) parts.push(`alight ${leg.alightStop}`)
  if (leg.headwayMin != null) parts.push(`every ${Math.round(leg.headwayMin)} min`)
  return parts.join(' · ')
}

// --- Form editing ----------------------------------------------------------
function patch(partial: Partial<PlaceDraft>) {
  emit('patch', partial)
}

function onName(value: unknown) {
  patch({ name: String(value ?? '') })
}

function onDays(value: unknown) {
  if (Array.isArray(value)) {
    patch({ days: value.map(Number).sort((a, b) => a - b) })
  }
}

function toggleEvent(which: 'out' | 'back', enabled: boolean) {
  emit('update-event', { which, enabled })
}

function onEventTime(which: 'out' | 'back', value: unknown) {
  emit('update-event', { which, time: String(value ?? '') })
}

function onEventMode(which: 'out' | 'back', value: unknown) {
  if (value === 'arriveBy' || value === 'departAt') emit('update-event', { which, mode: value })
}

/** "HH:MM" → Time for UInputTime. */
function timeToValue(value: string | undefined): Time | undefined {
  if (!value) return undefined
  const [h, m] = value.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return undefined
  return new Time(h, m)
}

/** Time (from UInputTime) → "HH:MM". */
function timeFromValue(value: unknown): string {
  if (value && typeof value === 'object' && 'hour' in value && 'minute' in value) {
    const t = value as { hour: number; minute: number }
    return `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`
  }
  return ''
}

const onToggleOut = (v: unknown) => toggleEvent('out', !!v)
const onOutTime = (v: unknown) => onEventTime('out', timeFromValue(v))
const onOutMode = (v: unknown) => onEventMode('out', v)
const onToggleBack = (v: unknown) => toggleEvent('back', !!v)
const onBackTime = (v: unknown) => onEventTime('back', timeFromValue(v))
const onBackMode = (v: unknown) => onEventMode('back', v)

const canSave = computed(() => {
  const d = props.draft
  if (!d) return false
  const hasEvent = (event: EventSpec | null) => !!event && event.time.trim().length > 0
  return (
    d.name.trim().length > 0 &&
    d.lat != null &&
    d.lon != null &&
    d.days.length > 0 &&
    (hasEvent(d.out) || hasEvent(d.back))
  )
})

function save() {
  const d = props.draft
  if (!d || !canSave.value) return
  emit('save', {
    id: d.id ?? crypto.randomUUID(),
    name: d.name.trim(),
    icon: d.icon,
    lat: d.lat as number,
    lon: d.lon as number,
    days: [...d.days].sort((a, b) => a - b),
    out: d.out && d.out.time ? { ...d.out } : null,
    back: d.back && d.back.time ? { ...d.back } : null,
  })
}
</script>

<template>
  <PanelCard
    class="max-h-[calc(100dvh-2rem)] w-full"
    :class="compact ? 'sm:max-h-[40vh]' : ''"
  >
    <!-- Add / edit form -->
    <form v-if="draft" class="flex min-h-0 flex-col" @submit.prevent="save">
      <header class="flex items-center justify-between border-b border-default px-4 py-3">
        <h1 class="text-sm font-semibold text-highlighted">{{ draft.id ? 'Edit place' : 'New place' }}</h1>
        <UButton variant="ghost" color="neutral" size="xs" icon="i-lucide-x" @click="emit('cancel')">Cancel</UButton>
      </header>

      <div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        <UFormField label="Name">
          <UInput
            :model-value="draft.name"
            placeholder="e.g. Work"
            size="sm"
            class="w-full"
            @update:model-value="onName"
          />
        </UFormField>

        <UFormField label="Icon">
          <div class="flex flex-wrap gap-1">
            <UButton
              v-for="option in PLACE_ICON_OPTIONS"
              :key="option.value"
              :color="draft.icon === option.value ? 'primary' : 'neutral'"
              :variant="draft.icon === option.value ? 'soft' : 'ghost'"
              size="sm"
              :title="option.label"
              @click="patch({ icon: option.value })"
            >
              <UIcon :name="PLACE_ICON_LUCIDE[option.value]" class="size-4" />
            </UButton>
          </div>
        </UFormField>

        <div class="rounded-lg bg-elevated px-2 py-1.5 text-xs ring ring-default">
          <span v-if="draft.lat != null && draft.lon != null" class="inline-flex items-center gap-1 text-muted">
            <UIcon name="i-lucide-map-pin" class="size-3" />
            Location set
          </span>
          <span v-else class="text-warning">Click the map to set the location</span>
        </div>

        <UFormField label="Days">
          <UToggleGroup
            :model-value="draft.days"
            :items="dayItems"
            type="multiple"
            size="xs"
            attached
            class="w-full"
            @update:model-value="onDays"
          />
        </UFormField>

        <div class="rounded-lg bg-elevated p-2 ring ring-default">
          <UCheckbox
            :model-value="!!draft.out"
            label="There (home → place)"
            size="sm"
            @update:model-value="onToggleOut"
          />
          <div v-if="draft.out" class="mt-2 flex items-center gap-2">
            <UInputTime
              :model-value="timeToValue(draft.out?.time)"
              size="sm"
              :hour-cycle="24"
              class="w-28"
              @update:model-value="onOutTime"
            />
            <UToggleGroup
              :model-value="draft.out?.mode"
              :items="modeItems"
              size="xs"
              attached
              class="flex-1"
              @update:model-value="onOutMode"
            />
          </div>
        </div>

        <div class="rounded-lg bg-elevated p-2 ring ring-default">
          <UCheckbox
            :model-value="!!draft.back"
            label="Back (place → home)"
            size="sm"
            @update:model-value="onToggleBack"
          />
          <div v-if="draft.back" class="mt-2 flex items-center gap-2">
            <UInputTime
              :model-value="timeToValue(draft.back?.time)"
              size="sm"
              :hour-cycle="24"
              class="w-28"
              @update:model-value="onBackTime"
            />
            <UToggleGroup
              :model-value="draft.back?.mode"
              :items="modeItems"
              size="xs"
              attached
              class="flex-1"
              @update:model-value="onBackMode"
            />
          </div>
        </div>

        <UAlert
          v-if="!canSave"
          color="warning"
          variant="subtle"
          icon="i-lucide-info"
          description="Name, location, days and at least one trip time are required."
        />
      </div>

      <footer class="border-t border-default px-4 py-2">
        <UButton type="submit" block color="primary" size="sm" :disabled="!canSave">
          {{ draft.id ? 'Save changes' : 'Add place' }}
        </UButton>
      </footer>
    </form>

    <!-- Place detail -->
    <template v-else-if="place">
      <header class="flex items-center justify-between border-b border-default px-4 py-3">
        <div class="flex min-w-0 items-center gap-2">
          <span
            class="grid size-6 shrink-0 place-items-center rounded-full text-white"
            :style="{ backgroundColor: PLACE_MARKER_COLOR }"
          >
            <UIcon :name="PLACE_ICON_LUCIDE[place.icon]" class="size-3.5" />
          </span>
          <h1 class="truncate text-sm font-semibold text-highlighted">{{ place.name }}</h1>
        </div>
        <div class="flex shrink-0 items-center gap-0.5">
          <UButton
            variant="ghost"
            color="neutral"
            size="xs"
            icon="i-lucide-pencil"
            aria-label="Edit place"
            title="Edit"
            @click="emit('edit', place)"
          />
          <UButton
            variant="ghost"
            color="error"
            size="xs"
            icon="i-lucide-trash"
            aria-label="Delete place"
            title="Delete"
            @click="emit('remove', place.id)"
          />
          <UButton
            variant="ghost"
            color="neutral"
            size="xs"
            icon="i-lucide-x"
            aria-label="Close"
            title="Close"
            @click="emit('close')"
          />
        </div>
      </header>

      <div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        <p class="text-xs text-muted">{{ scheduleText(place) }}</p>

        <div v-if="result" class="flex flex-wrap items-center gap-1.5">
          <UBadge
            v-if="enabledModes.includes('walk')"
            color="neutral"
            variant="soft"
            size="sm"
            :title="`There ${fmtMin(result.walkMin.out)} · Back ${fmtMin(result.walkMin.back)}`"
          >
            <UIcon name="i-lucide-footprints" class="size-3" />
            {{ directTimeLabel(result.walkMin) }}
          </UBadge>
          <UBadge
            v-if="enabledModes.includes('bike')"
            color="neutral"
            variant="soft"
            size="sm"
            :title="`There ${fmtMin(result.bikeMin.out)} · Back ${fmtMin(result.bikeMin.back)}`"
          >
            <UIcon name="i-lucide-bike" class="size-3" />
            {{ directTimeLabel(result.bikeMin) }}
          </UBadge>
          <UBadge
            v-if="enabledModes.includes('bus') && result.hasBus"
            color="neutral"
            variant="soft"
            size="sm"
          >
            <UIcon name="i-lucide-bus" class="size-3" />
            {{ fmtMin(result.busAvgMin ?? 0) }} avg
          </UBadge>
          <UBadge
            v-if="enabledModes.includes('bus') && !result.hasBus"
            color="warning"
            variant="subtle"
            size="sm"
          >
            no bus route
          </UBadge>
        </div>

        <div v-if="result" class="space-y-2.5">
          <template v-for="group in DIRECTION_GROUPS" :key="group.dir">
            <div v-if="legGroups(group.dir).length">
              <div class="mb-1 text-xs font-semibold uppercase tracking-wide text-dimmed">{{ group.label }}</div>
              <ul class="space-y-1">
                <li
                  v-for="item in legGroups(group.dir)"
                  :key="item.key"
                  class="flex items-center gap-1.5 text-xs"
                  :title="[legTitle(item.leg), item.days.map((d) => dayLabel(d)).join(', ')].filter(Boolean).join(' · ') || undefined"
                >
                  <span
                    class="size-1.5 shrink-0 rounded-full"
                    :style="{ backgroundColor: timeColor(item.leg.totalMin) }"
                  />
                  <span class="w-[4.5rem] shrink-0 truncate text-muted">{{ daysLabel(item.days) }}</span>

                  <template v-if="item.leg.mode === 'walk'">
                    <UIcon name="i-lucide-footprints" class="size-3 shrink-0 text-muted" />
                    <span class="text-muted">walk only</span>
                    <span class="ml-auto shrink-0 font-medium tabular-nums text-highlighted">
                      {{ fmtMin(item.leg.totalMin) }}
                    </span>
                  </template>

                  <template v-else-if="item.leg.mode === 'bike'">
                    <UIcon name="i-lucide-bike" class="size-3 shrink-0 text-muted" />
                    <span class="shrink-0 tabular-nums text-highlighted">
                      {{ item.leg.departMin != null ? fmtTime(item.leg.departMin) : '—' }}
                      <span class="text-dimmed">→</span>
                      {{ item.leg.arriveMin != null ? fmtTime(item.leg.arriveMin) : '—' }}
                    </span>
                    <span class="ml-auto shrink-0 font-medium tabular-nums text-highlighted">
                      {{ fmtMin(item.leg.totalMin) }}
                    </span>
                  </template>

                  <template v-else>
                    <span class="shrink-0 tabular-nums text-highlighted">
                      {{ item.leg.departMin != null ? fmtTime(item.leg.departMin) : '—' }}
                      <span class="text-dimmed">→</span>
                      {{ item.leg.arriveMin != null ? fmtTime(item.leg.arriveMin) : '—' }}
                    </span>
                    <span class="ml-auto shrink-0 font-medium tabular-nums text-highlighted">
                      {{ fmtMin(item.leg.totalMin) }}
                    </span>
                    <span class="flex shrink-0 items-center gap-0.5">
                      <template v-if="item.leg.rides.length">
                        <template v-for="(ride, j) in item.leg.rides" :key="j">
                          <UIcon v-if="j" name="i-lucide-arrow-right" class="size-3 text-dimmed" />
                          <RouteBadge :route="ride.routeShort" />
                        </template>
                      </template>
                      <RouteBadge v-else :route="item.leg.routeShort" />
                    </span>
                  </template>
                </li>
              </ul>
            </div>
          </template>
        </div>
      </div>
    </template>
  </PanelCard>
</template>
