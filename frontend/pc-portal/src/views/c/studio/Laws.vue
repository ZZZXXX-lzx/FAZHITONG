<template>
  <LawTimeline ref="timeline" embedded @law="law = $event">
    <template #default="{ law: row }">
      <button @click="subscribe(row.title)" :disabled="busy || subs.some(x => x.title === row.title)">
        关注此法规
      </button>
    </template>
  </LawTimeline>
  <p role="status" v-if="message">{{ message }}</p>
  <AccountLaws :law="law" :active="props.active" />
  <section>
    <h2>此浏览器的关注</h2>
    <p>
      关注按标题合并同名版本，仅在此浏览器保存公开法规名和版本标记，同设备用户可见。打开工作台和每隔 30 分钟检查一次，最多关注 10
      项。离开页面后不发送站外消息。
    </p>
    <button @click="refresh" :disabled="checking || !subs.length">检查全部</button>
    <p v-if="!subs.length">先查找法规，再点击“关注此法规”。</p>
    <article v-for="x in subs" :key="x.title">
      <strong>{{ x.title }}</strong>　{{ x.error || x.time }}
      <mark v-if="x.changed">收录信息有变动</mark>
      <ul v-if="x.changed && x.changes?.length">
        <li v-for="change in x.changes" :key="change">{{ change }}</li>
      </ul>
      <p v-if="x.changed">仅提示库内记录变化，未检出不代表废止。请核对原文及生效范围。</p>
      <div class="row">
        <button @click="timeline.search(x.title)">查看</button>
        <button
          v-if="x.changed"
          @click="
            x.changed = false;
            x.changes = [];
            store();
          "
        >
          已阅
        </button>
        <button
          @click="
            subs = subs.filter((t) => t !== x);
            store();
          "
        >
          取消关注
        </button>
      </div>
    </article>
  </section>
</template>
<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { lawStamp as stamp, lawChanges } from '@/utils/lawChanges';
import { regulationApi } from '@/api';
import LawTimeline from '../regulations/LawTimeline.vue';
import AccountLaws from './AccountLaws.vue';
const props=defineProps({active:Boolean});
const key = 'fzt.lawWatch.v1';
const timeline = ref(null), law = ref(null);
const message = ref(''),
  busy = ref(false),
  checking = ref(false),
  subs = ref([]);
const emit = defineEmits(['count']);
watch(
  () => subs.value.filter((x) => x.changed).length,
  (n) => emit('count', n),
);
function store() {
  try {
    localStorage.setItem(key, JSON.stringify(subs.value));
  } catch {
    message.value = '浏览器未允许保存，关注仅本次有效';
  }
}
async function find(title) {
  const matches = (await regulationApi.timeline({keyword:title})).filter(x=>x.title===title);
  if (!matches.length || matches.length > 50) throw Error();
  const groups = await Promise.all(matches.map(row=>regulationApi.timeline({id:row.id})));
  if (groups.some(group => !group.length || group.some(row => row.title !== title))) throw Error();
  return {title,list:groups.flat()};
}
async function subscribe(title) {
  if (subs.value.length >= 10) {
    message.value = '最多关注 10 项';
    return;
  }
  busy.value = true;
  try {
    const r = await find(title);
    if (title !== r.title) throw Error();
    subs.value.push({ title, stamp: stamp(r.list), time: new Date().toLocaleString(), changed: false });
    store();
  } catch {
    message.value = '未能确认法规版本，请重试';
  } finally {
    busy.value = false;
  }
}
let timer,
  active = true;
async function refresh() {
  if (checking.value || !subs.value.length) return;
  checking.value = true;
  for (const x of subs.value) {
    if (!active) break;
    try {
      const r = await find(x.title);
      if (r.title !== x.title) throw Error();
      const next = stamp(r.list);
      const changes = lawChanges(x.stamp, next);
      if (changes.length) {
        x.changed = true;
        x.changes = [...new Set([...(x.changes || []), ...changes])];
      }
      x.stamp = next;
      x.error = '';
      x.time = new Date().toLocaleString();
    } catch {
      x.error = '本次未能核对，保留上次记录';
    }
  }
  if (active) store();
  checking.value = false;
}
onMounted(() => {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(data))
      subs.value = data.filter((x) => typeof x?.title === 'string' && x.title.length <= 256).slice(0, 10);
  } catch {}
  refresh();
  timer = setInterval(refresh, 1800000);
});
onUnmounted(() => {
  active = false;
  clearInterval(timer);
});
</script>
