import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { api } from '../api'
import type { Candidate, LatLon } from '../../shared/types'
import { loadCandidates, saveCandidates } from '../storage'

export const useCandidatesStore = defineStore('candidates', () => {
  const candidates = ref<Candidate[]>([])
  const activeCandidateId = ref<string | null>(null)
  /** True while "add candidate on map" is armed from the left drawer. */
  const addingCandidate = ref(false)

  const candidate = computed<Candidate | null>(
    () => candidates.value.find((c) => c.id === activeCandidateId.value) ?? null,
  )

  watch(
    [candidates, activeCandidateId],
    () => saveCandidates(candidates.value, activeCandidateId.value),
    { deep: true },
  )

  function load() {
    const saved = loadCandidates()
    candidates.value = saved.candidates
    activeCandidateId.value = saved.activeId
  }

  function nextHomeName(): string {
    const used = new Set(candidates.value.map((c) => c.name))
    let n = 1
    while (used.has(`Home ${n}`)) n++
    return `Home ${n}`
  }

  function addCandidate(point: LatLon, name?: string, address?: string): Candidate {
    const entry: Candidate = {
      id: crypto.randomUUID(),
      name: name?.trim() || nextHomeName(),
      lat: point.lat,
      lon: point.lon,
      address,
    }
    candidates.value = [...candidates.value, entry]
    activeCandidateId.value = entry.id
    return entry
  }

  /** Add a candidate from a map click, then fill in its address in the background. */
  async function addCandidateAtPoint(point: LatLon) {
    const entry = addCandidate(point)
    try {
      const found = await api.reverse(point.lat, point.lon)
      if (!found) return
      const current = candidates.value.find((c) => c.id === entry.id)
      // Don't overwrite a name the user already changed while we were looking.
      if (!current || current.name !== entry.name) return
      candidates.value = candidates.value.map((c) =>
        c.id === entry.id ? { ...c, name: found.name, address: found.label } : c,
      )
    } catch {
      /* keep the fallback name */
    }
  }

  function addCandidateByAddress(payload: {
    name: string
    lat: number
    lon: number
    address?: string
  }) {
    addingCandidate.value = false
    addCandidate({ lat: payload.lat, lon: payload.lon }, payload.name, payload.address)
  }

  function selectCandidate(id: string) {
    if (candidates.value.some((c) => c.id === id)) activeCandidateId.value = id
  }

  function removeCandidate(id: string) {
    candidates.value = candidates.value.filter((c) => c.id !== id)
    if (activeCandidateId.value === id) {
      activeCandidateId.value = candidates.value[0]?.id ?? null
    }
  }

  function renameCandidate(payload: { id: string; name: string }) {
    const name = payload.name.trim()
    if (!name) return
    candidates.value = candidates.value.map((c) => (c.id === payload.id ? { ...c, name } : c))
  }

  function toggleAddOnMap() {
    addingCandidate.value = !addingCandidate.value
  }

  function cancelAddOnMap() {
    addingCandidate.value = false
  }

  return {
    candidates,
    activeCandidateId,
    addingCandidate,
    candidate,
    load,
    addCandidate,
    addCandidateAtPoint,
    addCandidateByAddress,
    selectCandidate,
    removeCandidate,
    renameCandidate,
    toggleAddOnMap,
    cancelAddOnMap,
  }
})
