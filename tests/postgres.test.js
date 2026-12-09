import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createPostgresAdapterForPool,postgresSql} from '../server/persistence/postgres.js';
import {databaseConfiguration} from '../server/persistence/index.js';

test('PostgreSQL adapter translates SQLite placeholders without changing quoted question marks',()=>{
  assert.equal(postgresSql("SELECT * FROM sessions WHERE token=? AND expires>?"),'SELECT * FROM sessions WHERE token=$1 AND expires>$2');
  assert.equal(postgresSql('SELECT \'?\' AS marker, "user" FROM x WHERE id=?'), 'SELECT \'?\' AS marker, "user" FROM x WHERE id=$1');
  assert.equal(postgresSql("SELECT * FROM claims WHERE match=? AND note='don''t ?'"), 'SELECT * FROM claims WHERE "match"=$1 AND note=\'don\'\'t ?\'');
});

test('PostgreSQL adapter returns SQLite-compatible rows and runs transactions on one client',async()=>{
  const calls=[];
  const pool={async connect(){return {
    async query(sql,values){calls.push([sql,values]);return {rows:sql.startsWith('SELECT one')?[{id:'r'}]:[],rowCount:sql.startsWith('UPDATE')?2:sql==='SELECT one'?1:0};},
    release(){calls.push(['RELEASE',[]]);}
  };},async end(){}};
  const db=createPostgresAdapterForPool(pool);
  assert.deepEqual(await db.one('SELECT one WHERE id=?','r'),{id:'r'});
  assert.deepEqual(await db.run('UPDATE x SET v=?',4),{changes:2,lastInsertRowid:undefined});
  assert.equal(await db.tx(async tx=>{await tx.run('UPDATE x SET v=?',5);return 7;}),7);
  assert.deepEqual(calls.slice(10).map(([sql])=>sql),['BEGIN','SET LOCAL ROLE echo_backend','UPDATE x SET v=$1','COMMIT','RELEASE']);
  assert.deepEqual(calls[12][1],[5]);
  await assert.rejects(db.tx(async tx=>{await tx.one('SELECT one');throw new Error('rollback');}),/rollback/);
  assert.deepEqual(calls.slice(-5).map(([sql])=>sql),['BEGIN','SET LOCAL ROLE echo_backend','SELECT one','ROLLBACK','RELEASE']);
});

test('global application adapter queries share the active PostgreSQL transaction connection',async()=>{
  const calls=[];
  const pool={async connect(){return {async query(sql){calls.push(['client',sql]);return {rows:[],rowCount:1};},release(){calls.push(['client','RELEASE']);}};},async end(){}};
  const db=createPostgresAdapterForPool(pool);
  await db.tx(async()=>{await db.run('INSERT INTO x VALUES(?)',1);});
  assert.deepEqual(calls,[['client','BEGIN'],['client','SET LOCAL ROLE echo_backend'],['client','INSERT INTO x VALUES($1)'],['client','COMMIT'],['client','RELEASE']]);
});

test('Database selection keeps SQLite as the default and validates PostgreSQL URLs',()=>{
  assert.deepEqual(databaseConfiguration({}),{engine:'sqlite'});
  assert.deepEqual(databaseConfiguration({DATABASE_URL:'postgresql://echo@localhost/echo'}),{engine:'postgres',connectionString:'postgresql://echo@localhost/echo'});
  assert.throws(()=>databaseConfiguration({NODE_ENV:'production'}),/requires DATABASE_ENGINE=postgres and DATABASE_URL/);
  assert.throws(()=>databaseConfiguration({DATABASE_ENGINE:'postgres'}),/DATABASE_URL is required/);
  assert.throws(()=>databaseConfiguration({DATABASE_ENGINE:'sqlite',NODE_ENV:'production'}),/requires DATABASE_ENGINE=postgres/);
  assert.throws(()=>databaseConfiguration({DATABASE_URL:'https://example.test'}),/must use PostgreSQL/);
});

test('initial migration preserves every application table and enables default-deny RLS',async()=>{
  const sql=await readFile(new URL('../server/migrations/0001_initial.sql',import.meta.url),'utf8');
  const sqlite=await readFile(new URL('../server/schema.sql',import.meta.url),'utf8');
  const expected=[...sqlite.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(match=>match[1]).sort();
  const actual=[...sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(match=>match[1]).filter(table=>table!=='schema_migrations').sort();
  assert.deepEqual(actual,expected);
  for(const table of expected)assert.match(sql,new RegExp('ALTER TABLE '+table+' ENABLE ROW LEVEL SECURITY'));
  assert.match(sql,/CREATE INDEX IF NOT EXISTS report_space/);
  assert.match(sql,/CREATE INDEX IF NOT EXISTS event_space/);
  const policy=await readFile(new URL('../server/migrations/0002_backend_role.sql',import.meta.url),'utf8');
  for(const table of expected)assert.match(policy,new RegExp('CREATE POLICY echo_backend_access ON '+table));
  assert.match(policy,/CREATE ROLE echo_backend NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS/);
  assert.match(policy,/REVOKE ALL ON[\s\S]*FROM PUBLIC/);
  assert.match(policy,/REVOKE ALL ON[\s\S]*FROM anon/);
  assert.match(policy,/REVOKE ALL ON[\s\S]*FROM authenticated/);
});
