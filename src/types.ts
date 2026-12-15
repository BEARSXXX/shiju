export type Verdict = 'success' | 'partial' | 'failure' | null
export interface CaseInfo { id: string; version: string; title: string; summary: string; duration: string; tags: string[]; brief: string }
export interface Actor { name: string; role: string; initial: string; color: string }
export interface Card { eyebrow: string; title: string; rows: { label: string; value: string }[]; note: string }
export interface Message { id: string; role: 'actor' | 'user' | 'system'; text: string; actor: string | null; card: Card | null; at: string; day?: string | null; channel?: string; surface?: string; step?: number; node?: string }
export interface Scene { surface: string; channel: string; clock: string; day?: string | null; chapter: string; hide_stop?: boolean; show_handset?: boolean; handset_holder?: 'friend'; entry_pane?: 'services'; quick_tools?: {tool: string; label: string}[] }
export interface Action { id: string; label: string; kind?: string; confirm?: string }
export interface Tool { id: string; title: string; subtitle: string; icon: string; viewed: boolean; preview?: string }
export interface FormalDocument {
  kind: 'contract' | 'checklist' | 'receipt' | 'listing' | 'chat' | 'official'
  header_org?: string
  subtitle_en?: string
  doc_no?: string
  doc_date?: string
  badge?: string
  tags?: string[]
  parties?: { role: string; name: string; detail: string }[]
  summary_grid?: { label: string; value: string }[]
  clauses?: { heading: string; paragraphs: string[] }[]
  payment_box?: { title: string; rows: { label: string; value: string }[]; note?: string }
  checklist_items?: { area: string; item: string; status: string }[]
  signatures?: { role: string; name: string; status: string; date?: string; stamped?: boolean }[]
  chat_log?: { sender: string; time: string; text: string; side: 'other' | 'self' }[]
  footnote?: string
}
export interface OpenedTool { title: string; source_label: string; finding: string; body: string; rows: { label: string; value: string }[]; document?: FormalDocument }
export interface Session { id: string; title: string; case_id: string; case_version: string; status: string; revision: number; phase: string; outcome: string | null; verdict?: Verdict; messages: Message[]; actors: Record<string, Actor>; actions: Action[]; tools: Tool[]; event_count: number; parent_id: string | null; created_at: string; opened_tool?: OpenedTool; scene: Scene; brief: string }
export interface Authoring { cases: {id: string; title: string; version: string; nodes: number; endings: number; source_count: number; valid: boolean}[]; pack_fields: string[] }

export interface WarningSign { id: string; title: string; detail: string; source: string }
export interface ResultPresentation { status_label?: string; review_title?: string; review_intro?: string; source_title?: string; score_fallback?: string }
export interface TrainingResult { case_id: string; warning_signs?: WarningSign[]; review_points?: WarningSign[]; presentation?: ResultPresentation; sources?: {title:string; url:string; summary?:string}[]; adaptation?: string; score: number | null; score_reason?: string | null; verdict: Verdict; headline: string; consequence: string; tip: string; deductions: {points:number; reason:string}[] }
