<script setup lang="ts">
// Two soft clouds drifting in the top-right corner of the home page.
// Decoration only: hidden from screen readers, ignores the pointer, and
// stays still with reduced motion. White in light mode, dim navy glass in
// dark mode.
</script>

<template>
  <div class="home-clouds" aria-hidden="true">
    <div class="sky-cloud sky-cloud-1" />
    <div class="sky-cloud sky-cloud-2" />
  </div>
</template>

<style scoped>
.home-clouds {
  position: absolute;
  top: calc(var(--vp-layout-top-height, 0px) + var(--vp-nav-height) + 28px);
  right: 4vw;
  width: 260px;
  height: 180px;
  pointer-events: none;
  z-index: -1; /* behind the hero text and logo, above the page background */
  /* The shapes are drawn at card size; scale them up for the page. */
  transform: scale(1.4);
  transform-origin: top right;
}

/* Cloud shape: a pill with two round bubbles on top. */
.sky-cloud {
  position: absolute;
  border-radius: 100px;
  background: linear-gradient(145deg, #ffffff 10%, #f4f9ff 65%, #e8f3ff 100%);
  filter: drop-shadow(0 0 12px rgba(197, 225, 255, 0.5));
}
.sky-cloud::before,
.sky-cloud::after {
  content: '';
  position: absolute;
  border-radius: 50%;
  background: inherit;
}

/* Main cloud */
.sky-cloud-1 {
  width: 125px;
  height: 42px;
  top: 48px;
  right: 0;
  animation: sky-drift 14s ease-in-out infinite;
}
.sky-cloud-1::before { width: 65px; height: 65px; top: -32px; left: 18px; }
.sky-cloud-1::after { width: 48px; height: 48px; top: -20px; right: 12px; }

/* Smaller cloud behind it */
.sky-cloud-2 {
  width: 85px;
  height: 28px;
  top: 105px;
  right: 90px;
  opacity: 0.65;
  filter: blur(2px) drop-shadow(0 0 14px #c5e1ff);
  animation: sky-drift 20s ease-in-out infinite reverse;
}
.sky-cloud-2::before { width: 42px; height: 42px; top: -20px; left: 12px; }
.sky-cloud-2::after { width: 35px; height: 35px; top: -14px; right: 10px; }

/* Dark mode: navy glass with a faint cyan glow instead of bright white. */
.dark .sky-cloud {
  background: linear-gradient(145deg, #1a3550 10%, #12263b 65%, #0d1d2e 100%);
  filter: drop-shadow(0 0 14px rgba(58, 179, 244, 0.25));
}
.dark .sky-cloud-2 {
  opacity: 0.5;
  filter: blur(2px) drop-shadow(0 0 14px rgba(58, 179, 244, 0.2));
}

/* A slow sideways drift; the two clouds move at different speeds. */
@keyframes sky-drift {
  0%, 100% { transform: translateX(0); }
  50% { transform: translateX(-18px); }
}

@media (max-width: 767px) {
  .home-clouds { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .sky-cloud { animation: none; }
}
</style>
