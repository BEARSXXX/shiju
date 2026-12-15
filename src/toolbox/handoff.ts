import { ref } from 'vue'
import type { ExtractedClues } from './channelBook'

// 消息疑点检查传来的软件名，官方渠道核验打开后读取并清空。
export const appHandoff = ref('')

// 陌生内容安全预检传来的可疑网址，官方渠道核验打开后读取并清空。
export const siteHandoff = ref('')

// 消息疑点检查整包传来的结构化线索，官方渠道核验打开后一次性回填并清空。
export const channelCluesHandoff = ref<Partial<ExtractedClues> | null>(null)

// 消息疑点检查传来的可疑网址，陌生内容安全预检（网址链接标签页）打开后读取并清空。
export const urlPreviewHandoff = ref('')

// 截图隐私处理传来的已脱敏图片（data URL），消息疑点检查打开后读取并清空。
export const redactedShotHandoff = ref<{ dataUrl: string; name: string; maskCount: number } | null>(null)
