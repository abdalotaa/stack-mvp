import crypto from 'node:crypto';
export function signRequestAccess(id:string,secret:string,now=Date.now()) {
  const until=Math.floor((now+30*86400000)/1000);
  return `${until}.${crypto.createHmac('sha256',secret).update(`seguimiento:${id}:${until}`).digest('hex')}`;
}
export function verifyRequestAccess(id:string,token:unknown,secret:string,now=Date.now()) {
  if(typeof token!=='string'||!/^\d{10}\.[a-f0-9]{64}$/.test(token))return false;
  const [until,signature]=token.split('.');
  if(Number(until)*1000<=now)return false;
  const expected=crypto.createHmac('sha256',secret).update(`seguimiento:${id}:${until}`).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(signature),Buffer.from(expected));
}
