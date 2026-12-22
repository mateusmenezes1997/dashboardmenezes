import { validTask } from '../lib/coaching.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ROLES = new Set(['gestor','trainee','consultor']);
const COOKIE = 'gm_session';
const TTL = 43200;
const MAX_BYTES = 1850000;
const MANUAL_ID = 'mateus-manual-2026-11';

function configured(env) {
  return !!(env.DB && env.SESSION_SECRET && env.PASSWORD_GESTOR && env.PASSWORD_TRAINEE && env.PASSWORD_CONSULTOR);
}
function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {status, headers:{
    'content-type':'application/json; charset=utf-8',
    'cache-control':'no-store',
    'x-content-type-options':'nosniff', ...headers
  }});
}

const WHATSAPP_GRAPH_VERSION='v27.0';
const WHATSAPP_STOP_WORDS=['SAIR','PARAR','STOP','CANCELAR','REMOVER','NAO QUERO','NAO TENHO INTERESSE'];
function whatsappConfig(env){
  const missing=[];
  ['WHATSAPP_ACCESS_TOKEN','WHATSAPP_PHONE_NUMBER_ID','WHATSAPP_VERIFY_TOKEN','WHATSAPP_APP_SECRET','WHATSAPP_DEFAULT_TEMPLATE'].forEach(k=>{if(!env[k])missing.push(k)});
  return {
    configured:missing.length===0,
    missing,
    template:String(env.WHATSAPP_DEFAULT_TEMPLATE||''),
    language:String(env.WHATSAPP_DEFAULT_TEMPLATE_LANG||'pt_BR'),
    batch:Math.max(1,Math.min(10,Number(env.WHATSAPP_AUTOMATION_BATCH)||5))
  };
}
function normalizeWhatsAppPhone(value){
  let d=String(value||'').replace(/\D/g,'');
  if(d.startsWith('00'))d=d.slice(2);
  if((d.length===10||d.length===11)&&!d.startsWith('55'))d='55'+d;
  return /^\d{12,15}$/.test(d)?d:'';
}
function normalizeWhatsAppText(value){
  return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
}
function isWhatsAppOptOut(value){
  const t=normalizeWhatsAppText(value);
  return WHATSAPP_STOP_WORDS.some(w=>t===w||t.startsWith(w+' '));
}
function isoDateBrazil(){
  try{return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
  catch{return new Date().toISOString().slice(0,10)}
}
function hex(bytes){return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('')}
async function verifyWhatsAppSignature(raw,signature,env){
  if(!env.WHATSAPP_APP_SECRET||!signature||!signature.startsWith('sha256='))return false;
  const key=await crypto.subtle.importKey('raw',encoder.encode(env.WHATSAPP_APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const expected='sha256='+hex(await crypto.subtle.sign('HMAC',key,encoder.encode(raw)));
  if(expected.length!==signature.length)return false;
  let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^signature.charCodeAt(i);
  return diff===0;
}
async function sendWhatsAppTemplate(env,to,templateName){
  const cfg=whatsappConfig(env);
  if(!cfg.configured)throw new HttpError(503,'WhatsApp oficial ainda não está configurado');
  const phone=normalizeWhatsAppPhone(to);
  if(!phone)throw new HttpError(400,'Telefone inválido para WhatsApp');
  const name=String(templateName||cfg.template).trim();
  if(!name)throw new HttpError(503,'Template do WhatsApp não configurado');
  const res=await fetch('https://graph.facebook.com/'+WHATSAPP_GRAPH_VERSION+'/'+encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)+'/messages',{
    method:'POST',
    headers:{'Authorization':'Bearer '+env.WHATSAPP_ACCESS_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:phone,type:'template',template:{name,language:{code:cfg.language}}})
  });
  let body={};try{body=await res.json()}catch{}
  if(!res.ok){
    const msg=body?.error?.message||('Falha ao enviar mensagem no WhatsApp ('+res.status+')');
    throw new HttpError(res.status===429?429:502,msg);
  }
  return {id:String(body?.messages?.[0]?.id||''),to:phone};
}
async function mutatePersonalData(env,mutator){
  for(let attempt=0;attempt<4;attempt++){
    const doc=await readDoc(env,'personal-me');
    const base=doc?.data||{sales:[],clients:[],settings:{monthlySalesTarget:5000000,monthlyCommissionTarget:0}};
    const next=structuredClone(base);
    const result=await mutator(next);
    if(result===false)return {changed:false,data:base,revision:doc?.revision||0};
    const cleaned=cleanPersonalData(next);
    if(await writeDoc(env,'personal-me',{data:cleaned},doc?doc.revision:null))return {changed:true,data:cleaned,revision:(doc?.revision||0)+1,result};
  }
  throw new HttpError(409,'O Pipeline mudou durante a automação. Tente novamente.');
}
function whatsAppHistory(client,text,type='whatsapp'){
  const history=Array.isArray(client.history)?client.history:[];
  client.history=[{date:new Date().toISOString(),text:String(text||'').slice(0,500),type},...history].slice(0,60);
}
async function markWhatsAppSendResult(env,clientId,result,error){
  return mutatePersonalData(env,data=>{
    const c=(data.clients||[]).find(x=>x.id===clientId);if(!c)return false;
    c.waAttempts=Math.max(0,Number(c.waAttempts)||0)+1;
    c.updatedAt=new Date().toISOString();
    if(error){
      c.waStatus='error';c.waLastError=String(error.message||error).slice(0,500);
      whatsAppHistory(c,'WhatsApp automático: falha no envio · '+c.waLastError,'whatsapp-error');
    }else{
      c.waStatus='sent';c.waLastError='';c.waLastOutboundAt=new Date().toISOString();c.waLastMessageId=String(result?.id||'');
      if(String(c.stage||'new')==='new'){c.stage='contact';c.status='Em acompanhamento';c.probability=Math.max(Number(c.probability)||0,20);c.stageEnteredAt=new Date().toISOString()}
      c.lastContact=isoDateBrazil();
      whatsAppHistory(c,'Mensagem enviada pela API oficial do WhatsApp'+(c.stage==='contact'?' · Contato feito':''),'whatsapp-sent');
    }
    return true;
  });
}
async function sendWhatsAppForClient(env,clientId){
  const doc=await readDoc(env,'personal-me');
  const c=doc?.data?.clients?.find(x=>x.id===clientId);
  if(!c)throw new HttpError(404,'Lead não encontrado');
  if(!c.waOptIn||c.waOptOutAt)throw new HttpError(400,'Este lead não possui autorização ativa para contato automático no WhatsApp');
  if(!normalizeWhatsAppPhone(c.phone))throw new HttpError(400,'Informe um WhatsApp válido para este lead');
  try{
    const result=await sendWhatsAppTemplate(env,c.phone);
    await markWhatsAppSendResult(env,clientId,result,null);
    return {ok:true,messageId:result.id};
  }catch(error){
    await markWhatsAppSendResult(env,clientId,null,error).catch(()=>{});
    throw error;
  }
}
async function runWhatsAppAutomation(env){
  const cfg=whatsappConfig(env);
  if(!cfg.configured)return {ok:false,configured:false,sent:0,reason:'missing-config'};
  const doc=await readDoc(env,'personal-me');
  const clients=doc?.data?.clients||[];
  const queue=clients.filter(c=>
    c&&c.waOptIn===true&&c.waAutomation===true&&!c.waOptOutAt&&
    String(c.stage||'new')==='new'&&!(Number(c.waAttempts)>0)&&
    !c.waLastOutboundAt&&normalizeWhatsAppPhone(c.phone)
  ).slice(0,cfg.batch);
  let sent=0,failed=0;
  for(const c of queue){
    try{await sendWhatsAppForClient(env,c.id);sent++}
    catch(error){failed++;console.error('WhatsApp automation send failed',c.id,error?.message||error)}
  }
  return {ok:true,configured:true,queued:queue.length,sent,failed};
}
async function routeWhatsAppStatus(req,env){
  const user=await session(req,env);
  if(!user)return json(401,{error:'Faça login para continuar'});
  if(user.role!=='gestor')return json(403,{error:'Área exclusiva do gestor'});
  if(req.method!=='GET')return json(405,{error:'Método não permitido'});
  const cfg=whatsappConfig(env),doc=await readDoc(env,'personal-me'),clients=doc?.data?.clients||[];
  return json(200,{
    configured:cfg.configured,missing:cfg.missing,template:cfg.template,language:cfg.language,batch:cfg.batch,
    counts:{
      authorized:clients.filter(c=>c.waOptIn&&!c.waOptOutAt).length,
      automatic:clients.filter(c=>c.waOptIn&&c.waAutomation&&!c.waOptOutAt).length,
      queued:clients.filter(c=>c.waOptIn&&c.waAutomation&&!c.waOptOutAt&&String(c.stage||'new')==='new'&&!(Number(c.waAttempts)>0)&&!c.waLastOutboundAt&&normalizeWhatsAppPhone(c.phone)).length,
      sent:clients.filter(c=>c.waLastOutboundAt).length,
      replied:clients.filter(c=>c.waLastInboundAt).length,
      optedOut:clients.filter(c=>c.waOptOutAt).length
    }
  });
}
async function routeWhatsAppSend(req,env){
  const user=await session(req,env);
  if(!user)return json(401,{error:'Faça login para continuar'});
  if(user.role!=='gestor')return json(403,{error:'Área exclusiva do gestor'});
  if(req.method!=='POST')return json(405,{error:'Método não permitido'});
  const body=await parse(req),clientId=String(body?.clientId||'');
  if(!clientId||clientId.length>200)return json(400,{error:'Lead inválido'});
  const result=await sendWhatsAppForClient(env,clientId);
  return json(200,result);
}
async function routeWhatsAppRun(req,env){
  const user=await session(req,env);
  if(!user)return json(401,{error:'Faça login para continuar'});
  if(user.role!=='gestor')return json(403,{error:'Área exclusiva do gestor'});
  if(req.method!=='POST')return json(405,{error:'Método não permitido'});
  return json(200,await runWhatsAppAutomation(env));
}
async function routeWhatsAppWebhook(req,env,url){
  if(req.method==='GET'){
    const mode=url.searchParams.get('hub.mode'),token=url.searchParams.get('hub.verify_token'),challenge=url.searchParams.get('hub.challenge')||'';
    if(mode==='subscribe'&&token&&token===String(env.WHATSAPP_VERIFY_TOKEN||''))return new Response(challenge,{status:200,headers:{'content-type':'text/plain; charset=utf-8'}});
    return json(403,{error:'Verificação do webhook recusada'});
  }
  if(req.method!=='POST')return json(405,{error:'Método não permitido'});
  const raw=await req.text();
  if(!(await verifyWhatsAppSignature(raw,req.headers.get('x-hub-signature-256')||'',env)))return json(401,{error:'Assinatura do webhook inválida'});
  let payload;try{payload=JSON.parse(raw)}catch{return json(400,{error:'Webhook inválido'})}
  const changes=[];
  for(const entry of payload?.entry||[])for(const item of entry?.changes||[]){
    const value=item?.value||{};
    for(const msg of value.messages||[])changes.push({kind:'message',msg});
    for(const st of value.statuses||[])changes.push({kind:'status',st});
  }
  for(const change of changes){
    if(change.kind==='message'){
      const msg=change.msg,from=normalizeWhatsAppPhone(msg?.from),text=String(msg?.text?.body||msg?.button?.text||msg?.interactive?.button_reply?.title||'').trim();
      if(!from)continue;
      await mutatePersonalData(env,data=>{
        const c=(data.clients||[]).find(x=>normalizeWhatsAppPhone(x.phone)===from);if(!c)return false;
        const now=new Date(),out=isWhatsAppOptOut(text);
        c.waLastInboundAt=now.toISOString();c.waConversationOpenUntil=new Date(now.getTime()+24*3600000).toISOString();c.lastContact=isoDateBrazil();c.updatedAt=now.toISOString();
        if(out){
          c.waOptIn=false;c.waAutomation=false;c.waStatus='opted_out';c.waOptOutAt=now.toISOString();
          whatsAppHistory(c,'Lead pediu para sair dos contatos automáticos pelo WhatsApp.','whatsapp-optout');
        }else{
          c.waStatus='replied';c.waLastError='';
          if(String(c.stage||'new')==='new'){c.stage='contact';c.status='Em acompanhamento';c.probability=Math.max(Number(c.probability)||0,20);c.stageEnteredAt=now.toISOString()}
          whatsAppHistory(c,'Resposta recebida no WhatsApp'+(text?' · '+text.slice(0,220):''),'whatsapp-in');
        }
        return true;
      }).catch(error=>console.error('WhatsApp inbound update failed',error));
    }else{
      const st=change.st,id=String(st?.id||'');if(!id)continue;
      await mutatePersonalData(env,data=>{
        const c=(data.clients||[]).find(x=>String(x.waLastMessageId||'')===id);if(!c)return false;
        c.waDeliveryStatus=String(st?.status||'').slice(0,40);c.updatedAt=new Date().toISOString();
        if(st?.errors?.length)c.waLastError=String(st.errors[0]?.title||st.errors[0]?.message||'Falha reportada pelo WhatsApp').slice(0,500);
        return true;
      }).catch(()=>{});
    }
  }
  return json(200,{ok:true});
}
function b64(bytes) {
  let s='';
  for(const byte of bytes) s+=String.fromCharCode(byte);
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function unb64(s) {
  if(!/^[a-zA-Z0-9_-]+$/.test(s) || s.length>1024) return null;
  try {return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));}
  catch {return null;}
}
async function signKey(env) {
  return crypto.subtle.importKey('raw',encoder.encode(env.SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function makeCookie(role,env) {
  const payload=b64(encoder.encode(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+TTL})));
  const mac=await crypto.subtle.sign('HMAC',await signKey(env),encoder.encode(payload));
  return COOKIE+'='+payload+'.'+b64(new Uint8Array(mac))+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age='+TTL;
}
const clearCookie=COOKIE+'=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';
async function session(req,env) {
  if(!env.SESSION_SECRET) return null;
  const entry=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));
  if(!entry) return null;
  const val=entry.slice(COOKIE.length+1), pos=val.lastIndexOf('.');
  if(pos<1) return null;
  const payload=val.slice(0,pos), signature=unb64(val.slice(pos+1));
  if(!signature) return null;
  const verified=await crypto.subtle.verify('HMAC',await signKey(env),signature,encoder.encode(payload));
  if(!verified) return null;
  const body=unb64(payload);
  if(!body) return null;
  try {
    const data=JSON.parse(decoder.decode(body));
    return ROLES.has(data.role)&&Number.isFinite(data.exp)&&data.exp>Date.now()/1000 ? data : null;
  } catch {return null;}
}
async function auth(role,password,env) {
  if(!ROLES.has(role)||typeof password!=='string') return false;
  const envName={gestor:'PASSWORD_GESTOR',trainee:'PASSWORD_TRAINEE',consultor:'PASSWORD_CONSULTOR'}[role];
  if(!env[envName]) return false;
  const [a,b]=await Promise.all([
    crypto.subtle.digest('SHA-256',encoder.encode(password)),
    crypto.subtle.digest('SHA-256',encoder.encode(env[envName]))
  ]);
  let diff=0;
  const x=new Uint8Array(a), y=new Uint8Array(b);
  for(let i=0;i<x.length;i++) diff|=x[i]^y[i];
  return diff===0;
}
class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
async function parse(req) {
  if(Number(req.headers.get('content-length')||0)>MAX_IMPORT_BYTES+100000) throw new HttpError(413,'Arquivo grande demais');
  let raw;
  try {raw=await req.text();} catch {throw new HttpError(400,'Não foi possível ler os dados enviados');}
  if(encoder.encode(raw).byteLength>MAX_IMPORT_BYTES+100000) throw new HttpError(413,'Arquivo grande demais');
  try{return JSON.parse(raw);}catch{throw new HttpError(400,'Dados JSON inválidos');}
}
let schemaReady=false;
const MAX_IMPORT_BYTES=15_000_000;
const CHUNK_LENGTH=140_000;
async function schema(env) {
  if(schemaReady||!env.DB) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_documents (id TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS app_document_chunks (document_key TEXT NOT NULL, chunk_index INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (document_key, chunk_index))').run();
  schemaReady=true;
}
async function readDoc(env,id) {
  const row=await env.DB.prepare('SELECT revision, data FROM app_documents WHERE id = ?').bind(id).first();
  if(!row) return null;
  const stored=JSON.parse(row.data);
  if(!stored?.__gm_chunks_v1) return {revision:Number(row.revision),...stored};
  const key=stored.__gm_chunks_v1, expected=stored.chunkCount;
  if(typeof key!=='string'||!Number.isInteger(expected)||expected<1||expected>200) throw new HttpError(500,'Documento armazenado inválido');
  const rows=await env.DB.prepare('SELECT chunk_index, data FROM app_document_chunks WHERE document_key=? ORDER BY chunk_index').bind(key).all();
  const chunks=rows.results||[];
  if(chunks.length!==expected||chunks.some((r,i)=>Number(r.chunk_index)!==i)) throw new HttpError(503,'Backup parcialmente armazenado. Nenhum dado foi alterado.');
  const doc={revision:Number(row.revision),...JSON.parse(chunks.map(x=>x.data).join(''))};
  if(id==='state'){
    if(stored.salesV1){
      if(!Array.isArray(stored.salesV1.sales)||!Array.isArray(stored.salesV1.auditTrail))
        throw new HttpError(503,'Não foi possível ler as vendas.');
      Object.assign(doc.state,stored.salesV1);
    }
    // Keep the immutable team/photos snapshot until the next full state edit.
    doc.chunkRef={__gm_chunks_v1:key,chunkCount:expected};
  }
  return doc;
}
async function writeSales(env,doc,next){
  if(doc.chunkRef){
    const raw=JSON.stringify({...doc.chunkRef,salesV1:{sales:next.sales,auditTrail:next.auditTrail}});
    if(encoder.encode(raw).byteLength<MAX_BYTES){
      const result=await env.DB.prepare('UPDATE app_documents SET revision=revision+1,data=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND revision=?')
        .bind(raw,'state',doc.revision).run();
      return result.meta?.changes===1;
    }
  }
  return writeDoc(env,'state',{state:next},doc.revision);
}
async function writeDoc(env,id,data,prev) {
  const raw=JSON.stringify(data);
  if(encoder.encode(raw).byteLength>MAX_IMPORT_BYTES) throw new HttpError(413,'O backup ultrapassa 15 MB. É necessário importar imagens separadamente.');
  const isChunked=raw.length>CHUNK_LENGTH;
  let stored=raw, chunkKey=null;
  if(isChunked) {
    chunkKey=crypto.randomUUID();
    const tasks=[];
    for(let i=0,n=0;i<raw.length;i+=CHUNK_LENGTH,n++) {
      tasks.push(env.DB.prepare('INSERT INTO app_document_chunks (document_key,chunk_index,data) VALUES (?,?,?)').bind(chunkKey,n,raw.slice(i,i+CHUNK_LENGTH)));
    }
    for(let i=0;i<tasks.length;i+=50) await env.DB.batch(tasks.slice(i,i+50));
    stored=JSON.stringify({__gm_chunks_v1:chunkKey,chunkCount:tasks.length});
  }
  let result;
  try {
    if(prev===null) {
      result=await env.DB.prepare('INSERT OR IGNORE INTO app_documents (id, revision, data) VALUES (?, 1, ?)').bind(id,stored).run();
    } else {
      result=await env.DB.prepare('UPDATE app_documents SET revision=revision+1,data=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND revision=?').bind(stored,id,prev).run();
    }
  } catch(e) {
    if(chunkKey) await env.DB.prepare('DELETE FROM app_document_chunks WHERE document_key=?').bind(chunkKey).run().catch(()=>{});
    throw e;
  }
  const success=result.meta?.changes===1;
  if(!success && chunkKey) await env.DB.prepare('DELETE FROM app_document_chunks WHERE document_key=?').bind(chunkKey).run().catch(()=>{});
  return success;
}
function validState(s) {return !!(s&&Array.isArray(s.consultants)&&Array.isArray(s.sales)&&s.settings&&typeof s.settings==='object');}
function novemberTotal(s) {
  const sales=s.sales.reduce((sum,sale)=>sum+(String(sale.date||'').startsWith('2026-11')?Math.max(0,Number(sale.amount)||0):0),0);
  const openings=s.consultants.reduce((sum,c)=>sum+Math.max(0,Number(c.monthOpenings?.['2026-11']?.total)||0),0);
  return Math.round((sales+openings)*100)/100;
}

function withAudit(s,previous,user,action,details={}) {
  const trail=Array.isArray(previous?.auditTrail)?previous.auditTrail:[];
  return {...s,auditTrail:[...trail.slice(-79),{id:crypto.randomUUID(),at:new Date().toISOString(),actor:user.role,action,details}]};
}
function limited(state,user) {
  if(!state||user.role==='gestor') return state;
  const {auditTrail,...visible}=state;
  return visible;
}
function materialize(doc) {
  if(!doc||!Array.isArray(doc.state?.consultants)||!Array.isArray(doc.state?.sales)) return doc;
  const c=doc.state.consultants.find(x=>x.id==='mateus');
  const opening=c?.monthOpenings?.['2026-11'];
  if(!opening) return doc;
  const total=Math.max(0,Number(opening.total)||0);
  if(total<=0&&!doc.state.sales.some(x=>x.id===MANUAL_ID)) return doc;
  const result=structuredClone(doc);
  const consult=result.state.consultants.find(x=>x.id==='mateus');
  const op=consult.monthOpenings['2026-11'];
  if(total>0&&!result.state.sales.some(x=>x.id===MANUAL_ID)) {
    const lar=Math.max(0,Number(op.lar)||0),motors=Math.max(0,Number(op.motors)||0);
    const qty=Math.max(1,Math.round((Number(op.larQty)||0)+(Number(op.motorsQty)||0)+(Number(op.unclassifiedQty)||0))||1);
    result.state.sales.unshift({id:MANUAL_ID,consultantId:'mateus',product:lar>0&&motors<=0?'lar':motors>0&&lar<=0?'motors':'nao_definido',amount:total,qty,date:'2026-11-06'});
  }
  consult.monthOpenings['2026-11']={...op,total:0,lar:0,motors:0,larQty:0,motorsQty:0,unclassifiedQty:0};
  return result;
}
function saleOK(s,ids) {
  return !!(s&&typeof s.id==='string'&&s.id.length>0&&s.id.length<=200
    &&typeof s.consultantId==='string'&&ids.has(s.consultantId)
    &&['Lar','Motors','lar','motors','servicos','nao_definido'].includes(s.product)
    &&Number.isFinite(Number(s.amount))&&Number(s.amount)>0
    &&Number.isInteger(Number(s.qty))&&Number(s.qty)>0
    &&/^\d{4}-\d{2}-\d{2}$/.test(s.date));
}

// GM_THAYNARA_TRAINEE_MIGRATION_V1
const THAYNARA_TRAINEE_MIGRATION_ID='migration-thaynara-trainee-20261120-v1';
async function ensureThaynaraTrainee(env) {
  if(!env.DB) return {ok:false,applied:false,reason:'database-unavailable'};
  const done=await readDoc(env,THAYNARA_TRAINEE_MIGRATION_ID);
  if(done?.result) return done.result;

  for(let attempt=0;attempt<3;attempt++) {
    const doc=materialize(await readDoc(env,'state'));
    if(!doc?.state||!Array.isArray(doc.state.consultants)) return {ok:false,applied:false,reason:'state-unavailable'};

    const normalizeName=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
    const consultants=doc.state.consultants;
    const targetIndex=consultants.findIndex(x=>{
      const n=normalizeName(x?.name);
      return n==='thaynara silva'||n==='thaynara';
    });

    if(targetIndex<0) return {ok:false,applied:false,reason:'thaynara-not-found'};

    const current=consultants[targetIndex];
    if(String(current.role||'').toLowerCase()==='trainee') {
      const result={ok:true,applied:false,alreadyTrainee:true,consultantId:current.id||null,name:current.name||'Thaynara Silva'};
      await writeDoc(env,THAYNARA_TRAINEE_MIGRATION_ID,{result},null).catch(()=>{});
      return result;
    }

    const next=structuredClone(doc.state);
    const before=String(next.consultants[targetIndex].role||'consultor');
    next.consultants[targetIndex]={...next.consultants[targetIndex],role:'trainee'};

    const trail=Array.isArray(next.auditTrail)?next.auditTrail:[];
    next.auditTrail=[...trail.slice(-79),{
      id:crypto.randomUUID(),
      at:new Date().toISOString(),
      actor:'gestor',
      action:'PERFIL_CONSULTOR_ATUALIZADO',
      details:{
        consultantId:next.consultants[targetIndex].id||null,
        name:next.consultants[targetIndex].name||'Thaynara Silva',
        beforeRole:before,
        afterRole:'trainee',
        source:'migration-20261120'
      }
    }];

    if(await writeDoc(env,'state',{state:next},doc.revision)) {
      const result={ok:true,applied:true,consultantId:next.consultants[targetIndex].id||null,name:next.consultants[targetIndex].name||'Thaynara Silva',beforeRole:before,afterRole:'trainee'};
      await writeDoc(env,THAYNARA_TRAINEE_MIGRATION_ID,{result},null).catch(()=>{});
      return result;
    }
  }
  return {ok:false,applied:false,reason:'concurrent-update'};
}

async function routeSession(req,env) {
  if(req.method==='GET') return json(200,{role:(await session(req,env))?.role||null,configured:configured(env)});
  if(req.method==='DELETE') return json(200,{ok:true},{'set-cookie':clearCookie});
  if(req.method!=='POST') return json(405,{error:'Método não permitido'});
  if(!configured(env)) return json(503,{error:'Servidor ainda não configurado'});
  const data=await parse(req);
  if(!(await auth(data?.role,data?.password,env))) return json(401,{error:'Perfil ou senha incorretos'});
  return json(200,{role:data.role},{'set-cookie':await makeCookie(data.role,env)});
}
async function routeWeeklyOps(req,env){
  const user=await session(req,env);
  if(!user)return json(401,{error:'Faça login para continuar'});
  if(!['gestor','trainee'].includes(user.role))return json(403,{error:'Acesso exclusivo das lideranças'});
  const params=new URL(req.url).searchParams,team=params.get('team'),week=params.get('week');
  const start=new Date(week+'T12:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(week)||!Number.isFinite(+start)||start.toISOString().slice(0,10)!==week||start.getUTCDay()!==1||!team||team.length>120)return json(400,{error:'Semana ou equipe inválida'});
  const key='weekly-ops:'+week+':'+team;
  const current=await readDoc(env,key)||{revision:0,deals:[],hiring:{interviews:0,starts:0,firstSales:0}};
  if(req.method==='GET')return json(200,current);
  if(req.method!=='POST')return json(405,{error:'Método não permitido'});
  const change=await parse(req);
  if(change?.revision!==current.revision)return json(409,{error:'Outra pessoa atualizou a equipe. Confira os dados e tente novamente.'});
  let {deals,hiring}=current;
  if(change.type==='hiring'){
    hiring={};
    for(const key of ['interviews','starts','firstSales']){
      const count=change[key];
      if(!Number.isInteger(count)||count<0||count>9999)return json(400,{error:'Informe contagens inteiras entre 0 e 9999'});
      hiring[key]=count;
    }
  }else if(change.type==='finish'){
    deals=deals.filter(d=>d.id!==change.id);
  }else if(change.type==='deal'){
    const {consultant,action,amount,when,id}=change;
    const members=(await readDoc(env,'state'))?.state?.consultants||[];
    let member=members.find(c=>c.id===consultant);const visited=new Set();
    while(member&&member.id!==team&&!visited.has(member.id)){visited.add(member.id);member=members.find(c=>c.id===member.leaderId)}
    const end=new Date(+start+6*86400000).toISOString().slice(0,10);
    if(member?.id!==team||member.role!=='trainee'||typeof id!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(id)||typeof action!=='string'||!action.trim()||action.length>180||!Number.isFinite(amount)||amount<=0||amount>99999999999||typeof when!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(when)||when.slice(0,10)<week||when.slice(0,10)>end)return json(400,{error:'Confira a equipe, o valor, a ação e a data da semana'});
    deals=[...deals.filter(d=>d.id!==id),{id,consultant,action:action.trim(),amount,when}];
  }else return json(400,{error:'Atualização inválida'});
  const ok=await writeDoc(env,key,{deals,hiring},current.revision||null);
  return ok?json(200,{revision:current.revision+1,deals,hiring}):json(409,{error:'A equipe foi atualizada. Confira os dados antes de salvar novamente.'});
}
async function routeState(req,env) {
  if(!configured(env)) return json(503,{error:'Servidor ainda não configurado'});
  const user=await session(req,env);
  if(!user) return json(401,{error:'Faça login para continuar'});
  if(req.method==='GET') {
    const doc=materialize(await readDoc(env,'state'));
    return json(200,{state:limited(doc?.state||null,user),revision:doc?.revision||0});
  }
  if(req.method!=='POST') return json(405,{error:'Método não permitido'});
  const body=await parse(req);
  if(body?.action==='addSale'||body?.action==='deleteSale') {
    if(!['gestor','trainee'].includes(user.role)) return json(403,{error:'Sem permissão para editar vendas'});
    for(let attempt=0;attempt<3;attempt++) {
      const original=await readDoc(env,'state');
      const doc=materialize(original);
      if(doc!==original) delete doc.chunkRef;
      if(!doc) return json(409,{error:'O gestor precisa importar a base inicial antes de cadastrar vendas'});
      const state=doc.state;
      if(body.action==='addSale') {
        const sale=body.sale, ids=new Set((state.consultants||[]).map(c=>c.id));
        if(!saleOK(sale,ids)) return json(400,{error:'Venda inválida'});
        const existing=(state.sales||[]).find(s=>s.id===sale.id);
        if(existing) {
          const same=['consultantId','product','date'].every(k=>existing[k]===sale[k])
            &&Number(existing.amount)===Number(sale.amount)&&Number(existing.qty)===Number(sale.qty)
            &&String(existing.note||'')===String(sale.note||'');
          return same?json(200,{state:limited(state,user),revision:doc.revision,ok:true}):json(409,{error:'Identificador já usado em outra venda'});
        }
        if(state.consultants.some(c=>c.id===sale.consultantId&&c.inactiveFrom))
          return json(409,{error:'Consultor inativo. Atualize a equipe antes de lançar a venda.'});
        const duplicate=(state.sales||[]).slice().reverse().find(s=>{
          const t=Date.parse(s.createdAt||'');
          return Number.isFinite(t)&&Date.now()-t>=0&&Date.now()-t<=90000
            &&s.consultantId===sale.consultantId&&s.product===sale.product&&s.date===sale.date
            &&Math.abs(Number(s.amount)-Number(sale.amount))<.01&&Number(s.qty)===Number(sale.qty)
            &&String(s.note||'').trim()===String(sale.note||'').trim();
        });
        if(duplicate && body.confirmDuplicateId!==duplicate.id) return json(200,{state:limited(state,user),revision:doc.revision,ok:true,duplicate:true,existingSaleId:duplicate.id});
        const next=withAudit({...state,sales:[...state.sales,{...sale,createdAt:new Date().toISOString()}]},state,user,'VENDA_CRIADA',{consultantId:sale.consultantId,saleId:sale.id,amount:Number(sale.amount)});
        if(await writeSales(env,doc,next)) return json(200,{state:limited(next,user),revision:doc.revision+1,ok:true});
      } else {
        const id=body.saleId;
        if(typeof id!=='string'||!id||id.length>200) return json(400,{error:'Identificador de venda inválido'});
        const removed=(state.sales||[]).find(s=>s.id===id);
        if(!removed) return json(404,{error:'Venda não encontrada. Atualize a página.'});
        const next=withAudit({...state,sales:state.sales.filter(s=>s.id!==id)},state,user,'VENDA_EXCLUIDA',{consultantId:removed.consultantId,saleId:id,amount:Number(removed.amount)||0});
        if(await writeSales(env,doc,next)) return json(200,{state:limited(next,user),revision:doc.revision+1,ok:true});
      }
    }
    return json(409,{error:'A base mudou durante a operação. Atualize e confira antes de tentar novamente.'});
  }
  if(user.role!=='gestor') return json(403,{error:'Somente o gestor pode editar a base'});
  const doc=materialize(await readDoc(env,'state'));
  if(body?.action==='initialize') {
    if(doc) return json(409,{error:'Base já inicializada'});
    if(!validState(body.state)) return json(400,{error:'Backup inicial inválido'});
    const nov=novemberTotal(body.state);
    if(nov<=3300000) return json(422,{error:'Backup desatualizado: a importação exige vendas comprovadas acima de R$ 3,3 milhões em novembro de 2026. Verifique a base antes de continuar.',novemberTotal:nov});
    const state=withAudit(body.state,null,user,'BASE_INICIALIZADA');
    if(!(await writeDoc(env,'state',{state},null))) return json(409,{error:'Base já inicializada'});
    return json(200,{revision:1,state,ok:true});
  }
  if(body?.action==='setLeadership') {
    if(!doc) return json(409,{error:'Base não inicializada'});
    if(body.revision!==doc.revision) return json(409,{error:'A base mudou. Atualize a página antes de alterar a liderança.'});
    if(typeof body.consultantId!=='string'||typeof body.promote!=='boolean') return json(400,{error:'Operação de liderança inválida'});
    const state=structuredClone(doc.state);
    const people=state.consultants||[];
    const manager=people.find(c=>c.role==='gestor')||people.find(c=>c.id==='mateus');
    const person=people.find(c=>c.id===body.consultantId);
    if(!manager||!person||person.id===manager.id||person.role==='gestor'||person.inactiveFrom) return json(400,{error:'Selecione um consultor ativo'});
    const already=person.role==='trainee'&&person.leaderId===manager.id;
    if(already===body.promote)return json(200,{ok:true,changed:false,revision:doc.revision,state:doc.state});
    const affected=body.promote?[]:people.filter(c=>c.leaderId===person.id);
    person.role=body.promote?'trainee':'consultor';
    person.leaderId=body.promote?manager.id:null;
    affected.forEach(c=>{c.leaderId=null});
    const next=withAudit(state,doc.state,user,body.promote?'LIDERANCA_ADICIONADA':'LIDERANCA_RETIRADA',{consultantId:person.id,linked:affected.length});
    if(!(await writeDoc(env,'state',{state:next},doc.revision)))return json(409,{error:'A base mudou. Atualize a página antes de tentar novamente.'});
    return json(200,{ok:true,changed:true,revision:doc.revision+1,state:next});
  }
  if(body?.action==='replace') {
    if(!doc) return json(409,{error:'Inicialize a base antes de editar'});
    if(body.revision!==doc.revision) return json(409,{error:'A base foi atualizada por outra pessoa. Atualize a página antes de editar.'});
    if(!validState(body.state)) return json(400,{error:'Dados inválidos'});
    const action=JSON.stringify(doc.state.settings)!==JSON.stringify(body.state.settings)?'CONFIGURACOES_ATUALIZADAS'
      :JSON.stringify(doc.state.consultants)!==JSON.stringify(body.state.consultants)?'EQUIPE_ATUALIZADA':'BASE_ATUALIZADA';
    const state=withAudit(body.state,doc.state,user,action);
    if(!(await writeDoc(env,'state',{state},doc.revision))) return json(409,{error:'A base mudou durante a edição. Recarregue.'});
    return json(200,{revision:doc.revision+1,state,ok:true});
  }
  return json(400,{error:'Operação não reconhecida'});
}

function cleanPersonalData(input) {
  if(!input||typeof input!=='object') throw new HttpError(400,'Base pessoal inválida');
  const sales=Array.isArray(input.sales)?input.sales:[];
  const clients=Array.isArray(input.clients)?input.clients:[];
  if(sales.length>5000||clients.length>5000) throw new HttpError(413,'A base pessoal ultrapassou o limite de registros');
  const cleanText=(v,max=500)=>String(v??'').slice(0,max);
  const cleanMoney=v=>Math.max(0,Number(v)||0);
  const allowedConditions=new Set(['motors13','lar100','lar85','lar70','lar50']);
  const outSales=sales.map(s=>{
    if(!s||typeof s.id!=='string'||!s.id||s.id.length>200) throw new HttpError(400,'Há uma venda inválida na base pessoal');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s.date||''))) throw new HttpError(400,'Há uma venda com data inválida');
    const credit=cleanMoney(s.credit);
    const product=cleanText(s.product,60);
    const requested=String(s.condition||'');
    const condition=allowedConditions.has(requested)?requested:(product.toLowerCase().includes('motor')?'motors13':'lar50');
    return {
      id:s.id,
      ...(s.sourceId?{sourceId:cleanText(s.sourceId,200)}:{}),
      date:String(s.date),
      clientName:cleanText(s.clientName,180),
      product,
      condition,
      credit,
      qty:Math.max(1,Math.min(9999,Math.round(Number(s.qty)||1))),
      status:cleanText(s.status,80),
      commissionExpected:Math.round(credit*0.022*100)/100,
      commissionReceived:cleanMoney(s.commissionReceived),
      note:cleanText(s.note,2000)
    };
  });
  const allowedStages=new Set(['new','contact','meeting','proposal','negotiation','closing','won','lost']);
  const allowedTemperatures=new Set(['hot','warm','nurture','cold']);
  const outClients=clients.map(x=>{
    if(!x||typeof x.id!=='string'||!x.id||x.id.length>200) throw new HttpError(400,'Há um cliente inválido na base pessoal');
    const next=String(x.nextContact||'');
    const last=String(x.lastContact||'');
    const nextTime=String(x.nextContactTime||'');
    if(next&&!/^\d{4}-\d{2}-\d{2}$/.test(next)) throw new HttpError(400,'Há um próximo contato com data inválida');
    if(last&&!/^\d{4}-\d{2}-\d{2}$/.test(last)) throw new HttpError(400,'Há um último contato com data inválida');
    if(nextTime&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(nextTime)) throw new HttpError(400,'Há um horário de contato inválido');
    const stage=allowedStages.has(String(x.stage||''))?String(x.stage):'new';
    const temperature=allowedTemperatures.has(String(x.temperature||''))?String(x.temperature):(stage==='negotiation'||stage==='proposal'||stage==='closing'?'hot':stage==='lost'?'cold':stage==='new'||stage==='contact'?'warm':'nurture');
    const history=Array.isArray(x.history)?x.history.slice(0,60).map(h=>({
      date:cleanText(h&&h.date,50),
      text:cleanText(h&&h.text,500),
      type:cleanText(h&&h.type,40)
    })):[];
    const probability=Math.max(0,Math.min(100,Math.round(Number(x.probability)||0)));
    const stageEnteredAt=cleanText(x.stageEnteredAt,50);
    const createdAt=cleanText(x.createdAt,50);
    const updatedAt=cleanText(x.updatedAt,50);
    const archivedAt=cleanText(x.archivedAt,50);
    return {
      id:x.id,
      name:cleanText(x.name,180),
      phone:cleanText(x.phone,40),
      product:cleanText(x.product,60),
      credit:cleanMoney(x.credit),
      status:cleanText(x.status,80),
      stage,
      temperature,
      probability,
      origin:cleanText(x.origin,180),
      lossReason:cleanText(x.lossReason,180),
      nextAction:cleanText(x.nextAction,500),
      nextContact:next,
      nextContactTime:nextTime,
      lastContact:last,
      stageEnteredAt,
      createdAt,
      updatedAt,
      archivedAt,
      history,
      note:cleanText(x.note,2000),
      waOptIn:x.waOptIn===true,
      waOptInAt:cleanText(x.waOptInAt,50),
      waOptInSource:cleanText(x.waOptInSource,180),
      waAutomation:x.waAutomation===true&&x.waOptIn===true&&!x.waOptOutAt,
      waStatus:cleanText(x.waStatus,40),
      waLastOutboundAt:cleanText(x.waLastOutboundAt,50),
      waLastInboundAt:cleanText(x.waLastInboundAt,50),
      waConversationOpenUntil:cleanText(x.waConversationOpenUntil,50),
      waLastMessageId:cleanText(x.waLastMessageId,250),
      waAttempts:Math.max(0,Math.min(1000,Math.round(Number(x.waAttempts)||0))),
      waLastError:cleanText(x.waLastError,500),
      waOptOutAt:cleanText(x.waOptOutAt,50),
      waDeliveryStatus:cleanText(x.waDeliveryStatus,40)
    };
  });
  const settings=input.settings&&typeof input.settings==='object'?input.settings:{};
  return {
    sales:outSales,
    clients:outClients,
    settings:{
      monthlySalesTarget:cleanMoney(settings.monthlySalesTarget)||5000000,
      monthlyCommissionTarget:cleanMoney(settings.monthlyCommissionTarget)
    },
    updatedAt:new Date().toISOString()
  };
}

