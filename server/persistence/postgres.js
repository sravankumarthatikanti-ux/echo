import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

const {Pool}=pg;
const namedIdentifiers=new Set(['user','match']);

export function postgresSql(sql){
  let index=0,quote='',result='';
  for(let position=0;position<sql.length;position++){
    const character=sql[position];
    if(quote){
      result+=character;
      if(character===quote && sql[position+1]===quote){result+=sql[++position];continue;}
      if(character===quote)quote='';
      continue;
    }
    if(character==="'" || character==='"'){quote=character;result+=character;continue;}
    if(character==='?'){result+='$'+(++index);continue;}
    if(/[A-Za-z_]/.test(character)){
      const word=sql.slice(position).match(/^[A-Za-z_][A-Za-z_0-9]*/)[0];
      result+=namedIdentifiers.has(word.toLowerCase())?'"'+word+'"':word;
      position+=word.length-1;
      continue;
    }
    result+=character;
  }
  return result;
}

function convert(value){
  if(Buffer.isBuffer(value))return value;
  if(typeof value==='boolean')return Number(value);
  if(value instanceof Date)return value.toISOString();
  if(Array.isArray(value))return value.map(convert);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,convert(entry)]));
  return value;
}

function createAdapter(pool){
  const transaction=new AsyncLocalStorage();
  let closed=false;
  async function queryable(client,sql,values){
    const result=await client.query(postgresSql(sql),values.map(convert));
    return result;
  }
  async function standalone(sql,values){
    const active=transaction.getStore();
    if(active)return queryable(active,sql,values);
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE echo_backend');
      const result=await queryable(client,sql,values);
      await client.query('COMMIT');
      return result;
    }catch(error){
      try{await client.query('ROLLBACK');}catch{}
      throw error;
    }finally{client.release();}
  }
  function transactionApi(client){
    return {
      one:(sql,...values)=>queryable(client,sql,values).then(response=>response.rows[0]),
      all:(sql,...values)=>queryable(client,sql,values).then(response=>response.rows),
      run:(sql,...values)=>queryable(client,sql,values).then(response=>({changes:response.rowCount,lastInsertRowid:response.rows[0]?.id}))
    };
  }
  return {
    async one(sql,...values){
      const result=await standalone(sql,values);
      return result.rows[0];
    },
    async all(sql,...values){
      const result=await standalone(sql,values);
      return result.rows;
    },
    async run(sql,...values){
      const result=await standalone(sql,values);
      return {changes:result.rowCount,lastInsertRowid:result.rows[0]?.id};
    },
    async tx(work){
      if(transaction.getStore())return work(transactionApi(transaction.getStore()));
      const client=await pool.connect();
      try{
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE echo_backend');
        const result=await transaction.run(client,()=>work(transactionApi(client)));
        await client.query('COMMIT');
        return result;
      }catch(error){
        await client.query('ROLLBACK');
        throw error;
      }finally{client.release();}
    },
    async close(){
      if(closed)return;
      closed=true;
      await pool.end();
    }
  };
}

export function createPostgresAdapter({connectionString,max=10,ssl}={}){
  if(!connectionString)throw new Error('DATABASE_URL is required for PostgreSQL.');
  const pool=new Pool({
    connectionString,
    max,
    ssl:ssl??(process.env.PGSSL==='disable'?false:{rejectUnauthorized:true}),
    idleTimeoutMillis:30000,
    connectionTimeoutMillis:10000,
    application_name:'echo'
  });
  pool.on('error',error=>process.stderr.write('ECHO PostgreSQL idle client error: '+error.code+'\n'));
  return createAdapter(pool);
}

export const createPostgresAdapterForPool=createAdapter;
