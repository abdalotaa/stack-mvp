const clean=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function compatibleVariant(left:string,right:string,family:string):boolean {
  if(family==='MacBook') {
    const screen=(value:string)=>value.match(/\/(\d{2}(?:[.,]\d+)?)\s*["″']/)?.[1]?.replace(',','.');
    return !!screen(left)&&screen(left)===screen(right);
  }
  if(['Android','Tablets'].includes(family)) {
    const network=(value:string)=>clean(value.match(/\b(Telcel|Movistar|AT&T|Iusacell|Lusacell|Unefon|Verizon|Sprint)\b/i)?.[1]||'');
    return network(left)===network(right);
  }
  return true;
}
/** Only group identities that can be recovered confidently. Unknown descriptions stay separate. */
export function comparableModel(name:string,family:string):string {
  if(family==='iPhone') {
    const m=name.match(/\biPhone\s+(\d{1,2})(\s+(?:Pro\s+Max|Pro|Plus|Mini|Air))?\b/i);
    if(!m)return '';
    const network=name.match(/\b(Telcel|Movistar|AT&T|Iusacell|Lusacell|Unefon|Verizon|Sprint)\b/i)?.[1]||'';
    return clean(`${m[0]} ${network}`);
  }
  if(family==='MacBook') {
    const kind=name.match(/MacBook\s+(Air|Pro)/i)?.[1],chip=name.match(/\b(M[1-9](?:\s+(?:Pro|Max|Ultra))?)\b/i)?.[1],ram=name.match(/(\d+GB)\s*(?:Ram|\/)/i)?.[1];
    // Include RAM and CPU/GPU configuration; never average unlike configurations.
    const cores=name.match(/\([^)]*CPU[^)]*GPU[^)]*\)/i)?.[0]||'';
    if(kind&&chip&&ram&&cores)return clean(`MacBook ${kind} ${chip} ${ram} ${cores}`);
  }
  if(['Android','iPad','Tablets'].includes(family)) {
    const before=name.split(/\b\d+(?:[.,]\d+)?\s*(?:GB|TB)\b/i)[0];
    if(before!==name&&!/[/(]$/.test(before.trim())) {
      const model=before.replace(/^(?:Apple|Samsung|Google|Motorola|Xiaomi|Nokia|Huawei|Honor|Oppo|Vivo|OnePlus|Realme|Nothing|ZTE|TCL)\s+/i,'');
      const connectivity=name.match(/\b(?:Wi[ -]?Fi|Cellular|5G|4G|LTE)\b/gi)?.join(' ')||'';
      return clean(`${model} ${connectivity}`);
    }
  }
  return '';
}