const PERSONAL_HISTORICAL_SALES_IMPORT_ID='personal-me-import-20261118-historical-sales-v1';
const PERSONAL_HISTORICAL_SALES=[
  ['2026-02-04','RIO DAS OSTRAS ODONTO',103480.00],
  ['2026-02-04','RIO DAS OSTRAS ODONTO',103480.00],
  ['2026-02-27','PEDRO HENRIQUE BERNARDINO DE SOUZA',141989.01],
  ['2026-04-15','GUSTAVO HENRIQUE FELISBINO',80000.00],
  ['2026-05-31','LUCAS MOLITOR SOUZA PICOLO',100000.00],
  ['2026-06-03','MATHEUS OLIVEIRA PASSIANO',160000.00],
  ['2026-06-18','GABRIEL NASCIMENTO SOUZA',150000.00],
  ['2026-07-07','JULLIA MOREIRA SOUSA PASSIANO',800000.00],
  ['2026-07-15','OSMAR BESSA DA SILVA',80000.00],
  ['2026-08-07','THIAGO HENRIQUE PROTASIO DE OLIVEIRA',200000.00],
  ['2026-09-04','FELIPE FERREIRA HUEMER ULHOA CINTRA',90000.00],
  ['2026-10-13','SERWATH SOLUCOES CONTABEIS',1033203.60],
  ['2026-10-17','MATEUS HENRIQUE SANTOS MENEZES',80000.00],
  ['2026-11-04','MARCO ANTONIO DE PAULA OLIVEIRA',100000.00],
  ['2026-11-09','MAICON PEREIRA FIGUEIREDO',100000.00],
  ['2026-11-11','MATEUS HENRIQUE SANTOS MENEZES',90000.00]
];
function personalSaleImportKey(date,name,credit){
  const normalized=String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().replace(/\s+/g,' ');
  return String(date||'')+'|'+normalized+'|'+Math.round((Number(credit)||0)*100);
}
function personalSeedId(date,name,credit,occurrence){
  const slug=String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70);
  return 'me-hist-'+String(date).replace(/-/g,'')+'-'+slug+'-'+Math.round((Number(credit)||0)*100)+'-'+occurrence;
}
async function ensureHistoricalPersonalSales(env){
  const done=await readDoc(env,PERSONAL_HISTORICAL_SALES_IMPORT_ID);
  if(done) return done.result||{added:0,skipped:PERSONAL_HISTORICAL_SALES.length,total:PERSONAL_HISTORICAL_SALES.length};
  const original=await readDoc(env,'personal-me');
  const base=original?.data||{sales:[],clients:[],settings:{monthlySalesTarget:5000000,monthlyCommissionTarget:0}};
  const sales=Array.isArray(base.sales)?base.sales.slice():[];
  const existingCounts=new Map();
  sales.forEach(s=>{
    const k=personalSaleImportKey(s.date,s.clientName,s.credit);
    existingCounts.set(k,(existingCounts.get(k)||0)+1);
  });
  const consumed=new Map();
  let added=0,skipped=0;
  PERSONAL_HISTORICAL_SALES.forEach(([date,clientName,credit])=>{
    const k=personalSaleImportKey(date,clientName,credit);
    const used=consumed.get(k)||0;
    const have=existingCounts.get(k)||0;
    consumed.set(k,used+1);
    if(used<have){skipped++;return;}
    const occurrence=used+1;
    sales.push({
      id:personalSeedId(date,clientName,credit,occurrence),
      date,clientName,product:'Lar',condition:'lar50',credit,qty:1,status:'Ativa',
      commissionExpected:Math.round(credit*0.022*100)/100,commissionReceived:0,
      note:'Venda histórica própria'
    });
    added++;
  });
  const data=cleanPersonalData({...base,sales});
  if(added){
    const ok=await writeDoc(env,'personal-me',{data},original?original.revision:null);
    if(!ok) throw new HttpError(409,'A base pessoal mudou durante a importação histórica. Tente novamente.');
  }
  await writeDoc(env,PERSONAL_HISTORICAL_SALES_IMPORT_ID,{result:{added,skipped,total:PERSONAL_HISTORICAL_SALES.length,importedAt:new Date().toISOString()}},null);
  return {added,skipped,total:PERSONAL_HISTORICAL_SALES.length};
}


