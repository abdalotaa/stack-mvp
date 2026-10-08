import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import handler from '../src/server/api.ts';
const listen=(server: http.Server)=>new Promise<string>(resolve=>server.listen(0,'127.0.0.1',()=>resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
test('El adaptador API bloquea archivos privados y operaciones sin conexión',async()=>{
  const server=http.createServer(handler),base=await listen(server);
  try{
    const config=await (await fetch(base+'/api/config')).json();assert.equal(config.mode,'local');assert.equal(config.config.whatsapp,'525646746029');
    for(const name of ['/.env','/server.js','/docs/ARRANQUE_MVP.md','/supabase/migrations/20261006_mvp_stack.sql'])assert.equal((await fetch(base+name)).status,404);
    assert.equal((await fetch(base+'/')).status,404);
    assert.equal((await fetch(base+'/api/citas',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,503);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
