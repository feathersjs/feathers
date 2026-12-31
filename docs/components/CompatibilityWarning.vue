<template>
  <div class="compatibility-warning">
    <strong>⚠️ Compatibility Documentation:</strong>
    This Feathers 6 compatibility layer is only maintained for backwards compatibility with Feathers v4 and v5
    applications and will not receive new feature updates. For new Feathers applications, visit
    <a href="https://feathersjs.com" target="_blank" rel="noopener">feathersjs.com</a>.
  </div>
</template>

<style scoped>
.compatibility-warning {
  background-color: var(--vp-c-warning-soft);
  border: 1px solid var(--vp-c-warning-1);
  border-radius: 8px;
  color: var(--vp-c-warning-1);
  padding: 12px 16px;
  margin-bottom: 24px;
  font-size: 14px;
}

.compatibility-warning a {
  color: var(--vp-c-warning-1);
  font-weight: 600;
  text-decoration: underline;
}

.compatibility-warning a:hover {
  opacity: 0.8;
}
</style>
