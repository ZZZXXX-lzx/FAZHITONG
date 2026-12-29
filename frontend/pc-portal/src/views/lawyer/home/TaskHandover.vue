<template>
  <el-dialog
    :model-value="true"
    append-to-body
    title="分派律师待办"
    width="min(700px, 96vw)"
    :show-close="false"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
  >
    <div class="studio handover">
      <BoardAssignment
        :s="snapshot"
        :seed="snapshot.tasks[0]"
        lawyer
        @close="$emit('close')"
        @created="open"
      />
    </div>
  </el-dialog>
</template>
<script setup>
import { useRouter } from 'vue-router'
import BoardAssignment from '../../c/studio/BoardAssignment.vue'
const props = defineProps({ task: Object })
const emit = defineEmits(['close'])
const router = useRouter()
const snapshot = {
  name: props.task.caseName || '',
  tasks: [{ task: props.task.title, due: props.task.dueDate || '' }],
}
function open(id) {
  emit('close')
  router.push({ path: '/studio', query: { tab: 'board', task: String(id) } })
}
</script>
<style src="../../c/studio/studio.css"></style>
<style scoped>
.handover {
  padding: 0;
}
.handover :deep(.compose) {
  margin: 0;
  padding: 4px;
  border: 0;
}
</style>
