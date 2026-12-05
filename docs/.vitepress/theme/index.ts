import DefaultTheme from 'vitepress/theme';
import { h } from 'vue';
import NextBanner from './NextBanner.vue';
import HeroLogo from './HeroLogo.vue';
import HomeClouds from './HomeClouds.vue';
import './style.css';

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
};
