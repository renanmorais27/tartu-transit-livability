import { ref } from 'vue'
import { defineStore } from 'pinia'
import { api } from '../api'
import type { AccessibilityAnalysis, DistanceMode, LatLon } from '../../shared/types'

export const useQuickCheckStore = defineStore('quickCheck', () => {
  const quickResult = ref<AccessibilityAnalysis | null>(null)
  const quickLoading = ref(false)
  const quickMode = ref<DistanceMode>('walking')
  const showRadius = ref(true)

  let quickReq = 0

  async function runQuick(point: LatLon) {
    const id = ++quickReq
    quickLoading.value = true
    try {
      const result = await api.quickCheck(point, quickMode.value)
      if (id === quickReq) quickResult.value = result
    } catch (error) {
      console.warn('Quick check failed:', error)
      if (id === quickReq) quickResult.value = null
    } finally {
      if (id === quickReq) quickLoading.value = false
    }
  }

  function handleQuickMode(next: DistanceMode) {
    if (next === quickMode.value) return
    quickMode.value = next
    if (quickResult.value) void runQuick(quickResult.value.point)
  }

  function clearQuick() {
    quickReq++
    quickResult.value = null
    quickLoading.value = false
  }

  return {
    quickResult,
    quickLoading,
    quickMode,
    showRadius,
    runQuick,
    handleQuickMode,
    clearQuick,
  }
})