const PERSONAL_HISTORICAL_REPAIR_ID='personal-me-reconcile-20261118-v2';
function normalizePersonalClientName(v){
  return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().replace(/\s+/g,' ');
}
async function reconcileHistoricalPersonalSales(env){
  const done=await readDoc(env,PERSONAL_HISTORICAL_REPAIR_ID);
  if(done) return done.result||{reconciled:true};
  const original=await readDoc(env,'personal-me');
  if(!original?.data) {
    const result={reconciled:true,removedDuplicates:0,enrichedExisting:0,keptImported:0,total:PERSONAL_HISTORICAL_SALES.length};
    await writeDoc(env,PERSONAL_HISTORICAL_REPAIR_ID,{result},null);
    return result;
  }
  const base=original.data;
  const sales=Array.isArray(base.sales)?base.sales.map(x=>({...x})):[];
  const occurrences=new Map();
  const desired=PERSONAL_HISTORICAL_SALES.map(([date,clientName,credit])=>{
    const k=personalSaleImportKey(date,clientName,credit);
    const occurrence=(occurrences.get(k)||0)+1;
    occurrences.set(k,occurrence);
    return {date,clientName,credit,occurrence,id:personalSeedId(date,clientName,credit,occurrence)};
  });
  const importedIds=new Set(desired.map(x=>x.id));
  const used=new Set();
  const removeIds=new Set();
  let removedDuplicates=0,enrichedExisting=0,keptImported=0;

  desired.forEach(d=>{
    const desiredName=normalizePersonalClientName(d.clientName);
    const amountCents=Math.round(Number(d.credit)*100);
    const candidates=[];
    sales.forEach((s,i)=>{
      if(importedIds.has(String(s.id||''))||used.has(i)) return;
      if(String(s.date||'')!==d.date) return;
      if(Math.round((Number(s.credit)||0)*100)!==amountCents) return;
      candidates.push({i,s,name:normalizePersonalClientName(s.clientName)});
    });

    let match=candidates.find(x=>x.name===desiredName);
    if(!match) match=candidates.find(x=>!x.name||x.name==='VENDA PROPRIA'||x.name==='CLIENTE NAO INFORMADO');

    const imported=sales.find(s=>String(s.id||'')===d.id);
    if(match){
      used.add(match.i);
      if(!match.name||match.name==='VENDA PROPRIA'||match.name==='CLIENTE NAO INFORMADO'){
        match.s.clientName=d.clientName;
        enrichedExisting++;
      }
      if(imported){
        removeIds.add(String(imported.id));
        removedDuplicates++;
      }
    } else if(imported) {
      keptImported++;
    }
  });

  const repaired=sales.filter(s=>!removeIds.has(String(s.id||'')));
  const data=cleanPersonalData({...base,sales:repaired});
  const ok=await writeDoc(env,'personal-me',{data},original.revision);
  if(!ok) throw new HttpError(409,'A base pessoal mudou durante a correção das vendas. Tente novamente.');
  const result={reconciled:true,removedDuplicates,enrichedExisting,keptImported,total:PERSONAL_HISTORICAL_SALES.length,finalSales:data.sales.length};
  await writeDoc(env,PERSONAL_HISTORICAL_REPAIR_ID,{result},null);
  return result;
}


