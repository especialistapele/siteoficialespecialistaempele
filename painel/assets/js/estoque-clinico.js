import { supabase, exigirAdmin, configurarBotaoSair, mostrarFlash } from "/painel/assets/js/painel-auth.js";
import { renderSidebarAdmin, configurarMenuAdmin } from "/painel/assets/js/admin-sidebar.js";
import { escapeHtml } from "/painel/assets/js/sanitize.js";

const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const esc = v => escapeHtml(v == null ? "" : String(v));
const fmt = n => Number(n || 0).toLocaleString("pt-BR",{maximumFractionDigits:3});
const dateBR = v => v ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(v)?v+"T12:00:00":v).toLocaleDateString("pt-BR") : "—";
const dateTimeBR = v => v ? new Date(v).toLocaleString("pt-BR") : "—";
const labels = {facial:"Produto facial",corporal:"Produto corporal",capilar:"Produto capilar",insumo:"Insumo / material",esterilizavel:"Material esterilizável",equipamento:"Equipamento"};
const movementLabels = {entry:"Entrada",consumption:"Consumo",distribution:"Distribuição",loss:"Perda",discard:"Descarte",adjustment_in:"Ajuste +",adjustment_out:"Ajuste −"};
const expiryLabel = x => ({date:x.expires_at?dateBR(x.expires_at):"Data não informada",indefinite:"Prazo indeterminado",not_informed:"Não informada",not_applicable:"Não se aplica"}[x.expiry_policy] || "Não informada");
const flash = $("[data-flash]");
const show = (m,t="sucesso") => mostrarFlash(flash,m,t);
const ctx = await exigirAdmin();
if(!ctx) throw new Error("Acesso administrativo obrigatório.");
const sidebar=$("[data-sidebar]");
sidebar.innerHTML=renderSidebarAdmin("estoque-clinico",ctx.perfil.full_name||"Administrador");
delete sidebar.dataset.menuAdminConfigurado; configurarMenuAdmin(); configurarBotaoSair();

