<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { entryType, fileExtension, inspectFile, inspectionReport, visibleFileName, type FileInspection } from './fileRules'
const props=defineProps<{embedded?:boolean}>()

const selected=shallowRef<File|null>(null), result=shallowRef<FileInspection|null>(null)
const loading=ref(false), status=ref(''), copyStatus=ref(''), copyFallback=ref('')
let request=0
const displayed=computed(()=>result.value?.zip?.entries.slice(0,shown.value)||[])
const shown=ref(50)
function sizeLabel(bytes:number) { return bytes<1024?`${bytes} 字节`:bytes<1024*1024?`${(bytes/1024).toFixed(1)} KiB`:`${(bytes/1024/1024).toFixed(2)} MiB` }
function clear() { request++;selected.value=null;result.value=null;loading.value=false;status.value='';copyStatus.value='';copyFallback.value='';shown.value=50 }
onBeforeUnmount(clear)
async function examine(file:File) {
  clear();selected.value=file;loading.value=true
  const current=request
  status.value='正在本机读取有限结构并计算文件指纹…'
  try {
    const inspected=await inspectFile(file,()=>current!==request)
    if (current!==request) return
    result.value=inspected;status.value='检查结束。请查看检查范围和未核实内容。'
  } catch(e) {
    if (current===request) status.value=e instanceof Error && e.name==='AbortError'?'检查已取消。':'无法完成检查，请重新选择本机文件。'
  } finally { if (current===request) loading.value=false }
}
function choose(event:Event) { const input=event.target as HTMLInputElement; const file=input.files?.[0];input.value='';if (file) void examine(file) }
function drop(event:DragEvent) {
  const files=event.dataTransfer?.files
  if (!files?.length) { status.value='请拖入本机文件，不支持链接。';return }
  if (files.length!==1) { status.value='每次检查一个文件，请重新拖入单个文件。';return }
  void examine(files[0])
}
async function copy(text:string) {
  const current=request
  copyFallback.value='';copyStatus.value=''
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
    else {
      const area=document.createElement('textarea'), focus=document.activeElement as HTMLElement|null
      area.value=text;area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select()
      try { if (!document.execCommand('copy')) throw new Error('Copy unavailable') } finally { area.remove();focus?.focus({preventScroll:true}) }
    }
    if (current===request) copyStatus.value='已复制。报告和文件名可能含私人信息，请谨慎分享。'
  } catch { if (current===request) { copyStatus.value='浏览器未允许自动复制，请在下方选择文本复制。';copyFallback.value=text } }
}
</script>

