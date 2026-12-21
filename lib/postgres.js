import {readdir,readFile} from 'node:fs/promises';
let pool;
export const pg={
 async query(sql,params){return pool.query(sql,params)},
 async transaction(stmts){const client=await pool.connect();try{await client.query('BEGIN');const results=[];for(const s of stmts)results.push(await client.query(s.sql,s.params));await client.query('COMMIT');return {results}}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}
};
export async function initializePostgres(){
 const {default:driver}=await import('pg');
 pool=new driver.Pool({connectionString:process.env.DATABASE_URL,max:8,idleTimeoutMillis:30000,connectionTimeoutMillis:10000});
 const c=await pool.connect();
 try{
 await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(52933412)');
 await c.query('CREATE TABLE IF NOT EXISTS sc_schema_migrations (name text PRIMARY KEY)');
 for(const f of (await readdir(new URL('../migrations/',import.meta.url))).sort()){
 if(!f.endsWith('.sql'))continue;
 if((await c.query('SELECT 1 FROM sc_schema_migrations WHERE name=$1',[f])).rowCount)continue;
 await c.query(await readFile(new URL('../migrations/'+f,import.meta.url),'utf8'));
 await c.query('INSERT INTO sc_schema_migrations VALUES ($1)',[f]);
 }
 await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
