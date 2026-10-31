import type { DataRecord } from '../types/runtime.ts';
import { customerModelName } from './price-catalog.ts';
import { comparableModel } from './reference-matching.ts';

const memory=(value:unknown)=>String(value||'').replace(/(\d)\s*(GB|TB)\b/gi,'$1 $2').toUpperCase().trim();
export function customerEquipmentView(row:DataRecord){
  const raw=String(row.modelo||''),computer=['MacBook','Computadoras'].includes(row.familia);
  let model=customerModelName(row);
  if(row.familia==='MacBook'){
    const kind=raw.match(/MacBook\s+(Air|Pro)/i)?.[0],chip=raw.match(/\bM[1-9](?:\s+(?:Pro|Max|Ultra))?\b/i)?.[0];
    if(kind&&chip)model=`${kind} ${chip}`;
    else model=model.split('/')[0].replace(/\s+\d{1,2},\d+\b/,'').trim();
  }else if(row.familia!=='iPhone'){
    model=model.split('/')[0].split(/\b\d+(?:[.,]\d+)?\s*(?:GB|TB)\b/i)[0].replace(/[,\s-]+$/,'').trim();
  }
  const capacity=memory(row.capacidad||raw.match(/(\d+(?:[.,]\d+)?\s*(?:GB|TB))\s*(?:SSD|HDD)/i)?.[1]);
  const ram=computer?memory(row.ram||raw.match(/(\d+\s*GB)\s*(?:RAM|\/)/i)?.[1]):'';
  const label=[model,capacity,ram?`${ram} RAM`:''].filter(Boolean).join(' · ');
  // Keep the source identity for calculations; only the visible description is shortened.
  const identity=comparableModel(raw,row.familia)||model;
  const screen=row.familia==='MacBook'?raw.match(/\/(\d{2}(?:[.,]\d+)?)\s*["″']/)?.[1]||'':'';
  return {model,capacity,ram,label,key:[row.familia,identity,screen,capacity,ram].join('|')};
}
export function distinctCustomerEquipment(rows:DataRecord[]):DataRecord[]{
  return [...new Map(rows.map(row=>[customerEquipmentView(row).key,row])).values()];
}
