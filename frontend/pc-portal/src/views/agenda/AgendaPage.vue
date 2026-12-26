<template>
  <AgendaWorkspace v-if="user.token && user.userInfo?.userId" :role="user.userType"
    :key="[user.userInfo.userId, user.userType, user.token].join('/')" />
</template>

<script setup>
import { useUserStore } from '@/store/user'
import AgendaWorkspace from './AgendaWorkspace.vue'
const user = useUserStore()
</script>
