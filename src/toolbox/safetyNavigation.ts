export type SafetyTab = 'qr' | 'url' | 'file'
// Keep old IDs usable by cross-tool events; they share one visible navigation item.
export function toolDestination(id:string):{id:string; tab?:SafetyTab} {
  if (id==='qr' || id==='file' || id==='url') return {id:'safety',tab:id}
  return {id}
}
