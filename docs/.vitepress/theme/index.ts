// Without VitePress's Inter font: style.css sets its own fonts.
import DefaultTheme from 'vitepress/theme-without-fonts';
import { useRoute } from 'vitepress';
import { h, nextTick, onMounted, watch } from 'vue';
import NextBanner from './NextBanner.vue';
import HeroLogo from './HeroLogo.vue';
import HomeClouds from './HomeClouds.vue';
import './style.css';

/** Space left above the section heading, in px. */
const SIDEBAR_TOP_GAP = 12;

/**
 * Scroll the sidebar so the current page's section starts near its top. The
 * sidebar is one long list, so after a navbar link (CLI, AI, …) the page's
 * entry is often below the fold. Shows the section heading too, unless the
 * section is so long that the page's link would fall off the bottom.
 */
function revealActiveSidebarLink(smooth: boolean) {
  const sidebar = document.querySelector<HTMLElement>('.VPSidebar');
  const active = sidebar?.querySelector<HTMLElement>('.VPSidebarItem.is-active > .item');
  if (!sidebar || !active) return;
  const box = sidebar.getBoundingClientRect();
  const item = active.getBoundingClientRect();
  const section = active.closest('.VPSidebarItem.level-0')?.getBoundingClientRect() ?? item;
  const anchor = item.bottom - section.top + SIDEBAR_TOP_GAP <= box.height ? section : item;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  sidebar.scrollTo({
    top: sidebar.scrollTop + anchor.top - box.top - SIDEBAR_TOP_GAP,
    behavior: smooth && !reduceMotion ? 'smooth' : 'auto',
  });
}

/** Home page sections that rise in as they scroll into view. */
const REVEAL_TARGETS = [
  '.VPHome .VPFeature',
  '.VPHome .vp-doc h2',
  '.VPHome .vp-doc p',
  '.VPHome .vp-doc .vp-code-group',
  '.VPHome .vp-doc table',
].join(', ');

let revealObserver: IntersectionObserver | undefined;

/**
 * On the home page: reveal sections on scroll, and light each feature card
 * where the pointer is. Elements already revealed are left alone.
 */
function animateHome() {
  revealObserver?.disconnect();
  if (!document.querySelector('.VPHome')) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;

  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        revealObserver?.unobserve(entry.target);
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
  );
  document.querySelectorAll<HTMLElement>(REVEAL_TARGETS).forEach((el) => {
    if (el.classList.contains('megh-reveal')) return;
    el.classList.add('megh-reveal');
    // Feature cards come in one after another.
    const card = el.closest('.item');
    if (el.classList.contains('VPFeature') && card?.parentElement) {
      const index = Array.from(card.parentElement.children).indexOf(card);
      el.style.setProperty('--megh-delay', `${index * 90}ms`);
    }
    revealObserver!.observe(el);
  });

  document.querySelectorAll<HTMLElement>('.VPHome .VPFeature').forEach((el) => {
    if (el.dataset.spotlight) return;
    el.dataset.spotlight = '1';
    el.addEventListener('pointermove', (e) => {
      const box = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - box.left}px`);
      el.style.setProperty('--my', `${e.clientY - box.top}px`);
    });
  });
}

/** Open a gallery screenshot full size; a click or Escape closes it. */
function openViewer(img: HTMLImageElement) {
  const viewer = document.createElement('figure');
  viewer.className = 'megh-viewer';
  viewer.setAttribute('role', 'dialog');
  viewer.setAttribute('aria-label', img.alt);
  const big = document.createElement('img');
  big.src = img.currentSrc || img.src;
  big.alt = img.alt;
  const caption = document.createElement('figcaption');
  caption.textContent = img.alt;
  viewer.append(big, caption);
  const close = () => {
    viewer.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
  viewer.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.append(viewer);
}

export default {
  extends: DefaultTheme,
  // The prerelease banner on the /next/ docs (renders nothing on the latest
  // docs), the animated logo in the home hero, and clouds in the home page's
  // top-right corner.
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'layout-top': () => h(NextBanner),
      'home-hero-before': () => h(HomeClouds),
      'home-hero-image': () => h(HeroLogo),
    }),
  setup() {
    const route = useRoute();
    // A click in the sidebar keeps it where it is: the reader is already there.
    let fromSidebar = false;
    // After the new page renders and the sidebar marks its active link.
    const reveal = (smooth: boolean) =>
      nextTick(() => requestAnimationFrame(() => revealActiveSidebarLink(smooth)));
    onMounted(() => {
      document.addEventListener(
        'click',
        (e) => {
          const target = e.target as Element | null;
          fromSidebar = !!target?.closest?.('.VPSidebar');
          if (target instanceof HTMLImageElement && target.closest('.vp-doc .shots')) openViewer(target);
        },
        true,
      );
      reveal(false); // first load: jump, don't animate
      nextTick(animateHome);
    });
    watch(
      () => route.path,
      () => {
        if (!fromSidebar) reveal(true);
        fromSidebar = false;
        nextTick(() => requestAnimationFrame(animateHome));
      },
    );
  },
};
