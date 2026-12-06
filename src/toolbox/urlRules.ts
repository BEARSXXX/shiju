export interface UrlFeature { id:string; title:string; evidence:string; advice:string }
const shortHosts = new Set(['t.cn','dwz.cn','bit.ly','tinyurl.com','t.co','is.gd','v.gd','u.nu','url.cn','suo.im','reurl.cc','rb.gy','shorturl.at'])
const sensitiveKey = /pass(word|wd)?|pwd|token|secret|auth|session|cookie|code|otp|phone|mobile|tel|email|account|card|identity|id_?no|name|address|密码|验证码|手机|身份证|银行卡|姓名|地址/i
function mayBeSensitive(key:string, value:string) {
  return sensitiveKey.test(key) || /(?:\d[ -]?){7,}/.test(value) || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(value) || /^[\w+/=-]{24,}$/.test(value)
}

// URL performs host parsing and canonicalization, including IPv4 alternate forms.
// No network requests, suffix-based organization claims, or safety scores.
export function inspectUrl(raw:string) {
  const text=raw.trim()
  const hostWithPort=/^(?:[^\s/:?#]+\.)+[^\s/:?#]+:\d+(?:[/?#]|$)/u.test(text)
  const explicit=/^[a-z][a-z0-9+.-]*:/i.test(text) && !hostWithPort
  const bare=/^(?:[^\s/:?#]+\.)+[^\s/:?#]+(?::\d+)?(?:[/?#]|$)/u.test(text) || /^\[[\da-f:]+\](?::\d+)?(?:[/?#]|$)/i.test(text)
  if (!explicit && !bare && !text.startsWith('//')) return null
  let url:URL
  try { url=new URL(explicit ? text : (text.startsWith('//')?'https:':'https://')+text) } catch { return null }
  const web=['http:','https:'].includes(url.protocol)
  const query=Array.from(url.searchParams,([key,value])=>({key, value:mayBeSensitive(key,value)?'已隐藏（可能包含敏感信息）':value, sensitive:mayBeSensitive(key,value)}))
  const features:UrlFeature[]=[]
  const add=(id:string,title:string,evidence:string,advice:string)=>features.push({id,title,evidence,advice})
  if (url.protocol==='http:') add('http','使用 HTTP 协议','协议：http:','连接未使用 HTTPS 加密；请通过独立官方入口核实，勿在此地址提交敏感信息。')
  if (url.username || url.password) add('credentials','包含用户信息','URL 的用户名或密码字段非空，具体内容已隐藏。@ 前面的文字不属于主机名。','以实际主机名为准；不要分享包含凭据的完整网址。')
  if (/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) || url.hostname.startsWith('[')) add('ip','使用 IP 地址',url.hostname,'IP 地址无法直接证明机构身份，请从独立官方渠道核实。')
  const host=url.hostname.toLowerCase().replace(/\.$/,'')
  if (shortHosts.has(host)) add('short','常见短链接服务',host,'短链接隐藏了目标地址；本工具不展开跳转，请向发送方核实用途并使用独立官方入口。')
  if (host.split('.').some(part=>part.startsWith('xn--'))) add('idn','国际化域名编码',host,'编码域名可能使用不同文字或相似字符；请逐字核对官方公布的网址。')
  if (url.port) add('port','使用非默认端口',url.port,'非默认端口也可能用于正常服务；请核实端口及用途。')
  if (!web) add('scheme','非 HTTP/HTTPS 协议',url.protocol,'可能是应用指令或脚本；本工具不会执行，请先核实来源和用途。')
  if (query.some(q=>q.sensitive)) add('sensitive','查询参数可能包含敏感信息','命中参数：'+query.filter(q=>q.sensitive).map(q=>q.key).join('、')+'（值已隐藏）','分享前移除敏感参数；参数名和内容检测可能遗漏，请自行检查原始内容。')
  return {web, scheme:url.protocol, host:url.hostname, port:url.port || (url.protocol==='https:'?'443（默认）':url.protocol==='http:'?'80（默认）':'未指定'), path:web?url.pathname:'非网页协议内容已折叠，请按需查看原始内容', query, features, inferred:!explicit, fragment:!!url.hash}
}
