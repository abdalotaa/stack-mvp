import test from 'node:test';
import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { isAllowedRequestOrigin } from '../src/server/origins.ts';
import { canUsePrivacy } from '../src/server/privacy.ts';
const tunnel='https://f3brhjfj-4173.usw3.devtunnels.ms';
const req=(origin?:string,host='127.0.0.1:4173')=>({headers:{origin,host}}) as IncomingMessage;
test('Local y túnel explícito aceptan formularios, otros orígenes y comodines no',()=>{
 const old={...process.env};try{
  process.env.PUBLIC_ORIGIN='http://127.0.0.1:4173';process.env.PUBLIC_ORIGINS=`http://localhost:4173,${tunnel}/`;
  assert.equal(isAllowedRequestOrigin(req('http://127.0.0.1:4173')),true);
  assert.equal(isAllowedRequestOrigin(req('http://localhost:4173')),true);
  assert.equal(isAllowedRequestOrigin(req(tunnel)),true);
  for(const origin of ['https://other.devtunnels.ms',`${tunnel}.evil.example`,'null','*'])assert.equal(isAllowedRequestOrigin(req(origin)),false);
  process.env.PUBLIC_ORIGINS='*';assert.equal(isAllowedRequestOrigin(req(tunnel)),false);
 }finally{process.env=old;}
});
test('Demostración pública exige desarrollo, habilitación y origen exacto también autorizado',()=>{
 const old={...process.env},config={legal_aprobado:false,version_privacidad:'mock-local-v1',privacidad:'(ESTO ES UN MOCK) Prueba (ESTO ES UN MOCK)'};
 try{
  process.env={...process.env,NODE_ENV:'development'};process.env.STACK_ALLOW_LOCAL_PRIVACY_MOCK='true';process.env.PUBLIC_ORIGIN='http://127.0.0.1:4173';process.env.PUBLIC_ORIGINS=tunnel;process.env.STACK_DEMO_ORIGINS=tunnel;
  assert.equal(canUsePrivacy(config,req(tunnel)),true);
  assert.equal(canUsePrivacy(config,req(tunnel,new URL(tunnel).host)),true);
  assert.equal(canUsePrivacy(config,req(tunnel,'evil.example')),false);
  assert.equal(canUsePrivacy(config,req('https://other.devtunnels.ms')),false);
  assert.equal(canUsePrivacy(config,req(undefined,new URL(tunnel).host)),false);
  process.env.PUBLIC_ORIGINS='';assert.equal(canUsePrivacy(config,req(tunnel)),false);process.env.PUBLIC_ORIGINS=tunnel;
  process.env.STACK_DEMO_ORIGINS='';assert.equal(canUsePrivacy(config,req(tunnel)),false);process.env.STACK_DEMO_ORIGINS=tunnel;
  process.env.STACK_ALLOW_LOCAL_PRIVACY_MOCK='false';assert.equal(canUsePrivacy(config,req(tunnel)),false);process.env.STACK_ALLOW_LOCAL_PRIVACY_MOCK='true';
  process.env={...process.env,NODE_ENV:'production'};assert.equal(canUsePrivacy(config,req(tunnel)),false);
 }finally{process.env=old;}
});


test('Dev Tunnels reescribe localhost: se valida su dirección pública y conserva el interruptor de demostración',()=>{
 const old={...process.env},config={legal_aprobado:false,version_privacidad:'mock-local-v1',privacidad:'(ESTO ES UN MOCK) Prueba (ESTO ES UN MOCK)'};
 const forwarded={headers:{host:'localhost:4173',origin:'http://localhost:4173','x-forwarded-host':new URL(tunnel).host,'x-forwarded-proto':'https'}} as unknown as IncomingMessage;
 try{
  process.env={...process.env,NODE_ENV:'development',PUBLIC_ORIGIN:'http://127.0.0.1:4173',PUBLIC_ORIGINS:`http://localhost:4173,${tunnel}`,STACK_DEMO_ORIGINS:tunnel,STACK_ALLOW_LOCAL_PRIVACY_MOCK:'true'};
  assert.equal(isAllowedRequestOrigin(forwarded),true);assert.equal(canUsePrivacy(config,forwarded),true);
  process.env.STACK_DEMO_ORIGINS='';assert.equal(canUsePrivacy(config,forwarded),false);
  process.env.PUBLIC_ORIGINS='http://localhost:4173';assert.equal(isAllowedRequestOrigin(forwarded),false);
  process.env.PUBLIC_ORIGINS=`http://localhost:4173,${tunnel}`;
  assert.equal(isAllowedRequestOrigin({headers:{...forwarded.headers,origin:'https://evil.example'}} as IncomingMessage),false);
 }finally{process.env=old;}
});
