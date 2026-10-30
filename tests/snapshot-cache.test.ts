import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotCache} from '../src/lib/snapshot-cache.ts';

test('Abrir o cerrar pantallas reutiliza la lectura dentro del plazo y renueva al caducar',async()=>{
  let calls=0,time=0;const cache=snapshotCache(async()=>({version:++calls}),100,()=>time);
  assert.deepEqual(await cache.get(),{version:1});assert.deepEqual(await cache.get(),{version:1});assert.equal(calls,1);
  time=101;assert.deepEqual(await cache.get(),{version:2});
});
test('Lecturas simultáneas comparten la misma solicitud y guardar invalida lo anterior',async()=>{
  let calls=0;const cache=snapshotCache(async()=>++calls);
  assert.deepEqual(await Promise.all([cache.get(),cache.get(),cache.get()]),[1,1,1]);
  cache.invalidate();assert.equal(await cache.get(),2);
});
test('Una lectura anterior a un guardado no vuelve a introducir datos obsoletos',async()=>{
  const pending:Array<(n:number)=>void>=[];const cache=snapshotCache(()=>new Promise<number>(resolve=>pending.push(resolve)));
  const old=cache.get();cache.invalidate();const fresh=cache.get();pending[0](1);pending[1](2);
  assert.equal(await old,2);assert.equal(await fresh,2);assert.equal(await cache.get(),2);
});
test('Un fallo no queda guardado y la siguiente lectura reintenta',async()=>{
  let calls=0;const cache=snapshotCache(async()=>{if(++calls===1)throw new Error('Connection');return 2;});
  await assert.rejects(cache.get(),/Connection/);assert.equal(await cache.get(),2);
});
