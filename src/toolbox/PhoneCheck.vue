<script setup lang="ts">
import { ref, computed, onActivated } from 'vue'
import { ShieldCheck, TriangleAlert, CircleHelp } from 'lucide-vue-next'
import { contacts, checkPhone } from './phoneBook'
import { takeHandoff } from './handoff'
import './phoneCheck.css'

const phone = ref('')
const checked = ref(false)
const result = computed(() => checked.value ? checkPhone(phone.value) : null)
const examples = ['95588', '0095588123', '138 1008 6123', '400-123-4567']

function tryExample(value: string) {
  phone.value = value
  checked.value = true
}

// 从消息疑点检查跳过来时，自动填入号码并查一次
onActivated(() => {
  const value = takeHandoff('phone')
  if (value) tryExample(value)
})
</script>

<template>
  <section class="tool-panel phone-check">
    <h2>客服电话核对</h2>
    <p class="phone-intro">对方自称银行、支付平台或运营商客服？把来电号码或短信里留的号码贴进来，看看它和官方号码对不对得上。</p>

    <label>号码<input v-model="phone" @input="checked=false" @keydown.enter="phone.trim() && (checked=true)" inputmode="tel" maxlength="40" placeholder="例如 95588 或 +86 95588"></label>
    <div class="tool-actions">
      <button class="tool-primary" :disabled="!phone.trim()" @click="checked=true">核对号码</button>
      <button v-if="phone" @click="phone='';checked=false">清空</button>
    </div>
    <div class="phone-examples">试试：<button v-for="e in examples" :key="e" @click="tryExample(e)">{{e}}</button></div>

    <div v-if="result" class="phone-result" :class="result.kind" aria-live="polite">
      <template v-if="result.kind==='exact'">
        <h3><ShieldCheck :size="22"/>号码一致：{{result.contact.name}}</h3>
        <p class="phone-number">{{result.digits}}</p>
        <p>这是{{result.contact.name}}公开的官方服务号码。不过来电显示可以伪造，号码对得上不代表电话就是真的。</p>
        <p class="phone-tip">稳妥的做法：先挂断，再自己拨 {{result.contact.number}} 回去核实。</p>
      </template>
      <template v-else-if="result.kind==='lookalike'">
        <h3><TriangleAlert :size="22"/>形似 {{result.contact.name}}，但多了别的数字</h3>
        <p class="phone-number">{{result.digits}}</p>
        <p>官方号码是 <b>{{result.contact.number}}</b>，这个号码在它前后加了数字。诈骗电话常用这种办法让号码看起来眼熟。</p>
        <p class="phone-tip">不要回拨这个号码。需要联系{{result.contact.name}}时，直接拨 {{result.contact.number}}，或者从官方 App 里找客服。</p>
      </template>
      <template v-else-if="result.kind==='mobile'">
        <h3><TriangleAlert :size="22"/>这是一个个人手机号</h3>
        <p class="phone-number">{{result.digits}}</p>
        <p>银行、支付平台的客服不会用个人手机号联系你。用手机号自称“官方客服”，要格外小心。</p>
        <p class="phone-tip">需要办业务的话，从机构官网、官方 App 或银行卡背面找客服号码，自己打过去。</p>
      </template>
      <template v-else>
        <h3><CircleHelp :size="22"/>不在已知的官方号码里</h3>
        <p class="phone-number">{{result.digits || '（没有识别到数字）'}}</p>
        <p>这不说明它一定是诈骗电话，只是这里查不到。对方自称哪家机构，就到那家机构的官网、官方 App 或银行卡背面找号码，自己打过去问。</p>
      </template>
      <p class="phone-rule">无论号码真假：官方客服不会让你把钱转到“安全账户”，也不会索要验证码或支付密码。</p>
    </div>

    <details class="phone-book">
      <summary>查看收录的官方号码（{{contacts.length}} 个）</summary>
      <ul><li v-for="c in contacts" :key="c.number"><span>{{c.name}}</span><b>{{c.number}}</b></li></ul>
      <p class="tool-sources">号码以各机构官网、官方 App 公布的为准。</p>
    </details>
  </section>
</template>
