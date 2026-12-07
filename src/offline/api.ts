import data from 'virtual:shiju-offline-data'
import { catalogue, OfflineRepository, HttpError } from './engine'
export { HttpError }
const repository=new OfflineRepository(data.cases,data.limits)
export async function api<T>(path:string,method='GET',body?:unknown):Promise<T> {
  if(path.startsWith('/tools/'))throw new HttpError(503,'离线单文件版不支持联网分析或本机 OCR，请用「启动.cmd」打开本地网页版。')
  if(path==='/cases' && method==='GET')return Object.values(data.cases).map(catalogue) as T
  if(path==='/sessions' && method==='POST')return repository.create((body as {case_id:string}).case_id) as T
  const match=path.match(/^\/sessions\/([^/]+)(\/actions)?$/)
  if(match){
    const id=match[1]
    if(method==='GET')return repository.get(id) as T
    if(method==='POST' && match[2])return repository.perform(id,body as Parameters<OfflineRepository['perform']>[1]) as T
  }
  throw new HttpError(404,'接口不存在。')
}
export async function discardSession(id:string){repository.discard(id)}
