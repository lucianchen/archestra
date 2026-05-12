import {
  initAuthCreds,
  proto,
  type AuthenticationState,
  type SignalDataSet,
  type SignalDataTypeMap,
} from '@whiskeysockets/baileys'
import { PostgresStore } from './postgres-store.js'

const AUTH_KEY_PREFIX = 'auth:'

function authKey(key: string): string {
  return AUTH_KEY_PREFIX + key
}

async function usePostgresAuthState(store: PostgresStore): Promise<{
  state: AuthenticationState
  saveCreds: () => Promise<void>
}> {
  const creds = await store.get<AuthenticationState['creds']>(authKey('creds')) ?? initAuthCreds()

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async (type, ids) => {
        const data: { [id: string]: SignalDataTypeMap[typeof type] } = {}
        await Promise.all(ids.map(async (id) => {
          let value = await store.get(`${authKey(type)}:${id}`)
          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(value)
          }
          if (value) {
            data[id] = value as SignalDataTypeMap[typeof type]
          }
        }))
        return data
      },
      set: async (data) => {
        const writes: Promise<void>[] = []
        for (const category in data) {
          const categoryData = data[category as keyof SignalDataSet] as Record<string, unknown> | undefined
          for (const id in categoryData) {
            const value = categoryData[id]
            const key = `${authKey(category)}:${id}`
            writes.push(value ? store.set(key, value) : store.delete(key))
          }
        }
        await Promise.all(writes)
      },
    },
  }

  return {
    state,
    saveCreds: async () => {
      await store.set(authKey('creds'), state.creds)
    },
  }
}

export { AUTH_KEY_PREFIX, usePostgresAuthState }
