<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  formatMinutes as fmtMin,
  formatTableMinutes,
  formatWeeklyMinutes,
} from '../theme/format'
import { timeColor, timeTint } from '../../shared/color'
import { api } from '../api'
import { PLACE_ICON_LUCIDE, PLACE_MARKER_COLOR } from '../theme/placeIcons'
import type {
  Candidate,
  DirectionResult,
  MatrixRow,
  Place,
  PlaceResult,
  TravelMode,
} from '../../shared/types'

const props = defineProps<{
  candidates: Candidate[]
  places: Place[]
  modes: TravelMode[]
  activeCandidateId: string | null
}>()

const emit = defineEmits<{
  select: [id: string]
  'open-place': [payload: { candidateId: string; placeId: string }]
}>()

const open = ref(false)
const rows = ref<MatrixRow[]>([])
const loading = ref(false)
const failed = ref(false)

let req = 0
let loadedSig = ''

type SortKey = 'weekly' | string
const sortKey = ref<SortKey>('weekly')
const sortDir = ref<'asc' | 'desc'>('asc')

const legend = computed(
  () => `linear-gradient(90deg, ${timeColor(0)}, ${timeColor(20)}, ${timeColor(40)})`,
)

const signature = (): string =>
  `${props.modes.join(',')}|${props.candidates.map((c) => c.id).join(',')}|${props.places
    .map(
      (p) =>
        `${p.id}:${p.days.join('')}:${p.out?.time ?? ''}:${p.out?.mode ?? ''}:${p.back?.time ?? ''}:${p.back?.mode ?? ''}`,
    )
    .join(';')}`

async function refresh(force = false) {
  if (!props.candidates.length || !props.places.length) {
    rows.value = []
    loadedSig = ''
    return
  }
  const sig = signature()
  if (!force && sig === loadedSig && rows.value.length > 0) return

  const id = ++req
  loading.value = true
  failed.value = false
  try {
    const result = await api.matrix(props.candidates, props.places, props.modes)
    if (id === req) {
      rows.value = result
      loadedSig = sig
    }
  } catch {
    if (id === req) {
      rows.value = []
      loadedSig = ''
      failed.value = true
    }
  } finally {
    if (id === req) loading.value = false
  }
}

function toggle() {
  open.value = !open.value
  if (open.value) {
    void refresh()
  } else {
    req++
    loading.value = false
  }
}

watch(
  [() => props.candidates, () => props.places, () => props.modes],
  () => {
    if (sortKey.value !== 'weekly' && !props.places.some((p) => p.id === sortKey.value)) {
      sortKey.value = 'weekly'
      sortDir.value = 'asc'
    }
    loadedSig = ''
    if (open.value) void refresh(true)
  },
  { deep: true },
)

function toggleSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortKey.value = key
    sortDir.value = 'asc'
  }
}

function sortAria(key: SortKey): 'ascending' | 'descending' | 'none' {
  if (sortKey.value !== key) return 'none'
  return sortDir.value === 'asc' ? 'ascending' : 'descending'
}

const sortArrow = (key: SortKey): string => {
  if (sortKey.value !== key) return '↕'
  return sortDir.value === 'asc' ? '↑' : '↓'
}

const sortLabel = computed(() => {
  const place = props.places.find((p) => p.id === sortKey.value)
  return place ? place.name : 'Weekly total'
})

const sortedRows = computed(() => {
  const key = sortKey.value
  const sign = sortDir.value === 'asc' ? 1 : -1
  const valueFor = (row: MatrixRow): number | null => {
    if (key === 'weekly') return row.weeklyTotalMin
    const value = row.cells[key]?.roundTripMin
    return value == null ? null : value
  }
  return [...rows.value].sort((a, b) => {
    const av = valueFor(a)
    const bv = valueFor(b)
    if (av == null && bv == null) {
      return a.weeklyTotalMin - b.weeklyTotalMin || a.candidate.name.localeCompare(b.candidate.name)
    }
    if (av == null) return 1
    if (bv == null) return -1
    if (av !== bv) return (av - bv) * sign
    if (a.weeklyTotalMin !== b.weeklyTotalMin) return a.weeklyTotalMin - b.weeklyTotalMin
    return a.candidate.name.localeCompare(b.candidate.name)
  })
})

