<script setup lang="ts">
import { computed } from 'vue'
import { formatClock as fmtTime, formatMinutes as fmtMin } from '../theme/format'
import type { RouteAlternative } from '../../shared/types'
import RouteBadge from './RouteBadge.vue'

const props = withDefaults(
  defineProps<{
    alt: RouteAlternative
    direction?: 'out' | 'back'
    placeName?: string
  }>(),
  { direction: 'out', placeName: 'destination' },
)

interface Step {
  at: number
  kind: 'walk' | 'ride' | 'wait'
  label: string
  route: string | null
  durationMin: number
}

const steps = computed<Step[]>(() => {
  const alt = props.alt
  const rides = alt.rides ?? []
  const out: Step[] = []
  let t = alt.departMin

  if (alt.accessMin > 0) {
    out.push({
      at: t,
      kind: 'walk',
      label: `Walk to ${alt.boardStop}`,
      route: null,
      durationMin: alt.accessMin,
    })
    t += alt.accessMin
  }

  if (rides.length) {
    rides.forEach((ride, i) => {
      out.push({
        at: t,
        kind: 'ride',
        label: `${ride.fromStop} → ${ride.toStop}`,
        route: ride.routeShort,
        durationMin: ride.rideMin,
      })
      t += ride.rideMin

      if (i < rides.length - 1) {
        const wait = alt.transferWaitMin ?? 0
        out.push({
          at: t,
          kind: 'wait',
          label: `Wait at ${ride.toStop}`,
          route: null,
          durationMin: wait,
        })
        t += wait
      }
    })
  } else {
    // Fallback for results without per-ride splits.
    out.push({
      at: t,
      kind: 'ride',
      label: `${alt.boardStop} → ${alt.alightStop}`,
      route: alt.routeShort,
      durationMin: Math.max(0, alt.totalMin - alt.accessMin - alt.egressMin - (alt.transferWaitMin ?? 0)),
    })
    t = alt.arriveMin - alt.egressMin
  }

  if (alt.egressMin > 0) {
    out.push({
      at: t,
      kind: 'walk',
      label: props.direction === 'out' ? `Walk to ${props.placeName}` : 'Walk home',
      route: null,
      durationMin: alt.egressMin,
    })
  }

  return out
})

const durationText = (minutes: number): string => (minutes < 1 ? '<1 min' : fmtMin(minutes))

const dotClass = (kind: Step['kind']): string => {
  if (kind === 'ride') return 'bg-primary'
  if (kind === 'wait') return 'bg-warning'
  return 'bg-muted'
}

const iconFor = (kind: Step['kind']): string => {
  if (kind === 'wait') return 'i-lucide-clock'
  return 'i-lucide-footprints'
}
</script>

<template>
  <ol class="text-xs">
    <li v-for="(step, i) in steps" :key="i" class="flex gap-2">
      <span class="w-10 shrink-0 pt-0.5 text-right text-[11px] font-medium tabular-nums text-muted">
        {{ fmtTime(step.at) }}
      </span>

      <div class="flex flex-col items-center">
        <span class="mt-1 size-2 shrink-0 rounded-full ring-2 ring-default" :class="dotClass(step.kind)" />
        <span v-if="i < steps.length - 1" class="w-px flex-1 bg-default" />
      </div>

      <div class="min-w-0 flex-1 pb-2.5" :class="i === steps.length - 1 ? 'pb-0' : ''">
        <div class="flex items-start gap-1.5 leading-snug">
          <RouteBadge v-if="step.route" :route="step.route" class="mt-px" />
          <UIcon
            v-else
            :name="iconFor(step.kind)"
            class="mt-0.5 size-3.5 shrink-0"
            :class="step.kind === 'wait' ? 'text-warning' : 'text-muted'"
          />
          <span class="min-w-0 break-words" :class="step.kind === 'wait' ? 'text-warning' : 'text-highlighted'">
            {{ step.label }}
          </span>
          <span class="ml-auto shrink-0 whitespace-nowrap text-[11px] tabular-nums text-dimmed">
            {{ durationText(step.durationMin) }}
          </span>
        </div>
      </div>
    </li>
  </ol>
</template>
