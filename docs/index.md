---
layout: page
sidebar: false

title: Feathers
titleTemplate: The API and Real-time Application Framework
---

<script setup>
import HomeHero from './components/HomeHero.vue'
import HomeFeature1 from './components/HomeFeature1.vue'
import HomeFeature2 from './components/HomeFeature2.vue'
import HomeQuickStart from './components/HomeQuickStart.vue'
import HomeCreateFirstApp from './components/HomeCreateFirstApp.vue'
import HomeFeatureGrid from './components/HomeFeatureGrid.vue'
import HomeCTATextSection from './components/HomeCTATextSection.vue'
import CompatibilityWarning from './components/CompatibilityWarning.vue'
import Footer from './components/Footer.vue'
</script>

<HomeHero />
<div class="max-w-5xl mx-auto px-4 py-6">
  <CompatibilityWarning />
</div>
<HomeFeature1 />
<HomeFeature2 />
<!-- <HomeQuickStart /> -->
<HomeCreateFirstApp />
<HomeFeatureGrid />
<HomeCTATextSection text="Create your first Feathers app, today!" />
