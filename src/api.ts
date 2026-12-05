export class HttpError extends Error {
  constructor(readonly status:number, message:string) { super(message) }
}
export async function api<T>(path: string, method = 'GET', body?: unknown, timeoutMs = 20000): Promise<T> {
  const controller = new AbortController(), timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch('/api' + path, {method, headers: {'Content-Type': 'application/json'}, body: body ? JSON.stringify(body) : undefined, signal: controller.signal})
    const data = await response.json()
    if (!response.ok) throw new HttpError(response.status, typeof data.detail === 'string' ? data.detail : '请求未能完成，请重试。')
    return data as T
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('请求超时，请再试一次。')
    throw e
  } finally { clearTimeout(timer) }
}

export function discardSession(id:string) {
  return fetch('/api/sessions/'+id,{method:'DELETE',keepalive:true}).then(()=>{}).catch(()=>{})
}
