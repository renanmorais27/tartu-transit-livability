import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { EventSpec, LatLon, Place, PlaceDraft, TimeMode } from '../../shared/types'
import { loadPlaces, savePlaces } from '../storage'
import { useCandidatesStore } from './candidates'

export const usePlacesStore = defineStore('places', () => {
  const candidates = useCandidatesStore()

  const places = ref<Place[]>([])
  const draft = ref<PlaceDraft | null>(null)
  const activePlaceId = ref<string | null>(null)
  const hoverPlaceId = ref<string | null>(null)
  const hoverJourneyId = ref<string | null>(null)

  watch(
    places,
    (value) => savePlaces(value),
    { deep: true },
  )

  const activePlace = computed(() => places.value.find((p) => p.id === activePlaceId.value) ?? null)
  const focusPlaceId = computed(() => hoverPlaceId.value ?? activePlaceId.value)
  const draftLocation = computed<LatLon | null>(() =>
    draft.value?.lat != null && draft.value?.lon != null
      ? { lat: draft.value.lat, lon: draft.value.lon }
      : null,
  )

  function load() {
    places.value = loadPlaces()
  }

  function blankDraft(): PlaceDraft {
    return {
      id: null,
      name: '',
      icon: 'home',
      lat: null,
      lon: null,
      days: [0, 1, 2, 3, 4],
      out: { time: '08:30', mode: 'arriveBy' },
      back: null,
    }
  }

  function addPlace() {
    candidates.cancelAddOnMap()
    draft.value = blankDraft()
    activePlaceId.value = null
  }

  function editPlace(place: Place) {
    candidates.cancelAddOnMap()
    draft.value = {
      id: place.id,
      name: place.name,
      icon: place.icon,
      lat: place.lat,
      lon: place.lon,
      days: [...place.days],
      out: place.out ? { ...place.out } : null,
      back: place.back ? { ...place.back } : null,
    }
  }

  function savePlace(place: Place) {
    const index = places.value.findIndex((p) => p.id === place.id)
    if (index >= 0) {
      const next = [...places.value]
      next[index] = place
      places.value = next
    } else {
      places.value = [...places.value, place]
    }
    draft.value = null
    activePlaceId.value = null
  }

  function removePlace(id: string) {
    places.value = places.value.filter((p) => p.id !== id)
    if (draft.value?.id === id) draft.value = null
    if (activePlaceId.value === id) activePlaceId.value = null
  }

  function patchDraft(partial: Partial<PlaceDraft>) {
    if (!draft.value) return
    draft.value = { ...draft.value, ...partial }
  }

  function updateEvent(payload: {
    which: 'out' | 'back'
    enabled?: boolean
    time?: string
    mode?: TimeMode
  }) {
    if (!draft.value) return
    const { which, enabled, time, mode } = payload
    const current = draft.value[which]
    let next: EventSpec | null = current ? { ...current } : null
    if (enabled === false) {
      next = null
    } else {
      if (!next) {
        next =
          which === 'out'
            ? { time: '08:30', mode: 'arriveBy' }
            : { time: '17:30', mode: 'departAt' }
      }
      if (time !== undefined) next.time = time
      if (mode !== undefined) next.mode = mode
    }
    draft.value = { ...draft.value, [which]: next }
  }

  function cancelDraft() {
    const editingId = draft.value?.id ?? null
    draft.value = null
    if (editingId) activePlaceId.value = editingId
  }

  function selectPlace(placeId: string) {
    activePlaceId.value = placeId
    draft.value = null
  }

  function setDraftLocation(point: LatLon) {
    if (!draft.value) return
    draft.value = { ...draft.value, lat: point.lat, lon: point.lon }
  }

  function focusPlace(placeId: string | null) {
    hoverJourneyId.value = null
    hoverPlaceId.value = placeId
  }

  function routeFocus(id: string | null) {
    hoverJourneyId.value = id
  }

  function closeDrawer() {
    activePlaceId.value = null
    draft.value = null
  }

  return {
    places,
    draft,
    activePlaceId,
    hoverPlaceId,
    hoverJourneyId,
    activePlace,
    focusPlaceId,
    draftLocation,
    load,
    addPlace,
    editPlace,
    savePlace,
    removePlace,
    patchDraft,
    updateEvent,
    cancelDraft,
    selectPlace,
    setDraftLocation,
    focusPlace,
    routeFocus,
    closeDrawer,
  }
})
