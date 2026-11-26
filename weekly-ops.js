const weeklyOps=(()=>{
 const el=id=>document.getElementById(id);
 const iso=d=>d.toISOString().slice(0,10);
 const date=s=>new Date(s+'T12:00:00Z');
 const offset=(s,n)=>{const d=date(s);d.setUTCDate(d.getUTCDate()+n);return iso(d)};
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
 const monday=s=>offset(s,-((date(s).getUTCDay()+6)%7));
 function business(day){
  const weekday=date(day).getUTCDay();
  return weekday!==0&&weekday!==6&&!['01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25'].includes(day.slice(5));
 }
 function pace(month,gap,sales){
  if(!/^\d{4}-\d{2}$/.test(month))return '';
  const now=today(),start=month+'-01';
  const last=new Date(date(start));last.setUTCMonth(last.getUTCMonth()+1,0);
  const end=iso(last),anchor=now>end?end:now;
  let remaining=0,previous=0;
  for(let day=now>start?now:start;day<=end;day=offset(day,1))if(business(day))remaining++;
  const weekStart=offset(anchor,-6);
  for(let day=weekStart;day<=anchor;day=offset(day,1))if(business(day))previous++;
  const amount=sales.filter(s=>s.date>=weekStart&&s.date<=anchor).reduce((sum,s)=>sum+Number(s.amount||0),0);
  const goal=gap===0?'Meta atingida':remaining?money(gap/remaining)+' por dia útil até '+end.slice(8)+'/'+end.slice(5,7):'Período encerrado';
  return goal+(start>now?'':' · Média nos últimos 7 dias: '+money(previous?amount/previous:0)+'/dia útil');
 }
 let revision=0,deals=[],request=0,editing=null;
 const options=(select,items)=>select.replaceChildren(...items.map(item=>new Option(item.name,item.id)));
 const context=()=>new URLSearchParams({team:el('opsTeam').value,week:el('opsWeek').value});
 function showRows(){
  const list=el('opsList');list.replaceChildren();
  for(const d of [...deals].sort((a,b)=>a.when.localeCompare(b.when))){
   const row=document.createElement('div'),text=document.createElement('span');
   row.className='ops-row';
   const [day,time]=d.when.split('T');
   text.textContent=[state.consultants.find(c=>c.id===d.consultant)?.name||'Consultor',money(d.amount),d.action,day.split('-').reverse().join('/')+' às '+time].join(' · ');
   row.append(text);
   for(const [label,action] of [['Editar',()=>{editing=d.id;for(const k of ['consultant','amount','action','when'])el('opsDeal').elements[k].value=d[k];el('opsDeal').elements.action.focus()}],['Concluir',()=>save({type:'finish',id:d.id})]]){
    const button=document.createElement('button');button.type='button';button.className='btn';button.textContent=label;button.onclick=action;row.append(button);
   }
   list.append(row);
  }
  if(!deals.length)list.textContent='Nenhuma proposta pendente nesta semana.';
 }
 function fill(data){
  revision=data.revision;deals=data.deals;editing=null;el('opsDeal').reset();
  for(const k of ['interviews','starts','firstSales'])el('opsHiring').elements[k].value=data.hiring[k];
  showRows();el('opsContent').hidden=false;
 }
 async function load(){
  const id=++request;el('opsContent').hidden=true;
  if(!el('opsWeek').value||!el('opsTeam').value){el('opsStatus').textContent='Selecione a semana e a equipe.';return}
  const week=monday(el('opsWeek').value);el('opsWeek').value=week;
  const row=managementLeaderRows(week.slice(0,7)).find(r=>r.leader.id===el('opsTeam').value);
  if(!row)return;
  options(el('opsDeal').elements.consultant,[row.leader,...row.team]);
  el('opsDeal').elements.when.min=week+'T00:00';el('opsDeal').elements.when.max=offset(week,6)+'T23:59';
  el('opsStatus').textContent='Carregando…';
  try{const data=await apiJSON('/api/weekly-ops?'+context());if(id===request){fill(data);el('opsStatus').textContent=''}}
  catch(e){if(id===request)el('opsStatus').textContent=e.message}
 }
 async function save(change){
  const id=++request;el('opsContent').inert=true;
  try{const data=await apiJSON('/api/weekly-ops?'+context(),'POST',{revision,...change});if(id===request){fill(data);el('opsStatus').textContent='Salvo.'}}
  catch(e){if(id===request){await load();el('opsStatus').textContent=e.message}}
  finally{el('opsContent').inert=false}
 }
 function open(){
  const teams=el('opsTeam'),prior=teams.value,week=el('opsWeek');
  if(!week.value)week.value=monday(today());
  options(teams,managementLeaderRows(week.value.slice(0,7)).map(r=>r.leader));
  if([...teams.options].some(o=>o.value===prior))teams.value=prior;
  teams.onchange=load;week.onchange=load;
  el('opsDeal').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);save({type:'deal',id:editing||crypto.randomUUID(),consultant:f.get('consultant'),action:f.get('action').trim(),amount:Number(f.get('amount')),when:f.get('when')})};
  el('opsHiring').onsubmit=e=>{e.preventDefault();save({type:'hiring',...Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,Number(v)]))})};
  load();
 }
 return {open,pace};
})();
