import type { IncomingMessage } from 'node:http';

/** Exact origins only: no credentials, paths or wildcard host matching. */
export function originList(value:string|undefined):string[]{
  return (value||'').split(',').flatMap(entry=>{
    try{const url=new URL(entry.trim());return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash?[url.origin]:[];}catch{return [];}
  });
}
export function allowedOrigins(req:IncomingMessage):string[]{
  if(process.env.PUBLIC_ORIGINS?.trim()||process.env.PUBLIC_ORIGIN?.trim())return originList([process.env.PUBLIC_ORIGIN,process.env.PUBLIC_ORIGINS].filter(Boolean).join(','));
  return originList(`http://${req.headers.host||''}`);
}
/** Dev Tunnels rewrites Origin and Host to loopback, preserving its public host here. */
export function requestOrigin(req:IncomingMessage):string|undefined{
  const origin=req.headers.origin,host=req.headers.host,forwarded=req.headers['x-forwarded-host'];
  if(process.env.NODE_ENV==='development'&&origin&&host&&typeof forwarded==='string'&&req.headers['x-forwarded-proto']==='https'){
    const local=originList(`http://${host}`)[0];
    if(local&&origin===local&&['localhost','127.0.0.1','[::1]'].includes(new URL(local).hostname)){
      const tunnel=originList(`https://${forwarded}`)[0];
      if(tunnel&&new URL(tunnel).hostname.endsWith('.devtunnels.ms'))return tunnel;
    }
  }
  return origin;
}
export function isAllowedRequestOrigin(req:IncomingMessage):boolean{
  const origin=requestOrigin(req);
  return !origin||allowedOrigins(req).includes(origin);
}
