import {nextTick,onBeforeUnmount,watch} from 'vue'

export function useDialogFocus(isOpen:()=>boolean,rootSelector:string){
  let previous:HTMLElement|null=null
  const dialog=()=>[...document.querySelectorAll<HTMLElement>(rootSelector+' [role="dialog"]')].at(-1)
  watch(isOpen,async open=>{
    if(open)previous=document.activeElement as HTMLElement|null
    await nextTick()
    if(open)dialog()?.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled)')?.focus({preventScroll:true})
    else if(previous?.isConnected)previous.focus({preventScroll:true})
  },{immediate:true})
  function keys(event:KeyboardEvent){
    if(!isOpen()||event.key!=='Tab')return
    const buttons=[...dialog()?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),a[href]')||[]]
    if(!buttons.length)return
    if(event.shiftKey&&document.activeElement===buttons[0]){event.preventDefault();buttons.at(-1)?.focus()}
    else if(!event.shiftKey&&document.activeElement===buttons.at(-1)){event.preventDefault();buttons[0]?.focus()}
  }
  window.addEventListener('keydown',keys)
  onBeforeUnmount(()=>window.removeEventListener('keydown',keys))
}
