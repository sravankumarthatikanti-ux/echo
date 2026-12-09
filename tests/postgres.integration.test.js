import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {migrate} from '../server/persistence/migrate.js';
import {createPostgresAdapterForPool} from '../server/persistence/postgres.js';

const connectionString=process.env.ECHO_TEST_DATABASE_URL;
const validTestTarget=(()=>{
  if(!connectionString)return false;
  try{
    const url=new URL(connectionString);
    return ['localhost','127.0.0.1','::1'].includes(url.hostname)&&/test/i.test(url.pathname);
  }catch{return false;}
})();

test('real PostgreSQL migrations, adapter queries and transaction rollback',{skip:!validTestTarget},async()=>{
  assert.ok(validTestTarget,'ECHO_TEST_DATABASE_URL must point to a localhost database with "test" in its name.');
  const schema='echo_test_'+randomUUID().replaceAll('-','');
  const admin=new pg.Pool({connectionString,max:2});
  let scoped,adapter;
  try{
    await admin.query('CREATE SCHEMA '+schema);
    scoped=new pg.Pool({connectionString,max:2,options:'-c search_path='+schema});
    await migrate(scoped);
    await scoped.end();
    scoped=new pg.Pool({connectionString,max:2,options:'-c search_path='+schema});
    adapter=createPostgresAdapterForPool(scoped);
    await adapter.run('INSERT INTO workspaces(id,demo) VALUES(?,?)','test-space',0);
    assert.deepEqual(await adapter.one('SELECT id,demo FROM workspaces WHERE id=?','test-space'),{id:'test-space',demo:0});
    await assert.rejects(adapter.tx(async()=>{
      await adapter.run('INSERT INTO workspaces(id,demo) VALUES(?,?)','rollback-space',0);
      throw new Error('rollback requested');
    }),/rollback requested/);
    assert.equal(await adapter.one('SELECT id FROM workspaces WHERE id=?','rollback-space'),undefined);
  }finally{
    if(adapter)await adapter.close();
    else if(scoped)await scoped.end();
    await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');
    await admin.end();
  }
});