const PERSONAL_HISTORICAL_REPAIR_V3_ID='personal-me-reconcile-20261118-v3';
async function reconcileHistoricalPersonalSalesV3(env){
  const done=await readDoc(env,PERSONAL_HISTORICAL_REPAIR_V3_ID);
  if(done) return done.result||{reconciled:true};
  const original=await readDoc(env,'personal-me');
  if(!original?.data){
    const result={reconciled:true,removedDuplicates:0,enrichedExisting:0,keptImported:0,total:PERSONAL_HISTORICAL_SALES.length};
    await writeDoc(env,PERSONAL_HISTORICAL_REPAIR_V3_ID,{result},null);
    return result;
  }
  const base=original.data;
  const sales=Array.isArray(base.sales)?base.sales.map(x=>({...x})):[];
  const occurrences=new Map();
  const desired=PERSONAL_HISTORICAL_SALES.map(([date,clientName,credit])=>{
    const k=personalSaleImportKey(date,clientName,credit);
    const occurrence=(occurrences.get(k)||0)+1;
    occurrences.set(k,occurrence);
    return {date,clientName,credit,occurrence,id:personalSeedId(date,clientName,credit,occurrence)};
  });
  const importedIds=new Set(desired.map(x=>x.id));
  const used=new Set(),removeIds=new Set();
  let removedDuplicates=0,enrichedExisting=0,keptImported=0;

  desired.forEach(d=>{
    const desiredName=normalizePersonalClientName(d.clientName);
    const amountCents=Math.round(Number(d.credit)*100);
    const desiredMonth=String(d.date).slice(0,7);
    const candidates=[];
    sales.forEach((s,i)=>{
      if(importedIds.has(String(s.id||''))||used.has(i)) return;
      if(Math.round((Number(s.credit)||0)*100)!==amountCents) return;
      const name=normalizePersonalClientName(s.clientName);
      const month=String(s.date||'').slice(0,7);
      const isSynced=!!s.sourceId;
      const isBlank=!name||name==='VENDA PROPRIA'||name==='CLIENTE NAO INFORMADO';
      candidates.push({i,s,name,month,isSynced,isBlank});
    });
    let match=
      candidates.find(x=>String(x.s.date||'')===d.date&&x.name===desiredName) ||
      candidates.find(x=>String(x.s.date||'')===d.date&&(x.isSynced||x.isBlank)) ||
      candidates.find(x=>x.month===desiredMonth&&(x.isSynced||x.isBlank)) ||
      candidates.find(x=>x.month===desiredMonth&&x.name===desiredName);

    const imported=sales.find(s=>String(s.id||'')===d.id);
    if(match){
      used.add(match.i);
      match.s.date=d.date;
      match.s.clientName=d.clientName;
      if(!match.s.status) match.s.status='Ativa';
      enrichedExisting++;
      if(imported){
        removeIds.add(String(imported.id));
        removedDuplicates++;
      }
    }else if(imported){
      keptImported++;
    }
  });

  const repaired=sales.filter(s=>!removeIds.has(String(s.id||'')));
  const data=cleanPersonalData({...base,sales:repaired});
  const ok=await writeDoc(env,'personal-me',{data},original.revision);
  if(!ok) throw new HttpError(409,'A base pessoal mudou durante a reconciliação final. Tente novamente.');
  const result={reconciled:true,removedDuplicates,enrichedExisting,keptImported,total:PERSONAL_HISTORICAL_SALES.length,finalSales:data.sales.length};
  await writeDoc(env,PERSONAL_HISTORICAL_REPAIR_V3_ID,{result},null);
  return result;
}

