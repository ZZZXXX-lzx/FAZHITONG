<template>
  <section>
    <h2>证据关系图谱</h2>
    <p>
      左侧选择材料查看正文，右侧选择争点突出相关连线。实线为自动命中，橙色虚线为人工关联。每页展示 6 份材料。
    </p>
    <p v-if="!s.files.length">请先在卷宗中添加材料。</p>
    <template v-else>
      <div class="row">
        <button @click="download" :disabled="busy">导出本组 PNG</button
        ><small>本组全部连线，含材料名称。分享前请核对敏感信息。</small>
      </div>
      <p role="status">{{ notice }}</p>
      <div class="map" :style="{ height: h + 'px' }">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path
            v-for="line in lines"
            :key="line.id"
            :d="line.path"
            fill="none"
            :stroke="line.manual ? '#b4561a' : '#168676'"
            :stroke-width="selected === line.name ? 3 : 2"
            :opacity="selected && selected !== line.name ? 0.14 : 1"
            :stroke-dasharray="line.manual ? '5 4' : undefined"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        <button
          v-for="(e, i) in visible"
          :key="e.name"
          class="node left"
          :style="{ top: pos(i, visible.length) + '%' }"
          @click="$emit('inspect', start + i)"
          :title="e.name"
        >
          证据 {{ start + i + 1 }} · {{ s.files[start + i].name }}
        </button>
        <button
          v-for="(item, i) in a.issues"
          :key="item.name"
          :aria-pressed="selected === item.name"
          class="node right"
          :style="{ top: pos(i, a.issues.length) + '%' }"
          @click="selected = selected === item.name ? '' : item.name"
        >
          {{ item.name }}
        </button>
      </div>
      <div class="row" v-if="s.files.length > 6">
        <button :disabled="!start" @click="start -= 6">上一组</button>{{ start / 6 + 1 }} /
        {{ Math.ceil(s.files.length / 6)
        }}<button :disabled="start + 6 >= s.files.length" @click="start += 6">下一组</button>
      </div>
      <h3>修改关联</h3>
      <p>人工关联会保留在该材料和场景下。排除后不再列入该争点，恢复自动可重新按正文匹配。</p>
      <article v-for="(e, i) in visible" :key="start + i">
        <b>{{ e.name }}</b>
        <div class="choices">
          <label v-for="item in a.issues" :key="item.name"
            >{{ item.name }}
            <select
              :aria-label="'证据 ' + (start + i + 1) + ' ' + item.name"
              :value="relation(s.files[start + i], a.scene, item.name)"
              @change="setRelation(s.files[start + i], a.scene, item.name, $event.target.value)"
            >
              <option value="auto">
                自动 · {{ item.links.some((x) => x.index === start + i && !x.manual) ? '命中' : '按正文' }}
              </option>
              <option value="include">人工关联</option>
              <option value="exclude">排除关联</option>
            </select></label
          >
        </div>
      </article>
    </template>
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { relation, setRelation } from './workflow'
const { a, s } = defineProps({ a: Object, s: Object })
defineEmits(['inspect'])
const notice = ref(''),
  busy = ref(false)
async function download() {
  busy.value = true
  notice.value = ''
  try {
    const [{ graphImage }, { save }] = await Promise.all([import('./graphImage'), import('./files')])
    const offset = start.value
    const image = await graphImage(a, offset)
    save(image, '证据关系图谱-第' + (1 + offset / 6) + '组.png')
  } catch {
    notice.value = '图片导出失败，请稍后重试。'
  } finally {
    busy.value = false
  }
}
const start = ref(0),
  selected = ref('')
watch(
  () => a.scene,
  () => (selected.value = ''),
)
const visible = computed(() => a.evidence.slice(start.value, start.value + 6))
const h = computed(() => Math.max(a.issues.length, visible.value.length) * 66)
const pos = (i, n) => ((i + 0.5) * 100) / n
const lines = computed(() =>
  a.issues.flatMap((item, j) =>
    item.links
      .filter((x) => x.index >= start.value && x.index < start.value + 6)
      .map((x) => {
        const y = pos(x.index - start.value, visible.value.length),
          z = pos(j, a.issues.length)
        return {
          id: j + '-' + x.index,
          name: item.name,
          manual: x.manual,
          path: 'M 30 ' + y + ' C 50 ' + y + ' 50 ' + z + ' 70 ' + z,
        }
      }),
  ),
)
</script>
<style scoped>
.map {
  position: relative;
  background: #f5faf8;
  border-radius: 12px;
}
svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.map .node {
  position: absolute;
  width: 32%;
  height: 46px;
  padding: 4px 6px;
  transform: translateY(-50%);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 13px;
}
.left {
  left: 0;
}
.right {
  right: 0;
}
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(155px, 100%), 1fr));
  gap: 12px;
  margin-top: 10px;
}
</style>
