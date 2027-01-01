import type { Member, RecordRow } from '../shared/protocol'
import type { BoardRoom } from './room'
export interface Bindings {
  DB: D1Database
  BOARDS: DurableObjectNamespace<BoardRoom>
  LOG: Queue<RecordRow>
  REPORTS: R2Bucket
  LOCAL_DEMO: string
}
export type SessionInfo = Member & {
  organization: string
  space: string
  csrf: string
  expires: number
  session_hash: string
}
export type Peer = {
  id: string
  space: string
  board: string
  session: string
  role: Member['role']
  expires: number
  permittedOwners: string[]
}
