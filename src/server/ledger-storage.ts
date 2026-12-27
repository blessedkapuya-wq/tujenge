type SqlValue = string | number | null;

interface SqlCursor {
  toArray(): Record<string, unknown>[];
  rowsWritten: number;
}

interface LedgerStorage {
  sql: { exec(query: string, ...params: SqlValue[]): SqlCursor };
  transactionSync<T>(callback: () => T): T;
}

export interface LedgerContext {
  storage: LedgerStorage;
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

const schema = [
 'CREATE TABLE IF NOT EXISTS savings_history(rev INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor TEXT NOT NULL,event TEXT NOT NULL,detail TEXT NOT NULL,snapshot TEXT)',
  'CREATE TABLE IF NOT EXISTS tujenge_app_state (id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0)',
  "CREATE TABLE IF NOT EXISTS tujenge_users (id TEXT PRIMARY KEY,phone TEXT UNIQUE,email TEXT UNIQUE,role TEXT NOT NULL CHECK(role IN ('admin','member')),display_name TEXT,secret_hash TEXT NOT NULL)",
  'CREATE TABLE IF NOT EXISTS tujenge_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES tujenge_users(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS sessions_expiry ON tujenge_sessions(expires_at)',
  'CREATE TABLE IF NOT EXISTS tujenge_auth_limits (id TEXT PRIMARY KEY,count INTEGER NOT NULL,expires_at INTEGER NOT NULL)',
];

export function initializeLedger(storage: LedgerStorage) {
  const group = {
    name: 'Tujenge Hub VICOBA',
    currency: 'TSH',
    sharePriceTsh: 10000,
    socialFundTsh: 2000,
    sundayFineTsh: 5000,
    meetingIntervalMonths: 3,
    loanMultiplier: 3,
    interestRatePct: 10,
    nextMemberSeq: 1,
    memberCount: 0,
    totalShares: 0,
    totalGroupPoolTsh: 0,
    totalLoanOutTsh: 0,
    inviteCode: 'TUJENGE-2026',
  };
  storage.transactionSync(() => {
    for (const query of schema) storage.sql.exec(query);
    storage.sql.exec('INSERT OR IGNORE INTO tujenge_app_state(id,payload,revision) VALUES(1,?,0)',
      JSON.stringify({ 'groups/tujenge-main': group }));
  });
}

interface LedgerStatement {
  bind(...params: SqlValue[]): LedgerStatement;
  first(): Record<string, unknown> | null;
  run(): { success: boolean; meta: { changes: number } };
}

export function createLedgerDatabase(storage: LedgerStorage) {
  const prepare = (query: string, params: SqlValue[] = []): LedgerStatement => ({
    bind: (...values) => prepare(query, values),
    first: () => storage.sql.exec(query, ...params).toArray()[0] ?? null,
    run: () => {
      const cursor = storage.sql.exec(query, ...params);
      cursor.toArray();
      return { success: true, meta: { changes: cursor.rowsWritten } };
    },
  });
  return {
    prepare,
    batch: (statements: LedgerStatement[]) =>
      storage.transactionSync(() => statements.map((statement) => statement.run())),
  };
}
