// Test-only, separate SQLite sink with a durable idempotency key.
import {DatabaseSync} from 'node:sqlite';
export function deliver(file,item){
 const db=new DatabaseSync(file);try{
  db.exec('PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS received(delivery_key TEXT PRIMARY KEY,effect TEXT NOT NULL,payload INTEGER NOT NULL);');
  db.exec('BEGIN IMMEDIATE');try{
   const old=db.prepare('SELECT * FROM received WHERE delivery_key=?').get(item.deliveryKey);
   if(old){if(old.effect!==item.effect||old.payload!==item.payload)throw Error('sink key collision');db.exec('COMMIT');return {replayed:true};}
   db.prepare('INSERT INTO received VALUES(?,?,?)').run(item.deliveryKey,item.effect,item.payload);db.exec('COMMIT');return {replayed:false};
  }catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
 }finally{db.close();}
}
