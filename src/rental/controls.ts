export function physicalKey(event:Pick<KeyboardEvent,'code'|'key'>):string {
  const codes:Record<string,string>={KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',KeyE:'e',KeyF:'f',ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'}
  return codes[event.code]||event.key.toLowerCase()
}
