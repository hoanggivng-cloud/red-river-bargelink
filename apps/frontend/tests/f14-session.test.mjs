import assert from 'node:assert/strict'
import { before, after, beforeEach, test } from 'node:test'
import { createServer } from 'vite'
let vite, memory, controller, api, client, access, originalFetch
const payload=(roles=['PLANNER'],permissions=['auth:session:read','auth:session:logout','research:calculate','research:plan:create'])=>({user:{id:'00000000-0000-4000-8000-000000000076',displayName:'Synthetic operator'},roles,permissions,csrfToken:'A'.repeat(43),expiresAt:new Date(Date.now()+8*3600000).toISOString(),idleExpiresAt:new Date(Date.now()+1800000).toISOString()})
const response=(data,status=200)=>new Response(status===204?null:JSON.stringify(data),{status})
before(async()=>{
 globalThis.window=Object.assign(new EventTarget(),{setTimeout,clearTimeout,localStorage:{removeItem(){}},sessionStorage:{removeItem(){}}})
 originalFetch=globalThis.fetch
 vite=await createServer({configFile:false,envDir:false,appType:'custom',server:{middlewareMode:true,hmr:false,ws:false,watch:null}})
 memory=await vite.ssrLoadModule('/src/context/authSession.ts');controller=await vite.ssrLoadModule('/src/context/authController.ts');api=await vite.ssrLoadModule('/src/api/auth.ts');client=await vite.ssrLoadModule('/src/api/client.ts');access=await vite.ssrLoadModule('/src/context/businessAccess.ts')
})
after(async()=>{globalThis.fetch=originalFetch;delete globalThis.window;await vite.close()})
beforeEach(()=>{memory.beginAuthOperation();memory.setAuthState({kind:'anonymous',session:null,csrfToken:null,busy:false,message:null})})
function authenticated(roles,permissions){const result=api.parseAuthResponse(payload(roles,permissions));return {kind:'authenticated',...result,busy:false,message:null}}
test('session response validates server roles, permissions, identity, CSRF and expiry fail closed',()=>{
 assert.equal(api.parseAuthResponse(payload()).session.kind,'authenticated')
 for(const invalid of [null,{}, {...payload(),roles:['SUPERADMIN']},{...payload(),permissions:['admin:users']},{...payload(),csrfToken:'bad'},{...payload(),expiresAt:'bad'}])assert.throws(()=>api.parseAuthResponse(invalid))
})
test('login uses real API, non-simple header and HttpOnly cookie transport without persisting credentials',async()=>{
 let call;globalThis.fetch=async(url,init)=>{call={url,init};return response(payload())}
 await controller.signIn('synthetic-user','synthetic-password')
 assert.match(call.url,/\/auth\/login$/);assert.equal(call.init.credentials,'include');assert.equal(call.init.headers['X-F14-Client'],'browser-v1');assert.equal(call.init.headers['X-CSRF-Token'],undefined)
 assert.equal(memory.getAuthSnapshot().session.kind,'authenticated');assert.equal('password' in memory.getAuthSnapshot(),false);assert.equal('token' in memory.getAuthSnapshot().session,false)
})
test('invalid credentials and throttling never create authenticated state',async()=>{
 for(const status of [400,401,403,429,500,503]){
  globalThis.fetch=async()=>response({code:status===429?'AUTH_RATE_LIMITED':'AUTH_INVALID_CREDENTIALS'},status)
  await assert.rejects(controller.signIn('synthetic-user','wrong'));assert.notEqual(memory.getAuthSnapshot().kind,'authenticated');assert.equal(memory.getAuthSnapshot().csrfToken,null)
 }
})
test('refresh restores server session instead of trusting Demo/localStorage identity',async()=>{
 const paths=[];globalThis.fetch=async(url)=>{paths.push(url);return response(url.endsWith('/capabilities')?{authentication:'session'}:payload())}
 await controller.restoreAuthentication();assert.equal(memory.getAuthSnapshot().kind,'authenticated');assert.ok(paths.some(p=>p.endsWith('/auth/session')))
})
test('disabled authentication and unavailable Backend fail closed without automatic Demo fallback',async()=>{
 globalThis.fetch=async()=>response({authentication:'none'});await controller.restoreAuthentication();assert.equal(memory.getAuthSnapshot().kind,'unavailable')
 globalThis.fetch=async()=>{throw Error('offline')};await controller.restoreAuthentication();assert.equal(memory.getAuthSnapshot().kind,'error');assert.equal(memory.getAuthSnapshot().session,null)
})
test('current-user and CSRF refresh requires one consistent session',async()=>{
 const p=payload(),paths=[];globalThis.fetch=async(url)=>{paths.push(url);return response(url.endsWith('/capabilities')?{authentication:'session'}:url.endsWith('/csrf')?{csrfToken:p.csrfToken}:p)}
 await controller.restoreAuthentication(true);assert.equal(memory.getAuthSnapshot().kind,'authenticated');assert.ok(paths.some(p=>p.endsWith('/auth/me')));assert.ok(paths.some(p=>p.endsWith('/auth/csrf')))
 globalThis.fetch=async(url)=>response(url.endsWith('/capabilities')?{authentication:'session'}:url.endsWith('/csrf')?{csrfToken:'B'.repeat(43)}:p)
 await controller.restoreAuthentication(true);assert.equal(memory.getAuthSnapshot().kind,'error')
})
test('logout submits CSRF, waits for server revocation and never announces false success',async()=>{
 memory.setAuthState(authenticated());let init
 globalThis.fetch=async(_url,input)=>{init=input;return response(null,204)}
 await controller.signOut();assert.equal(init.credentials,'include');assert.equal(init.headers['X-CSRF-Token'],'A'.repeat(43));assert.equal(memory.getAuthSnapshot().kind,'anonymous')
 memory.setAuthState(authenticated());globalThis.fetch=async()=>response({},500);await assert.rejects(controller.signOut());assert.equal(memory.getAuthSnapshot().kind,'error');assert.match(memory.getAuthSnapshot().message,/chưa xác nhận đăng xuất/)
})
test('revoked/expired 401 clears permissions and CSRF; rejected mutation is never retried',async()=>{
 memory.setAuthState(authenticated());let count=0;globalThis.fetch=async()=>{count++;return response({code:'AUTH_REQUIRED'},401)}
 await assert.rejects(client.apiPost('/research-planning/plans',{}));assert.equal(count,1);assert.equal(memory.getAuthSnapshot().kind,'expired');assert.equal(memory.getAuthSnapshot().csrfToken,null)
})
test('CSRF 403 freezes writes without automatic mutation replay',async()=>{
 memory.setAuthState(authenticated());let count=0;globalThis.fetch=async()=>{count++;return response({code:'AUTH_CSRF_INVALID'},403)}
 await assert.rejects(client.apiPost('/research-planning/plans',{}));assert.equal(count,1);assert.equal(memory.getAuthSnapshot().csrfToken,null);assert.equal(memory.hasSessionPermission('research:plan:create'),false)
})
test('all five roles require explicit permission AND capability AND business gate; ADMIN is not a bypass',()=>{
 const capabilities={kind:'ready',capabilities:{authentication:'session',catalogWrites:true,planCreate:true,researchPlanningWrite:true,eirBrowserMutations:true,eirLocalDemo:true,optimizerResearchDemo:true}}
 for(const role of ['ADMIN','PLANNER','OCR_UPLOADER','EIR_REVIEWER','VIEWER']){
  const auth=authenticated([role],role==='PLANNER'?['research:calculate','research:plan:create']:role==='OCR_UPLOADER'?['eir:upload','eir:validate']:role==='EIR_REVIEWER'?['eir:review','eir:validate']:['auth:session:read'])
  assert.equal(access.resolveBusinessAccess('researchPlanCreate','api',capabilities,auth).canWrite,role==='PLANNER')
  assert.equal(access.resolveBusinessAccess('researchCalculate','api',capabilities,auth).canWrite,role==='PLANNER')
  assert.equal(access.resolveBusinessAccess('optimizerCalculate','api',capabilities,auth).canWrite,role==='PLANNER')
  for(const action of ['catalogWrite','shipmentWrite','shipmentImport','planCreate','eirUpload','eirValidate','eirReview','eirSeed'])assert.equal(access.resolveBusinessAccess(action,'api',capabilities,auth).canWrite,false)
  assert.equal(access.resolveBusinessAccess('researchPlanCreate','api',{kind:'ready',capabilities:{...capabilities.capabilities,researchPlanningWrite:false}},auth).canWrite,false)
 }
})
test('Demo and expired client state can never grant Backend write access',()=>{
 controller.enterDemoPreview();assert.equal(memory.hasSessionPermission('research:plan:create'),false)
 const auth=authenticated();auth.session.idleExpiresAt=new Date(Date.now()-1).toISOString();assert.equal(memory.hasSessionPermission('research:plan:create',auth),false)
})
test('stale restoration cannot overwrite a later login/session decision',async()=>{
 let resolve;globalThis.fetch=async(url)=>url.endsWith('/capabilities')?new Promise(r=>{resolve=r}):response(payload())
 const pending=controller.restoreAuthentication();controller.enterDemoPreview();resolve(response({authentication:'session'}));await pending;assert.equal(memory.getAuthSnapshot().kind,'demo_preview')
})