const bestByPlace = computed<Record<string, number | null>>(() => {
  const best: Record<string, number | null> = {}
  for (const place of props.places) {
    let min: number | null = null
    for (const row of rows.value) {
      const value = row.cells[place.id]?.roundTripMin
      if (value != null && (min == null || value < min)) min = value
    }
    best[place.id] = min
  }
  return best
})

const bestWeekly = computed(() => {
  if (!rows.value.length) return null
  return Math.min(...rows.value.map((row) => row.weeklyTotalMin))
})

const isBest = (value: number | null | undefined, best: number | null): boolean =>
  value != null && best != null && Math.abs(value - best) < 1e-6

function modeIcon(mode: DirectionResult['mode'] | null): string | null {
  switch (mode) {
    case 'bus':
      return 'i-lucide-bus'
    case 'bike':
      return 'i-lucide-bike'
    case 'walk':
      return 'i-lucide-footprints'
    default:
      return null
  }
}

function cellModeIcons(cell: PlaceResult): string[] {
  const icons = new Set<string>()
  for (const dir of [cell.out, cell.back]) {
    const icon = modeIcon(dir?.mode ?? null)
    if (icon) icons.add(icon)
  }
  return [...icons]
}

function formatDirection(label: 'There' | 'Back', dir: DirectionResult | null): string {
  if (!dir) return `${label}: —`
  if (dir.min == null || dir.mode == null) return `${label}: no route`
  return `${label} ${fmtMin(dir.min)} (${dir.mode})`
}

function cellTooltip(candidate: Candidate, place: Place, cell: PlaceResult): string {
  return [
    `${candidate.name} · ${place.name}`,
    `${formatDirection('There', cell.out)} · ${formatDirection('Back', cell.back)}`,
    cell.roundTripMin == null ? 'Round trip: no route' : `Round trip ${fmtMin(cell.roundTripMin)}`,
    'Click to open this place',
  ].join('\n')
}

interface CellView {
  placeId: string
  label: string
  style: Record<string, string>
  unavailable: boolean
  best: boolean
  modeIcons: string[]
  tooltip: string
}

interface RowView {
  candidate: Candidate
  active: boolean
  weeklyTotal: string
  weeklyTotalTitle: string
  weeklyBest: boolean
  cells: (CellView | null)[]
}

const matrix = computed<RowView[]>(() => {
  const placeBest = bestByPlace.value
  const weekBest = bestWeekly.value
  return sortedRows.value.map((row) => ({
    candidate: row.candidate,
    active: row.candidate.id === props.activeCandidateId,
    weeklyTotal: formatWeeklyMinutes(row.weeklyTotalMin),
    weeklyTotalTitle: fmtMin(row.weeklyTotalMin),
    weeklyBest: isBest(row.weeklyTotalMin, weekBest),
    cells: props.places.map((place): CellView | null => {
      const cell = row.cells[place.id]
      if (!cell) return null
      const roundTripMin = cell.roundTripMin
      if (roundTripMin == null) {
        return {
          placeId: place.id,
          label: '—',
          style: {},
          unavailable: true,
          best: false,
          modeIcons: cellModeIcons(cell),
          tooltip: cellTooltip(row.candidate, place, cell),
        }
      }
      return {
        placeId: place.id,
        label: formatTableMinutes(roundTripMin),
        style: {
          backgroundColor: timeTint(roundTripMin),
          color: timeColor(roundTripMin),
        },
        unavailable: false,
        best: isBest(roundTripMin, placeBest[place.id] ?? null),
        modeIcons: cellModeIcons(cell),
        tooltip: cellTooltip(row.candidate, place, cell),
      }
    }),
  }))
})
</script>

