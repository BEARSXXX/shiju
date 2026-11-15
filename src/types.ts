export type Verdict = 'success' | 'failure' | null
export interface CaseInfo { id: string; version: string; title: string; summary: string; duration: string; tags: string[]; brief: string }
export interface Actor { name: string; role: string; initial: string; color: string }
export interface ReviewActors { actors?: Record<string, Actor> }
export interface Card { eyebrow: string; title: string; rows: { label: string; value: string }[]; note: string }
export interface Message { id: string; role: 'actor' | 'user' | 'system'; text: string; actor: string | null; card: Card | null; at: string; channel?: string; surface?: string }
export interface Scene { surface: string; channel: string; clock: string; chapter: string; entry_pane?: 'services'; quick_tools?: {tool: string; label: string}[] }
export interface Action { id: string; label: string; kind?: string; confirm?: string }
export interface Tool { id: string; title: string; subtitle: string; icon: string; viewed: boolean }
export interface OpenedTool { title: string; source_label: string; finding: string; body: string; rows: { label: string; value: string }[] }
export interface Session { id: string; title: string; case_id: string; case_version: string; status: string; revision: number; phase: string; outcome: string | null; verdict?: Verdict; messages: Message[]; actors: Record<string, Actor>; actions: Action[]; tools: Tool[]; event_count: number; parent_id: string | null; created_at: string; opened_tool?: OpenedTool; scene: Scene; brief: string }
export interface RecordedEvent { input_method?: 'typed'; source_label?: string; document?: Card; node: string; id: string; kind: string; action_id: string; label: string; evidence: string; at: string; message_ids: string[] }
export interface Insight { id: string; title: string; body: string; mechanism: string; tone: string; event_ids: string[]; message_ids: string[] }
export interface ReviewSource { publisher?: string; example_title?: string; title: string; url: string; date: string; note: string }
export interface Review extends ReviewActors { id: string; title: string; case_version: string; outcome: string; verdict: Verdict; headline: string; summary: string; consequence?: string; insights: Insight[]; events: RecordedEvent[]; messages: Message[]; metrics: { decisions: number; tools: number; messages: number }; parent_id: string | null; sources: ReviewSource[]; related_cases?: ReviewSource[]; adaptation: string; takeaways: string[] }
export interface HistoryItem { id: string; title: string; created_at: string; status: string; outcome: string | null; verdict?: Verdict; parent_id: string | null }
export interface Authoring { cases: {id: string; title: string; version: string; nodes: number; endings: number; source_count: number; valid: boolean}[]; pack_fields: string[] }
