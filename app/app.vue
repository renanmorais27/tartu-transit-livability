<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { stops } from '../shared/stops'
import { useCandidatesStore } from './stores/candidates'
import { useLivabilityStore } from './stores/livability'
import { usePlacesStore } from './stores/places'
import { useQuickCheckStore } from './stores/quickCheck'
import CandidatesDrawer from './components/CandidatesDrawer.vue'
import CompareDrawer from './components/CompareDrawer.vue'
import MapView from './components/MapView.vue'
import ModeToggle from './components/ModeToggle.vue'
import OptionsDrawer from './components/OptionsDrawer.vue'
import PlaceDrawer from './components/PlaceDrawer.vue'
import PlacesRail from './components/PlacesRail.vue'
import ResultsPanel from './components/ResultsPanel.vue'
import type { AppTab, LatLon } from '../shared/types'

const candidatesStore = useCandidatesStore()
const placesStore = usePlacesStore()
const livabilityStore = useLivabilityStore()
const quickStore = useQuickCheckStore()

const { candidates, activeCandidateId, addingCandidate } = storeToRefs(candidatesStore)
const {
  places,
  draft,
  activePlaceId,
  hoverJourneyId,
  activePlace,
  focusPlaceId,
  draftLocation,
} = storeToRefs(placesStore)
const {
  score,
  scoreLoading,
  journeys,
  enabledModes,
  optionsDay,
  alternatives,
  optionsLoading,
  walkOption,
  bikeOption,
  overlayRoute,
  activeResult,
} = storeToRefs(livabilityStore)
const { quickResult, quickLoading, quickMode, showRadius } = storeToRefs(quickStore)

const { addCandidateByAddress, selectCandidate, removeCandidate, renameCandidate } = candidatesStore
const {
  addPlace,
  editPlace,
  savePlace,
  removePlace,
  patchDraft,
  updateEvent,
  cancelDraft,
  selectPlace,
  focusPlace,
  routeFocus,
  closeDrawer,
} = placesStore
const { setOptionsDay, hoverAlt, hoverWalk, hoverBike, toggleMode } = livabilityStore
const { handleQuickMode, clearQuick } = quickStore

const walkDistances = computed(() => {
  const option = walkOption.value
  if (!option) return null
  return {
    out: option.out?.distanceM ?? null,
    back: option.back?.distanceM ?? null,
  }
})

const bikeDistances = computed(() => {
  const option = bikeOption.value
  if (!option) return null
  return {
    out: option.out?.distanceM ?? null,
    back: option.back?.distanceM ?? null,
  }
})

const tab = ref<AppTab>('score')
const tabItems = [
  { label: 'Quick check', value: 'quick' },
  { label: 'My places', value: 'score' },
]

function onTab(value: unknown) {
  if (value === 'quick' || value === 'score') tab.value = value
  candidatesStore.cancelAddOnMap()
}

function toggleAddOnMap() {
  if (placesStore.draft) return
  candidatesStore.toggleAddOnMap()
}

function handleSelect(point: LatLon) {
  if (tab.value === 'quick') {
    void quickStore.runQuick(point)
    return
  }
  if (placesStore.draft) {
    placesStore.setDraftLocation(point)
    return
  }
  if (!candidatesStore.addingCandidate) return
  candidatesStore.cancelAddOnMap()
  void candidatesStore.addCandidateAtPoint(point)
}

function openFromMatrix(payload: { candidateId: string; placeId: string }) {
  selectCandidate(payload.candidateId)
  selectPlace(payload.placeId)
}

function handleGlobalKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') candidatesStore.cancelAddOnMap()
}

