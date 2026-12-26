<template>
  <div class="services">
    <h1>全部服务</h1>
    <section v-for="group in groups" :key="group.name">
      <h2>{{ group.name }}</h2>
      <div class="grid">
        <router-link v-for="item in group.items" :to="item.path" :key="item.path">
          <el-icon :size="25"><component :is="item.icon" /></el-icon>
          <div><strong>{{ item.title }}</strong><p>{{ item.desc }}</p></div>
        </router-link>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useUserStore } from '@/store/user'
import { filterServices, commonServices, lawyerServices, enterpriseServices, userServices } from '@/config/services'
const user = useUserStore()
const groups = computed(() => [
  ['律师服务', lawyerServices], ['企业服务', enterpriseServices], ['个人服务', userServices], ['常用服务', commonServices],
].map(([name, list]) => ({ name, items: filterServices(list, user.userType, user.isLoggedIn, user.permCodes) }))
  .filter(group => group.items.length))
</script>

<style scoped>
.services { width: min(1200px, calc(100% - 60px)); margin: 32px auto 50px; }
h1 { font-size: 26px; }
h2 { font-size: 18px; margin: 22px 0 14px; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; }
.grid a { display: flex; align-items: center; gap: 18px; border-radius: 14px; background: #fff; padding: 23px; border: 1px solid var(--line); }
.grid a:hover { border-color: var(--green); }
.grid .el-icon { background: #e8f5f1; width: 48px; height: 48px; border-radius: 14px; flex-shrink: 0; }
strong { font-size: 16px; color: var(--ink); }
p { font-size: 13px; color: var(--muted); margin-top: 3px; }
@media(max-width: 940px) { .grid { grid-template-columns: 1fr 1fr; } }
@media(max-width: 610px) {
  .services { width: calc(100% - 32px); margin: 16px auto; }
  .grid { gap: 10px; }
  .grid a { padding: 16px 10px; gap: 10px; flex-direction: column; text-align: center; }
  strong { font-size: 14px; }
  p { font-size: 12px; }
}
</style>
