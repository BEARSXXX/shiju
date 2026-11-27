<script setup lang="ts">
import { ref, computed } from 'vue'
import { TriangleAlert, ShieldAlert, ArrowRight } from 'lucide-vue-next'
import { checkMessage, riskLevel, mentionedPhones, mentionedAppNames } from './messageRules'
import { handoff } from './handoff'
import './messageCheck.css'

const emit = defineEmits<{ open: ['phone' | 'app'] }>()
const message = ref('')
const checked = ref(false)
const matches = computed(() => checked.value ? checkMessage(message.value) : [])
const level = computed(() => riskLevel(matches.value))
const phones = computed(() => checked.value ? mentionedPhones(message.value) : [])
const appsFound = computed(() => checked.value ? mentionedAppNames(message.value) : [])

const examples = [
  { label: '自称警察', text: '我是市公安局民警，你名下的银行卡涉嫌洗钱，需要你配合调查。此事请先别告诉家人，把资金转到安全账户接受核查。' },
  { label: '刷单兼职', text: '兼职刷单，点赞关注就有佣金，日结秒到。先做三单垫付任务，完成后本金和返利一起返还。' },
  { label: '退款客服', text: '您好，您购买的商品存在质量问题已被召回，我们将为您办理双倍赔偿。请下载腾讯会议，加入会议后开启屏幕共享，客服专线 400-123-4567。' }
]

function tryExample(text: string) {
  message.value = text
  checked.value = true
}
function goTo(tool: 'phone' | 'app', value: string) {
  handoff.value = { tool, value }
  emit('open', tool)
}
</script>
<template>
  <section class="tool-panel message-check">
    <h2>消息疑点检查</h2>
    <label>消息原文<textarea v-model="message" @input="checked=false" maxlength="8000" rows="5" placeholder="粘贴短信或聊天内容，可先删去姓名和账号。"></textarea></label>
    <div class="tool-actions"><button class="tool-primary" :disabled="!message.trim()" @click="checked=true">检查这段消息</button><button v-if="message" @click="message='';checked=false">清空</button></div>
    <div class="msg-examples">试试：<button v-for="e in examples" :key="e.label" @click="tryExample(e.text)">{{e.label}}</button></div>

    <div v-if="checked" class="tool-result" aria-live="polite">
      <div v-if="level!=='none'" class="msg-verdict" :class="level">
        <ShieldAlert v-if="level==='high'" :size="26"/><TriangleAlert v-else :size="26"/>
        <div>
          <b>{{level==='high' ? '高度疑似诈骗' : '有值得核实的地方'}}</b>
          <span>命中 {{matches.length}} 类常见骗局话术。{{level==='high' ? '先停下，不要转账、不要给验证码，换个渠道核实对方身份。' : '先别照着做，从官方渠道核实一下。'}}</span>
        </div>
      </div>
      <h3 v-else>当前规则未发现明确的风险请求</h3>
      <p v-if="level==='none'">这段文字不足以确认对方身份。涉及钱款或账户时，可从自己的订单、通讯录或官方应用核实。</p>

      <article v-for="item in matches" :key="item.title" :class="{severe: item.severe}">
        <h4>{{item.title}}</h4>
        <blockquote v-for="line in item.evidence" :key="line.text">{{line.text.slice(0,line.start)}}<mark>{{line.text.slice(line.start,line.end)}}</mark>{{line.text.slice(line.end)}}</blockquote>
        <p>{{item.advice}}</p>
      </article>

      <div v-if="phones.length || appsFound.length" class="msg-next">
        <h4>顺手查一查</h4>
        <button v-for="p in phones" :key="p" @click="goTo('phone', p)">核对号码 {{p}}<ArrowRight :size="16"/></button>
        <button v-for="a in appsFound" :key="a.name" @click="goTo('app', a.name)">查一查 {{a.name}}<ArrowRight :size="16"/></button>
      </div>
    </div>
  </section>
</template>