test('client expiry clears authority without a background keep-alive',async()=>{
 const savedChannel=globalThis.BroadcastChannel, nativeTimer=globalThis.setTimeout, nativeClear=globalThis.clearTimeout
 globalThis.BroadcastChannel=undefined
 let sessions=0, expire, delay
 globalThis.setTimeout=(callback,ms)=>{expire=callback;delay=ms;return 1};globalThis.clearTimeout=()=>{}
 globalThis.fetch=async url=>{
  if(url.endsWith('/capabilities'))return response({authentication:'session'})
  sessions++;return response(payload())
 }
 const stop=controller.startAuthentication()
 try{
  await new Promise(r=>nativeTimer(r,10));assert.equal(memory.getAuthSnapshot().kind,'authenticated');assert.ok(delay>0&&delay<=1800000)
  expire();assert.equal(memory.getAuthSnapshot().kind,'expired');assert.equal(sessions,1)
 }finally{stop();globalThis.setTimeout=nativeTimer;globalThis.clearTimeout=nativeClear;globalThis.BroadcastChannel=savedChannel}
})

test('a cross-tab logout notification queued during restoration is not lost',async()=>{
 const saved=globalThis.BroadcastChannel;let channel
 globalThis.BroadcastChannel=class {constructor(){channel=this}close(){}postMessage(){}}
 let sessions=0,complete
 globalThis.fetch=async url=>{
  if(url.endsWith('/capabilities'))return response({authentication:'session'})
  sessions++;if(sessions===1)return new Promise(r=>{complete=r})
  return response({code:'AUTH_REQUIRED'},401)
 }
 const stop=controller.startAuthentication()
 try{
  await new Promise(r=>setTimeout(r,10));assert.equal(memory.getAuthSnapshot().busy,true)
  channel.onmessage({data:'session-changed'});complete(response(payload()))
  await new Promise(r=>setTimeout(r,30));assert.equal(sessions,2);assert.equal(memory.getAuthSnapshot().kind,'expired');assert.equal(memory.getAuthSnapshot().csrfToken,null)
 }finally{stop();globalThis.BroadcastChannel=saved}
})


