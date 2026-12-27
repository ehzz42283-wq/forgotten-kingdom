const {chromium}=require('playwright');
const fs=require('node:fs');const path=require('node:path');const http=require('node:http');
const root=path.resolve(__dirname,'..');
const snapshotDir=process.env.SNAPSHOT_DIR;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp'};
const server=http.createServer((req,res)=>{const file=path.join(root,decodeURIComponent(new URL(req.url,'http://localhost').pathname));const f=fs.existsSync(file)&&fs.statSync(file).isDirectory()?path.join(file,'index.html'):file;if(!fs.existsSync(f)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);});
const seed={version:3,coins:681,gems:50,energy:100,energyAt:Date.now(),stars:0,xp:129,level:2,merged:30,board:Array.from({length:49},(_,i)=>i<20?{type:['wood','stone','flower'][i%3],level:i%5+1,id:'item-'+i}:null),completed:[1,2,3],restored:['hut','bridge','well','vegetable'],claimed:[],discovered:['wood-1','stone-1','flower-1','wood-2','wood-3'],tutorial:14,profile:{name:'ДлинноеИмяХранителяТест',town:'Зелёная долина',avatar:'ellie',wear:'forest',guideName:'Элли',guideFace:'ellie',guideWear:'forest'},buildingLevels:{hut:2,bridge:1,well:2,vegetable:1},incomeAt:Date.now(),treasury:208,incomeCarry:0,questClaims:[],dailyDay:'2026-12-27',dailyDone:[]};
const sizes=[[910,700],[1280,720],[768,1024],[390,844],[320,568],[1024,500],[1440,900]];
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--disable-gpu']});
 const results=[];
 for(const [w,h] of sizes){
  const p=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(s=>localStorage.setItem('forgotten-kingdom-v07',JSON.stringify(s)),seed);
  if(w===910){const {pack}=require('../vk-save');await p.addInitScript(raw=>{window.vkBridge={isEmbedded:()=>true,isIframe:()=>false,isWebView:()=>false,send:async(m,p)=>{if(m==='VKWebAppInit')return {result:true};if(m==='VKWebAppGetUserInfo')return{id:123};if(m==='VKWebAppStorageGet')return{keys:[{key:'fk_progress_v1',value:raw}]};if(m==='VKWebAppStorageSet'){raw=p.value;return{result:true};}throw Error(m);}};},pack(seed,'layout-test'));}
  await p.goto(url+(w===910?'?vk_app_id=54999426&vk_user_id=123':''));await p.waitForFunction(()=>window.KingdomPrototype);await p.waitForTimeout(100);
  if(snapshotDir&&(w===910||w===390||w===320))await p.screenshot({path:path.join(snapshotDir,'kingdom-'+w+'-village.png')});
  const header=await p.evaluate(()=>{const r=s=>{const e=document.querySelector(s),b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,r:b.right,b:b.bottom,sw:e.scrollWidth,cw:e.clientWidth}};return {head:r('.topbar'),stage:r('.game-stage'),nav:r('.bottom-nav'),profile:r('.profile-plaque'),res:r('.resource-row'),actions:r('.top-actions'),view:r('.village-view'),map:r('.village-map'),side:r('.home-side'),tabs:r('.district-tabs'),controls:r('.home-actions'),xp:document.getElementById('xp').textContent};});
  const issues=[];
  const overlaps=(a,b)=>a.x<b.r-1&&a.r>b.x+1&&a.y<b.b-1&&a.b>b.y+1;
  if(header.head.b>header.stage.y+1||header.stage.b>header.nav.y+1||header.nav.b>h+1)issues.push('shell overlap');
  if(overlaps(header.profile,header.res)||overlaps(header.profile,header.actions)||overlaps(header.res,header.actions))issues.push('HUD overlap');
  if(overlaps(header.map,header.side)||overlaps(header.tabs,header.side)||overlaps(header.controls,header.side)||overlaps(header.tabs,header.map)||overlaps(header.controls,header.tabs))issues.push('map/panel overlap');
  if(Math.abs(header.map.x-header.view.x)>1||Math.abs(header.map.y-header.view.y)>1||Math.abs(header.map.w-header.view.w)>1||Math.abs(header.map.h-header.view.h)>1)issues.push('map plane mismatch');
  if(header.xp!=='29')issues.push('XP display');
  for(let district=0;district<5;district++){
      await p.locator('.district-tab').nth(district).click();
   if(snapshotDir&&district===0&&(w===910||w===390))await p.screenshot({path:path.join(snapshotDir,'kingdom-'+w+'-hut.png')});
   const geom=await p.evaluate(()=>{const map=document.querySelector('.village-map').getBoundingClientRect();const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,r:r.right,b:r.bottom,w:r.width,h:r.height}};const all=[...document.querySelectorAll('.village-building')].map(e=>({id:e.dataset.buildingId,art:rect(e.querySelector('.village-building-art')),label:rect(e.querySelector('.village-building-label'))}));return {map:rect(document.querySelector('.village-map')),all};});
   if(geom.all.length!==4)issues.push('wrong plot count district '+district);
   for(const a of geom.all){if(a.label.x<geom.map.x-1||a.label.r>geom.map.r+1||a.label.y<geom.map.y-1||a.label.b>geom.map.b+1)issues.push('label outside '+a.id);for(const b of geom.all){if(a.id!==b.id&&(overlaps(a.label,b.label)||overlaps(a.label,b.art)))issues.push('label overlap '+a.id+' / '+b.id);}}
  }
  await p.locator('.district-tab').first().click();await p.locator('.village-building').first().click();await p.locator('#buildingDialog.open').waitFor();await p.locator('#buildingDialogClose').click();
  for(const name of ['workshop','buildings','orders','collection','games']){
   if(['collection','games'].includes(name)){await p.locator('#moreNav').click();await p.locator('#moreModal [data-screen="'+name+'"]').click();}else await p.locator('.bottom-nav [data-screen="'+name+'"]').click();
   await p.locator('#screen-'+name+'.active').waitFor();
   const m=await p.evaluate(name=>{const s=document.querySelector('#screen-'+name);const r=s.getBoundingClientRect();const b=document.querySelector('#board').getBoundingClientRect();const first=document.querySelector('#board .cell').getBoundingClientRect();const gen=document.querySelector('.generator-bar').getBoundingClientRect();const order=document.querySelector('.workshop-orders').getBoundingClientRect();const children=[...s.querySelectorAll('button, .screen-heading, .order-card, .collection-card, .district-list, .arcade-game-card')].filter(e=>e.getClientRects().length).map(e=>({label:e.textContent.slice(0,30),left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}));return {cw:s.clientWidth,sw:s.scrollWidth,sh:s.scrollHeight,ch:s.clientHeight,r:{x:r.x,r:r.right},outside:children.filter(c=>c.left<r.left-2||c.right>r.right+2),board:{x:b.x,y:b.y,r:b.right,b:b.bottom,w:b.width,h:b.height},cell:{w:first.width,h:first.height},gen:{x:gen.x,y:gen.y,r:gen.right,b:gen.bottom},order:{x:order.x,y:order.y,r:order.right,b:order.bottom}}},name);
   if(m.sw>m.cw+3)issues.push(name+' horizontal overflow '+m.sw+'/'+m.cw);
   if(m.outside.length)issues.push(name+' out of screen: '+JSON.stringify(m.outside.slice(0,3)));
   if(name==='workshop'){if(Math.abs(m.board.w-m.board.h)>3||Math.abs(m.cell.w-m.cell.h)>3||m.cell.w<28||overlaps(m.board,m.gen)||overlaps(m.board,m.order))issues.push('board geometry: '+JSON.stringify(m));if(snapshotDir&&(w===910||w===390||w===320))await p.screenshot({path:path.join(snapshotDir,'kingdom-'+w+'-workshop.png')});}
   if(name==='games'){await p.locator('[data-game="memory"]').click();await p.locator('#arcadeArea .arcade-grid').waitFor(); if(snapshotDir&&w===390)await p.screenshot({path:path.join(snapshotDir,'kingdom-'+w+'-games.png')});}
  }
  await p.locator('#settingsBtn').click();await p.locator('#profileModal.open').waitFor();const modal=await p.locator('#profileForm').evaluate(e=>({sw:e.scrollWidth,cw:e.clientWidth,h:e.getBoundingClientRect().height,sh:e.scrollHeight}));if(modal.sw>modal.cw+3||modal.h>h)issues.push('modal overflow '+JSON.stringify(modal));await p.locator('#profileCancel').click();
  if(errors.length)issues.push('JS: '+errors.join('; '));
  results.push({viewport:w+'x'+h,issues,header:{height:header.head.h,stage:header.stage.h,mapWidth:header.map.w,mapHeight:header.map.h}});await p.close();
 }
 console.log(JSON.stringify(results,null,2));await browser.close();server.close();if(results.some(r=>r.issues.length))process.exitCode=1;
})().catch(e=>{console.error(e);server.close();process.exit(1)});
