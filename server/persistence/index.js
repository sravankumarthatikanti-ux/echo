import {createPostgresAdapter} from './postgres.js';

export function databaseConfiguration(environment=process.env){
  const engine=environment.DATABASE_ENGINE?.trim().toLowerCase();
  const url=environment.DATABASE_URL?.trim();
  if(engine && !['sqlite','postgres'].includes(engine))throw new Error('DATABASE_ENGINE must be sqlite or postgres.');
  if(engine==='postgres' || (!engine&&url)){
    if(!url)throw new Error('DATABASE_URL is required when DATABASE_ENGINE=postgres.');
    let parsed;
    try{parsed=new URL(url);}catch{throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');}
    if(!['postgres:','postgresql:'].includes(parsed.protocol))throw new Error('DATABASE_URL must use PostgreSQL.');
    return {engine:'postgres',connectionString:url};
  }
  if((engine==='sqlite'||(!engine&&!url))&&environment.NODE_ENV!=='production')return {engine:'sqlite'};
  throw new Error('Production requires DATABASE_ENGINE=postgres and DATABASE_URL.');
}

async function selectDatabase(){
  const config=databaseConfiguration();
  if(config.engine==='sqlite')return (await import('./sqlite.js')).sqliteAdapter;
  const adapter=createPostgresAdapter({connectionString:config.connectionString});
  await adapter.run("INSERT INTO workspaces(id,demo) VALUES('live',0) ON CONFLICT(id) DO NOTHING");
  if(process.env.CUSTODIAN_EMAIL&&process.env.CUSTODIAN_PASSWORD?.length>=12){
    const {id,passwordHash}=await import('../security.js');
    await adapter.run("INSERT INTO users(id,space,name,role,email,password) VALUES(?,'live','Custodian','custodian',?,?) ON CONFLICT(email) DO NOTHING",id('USR'),process.env.CUSTODIAN_EMAIL.trim().toLowerCase(),passwordHash(process.env.CUSTODIAN_PASSWORD));
  }
  return adapter;
}

const selected=await selectDatabase();
export const engine=selected.engine;
export const one=selected.one;
export const all=selected.all;
export const run=selected.run;
export const tx=selected.tx;
export const close=selected.close;