test('activity metadata refresh never toggles permissions or replays a successful POST',async()=>{
 const saved=globalThis.BroadcastChannel;globalThis.BroadcastChannel=undefined
 let writes=0,reads=0
 globalThis.fetch=async(url)=>{
  if(url.endsWith('/capabilities'))return response({authentication:'session'})
  if(url.endsWith('/auth/session')){reads++;return response(payload())}
  writes++;return response({synthetic:true})
 }
 const stop=controller.startAuthentication()
 try{
  await new Promise(r=>setTimeout(r,10));assert.equal(memory.hasSessionPermission('research:calculate'),true)
  const states=[];const unsubscribe=memory.subscribeAuth(()=>states.push(memory.hasSessionPermission('research:calculate')))
  await client.apiPost('/research-planning/total-cost/options',{})
  await new Promise(r=>setTimeout(r,20));unsubscribe()
  assert.equal(writes,1);assert.equal(reads,2);assert.ok(states.length>0);assert.ok(states.every(Boolean))
 }finally{stop();globalThis.BroadcastChannel=saved}
})
test('D10: catalog/shipment writes need capability AND the explicitly assigned permission; ADMIN is no bypass',()=>{
 const capabilities={kind:'ready',capabilities:{authentication:'session',catalogWrites:true}}
 const catalog=authenticated(['CATALOG_EDITOR'],['auth:session:read','catalog:read','catalog:write'])
 const shipments=authenticated(['SHIPMENT_EDITOR'],['auth:session:read','catalog:read','shipment:read','shipment:write','shipment:import'])
 const admin=authenticated(['ADMIN'],['auth:session:read','auth:sessions:revoke','catalog:read','shipment:read'])
 assert.equal(catalog.kind,'authenticated');assert.equal(shipments.kind,'authenticated')
 assert.equal(access.resolveBusinessAccess('catalogWrite','api',capabilities,catalog).canWrite,true)
 assert.equal(access.resolveBusinessAccess('shipmentWrite','api',capabilities,catalog).canWrite,false)
 assert.equal(access.resolveBusinessAccess('shipmentImport','api',capabilities,catalog).canWrite,false)
 assert.equal(access.resolveBusinessAccess('shipmentWrite','api',capabilities,shipments).canWrite,true)
 assert.equal(access.resolveBusinessAccess('shipmentImport','api',capabilities,shipments).canWrite,true)
 assert.equal(access.resolveBusinessAccess('catalogWrite','api',capabilities,shipments).canWrite,false)
 for(const action of ['catalogWrite','shipmentWrite','shipmentImport'])assert.equal(access.resolveBusinessAccess(action,'api',capabilities,admin).canWrite,false)
 const closed={kind:'ready',capabilities:{authentication:'session',catalogWrites:false}}
 assert.equal(access.resolveBusinessAccess('catalogWrite','api',closed,catalog).canWrite,false)
 assert.equal(access.resolveBusinessAccess('shipmentWrite','api',{kind:'ready',capabilities:{authentication:'none',catalogWrites:true}},shipments).canWrite,false)
})