// Links verified against the November team ledger. Equal amounts alone do not identify a sale.
const novemberPersonalLinks = [
  ['2026-11-04','MARCO ANTONIO DE PAULA OLIVEIRA',100000,'s1793818782866'],
  ['2026-11-09','MAICON PEREIRA FIGUEIREDO',100000,'s1794242387958'],
  ['2026-11-11','MATEUS HENRIQUE SANTOS MENEZES',90000,'secffbe70-4055-487e-9bc2-60794d985a14']
];

function linkImportedPersonalSales(data) {
  if (!data || !Array.isArray(data.sales)) return data;
  let sales = data.sales.slice();
  for (const [date, name, amount, sourceId] of novemberPersonalLinks) {
    const seedId = personalSeedId(date, name, amount, 1);
    const seed = sales.find(s => s.id === seedId);
    if (!seed || (seed.sourceId && seed.sourceId !== sourceId)) continue;
    const synced = sales.find(s => s.id !== seedId && s.sourceId === sourceId);
    if (!synced) {
      sales = sales.map(s => s === seed ? {...s, sourceId} : s);
      continue;
    }
    const notes = [...new Set([synced.note, seed.note].filter(n => n && n !== 'Venda histórica própria'))];
    const merged = {...synced, clientName: synced.clientName || seed.clientName,
      commissionReceived: Math.max(Number(seed.commissionReceived)||0, Number(synced.commissionReceived)||0),
      note: notes.join('\n')};
    sales = sales.filter(s => s !== seed).map(s => s === synced ? merged : s);
  }
  return {...data, sales};
}