<template>
  <section class="file-check" :class="{'tool-panel':!props.embedded}" @dragover.prevent @drop.prevent="drop">
    <h2 v-if="!props.embedded">这个文件能不能打开</h2>
    <p class="scope-note">本工具不是杀毒软件，无法保证文件安全，不进行恶意软件查杀。文件只在本机静态分析，不打开、不运行、不上传。</p>
    <div class="file-drop"><label>选择待检查文件<input type="file" @change="choose"></label><p>也可拖入一个文件。最大 256 MiB；超过 32 MiB 不计算指纹。</p></div>
    <div class="tool-actions"><button class="tool-primary" :disabled="!selected || loading" @click="selected && examine(selected)">重新检查</button><button :disabled="!selected" @click="clear">清空文件和结果</button></div>
    <p v-if="status" role="status" :aria-busy="loading">{{status}}</p>
    <p v-if="!selected" class="empty">请选择收到的文件。不要为了检查而先打开文件，也不要根据后缀猜测是否安全。</p>
    <template v-if="selected">
      <h3>实际识别结果</h3><p class="file-name">{{visibleFileName(selected.name)}}</p><strong class="detected-format">{{result?.format?.name || (loading?'检查中…':'无法确认实际格式')}}</strong>
      <details :key="'info-'+request"><summary>文件基本信息</summary><dl class="file-info"><dt>文件大小</dt><dd>{{sizeLabel(selected.size)}}（{{selected.size.toLocaleString()}} 字节）</dd><dt>扩展名</dt><dd>{{fileExtension(selected.name) || '无'}}</dd><dt>浏览器 MIME</dt><dd>{{selected.type || '浏览器未提供'}}（仅供参考，不用于判断真实格式）</dd></dl></details>
    </template>
    <template v-if="result">
      <div class="file-summary" :class="{alert:result.findings.some(f=>f.level==='alert')}" aria-live="polite"><h3>{{result.summary}}</h3><p>这是当前静态检查范围内的结果，不能保证文件可以安全打开。</p><button @click="copy(inspectionReport(result))">复制检查报告</button></div>
      <h3>发现的特征与依据</h3>
      <div class="findings"><article v-for="item in result.findings" :key="item.id" :data-level="item.level"><h4>{{item.title}}</h4><p><strong>依据：</strong>{{item.evidence}}</p><p><strong>建议：</strong>{{item.advice}}</p></article></div>
      <details v-if="result.zip" class="zip-structure" :key="'zip-'+request">
        <summary>压缩包 / Office 目录结构</summary>
        <p>目录声明 {{result.zip.declaredCount ?? '未知数量的'}} 个条目；已列出 {{result.zip.entries.length}} 个，其中普通文件 {{result.zip.entries.filter(e=>!e.directory).length}} 个。</p>
        <p>{{result.zip.complete?'已完成限定范围内的目录遍历。':'目录检查未完成，已列出的条目也仅供参考。'}} 内部类型仅按名称提示；没有解压、打开或扫描条目正文，也未验证压缩数据校验和。</p>
        <ol v-if="displayed.length" class="zip-entries"><li v-for="(item,index) in displayed" :key="index"><b>{{visibleFileName(item.name)}}</b><span>{{entryType(item.name)}}</span><span>声明大小 {{sizeLabel(item.size)}} / 压缩后 {{sizeLabel(item.compressed)}}{{item.encrypted?' · 加密条目':''}}{{item.symlink?' · 符号链接':''}}</span></li></ol>
        <button v-if="displayed.length<result.zip.entries.length" @click="shown+=50">再显示 50 个条目</button>
      </details>
      <details class="fingerprint" :key="'hash-'+request"><summary>文件指纹 · SHA-256</summary><code v-if="result.sha256">{{result.sha256}}</code><p>{{result.hashNote}}</p><button :disabled="!result.sha256" @click="copy(result.sha256)">复制 SHA-256</button></details>
      <p v-if="copyStatus" role="status">{{copyStatus}}</p><textarea v-if="copyFallback" aria-label="待复制内容" :value="copyFallback" readonly rows="5"></textarea>
      <section class="next-step"><h3>下一步怎么做</h3><p>{{result.findings.some(f=>f.level==='alert')?'发现需核实特征，请不要直接运行或打开文件。':'即使没有命中规则，也请先核实文件来源和用途。'}} 通过独立渠道联系发送者；有疑问时，使用可信安全软件进一步检查。不要启用陌生文档的宏或“启用内容”。</p></section>
      <details><summary>本次检查范围与资源上限</summary><p>静态解析最多读取 4 MiB，文件头最多 64 KiB，ZIP 中央目录最多 2 MiB、512 个条目、单条名称最多 2048 字节。本次静态读取 {{sizeLabel(result.bytesRead)}}；指纹另行读取不超过 32 MiB 的整个文件。</p><p>不验证数字签名，不检测病毒，不递归解压。RAR、7z 只识别外层格式；OLE 不解析内部流；Office 只检查目录结构，不读取 XML、宏代码、嵌入对象或外部资源。ZIP64、分卷、加密内容及不支持的目录结构会明确标记为未完成检查。</p></details>
    </template>
  </section>
</template>

<style scoped>
.file-check h3 { margin-top:24px; }
.scope-note,.empty { color:#526775; font-size:16px; }
.file-drop { border:1px dashed #94a7b0; border-radius:10px; padding:12px 16px; background:#f6f9f8; margin:18px 0; }
.file-drop p { font-size:15px; margin-bottom:4px; }
.file-info { display:grid; grid-template-columns:auto minmax(0,1fr); gap:10px 18px; }
dt { font-weight:600; } dd { margin:0; }
.file-name,.zip-entries b { unicode-bidi:plaintext; white-space:pre-wrap; overflow-wrap:anywhere; }
.file-summary,.fingerprint,.next-step { background:#eef4f3; padding:16px; border-radius:8px; margin-top:20px; }
.file-summary.alert { background:#fcf2e8; border-left:4px solid #a95435; }
.file-summary h3,.fingerprint h3,.next-step h3 { margin-top:0; }
.findings article { padding:16px 0; border-bottom:1px solid #d5e0e2; }
.findings article[data-level=alert] h4 { color:#79452d; }
.findings p { margin:6px 0; }
.zip-entries { padding-left:24px; max-height:440px; overflow:auto; }
.zip-entries li { margin:12px 0; padding-bottom:10px; border-bottom:1px solid #d5e0e2; }
.zip-entries span { display:block; font-size:15px; color:#526775; }
code { display:block; overflow-wrap:anywhere; font-size:15px; padding:8px 0; user-select:all; }
details { margin-top:20px; font-size:15px; } summary { cursor:pointer; }
@media(max-width:600px) { .file-info { grid-template-columns:1fr; gap:4px; } dd { margin-bottom:10px; } }
</style>
