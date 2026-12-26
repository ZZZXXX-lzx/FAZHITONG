<template>
  <div class="portfolio">
    <nav class="fzt-actions">
      <router-link to="/enterprise">‹ 企业工作台</router-link>
      <router-link to="/enterprise/contracts">合同管理</router-link>
    </nav>
    <ObligationBoard v-if="user.token && user.userInfo.userId" :key="user.token + user.userInfo.userId" />
  </div>
</template>

<script setup>
import { useUserStore } from '@/store/user'
import ObligationBoard from './ObligationBoard.vue'
const user = useUserStore()
</script>

<style scoped>
.portfolio { width: min(1180px, calc(100% - 48px)); margin: 20px auto 52px; overflow-wrap: anywhere; }
nav { font-size: 14px; margin-bottom: 20px; justify-content: space-between; }
@media (max-width: 620px) { .portfolio { width: calc(100% - 28px); margin-top: 14px; } }
</style>