async function routeMe(req,env) {
  if(!configured(env)) return json(503,{error:'Servidor ainda não configurado'});
  const user=await session(req,env);
  if(!user) return json(401,{error:'Faça login para continuar'});
  if(user.role!=='gestor') return json(403,{error:'Área exclusiva do gestor'});
  if(!['GET','POST'].includes(req.method)) return json(405,{error:'Método não permitido'});
  const doc=await readDoc(env,'personal-me');
  if(req.method==='GET') {
    return json(200,{
      revision:doc?.revision||0,
      data:linkImportedPersonalSales(doc?.data)||{sales:[],clients:[],settings:{monthlySalesTarget:5000000,monthlyCommissionTarget:0}}
    });
  }
  const body=await parse(req);
  if(body?.action!=='replace') return json(400,{error:'Operação não reconhecida'});
  const expected=doc?.revision||0;
  if(Number(body.revision)!==expected) return json(409,{error:'Sua base pessoal mudou em outra sessão. Reabra a aba EU antes de salvar novamente.'});
  const data=linkImportedPersonalSales(cleanPersonalData(body.data));
  const ok=await writeDoc(env,'personal-me',{data},doc?doc.revision:null);
  if(!ok) return json(409,{error:'A base pessoal mudou durante a gravação. Reabra a aba EU antes de tentar novamente.'});
  return json(200,{ok:true,revision:expected+1,data});
}