onMounted(() => {
  candidatesStore.load()
  placesStore.load()
  window.addEventListener('keydown', handleGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
})
</script>

<template>
  <UApp>
    <div class="relative h-dvh w-full overflow-hidden bg-default text-default">
    <MapView
      :stops="stops"
      :selected="tab === 'quick' ? quickResult : null"
      :show-radius="showRadius"
      :places="tab === 'score' ? places : []"
      :candidates="tab === 'score' ? candidates : []"
      :active-candidate-id="tab === 'score' ? activeCandidateId : null"
      :draft-location="tab === 'score' ? draftLocation : null"
      :draft-label="draft?.name || 'New place'"
      :journeys="tab === 'score' ? journeys : []"
      :focus-place-id="tab === 'score' ? focusPlaceId : null"
      :focus-journey-id="tab === 'score' ? hoverJourneyId : null"
      :active-place-id="tab === 'score' ? activePlaceId : null"
      :overlay-route="tab === 'score' ? overlayRoute : null"
      :adding-candidate="addingCandidate"
      class="absolute inset-0"
      @select="handleSelect"
      @select-candidate="selectCandidate"
      @route-focus="routeFocus"
    />

    <!-- Tabs + mode filter -->
    <div class="pointer-events-auto absolute left-3 top-3 z-[1000] flex flex-col items-start gap-2">
      <UTabs
        :model-value="tab"
        :items="tabItems"
        size="sm"
        variant="pill"
        @update:model-value="onTab"
      />
      <ModeToggle
        v-if="tab === 'score'"
        :enabled-modes="enabledModes"
        @toggle="toggleMode"
      />
    </div>

    <!-- Add-candidate mode hint -->
    <div
      v-if="addingCandidate && tab === 'score'"
      class="pointer-events-none absolute left-1/2 top-3 z-[1000] -translate-x-1/2"
    >
      <div
        class="pointer-events-auto flex items-center gap-2 rounded-full bg-default px-3 py-1.5 text-xs font-medium text-highlighted shadow-lg ring ring-default"
      >
        <UIcon name="i-lucide-map-pin" class="size-3.5 text-primary" />
        Click the map to place a candidate
        <UButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-lucide-x"
          @click="addingCandidate = false"
        >
          Cancel
        </UButton>
      </div>
    </div>

    <!-- Quick check panel -->
    <aside
      v-if="tab === 'quick'"
      class="absolute inset-x-3 bottom-3 z-[1000] sm:inset-x-auto sm:bottom-auto sm:left-3 sm:top-20 sm:w-[400px]"
    >
      <ResultsPanel
        :result="quickResult"
        :loading="quickLoading"
        :show-radius="showRadius"
        :stop-count="stops.length"
        :mode="quickMode"
        @toggle-radius="showRadius = !showRadius"
        @change-mode="handleQuickMode"
        @clear="clearQuick"
      />
    </aside>

    <!-- Saved candidates (left column) -->
    <aside
      v-if="tab === 'score'"
      class="absolute left-3 top-28 z-[1000] hidden w-[340px] sm:block"
    >
      <CandidatesDrawer
        :candidates="candidates"
        :active-id="activeCandidateId"
        :adding="addingCandidate"
        @add="addCandidateByAddress"
        @select="selectCandidate"
        @remove="removeCandidate"
        @rename="renameCandidate"
        @toggle-add-on-map="toggleAddOnMap"
      />
    </aside>

    <!-- Places rail / drawer (right column) -->
    <aside
      v-if="tab === 'score'"
      class="absolute inset-x-3 bottom-3 z-[1000] sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-20 sm:flex sm:w-[360px] sm:flex-col sm:gap-2"
    >
      <PlaceDrawer
        v-if="draft || activePlace"
        :draft="draft"
        :place="activePlace"
        :result="activeResult"
        :enabled-modes="enabledModes"
        :compact="!!activePlace && !draft"
        @close="closeDrawer"
        @edit="editPlace"
        @remove="removePlace"
        @save="savePlace"
        @cancel="cancelDraft"
        @patch="patchDraft"
        @update-event="updateEvent"
      />
      <PlacesRail
        v-else
        :places="places"
        :results="score?.places ?? []"
        :weekly-total-min="score?.weeklyTotalMin ?? null"
        :loading="scoreLoading"
        :focus-place-id="focusPlaceId"
        :active-place-id="activePlaceId"
        @add="addPlace"
        @select="selectPlace"
        @focus="focusPlace"
      />

      <!-- Bus / walk / bike options for the selected place -->
      <div v-if="activePlace && !draft" class="hidden min-h-0 sm:block">
        <OptionsDrawer
          :place="activePlace"
          :day="optionsDay"
          :alternatives="alternatives"
          :loading="optionsLoading"
          :enabled-modes="enabledModes"
          :walk-min="activeResult?.walkMin ?? null"
          :walk-distance-m="walkDistances"
          :bike-min="activeResult?.bikeMin ?? null"
          :bike-distance-m="bikeDistances"
          @day-change="setOptionsDay"
          @hover="hoverAlt"
          @hover-walk="hoverWalk"
          @hover-bike="hoverBike"
        />
      </div>
    </aside>

    <!-- Candidate × place comparison (collapsible, bottom centered) -->
    <div
      v-if="tab === 'score'"
      class="pointer-events-none absolute bottom-3 left-1/2 z-[1000] hidden w-[min(760px,calc(100%-1.5rem))] -translate-x-1/2 sm:block"
    >
      <CompareDrawer
        :candidates="candidates"
        :places="places"
        :modes="enabledModes"
        :active-candidate-id="activeCandidateId"
        @select="selectCandidate"
        @open-place="openFromMatrix"
      />
    </div>
  </div>
  </UApp>
</template>
