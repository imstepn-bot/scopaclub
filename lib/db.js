import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {initializePostgres} from './postgres.js';
import {postgresDB} from './postgres-adapter.js';
export let db;
export async function initDB(){
 if(process.env.DATABASE_URL){await initializePostgres();db=postgresDB;return}
 if(process.env.RENDER==='true'&&!process.env.SQLITE_PATH)throw Error('Imposta DATABASE_URL per conservare i dati su Render.');
 const filename=process.env.SQLITE_PATH||'./data/scopaclub.sqlite';if(filename!==':memory:')mkdirSync(dirname(filename),{recursive:true});
 const raw=new DatabaseSync(filename);raw.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS sc_schema_migrations(name TEXT PRIMARY KEY)');
 raw.exec('BEGIN');try{for(const f of readdirSync(new URL('../migrations-sqlite/',import.meta.url)).sort()){
 if(!f.endsWith('.sql')||raw.prepare('SELECT 1 FROM sc_schema_migrations WHERE name=?').get(f))continue;
 raw.exec(readFileSync(new URL('../migrations-sqlite/'+f,import.meta.url),'utf8'));raw.prepare('INSERT INTO sc_schema_migrations VALUES (?)').run(f)
 }raw.exec('COMMIT')}catch(e){raw.exec('ROLLBACK');throw e}
 class Statement{
 constructor(sql,args=[]){this.sql=sql;this.args=args}
 bind(...args){return new Statement(this.sql,args)}
 async first(){return raw.prepare(this.sql).get(...this.args)||null}
 async all(){return {results:raw.prepare(this.sql).all(...this.args)}}
 runSync(){return {meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}}}
 async run(){return this.runSync()}
 }
 db={prepare:sql=>new Statement(sql),async batch(stmts){raw.exec('BEGIN');try{const results=stmts.map(s=>s.runSync());raw.exec('COMMIT');return results}catch(e){raw.exec('ROLLBACK');throw e}}}
}