<template>
  <section
    class="pointer-events-auto overflow-hidden rounded-xl bg-default shadow-xl ring ring-default backdrop-blur"
  >
    <button
      type="button"
      class="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left"
      @click="toggle"
    >
      <span class="flex min-w-0 items-center gap-1.5">
        <UIcon name="i-lucide-table-2" class="size-3.5 shrink-0 text-muted" />
        <span class="text-xs font-semibold text-highlighted">Comparison matrix</span>
        <UBadge color="neutral" variant="soft" size="sm">
          {{ candidates.length }} × {{ places.length }}
        </UBadge>
      </span>
      <span class="flex items-center gap-2">
        <span v-if="open" class="hidden items-center gap-1 text-[10px] text-dimmed sm:flex">
          <span>fast</span>
          <span class="h-1 w-12 rounded-full" :style="{ background: legend }" />
          <span>slow</span>
        </span>
        <UIcon
          :name="open ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'"
          class="size-3.5 shrink-0 text-muted"
        />
      </span>
    </button>

    <div v-if="open" class="border-t border-default">
      <p v-if="!candidates.length || !places.length" class="px-4 py-3 text-xs text-muted">
        {{
          !candidates.length
            ? 'Add at least one candidate to compare.'
            : 'Add at least one place to compare.'
        }}
      </p>
      <p v-else-if="failed" class="px-4 py-3 text-xs text-warning">
        Could not compute the comparison.
      </p>
      <div v-else-if="loading" class="space-y-1 px-2 py-1.5">
        <USkeleton v-for="i in Math.max(2, candidates.length)" :key="i" class="h-7 w-full rounded-md" />
      </div>
      <div v-else>
        <div class="flex items-center justify-between gap-2 border-b border-default px-3 py-1 text-[10px] text-dimmed">
          <span>Sorted by {{ sortLabel }} {{ sortArrow(sortKey) }}</span>
          <span class="hidden sm:inline">bold = fastest · click a cell to open its place</span>
        </div>
        <div class="max-h-[36vh] overflow-auto">
          <table
            class="w-full table-fixed border-separate border-spacing-0 text-xs"
            :style="{ minWidth: `${132 + places.length * 104 + 96}px` }"
          >
            <colgroup>
              <col style="width: 132px" />
              <col v-for="place in places" :key="place.id" />
              <col style="width: 96px" />
            </colgroup>
            <thead>
              <tr>
                <th
                  class="sticky left-0 top-0 z-30 border-b border-default bg-default px-2 py-1 text-left font-medium text-muted"
                >
                  Candidate
                </th>
                <th
                  v-for="place in places"
                  :key="place.id"
                  class="sticky top-0 z-20 border-b border-default bg-default px-1 py-1 text-center font-medium text-muted"
                  :aria-sort="sortAria(place.id)"
                >
                  <button
                    type="button"
                    class="flex w-full items-center justify-center gap-1 rounded px-1 py-0.5 font-medium transition hover:text-highlighted focus-visible:outline-2 focus-visible:outline-primary"
                    :class="sortKey === place.id ? 'text-highlighted' : ''"
                    :title="`Sort by ${place.name}`"
                    @click="toggleSort(place.id)"
                  >
                    <span
                      class="grid size-4 shrink-0 place-items-center rounded-full text-white"
                      :style="{ backgroundColor: PLACE_MARKER_COLOR }"
                    >
                      <UIcon :name="PLACE_ICON_LUCIDE[place.icon]" class="size-2.5" />
                    </span>
                    <span class="truncate">{{ place.name }}</span>
                    <span
                      class="inline-flex w-3 shrink-0 items-center justify-center text-[10px] leading-none"
                      :class="sortKey === place.id ? 'text-primary' : 'text-dimmed'"
                    >
                      {{ sortArrow(place.id) }}
                    </span>
                  </button>
                </th>
                <th
                  class="sticky right-0 top-0 z-30 border-b border-default bg-default px-2 py-1 text-right font-medium text-muted"
                  :aria-sort="sortAria('weekly')"
                >
                  <button
                    type="button"
                    class="flex w-full items-center justify-end gap-1 rounded px-1.5 py-0.5 font-medium transition hover:text-highlighted focus-visible:outline-2 focus-visible:outline-primary"
                    :class="sortKey === 'weekly' ? 'text-highlighted' : ''"
                    title="Sort by weekly total"
                    @click="toggleSort('weekly')"
                  >
                    Weekly
                    <span
                      class="inline-flex w-3 shrink-0 items-center justify-center text-[10px] leading-none"
                      :class="sortKey === 'weekly' ? 'text-primary' : 'text-dimmed'"
                    >
                      {{ sortArrow('weekly') }}
                    </span>
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in matrix" :key="row.candidate.id">
                <th
                  class="sticky left-0 z-10 border-b border-default bg-default px-2 py-1 text-left"
                  tabindex="0"
                  @click="emit('select', row.candidate.id)"
                  @keydown.enter="emit('select', row.candidate.id)"
                >
                  <span class="flex min-w-0 items-center gap-1">
                    <UIcon
                      :name="row.active ? 'i-lucide-building-2' : 'i-lucide-building'"
                      class="size-3 shrink-0"
                      :class="row.active ? 'text-primary' : 'text-muted'"
                    />
                    <span
                      class="truncate"
                      :class="row.active ? 'font-semibold text-primary' : 'font-medium text-highlighted'"
                    >
                      {{ row.candidate.name }}
                    </span>
                  </span>
                </th>
                <td
                  v-for="(cell, ci) in row.cells"
                  :key="ci"
                  class="border-b border-default px-1.5 py-1 text-center align-middle"
                >
                  <button
                    v-if="cell"
                    type="button"
                    class="inline-grid h-6 w-[78px] grid-cols-[21px_minmax(0,1fr)] items-center gap-0.5 rounded-md px-1.5 text-[11px] font-semibold tabular-nums transition outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-primary"
                    :class="[
                      cell.unavailable ? 'text-dimmed' : '',
                      cell.best ? 'font-bold ring-1 ring-primary' : '',
                    ]"
                    :style="cell.style"
                    :title="cell.tooltip"
                    :aria-label="cell.tooltip"
                    @click="
                      emit('open-place', {
                        candidateId: row.candidate.id,
                        placeId: cell.placeId,
                      })
                    "
                  >
                    <span class="flex items-center justify-center gap-[1px]">
                      <UIcon
                        v-for="icon in cell.modeIcons"
                        :key="icon"
                        :name="icon"
                        class="size-2.5 shrink-0"
                      />
                    </span>
                    <span class="w-full whitespace-nowrap text-right leading-none">
                      {{ cell.label }}
                    </span>
                  </button>
                  <span
                    v-else
                    class="inline-flex h-6 w-[78px] items-center justify-center text-dimmed"
                  >
                    —
                  </span>
                </td>
                <td
                  class="sticky right-0 z-10 border-b border-default bg-default px-2 py-1 text-right text-[11px] font-semibold tabular-nums"
                >
                  <span
                    class="inline-flex h-6 w-[78px] items-center justify-end whitespace-nowrap rounded-md px-1.5"
                    :class="
                      row.weeklyBest
                        ? 'bg-primary/10 font-bold text-primary ring-1 ring-primary'
                        : 'text-highlighted'
                    "
                    :title="
                      row.weeklyBest
                        ? `Fastest weekly total · ${row.weeklyTotalTitle}`
                        : row.weeklyTotalTitle
                    "
                  >
                    {{ row.weeklyTotal }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>
