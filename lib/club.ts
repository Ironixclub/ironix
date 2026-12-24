import { add } from "./model"

export const clubEnabled = process.env.NEXT_PUBLIC_CLUB_ENABLED !== "0"

export type ClubVisibility = {
  showName: boolean
  showStreak: boolean
  showFlame: boolean
  showAttendance: boolean
}

export type ClubMember = {
  id: string
  direction: "incoming" | "outgoing" | "accepted"
  visible: boolean
  showName: boolean
  showStreak: boolean
  showFlame: boolean
  showAttendance: boolean
  displayName: string
  streak: number
  workouts30d: number
  compliantDays: string[]
  sharedFlame: number
}

export type ClubInvite = {
  code: string
  expiresAt: string
  usedBy: string | null
}

export type ClubState = ClubVisibility & {
  visible: boolean
  displayName: string
  streak: number
  workouts30d: number
  timezone: string
  invites: ClubInvite[]
  members: ClubMember[]
  blocked: string[]
}

/**
 * Counts consecutive local calendar days ending at `today` (or yesterday if today isn't logged yet)
 * where BOTH athletes kept their own schedules compliant (rest and pause days included by each client).
 * Never exposes workout contents, weights, or measurements.
 */
export function sharedFlame(myDays: string[], friendDays: string[], today: string): number {
  const mine = new Set(myDays)
  const theirs = new Set(friendDays)
  let count = 0
  let cursor = mine.has(today) && theirs.has(today) ? today : add(today, -1)
  for (let i = 0; i < 365; i++) {
    if (mine.has(cursor) && theirs.has(cursor)) {
      count++
      cursor = add(cursor, -1)
    } else {
      break
    }
  }
  return count
}
