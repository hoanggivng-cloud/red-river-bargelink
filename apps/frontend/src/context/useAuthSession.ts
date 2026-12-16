import { useSyncExternalStore } from 'react'
import {
  subscribeAuth,
  getAuthSnapshot,
  getServerAuthSnapshot,
} from './authSession'
export function useAuthSession() {
  return useSyncExternalStore(
    subscribeAuth,
    getAuthSnapshot,
    getServerAuthSnapshot,
  )
}
