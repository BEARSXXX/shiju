<script setup lang="ts">
import { BatteryFull, Signal, Wifi } from 'lucide-vue-next'
defineProps<{clock:string; wallpaper?:boolean; callTheme?:boolean; error?:string}>()
defineEmits<{home:[]}>()
</script>
<template>
  <div class="phone-stage"><div class="device"><div class="device-button"></div>
    <div class="phone-screen" :class="{wallpaper,'call-theme':callTheme}">
      <div class="status-bar"><b>{{clock}}</b><div class="dynamic-island"></div><span><Signal :size="14"/><Wifi :size="14"/><BatteryFull :size="20"/></span></div>
      <div v-if="error" class="phone-error" role="alert">{{error}}</div>
      <slot/>
      <button class="home-gesture" @click="$emit('home')" aria-label="回到手机桌面"><span></span></button>
    </div>
  </div><div class="device-hint"><span></span>底部横条可回桌面，应用可以自由打开<span></span></div></div>
</template>