const state={items:[],lots:[],movements:[],sterilizations:[],maintenance:[],editingId:null};
function switchTab(tab){$$(".ec-tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));$$(".ec-panel").forEach(p=>p.classList.toggle("active",p.id==="panel-"+tab));}
$$(".ec-tab").forEach(b=>b.addEventListener("click",()=>switchTab(b.dataset.tab)));
const formObj=f=>Object.fromEntries(new FormData(f).entries());
const nullable=v=>v===""?null:v;
const numberNull=v=>v===""?null:Number(v);
const optionRows=(rows,first="Selecione…")=>'<option value="">'+first+'</option>'+rows.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+(x.code?" · "+esc(x.code):"")+'</option>').join("");

async function loadItems(){
 const r=await supabase.from("clinic_stock_items").select("*").order("name");
 if(r.error)throw r.error; state.items=r.data||[]; renderItems(); renderEquipmentList(); renderPurchases(); fillSelects();
}
async function loadLots(){
 const r=await supabase.from("clinic_stock_lots").select("*").order("created_at",{ascending:false});
 if(r.error)throw r.error;state.lots=r.data||[];renderLots();fillSelects();
}
async function loadMovements(){
 const r=await supabase.from("clinic_stock_movements").select("*").order("movement_at",{ascending:false}).limit(150);
 if(r.error)throw r.error;state.movements=r.data||[];renderMovements();renderRecent();
}
async function loadSterilizations(){
 const r=await supabase.from("clinic_sterilization_cycles").select("*").order("sterilized_at",{ascending:false}).limit(150);
 if(r.error)throw r.error;state.sterilizations=r.data||[];renderSterilizations();fillSelects();
}
async function loadMaintenance(){
 const r=await supabase.from("clinic_equipment_maintenance").select("*").order("performed_at",{ascending:false}).limit(150);
 if(r.error)throw r.error;state.maintenance=r.data||[];renderMaintenance();
}
function fillSelects(){
 const active=state.items.filter(x=>x.status==="active");
 const html=optionRows(active);
 ["[data-lot-item]","[data-movement-item]"].forEach(s=>{const el=$(s);if(!el)return;const old=el.value;el.innerHTML=html;if(old)el.value=old;});
 const sterile=active.filter(x=>x.category==="esterilizavel");
 const sterileEl=$("[data-sterile-item]");if(sterileEl){const old=sterileEl.value;sterileEl.innerHTML=optionRows(sterile);if(old)sterileEl.value=old;}
 const equipment=active.filter(x=>x.category==="equipamento");
 const maint=$("[data-maintenance-item]");if(maint){const old=maint.value;maint.innerHTML=optionRows(equipment);if(old)maint.value=old;}
 updateMovementUnit(); updateSterileCycle();
}
function renderItems(){
 const term=($("[data-search-items]").value||"").toLocaleLowerCase("pt-BR");
 const rows=state.items.filter(x=>[x.name,x.code,x.brand,x.subcategory,labels[x.category]].join(" ").toLocaleLowerCase("pt-BR").includes(term));
 $("[data-item-count]").textContent=rows.length+" item(ns)";
 $("[data-items]").innerHTML=rows.length?rows.map(x=>'<tr><td><strong>'+esc(x.name)+'</strong><div class="ec-muted">'+esc(x.code||"Sem código")+(x.brand?" · "+esc(x.brand):"")+'</div></td><td>'+esc(labels[x.category]||x.category)+'</td><td>'+fmt(x.stock_quantity)+' '+esc(x.stock_unit)+'<div class="ec-muted">Mínimo: '+fmt(x.minimum_stock)+'</div></td><td>'+esc(expiryLabel(x))+'</td><td><span class="ec-chip '+(x.status==="active"?"green":x.status==="maintenance"?"blue":"red")+'">'+esc(({active:"Ativo",inactive:"Inativo",maintenance:"Em manutenção",discarded:"Baixado"})[x.status]||x.status)+'</span></td><td><button data-edit-item="'+x.id+'">Editar</button><button data-toggle-item="'+x.id+'">'+(x.status==="active"?"Inativar":"Reativar")+'</button></td></tr>').join(""):'<tr><td colspan="6" class="ec-empty">Nenhum item encontrado.</td></tr>';
}
function renderEquipmentList(){
 const term=($("[data-search-equipment]").value||"").trim().toLocaleLowerCase("pt-BR");
 const rows=state.items.filter(x=>x.category==="equipamento"&&[x.name,x.brand,x.manufacturer,x.subcategory,x.asset_serial,x.storage_location].join(" ").toLocaleLowerCase("pt-BR").includes(term));
 $("[data-equipment-count]").textContent=rows.length+" equipamento(s) cadastrado(s)";
 $("[data-equipment-list]").innerHTML=rows.length?rows.map(x=>'<tr><td><strong>'+esc(x.name)+'</strong><div class="ec-muted">'+esc(x.subcategory||"Equipamento")+'</div></td><td>'+esc([x.brand,x.manufacturer].filter(Boolean).join(" · ")||"—")+'</td><td>'+esc(x.asset_serial||"—")+'</td><td>'+dateBR(x.acquisition_date)+(x.acquisition_cost!=null?'<div class="ec-muted">'+Number(x.acquisition_cost).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})+'</div>':"")+'</td><td>'+dateBR(x.warranty_until)+'</td><td>'+dateBR(x.next_maintenance_at)+'</td><td><span class="ec-chip '+(x.status==="active"?"green":x.status==="maintenance"?"blue":"red")+'">'+esc(({active:"Ativo",inactive:"Inativo",maintenance:"Em manutenção",discarded:"Baixado"})[x.status]||x.status)+'</span></td><td><button data-edit-equipment="'+x.id+'">Editar</button></td></tr>').join(""):'<tr><td colspan="8" class="ec-empty">Nenhum equipamento encontrado.</td></tr>';
}
function renderPurchases(){
 const rows=state.items.filter(x=>x.status==="active"&&Number(x.minimum_stock||0)>0&&Number(x.stock_quantity||0)<=Number(x.minimum_stock||0));
 let total=0,missing=0;
 const html=rows.map(x=>{const deficit=Math.max(0,Number(x.minimum_stock)-Number(x.stock_quantity||0));const pack=Number(x.purchase_pack_quantity||1);const packs=Math.max(1,Math.ceil(deficit/pack));const subtotal=x.purchase_price==null?null:packs*Number(x.purchase_price);if(subtotal==null)missing++;else total+=subtotal;return '<tr><td><strong>'+esc(x.name)+'</strong><div class="ec-muted">'+esc(x.supplier||"Fornecedor não informado")+'</div></td><td>'+esc(labels[x.category]||x.category)+'</td><td>'+fmt(x.stock_quantity)+' '+esc(x.stock_unit)+'</td><td>'+fmt(x.minimum_stock)+' '+esc(x.stock_unit)+'</td><td>'+fmt(packs*pack)+' '+esc(x.stock_unit)+'</td><td>'+packs+'</td><td>'+(x.purchase_price==null?'<span class="ec-chip">Cadastrar preço</span>':Number(x.purchase_price).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}))+'<div class="ec-muted">'+fmt(pack)+' '+esc(x.stock_unit)+'/embalagem</div></td><td>'+(subtotal==null?"—":subtotal.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}))+'</td></tr>';}).join("");
 $('[data-purchase-rows]').innerHTML=html||'<tr><td colspan="8" class="ec-empty">Nenhum item precisa de reposição no momento.</td></tr>';
 $('[data-purchase-count]').textContent=rows.length;
 $('[data-purchase-total]').textContent=total.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
 $('[data-purchase-missing]').textContent=missing;
}
function renderLots(){
 const map=new Map(state.items.map(x=>[x.id,x]));
 const rows=state.lots;
 $("[data-lots]").innerHTML=rows.length?rows.map(l=>{const item=map.get(l.item_id)||{};const expired=l.expires_at&&l.expires_at<new Date().toISOString().slice(0,10);const days=l.expires_at?Math.ceil((new Date(l.expires_at+"T12:00:00")-new Date(new Date().toDateString()))/86400000):null;const chip=expired?'<span class="ec-chip red">Vencido</span>':days!==null&&days<=30?'<span class="ec-chip red">Até 30 dias</span>':days!==null&&days<=90?'<span class="ec-chip">Até 90 dias</span>':'<span class="ec-chip green">Regular</span>';return '<tr><td><strong>'+esc(item.name||"Item removido")+'</strong><div class="ec-muted">Lote '+esc(l.lot_code)+'</div></td><td>'+dateBR(l.received_at)+'</td><td>'+esc(expiryLabel(l))+'</td><td>'+fmt(l.quantity_received)+'</td><td>'+fmt(l.quantity_available)+'</td><td>'+(l.expiry_policy==="date"?chip:'<span class="ec-chip">'+esc(l.expiry_policy==="indefinite"?"Sem vencimento":l.expiry_policy==="not_applicable"?"Não se aplica":"Não informada")+'</span>')+'</td></tr>';}).join(""):'<tr><td colspan="6" class="ec-empty">Nenhum lote cadastrado.</td></tr>';
}
function renderMovements(){
 const map=new Map(state.items.map(x=>[x.id,x])),lots=new Map(state.lots.map(x=>[x.id,x]));
 $("[data-movements]").innerHTML=state.movements.length?state.movements.map(m=>'<tr><td>'+dateTimeBR(m.movement_at)+'</td><td><strong>'+esc(map.get(m.item_id)?.name||"Item")+'</strong></td><td>'+esc(lots.get(m.lot_id)?.lot_code||"—")+'</td><td><span class="ec-chip">'+esc(movementLabels[m.movement_type]||m.movement_type)+'</span></td><td>'+fmt(m.quantity)+' '+esc(m.unit)+'</td><td>'+esc(m.destination||m.reason)+'</td></tr>').join(""):'<tr><td colspan="6" class="ec-empty">Nenhuma movimentação registrada.</td></tr>';
}
function renderRecent(){
 const map=new Map(state.items.map(x=>[x.id,x]));
 $("[data-recent]").innerHTML=state.movements.slice(0,8).map(m=>'<tr><td>'+dateTimeBR(m.movement_at)+'</td><td>'+esc(map.get(m.item_id)?.name||"Item")+'</td><td>'+esc(movementLabels[m.movement_type]||m.movement_type)+'</td><td>'+fmt(m.quantity)+' '+esc(m.unit)+'</td><td>'+esc(m.destination||m.reason)+'</td></tr>').join("")||'<tr><td colspan="5" class="ec-empty">Sem movimentações até o momento.</td></tr>';
}
function renderSterilizations(){
 const map=new Map(state.items.map(x=>[x.id,x]));
 $("[data-sterilizations]").innerHTML=state.sterilizations.length?state.sterilizations.map(s=>'<tr><td><strong>'+esc(map.get(s.item_id)?.name||"Material")+'</strong></td><td>#'+s.cycle_number+'</td><td>'+dateTimeBR(s.sterilized_at)+'</td><td>'+esc(s.method)+'</td><td>'+esc(s.responsible)+'</td><td><span class="ec-chip '+(s.indicator_result==="approved"&&s.status==="released"?"green":s.indicator_result==="rejected"||s.status==="rejected"?"red":"")+'">'+esc(({approved:"Aprovado",rejected:"Reprovado",not_recorded:"Não registrado"})[s.indicator_result]||"Não registrado")+' · '+esc(({released:"Liberado",quarantine:"Quarentena",rejected:"Reprovado",expired:"Expirado"})[s.status]||s.status)+'</span></td></tr>').join(""):'<tr><td colspan="6" class="ec-empty">Nenhum ciclo registrado.</td></tr>';
}
function renderMaintenance(){
 const map=new Map(state.items.map(x=>[x.id,x]));
 $("[data-maintenance]").innerHTML=state.maintenance.length?state.maintenance.map(m=>'<tr><td>'+esc(map.get(m.item_id)?.name||"Equipamento")+'</td><td>'+esc(({preventive:"Preventiva",corrective:"Corretiva",calibration:"Calibração",inspection:"Inspeção",other:"Outra"})[m.maintenance_type]||m.maintenance_type)+'</td><td>'+dateBR(m.performed_at)+'</td><td>'+dateBR(m.next_due_at)+'</td><td>'+esc(m.provider||"—")+'</td><td>'+esc(({completed:"Concluída",scheduled:"Agendada",pending:"Pendente",cancelled:"Cancelada"})[m.status]||m.status)+'</td></tr>').join(""):'<tr><td colspan="6" class="ec-empty">Nenhuma manutenção registrada.</td></tr>';
}
function renderAlerts(){
 const today=new Date();today.setHours(0,0,0,0);const alerts=[];
 state.items.filter(x=>x.status==="active"&&Number(x.stock_quantity||0)>0&&x.expiry_policy==="date"&&x.expires_at).forEach(x=>{const d=new Date(x.expires_at+"T12:00:00");const days=Math.ceil((d-today)/86400000);if(days<0)alerts.push({level:"red",title:x.name+" · validade do cadastro",desc:"Vencido há "+Math.abs(days)+" dia(s)",label:"Vencido",action:"edit-item",itemId:x.id});else if(days<=90)alerts.push({level:days<=30?"red":"gold",title:x.name+" · validade do cadastro",desc:"Validade em "+days+" dia(s) · "+dateBR(x.expires_at),label:days<=30?"Até 30 dias":"Até 90 dias",action:"edit-item",itemId:x.id});});
 state.lots.forEach(l=>{if(!l.expires_at)return;const d=new Date(l.expires_at+"T12:00:00");const days=Math.ceil((d-today)/86400000);const item=state.items.find(x=>x.id===l.item_id);if(days<0)alerts.push({level:"red",title:(item?.name||"Item")+" · lote "+l.lot_code,desc:"Vencido há "+Math.abs(days)+" dia(s)",label:"Vencido",action:"lots",itemId:l.item_id});else if(days<=90)alerts.push({level:days<=30?"red":"gold",title:(item?.name||"Item")+" · lote "+l.lot_code,desc:"Validade em "+days+" dia(s) · "+dateBR(l.expires_at),label:days<=30?"Até 30 dias":"Até 90 dias",action:"lots",itemId:l.item_id});});
 state.items.filter(x=>x.status==="active"&&Number(x.minimum_stock)>0&&Number(x.stock_quantity)<=Number(x.minimum_stock)).forEach(x=>alerts.push({level:"gold",title:x.name,desc:"Saldo "+fmt(x.stock_quantity)+" "+x.stock_unit+" · mínimo "+fmt(x.minimum_stock),label:"Estoque baixo",action:"movement",itemId:x.id}));
 state.items.filter(x=>x.category==="equipamento"&&x.next_maintenance_at).forEach(x=>{const d=Math.ceil((new Date(x.next_maintenance_at+"T12:00:00")-today)/86400000);if(d<0)alerts.push({level:"red",title:x.name,desc:"Manutenção atrasada desde "+dateBR(x.next_maintenance_at),label:"Atrasada",action:"maintenance",itemId:x.id});else if(d<=30)alerts.push({level:"gold",title:x.name,desc:"Manutenção prevista para "+dateBR(x.next_maintenance_at),label:"Próxima",action:"maintenance",itemId:x.id});});
 const latestCycles=new Map();state.sterilizations.forEach(c=>{const prev=latestCycles.get(c.item_id);if(!prev||new Date(c.sterilized_at)>new Date(prev.sterilized_at))latestCycles.set(c.item_id,c);});latestCycles.forEach(c=>{if(!c.next_sterilization_due||c.status!=="released")return;const d=Math.ceil((new Date(c.next_sterilization_due+"T12:00:00")-today)/86400000);if(d<0)alerts.push({level:"red",title:state.items.find(x=>x.id===c.item_id)?.name||"Material esterilizável",desc:"Reprocessamento previsto em "+dateBR(c.next_sterilization_due)+" (atrasado)",label:"Esterilização",action:"sterilization",itemId:c.item_id});else if(d<=30)alerts.push({level:"gold",title:state.items.find(x=>x.id===c.item_id)?.name||"Material esterilizável",desc:"Próxima data prevista: "+dateBR(c.next_sterilization_due),label:"Esterilização",action:"sterilization",itemId:c.item_id});});
 const exp=alerts.filter(x=>x.label==="Vencido"||x.label.includes("dias")).length,low=alerts.filter(x=>x.label==="Estoque baixo").length;
 $('[data-stat="items"]').textContent=state.items.filter(x=>x.status!=="discarded").length;$('[data-stat="quantity"]').textContent=state.items.filter(x=>Number(x.stock_quantity||0)>0).length;$('[data-stat="expiry"]').textContent=exp;$('[data-stat="low"]').textContent=low;
 $('[data-alerts]').innerHTML=alerts.length?alerts.sort((a,b)=>(a.level==="red"?0:1)-(b.level==="red"?0:1)).map(a=>'<button type="button" class="ec-alert" data-alert-action="'+esc(a.action)+'" data-item-id="'+esc(a.itemId||"")+'" aria-label="Abrir '+esc(a.title)+'"><span><strong>'+esc(a.title)+'</strong><small>'+esc(a.desc)+'</small></span><span class="ec-chip '+(a.level==="red"?"red":"")+'">'+esc(a.label)+'</span></button>').join(""):'<div class="ec-empty" style="grid-column:1/-1">Nenhum alerta no momento. O estoque está sem pendências identificadas.</div>';
}
async function reloadAll(){
 const failures=[];
 try{await loadItems();}
 catch(err){
  console.error("[Estoque Clínico] Falha ao carregar cadastros:",err);
  const body=$("[data-items]");if(body)body.innerHTML='<tr><td colspan="6" class="ec-empty">Não foi possível carregar os itens cadastrados. '+esc(err.message||"Erro desconhecido")+'</td></tr>';
  const count=$("[data-item-count]");if(count)count.textContent="Falha no carregamento";
  failures.push("Cadastros: "+(err.message||"erro desconhecido"));
 }
 const secondary=[
  ["Lotes",loadLots,"[data-lots]",6],
  ["Movimentações",loadMovements,"[data-movements]",6],
  ["Esterilização",loadSterilizations,"[data-sterilizations]",6],
  ["Manutenção",loadMaintenance,"[data-maintenance]",6]
 ];
 const results=await Promise.allSettled(secondary.map(x=>x[1]()));
 results.forEach((result,i)=>{
  if(result.status==="rejected"){
   const [name,fn,selector,cols]=secondary[i];
   console.error("[Estoque Clínico] Falha ao carregar "+name+":",result.reason);
   const body=$(selector);if(body)body.innerHTML='<tr><td colspan="'+cols+'" class="ec-empty">Não foi possível carregar este histórico. '+esc(result.reason?.message||"Erro desconhecido")+'</td></tr>';
   failures.push(name+": "+(result.reason?.message||"erro desconhecido"));
  }
 });
 try{renderAlerts();}
 catch(err){console.error("[Estoque Clínico] Falha ao montar alertas:",err);const alerts=$("[data-alerts]");if(alerts)alerts.innerHTML='<div class="ec-empty">Não foi possível montar os alertas: '+esc(err.message||"erro desconhecido")+'</div>';failures.push("Alertas: "+(err.message||"erro desconhecido"));}
 if(failures.length)show("O estoque abriu parcialmente. "+failures.join(" · "),"erro");
}
function updateMovementUnit(){const item=state.items.find(x=>x.id===$('[data-movement-item]').value);$('[name="unit"]',$("#movement-form")).value=item?.stock_unit||"";const lotSelect=$('[data-movement-lot]');const old=lotSelect.value;lotSelect.innerHTML='<option value="">Sem lote específico</option>'+state.lots.filter(l=>l.item_id===item?.id).map(l=>'<option value="'+l.id+'">'+esc(l.lot_code)+' · saldo '+fmt(l.quantity_available)+'</option>').join("");if(old)lotSelect.value=old;}
function openAlertAction(action,itemId){
 const item=state.items.find(x=>x.id===itemId);
 if(action==="sterilization"){switchTab("sterilization");const select=$("[data-sterile-item]");if(select&&itemId){select.value=itemId;$("#sterilization-form").elements.cycle_number.dataset.touched="";updateSterileCycle();}const dateInput=$("#sterilization-form").elements.sterilized_at;if(dateInput&&!dateInput.value){const now=new Date();dateInput.value=now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0")+"T"+String(now.getHours()).padStart(2,"0")+":"+String(now.getMinutes()).padStart(2,"0");}$("#sterilization-form").scrollIntoView({behavior:"smooth",block:"start"});if(select)select.focus();return;}
 if(action==="maintenance"){switchTab("maintenance");const select=$("[data-maintenance-item]");if(select)select.value=itemId||"";$("#maintenance-form").scrollIntoView({behavior:"smooth",block:"start"});if(select)select.focus();return;}
 if(action==="lots"){switchTab("lots");const select=$("[data-lot-item]");if(select)select.value=itemId||"";$("#lot-form").scrollIntoView({behavior:"smooth",block:"start"});if(select)select.focus();return;}
 if(action==="movement"){switchTab("movements");const select=$("[data-movement-item]");if(select){select.value=itemId||"";updateMovementUnit();}$("#movement-form").scrollIntoView({behavior:"smooth",block:"start"});if(select)select.focus();return;}
 if(action==="edit-item"&&item){const f=$("#item-form");Object.entries(item).forEach(([k,v])=>{if(f.elements[k]&&k!=="stock_quantity")f.elements[k].value=v??"";});f.elements.id.value=item.id;f.elements.stock_quantity.value=item.stock_quantity;f.elements.stock_quantity.disabled=true;updateItemCategoryFields();$("#item-form-title").textContent="Editar cadastro";$("#cancel-item-edit").hidden=false;switchTab("items");$("#item-form").scrollIntoView({behavior:"smooth",block:"start"});}
}
function updateSterileCycle(){const itemId=$('[data-sterile-item]').value;const cycles=state.sterilizations.filter(x=>x.item_id===itemId);const next=cycles.reduce((n,x)=>Math.max(n,Number(x.cycle_number)),0)+1;const f=$("#sterilization-form");if(itemId&&!f.elements.cycle_number.dataset.touched)f.elements.cycle_number.value=next;}
function updateItemCategoryFields(){
 const f=$("#item-form"),isEquipment=f.elements.category.value==="equipamento";
 $$("[data-equipment-field]",f).forEach(el=>el.hidden=!isEquipment);
 $$("[data-expiry-field]",f).forEach(el=>el.hidden=isEquipment);
 if(isEquipment){f.elements.expiry_policy.value="not_applicable";f.elements.expires_at.value="";}
 
 f.elements.expires_at.required=!isEquipment&&f.elements.expiry_policy.value==="date";
}
$("#item-form").elements.category.addEventListener("change",()=>{if($("#item-form").elements.category.value!=="equipamento"&&$("#item-form").elements.expiry_policy.value==="not_applicable")$("#item-form").elements.expiry_policy.value="date";updateItemCategoryFields();});
$("#item-form").elements.expiry_policy.addEventListener("change",updateItemCategoryFields);
$('[data-movement-item]').addEventListener("change",updateMovementUnit);
$('[data-sterile-item]').addEventListener("change",()=>{$("#sterilization-form").elements.cycle_number.dataset.touched="";updateSterileCycle();});
$("#sterilization-form").elements.cycle_number.addEventListener("input",e=>e.target.dataset.touched="1");
$('[data-alerts]').addEventListener("click",event=>{const button=event.target.closest("[data-alert-action]");if(button)openAlertAction(button.dataset.alertAction,button.dataset.itemId);});
$('[data-search-items]').addEventListener("input",renderItems);
$('[data-search-equipment]').addEventListener("input",renderEquipmentList);
updateItemCategoryFields();
$('[data-lot-item]').addEventListener("change",()=>{const id=$('[data-lot-item]').value;const item=state.items.find(x=>x.id===id);const lotForm=$("#lot-form");const policy=lotForm.elements.expiry_policy;if(item&&item.expiry_policy!=="not_informed")policy.value=item.expiry_policy;if(item?.expires_at&&item.expiry_policy==="date")lotForm.elements.expires_at.value=item.expires_at;});
$("#item-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget;const d=formObj(f);const id=d.id;if(d.category!=="equipamento"&&d.expiry_policy==="date"&&!d.expires_at)return show("Informe a data de validade do produto ou altere o controle de validade.","erro");
 const payload={name:d.name.trim(),category:d.category,expires_at:d.category==="equipamento"||d.expiry_policy!=="date"?null:nullable(d.expires_at),subcategory:nullable(d.subcategory),brand:nullable(d.brand),manufacturer:nullable(d.manufacturer),supplier:nullable(d.supplier),description:nullable(d.description),stock_unit:d.stock_unit,minimum_stock:Number(d.minimum_stock||0),expiry_policy:d.category==="equipamento"?"not_applicable":d.expiry_policy,storage_location:nullable(d.storage_location),asset_serial:nullable(d.asset_serial),acquisition_date:nullable(d.acquisition_date),acquisition_cost:numberNull(d.acquisition_cost),purchase_price:numberNull(d.purchase_price),purchase_pack_quantity:Number(d.purchase_pack_quantity||1),warranty_until:nullable(d.warranty_until),maintenance_interval_days:numberNull(d.maintenance_interval_days),next_maintenance_at:nullable(d.next_maintenance_at),notes:nullable(d.notes)};
 try{
  if(id){const {error}=await supabase.from("clinic_stock_items").update(payload).eq("id",id);if(error)throw error;show("Cadastro atualizado. O saldo permanece preservado.");}
  else{payload.stock_quantity=0;payload.created_by=ctx.session.user.id;const {data,error}=await supabase.from("clinic_stock_items").insert(payload).select().single();if(error)throw error;const initial=Number(d.stock_quantity||0);if(initial>0){const {error:me}=await supabase.from("clinic_stock_movements").insert({item_id:data.id,movement_type:"entry",quantity:initial,unit:data.stock_unit,reason:"Saldo inicial do cadastro",created_by:ctx.session.user.id});if(me)throw me;}show("Item cadastrado no estoque central.");}
  resetItemForm();await reloadAll();
 }catch(err){show("Não foi possível salvar: "+err.message,"erro");}
});
function resetItemForm(){const f=$("#item-form");f.reset();f.elements.id.value="";f.elements.stock_quantity.disabled=false;f.elements.stock_quantity.value="0";f.elements.minimum_stock.value="0";state.editingId=null;$("#item-form-title").textContent="Cadastrar item";$("#cancel-item-edit").hidden=true;updateItemCategoryFields();}
$("#cancel-item-edit").addEventListener("click",resetItemForm);
$("[data-equipment-list]").addEventListener("click",e=>{
  const button=e.target.closest("[data-edit-equipment]");if(!button)return;
  const x=state.items.find(i=>i.id===button.dataset.editEquipment);if(!x)return;
  const f=$("#item-form");Object.entries(x).forEach(([k,v])=>{if(f.elements[k]&&k!=="stock_quantity")f.elements[k].value=v??"";});
  f.elements.id.value=x.id;f.elements.stock_quantity.value=x.stock_quantity;f.elements.stock_quantity.disabled=true;
  updateItemCategoryFields();$("#item-form-title").textContent="Editar equipamento";$("#cancel-item-edit").hidden=false;
  switchTab("items");$("#item-form").scrollIntoView({behavior:"smooth",block:"start"});
});
$("[data-items]").addEventListener("click",async e=>{
 const edit=e.target.closest("[data-edit-item]");const toggle=e.target.closest("[data-toggle-item]");
 if(edit){const x=state.items.find(i=>i.id===edit.dataset.editItem);if(!x)return;const f=$("#item-form");Object.entries(x).forEach(([k,v])=>{if(f.elements[k]&&k!=="stock_quantity")f.elements[k].value=v??"";});f.elements.id.value=x.id;f.elements.stock_quantity.value=x.stock_quantity;f.elements.stock_quantity.disabled=true;updateItemCategoryFields();$("#item-form-title").textContent="Editar cadastro";$("#cancel-item-edit").hidden=false;switchTab("items");$("#item-form").scrollIntoView({behavior:"smooth",block:"start"});}
 if(toggle){const x=state.items.find(i=>i.id===toggle.dataset.toggleItem);if(!x)return;const next=x.status==="active"?"inactive":"active";if(!confirm((next==="inactive"?"Inativar":"Reativar")+" "+x.name+"?"))return;const {error}=await supabase.from("clinic_stock_items").update({status:next}).eq("id",x.id);if(error)show("Não foi possível alterar o status: "+error.message,"erro");else{show("Status atualizado.");await reloadAll();}}
});
$("#lot-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget,d=formObj(f);const qty=Number(d.quantity_received);const policy=d.expiry_policy;const exp=nullable(d.expires_at);
 if(policy==="date"&&!exp)return show("Informe a data de validade do lote.","erro");
 try{const {data:lot,error}=await supabase.from("clinic_stock_lots").insert({item_id:d.item_id,lot_code:d.lot_code.trim(),supplier:nullable(d.supplier),received_at:nullable(d.received_at),expires_at:policy==="date"?exp:null,expiry_policy:policy,quantity_received:qty,quantity_available:0,storage_location:nullable(d.storage_location),notes:nullable(d.notes),created_by:ctx.session.user.id}).select().single();if(error)throw error;
 const item=state.items.find(x=>x.id===d.item_id);const {error:me}=await supabase.from("clinic_stock_movements").insert({item_id:d.item_id,lot_id:lot.id,movement_type:"entry",quantity:qty,unit:item.stock_unit,reason:"Recebimento do lote "+d.lot_code,created_by:ctx.session.user.id});if(me)throw me;
 f.reset();show("Lote registrado e saldo incorporado ao estoque central.");await reloadAll();
 }catch(err){show("Não foi possível registrar o lote: "+err.message,"erro");}
});
$("#movement-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget,d=formObj(f);const item=state.items.find(x=>x.id===d.item_id);if(!item)return show("Selecione um item.","erro");if(d.movement_type==="distribution"&&!d.destination)return show("Selecione a unidade de destino.","erro");if(d.lot_id==="")d.lot_id=null;
 try{const {error}=await supabase.from("clinic_stock_movements").insert({item_id:d.item_id,lot_id:d.lot_id,movement_type:d.movement_type,quantity:Number(d.quantity),unit:item.stock_unit,destination:nullable(d.destination),reason:d.reason.trim(),movement_at:d.movement_at?new Date(d.movement_at).toISOString():new Date().toISOString(),created_by:ctx.session.user.id});if(error)throw error;f.reset();show("Movimentação registrada. Saldo central atualizado.");await reloadAll();}
 catch(err){show("Movimentação não registrada: "+err.message,"erro");}
});
$("#sterilization-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget,d=formObj(f);
 try{const {error}=await supabase.from("clinic_sterilization_cycles").insert({item_id:d.item_id,cycle_number:Number(d.cycle_number),quantity:Number(d.quantity),method:d.method,sterilized_at:new Date(d.sterilized_at).toISOString(),responsible:d.responsible.trim(),equipment_used:nullable(d.equipment_used),indicator_result:d.indicator_result,next_sterilization_due:nullable(d.next_sterilization_due),status:d.status,notes:nullable(d.notes),created_by:ctx.session.user.id});if(error)throw error;f.reset();f.elements.quantity.value="1";show("Ciclo de esterilização registrado no histórico.");await loadSterilizations();renderAlerts();}
 catch(err){show("Não foi possível registrar o ciclo: "+err.message,"erro");}
});
$("#maintenance-form").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget,d=formObj(f);
 try{const {error}=await supabase.from("clinic_equipment_maintenance").insert({item_id:d.item_id,maintenance_type:d.maintenance_type,performed_at:d.performed_at,next_due_at:nullable(d.next_due_at),provider:nullable(d.provider),cost:numberNull(d.cost),description:d.description.trim(),status:d.status,created_by:ctx.session.user.id});if(error)throw error;
 if(d.next_due_at){const {error:ue}=await supabase.from("clinic_stock_items").update({next_maintenance_at:d.next_due_at,status:"active"}).eq("id",d.item_id);if(ue)throw ue;}
 f.reset();show("Manutenção registrada.");await loadMaintenance();await loadItems();renderAlerts();}
 catch(err){show("Não foi possível registrar a manutenção: "+err.message,"erro");}
});
(async()=>{try{await reloadAll();const params=new URLSearchParams(window.location.search);const tab=params.get("tab"),itemId=params.get("item_id");if(tab==="sterilization")openAlertAction("sterilization",itemId);else if(tab==="maintenance")openAlertAction("maintenance",itemId);else if(tab==="items")openAlertAction("edit-item",itemId);}catch(err){show("Falha ao carregar o Estoque Clínico: "+err.message,"erro");}})();
