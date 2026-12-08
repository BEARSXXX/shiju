<script setup lang="ts">
// 官方渠道核验的第二部分：欺诈风险检测（核对收款信息）。
// 「对方自称」和上面的号码核验共用一个输入框（父组件用 v-model:claimed 传进来），这里只多问收款信息。
// 电话号码上面已经判断过，这里不再重复判断。
import { computed, nextTick, ref, watch } from 'vue'
import { checkMaterial } from './materialRules'

const claimed = defineModel<string>('claimed', { required: true })
const payee = ref('')
const account = ref('')
const bank = ref('')
const checked = ref(false)

const results = computed(() => checked.value
  ? checkMaterial({ claimed: claimed.value, payee: payee.value, account: account.value, bank: bank.value, phone: '' })
  : [])
const mismatchCount = computed(() => results.value.filter(c => c.level === 'bad').length)
const hasInput = computed(() => !!(payee.value.trim() || account.value.trim() || bank.value.trim()))
const LEVEL_TEXT = { bad: '疑点', info: '提示', ok: '正常' } as const
const LEVEL_CLASS = { bad: 'level-高', info: 'level-中', ok: 'level-低' } as const

// 改了任何一项，旧结果就作废，要重新点「核对」
watch([claimed, payee, account, bank], () => { checked.value = false })

// 演示用的例子，卡号是符合格式的虚构号码
const examples = [
  { label: '自称客服，让转到个人卡', claimed: '淘宝客服', payee: '李明', account: '6222 0202 0000 0000 006', bank: '建设银行' },
  { label: '自称民警，让转到安全账户', claimed: '市公安局民警', payee: '资金清查账户', account: '6217 0000 0000 0000 001', bank: '' },
  { label: '朋友借钱，信息一致', claimed: '王芳', payee: '王芳', account: '6222 0202 0000 0000 006', bank: '工商银行' }
]
async function useExample(example: typeof examples[number]) {
  claimed.value = example.claimed
  payee.value = example.payee
  account.value = example.account
  bank.value = example.bank
  // 等 watch 把 checked 置为 false 之后再打开结果
  await nextTick()
  checked.value = true
}
function clear() {
  payee.value = ''
  account.value = ''
  bank.value = ''
}
</script>

<template>
  <h3 class="part-title">欺诈风险检测</h3>
  <p class="tool-sources">对方让你转账时，把收款信息填进来，和上面的「对方自称」放在一起看有没有矛盾。</p>
  <div class="two-fields">
    <label>收款户名<input v-model="payee" maxlength="40" placeholder="转账页面上显示的收款人姓名"></label>
    <label>收款账号<input v-model="account" maxlength="40" inputmode="numeric" placeholder="银行卡号或对公账号"></label>
    <label>对方说的开户行<input v-model="bank" maxlength="40" placeholder="例如 工商银行"></label>
  </div>
  <div class="tool-actions">
    <button class="tool-primary" :disabled="!hasInput" @click="checked = true">核对收款信息</button>
    <button v-if="hasInput" @click="clear">清空</button>
  </div>
  <div class="channel-examples">试试：<button v-for="e in examples" :key="e.label" @click="useExample(e)">{{ e.label }}</button></div>

  <div v-if="checked" class="tool-result" aria-live="polite">
    <h3>{{ mismatchCount ? `发现 ${mismatchCount} 处对不上` : '没有发现对不上的地方' }}</h3>
    <p v-if="!results.length">填的信息太少，没有可以互相比对的内容。</p>
    <article v-for="(item, i) in results" :key="i">
      <h4><span :class="['risk-level', LEVEL_CLASS[item.level]]">{{ LEVEL_TEXT[item.level] }}</span>{{ item.title }}</h4>
      <p>{{ item.detail }}</p>
    </article>
    <p class="tool-sources">这些检查只能发现材料之间的矛盾，不能证明账户属于谁。转账前，请用你自己存的联系方式或官方 App 联系对方核实。发卡行数据来自开源项目 bcbc（MIT 许可）。</p>
  </div>
</template>
