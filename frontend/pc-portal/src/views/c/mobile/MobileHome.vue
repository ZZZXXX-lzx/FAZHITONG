<template>
  <div class="mobile-home">
    <div class="mh-banner">
      <h1>让每家企业都拥有自己的法务部</h1>
      <p>法律咨询 · 文书起草 · 案例与法规检索</p>
    </div>

    <div class="mh-section">
      <div class="mh-section-title">核心服务</div>
      <div class="mh-grid">
        <div
          v-for="item in services"
          :key="item.title"
          class="mh-cell"
          @click="goService(item)"
        >
          <div class="mh-icon" :style="{ background: item.bg, color: item.color }">
            <el-icon :size="26"><component :is="item.icon" /></el-icon>
          </div>
          <span class="mh-label">{{ item.title }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/store/user'
import { allServicesFor } from '@/config/services'

const router = useRouter()
const userStore = useUserStore()

const services = computed(() => allServicesFor(userStore.userType, userStore.isLoggedIn, userStore.permCodes))

function goService(item) {
  router.push(item.path)
}
</script>

<style scoped>
.mobile-home {
  padding: 16px 12px 24px;
}
.mh-banner {
  background: linear-gradient(135deg, #1a56db, #3b82f6);
  color: #fff;
  border-radius: 14px;
  padding: 22px 18px;
  margin-bottom: 14px;
}
.mh-banner h1 { font-size: 20px; margin-bottom: 8px; line-height: 1.4; }
.mh-banner p { font-size: 13px; opacity: .9; }
.mh-section-title {
  font-size: 16px;
  font-weight: 700;
  color: #303133;
  margin-bottom: 12px;
}
.mh-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}
.mh-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 14px 4px;
  background: #fff;
  border-radius: 12px;
  cursor: pointer;
  transition: transform .15s;
}
.mh-cell:active { transform: scale(.95); }
.mh-icon {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.mh-label { font-size: 12px; color: #303133; }
</style>
