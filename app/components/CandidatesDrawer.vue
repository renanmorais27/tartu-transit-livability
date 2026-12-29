<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { api } from '../api'
import type { Candidate, GeocodeResult } from '../../shared/types'
import PanelCard from './PanelCard.vue'

const props = defineProps<{
  candidates: Candidate[]
  activeId: string | null
  adding: boolean
}>()

const emit = defineEmits<{
  add: [payload: { name: string; lat: number; lon: number; address?: string }]
  select: [id: string]
  remove: [id: string]
  rename: [payload: { id: string; name: string }]
  'toggle-add-on-map': []
}>()

// --- Address search --------------------------------------------------------
const query = ref('')
const results = ref<GeocodeResult[]>([])
const searching = ref(false)
const error = ref<string | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let searchReq = 0

function onQuery(value: unknown) {
  query.value = String(value ?? '')
  error.value = null
  if (timer) clearTimeout(timer)
  if (query.value.trim().length < 3) {
    results.value = []
    searching.value = false
    return
  }
  timer = setTimeout(() => void runSearch(), 400)
}

async function runSearch() {
  const q = query.value.trim()
  if (q.length < 3) return
  const id = ++searchReq
  searching.value = true
  try {
    const found = await api.geocode(q)
    if (id === searchReq) {
      results.value = found
      error.value = null
    }
  } catch {
    if (id === searchReq) {
      results.value = []
      error.value = 'Address search unavailable — click the map instead.'
    }
  } finally {
    if (id === searchReq) searching.value = false
  }
}

function choose(result: GeocodeResult) {
  emit('add', {
    name: result.name,
    lat: result.lat,
    lon: result.lon,
    address: result.label,
  })
  query.value = ''
  results.value = []
  error.value = null
}

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
})

// --- Rename ----------------------------------------------------------------
const editingId = ref<string | null>(null)
const editingName = ref('')

function startRename(candidate: Candidate) {
  editingId.value = candidate.id
  editingName.value = candidate.name
}

function commitRename() {
  const id = editingId.value
  if (!id) return
  const name = editingName.value.trim()
  if (name) emit('rename', { id, name })
  editingId.value = null
}

// --- Delete confirmation ---------------------------------------------------
const confirmOpen = ref(false)
const confirmId = ref<string | null>(null)
const confirmName = ref('')

function askDelete(candidate: Candidate) {
  confirmId.value = candidate.id
  confirmName.value = candidate.name
  confirmOpen.value = true
}

function confirmDelete() {
  if (confirmId.value) emit('remove', confirmId.value)
  confirmId.value = null
  confirmOpen.value = false
}
</script>

<template>
  <PanelCard class="max-h-[calc(100dvh-2rem)] w-full">
    <header class="border-b border-default px-4 py-3">
      <div class="flex items-baseline justify-between gap-2">
        <h1 class="text-sm font-semibold tracking-tight text-highlighted">Candidates</h1>
        <UBadge color="neutral" variant="soft" size="sm">{{ candidates.length }}</UBadge>
      </div>
      <p class="mt-0.5 text-xs text-muted">Compare apartments before you commit.</p>
    </header>

    <div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
      <UFormField label="Add by address">
        <UInput
          :model-value="query"
          placeholder="Raatuse 20, Tartu"
          icon="i-lucide-search"
          size="sm"
          class="w-full"
          @update:model-value="onQuery"
          @keydown.enter="runSearch()"
        />
      </UFormField>

      <div v-if="searching" class="flex items-center gap-2 text-xs text-muted">
        <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
        Searching…
      </div>
      <p v-else-if="error" class="text-xs text-warning">{{ error }}</p>
      <ul v-else-if="results.length" class="space-y-1">
        <li v-for="(result, i) in results" :key="`${result.label}-${i}`">
          <button
            type="button"
            class="w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-elevated"
            @click="choose(result)"
          >
            <span class="block truncate text-xs font-medium text-highlighted">{{ result.name }}</span>
            <span class="block truncate text-xs text-dimmed">{{ result.label }}</span>
          </button>
        </li>
      </ul>

      <div class="space-y-1.5">
        <UButton
          block
          size="sm"
          :color="adding ? 'primary' : 'neutral'"
          :variant="adding ? 'soft' : 'outline'"
          icon="i-lucide-map-pin"
          @click="emit('toggle-add-on-map')"
        >
          {{ adding ? 'Click the map…' : 'Add on map' }}
        </UButton>
        <p v-if="adding" class="text-xs text-muted">
          Click anywhere on the map to place the candidate, or press Esc to cancel.
        </p>
      </div>

      <div v-if="candidates.length" class="space-y-1 border-t border-default pt-2">
        <div
          v-for="candidate in candidates"
          :key="candidate.id"
          class="rounded-lg px-2 py-1.5 transition"
          :class="
            candidate.id === activeId ? 'bg-elevated ring ring-default' : 'hover:bg-elevated'
          "
          role="button"
          tabindex="0"
          @click="emit('select', candidate.id)"
          @keydown.enter="emit('select', candidate.id)"
        >
          <div class="flex items-center gap-1.5">
            <UIcon
              :name="candidate.id === activeId ? 'i-lucide-building-2' : 'i-lucide-building'"
              class="size-3.5 shrink-0"
              :class="candidate.id === activeId ? 'text-primary' : 'text-muted'"
            />
            <div class="min-w-0 flex-1">
              <UInput
                v-if="editingId === candidate.id"
                :model-value="editingName"
                size="xs"
                class="w-full"
                autofocus
                @click.stop
                @update:model-value="editingName = String($event ?? '')"
                @keydown.enter.stop="commitRename"
                @blur="commitRename"
              />
              <span v-else class="block w-full truncate text-xs font-medium text-highlighted">
                {{ candidate.name }}
              </span>
              <p v-if="candidate.address" class="truncate text-xs text-dimmed">
                {{ candidate.address }}
              </p>
            </div>
            <template v-if="editingId !== candidate.id">
              <UButton
                variant="ghost"
                color="neutral"
                size="xs"
                icon="i-lucide-pencil"
                title="Rename"
                @click.stop="startRename(candidate)"
              />
              <UButton
                variant="ghost"
                color="error"
                size="xs"
                icon="i-lucide-trash"
                title="Delete"
                @click.stop="askDelete(candidate)"
              />
            </template>
          </div>
        </div>
      </div>
    </div>

    <UModal
      v-model:open="confirmOpen"
      title="Delete candidate?"
      :description="`Remove “${confirmName}” from your comparison list.`"
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" @click="confirmOpen = false">Cancel</UButton>
          <UButton color="error" icon="i-lucide-trash" @click="confirmDelete">Delete</UButton>
        </div>
      </template>
    </UModal>
  </PanelCard>
</template>
