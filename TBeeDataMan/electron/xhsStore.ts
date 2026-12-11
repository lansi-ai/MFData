import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import initSqlJs, { Database } from 'sql.js';

type StoreName = 'data' | 'config';

let dataDb: Database | null = null;
let configDb: Database | null = null;
let dataFile = '';
let configFile = '';
let batchDepth = 0;

export function xhsDbPath(): string {
  return dataFile || path.join(app.getPath('userData'), 'xhsyq-data.db');
}

export function xhsConfigDbPath(): string {
  return configFile || path.join(app.getPath('userData'), 'xhsyq-config.db');
}

function openFile(dbPath: string, schemaFile: string, SQL: any): Database {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const exists = fs.existsSync(dbPath) && fs.statSync(dbPath).size > 0;
  const db = exists ? new SQL.Database(fs.readFileSync(dbPath)) : new SQL.Database();
  if (!exists) {
    const candidates = [
      path.join(__dirname, schemaFile),
      path.join(__dirname, '..', 'electron', schemaFile),
      path.join(process.cwd(), 'electron', schemaFile),
    ];
    const schema = candidates.find((item) => fs.existsSync(item));
    if (schema) db.run(fs.readFileSync(schema, 'utf8'));
    fs.writeFileSync(dbPath, Buffer.from(db.export()));
  }
  return db;
}

export async function initXhsStore(): Promise<void> {
  if (dataDb && configDb) return;
  dataFile = xhsDbPath();
  configFile = xhsConfigDbPath();
  const distDir = path.dirname(require.resolve('sql.js'));
  const SQL = await initSqlJs({ locateFile: (name: string) => path.join(distDir, name) });
  dataDb = openFile(dataFile, 'xhs-data-schema.sql', SQL);
  configDb = openFile(configFile, 'xhs-config-schema.sql', SQL);
}

function getDatabase(which: StoreName): Database {
  const db = which === 'config' ? configDb : dataDb;
  if (!db) throw new Error('本地数据库尚未初始化');
  return db;
}

export function saveXhsStore(): void {
  if (dataDb && dataFile) fs.writeFileSync(dataFile, Buffer.from(dataDb.export()));
  if (configDb && configFile) fs.writeFileSync(configFile, Buffer.from(configDb.export()));
}

/** 批量写入：块内不逐条落盘，块结束后一次性保存，显著减少写盘次数。 */
export function xhsBatch<T>(fn: () => T): T {
  batchDepth += 1;
  try {
    return fn();
  } finally {
    batchDepth -= 1;
    if (batchDepth === 0) saveXhsStore();
  }
}

export function xhsAll<T = Record<string, unknown>>(sql: string, params: unknown[] = [], which: StoreName = 'data'): T[] {
  const stmt = getDatabase(which).prepare(sql);
  try {
    if (params.length) stmt.bind(params as never);
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    return rows;
  } finally {
    stmt.free();
  }
}

export function xhsGet<T = Record<string, unknown>>(sql: string, params: unknown[] = [], which: StoreName = 'data'): T | null {
  return xhsAll<T>(sql, params, which)[0] ?? null;
}

export function xhsRun(sql: string, params: unknown[] = [], which: StoreName = 'data'): void {
  getDatabase(which).run(sql, params as never);
  if (batchDepth === 0) saveXhsStore();
}

export function xhsClose(): void {
  saveXhsStore();
  dataDb?.close();
  configDb?.close();
  dataDb = null;
  configDb = null;
}
