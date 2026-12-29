<template>
  <div class="row pager" v-if="more || page > 1">
    <button :disabled="page === 1" @click="turn(page - 1)">上一页</button>
    <span>第 {{ page }} 页</span>
    <button :disabled="!more" @click="turn(page + 1)">下一页</button>
  </div>
</template>
<script setup>
defineProps({ page: Number, more: Boolean })
const emit = defineEmits(['turn'])
function turn(n) {
  emit('turn', n)
  window.scrollTo(0, 0)
}
</script>
<style scoped>
.pager {
  justify-content: center;
}
</style>
