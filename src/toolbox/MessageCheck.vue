<script setup lang="ts">
import { ref, computed } from 'vue'
import { checkMessage } from './messageRules'
const message = ref('')
const checked = ref(false)
const matches = computed(() => checked.value ? checkMessage(message.value) : [])
</script>
<template>
  <section class="tool-panel">
    <h2>消息疑点检查</h2>
    <label>消息原文<textarea v-model="message" @input="checked=false" maxlength="8000" rows="5" placeholder="粘贴短信或聊天内容，可先删去姓名和账号。"></textarea></label>
    <div class="tool-actions"><button class="tool-primary" :disabled="!message.trim()" @click="checked=true">检查这段消息</button><button v-if="message" @click="message='';checked=false">清空</button></div>
    <div v-if="checked" class="tool-result" aria-live="polite">
      <h3>{{matches.length ? '值得核实的请求' : '当前规则未发现明确的风险请求'}}</h3>
      <p v-if="!matches.length">这段文字不足以确认对方身份。涉及钱款或账户时，可从自己的订单、通讯录或官方应用核实。</p>
      <article v-for="item in matches" :key="item.title"><h4>{{item.title}}</h4><blockquote v-for="line in item.evidence" :key="line">{{line}}</blockquote><p>{{item.advice}}</p></article>
    </div>
  </section>
</template>
