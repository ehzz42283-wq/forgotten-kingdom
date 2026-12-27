/* VK per-account storage for Forgotten Kingdom. The ordinary browser save remains separate. */
(function(root){
  'use strict';
  const KEY='fk_progress_v1', MAX_BYTES=4096, TYPES=['wood','stone','flower'];
  const valid=s=>s&&s.version===3&&Array.isArray(s.board)&&s.board.length===49&&s.board.every(x=>x===null||(x&&TYPES.includes(x.type)&&Number.isInteger(x.level)&&x.level>=1&&x.level<=10))&&['completed','restored','claimed','discovered'].every(k=>Array.isArray(s[k]))&&['coins','gems','energy','xp','level','merged','stars'].every(k=>Number.isFinite(s[k])&&s[k]>=0)&&(!s.profile||(typeof s.profile.name==='string'&&typeof s.profile.town==='string'));
  const id=()=>globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const copy=s=>JSON.parse(JSON.stringify(s));
  // Item IDs are transient UI/drag identifiers. Packing only type and level keeps even a full board small.
  function pack(s,rev){if(!valid(s))throw Error('invalid game state');const data={...s,board:s.board.map(x=>x?1+TYPES.indexOf(x.type)*10+x.level-1:0)};const json=JSON.stringify({v:1,rev,at:Date.now(),data});const bytes=new TextEncoder().encode(json);const raw='b1:'+btoa(String.fromCharCode(...bytes));if(raw.length>MAX_BYTES)throw Error('save too large');return raw;}
  function unpack(raw){if(raw==='')return null;const json=raw.startsWith('b1:')?new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(raw.slice(3)),c=>c.charCodeAt(0))):raw;const p=JSON.parse(json);if(p.v!==1||typeof p.rev!=='string'||!Number.isFinite(p.at)||!p.data||!Array.isArray(p.data.board)||p.data.board.length!==49||!p.data.board.every(n=>Number.isInteger(n)&&n>=0&&n<=30))throw Error('invalid cloud save');const s={...p.data,board:p.data.board.map(n=>n?{type:TYPES[Math.floor((n-1)/10)],level:(n-1)%10+1,id:id()}:null)};if(!valid(s))throw Error('invalid cloud state');return {rev:p.rev,at:p.at,data:s};}
  function comparable(s){const {board,incomeAt,incomeCarry,energyAt,...rest}=s;return JSON.stringify({...rest,board:board.map(x=>x?[x.type,x.level]:null),energyAt:s.energy<100?energyAt:null});}
  function create({send,storage,userId,onStatus=()=>{},delay=1500}){
    const cacheKey='forgotten-kingdom-v07-vk-'+userId, backupKey=cacheKey+'-conflict';
    let rev=null, pending=null, timer=null, running=false, blocked=false, ready=false, last='';
    function status(message){onStatus(message);}
    function local(){try{const p=JSON.parse(storage.getItem(cacheKey)||'null');return p?.v===1&&valid(p.data)&&typeof p.pending==='boolean'&&(p.rev===null||typeof p.rev==='string')?p:null;}catch{return null;}}
    function persist(data,isPending){try{storage.setItem(cacheKey,JSON.stringify({v:1,rev,pending:isPending,at:Date.now(),data}));return true;}catch{return false;}}
    function backup(record){if(!record)return;try{storage.setItem(backupKey,JSON.stringify(record));}catch{}}
    async function read(){const result=await send('VKWebAppStorageGet',{keys:[KEY]});const found=result?.keys?.find(x=>x.key===KEY);if(!found||typeof found.value!=='string')throw Error('unexpected VK storage response');return unpack(found.value);}
    async function start({newState,legacy,choose}){
      const cached=local();let remote;
      try{remote=await read();}catch(e){if(!cached)throw e;rev=cached.rev;blocked=true;pending=cached.pending?copy(cached.data):null;last=comparable(cached.data);status('ВК недоступен · сохранение на устройстве');return copy(cached.data);}
      let data, needsWrite=false;rev=remote?.rev??null;
      if(remote){
        if(cached?.pending&&cached.rev===rev){data=cached.data;needsWrite=true;}
        else if(cached?.pending&&cached.rev!==rev){backup(cached);const decision=await choose('Найдены разные сохранения','На этом устройстве есть несинхронизированный прогресс, а в VK — другая версия. Выбери, какую оставить. Вторая копия сохранится на устройстве.',[['cloud','Сохранение VK'],['local','Прогресс на устройстве']]);if(decision==='local'){backup({v:1,rev:remote.rev,pending:false,data:remote.data});data=cached.data;needsWrite=true;}else data=remote.data;}
        else data=remote.data;
      }else if(cached){data=cached.data;needsWrite=true;}
      else if(legacy&&valid(legacy)){const decision=await choose('Перенести сохранение?','В этом браузере уже есть поселение. Перенести его в текущий аккаунт ВКонтакте или начать новое?',[['local','Перенести прогресс'],['new','Начать новое']]);data=decision==='local'?legacy:newState;needsWrite=true;}
      else{data=newState;needsWrite=true;}
      ready=true;last=comparable(data);persist(data,needsWrite);if(needsWrite){pending=copy(data);status('VK · ожидает сохранения');schedule();}else status('✓ Сохранено в VK');return copy(data);
    }
    function schedule(){if(!ready||blocked||running||timer||!pending)return;timer=setTimeout(()=>{timer=null;void flush();},delay);}
    // Serial writes + revision check: do not silently overwrite progress saved from another device.
    async function flush(){if(timer){clearTimeout(timer);timer=null;}if(!ready||blocked||running||!pending)return false;running=true;const snapshot=pending;let retry=false;
      try{const current=await read();if((current?.rev??null)!==rev){blocked=true;status('Разные сохранения · перезапусти игру');return false;}const next=id();const raw=pack(snapshot,next);status('Сохранение в VK…');const result=await send('VKWebAppStorageSet',{key:KEY,value:raw});if(result?.result!==true)throw Error('VK save not confirmed');const verified=await read();if(verified?.rev!==next){blocked=true;status('Разные сохранения · перезапусти игру');return false;}rev=next;if(pending===snapshot)pending=null;persist(pending||snapshot,!!pending);status(pending?'VK · ожидает сохранения':'✓ Сохранено в VK');return true;}
      catch(e){retry=true;status('ВК недоступен · копия на устройстве');return false;}
      finally{running=false;if(pending&&!blocked){if(retry)timer=setTimeout(()=>{timer=null;void flush();},30000);else schedule();}}
    }
    function save(s){if(!valid(s))return;const next=comparable(s);if(next===last)return;last=next;pending=copy(s);const ok=persist(pending,true);if(blocked)status(ok?'Прогресс на устройстве · перезапусти игру':'Прогресс не сохранён · перезапусти игру');else {status('VK · ожидает сохранения');schedule();}}
    return {start,save,flush,local};
  }
  const api={create,pack,unpack,valid};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.KingdomCloud=api;
})(typeof window!=='undefined'?window:globalThis);
