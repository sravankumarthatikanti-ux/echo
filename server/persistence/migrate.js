import {readdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import pg from 'pg';

export async function migrate(database){
  await database.query('CREATE TABLE IF NOT EXISTS schema_migrations(version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const directory=new URL('../migrations/',import.meta.url);
  const files=(await readdir(directory)).filter(name=>/^\d+_[a-z0-9_]+\.sql$/.test(name)).sort();
  for(const file of files){
    const version=file.slice(0,file.indexOf('_'));
    if((await database.query('SELECT version FROM schema_migrations WHERE version=$1',[version])).rows.length)continue;
    const connection=await database.connect();
    try{
      await connection.query('BEGIN');
      await connection.query(await readFile(new URL(file,directory),'utf8'));
      await connection.query('INSERT INTO schema_migrations(version) VALUES($1) ON CONFLICT DO NOTHING',[version]);
      await connection.query('COMMIT');
    }catch(error){
      await connection.query('ROLLBACK');
      throw error;
    }finally{connection.release();}
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const connectionString=process.env.DATABASE_MIGRATION_URL||process.env.DATABASE_URL;
  if(!connectionString)throw new Error('Set DATABASE_MIGRATION_URL (preferred) or DATABASE_URL to run migrations.');
  const pool=new pg.Pool({connectionString,max:2,ssl:{rejectUnauthorized:true}});
  try{await migrate(pool);process.stdout.write('PostgreSQL migrations applied.\\n');}
  finally{await pool.end();}
}
