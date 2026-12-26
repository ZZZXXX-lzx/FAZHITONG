<template>
  <div class="library">
    <div class="fzt-heading">
      <div>
        <h1>研究资料夹</h1>
        <p>整理案例与法规批注，跟进已保存资料的库内变动。</p>
      </div>
      <div class="fzt-actions">
        <el-button :icon="Search" @click="$router.push('/cases')">检索案例</el-button>
        <el-button type="primary" :icon="Reading" @click="$router.push('/regulations')">查阅法规</el-button>
      </div>
    </div>
    <ResearchShelf v-if="user.token && user.userInfo.userId" :key="user.token + ':' + user.userInfo.userId" />
  </div>
</template>

<script setup>
import { Search, Reading } from '@element-plus/icons-vue'
import { useUserStore } from '@/store/user'
import ResearchShelf from './ResearchShelf.vue'

const user = useUserStore()
</script>

<style scoped>
.library { width: min(1150px, calc(100% - 48px)); margin: 30px auto 52px; }
@media (max-width: 600px) { .library { width: calc(100% - 28px); margin-top: 18px; } }
</style>
