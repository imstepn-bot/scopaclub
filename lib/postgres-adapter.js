import {pg} from './postgres.js';
function convert(sql){
 let ignore=sql.startsWith('INSERT OR IGNORE'),replace=sql.startsWith('INSERT OR REPLACE');
 sql=sql.replace(/^INSERT OR (IGNORE|REPLACE)/,'INSERT').replace(/\b(users|sessions)\b/g,'sc_$1')
 .replace(/json_each\((\w+)\.state,'\$\.(\w+)'\)/g, "jsonb_array_elements($1.state::jsonb->'$2')")
 .replace(/json_each\(match_details.opponents\)/g,'jsonb_array_elements(match_details.opponents::jsonb)')
 .replace(/json_extract\((\w+(?:\.\w+)?),'\$\.(\w+)'\)/g,"($1->>'$2')")
 .replace(/JOIN jsonb_array_elements\(match_details.opponents::jsonb\) AS op JOIN/g,'CROSS JOIN LATERAL jsonb_array_elements(match_details.opponents::jsonb) AS op(value) JOIN')
 .replace(/\browid\b/g,'seq')
 .replace(/MAX\(0,SUM/g,'GREATEST(0,SUM')
 .replace(/\bopponentScore\b/g,'"opponentScore"')
 .replace(/\bavatarVersion\b/g,'"avatarVersion"');
 if(ignore)sql+=' ON CONFLICT DO NOTHING';
 if(replace)sql+=' ON CONFLICT(id) DO UPDATE SET sender=excluded.sender,recipient=excluded.recipient,code=excluded.code,created=excluded.created';
 let n=0;return sql.replace(/\?/g,()=>'$'+(++n))
}
const numeric=new Set(['played','wins','points','draws','count','seen','avatarVersion','rating','date','created','updated','seq','version','roomVersion']);
function rows(rs){return (rs.rows||[]).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v!==null&&numeric.has(k)?Number(v):v])))}
function statement(sql,params){return {sql:convert(sql),params}}
export const postgresDB={prepare(sql){return {bind(...params){const q=statement(sql,params);return {...q,async first(){return rows(await pg.query(q.sql,q.params))[0]||null},async all(){return {results:rows(await pg.query(q.sql,q.params))}},async run(){return {meta:{changes:(await pg.query(q.sql,q.params)).rowCount}}}}}}},async batch(stmts){const r=await pg.transaction(stmts.map(({sql,params})=>({sql,params})));return r.results.map(x=>({meta:{changes:x.rowCount},results:rows(x)}))}};
