
(function(){
'use strict';
if(window.__gmMeDashboardV7)return;
window.__gmMeDashboardV7=true;

var app=null,data={sales:[],clients:[],settings:{monthlySalesTarget:5000000,monthlyCommissionTarget:0}},revision=0,period='',active='overview',saving=false,saveQueued=false,salesQuery='',salesProduct='',salesStatus='',clientsQuery='',clientStageFilter='',clientTempFilter='',pendingClientConversionId='',draggingClientId='',dragSourceStage='',pipelineView='kanban',pipelinePriorityOnly=false,pipelineShowArchive=false,pipelineListExpanded=false,openLeadMenuId='',expandedLeadId='',profile={name:'Mateus Menezes',role:'Gestor Comercial',photo:''},waIntegration={configured:false,missing:[],template:'',language:'pt_BR',batch:5,counts:{authorized:0,automatic:0,queued:0,sent:0,replied:0,optedOut:0}};
var brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:0,maximumFractionDigits:0});
var brl2=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:2});
var fmtDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC'});
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function num(v){var n=Number(v);return Number.isFinite(n)?n:0}
function moneyNum(v){
 var s=String(v==null?'':v).trim();if(!s)return 0;
 if(s.indexOf(',')>=0)s=s.replace(/\./g,'').replace(',','.');
 else s=s.replace(/[^0-9.-]/g,'');
 var n=Number(s);return Number.isFinite(n)?n:0;
}
function moneyInput(v){
 var n=moneyNum(v);return n?brl2.format(n).replace(/^R\$\s?/,''):'';
}
function bindMoneyField(input){
 if(!input)return;
 input.addEventListener('input',function(){
  var value=String(this.value||'').replace(/[^0-9.,]/g,'');
  var comma=value.indexOf(',');
  if(comma>=0)value=value.slice(0,comma+1)+value.slice(comma+1).replace(/,/g,'').slice(0,2);
  this.value=value;
 });
 input.addEventListener('blur',function(){
  var n=moneyNum(this.value);
  this.value=n?brl2.format(n).replace(/^R\$\s?/,''):'';
 });
}
function id(){return 'me-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)}
function monthOf(d){return String(d||'').slice(0,7)}
function today(){return new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'})}
function currentMonth(){return today().slice(0,7)}
function monthLabel(m){if(!m)return 'Todos os períodos';var p=m.split('-'),d=new Date(Date.UTC(Number(p[0]),Number(p[1])-1,1));return d.toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'})}
function dateLabel(d){if(!d)return '—';var p=String(d).split('-');if(p.length!==3)return d;return p[2]+'/'+p[1]+'/'+p[0]}
var MANAGER_COMMISSION_RATE=.022,COMMISSION_TAX_RATE=.1973,STANDARD_COMMISSION_RATE=.02;
function defaultCondition(product){return String(product||'').toLowerCase().includes('motor')?'motors13':'lar50'}
function conditionConfig(condition){
 var scale=MANAGER_COMMISSION_RATE/STANDARD_COMMISSION_RATE;
 var configs={
  motors13:{product:'Motors',count:13,label:'MOTORS · 13x linear',mode:'13 parcelas lineares',rows:[['Parcelas 01 a 13',MANAGER_COMMISSION_RATE/13,13]]},
  lar100:{product:'Lar',count:11,label:'LAR · 100%',mode:'11 parcelas lineares',rows:[['Parcelas 01 a 11',MANAGER_COMMISSION_RATE/11,11]]},
  lar85:{product:'Lar',count:11,label:'LAR · 85%',mode:'11 parcelas lineares',rows:[['Parcelas 01 a 11',MANAGER_COMMISSION_RATE/11,11]]},
  lar70:{product:'Lar',count:13,label:'LAR · 70%',mode:'13 parcelas lineares',rows:[['Parcelas 01 a 13',MANAGER_COMMISSION_RATE/13,13]]},
  lar50:{product:'Lar',count:13,label:'LAR · 50%',mode:'10x + 2x + 1x',rows:[['Parcelas 01 a 10',.001288*scale,10],['Parcelas 11 e 12',.002374*scale,2],['Parcela 13',.002372*scale,1]]}
 };
 return configs[condition]||configs.lar50;
}
function conditionLabel(condition){return conditionConfig(condition).label}
function commissionExpectedFor(s){return Math.max(0,num(s&&s.credit))*MANAGER_COMMISSION_RATE}
function commissionNetFor(s){return commissionExpectedFor(s)*(1-COMMISSION_TAX_RATE)}
function commissionSchedule(s){
 var cfg=conditionConfig((s&&s.condition)||defaultCondition(s&&s.product)),credit=Math.max(0,num(s&&s.credit));
 return {cfg:cfg,rows:cfg.rows.map(function(r){return {label:r[0],rate:r[1],count:r[2],each:credit*r[1],total:credit*r[1]*r[2]}})};
}
function commissionRateLabel(rate){return (rate*100).toFixed(4).replace('.',',').replace(/0+$/,'').replace(/,$/,'')+'%'}
function moneyRound(v){return Math.round((num(v)+Number.EPSILON)*100)/100}
function addMonthsKey(monthKey,amount){
 var p=String(monthKey||'').split('-'),y=Number(p[0]),m=Number(p[1]);
 if(!y||!m)return '';
 var d=new Date(Date.UTC(y,m-1+Number(amount||0),1));
 return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
}
function commissionInstallments(s){
 var sc=commissionSchedule(s),expected=moneyRound(commissionExpectedFor(s)),out=[],offset=0;
 sc.rows.forEach(function(r){
  for(var i=0;i<r.count;i++){out.push({index:offset+1,monthOffset:offset,rate:r.rate,amount:moneyRound(r.each)});offset++}
 });
 if(out.length){
  var total=moneyRound(out.reduce(function(a,x){return a+x.amount},0));
  out[out.length-1].amount=moneyRound(out[out.length-1].amount+(expected-total));
 }
 return out;
}
function monthlyCommissionProjection(){
 var rows={};
 data.sales.forEach(function(s,saleIndex){
  var start=monthOf(s.date);if(!start)return;
  commissionInstallments(s).forEach(function(inst){
   var k=addMonthsKey(start,inst.monthOffset);if(!k)return;
   if(!rows[k])rows[k]={gross:0,net:0,installments:0,salesMap:{},newSales:0};
   rows[k].gross=moneyRound(rows[k].gross+inst.amount);
   rows[k].net=moneyRound(rows[k].net+inst.amount*(1-COMMISSION_TAX_RATE));
   rows[k].installments+=1;
   rows[k].salesMap[String(s.id||saleIndex)]=true;
   if(inst.monthOffset===0)rows[k].newSales+=1;
  });
 });
 Object.keys(rows).forEach(function(k){rows[k].sales=Object.keys(rows[k].salesMap).length});
 return rows;
}
function scheduleText(s){
 var sc=commissionSchedule(s);
 return sc.rows.map(function(r){return r.label+': '+commissionRateLabel(r.rate)+' · '+brl2.format(r.each)+(r.count>1?' cada':'')}).join(' | ');
}
function renderSaleCommissionPreview(form){
 if(!form||form.dataset.type!=='sale')return;
 var credit=Math.max(0,num(form.elements.credit&&form.elements.credit.value));
 var condition=(form.elements.condition&&form.elements.condition.value)||defaultCondition(form.elements.product&&form.elements.product.value);
 var cfg=conditionConfig(condition),gross=credit*MANAGER_COMMISSION_RATE,net=gross*(1-COMMISSION_TAX_RATE);
 var grossEl=form.querySelector('[data-auto-commission]'),netEl=form.querySelector('[data-auto-net]'),rowsEl=form.querySelector('[data-auto-parcels]');
 if(grossEl)grossEl.textContent=brl2.format(gross);
 if(netEl)netEl.textContent=brl2.format(net);
 if(rowsEl)rowsEl.innerHTML=cfg.rows.map(function(r){
   var each=credit*r[1];
   return '<div class="gm-me-auto-row"><span>'+esc(r[0])+'</span><b>'+esc(commissionRateLabel(r[1]))+' · '+esc(brl2.format(each))+(r[2]>1?' cada':'')+'</b></div>';
 }).join('');
}
function saleStatusClass(s){s=String(s||'').toLowerCase();if(s.includes('cancel')||s.includes('inad'))return 'bad';if(s.includes('contempl')||s.includes('receb'))return 'ok';return 'warn'}
function clientStatusClass(s){s=String(s||'').toLowerCase();if(s.includes('cancel')||s.includes('perd'))return 'bad';if(s.includes('contempl')||s.includes('ativo')||s.includes('cliente'))return 'ok';return 'warn'}
/* GM_ME_CRM_PIPELINE_V2_20261202 */
var PIPELINE_STAGES=[
 {id:'new',label:'Novo Lead',short:'Novo',step:'01'},
 {id:'contact',label:'Contato feito',short:'Contato',step:'02'},
 {id:'meeting',label:'Reunião agendada',short:'Reunião',step:'03'},
 {id:'proposal',label:'Proposta enviada',short:'Proposta',step:'04'},
 {id:'negotiation',label:'Negociação',short:'Negociação',step:'05'},
 {id:'closing',label:'Vai fechar',short:'Vai fechar',step:'06'},
 {id:'won',label:'Fechado',short:'Fechado',step:'07'},
 {id:'lost',label:'Perdido',short:'Perdido',step:'08'}
];
var PIPELINE_ACTIVE_IDS=['new','contact','meeting','proposal','negotiation','closing'];
var PIPELINE_ACTIVE_STAGES=PIPELINE_STAGES.filter(function(x){return PIPELINE_ACTIVE_IDS.includes(x.id)});
var PIPELINE_ARCHIVE_STAGES=PIPELINE_STAGES.filter(function(x){return x.id==='won'||x.id==='lost'});
var PIPELINE_TEMPS={hot:{label:'Quente',icon:'🔥'},warm:{label:'Morno',icon:'🟡'},nurture:{label:'Nutrição',icon:'🔵'},cold:{label:'Parado',icon:'⚫'}};
var PIPELINE_PROBABILITY={new:10,contact:20,meeting:35,proposal:50,negotiation:70,closing:90,won:100,lost:0};
var LOSS_REASONS=['Preço / parcela','Sem dinheiro agora','Não respondeu','Fechou com concorrente','Momento errado','Não entendeu valor','Sem interesse','Outro'];
function stageMeta(stageId){return PIPELINE_STAGES.find(function(x){return x.id===stageId})||PIPELINE_STAGES[0]}
function leadInitials(name){
 var parts=String(name||'Lead').trim().split(/\s+/).filter(Boolean);
 if(!parts.length)return 'LD';
 if(parts.length===1)return parts[0].slice(0,2).toUpperCase();
 return (parts[0][0]+parts[parts.length-1][0]).toUpperCase();
}
function leadFirstName(name){return String(name||'').trim().split(/\s+/)[0]||'tudo bem'}
function nowIso(){return new Date().toISOString()}
function defaultProbability(stage){return Object.prototype.hasOwnProperty.call(PIPELINE_PROBABILITY,stage)?PIPELINE_PROBABILITY[stage]:10}
function normalizeProbability(c){
 var p=Number(c&&c.probability);
 return Number.isFinite(p)&&p>=0&&p<=100?Math.round(p):defaultProbability(normalizeStage(c));
}
function pipelineUrgencyLabel(state){
 if(state==='overdue')return 'Atrasado';
 if(state==='today')return 'Hoje';
 if(state==='future')return 'Agendado';
 if(state==='closed')return 'Concluído';
 return 'Sem agenda';
}
function inferredStage(c){
 var st=String(c&&c.status||'').toLocaleLowerCase('pt-BR');
 if(st.includes('perd')||st.includes('cancel'))return 'lost';
 if(st.includes('cliente ativo')||st.includes('contempl'))return 'won';
 return 'new';
}
function normalizeStage(c){
 var s=String(c&&c.stage||'');
 return PIPELINE_STAGES.some(function(x){return x.id===s})?s:inferredStage(c);
}
function normalizeTemp(c){
 var t=String(c&&c.temperature||'');
 if(PIPELINE_TEMPS[t])return t;
 var s=normalizeStage(c);
 if(s==='closing'||s==='negotiation'||s==='proposal')return 'hot';
 if(s==='new'||s==='contact')return 'warm';
 if(s==='lost')return 'cold';
 return 'nurture';
}
function isOpenLead(c){var s=normalizeStage(c);return s!=='won'&&s!=='lost'}
function actionStamp(c){return String(c&&c.nextContact||'')+(c&&c.nextContactTime?'T'+String(c.nextContactTime):'')}
function actionState(c){
 if(!isOpenLead(c))return 'closed';
 var d=String(c&&c.nextContact||'');if(!d)return 'none';
 var t=today();if(d<t)return 'overdue';if(d===t)return 'today';return 'future';
}
function dateDaysAgo(value){
 var raw=String(value||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))return 0;
 var a=new Date(raw+'T00:00:00Z'),b=new Date(today()+'T00:00:00Z');
 return Math.max(0,Math.floor((b-a)/86400000));
}
function stageDays(c){return dateDaysAgo(c&&c.stageEnteredAt||c&&c.createdAt||today())}
function lastActivityDate(c){
 var dates=[];
 if(c&&c.lastContact)dates.push(String(c.lastContact).slice(0,10));
 if(c&&Array.isArray(c.history))c.history.forEach(function(h){var d=String(h&&h.date||'').slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(d))dates.push(d)});
 if(c&&c.createdAt)dates.push(String(c.createdAt).slice(0,10));
 dates=dates.filter(function(d){return /^\d{4}-\d{2}-\d{2}$/.test(d)}).sort().reverse();
 return dates[0]||'';
}
function inactivityDays(c){var d=lastActivityDate(c);return d?dateDaysAgo(d):0}
function staleState(c){var d=inactivityDays(c);return d>=10?'critical':d>=5?'stale':''}
function datePlusDays(n){
 var d=new Date(today()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+Number(n||0));
 return d.toISOString().slice(0,10);
}
function nextFriday(){
 var d=new Date(today()+'T12:00:00Z'),day=d.getUTCDay(),add=(5-day+7)%7;if(add===0)add=7;
 d.setUTCDate(d.getUTCDate()+add);return d.toISOString().slice(0,10);
}
function pipelineMetrics(){
 var rows=data.clients||[],open=rows.filter(isOpenLead),todayN=0,overdue=0,hot=0,potential=0,forecast=0,forgotten=0;
 open.forEach(function(c){
   potential+=num(c.credit);forecast+=num(c.credit)*(normalizeProbability(c)/100);
   if(normalizeTemp(c)==='hot')hot++;
   var a=actionState(c);if(a==='today')todayN++;if(a==='overdue')overdue++;
   if(inactivityDays(c)>=5)forgotten++;
 });
 return {open:open.length,hot:hot,today:todayN,overdue:overdue,potential:potential,forecast:forecast,forgotten:forgotten,won:rows.filter(function(c){return normalizeStage(c)==='won'}).length,lost:rows.filter(function(c){return normalizeStage(c)==='lost'}).length};
}
function priorityClients(){
 var rank={overdue:0,today:1,future:2,none:3},tempRank={hot:0,warm:1,nurture:2,cold:3};
 return (data.clients||[]).filter(isOpenLead).slice().sort(function(a,b){
   var aa=actionState(a),ba=actionState(b);
   var ar=Object.prototype.hasOwnProperty.call(rank,aa)?rank[aa]:4;
   var br=Object.prototype.hasOwnProperty.call(rank,ba)?rank[ba]:4;
   if(ar!==br)return ar-br;
   var at=actionStamp(a)||'9999',bt=actionStamp(b)||'9999';if(at!==bt)return at.localeCompare(bt);
   var atp=normalizeTemp(a),btp=normalizeTemp(b);
   var atr=Object.prototype.hasOwnProperty.call(tempRank,atp)?tempRank[atp]:4;
   var btr=Object.prototype.hasOwnProperty.call(tempRank,btp)?tempRank[btp]:4;
   if(atr!==btr)return atr-btr;
   return num(b.credit)-num(a.credit);
 });
}
function stageStatus(stage){if(stage==='won')return 'Cliente ativo';if(stage==='lost')return 'Perdido';return 'Em acompanhamento'}
function stageOptions(selected){
 return PIPELINE_STAGES.map(function(x){return '<option value="'+x.id+'" '+(x.id===selected?'selected':'')+'>'+esc(x.label)+'</option>'}).join('');
}
function tempOptions(selected){
 return Object.keys(PIPELINE_TEMPS).map(function(k){var x=PIPELINE_TEMPS[k];return '<option value="'+k+'" '+(k===selected?'selected':'')+'>'+x.icon+' '+esc(x.label)+'</option>'}).join('');
}
function probabilityOptions(selected){
 var values=[10,20,25,35,50,60,70,75,80,90,95,100];
 if(!values.includes(Number(selected)))values.push(Number(selected)||10);
 return values.sort(function(a,b){return a-b}).map(function(v){return '<option value="'+v+'" '+(Number(selected)===v?'selected':'')+'>'+v+'%</option>'}).join('');
}
function lossReasonOptions(selected){
 return '<option value="">Selecione o motivo</option>'+LOSS_REASONS.map(function(x){return '<option '+(x===selected?'selected':'')+'>'+esc(x)+'</option>'}).join('');
}
function addClientHistory(c,text,type){
 if(!Array.isArray(c.history))c.history=[];
 c.history.unshift({date:nowIso(),text:String(text||''),type:String(type||'activity')});
 c.history=c.history.slice(0,60);
}
function originMetrics(){
 var map={};
 (data.clients||[]).forEach(function(c){
   var key=String(c.origin||'Sem origem').trim()||'Sem origem';
   if(!map[key])map[key]={origin:key,total:0,won:0,lost:0,potential:0,forecast:0};
   var x=map[key];x.total++;x.potential+=num(c.credit);x.forecast+=num(c.credit)*(normalizeProbability(c)/100);
   if(normalizeStage(c)==='won')x.won++;if(normalizeStage(c)==='lost')x.lost++;
 });
 return Object.keys(map).map(function(k){var x=map[k];x.rate=x.total?x.won/x.total*100:0;return x}).sort(function(a,b){return b.won-a.won||b.total-a.total||b.potential-a.potential});
}
function funnelMetrics(){
 var previous=0;
 return PIPELINE_ACTIVE_STAGES.map(function(stage,i){
   var rows=(data.clients||[]).filter(function(c){
     var s=normalizeStage(c);if(s==='lost')return false;if(s==='won')return true;
     var idx=PIPELINE_ACTIVE_IDS.indexOf(s);return idx>=i;
   });
   var count=rows.length,conversion=i?(previous?Math.min(100,count/previous*100):0):100;
   previous=count;
   return {stage:stage,count:count,value:rows.reduce(function(a,c){return a+num(c.credit)},0),conversion:conversion};
 });
}
function smartPipelineSummary(m){
 var parts=[];
 if(m.overdue)parts.push(m.overdue+' atrasado'+(m.overdue===1?'':'s'));
 if(m.today)parts.push(m.today+' follow-up'+(m.today===1?'':'s')+' hoje');
 if(m.hot)parts.push(m.hot+' lead'+(m.hot===1?' quente':'s quentes'));
 if(m.forgotten)parts.push(m.forgotten+' sem atividade há 5+ dias');
 return (parts.length?'Hoje: '+parts.join(', ')+'. ':'Pipeline em dia. ')+
   'Forecast ponderado de '+brl.format(m.forecast)+' sobre '+brl.format(m.potential)+' em potencial.';
}
function followupSuggestion(c){
 var first=leadFirstName(c&&c.name),stage=normalizeStage(c),temp=normalizeTemp(c);
 var intro='Oi, '+first+', tudo bem? ';
 var text='';
 if(stage==='new')text='Queria entender melhor seu objetivo e te mostrar uma forma simples de estruturar isso sem compromisso. Quando fica melhor para falarmos alguns minutos?';
 else if(stage==='contact')text='Passando para retomar nosso contato. Pelo que conversamos, acredito que consigo te mostrar um caminho bem objetivo para o que você busca. Posso te explicar hoje?';
 else if(stage==='meeting')text='Só confirmando nosso próximo passo. Separei os pontos principais para deixarmos a conversa bem prática e focada no seu objetivo.';
 else if(stage==='proposal')text='Queria saber o que você achou da simulação que te enviei. Tem algum ponto específico que você queira ajustar para ficar confortável em avançar?';
 else if(stage==='negotiation')text='Estou retomando porque vejo que estamos perto de definir a melhor estrutura. O que falta hoje para você se sentir seguro para avançarmos?';
 else if(stage==='closing')text='Deixei tudo alinhado por aqui. Se estiver de acordo, consigo seguir com você no próximo passo e deixar a contratação encaminhada.';
 else if(stage==='won')text='Obrigado pela confiança. Vou continuar acompanhando de perto para garantir que os próximos passos sejam simples e bem conduzidos.';
 else text='Queria agradecer pelo tempo e entender se faz sentido eu retomar esse assunto mais à frente, em um momento melhor para você.';
 if(temp==='hot'&&isOpenLead(c))text+=' Se preferir, posso resolver tudo de forma bem objetiva por aqui.';
 return intro+text;
}
function copyText(textValue){
 var value=String(textValue||'');
 if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(value);
 var ta=document.createElement('textarea');ta.value=value;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();return Promise.resolve();
}
function prevStageId(stage){
 var i=PIPELINE_ACTIVE_IDS.indexOf(stage);
 return i>0?PIPELINE_ACTIVE_IDS[i-1]:'';
}
function quickActionConfig(action){
 if(action==='today')return {label:'Ligar hoje',nextAction:'Ligar / fazer contato',date:today()};
 if(action==='tomorrow')return {label:'Cobrar amanhã',nextAction:'Cobrar retorno',date:datePlusDays(1)};
 if(action==='simulation')return {label:'Enviar simulação',nextAction:'Enviar simulação',date:today()};
 if(action==='friday')return {label:'Retornar sexta',nextAction:'Retornar / acompanhar decisão',date:nextFriday()};
 return null;
}
function applyQuickAction(clientId,action){
 var c=data.clients.find(function(x){return x.id===clientId}),cfg=quickActionConfig(action);
 if(!c||!cfg)return;
 c.nextAction=cfg.nextAction;c.nextContact=cfg.date;c.nextContactTime=c.nextContactTime||'';c.updatedAt=nowIso();
 addClientHistory(c,'Follow-up rápido: '+cfg.label+' · '+dateLabel(cfg.date),'followup');
 save().then(function(ok){if(ok)toast(cfg.label+' agendado.')});
}
function saveInlineClientField(clientId,field,value){
 var c=data.clients.find(function(x){return x.id===clientId});if(!c)return;
 if(field==='credit')c.credit=Math.max(0,moneyNum(value));
 else if(field==='temperature'&&PIPELINE_TEMPS[value])c.temperature=value;
 else if(field==='probability')c.probability=Math.max(0,Math.min(100,Math.round(num(value))));
 else if(field==='nextContact')c.nextContact=String(value||'');
 else if(field==='nextAction')c.nextAction=String(value||'').slice(0,500);
 else return;
 c.updatedAt=nowIso();addClientHistory(c,'Atualização rápida: '+field,'edit');
 save();
}
function clearPipelineDragState(){
 if(!app)return;
 app.classList.remove('is-pipeline-dragging');
 app.querySelectorAll('.gm-me-lead-card.is-dragging').forEach(function(el){el.classList.remove('is-dragging')});
 app.querySelectorAll('.gm-me-pipe-col.is-drop-target').forEach(function(el){el.classList.remove('is-drop-target')});
 draggingClientId='';dragSourceStage='';
}
function moveClientToStage(clientId,targetStage,source){
 var client=data.clients.find(function(x){return x.id===clientId});
 if(!client||!PIPELINE_STAGES.some(function(x){return x.id===targetStage}))return Promise.resolve(false);
 var oldStage=normalizeStage(client);
 if(oldStage===targetStage)return Promise.resolve(false);
 if(targetStage==='won'){openSaleFromClient(client);return Promise.resolve(true)}
 if(targetStage==='lost'){openModal('loss',client);return Promise.resolve(true)}
 var backup={
   stage:client.stage,status:client.status,temperature:client.temperature,probability:client.probability,
   nextAction:client.nextAction,nextContact:client.nextContact,nextContactTime:client.nextContactTime,
   stageEnteredAt:client.stageEnteredAt,updatedAt:client.updatedAt,archivedAt:client.archivedAt,
   history:Array.isArray(client.history)?client.history.slice():[]
 };
 client.stage=targetStage;client.status=stageStatus(targetStage);client.probability=defaultProbability(targetStage);
 client.stageEnteredAt=nowIso();client.updatedAt=nowIso();client.archivedAt='';
 if(targetStage==='proposal'||targetStage==='negotiation'||targetStage==='closing')client.temperature='hot';
 addClientHistory(client,'Pipeline: '+stageMeta(oldStage).label+' → '+stageMeta(targetStage).label+(source==='drag'?' · movido por arrastar':''),'stage');
 renderClients();
 return save().then(function(ok){
   if(ok){toast('Lead movido para '+stageMeta(targetStage).label+'.');return true}
   Object.keys(backup).forEach(function(k){client[k]=backup[k]});renderClients();return false;
 });
}
function nextStageId(stage){
 var i=PIPELINE_STAGES.findIndex(function(x){return x.id===stage});
 if(i<0)return 'contact';
 if(stage==='won'||stage==='lost'||stage==='closing')return stage;
 return PIPELINE_STAGES[Math.min(i+1,5)].id;
}
function openSaleFromClient(c){
 if(!c)return;
 if(String(c.product||'')==='Serviços'){
   c.stage='won';c.status='Cliente ativo';c.probability=100;c.lastContact=today();c.nextAction='';c.nextContact='';c.nextContactTime='';c.stageEnteredAt=nowIso();c.updatedAt=nowIso();c.archivedAt=nowIso();
   addClientHistory(c,'Lead marcado como fechado. Venda de Serviços deve ser lançada na modalidade Serviços do dashboard.','won');
   return save().then(function(ok){if(ok)toast('Lead fechado. Lance a venda na modalidade Serviços do dashboard.')});
 }
 pendingClientConversionId=c.id;
 openModal('sale',{clientName:c.name||'',product:c.product==='Motors'?'Motors':'Lar',credit:num(c.credit),qty:1,status:'Ativa',note:'Convertido do pipeline pessoal'+(c.note?' · '+c.note:'')});
}
function toast(msg,isError){var e=document.getElementById('gmMeToast');if(!e)return;e.textContent=msg;e.classList.toggle('error',!!isError);e.classList.add('show');clearTimeout(e._t);e._t=setTimeout(function(){e.classList.remove('show')},3200)}
function setLoading(v){if(app)app.classList.toggle('gm-me-loading',!!v)}
function api(url,opt){opt=opt||{};opt.credentials='same-origin';opt.cache='no-store';opt.headers=Object.assign({'content-type':'application/json'},opt.headers||{});return fetch(url,opt).then(async function(r){var b={};try{b=await r.json()}catch(e){}if(!r.ok)throw new Error(b.error||'Não foi possível concluir a operação.');return b})}
function normalize(){
 if(!Array.isArray(data.sales))data.sales=[];
 if(!Array.isArray(data.clients))data.clients=[];
 data.clients.forEach(function(c){
   c.stage=normalizeStage(c);c.temperature=normalizeTemp(c);c.probability=normalizeProbability(c);
   c.origin=String(c.origin||'');c.lossReason=String(c.lossReason||'');c.nextAction=String(c.nextAction||'');
   c.nextContact=String(c.nextContact||'');c.nextContactTime=String(c.nextContactTime||'');c.lastContact=String(c.lastContact||'');
   if(!Array.isArray(c.history))c.history=[];
   if(!c.createdAt)c.createdAt=(c.history.length&&c.history[c.history.length-1].date)||nowIso();
   if(!c.stageEnteredAt)c.stageEnteredAt=c.createdAt;
   if(!c.updatedAt)c.updatedAt=c.createdAt;
   if((c.stage==='won'||c.stage==='lost')&&!c.archivedAt)c.archivedAt=c.updatedAt||nowIso();
   c.status=stageStatus(c.stage);
 });
 data.sales.forEach(function(s){
   s.condition=s.condition||defaultCondition(s.product);
   var cfg=conditionConfig(s.condition);
   if(!s.product||s.product==='Outro')s.product=cfg.product;
   s.commissionExpected=commissionExpectedFor(s);
 });
 if(!data.settings||typeof data.settings!=='object')data.settings={};
 if(!Number.isFinite(Number(data.settings.monthlySalesTarget)))data.settings.monthlySalesTarget=5000000;
 if(!Number.isFinite(Number(data.settings.monthlyCommissionTarget)))data.settings.monthlyCommissionTarget=0;
}
function filteredSales(){return data.sales.filter(function(s){return !period||monthOf(s.date)===period}).sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))})}
function filteredClients(){
 var q=String(clientsQuery||'').trim().toLocaleLowerCase('pt-BR');
 return data.clients.slice().filter(function(c){
   if(clientStageFilter&&normalizeStage(c)!==clientStageFilter)return false;
   if(clientTempFilter&&normalizeTemp(c)!==clientTempFilter)return false;
   if(pipelinePriorityOnly){
     if(!isOpenLead(c))return false;
     var s=normalizeStage(c),a=actionState(c),priority=a==='overdue'||a==='today'||normalizeTemp(c)==='hot'||s==='negotiation'||s==='closing';
     if(!priority)return false;
   }
   if(q){
     var history=(c.history||[]).map(function(h){return h&&h.text||''}).join(' ');
     var hay=[c.name,c.phone,c.product,c.origin,c.nextAction,c.note,c.lossReason,stageMeta(normalizeStage(c)).label,history].join(' ').toLocaleLowerCase('pt-BR');
     if(!hay.includes(q))return false;
   }
   return true;
 }).sort(function(a,b){
   var ao=isOpenLead(a),bo=isOpenLead(b);if(ao!==bo)return ao?-1:1;
   var as=actionStamp(a)||'9999',bs=actionStamp(b)||'9999';if(as!==bs)return as.localeCompare(bs);
   return String(a.name||'').localeCompare(String(b.name||''),'pt-BR');
 });
}
function save(){
 if(saving){saveQueued=true;return Promise.resolve(true)}
 saving=true;setLoading(true);
 var sent=JSON.parse(JSON.stringify(data));
 return api('/api/me',{method:'POST',body:JSON.stringify({action:'replace',revision:revision,data:sent})}).then(function(r){
   revision=r.revision;
   if(!saveQueued)data=r.data||data;
   normalize();render();
   return true;
 }).catch(function(e){toast(e.message,true);return false}).finally(function(){
   saving=false;setLoading(false);
   if(saveQueued){saveQueued=false;setTimeout(function(){save()},0)}
 });
}
function loadWhatsAppStatus(){
 return api('/api/whatsapp/status').then(function(r){waIntegration=Object.assign({},waIntegration,r||{});renderWhatsAppAutomation();return waIntegration}).catch(function(){return waIntegration})
}
function whatsappLeadState(c){
 if(c&&c.waOptOutAt)return {key:'out',label:'Saiu da automação'};
 if(c&&c.waLastInboundAt)return {key:'replied',label:'Respondeu'};
 if(c&&c.waLastOutboundAt)return {key:'sent',label:'Mensagem enviada'};
 if(c&&c.waOptIn&&c.waAutomation)return {key:'queued',label:'Na fila automática'};
 if(c&&c.waOptIn)return {key:'authorized',label:'WhatsApp autorizado'};
 return {key:'off',label:'Sem autorização'};
}
function renderWhatsAppAutomation(){
 var el=document.getElementById('gmMeWhatsAppAutomation');if(!el)return;
 var c=waIntegration.counts||{},configured=!!waIntegration.configured;
 var localAuthorized=(data.clients||[]).filter(function(x){return x.waOptIn&&!x.waOptOutAt}).length;
 var localAutomatic=(data.clients||[]).filter(function(x){return x.waOptIn&&x.waAutomation&&!x.waOptOutAt}).length;
 var localQueued=(data.clients||[]).filter(function(x){return x.waOptIn&&x.waAutomation&&!x.waOptOutAt&&normalizeStage(x)==='new'&&!(Number(x.waAttempts)>0)&&!x.waLastOutboundAt}).length;
 var authorized=Number(c.authorized??localAuthorized),automatic=Number(c.automatic??localAutomatic),queued=Number(c.queued??localQueued);
 el.classList.toggle('ready',configured);
 el.innerHTML='<div class="gm-me-wa-main"><div class="gm-me-wa-icon">WA</div><div><small>WHATSAPP BUSINESS · API OFICIAL</small><h3>'+(configured?'Automação conectada':'Automação pronta para conectar')+'</h3><p>'+(configured?'Somente leads autorizados entram na fila. A primeira mensagem usa template aprovado e as respostas atualizam o Pipeline.':'O CRM já está preparado. Falta apenas conectar as credenciais da Meta para liberar os envios oficiais.')+'</p></div></div>'+
 '<div class="gm-me-wa-stats"><span><b>'+authorized+'</b><small>autorizados</small></span><span><b>'+automatic+'</b><small>automáticos</small></span><span class="'+(queued?'hot':'')+'"><b>'+queued+'</b><small>na fila</small></span><span><b>'+Number(c.replied||0)+'</b><small>responderam</small></span></div>'+
 '<div class="gm-me-wa-actions"><span class="gm-me-wa-status '+(configured?'online':'offline')+'"><i></i>'+(configured?'API oficial conectada':'Aguardando Meta')+'</span><button type="button" class="gm-me-btn '+(configured?'primary':'ghost')+'" id="gmMeWaRun" '+(configured?'':'disabled')+'>Processar fila agora</button></div>';
}
function sendWhatsAppOfficial(clientId){
 var c=data.clients.find(function(x){return x.id===clientId});if(!c)return;
 if(!c.waOptIn||c.waOptOutAt){toast('Este lead não possui autorização ativa para mensagem automática.',true);return}
 setLoading(true);
 api('/api/whatsapp/send',{method:'POST',body:JSON.stringify({clientId:clientId})}).then(function(){
   toast('Mensagem enviada pela API oficial do WhatsApp.');
   return load();
 }).then(loadWhatsAppStatus).catch(function(e){toast(e.message,true)}).finally(function(){setLoading(false)})
}
function runWhatsAppQueue(){
 setLoading(true);
 api('/api/whatsapp/run',{method:'POST',body:'{}'}).then(function(r){
   toast((Number(r.sent)||0)+' mensagem'+(Number(r.sent)===1?' enviada':'s enviadas')+' da fila.');
   return load();
 }).then(loadWhatsAppStatus).catch(function(e){toast(e.message,true)}).finally(function(){setLoading(false)})
}
function metrics(){
 var sales=filteredSales(),sold=sales.reduce(function(a,s){return a+num(s.credit)},0),expected=sales.reduce(function(a,s){return a+commissionExpectedFor(s)},0),received=sales.reduce(function(a,s){return a+num(s.commissionReceived)},0),qty=sales.reduce(function(a,s){return a+Math.max(1,num(s.qty)||1)},0);
 return {sales:sales,sold:sold,expected:expected,received:received,qty:qty,ticket:sales.length?sold/sales.length:0,clients:data.clients.length};
}
function monthSeries(){
 var now=new Date(),out=[];
 for(var i=11;i>=0;i--){var d=new Date(now.getFullYear(),now.getMonth()-i,1),m=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');out.push({m:m,total:data.sales.filter(function(s){return monthOf(s.date)===m}).reduce(function(a,s){return a+num(s.credit)},0)})}
 return out;
}
function salesInMonth(m){return data.sales.filter(function(s){return monthOf(s.date)===m})}
function salesTotalForMonth(m){return salesInMonth(m).reduce(function(a,s){return a+num(s.credit)},0)}
function yearSales(year){return data.sales.filter(function(s){return String(s.date||'').slice(0,4)===String(year)}).reduce(function(a,s){return a+num(s.credit)},0)}
function yearSalesRows(year){return data.sales.filter(function(s){return String(s.date||'').slice(0,4)===String(year)})}
function previousMonthKey(m){return addMonthsKey(m,-1)}
function currentPerformance(){
 var cm=currentMonth(),pm=previousMonthKey(cm),now=new Date(),parts=cm.split('-'),year=Number(parts[0]),month=Number(parts[1]),days=new Date(year,month,0).getDate(),day=Math.min(days,now.getDate());
 var sold=salesTotalForMonth(cm),prev=salesTotalForMonth(pm),target=Math.max(0,num(data.settings.monthlySalesTarget)),remaining=Math.max(0,target-sold),daysLeft=Math.max(0,days-day);
 var pace=daysLeft?remaining/daysLeft:remaining,projection=day?sold/day*days:sold,delta=prev?((sold-prev)/prev)*100:(sold?100:0);
 var yrRows=yearSalesRows(year),yr=yrRows.reduce(function(a,s){return a+num(s.credit)},0),ticket=yrRows.length?yr/yrRows.length:0;
 var monthly={};
 yrRows.forEach(function(s){var m=monthOf(s.date);monthly[m]=(monthly[m]||0)+num(s.credit)});
 var bestKey='',best=0;Object.keys(monthly).forEach(function(k){if(monthly[k]>best){best=monthly[k];bestKey=k}});
 return {cm:cm,pm:pm,sold:sold,prev:prev,target:target,remaining:remaining,days:days,day:day,daysLeft:daysLeft,pace:pace,projection:projection,delta:delta,year:year,yearTotal:yr,yearTicket:ticket,bestKey:bestKey,best:best};
}
function annualPerformance(year){
 var rows=yearSalesRows(year),months=[],monthly={},commission=0,received=0,uniqueClients={};
 for(var m=1;m<=12;m++){var k=year+'-'+String(m).padStart(2,'0');monthly[k]=0}
 rows.forEach(function(s){
   var k=monthOf(s.date);if(monthly[k]!==undefined)monthly[k]+=num(s.credit);
   commission+=commissionExpectedFor(s);
   received+=num(s.commissionReceived);
   var client=String(s.clientName||'').trim().toLocaleLowerCase('pt-BR');
   if(client)uniqueClients[client]=true;
 });
 Object.keys(monthly).forEach(function(k){months.push({m:k,total:monthly[k]})});
 var active=months.filter(function(x){return x.total>0});
 var best=active.length?active.reduce(function(a,x){return x.total>a.total?x:a},{m:'',total:-1}):{m:'',total:0};
 var worst=active.length?active.reduce(function(a,x){return x.total<a.total?x:a},{m:'',total:Infinity}):{m:'',total:0};
 var now=new Date(),currentYear=Number(currentMonth().slice(0,4)),elapsedMonths=year===currentYear?Number(currentMonth().slice(5,7)):12;
 var total=rows.reduce(function(a,s){return a+num(s.credit)},0),avg=elapsedMonths?total/elapsedMonths:0;
 var start=new Date(year,0,1),end=new Date(year+1,0,1),nowDate=year===currentYear?now:end;
 var elapsedDays=Math.max(1,Math.min(Math.ceil((nowDate-start)/86400000)+1,Math.round((end-start)/86400000)));
 var daysInYear=Math.round((end-start)/86400000),annualProjection=year===currentYear?total/elapsedDays*daysInYear:total;
 return {year:year,rows:rows,months:months,total:total,commission:commission,received:received,avg:avg,activeMonths:active.length,best:best,worst:worst,clients:Object.keys(uniqueClients).length,sales:rows.length,projection:annualProjection,elapsedMonths:elapsedMonths};
}
function commissionCashflow(){
 var projection=monthlyCommissionProjection(),cm=currentMonth(),next=addMonthsKey(cm,1),thisGross=num(projection[cm]&&projection[cm].gross),thisNet=num(projection[cm]&&projection[cm].net),nextGross=num(projection[next]&&projection[next].gross);
 var d90=0,d90net=0,y12=0,y12net=0,future=0,futurenet=0;
 for(var i=0;i<12;i++){var k=addMonthsKey(cm,i),x=projection[k]||{};y12+=num(x.gross);y12net+=num(x.net);if(i<3){d90+=num(x.gross);d90net+=num(x.net)}}
 Object.keys(projection).forEach(function(k){if(k>=cm){future+=num(projection[k].gross);futurenet+=num(projection[k].net)}});
 return {projection:projection,cm:cm,next:next,thisGross:thisGross,thisNet:thisNet,nextGross:nextGross,d90:d90,d90net:d90net,y12:y12,y12net:y12net,future:future,futurenet:futurenet};
}
function clientActions(){
 var t=today(),td=new Date(t+'T00:00:00'),week=new Date(td);week.setDate(week.getDate()+7);var weekKey=week.toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
 var overdue=0,todayCount=0,next7=0,noDate=0;
 data.clients.filter(isOpenLead).forEach(function(x){var d=String(x.nextContact||'');if(!d){noDate++;return}if(d<t)overdue++;else if(d===t)todayCount++;else if(d<=weekKey)next7++});
 return {overdue:overdue,today:todayCount,next7:next7,noDate:noDate,total:data.clients.filter(isOpenLead).length};
}
function visibleSales(){
 var q=String(salesQuery||'').trim().toLocaleLowerCase('pt-BR');
 return filteredSales().filter(function(s){
   if(salesProduct&&String(s.product||'')!==salesProduct)return false;
   if(salesStatus&&String(s.status||'')!==salesStatus)return false;
   if(q){var hay=[s.clientName,s.product,s.status,s.note,num(s.credit)].join(' ').toLocaleLowerCase('pt-BR');if(!hay.includes(q))return false}
   return true;
 });
}
function renderProfileHero(){
 var root=document.getElementById('gmMeProfileHero');if(!root)return;
 var p=currentPerformance(),cash=commissionCashflow(),pct=p.target?Math.min(100,p.sold/p.target*100):0;
 var img=document.getElementById('gmMeProfilePhoto'),fallback=document.getElementById('gmMeProfileFallback');
 if(img){
   if(profile.photo){img.src=profile.photo;img.hidden=false;if(fallback)fallback.hidden=true}
   else{img.removeAttribute('src');img.hidden=true;if(fallback)fallback.hidden=false}
 }
 var n=document.getElementById('gmMeProfileName');if(n)n.textContent=profile.name||'Mateus Menezes';
 var r=document.getElementById('gmMeProfileRole');if(r)r.textContent=profile.role||'Gestor Comercial';
 var sold=document.getElementById('gmMeHeroSold');if(sold)sold.textContent=brl.format(p.sold);
 var commission=document.getElementById('gmMeHeroCommission');if(commission)commission.textContent=brl2.format(cash.thisGross);
 var pctEl=document.getElementById('gmMeHeroPct');if(pctEl)pctEl.textContent=pct.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
 var bar=document.getElementById('gmMeHeroBar');if(bar)bar.style.width=pct+'%';
 var periodEl=document.getElementById('gmMeHeroPeriod');if(periodEl)periodEl.textContent='Meta de '+monthLabel(p.cm);
}
function loadProfile(){
 return api('/api/state').then(function(r){
   var s=r&&r.state;
   if(!s||!Array.isArray(s.consultants))return;
   var me=s.consultants.find(function(c){
     return String(c.id||'').toLocaleLowerCase('pt-BR')==='mateus' ||
       String(c.name||'').toLocaleLowerCase('pt-BR').includes('mateus menezes');
   });
   if(!me)return;
   profile.name=String(me.name||'Mateus Menezes');
   profile.role='Gestor Comercial';
   profile.photo=String(me.photo||me.avatar||me.image||'');
   renderProfileHero();
 }).catch(function(){});
}
function renderOverview(){
 renderProfileHero();
 var p=currentPerformance(),cash=commissionCashflow(),actions=clientActions(),m=metrics(),ctarget=num(data.settings.monthlyCommissionTarget);
 var deltaText=p.prev?(p.delta>=0?'↑ ':'↓ ')+Math.abs(p.delta).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% vs. mês anterior':(p.sold?'primeiro mês com produção':'sem produção no mês');
 document.getElementById('gmMeKpis').innerHTML=[
  ['VENDIDO NO ANO',brl.format(p.yearTotal),String(p.year)],
  ['COMISSÃO ESTE MÊS',brl2.format(cash.thisGross),brl2.format(cash.thisNet)+' líquido estimado'],
  ['PRÓXIMO MÊS',brl2.format(cash.nextGross),monthLabel(cash.next)],
  ['PRÓXIMOS 90 DIAS',brl2.format(cash.d90),'fluxo bruto projetado'],
  ['CARTEIRA FUTURA',brl2.format(cash.future),'comissões ainda projetadas'],
  ['TICKET MÉDIO ANO',brl.format(p.yearTicket),deltaText]
 ].map(function(x,i){return '<article class="gm-me-kpi '+(i===1?'focus':'')+'"><small>'+x[0]+'</small><b>'+esc(x[1])+'</b><span>'+esc(x[2])+'</span></article>'}).join('');

 var salePct=p.target?Math.min(100,p.sold/p.target*100):0,comPct=ctarget?Math.min(100,cash.thisGross/ctarget*100):0;
 document.getElementById('gmMeGoals').innerHTML=
  '<div class="gm-me-goal-intel"><div><small>VENDIDO NO MÊS</small><b>'+esc(brl.format(p.sold))+'</b><span>'+esc(deltaText)+'</span></div><div><small>PROJEÇÃO DE FECHAMENTO</small><b>'+esc(brl.format(p.projection))+'</b><span>mantendo o ritmo atual</span></div><div><small>FALTA PARA META</small><b>'+esc(brl.format(p.remaining))+'</b><span>'+(p.daysLeft?esc(brl.format(p.pace))+' por dia nos '+p.daysLeft+' dias restantes':'mês em fechamento')+'</span></div></div>'+
  '<div class="gm-me-progress-item"><div class="gm-me-progress-label"><span>Meta de vendas</span><b>'+(p.target?brl.format(p.sold)+' / '+brl.format(p.target):'Defina sua meta')+'</b></div><div class="gm-me-track"><i style="width:'+salePct+'%"></i></div></div>'+
  (ctarget?'<div class="gm-me-progress-item"><div class="gm-me-progress-label"><span>Meta de comissão</span><b>'+brl2.format(cash.thisGross)+' / '+brl2.format(ctarget)+'</b></div><div class="gm-me-track"><i style="width:'+comPct+'%"></i></div></div>':'');

 var series=monthSeries(),max=Math.max(1,...series.map(function(x){return x.total}));
 document.getElementById('gmMeChart').innerHTML=series.map(function(x){
   var h=Math.max(3,x.total/max*155),pp=x.m.split('-');
   return '<div class="gm-me-bar-wrap" title="'+esc(monthLabel(x.m))+' • '+esc(brl.format(x.total))+'"><span class="gm-me-bar-value">'+(x.total?esc((x.total/1000000).toLocaleString('pt-BR',{maximumFractionDigits:1})+'M'):'0')+'</span><i class="gm-me-bar" style="height:'+h+'px"></i><span class="gm-me-bar-label">'+pp[1]+'/'+pp[0].slice(2)+'</span></div>';
 }).join('');

 var cf=document.getElementById('gmMeCashflowChart');
 if(cf){
   var months=[];for(var i=0;i<8;i++){var k=addMonthsKey(cash.cm,i),x=cash.projection[k]||{};months.push({m:k,total:num(x.gross)})}
   var maxC=Math.max(1,...months.map(function(x){return x.total}));
   cf.innerHTML=months.map(function(x,i){var h=Math.max(3,x.total/maxC*155),pp=x.m.split('-');return '<div class="gm-me-bar-wrap '+(i===0?'current':'')+'" title="'+esc(monthLabel(x.m))+' • '+esc(brl2.format(x.total))+'"><span class="gm-me-bar-value">'+esc(brl2.format(x.total))+'</span><i class="gm-me-bar gm-me-cash-bar" style="height:'+h+'px"></i><span class="gm-me-bar-label">'+pp[1]+'/'+pp[0].slice(2)+'</span></div>'}).join('');
 }
 var cashStats=document.getElementById('gmMeCashflowStats');
 if(cashStats)cashStats.innerHTML='<span><b>'+esc(brl2.format(cash.thisGross))+'</b> este mês</span><span><b>'+esc(brl2.format(cash.nextGross))+'</b> próximo mês</span><span><b>'+esc(brl2.format(cash.y12))+'</b> 12 meses</span>';

 var next=document.getElementById('gmMeNextActions');
 if(next){
   var pr=priorityClients().slice(0,5);
   next.innerHTML=[['Atrasados',actions.overdue,'follow-ups'],['Hoje',actions.today,'contatos'],['Próximos 7 dias',actions.next7,'agendados'],['Sem próxima data',actions.noDate,'leads']].map(function(x,i){return '<button type="button" class="gm-me-action-row '+(i===0&&x[1]?'urgent':'')+'" data-open-tab="clients"><span>'+esc(x[0])+'<small>'+esc(x[2])+'</small></span><b>'+x[1]+'</b></button>'}).join('')+(pr.length?'<div class="gm-me-overview-tasks">'+pr.map(function(c){var a=actionState(c);return '<button type="button" class="gm-me-overview-task '+a+'" data-edit-client="'+esc(c.id)+'"><span><strong>'+esc(c.name||'Lead')+'</strong><small>'+esc(c.nextAction||'Definir próxima ação')+'</small></span><b>'+esc(c.nextContact?dateLabel(c.nextContact)+(c.nextContactTime?' · '+c.nextContactTime:''):'SEM DATA')+'</b></button>'}).join('')+'</div>':'');
 }
 var recent=filteredSales().slice(0,6);
 document.getElementById('gmMeRecent').innerHTML=recent.length?recent.map(function(s){return '<div class="gm-me-list-row"><div><strong>'+esc(s.clientName||'Venda própria')+'</strong><small>'+esc(dateLabel(s.date))+' · '+esc(s.product||'Produto')+'</small></div><b>'+esc(brl.format(num(s.credit)))+'</b></div>'}).join(''):'<div class="gm-me-empty">Nenhuma venda registrada neste período.</div>';
 var record=document.getElementById('gmMeRecord');
 if(record)record.innerHTML='<div class="gm-me-record-main"><small>MELHOR MÊS DO ANO</small><b>'+esc(p.best?brl.format(p.best):'—')+'</b><span>'+esc(p.bestKey?monthLabel(p.bestKey):'Ainda sem recorde')+'</span></div><div class="gm-me-record-side"><small>PRODUÇÃO ATUAL</small><b>'+esc(brl.format(p.sold))+'</b><span>'+(p.best&&p.sold>=p.best?'Novo recorde em andamento':'Referência para superar: '+esc(brl.format(p.best)))+'</span></div>';

 var annual=annualPerformance(p.year),annualCards=document.getElementById('gmMeAnnualCards');
 if(annualCards)annualCards.innerHTML=[
   ['VENDIDO EM '+annual.year,brl.format(annual.total),annual.sales+' venda'+(annual.sales===1?'':'s')],
   ['COMISSÃO GERADA',brl2.format(annual.commission),'2,2% das vendas do ano'],
   ['MÉDIA MENSAL',brl.format(annual.avg),'média em '+annual.elapsedMonths+' mês'+(annual.elapsedMonths===1?'':'es')],
   ['CLIENTES NO ANO',String(annual.clients),'clientes únicos nas vendas'],
   ['MELHOR MÊS',annual.best.total?brl.format(annual.best.total):'—',annual.best.m?monthLabel(annual.best.m):'sem produção'],
   ['PROJEÇÃO DO ANO',brl.format(annual.projection),'mantendo o ritmo acumulado']
 ].map(function(x,i){return '<article class="gm-me-year-kpi '+(i===0||i===5?'focus':'')+'"><small>'+esc(x[0])+'</small><b>'+esc(x[1])+'</b><span>'+esc(x[2])+'</span></article>'}).join('');

 var annualChart=document.getElementById('gmMeAnnualChart');
 if(annualChart){
   var maxY=Math.max(1,...annual.months.map(function(x){return x.total}));
   annualChart.innerHTML=annual.months.map(function(x){
     var h=Math.max(3,x.total/maxY*175),pp=x.m.split('-');
     return '<div class="gm-me-year-bar-wrap" title="'+esc(monthLabel(x.m))+' • '+esc(brl.format(x.total))+'"><span class="gm-me-year-bar-value">'+(x.total?esc((x.total/1000000).toLocaleString('pt-BR',{maximumFractionDigits:2})+'M'):'0')+'</span><i class="gm-me-year-bar" style="height:'+h+'px"></i><span class="gm-me-year-bar-label">'+pp[1]+'</span></div>';
   }).join('');
 }
 var annualDetails=document.getElementById('gmMeAnnualDetails');
 if(annualDetails)annualDetails.innerHTML=
   '<div><small>MENOR MÊS COM PRODUÇÃO</small><b>'+esc(annual.worst.total?brl.format(annual.worst.total):'—')+'</b><span>'+esc(annual.worst.m?monthLabel(annual.worst.m):'sem produção')+'</span></div>'+
   '<div><small>MESES COM PRODUÇÃO</small><b>'+annual.activeMonths+'</b><span>de 12 meses</span></div>'+
   '<div><small>COMISSÃO INFORMADA COMO RECEBIDA</small><b>'+esc(brl2.format(annual.received))+'</b><span>registros do ano</span></div>';
}
function renderSales(){
 var rows=visibleSales(),total=rows.reduce(function(a,s){return a+num(s.credit)},0),commission=rows.reduce(function(a,s){return a+commissionExpectedFor(s)},0);
 var summary=document.getElementById('gmMeSalesSummary');
 if(summary)summary.innerHTML='<span><small>RESULTADOS FILTRADOS</small><b>'+rows.length+'</b></span><span><small>CRÉDITO</small><b>'+esc(brl.format(total))+'</b></span><span><small>COMISSÃO 2,2%</small><b>'+esc(brl2.format(commission))+'</b></span>';
 document.getElementById('gmMeSalesBody').innerHTML=rows.length?rows.map(function(s){
  return '<tr>'+
   '<td>'+esc(dateLabel(s.date))+'</td>'+
   '<td><strong>'+esc(s.clientName||'Cliente não informado')+'</strong>'+(s.sourceId?'<div class="muted">Sincronizada</div>':'')+'</td>'+
   '<td>'+esc(s.product||'—')+'<div class="muted">'+esc(conditionLabel(s.condition||defaultCondition(s.product)))+'</div></td>'+
   '<td class="money">'+esc(brl2.format(num(s.credit)))+'</td>'+
   '<td>'+esc(String(s.qty||1))+'</td>'+
   '<td class="money">'+esc(brl2.format(commissionExpectedFor(s)))+'<div class="muted">2,2% automático</div></td>'+
   '<td class="money">'+esc(brl2.format(num(s.commissionReceived)))+'</td>'+
   '<td><span class="gm-me-chip '+saleStatusClass(s.status)+'">'+esc(s.status||'Ativa')+'</span></td>'+
   '<td><div class="gm-me-actions"><button class="gm-me-icon-btn" data-edit-sale="'+esc(s.id)+'">Editar</button><button class="gm-me-icon-btn" data-del-sale="'+esc(s.id)+'">Excluir</button></div></td>'+
  '</tr>';
 }).join(''):'<tr><td colspan="9"><div class="gm-me-empty">Nenhuma venda encontrada com esses filtros.</div></td></tr>';
}
function leadCardHtml(c){
 var tempKey=normalizeTemp(c),temp=PIPELINE_TEMPS[tempKey],a=actionState(c),phone=String(c.phone||'').replace(/\D/g,''),stageId=normalizeStage(c);
 var stale=staleState(c),days=stageDays(c),inactive=inactivityDays(c),prob=normalizeProbability(c),prev=prevStageId(stageId);
 var menuOpen=openLeadMenuId===c.id,expanded=expandedLeadId===c.id;
 var actionLabel=String(c.nextAction||'Definir próxima ação');
 var schedule=c.nextContact?(dateLabel(c.nextContact)+(c.nextContactTime?' · '+c.nextContactTime:'')):'Sem data';
 return '<article class="gm-me-lead-card gm-me-lead-card-compact '+a+' '+stale+' '+(expanded?'expanded':'')+'" draggable="'+(isOpenLead(c)?'true':'false')+'" data-client-id="'+esc(c.id)+'" data-stage="'+esc(stageId)+'" data-temp="'+tempKey+'" title="'+(isOpenLead(c)?'Clique para expandir ou arraste para mudar de etapa':'Clique para expandir')+'">'+
   '<div class="gm-me-lead-top gm-me-compact-top"><div class="gm-me-lead-person">'+(isOpenLead(c)?'<span class="gm-me-drag-handle" aria-hidden="true">⋮⋮</span>':'')+'<span class="gm-me-lead-avatar">'+esc(leadInitials(c.name))+'</span><div><span class="gm-me-temp-pill '+tempKey+'">'+temp.icon+' '+esc(temp.label)+'</span><h4>'+esc(c.name||'Lead')+'</h4></div></div>'+
   '<div class="gm-me-lead-credit compact"><small>POTENCIAL</small><b>'+esc(brl.format(num(c.credit)))+'</b></div></div>'+
   '<div class="gm-me-compact-meta"><span class="gm-me-compact-prob">'+prob+'%</span><span>'+days+'d na etapa</span>'+(stale?'<span class="stale '+stale+'">'+inactive+'d sem atividade</span>':'')+'</div>'+
   '<div class="gm-me-compact-action '+a+'"><div class="gm-me-compact-action-main"><small>PRÓXIMA AÇÃO</small><strong>'+esc(actionLabel)+'</strong></div><div class="gm-me-compact-action-side"><span class="gm-me-urgency '+a+'">'+esc(pipelineUrgencyLabel(a))+'</span><b>'+esc(schedule)+'</b></div></div>'+
   (expanded?'<div class="gm-me-card-expanded">'+
     '<div class="gm-me-lead-health"><span>'+esc(c.product||'Modalidade não definida')+'</span>'+(c.origin?'<span>'+esc(c.origin)+'</span>':'')+'<span class="stage-age">'+days+'d na etapa</span>'+(stale?'<span class="stale '+stale+'">Sem atividade '+inactive+'d</span>':'')+'<span class="gm-me-wa-lead-state '+whatsappLeadState(c).key+'">'+esc(whatsappLeadState(c).label)+'</span></div>'+
     '<div class="gm-me-prob-row"><span>Chance</span><select data-inline-prob="'+esc(c.id)+'">'+probabilityOptions(prob)+'</select><div class="gm-me-prob-track"><i style="width:'+prob+'%"></i></div><b>'+prob+'%</b></div>'+
     '<div class="gm-me-expanded-edit"><label>Próxima ação<input class="gm-me-inline-action" data-inline-action="'+esc(c.id)+'" value="'+esc(c.nextAction||'')+'" placeholder="Definir próxima ação"></label><label>Data<input type="date" data-inline-date="'+esc(c.id)+'" value="'+esc(c.nextContact||'')+'"></label></div>'+
   '</div>':'')+
   '<div class="gm-me-lead-buttons gm-me-compact-buttons">'+
     (phone?'<button type="button" class="gm-me-icon-btn gm-me-action-whatsapp" data-whatsapp="'+esc(phone)+'">WhatsApp</button>':'')+
     (stageId==='closing'?'<button type="button" class="gm-me-icon-btn gm-me-close-sale" data-convert-client="'+esc(c.id)+'">Fechar</button>':isOpenLead(c)?'<button type="button" class="gm-me-icon-btn gm-me-action-next" data-advance-client="'+esc(c.id)+'">Avançar →</button>':'')+
     '<button type="button" class="gm-me-icon-btn gm-me-expand-btn '+(expanded?'active':'')+'" data-expand-client="'+esc(c.id)+'" aria-label="'+(expanded?'Recolher':'Expandir')+'">'+(expanded?'−':'+')+'</button>'+
     '<button type="button" class="gm-me-icon-btn gm-me-more-btn '+(menuOpen?'active':'')+'" data-card-menu="'+esc(c.id)+'">•••</button>'+
   '</div>'+
   '<div class="gm-me-card-menu '+(menuOpen?'open':'')+'">'+
     (isOpenLead(c)?'<button type="button" data-mark-contacted="'+esc(c.id)+'">✓ Registrar contato</button>':'')+
     '<button type="button" data-edit-client="'+esc(c.id)+'">Editar detalhes</button>'+
     '<button type="button" data-copy-followup="'+esc(c.id)+'">Sugestão de follow-up</button>'+
     (c.waOptIn&&!c.waOptOutAt?'<button type="button" class="gm-me-wa-menu-send" data-wa-send="'+esc(c.id)+'">Enviar pela API oficial</button>':'')+
     (isOpenLead(c)?'<div class="gm-me-card-menu-label">AÇÃO RÁPIDA</div><button type="button" data-quick-action="today" data-client="'+esc(c.id)+'">Ligar hoje</button><button type="button" data-quick-action="tomorrow" data-client="'+esc(c.id)+'">Cobrar amanhã</button><button type="button" data-quick-action="simulation" data-client="'+esc(c.id)+'">Enviar simulação</button><button type="button" data-quick-action="friday" data-client="'+esc(c.id)+'">Retornar sexta</button><button type="button" class="danger" data-lose-client="'+esc(c.id)+'">Marcar como perdido</button>':'')+
   '</div>'+
   (isOpenLead(c)?'<div class="gm-me-mobile-stage-nav"><button type="button" '+(!prev?'disabled':'')+' data-move-prev="'+esc(c.id)+'">← Etapa anterior</button><button type="button" data-move-next="'+esc(c.id)+'">'+(stageId==='closing'?'Fechar':'Próxima etapa')+' →</button></div>':'')+
   '</article>';
}
function renderClients(){
 var rows=filteredClients(),m=pipelineMetrics();
 renderWhatsAppAutomation();
 var summary=document.getElementById('gmMeClientsSummary');
 if(summary)summary.innerHTML=
   '<span data-kpi="active"><small>LEADS ATIVOS</small><b>'+m.open+'</b><em>em acompanhamento</em></span>'+
   '<span data-kpi="hot"><small>LEADS QUENTES</small><b>'+m.hot+'</b><em>maior intenção</em></span>'+
   '<span data-kpi="today" class="'+(m.today?'attention':'')+'"><small>FOLLOW-UPS HOJE</small><b>'+m.today+'</b><em>prioridade do dia</em></span>'+
   '<span data-kpi="overdue" class="'+(m.overdue?'urgent':'')+'"><small>ATRASADOS</small><b>'+m.overdue+'</b><em>pedem ação agora</em></span>'+
   '<span data-kpi="forecast"><small>FORECAST PROVÁVEL</small><b>'+esc(brl.format(m.forecast))+'</b><em>ponderado por chance</em></span>'+
   '<span data-kpi="potential"><small>PIPELINE POTENCIAL</small><b>'+esc(brl.format(m.potential))+'</b><em>crédito em aberto</em></span>';
 var smart=document.getElementById('gmMePipelineSmartSummary');if(smart)smart.innerHTML='<span class="gm-me-smart-pulse"></span><strong>'+esc(smartPipelineSummary(m))+'</strong>';

 document.querySelectorAll('[data-pipeline-view]').forEach(function(b){b.classList.toggle('active',b.dataset.pipelineView===pipelineView)});
 var priorityBtn=document.getElementById('gmMePriorityToggle');if(priorityBtn){priorityBtn.classList.toggle('active',pipelinePriorityOnly);priorityBtn.textContent=pipelinePriorityOnly?'✓ Minha prioridade':'Minha prioridade hoje'}
 var archiveBtn=document.getElementById('gmMeArchiveToggle');if(archiveBtn){archiveBtn.classList.toggle('active',pipelineShowArchive);archiveBtn.textContent='Arquivados · '+(m.won+m.lost)}
 var kanbanWrap=document.getElementById('gmMeKanbanView'),funnelWrap=document.getElementById('gmMeFunnelView'),listPanel=document.getElementById('gmMeListPanel');
 if(kanbanWrap)kanbanWrap.hidden=pipelineView!=='kanban';
 if(funnelWrap)funnelWrap.hidden=pipelineView!=='funnel';
 if(listPanel)listPanel.hidden=!(pipelineView==='list'||pipelineListExpanded);

 var board=document.getElementById('gmMePipelineBoard');
 if(board)board.innerHTML=PIPELINE_ACTIVE_STAGES.map(function(stage){
   var urgencyRank={overdue:0,today:1,future:2,none:3,closed:4},tempRank={hot:0,warm:1,nurture:2,cold:3};
   var stageRows=rows.filter(function(c){return normalizeStage(c)===stage.id}).sort(function(a,b){
     var ar=urgencyRank[actionState(a)]??5,br=urgencyRank[actionState(b)]??5;if(ar!==br)return ar-br;
     var staleA=staleState(a)==='critical'?0:staleState(a)==='stale'?1:2,staleB=staleState(b)==='critical'?0:staleState(b)==='stale'?1:2;if(staleA!==staleB)return staleA-staleB;
     var at=tempRank[normalizeTemp(a)]??4,bt=tempRank[normalizeTemp(b)]??4;if(at!==bt)return at-bt;
     return num(b.credit)-num(a.credit);
   });
   var total=stageRows.reduce(function(a,c){return a+num(c.credit)},0),forecast=stageRows.reduce(function(a,c){return a+num(c.credit)*normalizeProbability(c)/100},0);
   return '<section class="gm-me-pipe-col" data-stage="'+stage.id+'"><div class="gm-me-pipe-accent"></div>'+
     '<div class="gm-me-pipe-head"><div class="gm-me-pipe-title"><span class="gm-me-pipe-step">'+esc(stage.step)+'</span><div><span>'+esc(stage.label)+'</span><small>'+stageRows.length+' lead'+(stageRows.length===1?'':'s')+'</small></div></div><div class="gm-me-pipe-value"><b>'+esc(brl.format(total))+'</b><small>'+esc(brl.format(forecast))+' provável</small></div></div>'+
     '<div class="gm-me-pipe-progress"><i style="width:'+Math.min(100,stageRows.length/Math.max(1,m.open)*100).toFixed(1)+'%"></i></div>'+
     '<div class="gm-me-pipe-list">'+(stageRows.length?stageRows.map(leadCardHtml).join(''):'<div class="gm-me-pipe-empty"><span>Sem leads</span><small>Nenhuma oportunidade nesta etapa com os filtros atuais.</small></div>')+'</div>'+(stageRows.length>3?'<div class="gm-me-pipe-foot">'+stageRows.length+' leads nesta etapa · role para ver todos</div>':'')+'</section>';
 }).join('');

 var funnel=document.getElementById('gmMeFunnelContent');
 if(funnel){var fm=funnelMetrics(),maxCount=Math.max.apply(null,[1].concat(fm.map(function(x){return x.count})));funnel.innerHTML=
   '<div class="gm-me-funnel-summary"><div><small>CONVERSÃO DO FUNIL</small><b>'+(m.open?Math.round(m.won/Math.max(1,m.open+m.won)*100):0)+'%</b><span>leads fechados sobre oportunidades ativas + fechadas</span></div><div><small>FORECAST</small><b>'+esc(brl.format(m.forecast))+'</b><span>chance ponderada de fechamento</span></div><div><small>ESQUECIDOS</small><b>'+m.forgotten+'</b><span>sem atividade há 5+ dias</span></div></div>'+
   fm.map(function(x){var width=Math.max(8,x.count/maxCount*100);return '<div class="gm-me-funnel-row"><div class="gm-me-funnel-label"><span>'+esc(x.stage.step)+'</span><div><b>'+esc(x.stage.label)+'</b><small>'+x.count+' leads · '+esc(brl.format(x.value))+'</small></div></div><div class="gm-me-funnel-bar-wrap"><div class="gm-me-funnel-bar" style="width:'+width+'%"><span>'+x.count+'</span></div></div><div class="gm-me-funnel-conv">'+(x.stage.id==='new'?'BASE':Math.round(x.conversion)+'%')+'</div></div>'}).join('');
 }

 var tasks=document.getElementById('gmMeTodayTasks');
 if(tasks){var pRows=priorityClients().slice(0,12);tasks.innerHTML=pRows.length?pRows.map(function(c){
   var a=actionState(c),temp=PIPELINE_TEMPS[normalizeTemp(c)],stale=staleState(c);
   return '<div class="gm-me-task '+a+' '+stale+'"><div class="gm-me-task-status"><span class="gm-me-task-dot"></span><b>'+esc(pipelineUrgencyLabel(a))+'</b></div><div class="gm-me-task-time"><b>'+(c.nextContactTime?esc(c.nextContactTime):a==='today'?'HOJE':a==='overdue'?'AGORA':'—')+'</b><small>'+esc(c.nextContact?dateLabel(c.nextContact):'sem data')+'</small></div><div class="gm-me-task-main"><strong>'+esc(c.name||'Lead')+'</strong><span>'+esc(c.nextAction||'Definir próxima ação')+' · '+temp.icon+' '+esc(stageMeta(normalizeStage(c)).label)+(stale?' · '+inactivityDays(c)+'d sem atividade':'')+'</span></div><div class="gm-me-task-actions"><button type="button" class="gm-me-icon-btn" data-mark-contacted="'+esc(c.id)+'">Concluir</button><button type="button" class="gm-me-icon-btn gm-me-action-edit" data-edit-client="'+esc(c.id)+'">Abrir</button></div></div>';
 }).join(''):'<div class="gm-me-empty">Nenhuma ação pendente. Seu pipeline está limpo.</div>'}

 var origins=document.getElementById('gmMeOriginInsights');
 if(origins){var om=originMetrics().slice(0,7);origins.innerHTML=om.length?om.map(function(x){return '<div class="gm-me-origin-row"><div><strong>'+esc(x.origin)+'</strong><span>'+x.total+' leads · '+x.won+' fechado'+(x.won===1?'':'s')+'</span></div><div class="gm-me-origin-rate"><b>'+Math.round(x.rate)+'%</b><small>conversão</small></div><div class="gm-me-origin-value"><b>'+esc(brl.format(x.forecast))+'</b><small>forecast</small></div></div>'}).join(''):'<div class="gm-me-empty">Cadastre a origem dos leads para enxergar quais canais convertem mais.</div>'}
 var losses=document.getElementById('gmMeLossInsights');
 if(losses){var lm={};data.clients.filter(function(c){return normalizeStage(c)==='lost'}).forEach(function(c){var k=c.lossReason||'Sem motivo';lm[k]=(lm[k]||0)+1});var lk=Object.keys(lm).sort(function(a,b){return lm[b]-lm[a]});losses.innerHTML=lk.length?lk.slice(0,6).map(function(k){return '<div><span>'+esc(k)+'</span><b>'+lm[k]+'</b></div>'}).join(''):'<div class="gm-me-empty">Nenhuma oportunidade perdida registrada.</div>'}

 var archive=document.getElementById('gmMeArchivePanel');
 if(archive){archive.hidden=!pipelineShowArchive;var ab=document.getElementById('gmMeArchiveBoard');if(ab)ab.innerHTML=PIPELINE_ARCHIVE_STAGES.map(function(stage){var sr=rows.filter(function(c){return normalizeStage(c)===stage.id});return '<section class="gm-me-archive-col '+stage.id+'"><div class="gm-me-archive-head"><div><small>'+esc(stage.label.toUpperCase())+'</small><b>'+sr.length+' oportunidade'+(sr.length===1?'':'s')+'</b></div><span>'+esc(brl.format(sr.reduce(function(a,c){return a+num(c.credit)},0)))+'</span></div><div class="gm-me-archive-list">'+(sr.length?sr.map(leadCardHtml).join(''):'<div class="gm-me-empty">Nenhum registro.</div>')+'</div></section>'}).join('')}

 var body=document.getElementById('gmMeClientsBody');
 if(body)body.innerHTML=rows.length?rows.map(function(c){
  var phone=String(c.phone||'').replace(/\D/g,''),st=stageMeta(normalizeStage(c)),temp=PIPELINE_TEMPS[normalizeTemp(c)],a=actionState(c);
  return '<tr class="gm-me-client-row '+a+'"><td><strong>'+esc(c.name||'Lead')+'</strong><div class="muted">'+temp.icon+' '+esc(temp.label)+(c.origin?' · '+esc(c.origin):'')+'</div></td><td>'+esc(c.phone||'—')+'</td><td>'+esc(c.product||'—')+'</td><td class="money">'+esc(brl2.format(num(c.credit)))+'<div class="muted">'+normalizeProbability(c)+'% · '+esc(brl2.format(num(c.credit)*normalizeProbability(c)/100))+' provável</div></td><td><span class="gm-me-chip '+clientStatusClass(c.status)+'">'+esc(st.label)+'</span><div class="muted">'+stageDays(c)+'d na etapa</div></td><td><strong>'+esc(c.nextAction||'—')+'</strong><div class="muted">'+esc(c.nextContact?dateLabel(c.nextContact)+(c.nextContactTime?' · '+c.nextContactTime:''):'Sem data')+'</div></td><td class="muted">'+esc(c.note||c.lossReason||'—')+'</td><td><div class="gm-me-actions">'+(phone?'<button class="gm-me-icon-btn" data-whatsapp="'+esc(phone)+'">Abrir WhatsApp</button>':'')+(c.waOptIn&&!c.waOptOutAt?'<button class="gm-me-icon-btn gm-me-action-whatsapp" data-wa-send="'+esc(c.id)+'">Enviar oficial</button>':'')+'<button class="gm-me-icon-btn" data-edit-client="'+esc(c.id)+'">Abrir</button><button class="gm-me-icon-btn" data-copy-followup="'+esc(c.id)+'">Follow-up</button></div></td></tr>';
 }).join(''):'<tr><td colspan="8"><div class="gm-me-empty">Nenhum lead encontrado com esses filtros.</div></td></tr>';
 var listToggle=document.getElementById('gmMeListToggle');if(listToggle)listToggle.textContent=pipelineListExpanded?'Ocultar base completa':'Ver base completa';
}
function renderCommission(){
 var cash=commissionCashflow();
 var flow=document.getElementById('gmMeCommissionCashflow');
 if(flow)flow.innerHTML=[
   ['ESTE MÊS',brl2.format(cash.thisGross),brl2.format(cash.thisNet)+' líquido'],
   ['PRÓXIMO MÊS',brl2.format(cash.nextGross),monthLabel(cash.next)],
   ['PRÓXIMOS 90 DIAS',brl2.format(cash.d90),brl2.format(cash.d90net)+' líquido'],
   ['PRÓXIMOS 12 MESES',brl2.format(cash.y12),brl2.format(cash.y12net)+' líquido']
 ].map(function(x,i){return '<article class="gm-me-summary '+(i===0?'focus':'')+'"><small>'+x[0]+'</small><b>'+esc(x[1])+'</b><span>'+esc(x[2])+'</span></article>'}).join('');
 var rows={};
 data.sales.forEach(function(s){var m=monthOf(s.date)||'Sem data';if(!rows[m])rows[m]={expected:0,received:0,sales:0};rows[m].expected+=commissionExpectedFor(s);rows[m].received+=num(s.commissionReceived);rows[m].sales+=1});
 var list=Object.keys(rows).sort().reverse(),totE=data.sales.reduce(function(a,s){return a+commissionExpectedFor(s)},0),totR=data.sales.reduce(function(a,s){return a+num(s.commissionReceived)},0),totNet=data.sales.reduce(function(a,s){return a+commissionNetFor(s)},0);
 document.getElementById('gmMeCommissionSummary').innerHTML=
  '<article class="gm-me-summary"><small>Comissão bruta · 2,2%</small><b>'+esc(brl2.format(totE))+'</b></article>'+
  '<article class="gm-me-summary"><small>Líquido estimado</small><b>'+esc(brl2.format(totNet))+'</b></article>'+
  '<article class="gm-me-summary"><small>Recebido informado</small><b>'+esc(brl2.format(totR))+'</b></article>';
 document.getElementById('gmMeCommissionBody').innerHTML=list.length?list.map(function(k){var x=rows[k];return '<tr><td>'+esc(monthLabel(k))+'</td><td>'+x.sales+'</td><td class="money">'+esc(brl2.format(x.expected))+'</td><td class="money">'+esc(brl2.format(x.received))+'</td><td class="money">'+esc(brl2.format(Math.max(0,x.expected-x.received)))+'</td><td>'+(x.expected?Math.min(100,x.received/x.expected*100).toFixed(0):0)+'%</td></tr>'}).join(''):'<tr><td colspan="6"><div class="gm-me-empty">Sem dados de comissão.</div></td></tr>';
 var detail=document.getElementById('gmMeCommissionSalesBody');
 if(detail)detail.innerHTML=data.sales.length?data.sales.slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))}).map(function(s){
   return '<tr><td>'+esc(dateLabel(s.date))+'</td><td><strong>'+esc(s.clientName||'Venda própria')+'</strong></td><td class="money">'+esc(brl2.format(num(s.credit)))+'</td><td>'+esc(conditionLabel(s.condition||defaultCondition(s.product)))+'</td><td class="money">'+esc(brl2.format(commissionExpectedFor(s)))+'</td><td class="muted">'+esc(scheduleText(s))+'</td></tr>';
 }).join(''):'<tr><td colspan="6"><div class="gm-me-empty">Nenhuma venda para calcular a diluição.</div></td></tr>';
 var monthly=document.getElementById('gmMeMonthlyCommissionBody');
 if(monthly){
  var projection=monthlyCommissionProjection(),months=Object.keys(projection).sort().reverse();
  monthly.innerHTML=months.length?months.map(function(k){var x=projection[k];return '<tr><td><strong>'+esc(monthLabel(k))+'</strong></td><td class="money"><strong>'+esc(brl2.format(x.gross))+'</strong></td><td class="money">'+esc(brl2.format(x.net))+'</td><td>'+x.sales+'</td></tr>'}).join(''):'<tr><td colspan="4"><div class="gm-me-empty">Nenhuma comissão mensal projetada.</div></td></tr>';
 }
}
function renderSettings(){
 var a=document.getElementById('gmMeSalesTarget'),b=document.getElementById('gmMeCommissionTarget');if(a)a.value=num(data.settings.monthlySalesTarget)||'';if(b)b.value=num(data.settings.monthlyCommissionTarget)||'';
 var p=currentPerformance(),cash=commissionCashflow(),root=document.getElementById('gmMeGoalIntelligence');
 if(root)root.innerHTML='<article><small>VENDIDO NO MÊS</small><b>'+esc(brl.format(p.sold))+'</b><span>'+(p.target?Math.min(100,p.sold/p.target*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% da meta':'sem meta definida')+'</span></article>'+
 '<article><small>FALTA PARA META</small><b>'+esc(brl.format(p.remaining))+'</b><span>'+p.daysLeft+' dias restantes</span></article>'+
 '<article><small>RITMO NECESSÁRIO</small><b>'+esc(brl.format(p.pace))+'</b><span>por dia até o fim do mês</span></article>'+
 '<article><small>PROJEÇÃO ATUAL</small><b>'+esc(brl.format(p.projection))+'</b><span>'+(p.target?(p.projection>=p.target?'ritmo acima da meta':'ritmo abaixo da meta'):'configure sua meta')+'</span></article>'+
 '<article><small>COMISSÃO DO MÊS</small><b>'+esc(brl2.format(cash.thisGross))+'</b><span>'+esc(brl2.format(cash.thisNet))+' líquido estimado</span></article>'+
 '<article><small>RECORDE DO ANO</small><b>'+esc(p.best?brl.format(p.best):'—')+'</b><span>'+esc(p.bestKey?monthLabel(p.bestKey):'sem histórico')+'</span></article>';
}
function render(){
 normalize();
 document.querySelectorAll('.gm-me-tab').forEach(function(b){b.classList.toggle('active',b.dataset.meTab===active)});
 document.querySelectorAll('.gm-me-view').forEach(function(v){v.classList.toggle('active',v.id==='gmMeView-'+active)});
 var sel=document.getElementById('gmMePeriod');if(sel&&sel.value!==period)sel.value=period;
 renderOverview();renderSales();renderClients();renderCommission();renderSettings();
}
function openModal(type,item){
 var modal=document.getElementById('gmMeModal'),body=document.getElementById('gmMeModalBody'),title=document.getElementById('gmMeModalTitle');
 if(type==='sale'){
  item=item||{};title.textContent=item.id?'Editar venda própria':'Nova venda própria';
  var initialCondition=item.condition||defaultCondition(item.product);
  body.innerHTML='<form id="gmMeForm" data-type="sale" data-id="'+esc(item.id||'')+'"><div class="gm-me-form-grid">'+
   '<div class="gm-me-field"><label>Data</label><input class="gm-me-input" name="date" type="date" required value="'+esc(item.date||today())+'"></div>'+
   '<div class="gm-me-field"><label>Cliente</label><input class="gm-me-input" name="clientName" placeholder="Nome do cliente" value="'+esc(item.clientName||'')+'"></div>'+
   '<div class="gm-me-field"><label>Produto</label><select class="gm-me-select" name="product"><option '+(item.product==='Lar'||!item.product?'selected':'')+'>Lar</option><option '+(item.product==='Motors'?'selected':'')+'>Motors</option></select></div>'+
   '<div class="gm-me-field"><label>Condição / diluição</label><select class="gm-me-select" name="condition"><option value="motors13" '+(initialCondition==='motors13'?'selected':'')+'>MOTORS · 13x linear</option><option value="lar100" '+(initialCondition==='lar100'?'selected':'')+'>LAR · 100% · 11x</option><option value="lar85" '+(initialCondition==='lar85'?'selected':'')+'>LAR · 85% · 11x</option><option value="lar70" '+(initialCondition==='lar70'?'selected':'')+'>LAR · 70% · 13x</option><option value="lar50" '+(initialCondition==='lar50'?'selected':'')+'>LAR · 50% · 10x + 2x + 1x</option></select></div>'+
   '<div class="gm-me-field"><label>Crédito vendido</label><input class="gm-me-input" name="credit" type="number" min="0" step="0.01" required value="'+esc(num(item.credit)||'')+'"></div>'+
   '<div class="gm-me-field"><label>Quantidade de cotas</label><input class="gm-me-input" name="qty" type="number" min="1" step="1" value="'+esc(Math.max(1,num(item.qty)||1))+'"></div>'+
   '<div class="gm-me-field"><label>Status</label><select class="gm-me-select" name="status"><option '+(item.status==='Ativa'||!item.status?'selected':'')+'>Ativa</option><option '+(item.status==='Contemplada'?'selected':'')+'>Contemplada</option><option '+(item.status==='Cancelada'?'selected':'')+'>Cancelada</option></select></div>'+
   '<div class="gm-me-field"><label>Comissão recebida até agora (R$)</label><input class="gm-me-input" name="commissionReceived" type="number" min="0" step="0.01" value="'+esc(num(item.commissionReceived)||'')+'"></div>'+
   '<div class="gm-me-field full"><div class="gm-me-auto-commission"><div class="gm-me-auto-head"><div><small>COMISSÃO AUTOMÁTICA DE GESTOR</small><strong>2,2% sobre o crédito</strong></div><div><small>BRUTO PREVISTO</small><b data-auto-commission>R$ 0,00</b></div><div><small>LÍQUIDO ESTIMADO</small><b data-auto-net>R$ 0,00</b></div></div><div class="gm-me-auto-parcels" data-auto-parcels></div><p>Mesma regra de diluição da aba Comissionamento. O líquido usa a mesma dedução estimada de 19,73% (NF + ISS).</p></div></div>'+
   '<div class="gm-me-field full"><label>Observação</label><textarea class="gm-me-textarea" name="note" placeholder="Informações importantes da venda">'+esc(item.note||'')+'</textarea></div>'+
   '</div><div class="gm-me-modal-actions"><button type="button" class="gm-me-btn ghost" data-close-modal>Cancelar</button><button type="submit" class="gm-me-btn primary">Salvar venda</button></div></form>';
  setTimeout(function(){var form=document.getElementById('gmMeForm');renderSaleCommissionPreview(form)},0);
 }else if(type==='loss'){
  item=item||{};title.textContent='Registrar perda';
  body.innerHTML='<form id="gmMeForm" data-type="loss" data-id="'+esc(item.id||'')+'">'+
   '<div class="gm-me-loss-box"><small>ENCERRAR OPORTUNIDADE</small><h4>'+esc(item.name||'Lead')+'</h4><p>Registrar o motivo ajuda a entender onde as oportunidades estão sendo perdidas.</p></div>'+
   '<div class="gm-me-form-grid"><div class="gm-me-field full"><label>Motivo da perda</label><select class="gm-me-select" name="lossReason" required>'+lossReasonOptions(item.lossReason||'')+'</select></div>'+
   '<div class="gm-me-field full"><label>Observação final</label><textarea class="gm-me-textarea" name="lossNote" placeholder="Contexto opcional sobre a perda"></textarea></div></div>'+
   '<div class="gm-me-modal-actions"><button type="button" class="gm-me-btn ghost" data-close-modal>Cancelar</button><button type="submit" class="gm-me-btn danger">Mover para Perdido</button></div></form>';
 }else{
  item=item||{};title.textContent=item.id?'Lead · '+(item.name||'Editar'):'Novo lead';
  var selectedStage=normalizeStage(item),selectedTemp=normalizeTemp(item),prob=normalizeProbability(item);
  var historyHtml=item.id?'<div class="gm-me-client-timeline"><div class="gm-me-client-timeline-head"><div><small>HISTÓRICO</small><h4>Timeline do relacionamento</h4></div><span>'+((item.history||[]).length)+' registros</span></div>'+
   ((item.history||[]).length?(item.history||[]).slice(0,20).map(function(h){var d=String(h.date||'');return '<div class="gm-me-timeline-item"><i></i><div><b>'+esc(h.text||'Atividade')+'</b><span>'+esc(d?new Date(d).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'')+'</span></div></div>'}).join(''):'<div class="gm-me-timeline-empty">Ainda não há atividades registradas.</div>')+'</div>':'';
  var suggestion=item.id?followupSuggestion(item):'';
  body.innerHTML='<form id="gmMeForm" data-type="client" data-id="'+esc(item.id||'')+'"><div class="gm-me-form-grid">'+
   '<div class="gm-me-field"><label>Nome</label><input class="gm-me-input" name="name" required value="'+esc(item.name||'')+'"></div>'+
   '<div class="gm-me-field"><label>Telefone / WhatsApp</label><input class="gm-me-input" name="phone" placeholder="(11) 99999-9999" value="'+esc(item.phone||'')+'"></div>'+
   '<div class="gm-me-field"><label>Modalidade</label><select class="gm-me-select" name="product"><option value="">Não definida</option><option '+(item.product==='Lar'?'selected':'')+'>Lar</option><option '+(item.product==='Motors'?'selected':'')+'>Motors</option><option '+(item.product==='Serviços'?'selected':'')+'>Serviços</option></select></div>'+
   '<div class="gm-me-field"><label>Crédito / potencial</label><input class="gm-me-input" name="credit" type="text" inputmode="numeric" autocomplete="off" data-brl-money placeholder="500.000,00" value="'+esc(moneyInput(item.credit))+'"></div>'+
   '<div class="gm-me-field"><label>Etapa do pipeline</label><select class="gm-me-select" name="stage">'+stageOptions(selectedStage)+'</select></div>'+
   '<div class="gm-me-field"><label>Temperatura</label><select class="gm-me-select" name="temperature">'+tempOptions(selectedTemp)+'</select></div>'+
   '<div class="gm-me-field"><label>Chance de fechamento</label><select class="gm-me-select" name="probability">'+probabilityOptions(prob)+'</select></div>'+
   '<div class="gm-me-field"><label>Origem do lead</label><input class="gm-me-input" name="origin" list="gmMeOriginList" placeholder="Indicação, Instagram, prospecção..." value="'+esc(item.origin||'')+'"><datalist id="gmMeOriginList"><option>Indicação</option><option>Instagram</option><option>Prospecção</option><option>Cliente antigo</option><option>Networking</option><option>Evento</option><option>WhatsApp</option><option>Outro</option></datalist></div>'+
   '<div class="gm-me-field"><label>Último contato</label><input class="gm-me-input" name="lastContact" type="date" value="'+esc(item.lastContact||'')+'"></div>'+
   '<div class="gm-me-field"><label>Motivo da perda</label><select class="gm-me-select" name="lossReason">'+lossReasonOptions(item.lossReason||'')+'</select></div>'+
   '<div class="gm-me-field full"><label>Próxima ação</label><input class="gm-me-input" name="nextAction" placeholder="Ex.: ligar, cobrar retorno, enviar simulação..." value="'+esc(item.nextAction||'')+'"></div>'+
   '<div class="gm-me-field"><label>Data do próximo contato</label><input class="gm-me-input" name="nextContact" type="date" value="'+esc(item.nextContact||'')+'"></div>'+
   '<div class="gm-me-field"><label>Horário</label><input class="gm-me-input" name="nextContactTime" type="time" value="'+esc(item.nextContactTime||'')+'"></div>'+
   '<div class="gm-me-field full"><div class="gm-me-quick-actions"><small>ATALHOS DE FOLLOW-UP</small><div><button type="button" class="gm-me-chip-btn" data-form-quick="today">Ligar hoje</button><button type="button" class="gm-me-chip-btn" data-form-quick="tomorrow">Cobrar amanhã</button><button type="button" class="gm-me-chip-btn" data-form-quick="simulation">Enviar simulação</button><button type="button" class="gm-me-chip-btn" data-form-quick="friday">Retornar sexta</button></div></div></div>'+
   '<div class="gm-me-field full"><div class="gm-me-wa-consent"><div class="gm-me-wa-consent-head"><div><small>WHATSAPP AUTOMÁTICO · CONSENTIMENTO</small><strong>Contato pela API oficial</strong><p>Só marque quando o lead realmente autorizou receber mensagens no WhatsApp.</p></div><span class="gm-me-wa-legal">OPT-IN</span></div><label class="gm-me-wa-check"><input type="checkbox" name="waOptIn" '+(item.waOptIn&&!item.waOptOutAt?'checked':'')+'><span><b>Este lead autorizou contato pelo WhatsApp</b><small>Registra o consentimento na base e libera o envio oficial.</small></span></label><div class="gm-me-wa-consent-grid"><label>Origem do consentimento<input class="gm-me-input" name="waOptInSource" placeholder="Ex.: formulário, indicação, conversa presencial" value="'+esc(item.waOptInSource||'')+'"></label><label class="gm-me-wa-check compact"><input type="checkbox" name="waAutomation" '+(item.waAutomation&&!item.waOptOutAt?'checked':'')+'><span><b>Incluir na fila automática</b><small>Uma primeira mensagem automática; depois a resposta entra no Pipeline.</small></span></label></div>'+(item.waOptOutAt?'<div class="gm-me-wa-optout">Este contato pediu para sair da automação em '+esc(new Date(item.waOptOutAt).toLocaleString('pt-BR'))+'. Reative somente com novo consentimento explícito.</div>':'')+'</div></div>'+
   '<div class="gm-me-field full"><label>Observação</label><textarea class="gm-me-textarea" name="note" placeholder="O que foi conversado, objeções, contexto e próximos passos...">'+esc(item.note||'')+'</textarea></div>'+
   (item.id?'<div class="gm-me-field full"><div class="gm-me-followup-assistant"><div><small>ASSISTENTE DE FOLLOW-UP</small><strong>Sugestão pronta com base neste lead</strong><p>'+esc(suggestion)+'</p></div><button type="button" class="gm-me-btn ghost" data-copy-followup="'+esc(item.id)+'">Copiar mensagem</button></div></div>':'')+
   '</div>'+historyHtml+'<div class="gm-me-modal-actions"><button type="button" class="gm-me-btn ghost" data-close-modal>Cancelar</button><button type="submit" class="gm-me-btn primary">Salvar lead</button></div></form>';

 }
 modal.classList.add('open');
 setTimeout(function(){
  bindMoneyField(body.querySelector('[data-brl-money]'));
  body.querySelector('input,select,textarea')?.focus();
 },40);
}
function closeModal(){document.getElementById('gmMeModal')?.classList.remove('open')}
function submitForm(form){
 var fd=new FormData(form),type=form.dataset.type,editId=form.dataset.id,obj={};
 fd.forEach(function(v,k){obj[k]=v});
 if(type==='sale'){
  obj.id=editId||id();obj.credit=Math.max(0,num(obj.credit));obj.qty=Math.max(1,Math.round(num(obj.qty)||1));obj.condition=obj.condition||defaultCondition(obj.product);obj.product=conditionConfig(obj.condition).product;obj.commissionExpected=obj.credit*MANAGER_COMMISSION_RATE;obj.commissionReceived=Math.max(0,num(obj.commissionReceived));
  var old=data.sales.find(function(x){return x.id===editId});if(old&&old.sourceId)obj.sourceId=old.sourceId;
  if(editId)data.sales=data.sales.map(function(x){return x.id===editId?Object.assign({},x,obj):x});else data.sales.push(obj);
  if(!editId&&pendingClientConversionId){
    var lead=data.clients.find(function(x){return x.id===pendingClientConversionId});
    if(lead){
      lead.stage='won';lead.status='Cliente ativo';lead.probability=100;lead.lastContact=today();lead.nextAction='';lead.nextContact='';lead.nextContactTime='';
      lead.stageEnteredAt=nowIso();lead.updatedAt=nowIso();lead.archivedAt=nowIso();
      addClientHistory(lead,'Venda fechada e convertida para Minhas Vendas.','won');
    }
    pendingClientConversionId='';
  }
 }else if(type==='loss'){
  var lost=data.clients.find(function(x){return x.id===editId});
  if(!lost){toast('Lead não encontrado.',true);return}
  if(!obj.lossReason){toast('Escolha o motivo da perda.',true);return}
  var oldStage=normalizeStage(lost);
  lost.stage='lost';lost.status='Perdido';lost.probability=0;lost.lossReason=String(obj.lossReason||'');
  lost.nextAction='';lost.nextContact='';lost.nextContactTime='';lost.stageEnteredAt=nowIso();lost.updatedAt=nowIso();lost.archivedAt=nowIso();
  addClientHistory(lost,'Oportunidade perdida · '+lost.lossReason+(obj.lossNote?' · '+obj.lossNote:''),'lost');
  closeModal();save().then(function(ok){if(ok)toast('Lead arquivado como perdido.')});return;
 }else{
  obj.id=editId||id();obj.credit=Math.max(0,moneyNum(obj.credit));obj.stage=normalizeStage(obj);obj.temperature=normalizeTemp(obj);obj.probability=Math.max(0,Math.min(100,Math.round(num(obj.probability)||defaultProbability(obj.stage))));obj.status=stageStatus(obj.stage);
  obj.origin=String(obj.origin||'');obj.lossReason=String(obj.lossReason||'');obj.nextAction=String(obj.nextAction||'');obj.nextContact=String(obj.nextContact||'');obj.nextContactTime=String(obj.nextContactTime||'');obj.lastContact=String(obj.lastContact||'');
  obj.waOptIn=fd.get('waOptIn')==='on';obj.waAutomation=fd.get('waAutomation')==='on';obj.waOptInSource=String(obj.waOptInSource||'').slice(0,180);
  if(obj.waAutomation&&!obj.waOptIn){toast('Para ativar a automação, confirme primeiro que o lead autorizou contato pelo WhatsApp.',true);return}
  var current=data.clients.find(function(x){return x.id===editId}),now=nowIso();
  var waCarry=['waStatus','waLastOutboundAt','waLastInboundAt','waConversationOpenUntil','waLastMessageId','waAttempts','waLastError','waDeliveryStatus'];
  if(current)waCarry.forEach(function(k){obj[k]=current[k]||((k==='waAttempts')?0:'')});
  if(obj.waOptIn){
    obj.waOptInAt=(current&&current.waOptInAt)||now;
    obj.waOptOutAt='';
    if(!obj.waOptInSource)obj.waOptInSource=(current&&current.waOptInSource)||'Registro manual no CRM';
  }else{
    obj.waAutomation=false;obj.waOptInAt='';
    obj.waOptOutAt=current&&current.waOptIn?now:(current&&current.waOptOutAt)||'';
  }
  if(obj.stage==='lost'&&!obj.lossReason){toast('Escolha o motivo da perda.',true);return}
  if(current){
    obj.history=Array.isArray(current.history)?current.history.slice():[];
    obj.createdAt=current.createdAt||now;
    obj.stageEnteredAt=current.stageEnteredAt||obj.createdAt;
    obj.archivedAt=current.archivedAt||'';
    if(normalizeStage(current)!==obj.stage){
      obj.stageEnteredAt=now;obj.probability=defaultProbability(obj.stage);
      addClientHistory(obj,'Etapa alterada de '+stageMeta(normalizeStage(current)).label+' para '+stageMeta(obj.stage).label,'stage');
    }
    if(obj.stage==='won'||obj.stage==='lost')obj.archivedAt=obj.archivedAt||now;else obj.archivedAt='';
    obj.updatedAt=now;
    data.clients=data.clients.map(function(x){return x.id===editId?Object.assign({},x,obj):x});
  }else{
    obj.history=[];obj.createdAt=now;obj.stageEnteredAt=now;obj.updatedAt=now;obj.archivedAt=(obj.stage==='won'||obj.stage==='lost')?now:'';
    addClientHistory(obj,'Lead criado no pipeline em '+stageMeta(obj.stage).label,'created');data.clients.push(obj);
  }
 }
 closeModal();save().then(function(ok){if(ok)toast(type==='sale'?'Venda salva.':'Lead salvo.')});
}
function syncOwnSales(){
 setLoading(true);
 api('/api/state').then(function(r){
  var s=r.state;if(!s||!Array.isArray(s.sales)||!Array.isArray(s.consultants))throw new Error('A base principal ainda não está disponível.');
  var me=s.consultants.find(function(c){return String(c.id||'').toLowerCase()==='mateus'||String(c.name||'').toLocaleLowerCase('pt-BR').includes('mateus menezes')});
  if(!me)throw new Error('Não encontrei seu cadastro na equipe.');
  var own=s.sales.filter(function(x){return x.consultantId===me.id}),added=0,updated=0;
  own.forEach(function(x){
   var sourceId=String(x.id||''),raw=String(x.product||'').toLowerCase(),product=raw.includes('motor')?'Motors':raw.includes('lar')?'Lar':'Outro';
   var found=data.sales.find(function(y){return String(y.sourceId||'')===sourceId});
   if(found){
    var nextCredit=Math.max(0,num(x.amount)),nextQty=Math.max(1,Math.round(num(x.qty)||1)),nextDate=x.date||found.date||today();
    var nextCondition=found.condition||defaultCondition(product);var nextCommission=nextCredit*MANAGER_COMMISSION_RATE;if(found.credit!==nextCredit||found.qty!==nextQty||found.date!==nextDate||found.product!==product||found.condition!==nextCondition||found.commissionExpected!==nextCommission){found.credit=nextCredit;found.qty=nextQty;found.date=nextDate;found.product=product;found.condition=nextCondition;found.commissionExpected=nextCommission;updated++}
   }else{
    var newCredit=Math.max(0,num(x.amount)),newCondition=defaultCondition(product);data.sales.push({id:id(),sourceId:sourceId,date:x.date||today(),clientName:'',product:product,condition:newCondition,credit:newCredit,qty:Math.max(1,Math.round(num(x.qty)||1)),status:'Ativa',commissionExpected:newCredit*MANAGER_COMMISSION_RATE,commissionReceived:0,note:String(x.note||'')});added++;
   }
  });
  if(!added&&!updated){toast('Suas vendas do dashboard já estão sincronizadas.');return false}
  return save().then(function(ok){if(ok)toast((added?added+' nova'+(added===1?' venda':'s vendas'):'')+(added&&updated?' e ':'')+(updated?updated+' atualizada'+(updated===1?'':'s'):'')+'.');return ok})
 }).catch(function(e){toast(e.message,true)}).finally(function(){setLoading(false)})
}
function build(){
 if(app)return;
 app=document.createElement('section');app.id='gmMeApp';app.setAttribute('aria-hidden','true');
 app.innerHTML=
 '<div class="gm-me-shell">'+
  '<header class="gm-me-top"><div class="gm-me-brand"><small>ÁREA PRIVADA DO GESTOR</small><h1>EU · Painel Pessoal</h1><p>Suas vendas, comissão, clientes e metas em uma única base.</p></div><div class="gm-me-top-actions"><button class="gm-me-btn" id="gmMeSync">↻ Sincronizar vendas</button><button class="gm-me-btn primary" id="gmMeAddSale">+ Venda</button><button class="gm-me-btn primary" id="gmMeAddClient">+ Lead</button><button class="gm-me-btn gm-me-close" id="gmMeClose" aria-label="Fechar">×</button></div></header>'+
  '<main class="gm-me-wrap">'+
   '<div class="gm-me-toolbar"><div class="gm-me-tabs"><button class="gm-me-tab active" data-me-tab="overview">Visão Geral</button><button class="gm-me-tab" data-me-tab="sales">Minhas Vendas</button><button class="gm-me-tab" data-me-tab="commission">Comissões</button><button class="gm-me-tab" data-me-tab="clients">Pipeline</button><button class="gm-me-tab" data-me-tab="goals">Metas</button></div><div class="gm-me-period"><label>Período</label><select class="gm-me-select" id="gmMePeriod"></select></div></div>'+
   '<section class="gm-me-view active" id="gmMeView-overview"><section class="gm-me-profile-hero" id="gmMeProfileHero"><div class="gm-me-profile-portrait"><div class="gm-me-profile-ring"><img id="gmMeProfilePhoto" alt="Mateus Menezes" hidden><div id="gmMeProfileFallback" class="gm-me-profile-fallback">MM</div></div></div><div class="gm-me-profile-copy"><small>GESTÃO MENEZES · PERFORMANCE PESSOAL</small><h2 id="gmMeProfileName">Mateus Menezes</h2><p id="gmMeProfileRole">Gestor Comercial</p><div class="gm-me-profile-progress"><div class="gm-me-profile-progress-top"><span id="gmMeHeroPeriod">Meta do mês</span><b id="gmMeHeroPct">0%</b></div><div class="gm-me-profile-track"><i id="gmMeHeroBar"></i></div></div></div><div class="gm-me-profile-stats"><article><small>VENDIDO NO MÊS</small><b id="gmMeHeroSold">R$ 0</b></article><article><small>COMISSÃO ESTE MÊS</small><b id="gmMeHeroCommission">R$ 0</b></article></div></section><div class="gm-me-kpis" id="gmMeKpis"></div><div class="gm-me-grid gm-me-grid-balanced"><article class="gm-me-card"><div class="gm-me-card-head"><div><h2>Evolução das vendas</h2><p>Últimos 12 meses da sua produção própria</p></div></div><div class="gm-me-chart" id="gmMeChart"></div></article><article class="gm-me-card gm-me-cash-card"><div class="gm-me-card-head"><div><h2>Minha renda de comissão</h2><p>Fluxo previsto dos próximos 8 meses</p></div><button class="gm-me-btn ghost" data-open-tab="commission">Detalhar</button></div><div class="gm-me-cashflow-stats" id="gmMeCashflowStats"></div><div class="gm-me-chart gm-me-cashflow-chart" id="gmMeCashflowChart"></div></article></div><div class="gm-me-grid"><article class="gm-me-card"><div class="gm-me-card-head"><div><h2>Ritmo da meta</h2><p>Quanto falta e onde seu ritmo atual te leva</p></div><button class="gm-me-btn ghost" data-open-tab="goals">Ajustar meta</button></div><div id="gmMeGoals"></div></article><article class="gm-me-card"><div class="gm-me-card-head"><div><h2>Próximas ações</h2><p>O que merece sua atenção comercial agora</p></div><button class="gm-me-btn ghost" data-open-tab="clients">Ver clientes</button></div><div class="gm-me-next-actions" id="gmMeNextActions"></div></article></div><div class="gm-me-grid"><article class="gm-me-card"><div class="gm-me-card-head"><div><h2>Vendas recentes</h2><p>Últimos lançamentos do período selecionado</p></div><button class="gm-me-btn ghost" data-open-tab="sales">Ver todas</button></div><div class="gm-me-list" id="gmMeRecent"></div></article><article class="gm-me-card"><div class="gm-me-card-head"><div><h2>Performance pessoal</h2><p>Seu recorde e sua produção atual</p></div></div><div class="gm-me-record" id="gmMeRecord"></div></article></div><section class="gm-me-year-section"><div class="gm-me-year-head"><div><small>VISÃO ANUAL</small><h2>2026 em números</h2><p>Sua produção própria consolidada, sem depender do filtro mensal.</p></div><span class="gm-me-year-badge">ANO EM CURSO</span></div><div class="gm-me-year-kpis" id="gmMeAnnualCards"></div><div class="gm-me-year-grid"><article class="gm-me-year-chart-card"><div class="gm-me-card-head"><div><h2>Evolução mês a mês</h2><p>Crédito vendido ao longo do ano</p></div></div><div class="gm-me-year-chart" id="gmMeAnnualChart"></div></article><article class="gm-me-year-details" id="gmMeAnnualDetails"></article></div></section></section>'+
   '<section class="gm-me-view" id="gmMeView-sales"><div class="gm-me-section-head"><div><h2>Minhas Vendas</h2><p>Consulte, filtre e gerencie sua produção própria.</p></div><button class="gm-me-btn primary" data-add-sale>+ Nova venda</button></div><div class="gm-me-inline-summary" id="gmMeSalesSummary"></div><div class="gm-me-filterbar"><input class="gm-me-input" id="gmMeSalesSearch" placeholder="Buscar cliente, produto, valor..."><select class="gm-me-select" id="gmMeSalesProduct"><option value="">Todos os produtos</option><option value="Lar">Lar</option><option value="Motors">Motors</option></select><select class="gm-me-select" id="gmMeSalesStatus"><option value="">Todos os status</option><option value="Ativa">Ativa</option><option value="Contemplada">Contemplada</option><option value="Cancelada">Cancelada</option></select></div><div class="gm-me-table-wrap"><table class="gm-me-table"><thead><tr><th>Data</th><th>Cliente</th><th>Produto</th><th>Crédito</th><th>Cotas</th><th>Comissão prevista</th><th>Recebida</th><th>Status</th><th>Ações</th></tr></thead><tbody id="gmMeSalesBody"></tbody></table></div></section>'+
   '<section class="gm-me-view" id="gmMeView-commission"><div class="gm-me-section-head"><div><h2>Comissões</h2><p>Primeiro, quanto entra no caixa. Depois, os detalhes técnicos da sua comissão de 2,2%.</p></div></div><div class="gm-me-section-label"><span>FLUXO DE RECEBIMENTO</span><small>Projeção baseada na diluição de cada venda</small></div><div class="gm-me-summary-grid gm-me-summary-grid-4" id="gmMeCommissionCashflow"></div><div class="gm-me-table-wrap"><table class="gm-me-table"><thead><tr><th>Mês</th><th>Comissão no mês</th><th>Líquido estimado</th><th>Vendas contribuindo</th></tr></thead><tbody id="gmMeMonthlyCommissionBody"></tbody></table></div><div class="gm-me-section-head gm-me-commission-detail-head"><div><h2>Visão acumulada das vendas</h2><p>Totais originais preservados: comissão gerada, recebida e saldo a receber.</p></div></div><div class="gm-me-summary-grid" id="gmMeCommissionSummary"></div><div class="gm-me-table-wrap"><table class="gm-me-table"><thead><tr><th>Mês da venda</th><th>Vendas</th><th>Bruto previsto</th><th>Recebido</th><th>A receber</th><th>Recebimento</th></tr></thead><tbody id="gmMeCommissionBody"></tbody></table></div><div class="gm-me-section-head gm-me-commission-detail-head"><div><h2>Diluição automática por venda</h2><p>Detalhamento técnico; as parcelas abaixo fecham exatamente a comissão de gestor de 2,2%.</p></div></div><div class="gm-me-table-wrap"><table class="gm-me-table"><thead><tr><th>Data</th><th>Cliente</th><th>Crédito</th><th>Condição</th><th>Comissão 2,2%</th><th>Diluição</th></tr></thead><tbody id="gmMeCommissionSalesBody"></tbody></table></div></section>'+
   '<section class="gm-me-view" id="gmMeView-clients"><div class="gm-me-pipeline-hero"><div><span>CRM PESSOAL · FUNIL COMERCIAL</span><h2>Meu Pipeline</h2><p>Priorize quem precisa de ação, acompanhe o potencial em aberto e avance cada oportunidade até o fechamento.</p></div><button class="gm-me-btn primary gm-me-new-lead-btn" data-add-client>+ Novo lead</button></div>'+
   '<div class="gm-me-pipeline-smart" id="gmMePipelineSmartSummary"></div>'+
   '<div class="gm-me-whatsapp-automation" id="gmMeWhatsAppAutomation"></div>'+
   '<div class="gm-me-inline-summary gm-me-inline-summary-6 gm-me-pipeline-kpis" id="gmMeClientsSummary"></div>'+
   '<div class="gm-me-pipeline-controls"><div class="gm-me-view-switch"><button type="button" class="active" data-pipeline-view="kanban">Kanban</button><button type="button" data-pipeline-view="funnel">Funil</button><button type="button" data-pipeline-view="list">Lista</button></div><div class="gm-me-pipeline-control-actions"><button type="button" class="gm-me-control-btn" id="gmMePriorityToggle">Minha prioridade hoje</button><button type="button" class="gm-me-control-btn" id="gmMeArchiveToggle">Arquivados</button></div></div>'+
   '<div class="gm-me-filterbar gm-me-pipeline-filters"><input class="gm-me-input" id="gmMeClientsSearch" placeholder="Buscar nome, telefone, origem, histórico, objeção..."><select class="gm-me-select" id="gmMeStageFilter"><option value="">Todas as etapas</option><option value="new">Novo Lead</option><option value="contact">Contato feito</option><option value="meeting">Reunião agendada</option><option value="proposal">Proposta enviada</option><option value="negotiation">Negociação</option><option value="closing">Vai fechar</option><option value="won">Fechado</option><option value="lost">Perdido</option></select><select class="gm-me-select" id="gmMeTempFilter"><option value="">Todas as temperaturas</option><option value="hot">🔥 Quentes</option><option value="warm">🟡 Mornos</option><option value="nurture">🔵 Nutrição</option><option value="cold">⚫ Parados</option></select></div>'+
   '<div id="gmMeKanbanView"><div class="gm-me-pipeline-board-head"><div><span>FUNIL OPERACIONAL · 6 ETAPAS</span><small>Arraste os cards para mover. Fechado e Perdido ficam em Arquivados.</small></div><div class="gm-me-pipeline-legend"><span><i class="hot"></i>Quente</span><span><i class="today"></i>Hoje</span><span><i class="overdue"></i>Atrasado</span></div></div><div class="gm-me-pipeline-scroll"><div class="gm-me-pipeline-board gm-me-pipeline-board-6" id="gmMePipelineBoard"></div></div></div>'+
   '<div class="gm-me-funnel-view" id="gmMeFunnelView" hidden><div class="gm-me-funnel-content" id="gmMeFunnelContent"></div></div>'+
   '<article class="gm-me-card gm-me-tasks-card"><div class="gm-me-card-head"><div><span class="gm-me-card-eyebrow">PRIORIDADES</span><h2>O que precisa da sua atenção</h2><p>Follow-ups, atrasos e leads esquecidos ordenados por urgência.</p></div></div><div class="gm-me-tasks" id="gmMeTodayTasks"></div></article>'+
   '<div class="gm-me-insights-grid"><article class="gm-me-card gm-me-insight-card"><div class="gm-me-card-head"><div><span class="gm-me-card-eyebrow">AQUISIÇÃO</span><h2>Origem dos leads</h2><p>Quais canais trazem oportunidades que realmente avançam.</p></div></div><div id="gmMeOriginInsights"></div></article><article class="gm-me-card gm-me-insight-card"><div class="gm-me-card-head"><div><span class="gm-me-card-eyebrow">PERDAS</span><h2>Por que estou perdendo?</h2><p>Motivos registrados ao encerrar oportunidades.</p></div></div><div class="gm-me-loss-insights" id="gmMeLossInsights"></div></article></div>'+
   '<section class="gm-me-archive-panel" id="gmMeArchivePanel" hidden><div class="gm-me-section-head"><div><h2>Arquivados</h2><p>Fechados e perdidos saem do quadro operacional, mas continuam disponíveis aqui.</p></div></div><div class="gm-me-archive-board" id="gmMeArchiveBoard"></div></section>'+
   '<div class="gm-me-section-head gm-me-pipeline-list-head"><div><h2>Base completa</h2><p>Busca universal, contexto, forecast e histórico de todos os leads.</p></div><button type="button" class="gm-me-btn ghost" id="gmMeListToggle">Ver base completa</button></div><div id="gmMeListPanel" hidden><div class="gm-me-table-wrap"><table class="gm-me-table"><thead><tr><th>Lead</th><th>WhatsApp</th><th>Modalidade</th><th>Potencial</th><th>Etapa</th><th>Próxima ação</th><th>Contexto</th><th>Ações</th></tr></thead><tbody id="gmMeClientsBody"></tbody></table></div></div></section>'+
   '<section class="gm-me-view" id="gmMeView-goals"><div class="gm-me-section-head"><div><h2>Metas pessoais</h2><p>Ritmo, projeção e objetivo do mês em uma única leitura.</p></div></div><div class="gm-me-goal-grid" id="gmMeGoalIntelligence"></div><article class="gm-me-card"><div class="gm-me-card-head"><div><h2>Configurar objetivos</h2><p>Esses valores alimentam as projeções da Visão Geral.</p></div></div><div class="gm-me-settings"><div class="gm-me-field"><label>Meta mensal de vendas (R$)</label><input class="gm-me-input" id="gmMeSalesTarget" type="number" min="0" step="1000"></div><div class="gm-me-field"><label>Meta mensal de comissão (R$)</label><input class="gm-me-input" id="gmMeCommissionTarget" type="number" min="0" step="100"></div></div><div class="gm-me-modal-actions"><button class="gm-me-btn primary" id="gmMeSaveGoals">Salvar metas</button></div></article></section>'+
  '</main>'+
 '</div>'+
 '<div class="gm-me-modal" id="gmMeModal"><div class="gm-me-modal-card"><div class="gm-me-modal-head"><h3 id="gmMeModalTitle"></h3><button type="button" class="gm-me-btn gm-me-close" data-close-modal>×</button></div><div id="gmMeModalBody"></div></div></div>'+
 '<div class="gm-me-toast" id="gmMeToast" role="status" aria-live="polite"></div>';
 document.body.appendChild(app);
 var sel=document.getElementById('gmMePeriod');sel.innerHTML='<option value="">Todos os períodos</option>';
 var now=new Date();
 for(var i=0;i<36;i++){var d=new Date(now.getFullYear(),now.getMonth()-i,1),m=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),o=document.createElement('option');o.value=m;o.textContent=monthLabel(m);sel.appendChild(o)}
 period='';sel.value=period;
 app.addEventListener('click',function(e){
  var card=e.target.closest&&e.target.closest('.gm-me-lead-card[data-client-id]');
  if(card&&!e.target.closest('button,input,select,textarea,a')){expandedLeadId=expandedLeadId===card.dataset.clientId?'':card.dataset.clientId;openLeadMenuId='';renderClients();return}
  var t=e.target.closest('button');if(!t)return;
  if(t.dataset.expandClient){expandedLeadId=expandedLeadId===t.dataset.expandClient?'':t.dataset.expandClient;openLeadMenuId='';renderClients();return}
  if(t.id==='gmMeClose')return close();
  if(t.id==='gmMeAddSale'||t.hasAttribute('data-add-sale'))return openModal('sale');
  if(t.id==='gmMeAddClient'||t.hasAttribute('data-add-client'))return openModal('client');
  if(t.id==='gmMeSync')return syncOwnSales();
  if(t.hasAttribute('data-close-modal'))return closeModal();
  if(t.dataset.meTab){active=t.dataset.meTab;render();return}
  if(t.dataset.openTab){active=t.dataset.openTab;render();return}
  if(t.dataset.pipelineView){pipelineView=t.dataset.pipelineView;if(pipelineView==='list')pipelineListExpanded=true;renderClients();return}
  if(t.id==='gmMePriorityToggle'){pipelinePriorityOnly=!pipelinePriorityOnly;renderClients();return}
  if(t.id==='gmMeArchiveToggle'){pipelineShowArchive=!pipelineShowArchive;if(pipelineShowArchive)pipelinePriorityOnly=false;renderClients();return}
  if(t.id==='gmMeListToggle'){pipelineListExpanded=!pipelineListExpanded;renderClients();return}
  if(t.id==='gmMeWaRun'){runWhatsAppQueue();return}
  if(t.dataset.waSend){sendWhatsAppOfficial(t.dataset.waSend);return}
  if(t.dataset.cardMenu){openLeadMenuId=openLeadMenuId===t.dataset.cardMenu?'':t.dataset.cardMenu;renderClients();return}
  if(t.dataset.formQuick){
    var qf=t.closest('#gmMeForm[data-type="client"]'),cfg=quickActionConfig(t.dataset.formQuick);
    if(qf&&cfg){if(qf.elements.nextAction)qf.elements.nextAction.value=cfg.nextAction;if(qf.elements.nextContact)qf.elements.nextContact.value=cfg.date;toast(cfg.label+' preparado.')}
    return;
  }
  if(t.dataset.editSale){var s=data.sales.find(function(x){return x.id===t.dataset.editSale});if(s)openModal('sale',s);return}
  if(t.dataset.delSale){if(confirm('Excluir esta venda da sua base pessoal?')){data.sales=data.sales.filter(function(x){return x.id!==t.dataset.delSale});save()}return}
  if(t.dataset.markContacted){
    var mc=data.clients.find(function(x){return x.id===t.dataset.markContacted});
    if(mc){
      var old=normalizeStage(mc);mc.lastContact=today();mc.updatedAt=nowIso();
      if(old==='new'){mc.stage='contact';mc.status=stageStatus(mc.stage);mc.probability=defaultProbability('contact');mc.stageEnteredAt=nowIso()}
      addClientHistory(mc,'Contato realizado'+(old==='new'?' · avançou para Contato feito':''),'contact');
      save().then(function(ok){if(ok)toast('Contato registrado.')});
    }
    return;
  }
  if(t.dataset.advanceClient){var ac=data.clients.find(function(x){return x.id===t.dataset.advanceClient});if(ac)moveClientToStage(ac.id,nextStageId(normalizeStage(ac)),'button');return}
  if(t.dataset.movePrev){var pc=data.clients.find(function(x){return x.id===t.dataset.movePrev});if(pc){var ps=prevStageId(normalizeStage(pc));if(ps)moveClientToStage(pc.id,ps,'mobile')}return}
  if(t.dataset.moveNext){var nc=data.clients.find(function(x){return x.id===t.dataset.moveNext});if(nc){var ns=nextStageId(normalizeStage(nc));if(normalizeStage(nc)==='closing')openSaleFromClient(nc);else moveClientToStage(nc.id,ns,'mobile')}return}
  if(t.dataset.convertClient){var cc=data.clients.find(function(x){return x.id===t.dataset.convertClient});if(cc)openSaleFromClient(cc);return}
  if(t.dataset.loseClient){var lc=data.clients.find(function(x){return x.id===t.dataset.loseClient});if(lc)openModal('loss',lc);return}
  if(t.dataset.quickAction){applyQuickAction(t.dataset.client,t.dataset.quickAction);openLeadMenuId='';return}
  if(t.dataset.copyFollowup){
    var fc=data.clients.find(function(x){return x.id===t.dataset.copyFollowup});
    if(fc)copyText(followupSuggestion(fc)).then(function(){toast('Sugestão de follow-up copiada.')});
    return;
  }
  if(t.dataset.editClient){var c=data.clients.find(function(x){return x.id===t.dataset.editClient});if(c)openModal('client',c);return}
  if(t.dataset.delClient){if(confirm('Excluir este cliente da sua base pessoal?')){data.clients=data.clients.filter(function(x){return x.id!==t.dataset.delClient});save()}return}
  if(t.dataset.whatsapp){var p=t.dataset.whatsapp;if(p.length===10||p.length===11)p='55'+p;window.open('https://wa.me/'+p,'_blank','noopener');return}
  if(t.id==='gmMeSaveGoals'){data.settings.monthlySalesTarget=Math.max(0,num(document.getElementById('gmMeSalesTarget').value));data.settings.monthlyCommissionTarget=Math.max(0,num(document.getElementById('gmMeCommissionTarget').value));save().then(function(ok){if(ok)toast('Metas atualizadas.')});return}
 });
 app.addEventListener('dragstart',function(e){
  var card=e.target.closest&&e.target.closest('.gm-me-lead-card[data-client-id]');
  if(!card)return;
  if(e.target.closest&&e.target.closest('button,a,input,select,textarea')){e.preventDefault();return}
  draggingClientId=card.dataset.clientId||'';
  dragSourceStage=card.dataset.stage||'';
  if(!draggingClientId){e.preventDefault();return}
  card.classList.add('is-dragging');
  app.classList.add('is-pipeline-dragging');
  if(e.dataTransfer){
    e.dataTransfer.effectAllowed='move';
    try{e.dataTransfer.setData('text/plain',draggingClientId)}catch(err){}
  }
 });
 app.addEventListener('dragover',function(e){
  if(!draggingClientId)return;
  var col=e.target.closest&&e.target.closest('.gm-me-pipe-col[data-stage]');
  if(!col)return;
  e.preventDefault();
  if(e.dataTransfer)e.dataTransfer.dropEffect='move';
  app.querySelectorAll('.gm-me-pipe-col.is-drop-target').forEach(function(el){if(el!==col)el.classList.remove('is-drop-target')});
  col.classList.add('is-drop-target');
 });
 app.addEventListener('dragleave',function(e){
  var col=e.target.closest&&e.target.closest('.gm-me-pipe-col[data-stage]');
  if(col&&(!e.relatedTarget||!col.contains(e.relatedTarget)))col.classList.remove('is-drop-target');
 });
 app.addEventListener('drop',function(e){
  if(!draggingClientId)return;
  var col=e.target.closest&&e.target.closest('.gm-me-pipe-col[data-stage]');
  if(!col){clearPipelineDragState();return}
  e.preventDefault();
  var clientId=draggingClientId,targetStage=col.dataset.stage||'',oldStage=dragSourceStage;
  clearPipelineDragState();
  if(!targetStage||targetStage===oldStage)return;
  moveClientToStage(clientId,targetStage,'drag');
 });
 app.addEventListener('dragend',function(){clearPipelineDragState()});
 app.addEventListener('submit',function(e){if(e.target.id==='gmMeForm'){e.preventDefault();submitForm(e.target)}});
 app.addEventListener('input',function(e){var form=e.target.closest&&e.target.closest('#gmMeForm[data-type="sale"]');if(form&&e.target.name==='credit')renderSaleCommissionPreview(form)});
 app.addEventListener('change',function(e){
   var el=e.target;
   if(el.matches('[data-inline-temp]')){saveInlineClientField(el.dataset.inlineTemp,'temperature',el.value);return}
   if(el.matches('[data-inline-prob]')){saveInlineClientField(el.dataset.inlineProb,'probability',el.value);return}
   if(el.matches('[data-inline-date]')){saveInlineClientField(el.dataset.inlineDate,'nextContact',el.value);return}
   if(el.matches('[data-inline-action]')){saveInlineClientField(el.dataset.inlineAction,'nextAction',el.value);return}
   if(el.matches('[data-inline-credit]')){saveInlineClientField(el.dataset.inlineCredit,'credit',el.value);return}
   var clientForm=el.closest&&el.closest('#gmMeForm[data-type="client"]');
   if(clientForm&&el.name==='stage'){
     var probEl=clientForm.elements.probability;if(probEl)probEl.value=String(defaultProbability(el.value));
     return;
   }
   var form=el.closest&&el.closest('#gmMeForm[data-type="sale"]');if(!form)return;
   if(el.name==='product'){
     var condition=form.elements.condition;
     if(condition)condition.value=el.value==='Motors'?'motors13':'lar50';
   }else if(el.name==='condition'){
     var product=form.elements.product,cfg=conditionConfig(el.value);
     if(product)product.value=cfg.product;
   }
   renderSaleCommissionPreview(form);
 });
 sel.addEventListener('change',function(){period=sel.value;render()});
 var salesSearch=document.getElementById('gmMeSalesSearch'),salesProductEl=document.getElementById('gmMeSalesProduct'),salesStatusEl=document.getElementById('gmMeSalesStatus');
 if(salesSearch)salesSearch.addEventListener('input',function(){salesQuery=this.value;renderSales()});
 if(salesProductEl)salesProductEl.addEventListener('change',function(){salesProduct=this.value;renderSales()});
 if(salesStatusEl)salesStatusEl.addEventListener('change',function(){salesStatus=this.value;renderSales()});
 var clientsSearch=document.getElementById('gmMeClientsSearch'),stageFilter=document.getElementById('gmMeStageFilter'),tempFilter=document.getElementById('gmMeTempFilter');
 if(clientsSearch)clientsSearch.addEventListener('input',function(){clientsQuery=this.value;renderClients()});
 if(stageFilter)stageFilter.addEventListener('change',function(){clientStageFilter=this.value;if(this.value==='won'||this.value==='lost')pipelineShowArchive=true;renderClients()});
 if(tempFilter)tempFilter.addEventListener('change',function(){clientTempFilter=this.value;renderClients()});
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&app.classList.contains('open')){if(document.getElementById('gmMeModal').classList.contains('open'))closeModal();else close()}});
}
function load(){
 setLoading(true);
 return api('/api/me').then(function(r){data=r.data||data;revision=r.revision||0;normalize();render()}).catch(function(e){toast(e.message,true)}).finally(function(){setLoading(false)})
}
function open(){build();app.classList.add('open');app.setAttribute('aria-hidden','false');document.body.style.overflow='hidden';load();loadProfile();loadWhatsAppStatus()}
function close(){if(!app)return;app.classList.remove('open');app.setAttribute('aria-hidden','true');document.body.style.overflow=''}
function installNav(){
 var existing=document.getElementById('gmMeNavV3');
 if(existing && existing.isConnected && existing.offsetParent!==null)return;
 if(existing)existing.remove();

 function norm(v){return String(v||'').replace(/\s+/g,' ').trim().toLocaleLowerCase('pt-BR')}
 var all=Array.from(document.querySelectorAll('button,a,[role="button"],.nav-item'));
 var equipe=all.find(function(el){var t=norm(el.textContent);return t==='equipe'||t.endsWith(' equipe')});
 var config=all.find(function(el){var t=norm(el.textContent);return t.includes('configurações')||t.includes('configuracoes')});
 var dash=all.find(function(el){return norm(el.textContent)==='dashboard'||norm(el.textContent).endsWith(' dashboard')});
 var template=equipe||config||dash;
 if(!template)return;

 var parent=template.parentNode;
 if(!parent)return;

 var b=template.cloneNode(true);
 b.id='gmMeNavV3';
 b.removeAttribute('href');
 b.removeAttribute('aria-current');
 b.classList.remove('active','selected','current');
 Array.from(b.attributes||[]).forEach(function(attr){
   if(/^data-(view|target|page|section|tab|go)$/i.test(attr.name))b.removeAttribute(attr.name);
 });
 b.querySelectorAll('[id]').forEach(function(el){el.removeAttribute('id')});
 b.querySelectorAll('[data-view],[data-target],[data-page],[data-section],[data-tab],[data-go]').forEach(function(el){
   ['data-view','data-target','data-page','data-section','data-tab','data-go'].forEach(function(a){el.removeAttribute(a)});
 });

 var leaves=Array.from(b.querySelectorAll('*')).filter(function(el){return el.children.length===0&&norm(el.textContent)});
 var label=leaves.length?leaves[leaves.length-1]:b;
 label.textContent='EU';
 b.setAttribute('aria-label','EU');
 b.title='EU · Painel Pessoal';
 b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();open()});

 if(equipe&&equipe.parentNode===parent)parent.insertBefore(b,equipe);
 else if(config&&config.parentNode===parent)parent.insertBefore(b,config);
 else parent.appendChild(b);
}
async function boot(){
 try{var r=await api('/api/session');if(r.role!=='gestor')return}catch(e){return}
 document.querySelectorAll('link[href*="me-dashboard-20261118.css"]').forEach(function(el){el.remove()});
 var link=document.createElement('link');link.rel='stylesheet';link.href='/me-dashboard-v7-20261118.css?v=23-whatsapp-automation';document.head.appendChild(link);
 build();installNav();setInterval(installNav,1800);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
