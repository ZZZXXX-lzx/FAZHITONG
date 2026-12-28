<template>
  <section>
    <h2>按日期查法规版本</h2>
    <form @submit.prevent="lookup" class="row">
      <input
        v-model.trim="name"
        required
        placeholder="法规全名或简称，例如公司法"
        aria-label="法规名称"
        maxlength="100"
      />
      <input type="date" v-model="date" required aria-label="核对日期" />
      <button class="primary" :disabled="busy">查看版本</button>
    </form>
    <p>
      根据库内已知施行日期排列，标记指定日期之前最近一版。资料可能不全，修订、废止及过渡规定请查官方原文。
    </p>
    <p role="status">{{ message }}</p>
    <article v-for="(r, i) in versions" :key="r.id">
      <router-link target="_blank" :to="{ path: '/regulations', query: { law: r.id } }"
        >{{ r.title }} ↗</router-link
      >
      · {{ r.status }}
      <p>
        公布 {{ r.publishDate || '待核' }}　施行 {{ r.effectiveDate || '待核' }}
        <mark v-if="r === candidate">截至所选日期最近收录版</mark>
      </p>
      <button v-if="!i" @click="subscribe(r.title)" :disabled="busy || subs.some((x) => x.title === r.title)">
        关注此法规
      </button>
    </article>
  </section>
  <AccountLaws :law="versions[0]" :active="props.active" />
  <section>
    <h2>此浏览器的关注</h2>
    <p>
      仅在此浏览器保存公开法规名和版本标记，同设备用户可见。打开工作台和每隔 30 分钟检查一次，最多关注 10
      项。离开页面后不发送站外消息。
    </p>
    <button @click="refresh" :disabled="checking || !subs.length">检查全部</button>
    <p v-if="!subs.length">先查找法规，再点击“关注此法规”。</p>
    <article v-for="x in subs" :key="x.title">
      <strong>{{ x.title }}</strong>　{{ x.error || x.time }}
      <mark v-if="x.changed">收录信息有变动</mark>
      <div class="row">
        <button
          @click="
            name = x.title;
            lookup();
          "
        >
          查看
        </button>
        <button
          v-if="x.changed"
          @click="
            x.changed = false;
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
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { regulationApi } from '@/api';
import AccountLaws from './AccountLaws.vue';
const props=defineProps({active:Boolean});
const key = 'fzt.lawWatch.v1';
const name = ref(''),
  date = ref(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
const message = ref(''),
  busy = ref(false),
  versions = ref([]),
  checking = ref(false),
  subs = ref([]);
const emit = defineEmits(['count']);
watch(
  () => subs.value.filter((x) => x.changed).length,
  (n) => emit('count', n),
);
watch(name, () => {
  versions.value = [];
  message.value = '';
});
const candidate = computed(() =>
  versions.value.find((r) => /^\d{4}-\d\d-\d\d$/.test(r.effectiveDate) && r.effectiveDate <= date.value),
);
function store() {
  try {
    localStorage.setItem(key, JSON.stringify(subs.value));
  } catch {
    message.value = '浏览器未允许保存，关注仅本次有效';
  }
}
async function find(keyword) {
  const r = await regulationApi.search({ keyword, titleOnly: true, page: 1, size: 50 });
  const title =
    [keyword, '中华人民共和国' + keyword].find((x) => r.list.some((l) => l.title === x)) || r.list[0]?.title;
  return {
    title,
    list: r.list
      .filter((x) => x.title === title)
      .sort((a, b) => (b.effectiveDate || '').localeCompare(a.effectiveDate || '')),
    partial: r.total > r.list.length,
  };
}
async function lookup() {
  const word = name.value.replace(/[《》]/g, '');
  if (!word || busy.value) return;
  busy.value = true;
  versions.value = [];
  try {
    const r = await find(word);
    if (word !== name.value.replace(/[《》]/g, '')) return;
    versions.value = r.list;
    message.value = !r.title
      ? '未找到标题'
      : (r.title.includes(word) && [word, '中华人民共和国' + word].includes(r.title)
          ? ''
          : '以首条匹配标题展示，请核对名称。') +
        '找到 ' +
        r.list.length +
        ' 个版本。' +
        (r.partial ? '仅核对首批标题结果，请尽量输入全名。' : '');
  } catch {
    message.value = '查询失败';
  } finally {
    busy.value = false;
  }
}
const stamp = (rows) =>
  JSON.stringify(rows.map((r) => [r.id, r.revision, r.status, r.effectiveDate, r.publishDate]).sort());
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
      x.changed = x.changed || next !== x.stamp;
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
