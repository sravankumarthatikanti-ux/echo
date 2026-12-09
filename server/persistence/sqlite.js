import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { id, passwordHash } from '../security.js';

const dir = resolve(process.env.ECHO_DATA_DIR || 'data');
mkdirSync(dir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(resolve(dir, 'echo.sqlite'));
db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
if (!db.prepare('PRAGMA table_info(claims)').all().some(column => column.name === 'assessed')) {
  db.exec('ALTER TABLE claims ADD COLUMN assessed TEXT');
}
const syncOne = (sql, ...args) => db.prepare(sql).get(...args);
const syncAll = (sql, ...args) => db.prepare(sql).all(...args);
const syncRun = (sql, ...args) => db.prepare(sql).run(...args);
syncRun("INSERT OR IGNORE INTO workspaces VALUES ('live',0)");
if (process.env.CUSTODIAN_EMAIL && process.env.CUSTODIAN_PASSWORD?.length >= 12) {
  syncRun("INSERT OR IGNORE INTO users VALUES (?,'live','Custodian','custodian',?,?)", id('USR'), process.env.CUSTODIAN_EMAIL.trim().toLowerCase(), passwordHash(process.env.CUSTODIAN_PASSWORD));
}

const transaction=new AsyncLocalStorage();
let tail=Promise.resolve();
async function acquire(){
  const prior=tail;
  let release;
  tail=new Promise(resolve=>{release=resolve;});
  await prior;
  return release;
}
async function query(action,...args){
  if(transaction.getStore())return action(...args);
  const release=await acquire();
  try{return action(...args);}finally{release();}
}
export const sqliteAdapter={
  engine:'sqlite',
  one:(sql,...values)=>query(syncOne,sql,...values),
  all:(sql,...values)=>query(syncAll,sql,...values),
  run:(sql,...values)=>query(syncRun,sql,...values),
  async tx(work){
    if(transaction.getStore())return work(sqliteAdapter);
    const release=await acquire();
    try{
      db.exec('BEGIN IMMEDIATE');
      const result=await transaction.run(sqliteAdapter,()=>work(sqliteAdapter));
      db.exec('COMMIT');
      return result;
    }catch(error){
      try{db.exec('ROLLBACK');}catch{}
      throw error;
    }finally{release();}
  },
  async close(){db.close();}
};
