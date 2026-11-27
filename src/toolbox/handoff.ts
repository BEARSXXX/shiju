// 工具之间传话用：消息疑点检查发现号码或软件名时，
// 把它放在这里，再切到对应工具；对方工具被打开时取走并自动查一次。
import { ref } from 'vue'

export const handoff = ref<{ tool: 'phone' | 'app', value: string } | null>(null)

export function takeHandoff(tool: 'phone' | 'app') {
  if (handoff.value?.tool !== tool) return null
  const value = handoff.value.value
  handoff.value = null
  return value
}
