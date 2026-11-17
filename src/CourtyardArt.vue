<script setup lang="ts">
defineProps<{ speaker?: string; received?: boolean; showHandset?: boolean }>()
const windows = [38, 94, 150, 206, 806, 862, 918, 974]
</script>
<template>
<svg class="courtyard-art" viewBox="0 78 1000 395" role="img" :aria-label="received?'单元门口。取货人已接过装着手机和原盒的纸袋，你的手已经松开。':showHandset?'你把手机拿在手里给对方看，原盒仍在你拎着的袋子里。':'单元门口。你拎着装有手机和原盒的纸袋，对面是山禾的朋友。'">
  <defs>
    <g id="market-handset">
      <rect width="17" height="33" rx="3" fill="#324b4d" stroke="#c3d5ca" stroke-width="1.3"/>
      <rect x="2" y="3" width="13" height="22" rx="1" fill="#83a69c"/>
      <path d="m12 8 3-3" stroke="#d8e1d8" stroke-width="1"/>
    </g>
    <linearGradient id="sky" x2=".8" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#c6d6c5"/><stop offset="1" stop-color="#ffe3a4"/></linearGradient>
    <linearGradient id="coat" x2="1" y2="1"><stop stop-color="#decaab"/><stop offset="1" stop-color="#ab9375"/></linearGradient>
    <pattern id="tiles" width="48" height="22" patternUnits="userSpaceOnUse"><path d="M0 0H48M0 22V0M24 11H48" fill="none" stroke="#998b70" opacity=".27"/></pattern>
  </defs>
  <rect width="1000" height="490" fill="url(#sky)"/>
  <path d="M0 119L270 77V355H0M790 62L1000 103V357H790" fill="#b5b7a5"/>
  <g v-for="x in windows" :key="x" fill="#788c87"><path v-for="y in [144,197,250]" :key="y" :d="'M'+x+' '+y+'h29v28h-29z'" stroke="#d6cbb2" stroke-width="4"/></g>
  <path d="M230 34L768 6V342H230Z" fill="#d4c4a5"/><path d="M230 34L768 6V342H230Z" fill="url(#tiles)"/>
  <path d="M312 106L658 84V338H312Z" fill="#465e5b"/><path d="M328 119L476 109V325H328ZM488 108L642 97V325H488Z" fill="#758a7e"/>
  <path d="M330 271L442 124H477L334 312ZM489 254L612 105H640L490 299Z" fill="#d7d4ad" opacity=".29"/>
  <path d="M284 95L682 65L704 82L286 115Z" fill="#9c8f73"/><path d="M282 90L680 60L682 69L283 101Z" fill="#e3d7b7"/>
  <rect x="665" y="174" width="17" height="35" rx="3" fill="#5d6b63"/><rect x="669" y="181" width="9" height="8" fill="#afbdaa"/>
  <path d="M0 330Q220 317 320 331L700 311L1000 330V490H0Z" fill="#b0aa92"/>
  <path d="M240 340L698 314L730 334L205 367ZM190 373L739 341L758 351L166 392Z" fill="#ddd0b2"/>
  <path d="M0 421L180 356L452 348L245 489H0Z" fill="#e0c79b" opacity=".75"/>
  <g fill="#708773"><path d="M0 0H235Q211 24 186 23Q184 47 154 46Q136 79 106 62Q85 89 51 75Q24 93 0 80Z"/><path d="M818 0H1000V112Q963 121 946 93Q911 103 897 72Q856 80 851 51Q817 48 818 0Z"/></g>
  <g fill="#9da982"><circle cx="41" cy="54" r="21"/><circle cx="106" cy="27" r="27"/><circle cx="930" cy="44" r="24"/></g>
  <g transform="translate(102 315)" fill="none" stroke="#526b66" stroke-width="4"><circle cx="0" cy="25" r="22"/><circle cx="66" cy="25" r="22"/><path d="M0 25L17 -3L34 25H0M34 25L54 -8L68 25M9 -4H27M50 -7L49 -16H62"/></g>
  <g transform="translate(813 282)"><path d="M0 32h106l-10 40H11Z" fill="#a88b70"/><path d="M5 31Q-6 3 19 13Q17 -14 42 4Q63 -21 74 5Q109 -2 101 31Z" fill="#74836a"/></g>
  <g class="person" :class="{speaking:speaker==='self'}" transform="translate(315 136)">
    <ellipse cx="3" cy="305" rx="69" ry="9" fill="#435653" opacity=".22"/>
    <g class="figure">
      <path d="M-36 196L-35 295H-9L4 224L22 296H46L39 193Z" fill="#434e50"/>
      <path d="M-36 290h27l8 8q3 7-5 7h-33zM22 291h25l12 8q3 6-7 6H21z" fill="#35403e"/>
      <path d="M-17 85Q-45 89-52 118L-64 182Q-64 195-48 198L-34 153L-38 204Q-5 214 42 201L38 147L54 161L78 144L69 130L58 137L46 108Q38 91 14 85Z" fill="#b86f51" stroke="#895842" stroke-width="2"/>
      <path d="M-16 90Q0 108 17 90L24 98Q1 124-26 96Z" fill="#d29a78"/>
      <path d="M-13 62l-2 30q14 14 31-1l1-30z" fill="#c69b7e"/>
      <path d="M-28 16Q-18-8 9-6Q33-3 32 27l3 10 7 10-8 4q1 19-11 26-18 8-34-4L-26 53Z" fill="#ddb395"/>
      <path d="M-29 46q-16-26-4-43 10-19 31-15 19-9 33 5l10 11-13 8-8-4q-9 11-30 13l-4 21-7-7-4 14z" fill="#393e3c"/>
      <path d="M-19 39q-9-9-9 2 1 12 11 15m34-26 11-1m-8 32q7 3 12-2" fill="none" stroke="#936f5d" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="25" cy="38" r="2.1" fill="#454847"/>
      <path d="M-48 138l-10 39m32 10 44-1m12-67 11 25" fill="none" stroke="#975a43" stroke-width="3"/>
      <use v-if="showHandset && !received" href="#market-handset" transform="translate(73 115) rotate(11)"/>
      <path d="M68 134q5-11 9-9 4 2-1 10l4-1q6 4-3 12l-5 2-6-10Z" fill="#d9ac8e"/>
      <path d="M-64 188q-2 17 7 18 8 1 9-10l-1-5z" fill="#d9ac8e"/>
    </g>
  </g>
  <g class="person" :class="{speaking:speaker==='light'}" transform="translate(685 133)">
    <ellipse cx="0" cy="312" rx="75" ry="10" fill="#435653" opacity=".22"/>
    <g class="figure"><path d="M-46 208L-45 309H-14L0 238L13 310H42L48 202Z" fill="#515955"/>
    <path d="M-17 89Q-54 95 -62 123L-76 198Q-76 213 -60 214L-43 164L-44 219Q-3 230 48 216L43 150L60 194Q68 204 78 193L60 124Q55 99 22 88Z" fill="url(#coat)" stroke="#917f67" stroke-width="2"/>
    <path d="M-18 89L1 110L24 87L13 219H-9Z" fill="#727f77"/><path d="M-17 59V91Q-2 103 19 92L20 60Z" fill="#c59b7f"/>
    <path d="M-30 24Q-30 -4 -4 -6Q30 -11 35 18L33 50Q30 72 11 81Q-11 84 -23 65L-30 47Q-41 40 -35 33L-29 34Z" fill="#dfb89a"/>
    <path d="M-32 44Q-42 16 -29 2Q-24 -18 -1 -14Q21 -22 34 -4Q43 2 36 26L29 15Q9 21 -1 14Q-13 23 -25 20L-25 42Z" fill="#393e3c"/>
    <g fill="none" stroke="#675b50" stroke-width="2" stroke-linecap="round"><path d="M-19 33Q-11 30 -4 32M11 32Q20 29 26 32M6 39L3 53L9 54M-3 65Q9 69 18 62"/></g>
    <g fill="#474745"><ellipse cx="-10" cy="39" rx="2.4" ry="2"/><ellipse cx="18" cy="38" rx="2.4" ry="2"/></g>
    <path d="M-76 204q-4 12 1 16q8 4 14-10m123-15q3 11 10 13q7-2 4-13" fill="#d4ac8d"/>
    <path d="M-22 89L-29 108L-11 121L-6 216M23 90L30 105L18 121M-44 147L-56 192M-35 179L-18 172M27 172L40 178" stroke="#998467" fill="none" stroke-width="2.5"/>
  </g></g>
  <g class="sale-parcel" :class="{received}">
    <path d="M-30 25l8-7 50 1 5 8z" fill="#997346"/>
    <rect class="phone-box" x="-24" y="12" width="43" height="29" rx="3" fill="#eae7d7" stroke="#999d91" stroke-width="1.5" transform="rotate(-7)"/>
    <use v-if="!showHandset || received" class="sale-handset" href="#market-handset" transform="translate(5 9) rotate(8)"/>
    <path d="M-30 25l53-2 4 52-58 3z" fill="#d6ae74" stroke="#9f7951" stroke-width="2"/>
    <path d="m23 23 10-5 5 52-11 5z" fill="#b48c5e"/>
    <path d="M-18 28Q-14-1 0 0Q10 0 12 26" fill="none" stroke="#72593f" stroke-width="3" stroke-linecap="round"/>
  </g>
</svg>
</template>
<style scoped>
.sale-parcel {transform:translate(258px,336px);transition:transform .55s ease-in-out}
.sale-parcel.received {transform:translate(612px,344px)}
@media(prefers-reduced-motion:reduce){.sale-parcel{transition:none}}
.courtyard-art{display:block;width:100%;height:100%}.person{transform-box:fill-box;transition:filter .25s}.person.speaking{filter:drop-shadow(0 1px 4px #fff1c970)}
.figure{transform-box:fill-box;transform-origin:50% 100%}.speaking .figure{animation:talk 1.7s ease-in-out infinite alternate}@keyframes talk{to{transform:translateY(-1.3px) rotate(.45deg)}}@media(prefers-reduced-motion:reduce){.speaking .figure{animation:none}}
</style>
