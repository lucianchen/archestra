import { BufferJSON } from '@whiskeysockets/baileys'
import { Pool, type PoolClient } from 'pg'

const TABLE_NAME = 'chatops_whatsapp_state'

class PostgresStore {
  private pool: Pool
  private sessionId: string

  constructor(databaseUrl: string, sessionId: string) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 4,
    })
    this.sessionId = sessionId
  }

  async get<T>(key: string): Promise<T | null> {
    const result = await this.pool.query<{ value: unknown }>(
      `
        SELECT value
        FROM ${TABLE_NAME}
        WHERE session_id = $1
          AND key = $2
          AND (expires_at IS NULL OR expires_at > now())
      `,
      [this.sessionId, key],
    )
    if (!result.rows[0]) return null
    return this.deserialize<T>(result.rows[0].value)
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    await this.setWithClient(this.pool, key, value, ttlSeconds)
  }

  async delete(key: string): Promise<void> {
    await this.pool.query(
      `DELETE FROM ${TABLE_NAME} WHERE session_id = $1 AND key = $2`,
      [this.sessionId, key],
    )
  }

  async getAndDelete<T>(key: string): Promise<T | null> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const result = await client.query<{ value: unknown }>(
        `
          SELECT value
          FROM ${TABLE_NAME}
          WHERE session_id = $1
            AND key = $2
            AND (expires_at IS NULL OR expires_at > now())
          FOR UPDATE
        `,
        [this.sessionId, key],
      )
      await client.query(
        `DELETE FROM ${TABLE_NAME} WHERE session_id = $1 AND key = $2`,
        [this.sessionId, key],
      )
      await client.query('COMMIT')
      if (!result.rows[0]) return null
      return this.deserialize<T>(result.rows[0].value)
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  }

  async appendToArray<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const existing = await this.getLockedArray<T>(client, key)
      existing.push(value)
      await this.setWithClient(client, key, existing, ttlSeconds)
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  }

  async popFromArray<T>(key: string): Promise<T | null> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const existing = await this.getLockedArray<T>(client, key)
      const next = existing.shift() ?? null
      if (existing.length === 0) {
        await client.query(
          `DELETE FROM ${TABLE_NAME} WHERE session_id = $1 AND key = $2`,
          [this.sessionId, key],
        )
      } else {
        await this.setWithClient(client, key, existing)
      }
      await client.query('COMMIT')
      return next
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  }

  async clearPrefix(prefix: string): Promise<void> {
    await this.pool.query(
      `DELETE FROM ${TABLE_NAME} WHERE session_id = $1 AND key LIKE $2`,
      [this.sessionId, `${prefix}%`],
    )
  }

  async close(): Promise<void> {
    await this.pool.end()
  }

  private async getLockedArray<T>(client: PoolClient, key: string): Promise<T[]> {
    const result = await client.query<{ value: unknown }>(
      `
        SELECT value
        FROM ${TABLE_NAME}
        WHERE session_id = $1
          AND key = $2
          AND (expires_at IS NULL OR expires_at > now())
        FOR UPDATE
      `,
      [this.sessionId, key],
    )
    if (!result.rows[0]) return []
    return this.deserialize<T[]>(result.rows[0].value)
  }

  private async setWithClient(
    client: Pick<Pool | PoolClient, 'query'>,
    key: string,
    value: unknown,
    ttlSeconds?: number,
  ): Promise<void> {
    const expiresAt = ttlSeconds ? new Date(Date.now() + ttlSeconds * 1000) : null
    await client.query(
      `
        INSERT INTO ${TABLE_NAME} (session_id, key, value, expires_at, updated_at)
        VALUES ($1, $2, $3::jsonb, $4, now())
        ON CONFLICT (session_id, key)
        DO UPDATE SET
          value = EXCLUDED.value,
          expires_at = EXCLUDED.expires_at,
          updated_at = now()
      `,
      [this.sessionId, key, JSON.stringify(this.serialize(value)), expiresAt],
    )
  }

  private serialize(value: unknown): unknown {
    return JSON.parse(JSON.stringify(value, BufferJSON.replacer))
  }

  private deserialize<T>(value: unknown): T {
    return JSON.parse(JSON.stringify(value), BufferJSON.reviver) as T
  }
}

export { PostgresStore }
