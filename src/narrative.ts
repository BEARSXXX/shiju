import type { Message, Session } from './types'

// A visit to the file cabinet adds an event without entering another story node.
// Keep the latest spoken passage visible until the story itself advances.
export function passage(session:Session):Message[] {
  const last=[...session.messages].reverse().find(message=>message.role==='actor')
  if(!last)return []
  return session.messages.filter(message=>message.role==='actor'&&message.step===last.step&&message.node===last.node)
}
export function currentCard(session:Session) {return [...passage(session)].reverse().find(message=>message.card)?.card}
