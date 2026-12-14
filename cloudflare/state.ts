// Persistent state adapter. Callers must validate and authorize state changes.
interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{meta: {changes: number}}>;
}
export interface StateDB { prepare(sql: string): Statement }
export interface Snapshot<T> { revision: number; state: T }
export async function readState<T>(db: StateDB): Promise<Snapshot<T> | null> {
  const row = await db.prepare("SELECT revision, payload FROM app_state WHERE id = 1").first<{revision:number; payload:string}>();
  return row ? {revision:row.revision,state:JSON.parse(row.payload) as T} : null;
}
export async function initializeState<T>(db: StateDB, state:T): Promise<boolean> {
  const result = await db.prepare("INSERT OR IGNORE INTO app_state (id, revision, payload) VALUES (1, 0, ?)").bind(JSON.stringify(state)).run();
  return result.meta.changes === 1;
}
export async function saveState<T>(db:StateDB, snapshot:Snapshot<T>):Promise<boolean> {
  const result = await db.prepare("UPDATE app_state SET payload = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = 1 AND revision = ?").bind(JSON.stringify(snapshot.state),snapshot.revision).run();
  return result.meta.changes === 1;
}
