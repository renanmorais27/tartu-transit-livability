<script setup lang="ts">
// Shared floating panel chrome (over the map): header / body / footer slots.
</script>

<template>
  <section
    class="pointer-events-auto flex flex-col overflow-hidden rounded-xl bg-default shadow-lg ring ring-default backdrop-blur"
  >
    <slot />
  </section>
</template>
