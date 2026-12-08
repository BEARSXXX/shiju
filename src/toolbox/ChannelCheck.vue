<script setup lang="ts">
import { ref, computed, onActivated } from 'vue'
import { api } from '@runtime'
import { checkNumber, checkApp, contacts, type Finding } from './channelBook'
import { appHandoff } from './handoff'
import PayeeCheck from './PayeeCheck.vue'

interface Risk { title: string; level: '高' | '中' | '低'; evidence: string; advice: string }
interface Analysis { risks: Risk[]; summary: string }

const claimed = ref('')
const number = ref('')
const app = ref('')
const checked = ref(false)
// 联网判断开关：默认关闭只做本地判断；打开后点「核验」改为把信息发给大模型
const online = ref(false)
const busy = ref(false)
const status = ref('')
const modelResult = ref<Analysis | null>(null)
let request = 0

// 本地规则：点「核验」后立即出结果，不联网
const numberFinding = computed<Finding | null>(() => checked.value ? checkNumber(number.value, claimed.value) : null)
const appFindings = computed<Finding[]>(() => checked.value ? checkApp(app.value) : [])

const examples = [
  { label: '自称工行，境外号码', claimed: '工商银行客服', number: '+1 95588 0123', app: '' },
  { label: '自称快递，虚拟号段', claimed: '顺丰理赔专员', number: '170 1234 5678', app: '腾讯会议' },
  { label: '真官方号码', claimed: '支付宝', number: '95188', app: '' }
]

function edited() {
  request++
  checked.value = false
  busy.value = false
  status.value = ''
  modelResult.value = null
}

function check() {
  edited()
  checked.value = true
  if (online.value) askModel()
}

function tryExample(example: typeof examples[number]) {
  claimed.value = example.claimed
  number.value = example.number
  app.value = example.app
  check()
}

// 模型综合判断：把三项输入和本地号码规则的结论一起发过去
async function askModel() {
  if (busy.value) return
  const current = ++request
  busy.value = true
  modelResult.value = null
  status.value = '正在联网判断，通常需要十几秒…'
  const rule = numberFinding.value ? `${numberFinding.value.title}：${numberFinding.value.detail}` : ''
  try {
    const result = await api<Analysis>('/tools/channel-check', 'POST', { claimed: claimed.value, number: number.value, app: app.value, rule }, 60000)
    if (current !== request) return
    modelResult.value = result
    status.value = ''
  } catch (e) {
    if (current === request) status.value = e instanceof Error ? e.message : '判断没有完成，请再试一次。'
  } finally {
    if (current === request) busy.value = false
  }
}

function clearAll() {
  claimed.value = ''
  number.value = ''
  app.value = ''
  edited()
}

// 从消息疑点检查跳过来时，自动填入软件名并做一次本地核验
onActivated(() => {
  if (!appHandoff.value) return
  claimed.value = ''
  number.value = ''
  app.value = appHandoff.value
  online.value = false
  appHandoff.value = ''
  check()
})
</script>

<template>
  <section class="tool-panel">
    <h2>官方渠道核验</h2>
    <p class="tool-sources">有人自称银行、平台、快递或警方联系你？填下对方的身份、号码或让你装的软件。默认在本机按号码规则判断；打开「联网判断」后改由大模型综合分析。</p>

    <label>对方自称<input v-model="claimed" @input="edited" maxlength="60" placeholder="例如 工商银行客服、顺丰理赔专员"></label>
    <label>来电或短信号码<input v-model="number" @input="edited" inputmode="tel" maxlength="40" placeholder="例如 95588、+1 95588 0123"></label>
    <label>对方让你安装的软件<input v-model="app" @input="edited" maxlength="40" placeholder="例如 向日葵、腾讯会议（没有可不填）"></label>
    <div class="tool-actions">
      <button class="tool-primary" :disabled="!(claimed.trim() || number.trim() || app.trim()) || busy" @click="check">核验</button>
      <label class="online-switch"><input type="checkbox" v-model="online" @change="edited">联网判断</label>
      <button v-if="claimed || number || app" @click="clearAll">清空</button>
    </div>
    <p v-if="online" class="tool-sources">已开启联网判断：核验时会把你填的身份、号码、软件名发送给大模型，也能判断没有收录的机构。</p>
    <div class="channel-examples">试试：<button v-for="e in examples" :key="e.label" @click="tryExample(e)">{{ e.label }}</button></div>

    <!-- 开关二选一：关着只做本地判断，开着只做联网判断 -->
    <template v-if="checked">
      <div v-if="!online" class="tool-result" aria-live="polite">
        <h3>本地判断</h3>
        <p class="tool-sources">按号码格式和收录的号码表在本机判断，不联网。</p>
        <p v-if="!numberFinding && !appFindings.length">只填了身份，没有号码或软件可以判断，可以打开联网判断再试。</p>
        <article v-if="numberFinding">
          <h4><span :class="['risk-level', 'level-' + numberFinding.level]">{{ numberFinding.level === '官方' ? '官方' : numberFinding.level + '风险' }}</span>{{ numberFinding.title }}</h4>
          <p>{{ numberFinding.detail }}</p>
          <p><b>{{ numberFinding.advice }}</b></p>
        </article>
        <article v-for="item in appFindings" :key="item.title">
          <h4><span :class="['risk-level', 'level-' + item.level]">{{ item.level === '官方' ? '官方' : item.level + '风险' }}</span>{{ item.title }}</h4>
          <p>{{ item.detail }}</p>
          <p><b>{{ item.advice }}</b></p>
        </article>
      </div>

      <div v-if="online" class="tool-result" aria-live="polite">
        <h3>联网判断</h3>
        <p v-if="status">{{ status }}</p>
        <template v-if="modelResult">
          <p v-if="modelResult.summary">{{ modelResult.summary }}</p>
          <p v-if="!modelResult.risks.length">没有找到明确的风险点。</p>
          <article v-for="item in modelResult.risks" :key="item.title + item.evidence">
            <h4><span :class="['risk-level', 'level-' + item.level]">{{ item.level }}风险</span>{{ item.title }}</h4>
            <blockquote v-if="item.evidence">{{ item.evidence }}</blockquote>
            <p>{{ item.advice }}</p>
          </article>
          <p class="tool-sources">由大模型生成，可能有误，号码请以机构官网或官方 App 公布的为准。</p>
        </template>
      </div>
    </template>

    <PayeeCheck v-model:claimed="claimed" />

    <p class="tool-sources">无论号码真假：官方客服不会让你把钱转到“安全账户”，也不会索要验证码或支付密码。</p>
    <details class="channel-book">
      <summary>查看收录的官方号码（{{ contacts.length }} 个）</summary>
      <ul><li v-for="c in contacts" :key="c.number"><span>{{ c.name }}</span><b>{{ c.number }}</b></li></ul>
    </details>
  </section>
</template>