async function routeCoaching(req,env) {
  if(!configured(env)) return json(503,{error:'Armazenamento indisponível'});
  const user=await session(req,env);
  if(!user) return json(401,{error:'Faça login para continuar'});
  if(user.role!=='gestor') return json(403,{error:'Acompanhamento exclusivo do gestor'});
  if(!['GET','POST'].includes(req.method)) return json(405,{error:'Método não permitido'});
  const original=await readDoc(env,'coaching');
  const doc=original||{revision:0,tasks:[]};
  if(req.method==='GET') return json(200,{revision:doc.revision,tasks:doc.tasks});
  const body=await parse(req);
  if(body?.revision!==doc.revision) return json(409,{error:'Outro acompanhamento foi salvo. Recarregue antes de tentar novamente.'});
  const input=body?.task;
  if(!validTask(input)) return json(400,{error:'Informe consultor, ação, prazo válido e situação.'});
  if(doc.tasks.length>=1000&&!input.id) return json(400,{error:'Limite de acompanhamentos atingido.'});
  if(input.id&&!doc.tasks.some(t=>t.id===input.id)) return json(404,{error:'Compromisso não encontrado'});
  const task={id:input.id||crypto.randomUUID(),consultantId:input.consultantId,action:input.action.trim(),deadline:input.deadline,status:input.status,updatedAt:new Date().toISOString()};
  const tasks=input.id?doc.tasks.map(t=>t.id===input.id?task:t):[task,...doc.tasks];
  if(!(await writeDoc(env,'coaching',{tasks},original?doc.revision:null))) return json(409,{error:'Outro acompanhamento foi salvo. Recarregue antes de tentar novamente.'});
  return json(200,{revision:doc.revision+1,tasks});
}
export default {
  async fetch(req,env,ctx) {
    const url=new URL(req.url),path=url.pathname;
    if(!path.startsWith('/api/')) {
      const response=await env.ASSETS.fetch(req);
      if(req.method!=='GET'||!response.ok||!(response.headers.get('content-type')||'').includes('text/html')) return response;
      let html=await response.text();
      let premium='';
      if(!html.includes('ranking-executivo-20261113.js')) premium+='<script defer src="/ranking-executivo-20261113.js?v=premium-v4"></script>';
      if(!html.includes('month-close-alert-20261117.js')) premium+='<script defer src="/month-close-alert-20261117.js?v=month-close-v1"></script>';
      if(!html.includes('me-dashboard-v7-20261118.js')) premium+='<script defer src="/me-dashboard-v7-20261118.js?v=me-v23-whatsapp-automation"></script>';
      if(premium) {
        if(/<\/body>/i.test(html))html=html.replace(/<\/body>/i,premium+'\n</body>');
        else html+=premium;
      }
      const headers=new Headers(response.headers);
      headers.delete('content-length');
      headers.delete('content-encoding');
      headers.set('cache-control','no-store');
      headers.set('x-gm-ranking-version','premium-v4-20261113');
      headers.set('x-gm-me-version','me-v23-whatsapp-automation-20261203');
      return new Response(html,{status:response.status,statusText:response.statusText,headers});
    }
    try {
      await schema(env);
      const personalImport=await ensureHistoricalPersonalSales(env);
      const personalRepair=await reconcileHistoricalPersonalSales(env);
      const personalRepairV3=await reconcileHistoricalPersonalSalesV3(env);
      const thaynaraTrainee=await ensureThaynaraTrainee(env);
      if(path==='/api/health'&&req.method==='GET') { const required=['SESSION_SECRET','PASSWORD_GESTOR','PASSWORD_TRAINEE','PASSWORD_CONSULTOR']; const missing=required.filter(key=>!env[key]); const wa=whatsappConfig(env); return json(200,{ok:true,configured:configured(env),databaseBound:!!env.DB,personalImport,personalRepair,personalRepairV3,thaynaraTrainee,whatsapp:{configured:wa.configured,missing:wa.missing,template:wa.template,language:wa.language,batch:wa.batch},...(missing.length?{missingConfig:missing}:{})}); }
      if(path==='/api/whatsapp/webhook') return await routeWhatsAppWebhook(req,env,url);
      if(path==='/api/whatsapp/status') return await routeWhatsAppStatus(req,env);
      if(path==='/api/whatsapp/send') return await routeWhatsAppSend(req,env);
      if(path==='/api/whatsapp/run') return await routeWhatsAppRun(req,env);
      if(path==='/api/session') return await routeSession(req,env);
      if(path==='/api/weekly-ops')return await routeWeeklyOps(req,env);
      if(path==='/api/state') return await routeState(req,env);
      if(path==='/api/me') return await routeMe(req,env);
      if(path==='/api/coaching') return await routeCoaching(req,env);
      return json(404,{error:'Rota não encontrada'});
    } catch(e) {
      if(e instanceof HttpError) return json(e.status,{error:e.message});
      console.error('Dashboard Cloudflare API',path,e);
      return json(500,{error:'Erro interno ao processar a solicitação'});
    }
  },
  async scheduled(controller,env,ctx){
    ctx.waitUntil(runWhatsAppAutomation(env).catch(error=>console.error('WhatsApp scheduled automation failed',error)));
  }
};