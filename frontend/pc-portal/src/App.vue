<template>
  <el-config-provider :locale="zhCn">
    <router-view :key="$route.name === 'Register' ? 'register' : 'main'" />
  </el-config-provider>
</template>

<script setup>
import zhCn from 'element-plus/es/locale/lang/zh-cn'
</script>
