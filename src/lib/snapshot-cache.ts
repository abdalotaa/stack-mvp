/** Short-lived, session-local data reuse. Writes invalidate pending reads too. */
export function snapshotCache<T>(loader:()=>Promise<T>,ttl=10000,now=()=>Date.now()) {
  let value:T,hasValue=false,expires=0,version=0,pending:Promise<T>|undefined;
  const invalidate=()=>{version++;hasValue=false;pending=undefined;};
  async function get():Promise<T>{
    if(hasValue&&now()<expires)return value;
    if(pending)return pending;
    const generation=version;
    const request=loader().then(result=>{
      if(version!==generation)return get();
      value=result;hasValue=true;expires=now()+ttl;return result;
    }).finally(()=>{if(pending===request)pending=undefined;});
    pending=request;return request;
  }
  return {get,invalidate};
}
