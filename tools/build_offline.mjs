// Keep the UI shared; only the API adapter changes for this independent artifact.
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const python=resolve(root,process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python')
const data=execFileSync(python,['-X','utf8','tools/export_offline.py'],{cwd:root,encoding:'utf8'})
JSON.parse(data)
await build({
  configFile:false,root,
  plugins:[vue(),{
    name:'offline-case-packs',
    resolveId(id){if(id==='virtual:shiju-offline-data')return '\0'+id},
    load(id){if(id==='\0virtual:shiju-offline-data')return 'export default '+data}
  }],
  resolve:{alias:{'@runtime':resolve(root,'src/offline/api.ts')}},
  define:{'process.env.NODE_ENV':JSON.stringify('production')},
  build:{outDir:'dist-offline',emptyOutDir:true,cssCodeSplit:false,assetsInlineLimit:Infinity,
    lib:{entry:resolve(root,'src/main.ts'),name:'ShijuOffline',formats:['iife'],fileName:()=> 'app.js',cssFileName:'app'},
    rollupOptions:{output:{inlineDynamicImports:true}}}
})
const outputs=readdirSync(resolve(root,'dist-offline'))
if(outputs.some(f=>!['app.js','app.css'].includes(f)))throw new Error('Unexpected external resource in offline build: '+outputs)
const js=readFileSync(resolve(root,'dist-offline/app.js'),'utf8')
const css=readFileSync(resolve(root,'dist-offline/app.css'),'utf8')
if(/url\(\s*['"]?(?!#|data:)/i.test(css))throw new Error('External CSS resource in offline build')
let html=readFileSync(resolve(root,'index.html'),'utf8')
html=html.replace('</head>',()=>'<style>'+css+'</style></head>')
html=html.replace('<script type="module" src="/src/main.ts"></script>',()=>'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
html=html.replace('请先刷新一次。如果仍无法打开，关闭旧的演示窗口，将新版压缩包完整解压到一个新文件夹，再双击“开始演示.cmd”。','请先刷新一次。如果仍无法打开，请用新版 Edge 或 Chrome 打开此 HTML 文件，或检查文件是否完整复制。')
const licenses=['vue','lucide-vue-next','jsqr','fflate','three',...readdirSync(resolve(root,'node_modules/@vue')).map(p=>'@vue/'+p)]
const notices=licenses.flatMap(name=>readdirSync(resolve(root,'node_modules',name)).filter(f=>f.startsWith('LICENSE')).map(f=>name+'\n'+readFileSync(resolve(root,'node_modules',name,f),'utf8'))).join('\n\n')
html+='\n<!-- Bundled dependency licenses\n'+notices.replace(/-->/g,'-- >')+'\n-->\n'
const artNotices=['src/assets/rental/stock-people/LICENSE.txt','src/assets/rental/stock-people/LICENSE-MESHOPT.txt','src/assets/rental/stock-people/sources.json','src/assets/rental/interior/sources.json','src/assets/rental/outdoor/sources.json']
  .map(path=>path+'\n'+readFileSync(resolve(root,path),'utf8')).join('\n\n')
html+='\n<!-- Local graphical asset notices (MIT / CC0)\n'+artNotices.replace(/-->/g,'-- >')+'\n-->\n'
const target=resolve(root,process.env.SHIJU_OFFLINE_OUTPUT || '../../03_课堂演示/识局-单文件离线版.html')
mkdirSync(resolve(target,'..'),{recursive:true});writeFileSync(target,html,'utf8')
console.log('Standalone HTML: '+target+' ('+Buffer.byteLength(html)+' bytes)')
