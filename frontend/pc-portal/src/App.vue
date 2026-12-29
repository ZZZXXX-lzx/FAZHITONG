<template>
  <el-config-provider :locale="zhCn">
    <PageNotice />
    <router-view :key="$route.name === 'Register' ? 'register' : 'main'" />
  </el-config-provider>
</template>

<script setup>
import PageNotice from '../../shared/PageNotice.vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
</script>
