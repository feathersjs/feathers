<script setup lang="ts">
import DefaultTheme from 'vitepress/theme'
import Footer from '../../components/Footer.vue'
import CompatibilityWarning from '../../components/CompatibilityWarning.vue'

const { Layout } = DefaultTheme
</script>

<template>
  <Layout>
    <template #doc-before>
      <CompatibilityWarning />
    </template>
  </Layout>
  <Footer />
</template>
