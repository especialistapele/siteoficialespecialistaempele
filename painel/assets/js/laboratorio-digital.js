import { supabase, exigirAdmin, configurarBotaoSair, mostrarFlash } from "/painel/assets/js/painel-auth.js";
import { renderSidebarAdmin, configurarMenuAdmin } from "/painel/assets/js/admin-sidebar.js";
import { escapeHtml } from "/painel/assets/js/sanitize.js";
import { initLaboratorioPesquisa } from "/painel/assets/js/laboratorio-pesquisa.js?v=20261225-oleo-facial-lote30-v1";

// A navegação entre as áreas do laboratório é registrada imediatamente,
// antes de qualquer chamada assíncrona de autenticação ou consulta ao banco.
document.addEventListener("click", event => {
  const formulationToggle = event.target.closest("[data-toggle-formulation-form]");
  if (formulationToggle) {
    const content = document.querySelector("#formulation-form-content");
    if (content) {
      const opening = content.hidden;
      content.hidden = !opening;
      formulationToggle.setAttribute("aria-expanded", String(opening));
      formulationToggle.textContent = opening ? "− Recolher formulário" : "＋ Abrir formulário";
      if (opening) content.querySelector("input,select,textarea")?.focus({ preventScroll: true });
    }
    return;
  }
  const tab = event.target.closest(".lab-tab");
  if (!tab) return;
  document.querySelectorAll(".lab-tab").forEach(button => button.classList.toggle("active", button === tab));
  document.querySelectorAll(".lab-panel").forEach(panel => panel.classList.toggle("active", panel.id === "painel-" + tab.dataset.tab));
});

const sidebar = document.querySelector("[data-sidebar]");
sidebar.innerHTML = renderSidebarAdmin("laboratorio", "Administrador");
configurarMenuAdmin();
const contexto = await exigirAdmin();
if (!contexto) throw new Error("Acesso administrativo obrigatório.");
sidebar.innerHTML = renderSidebarAdmin("laboratorio", contexto.perfil.full_name || "Administrador");
delete sidebar.dataset.menuAdminConfigurado;
configurarMenuAdmin();
configurarBotaoSair();

const flash = document.querySelector("[data-flash]");
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const state = { materials: [], materialLots: [], equipment: [], movements: [], experiments: [], selected: null, editingMaterialId: null, editingEquipmentId: null, events: [], evaluations: [], diary: [], pendingExperimentPayload: null, pendingExperimentMaterials: null };
const labelStatus = { draft:"Rascunho", macerating:"Em maceração", filtered:"Filtrado", resting:"Em repouso", completed:"Concluído", archived:"Arquivado" };
const fmtDate = value => value ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T12:00:00" : value).toLocaleDateString("pt-BR") : "—";
const fmtDateTime = value => value ? new Date(value).toLocaleString("pt-BR") : "—";
const dateAfter = (value, days) => { if (!value) return null; const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T12:00:00" : value); if (Number.isNaN(date.getTime())) return null; date.setDate(date.getDate() + Number(days)); const pad = n => String(n).padStart(2,"0"); return date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate()); };
const evaluationDateFromFiltration = (filtrationAt, days) => dateAfter(filtrationAt, days);
const isAromatizer = experiment => /aromatizador/i.test([experiment?.title,experiment?.formulation_snapshot?.formulation_type,experiment?.formulation_snapshot?.formulation_name,experiment?.formulation_snapshot?.name].filter(Boolean).join(" "));
// O campo legado filtration_at guarda a data do marco de processamento; o rótulo depende do método.
const experimentProcess = experiment => {
  const methodText=[experiment?.extraction_method,experiment?.method,experiment?.formulation_snapshot?.method,experiment?.formulation_development_plan?.method,experiment?.formulation_development_plan?.process?.method].filter(Boolean).join(" ");
  const maturationWorkflow=experiment?.formulation_development_plan?.maturation_workflow;
  const configuredMaturation=Boolean(maturationWorkflow?.enabled&&/matura/i.test(maturationWorkflow?.method||methodText));
  if(configuredMaturation) return { noun:"maturação", verb:"maturar", title:"1ª análise olfativa após maturação", dateLabel:"Data e hora da 1ª análise olfativa após maturação", action:"Salvar 1ª análise olfativa após maturação", eventType:"other", eventTitle:"1ª análise olfativa após maturação registrada" };
  const homogenization = /homogeneiza/i.test(methodText);
  return homogenization
    ? { noun:"homogeneização", verb:"homogeneizar", title:"Registro após homogeneização", dateLabel:"Data e hora da homogeneização", action:"Salvar registro após homogeneização", eventType:"other", eventTitle:"Homogeneização registrada" }
    : { noun:"filtração", verb:"filtrar", title:"Registro após filtração", dateLabel:"Data e hora da filtração", action:"Salvar registro após filtração", eventType:"filtration", eventTitle:"Filtração registrada" };
};
const val = id => $("#" + id).value.trim();
const numberOrNull = id => val(id) === "" ? null : Number(val(id));
const show = (message, type="sucesso") => mostrarFlash(flash, message, type);
const safe = value => escapeHtml(value == null ? "" : String(value));
const expiryLabel = item => item.expiry_indefinite ? "Prazo indeterminado" : item.expires_at ? fmtDate(item.expires_at) : "Não informada";
async function syncPrimaryMaterialLot(material) {
  if (!material?.lot_number?.trim()) return;
  const { data: existing, error: readError } = await supabase.from("lab_material_lots").select("id")
    .eq("raw_material_id", material.id).eq("source_material_record", true).maybeSingle();
  if (readError) throw readError;
  const payload = {
    raw_material_id: material.id, lot_code: material.lot_number.trim(),
    supplier: material.supplier || null, received_at: material.received_date || null,
    harvested_at: material.harvest_date || null, expires_at: material.expires_at || null,
    expiry_indefinite: Boolean(material.expiry_indefinite), unit: material.stock_unit,
    storage_conditions: material.storage_conditions || null, notes: material.notes || null,
    created_by: material.created_by || contexto.session.user.id, source_material_record: true
  };
  if (existing) {
    // Preserve the historical unit of the original lot if the material's stock unit is reclassified.
    const existingPayload = { ...payload };
    delete existingPayload.unit;
    const { error } = await supabase.from("lab_material_lots").update(existingPayload).eq("id", existing.id);
    if (error) throw error;
  } else {
    payload.quantity_received = Number(material.stock_quantity || 0);
    payload.quantity_available = Number(material.stock_quantity || 0);
    const { error } = await supabase.from("lab_material_lots").insert(payload);
    if (error) throw error;
  }
  document.dispatchEvent(new Event("lab:lots-refresh"));
}
const LAB_CATEGORY_LABELS = {aromas:"Aromas",manteigas:"Manteigas",oleos_massagem:"Óleos de massagem",extratos:"Extratos",balms:"Balms",desodorantes:"Desodorantes",velas:"Velas",outros:"Outros"};
const localDateTime = value => { if (!value) return ""; const d = new Date(value); const pad = n => String(n).padStart(2,"0"); return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+"T"+pad(d.getHours())+":"+pad(d.getMinutes()); };

function switchTab(name) {
  $$(".lab-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  $$(".lab-panel").forEach(p => p.classList.toggle("active", p.id === "painel-" + name));
}
// A navegação é delegada no início do módulo para não depender da autenticação assíncrona.

async function loadMaterials() {
  const { data, error } = await supabase.from("lab_raw_materials").select("*").order("name");
  if (error) throw error;
  state.materials = data || [];
  const { data: lots, error: lotsError } = await supabase.from("lab_material_lots")
    .select("id,raw_material_id,lot_code,supplier,quantity_received,quantity_available,unit,status,received_at,notes,raw_material:lab_raw_materials(name)")
    .order("created_at");
  if (lotsError) throw lotsError;
  state.materialLots = lots || [];
  renderRawMaterialStock();
  renderMaterials();
  $("#exp-material").innerHTML = '<option value="">Não vincular agora</option>' + state.materials.filter(x => x.active).map(x => '<option value="' + safe(x.id) + '">' + safe(x.name) + (x.botanical_name ? " — " + safe(x.botanical_name) : "") + '</option>').join("");
  updateExperimentMaterialAvailability();
  renderStockAlerts(); renderPurchases(); refreshStockItemOptions();
}
function renderRawMaterialStock() {
  const target = $("[data-raw-material-stock]");
  if (!target) return;
  const visibleLots = state.materialLots.filter(lot =>
    Number(lot.quantity_received || 0) > 0 || Number(lot.quantity_available || 0) > 0
  );
  target.innerHTML = visibleLots.length ? visibleLots.map(lot => {
    const available = Number(lot.quantity_available || 0);
    const received = Number(lot.quantity_received || 0);
    const status = lot.status === "available" && available > 0 ? "Disponível" : "Esgotado / encerrado";
    return '<tr><td><strong>' + safe(lot.raw_material?.name || "Matéria-prima") + '</strong></td>' +
      '<td>' + safe(lot.lot_code || "—") + '</td><td>' + safe(lot.supplier || "—") + '</td>' +
      '<td>' + safe(received.toLocaleString("pt-BR")) + ' ' + safe(lot.unit || "—") + '</td>' +
      '<td><strong>' + safe(available.toLocaleString("pt-BR")) + ' ' + safe(lot.unit || "—") + '</strong></td>' +
      '<td><span class="lab-chip">' + status + '</span></td></tr>';
  }).join("") : '<tr><td colspan="6" class="lab-empty">Nenhum lote de matéria-prima cadastrado.</td></tr>';
}

function renderMaterials() {
  const term = ($("#search-materials")?.value || "").toLocaleLowerCase("pt-BR");
  const list = state.materials.filter(m => [m.name,m.botanical_name,m.supplier,m.origin,m.lot_number].join(" ").toLocaleLowerCase("pt-BR").includes(term));
  $("[data-materials]").innerHTML = list.length ? list.map(m => {
    const low=Number(m.stock_quantity||0)<=Number(m.minimum_stock||0);
    const price=m.purchase_price==null?"Não informado":"R$ "+Number(m.purchase_price).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
    return '<tr><td><strong>'+safe(m.name)+'</strong><div class="lab-muted">'+safe(m.botanical_name||"")+'</div></td><td>'+safe(m.plant_part||"—")+'</td><td>'+safe(m.origin||"—")+'<div class="lab-muted">'+safe(m.lot_number||"")+'</div></td><td>'+safe(expiryLabel(m))+'</td><td><strong>'+safe(m.stock_quantity||0)+' '+safe(m.stock_unit||"g")+'</strong><div class="lab-muted">Mínimo: '+safe(m.minimum_stock||0)+' '+safe(m.stock_unit||"g")+'</div><span class="lab-chip" style="background:'+(low?"#f8e8e5":"#e8f1e9")+';color:'+(low?"#9b3428":"#32633d")+'">'+(low?(Number(m.stock_quantity||0)<=0?"Sem estoque":"Estoque baixo"):"Estoque normal")+'</span></td><td>'+price+'<div class="lab-muted">'+safe(m.purchase_pack_quantity||1)+' '+safe(m.stock_unit||"g")+'/embalagem</div></td><td><span class="lab-chip">'+(m.active?"Ativa":"Inativa")+'</span></td><td><button type="button" data-stock-material="'+safe(m.id)+'">Movimentar</button> · <button type="button" data-edit-material="'+safe(m.id)+'">Editar</button> · <button type="button" data-delete-material="'+safe(m.id)+'">Excluir</button> · <button type="button" data-toggle-material="'+safe(m.id)+'">'+(m.active?"Desativar":"Reativar")+'</button></td></tr>';
  }).join("") : '<tr><td colspan="8" class="lab-empty">Nenhuma matéria-prima encontrada.</td></tr>';
}
$("#search-materials").addEventListener("input", renderMaterials);
$("[data-materials]").addEventListener("click", async event => {
  const stockButton = event.target.closest("[data-stock-material]");
  if (stockButton) { switchTab("estoque"); $("#stock-item-type").value="raw_material"; refreshStockItemOptions(); $("#stock-item").value=stockButton.dataset.stockMaterial; syncStockUnit(); return; }
  const editButton = event.target.closest("[data-edit-material]");
  if (editButton) { beginMaterialEdit(editButton.dataset.editMaterial); return; }
  const deleteButton = event.target.closest("[data-delete-material]");
  if (deleteButton) { await deleteMaterial(deleteButton.dataset.deleteMaterial); return; }
  const button = event.target.closest("[data-toggle-material]");
  if (!button) return;
  const material = state.materials.find(m => m.id === button.dataset.toggleMaterial);
  if (!material) return;
  const { error } = await supabase.from("lab_raw_materials").update({ active: !material.active }).eq("id", material.id);
  if (error) return show("Não foi possível atualizar a matéria-prima: " + error.message, "erro");
  await loadMaterials();
  show("Status da matéria-prima atualizado.");
});

function resetMaterialForm() {
  const form=$("#form-material");
  form.reset();
  $("#mat-expires-at").disabled=true;
  state.editingMaterialId=null;
  $("#mat-stock-quantity").disabled=false;
  $("#mat-stock-quantity").value="0";
  $("#mat-purchase-price").value=""; $("#mat-purchase-pack-quantity").value="1";
  $("#form-material label[for=mat-stock-quantity]").textContent="Quantidade inicial";
  $("#mat-stock-unit-help").textContent="A unidade define como o saldo será controlado.";
  $("#form-material button[type=submit]").textContent="Salvar matéria-prima";
  $("#cancel-material-edit").hidden=true;
}
function beginMaterialEdit(id) {
  const m=state.materials.find(item=>item.id===id);
  if(!m)return;
  state.editingMaterialId=id;
  $("#mat-name").value=m.name||"";
  $("#mat-botanical").value=m.botanical_name||"";
  $("#mat-part").value=m.plant_part||"";
  $("#mat-origin").value=m.origin||"";
  $("#mat-supplier").value=m.supplier||"";
  $("#mat-lot").value=m.lot_number||"";
  $("#mat-harvest").value=m.harvest_date||"";
  $("#mat-received").value=m.received_date||"";
  $("#mat-expiry-type").value=m.expiry_indefinite?"indefinite":m.expires_at?"date":"not_informed";
  $("#mat-expires-at").value=m.expires_at||"";
  $("#mat-expires-at").disabled=$("#mat-expiry-type").value!=="date";
  $("#mat-stock-unit").value=m.stock_unit||"g";
  $("#mat-min-stock").value=m.minimum_stock??0;
  $("#mat-storage").value=m.storage_conditions||"";
  $("#mat-notes").value=m.notes||"";
  $("#mat-stock-quantity").value=m.stock_quantity??0;
  $("#mat-purchase-price").value=m.purchase_price??""; $("#mat-purchase-pack-quantity").value=m.purchase_pack_quantity??1;
  $("#mat-stock-quantity").disabled=false;
  $("#form-material label[for=mat-stock-quantity]").textContent="Saldo atual / novo saldo";
  $("#mat-stock-unit-help").textContent="Se alterar a unidade, informe novamente o saldo na nova unidade. O sistema não fará conversão automática.";
  $("#form-material button[type=submit]").textContent="Salvar alterações";
  $("#cancel-material-edit").hidden=false;
  $("#form-material").scrollIntoView({behavior:"smooth",block:"start"});
  $("#mat-name").focus();
}
$("#cancel-material-edit").addEventListener("click",resetMaterialForm);
$("#mat-expiry-type").addEventListener("change",()=>{$("#mat-expires-at").disabled=$("#mat-expiry-type").value!=="date";if($("#mat-expiry-type").value!=="date")$("#mat-expires-at").value="";});
$("#mat-stock-unit").addEventListener("change",()=>{
  const current=state.materials.find(m=>m.id===state.editingMaterialId);
  if(!current||current.stock_unit===$("#mat-stock-unit").value)return;
  $("#mat-stock-quantity").value="";
  $("#mat-min-stock").value="0";
  $("#mat-stock-unit-help").textContent="Unidade alterada. Informe o novo saldo e revise o estoque mínimo na unidade "+$("#mat-stock-unit").value+". Nenhuma conversão será presumida.";
});
async function deleteMaterial(id) {
  const m=state.materials.find(item=>item.id===id);
  if(!m)return;
  if(!window.confirm('Excluir definitivamente "'+m.name+'"? Esta ação não pode ser desfeita.'))return;
  const [moves,lots]=await Promise.all([
    supabase.from("lab_stock_movements").select("id",{count:"exact",head:true}).eq("raw_material_id",id),
    supabase.from("lab_material_lots").select("id",{count:"exact",head:true}).eq("raw_material_id",id)
  ]);
  if(moves.error||lots.error)return show("Não foi possível verificar o histórico para exclusão.","erro");
  if((moves.count||0)>0||(lots.count||0)>0)return show("Esta matéria-prima possui movimentações de estoque ou lotes vinculados. Para preservar o histórico, use Desativar em vez de excluir.","erro");
  const {error}=await supabase.from("lab_raw_materials").delete().eq("id",id);
  if(error)return show("Não foi possível excluir a matéria-prima: "+error.message,"erro");
  if(state.editingMaterialId===id)resetMaterialForm();
  await Promise.all([loadMaterials(),loadDashboard()]);
  show("Matéria-prima excluída.");
}
$("#form-material").addEventListener("submit", async event => {
  event.preventDefault();
  const payload = {
    name: val("mat-name"), botanical_name: val("mat-botanical") || null,
    plant_part: val("mat-part") || null, origin: val("mat-origin") || null,
    supplier: val("mat-supplier") || null, lot_number: val("mat-lot") || null,
    harvest_date: val("mat-harvest") || null, received_date: val("mat-received") || null,
    expires_at: $("#mat-expiry-type").value==="date" ? (val("mat-expires-at")||null) : null,
    expiry_indefinite: $("#mat-expiry-type").value==="indefinite",
    storage_conditions: val("mat-storage") || null, notes: val("mat-notes") || null,
    stock_unit: val("mat-stock-unit"), minimum_stock: numberOrNull("mat-min-stock") ?? 0,
    purchase_price: numberOrNull("mat-purchase-price"), purchase_pack_quantity: numberOrNull("mat-purchase-pack-quantity") ?? 1
  };
  if(state.editingMaterialId) {
    const current=state.materials.find(m=>m.id===state.editingMaterialId);
    const targetQuantity = numberOrNull("mat-stock-quantity") ?? 0;
    if(current&&current.stock_unit!==payload.stock_unit&&!window.confirm("A unidade será alterada de "+current.stock_unit+" para "+payload.stock_unit+". O saldo antigo será zerado e os lotes anteriores ficarão encerrados. O novo saldo será registrado como "+targetQuantity+" "+payload.stock_unit+". Não haverá conversão automática. Deseja continuar?"))return;
    const {error:stockError}=await supabase.rpc("lab_adjust_raw_material_stock",{
      p_raw_material_id:state.editingMaterialId,
      p_target_quantity:targetQuantity,
      p_target_unit:payload.stock_unit,
      p_reason:"Ajuste realizado na edição do cadastro da matéria-prima"
    });
    if(stockError)return show("Não foi possível ajustar o estoque: "+stockError.message,"erro");
    const {error}=await supabase.from("lab_raw_materials").update(payload).eq("id",state.editingMaterialId);
    if(error)return show("Erro ao atualizar matéria-prima: "+error.message,"erro");
    const {data:updatedMaterial,error:materialReadError}=await supabase.from("lab_raw_materials").select("*").eq("id",state.editingMaterialId).single();
    if(materialReadError)return show("Matéria-prima atualizada, mas não foi possível sincronizar seu lote: "+materialReadError.message,"erro");
    try { await syncPrimaryMaterialLot(updatedMaterial); } catch(syncError) { return show("Matéria-prima atualizada, mas houve falha ao sincronizar a rastreabilidade: "+syncError.message,"erro"); }
    resetMaterialForm();
    await Promise.all([loadMaterials(),loadDashboard()]);
    return show("Matéria-prima atualizada.");
  }
  payload.created_by=contexto.session.user.id;
  const initialQuantity = numberOrNull("mat-stock-quantity") ?? 0;
  const { data: createdMaterial, error } = await supabase.from("lab_raw_materials").insert(payload).select("id").single();
  if (error) return show("Erro ao salvar matéria-prima: " + error.message, "erro");
  if (initialQuantity > 0) { const { error: movementError } = await supabase.from("lab_stock_movements").insert({item_type:"raw_material",raw_material_id:createdMaterial.id,movement_type:"entry",quantity:initialQuantity,unit:payload.stock_unit,reason:"Saldo inicial do cadastro",created_by:contexto.session.user.id}); if (movementError) return show("Matéria-prima cadastrada, mas o saldo inicial não foi lançado: "+movementError.message,"erro"); }
  const {data:createdRecord,error:createdReadError}=await supabase.from("lab_raw_materials").select("*").eq("id",createdMaterial.id).single();
  if(createdReadError)return show("Matéria-prima cadastrada, mas não foi possível preparar a rastreabilidade: "+createdReadError.message,"erro");
  try { await syncPrimaryMaterialLot(createdRecord); } catch(syncError) { return show("Matéria-prima cadastrada, mas houve falha ao sincronizar a rastreabilidade: "+syncError.message,"erro"); }
  resetMaterialForm();
  await loadMaterials();
  await loadDashboard();
  show("Matéria-prima cadastrada na biblioteca.");
});


async function loadEquipment(){const {data,error}=await supabase.from("lab_equipment").select("*").order("name");if(error)throw error;state.equipment=data||[];renderEquipment();renderStockAlerts();renderPurchases();refreshStockItemOptions();}
function renderEquipment(){
 const term=($("#search-equipment")?.value||"").toLocaleLowerCase("pt-BR");
 const rows=state.equipment.filter(x=>[x.name,x.category,x.description].join(" ").toLocaleLowerCase("pt-BR").includes(term));
 $("[data-equipment]").innerHTML=rows.length?rows.map(x=>{const low=Number(x.stock_quantity||0)<=Number(x.minimum_stock||0);const price=x.purchase_price==null?"Não informado":moneyBR(x.purchase_price);return '<tr><td><strong>'+safe(x.name)+'</strong><div class="lab-muted">'+safe(x.category||"Sem categoria")+'</div></td><td><strong>'+safe(x.stock_quantity||0)+' '+safe(x.stock_unit||"un")+'</strong><div class="lab-muted">Mínimo: '+safe(x.minimum_stock||0)+' '+safe(x.stock_unit||"un")+'</div></td><td>'+price+'<div class="lab-muted">'+safe(x.purchase_pack_quantity||1)+' '+safe(x.stock_unit||"un")+'/embalagem</div></td><td><span class="lab-chip">'+(low?(Number(x.stock_quantity||0)<=0?"Sem estoque":"Estoque baixo"):"Estoque normal")+'</span></td><td><span class="lab-chip">'+(x.active?"Ativo":"Inativo")+'</span></td><td><button type="button" data-stock-equipment="'+safe(x.id)+'">Movimentar</button> · <button type="button" data-edit-equipment="'+safe(x.id)+'">Editar</button> · <button type="button" data-toggle-equipment="'+safe(x.id)+'">'+(x.active?"Desativar":"Reativar")+'</button></td></tr>';}).join(""):'<tr><td colspan="6" class="lab-empty">Nenhum utensílio ou material cadastrado.</td></tr>';
}
function resetEquipmentForm(){const f=$("#form-equipment");f.reset();f.elements.id.value="";f.elements.initial_quantity.value="0";f.elements.purchase_pack_quantity.value="1";state.editingEquipmentId=null;f.querySelector('button[type="submit"]').textContent="Cadastrar material";$("#cancel-equipment-edit").hidden=true;}
function beginEquipmentEdit(id){const x=state.equipment.find(item=>item.id===id);if(!x)return;const f=$("#form-equipment");f.elements.id.value=x.id;f.elements.name.value=x.name||"";f.elements.category.value=x.category||"";f.elements.initial_quantity.value=x.stock_quantity??0;f.elements.stock_unit.value=x.stock_unit||"un";f.elements.minimum_stock.value=x.minimum_stock??0;f.elements.purchase_price.value=x.purchase_price??"";f.elements.purchase_pack_quantity.value=x.purchase_pack_quantity??1;f.elements.description.value=x.description||"";f.elements.notes.value=x.notes||"";state.editingEquipmentId=id;f.querySelector('button[type="submit"]').textContent="Salvar alterações";$("#cancel-equipment-edit").hidden=false;f.scrollIntoView({behavior:"smooth",block:"start"});}

$("#search-equipment").addEventListener("input",renderEquipment);
$("[data-equipment]").addEventListener("click",async event=>{const stock=event.target.closest("[data-stock-equipment]");if(stock){switchTab("estoque");$("#stock-item-type").value="equipment";refreshStockItemOptions();$("#stock-item").value=stock.dataset.stockEquipment;syncStockUnit();return;}const edit=event.target.closest("[data-edit-equipment]");if(edit){beginEquipmentEdit(edit.dataset.editEquipment);return;}const toggle=event.target.closest("[data-toggle-equipment]");if(!toggle)return;const item=state.equipment.find(x=>x.id===toggle.dataset.toggleEquipment);if(!item)return;const {error}=await supabase.from("lab_equipment").update({active:!item.active}).eq("id",item.id);if(error)return show("Não foi possível atualizar o material: "+error.message,"erro");await loadEquipment();show("Status do material atualizado.");});
$("#cancel-equipment-edit").addEventListener("click",resetEquipmentForm);
$("#form-equipment").addEventListener("submit",async event=>{
 event.preventDefault();const f=event.currentTarget;
 const payload={name:f.elements.name.value.trim(),category:f.elements.category.value.trim()||null,description:f.elements.description.value.trim()||null,stock_unit:f.elements.stock_unit.value,minimum_stock:Number(f.elements.minimum_stock.value||0),purchase_price:f.elements.purchase_price.value===""?null:Number(f.elements.purchase_price.value),purchase_pack_quantity:Number(f.elements.purchase_pack_quantity.value||1),notes:f.elements.notes.value.trim()||null};
 if(state.editingEquipmentId){const {error}=await supabase.from("lab_equipment").update(payload).eq("id",state.editingEquipmentId);if(error)return show("Erro ao atualizar material: "+error.message,"erro");resetEquipmentForm();await loadEquipment();show("Material/utensílio atualizado.");return;}
 payload.created_by=contexto.session.user.id;const initial=Number(f.elements.initial_quantity.value||0);
 const {data,error}=await supabase.from("lab_equipment").insert(payload).select("id").single();
 if(error)return show("Erro ao cadastrar material: "+error.message,"erro");
 if(initial>0){const {error:moveError}=await supabase.from("lab_stock_movements").insert({item_type:"equipment",equipment_id:data.id,movement_type:"entry",quantity:initial,unit:payload.stock_unit,reason:"Saldo inicial do cadastro",created_by:contexto.session.user.id});if(moveError)return show("Material cadastrado, mas o saldo inicial não foi lançado: "+moveError.message,"erro");}
 resetEquipmentForm();await loadEquipment();await loadStockMovements();show("Material/utensílio cadastrado.");
});
function moneyBR(value){return Number(value||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});}
function renderPurchases(){
 const rows=[...state.materials.filter(x=>x.active&&Number(x.minimum_stock||0)>0&&Number(x.stock_quantity||0)<=Number(x.minimum_stock||0)).map(x=>({...x,kind:"Matéria-prima"})),...state.equipment.filter(x=>x.active&&Number(x.minimum_stock||0)>0&&Number(x.stock_quantity||0)<=Number(x.minimum_stock||0)).map(x=>({...x,kind:"Utensílio/material"}))];
 let total=0,missing=0;
 const html=rows.map(x=>{const deficit=Math.max(0,Number(x.minimum_stock)-Number(x.stock_quantity||0));const pack=Number(x.purchase_pack_quantity||1);const packs=Math.max(1,Math.ceil(deficit/pack));const subtotal=x.purchase_price==null?null:packs*Number(x.purchase_price);if(subtotal==null)missing++;else total+=subtotal;return '<tr><td><strong>'+safe(x.name)+'</strong></td><td>'+x.kind+'</td><td>'+safe(x.stock_quantity||0)+' '+safe(x.stock_unit)+'</td><td>'+safe(x.minimum_stock)+' '+safe(x.stock_unit)+'</td><td>'+safe((packs*pack).toLocaleString("pt-BR"))+' '+safe(x.stock_unit)+'</td><td>'+packs+'</td><td>'+(x.purchase_price==null?'<span class="lab-chip">Cadastrar preço</span>':moneyBR(x.purchase_price))+'<div class="lab-muted">'+safe(pack)+' '+safe(x.stock_unit)+'/embalagem</div></td><td>'+(subtotal==null?'—':moneyBR(subtotal))+'</td></tr>';}).join("");
 $("[data-purchase-rows]").innerHTML=html||'<tr><td colspan="8" class="lab-empty">Nenhum item precisa de reposição no momento.</td></tr>';
 $("[data-purchase-count]").textContent=rows.length;$("[data-purchase-total]").textContent=moneyBR(total);$("[data-purchase-missing]").textContent=missing;
}
function refreshStockItemOptions(){const kind=$("#stock-item-type")?.value||"raw_material";const items=kind==="equipment"?state.equipment:state.materials;$("#stock-item").innerHTML='<option value="">Selecione o item…</option>'+items.filter(x=>x.active).map(x=>'<option value="'+safe(x.id)+'">'+safe(x.name)+'</option>').join("");syncStockUnit();}
function syncStockUnit(){const kind=$("#stock-item-type")?.value||"raw_material",id=$("#stock-item")?.value;const item=(kind==="equipment"?state.equipment:state.materials).find(x=>x.id===id);$("#stock-unit").value=item?.stock_unit||"";}
$("#stock-item-type").addEventListener("change",refreshStockItemOptions);$("#stock-item").addEventListener("change",syncStockUnit);
$("#form-stock-movement").addEventListener("submit",async event=>{event.preventDefault();const f=event.currentTarget,kind=f.elements.item_type.value,id=f.elements.item_id.value;if(!id)return show("Selecione o item do estoque.","erro");const payload={item_type:kind,movement_type:f.elements.movement_type.value,quantity:Number(f.elements.quantity.value),unit:$("#stock-unit").value,reason:f.elements.reason.value.trim(),movement_at:f.elements.movement_at.value?new Date(f.elements.movement_at.value).toISOString():new Date().toISOString(),created_by:contexto.session.user.id};if(kind==="equipment")payload.equipment_id=id;else payload.raw_material_id=id;const {error}=await supabase.from("lab_stock_movements").insert(payload);if(error)return show("Movimentação não registrada: "+error.message,"erro");f.reset();$("#stock-item-type").value=kind;refreshStockItemOptions();await Promise.all([loadMaterials(),loadEquipment(),loadStockMovements(),loadDashboard()]);show("Movimentação registrada e saldo atualizado.");});
async function loadStockMovements(){const {data,error}=await supabase.from("lab_stock_movements").select("*, raw_material:lab_raw_materials(name), equipment:lab_equipment(name)").order("movement_at",{ascending:false}).limit(100);if(error)throw error;state.movements=data||[];$("[data-stock-movements]").innerHTML=state.movements.length?state.movements.map(m=>{const name=m.item_type==="equipment"?m.equipment?.name:m.raw_material?.name;return '<tr><td>'+fmtDateTime(m.movement_at)+'</td><td>'+safe(name||"Item removido")+'</td><td><span class="lab-chip">'+(m.movement_type==="entry"?"Entrada":"Saída")+'</span></td><td>'+safe(m.quantity)+' '+safe(m.unit)+'</td><td>'+safe(m.reason)+'</td></tr>';}).join(""):'<tr><td colspan="5" class="lab-empty">Nenhuma movimentação registrada.</td></tr>';}
function renderStockAlerts(){const items=[...state.materials.filter(x=>x.active).map(x=>({...x,kind:"Matéria-prima"})),...state.equipment.filter(x=>x.active).map(x=>({...x,kind:"Utensílio/material"}))];const low=items.filter(x=>Number(x.stock_quantity||0)<=Number(x.minimum_stock||0));const target=$("[data-stock-alerts]");if(!target)return;target.innerHTML=low.length?'<div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>Item</th><th>Saldo</th><th>Mínimo</th><th>Situação</th></tr></thead><tbody>'+low.map(x=>'<tr><td>'+safe(x.name)+'<div class="lab-muted">'+x.kind+'</div></td><td>'+safe(x.stock_quantity||0)+' '+safe(x.stock_unit)+'</td><td>'+safe(x.minimum_stock||0)+' '+safe(x.stock_unit)+'</td><td><span class="lab-chip">'+(Number(x.stock_quantity||0)<=0?"Sem estoque":"Abaixo do mínimo")+'</span></td></tr>').join("")+'</tbody></table></div>':'<div class="lab-empty">Todos os estoques estão acima do limite mínimo.</div>';const stat=$("[data-stat=stock-alerts]");if(stat)stat.textContent=low.length;}

async function loadExperiments() {
  const { data, error } = await supabase.from("lab_experiments").select("*").order("created_at", { ascending:false });
  if (error) throw error;
  state.experiments = data || [];
  renderExperiments();
  const options = '<option value="">Selecione…</option>' + state.experiments.map(e => '<option value="' + safe(e.id) + '">' + safe(e.code + " — " + e.title) + "</option>").join("");
  $("#compare-a").innerHTML = options;
  $("#compare-b").innerHTML = options;
  renderRecent();
}
async function renderExperiments() {
  const categoryFilter=$("#experiment-category-filter")?.value||"";
  const visibleExperiments=state.experiments.filter(e=>!categoryFilter||(categoryFilter==="__unclassified__"?!e.category:e.category===categoryFilter));
  const rows=await Promise.all(visibleExperiments.map(async e=>{
    let packaging="—";
    if(e.packaging_image_path){
      const {data,error}=await supabase.storage.from("laboratorio-digital").createSignedUrl(e.packaging_image_path,3600);
      if(!error&&data?.signedUrl) packaging='<a href="'+safe(data.signedUrl)+'" target="_blank" rel="noopener" title="Ampliar imagem da embalagem"><img src="'+safe(data.signedUrl)+'" alt="Embalagem do experimento '+safe(e.code)+'" style="width:58px;height:58px;object-fit:contain;border:1px solid #e4e3dc;border-radius:8px;background:#fff;padding:3px"></a>';
    }
    return '<tr><td>'+packaging+'</td><td><strong>'+safe(e.code)+'</strong></td><td>'+safe(e.title)+'</td><td><select data-experiment-category="'+safe(e.id)+'" aria-label="Categoria do experimento"><option value="">Classificar…</option>'+Object.entries(LAB_CATEGORY_LABELS).map(([value,label])=>'<option value="'+value+'" '+(e.category===value?'selected':'')+'>'+label+'</option>').join("")+'</select></td><td>'+safe(e.extraction_method||"—")+'</td><td><span class="lab-chip">'+safe(isAromatizer(e)&&!e.filtration_at?"Em maturação — aguardando registro":e.formulation_development_plan?.process?.type==="anhydrous_maturation"?"Em maturação":e.filtration_at?experimentProcess(e).title+" registrado":(labelStatus[e.status]||e.status))+'</span></td><td>'+fmtDate(e.created_at)+'</td><td><button type="button" data-open-experiment="'+safe(e.id)+'">Abrir ficha</button> · <button type="button" data-edit-experiment="'+safe(e.id)+'">Editar</button> · <button type="button" data-delete-experiment="'+safe(e.id)+'" style="color:#a33131;border:1px solid #d9a5a5;background:#fff7f7">Excluir</button></td></tr>';
  }));
  $("[data-experiments]").innerHTML=rows.length?rows.join(""):'<tr><td colspan="8" class="lab-empty">Nenhum experimento cadastrado nesta categoria.</td></tr>';
}
async function openExperimentFromList(id) {
  try {
    if (!state.experiments.some(item => item.id === id)) await loadExperiments();
    await openExperiment(id);
    if (state.selected?.id === id) $("[data-experiment-detail]")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    console.error("Falha ao abrir ficha do experimento:", error);
    show("Não foi possível abrir a ficha do experimento: " + (error?.message || "erro inesperado"), "erro");
  }
}

function renderRecent() {
  const target = $("[data-recent]");
  const rows = state.experiments;
  if (!rows.length) {
    target.innerHTML = '<div class="lab-empty">Ainda não há experimentos registrados.</div>';
    return;
  }
  const forecastDate = (start, days) => {
    if (!start) return null;
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(start) ? start + "T12:00:00" : start);
    if (Number.isNaN(date.getTime())) return null;
    date.setDate(date.getDate() + Number(days || 0));
    const pad = n => String(n).padStart(2,"0");
    return date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate());
  };
  target.innerHTML = rows.map(e => {
    const timeline = [];
    const isAnhydrous=e.formulation_development_plan?.process?.type==="anhydrous_maturation";
    const maturationWorkflow=e.formulation_development_plan?.maturation_workflow||null;
    const isConfiguredMaturation=Boolean(maturationWorkflow?.enabled&&/matura/i.test(maturationWorkflow?.method||""));
    const processInfo=experimentProcess(e);
    const isHomogenization=processInfo.noun==="homogeneização";
    const startDate=e.maceration_start_at||null;
    if (startDate) {
      timeline.push({label:isConfiguredMaturation?"Início do experimento / maturação":isAnhydrous?"Início da maturação":isHomogenization?"Início do processo de homogeneização":"Início da maceração",date:startDate,kind:"actual"});
      const processDays = Number(isConfiguredMaturation?(maturationWorkflow.initial_post_maturation_record_after_days||e.planned_maceration_days||3):(isAnhydrous?(e.formulation_development_plan.process.maturation_days||15):(e.planned_maceration_days ?? 30)));
      const processForecast = !e.filtration_at?forecastDate(startDate, processDays):null;
      if (processForecast) {
        if(isAnhydrous) timeline.push({label:"Primeira avaliação prevista (15 dias)",date:processForecast,kind:"forecast"});
        else {
          const elapsed=Math.floor((new Date(new Date().toDateString())-new Date(new Date(startDate).toDateString()))/86400000);
          const remaining=processDays-elapsed;
          const progress=remaining>0?" — faltam "+remaining+" dia(s)":remaining===0?" — prazo atingido, aguardando registro":" — prazo ultrapassado há "+Math.abs(remaining)+" dia(s)";
          timeline.push({label:(isConfiguredMaturation?"1ª análise olfativa após maturação": "Previsão do "+processInfo.title.toLowerCase())+progress,date:processForecast,kind:"forecast"});
        }
      }
    } else if(isHomogenization&&!e.filtration_at) {
      timeline.push({label:"Aguardando início da homogeneização",date:null,kind:"forecast"});
    }
    if(e.filtration_at) {
      timeline.push({label:processInfo.title+" registrado",date:e.filtration_at,kind:"actual"});
      if(isHomogenization||isConfiguredMaturation) configuredOlfactoryDays(e).forEach((day,index)=>{
        const firstDay=Number(maturationWorkflow?.initial_post_maturation_record_after_days||e.planned_maceration_days||10);
        const label=isConfiguredMaturation?(index+2)+"ª análise olfativa — dia "+(firstDay+Number(day)):"Etapa olfativa — "+day+"º dia";
        timeline.push({label,date:forecastDate(e.filtration_at,day),kind:"forecast"});
      });
    }
    const currentLabel = isConfiguredMaturation&&!e.filtration_at?"Em maturação — aguardando 1ª análise olfativa":isAromatizer(e)&&!e.filtration_at?"Em maturação — aguardando registro":isAnhydrous?"Em maturação":(e.filtration_at?processInfo.title+" registrado":isHomogenization&&!e.maceration_start_at?"Aguardando início":labelStatus[e.status] || e.status || "Em acompanhamento");
    return '<article class="lab-recent-timeline-card"><div class="lab-recent-timeline-head"><div><strong>'+safe(e.code)+'</strong><h3>'+safe(e.title)+'</h3><small>'+(isConfiguredMaturation?"Início do experimento: ":isAnhydrous?"Início da maturação: ":isHomogenization?"Início da homogeneização: ":"Início da maceração: ")+(startDate?fmtDate(startDate):'Aguardando definição')+'</small></div><span class="lab-chip">'+safe(currentLabel)+'</span></div><div class="lab-horizontal-timeline" role="list" aria-label="Etapas previstas do experimento '+safe(e.code)+'">'+(timeline.length?timeline.map(item=>'<div class="lab-timeline-step '+(item.kind==="actual"?'is-done':'is-pending')+'" role="listitem"><span class="lab-timeline-node" aria-hidden="true"></span><strong>'+safe(item.label)+'</strong><small>'+fmtDate(item.date)+'</small>'+(item.kind==="actual"&&e.created_at?'<small class="lab-timeline-created">Criado no sistema em '+fmtDate(e.created_at)+'</small>':'')+(item.kind==="forecast"?'<small class="lab-timeline-created">Data prevista</small>':'')+'</div>').join(""):'<p class="lab-muted">Informe a data de início da '+(isAnhydrous?"maturação":isHomogenization?"homogeneização":"maceração")+' para calcular as próximas etapas previstas.</p>')+'</div><div class="lab-recent-timeline-actions"><button type="button" data-recent-open="'+safe(e.id)+'">Abrir experimento</button></div></article>';
  }).join("");
  $$("[data-recent-open]",target).forEach(button=>button.addEventListener("click",()=>{switchTab("experimentos");openExperimentFromList(button.dataset.recentOpen);}));
}
function getExperimentDeleteDialog() {
  let dialog = $("#delete-experiment-dialog");
  if (dialog) return dialog;
  dialog = document.createElement("dialog");
  dialog.id = "delete-experiment-dialog";
  dialog.setAttribute("aria-labelledby", "delete-experiment-title");
  dialog.style.cssText = "width:min(560px,calc(100% - 28px));max-width:560px;border:1px solid #e4d8d0;border-radius:16px;padding:0;box-shadow:0 18px 60px rgba(0,0,0,.25)";
  dialog.innerHTML = '<div style="padding:22px 22px 18px"><div style="display:flex;gap:12px;align-items:flex-start"><span aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;flex:0 0 38px;height:38px;border-radius:50%;background:#fff0f0;color:#a33131;font-size:21px">!</span><div><h2 id="delete-experiment-title" style="margin:0 0 8px;font-size:20px;color:#44382e">Confirmar exclusão do experimento</h2><p data-delete-experiment-name style="margin:0;color:#514a43;font-weight:600"></p></div></div><div style="margin:18px 0;padding:14px 15px;border-radius:10px;background:#faf6f1;color:#5c5147;line-height:1.55"><p style="margin:0 0 8px">Esta ação é definitiva. Serão removidos o experimento, suas etapas, avaliações, diário, eventos, controles de qualidade e vínculos técnicos.</p><p style="margin:0 0 8px"><strong>Estoque:</strong> os materiais consumidos e os saldos dos lotes rastreados serão devolvidos automaticamente antes da exclusão.</p><p style="margin:0"><strong>Rastreabilidade:</strong> registros de produção vinculados serão preservados, mas ficarão sem vínculo com este experimento. Registros de cálculos também serão preservados sem o vínculo.</p></div><p style="margin:0 0 18px;color:#8a302d;font-size:13px">Só confirme se este experimento realmente não deve continuar no Laboratório Digital.</p><div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap"><button type="button" data-delete-cancel style="padding:10px 16px;border:1px solid #d8d0c8;border-radius:8px;background:#fff;color:#514a43">Cancelar</button><button type="button" data-delete-confirm style="padding:10px 16px;border:1px solid #a33131;border-radius:8px;background:#a33131;color:#fff;font-weight:700">Sim, excluir experimento</button></div></div>';
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  document.body.appendChild(dialog);
  return dialog;
}
async function confirmDeleteExperiment(id) {
  const experiment = state.experiments.find(item => item.id === id);
  if (!experiment) return;
  const dialog = getExperimentDeleteDialog();
  dialog.querySelector("[data-delete-experiment-name]").textContent = experiment.code + " — " + experiment.title;
  const cancel = dialog.querySelector("[data-delete-cancel]");
  const confirm = dialog.querySelector("[data-delete-confirm]");
  cancel.onclick = () => dialog.close();
  confirm.disabled = false;
  confirm.textContent = "Sim, excluir experimento";
  confirm.onclick = async () => {
    confirm.disabled = true;
    confirm.textContent = "Excluindo e restaurando estoque…";
    try {
      const { data, error } = await supabase.rpc("lab_delete_experiment_restore_stock", { p_experiment_id: id });
      if (error) throw error;
      dialog.close();
      if (state.selected?.id === id) {
        state.selected = null;
        const detail = $("[data-experiment-detail]");
        if (detail) detail.innerHTML = '<div class="lab-empty">O experimento foi excluído. Selecione outro registro para abrir a ficha.</div>';
      }
      await Promise.all([loadExperiments(), loadMaterials(), loadStockMovements(), loadDashboard()]);
      show("Experimento " + (data?.code || experiment.code) + " excluído. Estoque restaurado: " + Number(data?.materials_restored || 0) + " matéria(s)-prima(s) e " + Number(data?.lots_restored || 0) + " lote(s).");
    } catch (error) {
      show("Não foi possível excluir o experimento. Nenhuma alteração foi confirmada: " + error.message, "erro");
      confirm.disabled = false;
      confirm.textContent = "Tentar novamente";
    }
  };
  dialog.showModal();
}
$("[data-experiments]").addEventListener("click", event => {
  const remove = event.target.closest("[data-delete-experiment]");
  if (remove) { confirmDeleteExperiment(remove.dataset.deleteExperiment); return; }
  const edit = event.target.closest("[data-edit-experiment]");
  if (edit) { beginExperimentEdit(edit.dataset.editExperiment); return; }
  const button = event.target.closest("[data-open-experiment]");
  if (button) openExperimentFromList(button.dataset.openExperiment);
});


async function beginExperimentEdit(id) {
  const e=state.experiments.find(item=>item.id===id);
  if(!e)return;
  const form=$("#form-edit-experiment");
  const set=(name,value)=>{if(form.elements[name])form.elements[name].value=value??"";};
  set("id",e.id);set("title",e.title);set("category",e.category);set("objective",e.objective);set("hypothesis",e.hypothesis);
  if(e.extraction_method&&!Array.from(form.elements.method.options).some(option=>option.value===e.extraction_method))form.elements.method.add(new Option(e.extraction_method,e.extraction_method));
  set("method",e.extraction_method);updateExperimentMethodFields(form,e.extraction_method);set("solvent",e.solvent);set("concentration",e.solvent_concentration);
  set("volume",e.solvent_volume);set("volume_unit",e.solvent_volume_unit||"mL");set("plant_mass",e.plant_mass);
  set("mass_unit",e.plant_mass_unit||"g");set("ratio",e.plant_solvent_ratio);
  set("start",localDateTime(e.maceration_start_at));set("days",e.planned_maceration_days??(isAromatizer(e)?5:30));
  set("rest",e.planned_rest_days??(isAromatizer(e)?0:7));set("olfactory",(e.olfactory_analysis_days||(isAromatizer(e)?[2,4,8]:[7,14,21])).join(", "));
  set("alert",e.evaluation_alert_days_before??3);set("temperature",e.temperature_c);set("ph",e.ph_initial);
  set("conditions",e.maceration_conditions);
  const start=form.elements.start;
  const processInfo=experimentProcess(e);
  start.disabled=Boolean(e.filtration_at);
  form.querySelector("[data-edit-start-help]").textContent=e.filtration_at
    ?"O início do processo fica bloqueado porque o registro após "+processInfo.noun+" já foi salvo.":"";
  $("#edit-experiment-dialog").showModal();
}
$("#cancel-edit-experiment").addEventListener("click",()=>$("#edit-experiment-dialog").close());
$("#form-edit-experiment").elements.method.addEventListener("change",event=>updateExperimentMethodFields($("#form-edit-experiment"),event.target.value));
$("#form-edit-experiment").addEventListener("submit",async ev=>{
  ev.preventDefault();
  const f=ev.currentTarget,id=f.elements.id.value;
  const current=state.experiments.find(item=>item.id===id);
  if(!current)return;
  const daysRaw=f.elements.olfactory.value.trim();
  const days=daysRaw.split(/[;,\s]+/).filter(Boolean).map(Number);
  const rest=Number(f.elements.rest.value),alertDays=Number(f.elements.alert.value),maceration=Number(f.elements.days.value);
  if(!Number.isInteger(maceration)||maceration<1||!Number.isInteger(rest)||rest<0||rest>365||
     !Number.isInteger(alertDays)||alertDays<0||alertDays>30||!days.length||
     days.some(x=>!Number.isInteger(x)||x<1||x>365)||new Set(days).size!==days.length){
    return show("Revise os prazos: maceração maior que zero, repouso de 0 a 365, alertas de 0 a 30 e dias olfativos inteiros sem repetição.","erro");
  }
  days.sort((a,b)=>a-b);
  if(experimentProcess(current).noun==="filtração"&&days[0]<rest)return show("A primeira análise olfativa não pode ocorrer antes do fim do repouso configurado.","erro");
  if(current.filtration_at&&f.elements.start.value&&new Date(f.elements.start.value).toISOString()!==new Date(current.maceration_start_at).toISOString())
    return show("Não é possível alterar o início do processo depois que o registro após "+experimentProcess(current).noun+" foi salvo.","erro");
  const packagingFile=f.elements.packaging_image?.files?.[0]||null;
  if(packagingFile&&(!["image/jpeg","image/png","image/webp"].includes(packagingFile.type)||packagingFile.size>12*1024*1024))
    return show("A imagem deve ser JPG, PNG ou WebP e ter até 12 MB.","erro");
  if(f.elements.method.value==="__other__")return show("Use “＋ Adicionar método” para cadastrar e selecionar um novo método.","erro");
  const payload={
    title:f.elements.title.value.trim(),category:f.elements.category.value||null,objective:f.elements.objective.value.trim()||null,
    hypothesis:f.elements.hypothesis.value.trim()||null,extraction_method:f.elements.method.value||null,
    solvent:f.elements.solvent.value.trim()||null,solvent_concentration:f.elements.concentration.value===""?null:Number(f.elements.concentration.value),
    solvent_volume:f.elements.volume.value===""?null:Number(f.elements.volume.value),solvent_volume_unit:f.elements.volume_unit.value,
    plant_mass:f.elements.plant_mass.value===""?null:Number(f.elements.plant_mass.value),plant_mass_unit:f.elements.mass_unit.value,
    plant_solvent_ratio:f.elements.ratio.value.trim()||null,
    maceration_start_at:current.filtration_at?current.maceration_start_at:(f.elements.start.value?new Date(f.elements.start.value).toISOString():null),
    planned_maceration_days:maceration,planned_rest_days:rest,olfactory_analysis_days:days,
    evaluation_alert_days_before:alertDays,temperature_c:f.elements.temperature.value===""?null:Number(f.elements.temperature.value),
    ph_initial:f.elements.ph.value===""?null:Number(f.elements.ph.value),
    maceration_conditions:f.elements.conditions.value.trim()||null
  };
  const button=f.querySelector('button[type="submit"]');button.disabled=true;button.textContent="Salvando…";
  try{
    if(packagingFile){
      const extension=packagingFile.type==="image/png"?"png":packagingFile.type==="image/webp"?"webp":"jpg";
      const storagePath="experiments/"+id+"/packaging."+extension;
      const {error:uploadError}=await supabase.storage.from("laboratorio-digital").upload(storagePath,packagingFile,{upsert:true,contentType:packagingFile.type});
      if(uploadError)throw new Error("Não foi possível enviar a foto da embalagem: "+uploadError.message);
      payload.packaging_image_path=storagePath;
    }
    const {error}=await supabase.from("lab_experiments").update(payload).eq("id",id);
    if(error)throw error;
    if(current.filtration_at){
      // O cadastro do experimento é a fonte única: sincroniza as fichas com os dias configurados.
      const dueUpdates=days.map(day=>({experiment_id:id,day_after_filtration:day,
        due_date:(()=>{const d=new Date(current.filtration_at);d.setDate(d.getDate()+day);return d.toISOString().slice(0,10);})(),
        status:"pending"}));
      for(const item of dueUpdates){
        const {data:existing,error:readError}=await supabase.from("lab_evaluations").select("id,status").eq("experiment_id",id).eq("day_after_filtration",item.day_after_filtration).maybeSingle();
        if(readError)throw readError;
        // Registros concluídos nunca são sobrescritos pela alteração do cronograma.
        if(existing?.status==="completed")continue;
        if(existing){const {error:updateError}=await supabase.from("lab_evaluations").update({due_date:item.due_date,status:"pending"}).eq("id",existing.id);if(updateError)throw updateError;}
        else {const {error:insertError}=await supabase.from("lab_evaluations").insert(item);if(insertError)throw insertError;}
      }
      // Remove somente fichas pendentes que saíram da programação; concluídas/skipped permanecem no histórico.
      const {error:removeError}=await supabase.from("lab_evaluations").delete().eq("experiment_id",id).eq("status","pending").not("day_after_filtration","in","("+days.join(",")+")");
      if(removeError)throw removeError;
    }
    $("#edit-experiment-dialog").close();
    await loadExperiments();await openExperiment(id);await loadDashboard();
    show("Experimento atualizado. O histórico, as matérias-primas consumidas e as avaliações concluídas foram preservados.");
  }catch(error){show("Não foi possível atualizar o experimento: "+error.message,"erro");}
  finally{button.disabled=false;button.textContent="Salvar alterações";}
});

function updateExperimentMaterialAvailability() {
  const id=val("exp-material");
  const material=state.materials.find(m=>m.id===id);
  const info=$("#exp-material-availability");
  const unit=$("#exp-material-unit");
  if(!material){
    info.textContent="Selecione uma matéria-prima para consultar o saldo disponível.";
    unit.value="";
    $("#exp-material-qty").removeAttribute("max");
    return;
  }
  const balance=Number(material.stock_quantity||0);
  info.textContent="Disponível: "+balance+" "+material.stock_unit+" · Estoque mínimo: "+Number(material.minimum_stock||0)+" "+material.stock_unit;
  unit.value=material.stock_unit||"";
  $("#exp-material-qty").max=String(balance);
  $("#exp-material-qty").step="0.001";
}
$("#exp-material").addEventListener("change",updateExperimentMaterialAvailability);
$("#exp-material-qty").addEventListener("input",()=>{
  const material=state.materials.find(m=>m.id===val("exp-material"));
  const qty=numberOrNull("exp-material-qty");
  const info=$("#exp-material-availability");
  if(material&&qty!==null&&qty>Number(material.stock_quantity||0)){
    info.textContent="Saldo insuficiente: disponível "+Number(material.stock_quantity||0)+" "+material.stock_unit+".";
    info.style.color="#a33";
  } else {
    info.style.color="";
    updateExperimentMaterialAvailability();
  }
});

function parseOlfactoryDays() {
  const raw=val("exp-olfactory-days");
  const days=raw.split(/[;,\s]+/).filter(Boolean).map(Number);
  if(!days.length||days.some(day=>!Number.isInteger(day)||day<1||day>365)||new Set(days).size!==days.length) {
    throw new Error("Informe os dias das análises olfativas como números inteiros positivos e sem repetição (ex.: 7, 14, 21).");
  }
  days.sort((a,b)=>a-b);
  const processInfo=experimentProcess({extraction_method:val("exp-method")});
  const repouso=numberOrNull("exp-rest-days")??7;
  if(processInfo.noun==="filtração"&&days[0]<repouso)throw new Error("A primeira análise olfativa deve ocorrer somente após o período de repouso configurado ("+repouso+" dia(s)).");
  return days;
}
function updateExperimentMethodFields(form, method) {
  if(!form)return;
  const processInfo=experimentProcess({extraction_method:method});
  const label=(id,name,value)=>{
    const field=form.querySelector("#"+id)||form.querySelector('[name="'+name+'"]');
    const el=form.querySelector('label[for="'+id+'"]')||field?.closest(".lab-field")?.querySelector("label");
    if(el)el.textContent=value;
  };
  label("exp-start","start",processInfo.noun==="homogeneização"?"Início do processo de homogeneização":"Início da maceração");
  label("exp-days","days",processInfo.noun==="homogeneização"?"Prazo até o registro após homogeneização (dias)":"Prazo de maceração até a filtragem (dias)");
  label("exp-rest-days","rest","Repouso após a filtragem (dias)");
  label("exp-olfactory-days","olfactory","Dias das análises olfativas após o registro");
  label("exp-conditions","conditions",processInfo.noun==="homogeneização"?"Condições do processo de homogeneização":"Condições de maceração");
  const restField=(form.querySelector("#exp-rest-days")||form.querySelector('[name="rest"]'))?.closest(".lab-field");
  if(restField)restField.hidden=processInfo.noun!=="filtração";
}
function configuredOlfactoryDays(experiment) {
  const raw=Array.isArray(experiment?.olfactory_analysis_days)?experiment.olfactory_analysis_days:[];
  const days=[...new Set(raw.map(Number).filter(day=>Number.isInteger(day)&&day>0&&day<=365))].sort((a,b)=>a-b);
  // Arrays vazios também precisam respeitar o cronograma padrão, não ocultar todas as fichas.
  return days.length?days:[7,14,21];
}
function formatOrdinalDays(days) {
  return configuredOlfactoryDays({olfactory_analysis_days:days}).map(day=>day+"º dia").join(", ");
}
function updateExperimentProcessPreview() {
  const host=$("#exp-process-preview");
  if(!host)return;
  const processInfo=experimentProcess({extraction_method:val("exp-method")});
  updateExperimentMethodFields($("#form-experiment"),val("exp-method"));
  const filtrationDays=numberOrNull("exp-days")??30;
  const restDays=numberOrNull("exp-rest-days")??7;
  let days;
  try{days=parseOlfactoryDays();}catch(_){host.textContent="Revise os dias das análises olfativas. Use números inteiros positivos, sem repetição.";return;}
  const start=val("exp-start");
  let expected="";
  if(start){
    const date=new Date(start);
    if(!Number.isNaN(date.getTime())){
      const filtration=new Date(date);filtration.setDate(filtration.getDate()+filtrationDays);
      const fmt=d=>d.toLocaleDateString("pt-BR");
      expected=" · "+processInfo.title+" previsto: "+fmt(filtration);
      expected+=" · Análises: "+days.map(day=>{const d=new Date(filtration);d.setDate(d.getDate()+day);return day+"º dia ("+fmt(d)+")";}).join(" · ");
    }
  }
  host.textContent="Cronograma: "+processInfo.title.toLowerCase()+" após "+filtrationDays+" dias"+(processInfo.noun==="filtração"?" · repouso de "+restDays+" dias":"")+" · análises "+formatOrdinalDays(days)+" após o registro"+expected+".";
}
function buildExperimentPayload() {
  const start=val("exp-start");
  if(val("exp-method")==="__other__")throw new Error("Use “＋ Adicionar método” para cadastrar e selecionar um novo método.");
  const code="LAB-"+new Date().toISOString().replace(/[-:TZ.]/g,"").slice(2,14)+"-"+Math.random().toString(36).slice(2,5).toUpperCase();
  const title=val("exp-title");
  const aromatizer=/aromatizador/i.test(title);
  return {
    code,title,category:val("exp-category")||null,objective:val("exp-objective")||null,
    hypothesis:val("exp-hypothesis")||null,extraction_method:aromatizer?"Mistura aromática e maturação":(val("exp-method")||null),
    solvent:val("exp-solvent")||null,solvent_concentration:numberOrNull("exp-concentration"),
    solvent_volume:numberOrNull("exp-volume"),solvent_volume_unit:val("exp-volume-unit"),
    plant_mass:numberOrNull("exp-plant-mass"),plant_mass_unit:val("exp-mass-unit"),
    plant_solvent_ratio:val("exp-ratio")||null,maceration_start_at:start?new Date(start).toISOString():null,
    planned_maceration_days:aromatizer?5:numberOrNull("exp-days"),
    planned_rest_days:aromatizer?0:(numberOrNull("exp-rest-days") ?? 7),
    olfactory_analysis_days:aromatizer?[2,4,8]:parseOlfactoryDays(),
    evaluation_alert_days_before:numberOrNull("exp-alert-days") ?? 3,
    maceration_conditions:val("exp-conditions")||null,
    temperature_c:numberOrNull("exp-temp"),ph_initial:numberOrNull("exp-ph"),
    status:start?"macerating":"draft"
  };
}

function materialOptionsHtml() {
  return '<option value="">Selecione uma matéria-prima…</option>' + state.materials.filter(x=>x.active).map(x=>'<option value="'+safe(x.id)+'">'+safe(x.name)+(x.botanical_name?' — '+safe(x.botanical_name):'')+'</option>').join("");
}
function addAdditionalExperimentMaterial() {
  const host=$("#additional-experiment-materials");
  const row=document.createElement("div");
  row.dataset.additionalExperimentMaterial="true";
  row.className="lab-detail";
  row.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;align-items:end";
  row.innerHTML='<div class="lab-field"><label>Matéria-prima complementar</label><select data-add-material>'+materialOptionsHtml()+'</select><small data-add-availability class="lab-muted">Selecione um item para consultar o saldo.</small></div><div class="lab-field"><label>Quantidade utilizada</label><input data-add-quantity type="number" min="0.001" step="0.001" placeholder="Quantidade"></div><div class="lab-field"><label>Unidade</label><input data-add-unit readonly placeholder="Automática"></div><button type="button" data-remove-material aria-label="Remover matéria-prima" class="btn-p">Remover</button>';
  host.appendChild(row);
}
function refreshAdditionalMaterialRow(row) {
  const id=$("[data-add-material]",row).value;
  const material=state.materials.find(m=>m.id===id);
  $("[data-add-unit]",row).value=material?.stock_unit||"";
  $("[data-add-availability]",row).textContent=material
    ? "Disponível: "+Number(material.stock_quantity||0)+" "+material.stock_unit+" · Mínimo: "+Number(material.minimum_stock||0)+" "+material.stock_unit
    : "Selecione um item para consultar o saldo.";
  const input=$("[data-add-quantity]",row);
  if(material)input.max=String(Number(material.stock_quantity||0));else input.removeAttribute("max");
}
$("#add-experiment-material").addEventListener("click",addAdditionalExperimentMaterial);
$("#additional-experiment-materials").addEventListener("change",event=>{
  const row=event.target.closest("[data-additional-experiment-material]");
  if(row&&event.target.matches("[data-add-material]"))refreshAdditionalMaterialRow(row);
});
$("#additional-experiment-materials").addEventListener("input",event=>{
  const row=event.target.closest("[data-additional-experiment-material]");
  if(!row||!event.target.matches("[data-add-quantity]"))return;
  const material=state.materials.find(m=>m.id===$("[data-add-material]",row).value);
  const qty=Number(event.target.value);
  if(material&&qty>Number(material.stock_quantity||0)){
    $("[data-add-availability]",row).textContent="Saldo insuficiente: disponível "+material.stock_quantity+" "+material.stock_unit+".";
    $("[data-add-availability]",row).style.color="#a33";
  }else refreshAdditionalMaterialRow(row);
});
$("#additional-experiment-materials").addEventListener("click",event=>{
  const button=event.target.closest("[data-remove-material]");
  if(button)button.closest("[data-additional-experiment-material]").remove();
});
function collectExperimentMaterials() {
  const materials=[];
  const primaryId=val("exp-material");
  const primaryQty=numberOrNull("exp-material-qty");
  const primary=state.materials.find(m=>m.id===primaryId);
  if(primaryId){
    if(!primary)throw new Error("Matéria-prima principal não está disponível. Atualize a biblioteca.");
    if(!primaryQty||primaryQty<=0)throw new Error("Informe a quantidade da matéria-prima principal.");
    materials.push({raw_material_id:primary.id,quantity:primaryQty,unit:primary.stock_unit,is_primary:true,material:primary});
  }else if(primaryQty)throw new Error("Selecione a matéria-prima principal correspondente à quantidade informada.");
  $$("#additional-experiment-materials [data-additional-experiment-material]").forEach(row=>{
    const id=$("[data-add-material]",row).value;
    const rawQty=$("[data-add-quantity]",row).value;
    if(!id&&!rawQty)return;
    const material=state.materials.find(m=>m.id===id);
    const quantity=Number(rawQty);
    if(!material)throw new Error("Selecione uma matéria-prima em cada linha complementar preenchida.");
    if(!Number.isFinite(quantity)||quantity<=0)throw new Error("Informe uma quantidade positiva para "+material.name+".");
    materials.push({raw_material_id:material.id,quantity,unit:material.stock_unit,is_primary:false,material});
  });
  const seen=new Set();
  for(const item of materials){
    if(seen.has(item.raw_material_id))throw new Error("A matéria-prima "+item.material.name+" aparece mais de uma vez. Mantenha uma única linha e some as quantidades.");
    seen.add(item.raw_material_id);
    if(item.quantity>Number(item.material.stock_quantity||0))throw new Error("Saldo insuficiente de "+item.material.name+". Disponível: "+item.material.stock_quantity+" "+item.material.stock_unit+".");
    if(item.material.expires_at&&new Date(item.material.expires_at+"T23:59:59")<new Date())throw new Error("A matéria-prima "+item.material.name+" está vencida e não pode ser utilizada.");
  }
  return materials;
}
["#exp-start","#exp-days","#exp-rest-days","#exp-olfactory-days","#exp-method"].forEach(selector=>$(selector).addEventListener("input",updateExperimentProcessPreview));
updateExperimentProcessPreview();
$("#exp-packaging-image").addEventListener("change",event=>{const file=event.target.files?.[0],preview=$("#exp-packaging-preview");if(!file){preview.textContent="Nenhuma imagem selecionada.";return;}if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024){event.target.value="";preview.textContent="Arquivo inválido. Use JPG, PNG ou WebP de até 12 MB.";return show("A imagem deve ser JPG, PNG ou WebP e ter no máximo 12 MB.","erro");}preview.textContent="Imagem selecionada: "+file.name;});
$("#experiment-category-filter")?.addEventListener("change",renderExperiments);
$("[data-experiments]").addEventListener("change",async ev=>{const select=ev.target.closest("[data-experiment-category]");if(!select)return;const {error}=await supabase.from("lab_experiments").update({category:select.value||null}).eq("id",select.dataset.experimentCategory);if(error){show("Não foi possível classificar o experimento: "+error.message,"erro");return;}await loadExperiments();show("Categoria do experimento atualizada.");});
$("#form-experiment").addEventListener("submit",event=>{
  event.preventDefault();
  let materials;
  try{materials=collectExperimentMaterials();}catch(error){return show(error.message,"erro");}
  try{state.pendingExperimentPayload=buildExperimentPayload();}catch(error){return show(error.message,"erro");}
  state.pendingExperimentMaterials=materials.map(({material,...item})=>item);
  const plan=state.pendingExperimentPayload;
  const processInfo=experimentProcess({extraction_method:plan.extraction_method}); const summary='<p><strong>Experimento:</strong> '+safe(plan.title)+'</p><p><strong>Planejamento:</strong> registro após '+safe(processInfo.noun)+' · análises olfativas: '+safe(formatOrdinalDays(plan.olfactory_analysis_days))+' após o registro · alertas '+safe(plan.evaluation_alert_days_before)+' dia(s) antes.</p>'+
    (materials.length?'<h3>Itens que serão consumidos</h3><ul>'+materials.map(item=>{
      const after=Number(item.material.stock_quantity)-item.quantity;
      return '<li><strong>'+(item.is_primary?'Principal · ':'Complementar · ')+safe(item.material.name)+'</strong><br>Quantidade: '+safe(item.quantity)+' '+safe(item.unit)+' · Saldo atual: '+safe(item.material.stock_quantity)+' '+safe(item.unit)+' · Após a baixa: '+safe(after)+' '+safe(item.unit)+'</li>';
    }).join("")+'</ul>':'<p>Nenhuma matéria-prima será consumida neste experimento.</p>');
  $("#experiment-stock-confirmation").innerHTML=summary;
  $("#experiment-stock-confirm").showModal();
});
$("#cancel-experiment-create").addEventListener("click",()=>{
  state.pendingExperimentPayload=null;state.pendingExperimentMaterials=null;
  $("#experiment-stock-confirm").close();
});
$("#confirm-experiment-create").addEventListener("click",async()=>{
  const payload=state.pendingExperimentPayload;
  if(!payload)return;
  const materials=state.pendingExperimentMaterials||[];
  const button=$("#confirm-experiment-create");
  button.disabled=true;button.textContent="Registrando…";
  try{
    const {data,error}=await supabase.rpc("lab_create_experiment_with_materials",{
      p_experiment:payload,
      p_materials:materials
    });
    if(error)throw error;
    const experimentId=data?.id||data?.[0]?.id;
    if(!experimentId)throw new Error("O banco não retornou o identificador do experimento.");
    state.pendingExperimentPayload=null;state.pendingExperimentMaterials=null;
    const packagingFile=$("#exp-packaging-image").files?.[0];
    if(packagingFile){
      const extension=packagingFile.type==="image/png"?"png":packagingFile.type==="image/webp"?"webp":"jpg";
      const storagePath="experiments/"+experimentId+"/packaging."+extension;
      const {error:uploadError}=await supabase.storage.from("laboratorio-digital").upload(storagePath,packagingFile,{upsert:true,contentType:packagingFile.type});
      if(uploadError)throw new Error("Experimento criado, mas não foi possível enviar a imagem da embalagem: "+uploadError.message);
      const {error:imageUpdateError}=await supabase.from("lab_experiments").update({packaging_image_path:storagePath}).eq("id",experimentId);
      if(imageUpdateError)throw new Error("Imagem enviada, mas não foi possível vinculá-la ao experimento: "+imageUpdateError.message);
    }
    $("#experiment-stock-confirm").close();
    $("#form-experiment").reset();
    $("#exp-packaging-preview").textContent="Nenhuma imagem selecionada.";
    $("#exp-days").value="30";$("#exp-rest-days").value="7";$("#exp-olfactory-days").value="7, 14, 21";$("#exp-alert-days").value="3";
    $("#additional-experiment-materials").innerHTML="";
    updateExperimentMaterialAvailability();
    await Promise.all([loadMaterials(),loadStockMovements(),loadExperiments(),loadDashboard()]);
    await openExperiment(experimentId);
    switchTab("experimentos");
    show("Experimento "+(data.code||payload.code)+" criado. "+materials.length+" matéria(s)-prima(s) e suas baixas foram registradas automaticamente.");
  }catch(error){
    show("Não foi possível concluir o experimento e as baixas do estoque: "+error.message,"erro");
  }finally{
    button.disabled=false;button.textContent="Confirmar e baixar estoque";
  }
});


function renderOlfactoryTestSheetFields(sheet={}, experiment={}) {
  const get = key => safe(sheet[key] ?? "");
  const dt = key => safe(sheet[key] ? localDateTime(sheet[key]) : "");
  const intensityOptions = selected => ['<option value="">Selecione…</option>', ...[0,1,2,3,4,5].map(n => '<option value="'+n+'" '+(String(selected)===String(n)?'selected':'')+'>'+n+' — '+(['Ausente','Muito fraco','Fraco','Moderado','Intenso','Muito intenso'][n])+'</option>')].join("");
  const evolution = sheet.evolution || {};
  const intervals = [["15_min","15 minutos"],["1_hour","1 hora"],["4_hours","4 horas"],["24_hours","24 horas"]];
  return '<div class="lab-field full"><h4>Ficha complementar — persistência do aroma</h4><p class="lab-muted">Registre o horário real de cada leitura, a intensidade e a percepção para acompanhar a permanência da fragrância.</p></div>'+
    '<div class="lab-field"><label>Código do teste / fragrância</label><input name="sheet_code" value="'+(get("code")||safe((experiment.code||"")+" / "+(experiment.title||"")))+'"></div>'+
    '<div class="lab-field"><label>Data e hora de preparo</label><input type="datetime-local" name="sheet_prepared_at" value="'+(dt("prepared_at")||safe(localDateTime(new Date())))+'"></div>'+
    '<div class="lab-field full"><label>Matéria-prima(s), fornecedor e lote</label><textarea name="sheet_raw_material_supplier_lot">'+get("raw_material_supplier_lot")+'</textarea></div>'+
    '<div class="lab-field full"><label>Volumes medidos (mL) / proporção</label><textarea name="sheet_volumes_proportion">'+get("volumes_proportion")+'</textarea></div>'+
    '<div class="lab-field full"><label>Fita olfativa identificada</label><input name="sheet_olfactory_strip" value="'+get("olfactory_strip")+'"></div>'+
    '<div class="lab-field full"><label>Impressão inicial</label><textarea name="sheet_initial_impression">'+get("initial_impression")+'</textarea></div>'+
    '<div class="lab-field full"><h4>Evolução temporal e persistência</h4><p class="lab-muted">Em cada intervalo, registre a data e hora da leitura, a intensidade (0–5) e as características percebidas.</p></div>'+
    intervals.map(([key,label])=>{const item=evolution[key]||{};return '<div class="lab-field full" style="border:1px solid #e8e5dd;border-radius:10px;padding:12px;margin:4px 0"><strong>'+label+' após o preparo</strong><div class="lab-form-grid" style="margin-top:10px"><div class="lab-field"><label>Data e hora da leitura</label><input type="datetime-local" name="sheet_'+key+'_at" value="'+safe(item.observed_at?localDateTime(item.observed_at):"")+'"></div><div class="lab-field"><label>Intensidade (0–5)</label><select name="sheet_'+key+'_intensity">'+intensityOptions(item.intensity)+'</select></div><div class="lab-field full"><label>Percepção / evolução do aroma</label><textarea name="sheet_'+key+'_notes">'+safe(item.notes||"")+'</textarea></div></div></div>';}).join("")+
    '<div class="lab-field full"><label>Comparação com teste anterior</label><textarea name="sheet_comparison_previous">'+get("comparison_previous")+'</textarea></div>'+
    '<div class="lab-field"><label>Decisão</label><select name="sheet_decision"><option value="">Selecione…</option>'+["manter","ajustar","repetir","descartar"].map(v=>'<option value="'+v+'" '+(sheet.decision===v?'selected':'')+'>'+({manter:"Manter",ajustar:"Ajustar",repetir:"Repetir",descartar:"Descartar"}[v])+'</option>').join("")+'</select></div>'+
    '<div class="lab-field full"><label>Observações</label><textarea name="sheet_observations">'+get("observations")+'</textarea></div>';
}
function readOlfactoryTestSheet(form) {
  const get = name => form.elements.namedItem("sheet_"+name)?.value?.trim() || null;
  const toIso = value => value ? new Date(value).toISOString() : null;
  const evolution = {};
  ["15_min","1_hour","4_hours","24_hours"].forEach(key => {
    const intensity=get(key+"_intensity");
    evolution[key]={observed_at:toIso(get(key+"_at")),intensity:intensity===null?null:Number(intensity),notes:get(key+"_notes")};
  });
  return {code:get("code"),prepared_at:toIso(get("prepared_at")),raw_material_supplier_lot:get("raw_material_supplier_lot"),volumes_proportion:get("volumes_proportion"),olfactory_strip:get("olfactory_strip"),initial_impression:get("initial_impression"),evolution,comparison_previous:get("comparison_previous"),decision:get("decision"),observations:get("observations")};
}

async function openExperiment(id) {
  const experiment = state.experiments.find(e => e.id === id);
  if (!experiment) return;
  state.selected = experiment;

  // Reconciliação automática: a programação do cadastro é a fonte única das fichas olfativas.
  // Executada ao abrir a ficha para recuperar avaliações que não tenham sido criadas na filtração.
  if (experiment.filtration_at) {
    try {
      const configuredDays = configuredOlfactoryDays(experiment);
      for (const day of configuredDays) {
        const dueDate = evaluationDateFromFiltration(experiment.filtration_at, day);
        const { data: existing, error: readError } = await supabase
          .from("lab_evaluations")
          .select("id,status")
          .eq("experiment_id", id)
          .eq("day_after_filtration", day)
          .maybeSingle();
        if (readError) throw readError;

        if (!existing) {
          const { error: insertError } = await supabase.from("lab_evaluations").insert({
            experiment_id: id,
            day_after_filtration: day,
            due_date: dueDate,
            status: "pending"
          });
          if (insertError) throw insertError;
        } else if (existing.status === "pending") {
          const { error: updateError } = await supabase.from("lab_evaluations")
            .update({ due_date: dueDate })
            .eq("id", existing.id);
          if (updateError) throw updateError;
        }
      }

      // Retira apenas pendências fora do cronograma atual; preserva concluídas e não realizadas.
      if (configuredDays.length) {
        const { error: cleanupError } = await supabase.from("lab_evaluations")
          .delete()
          .eq("experiment_id", id)
          .eq("status", "pending")
          .not("day_after_filtration", "in", "(" + configuredDays.join(",") + ")");
        if (cleanupError) throw cleanupError;
      }
    } catch (error) {
      return show("Não foi possível sincronizar as fichas da Etapa Olfativa: " + error.message, "erro");
    }
  }

  const [eventsRes, evalRes, diaryRes, materialsRes, lotsRes] = await Promise.all([
    supabase.from("lab_events").select("*").eq("experiment_id",id).order("occurred_at",{ascending:false}),
    supabase.from("lab_evaluations").select("*").eq("experiment_id",id).order("day_after_filtration"),
    supabase.from("lab_diary_entries").select("*").eq("experiment_id",id).order("entry_at",{ascending:false}),
    supabase.from("lab_experiment_materials").select("*").eq("experiment_id",id).order("created_at"),
    supabase.from("lab_experiment_lots").select("*, lot:lab_material_lots(lot_code)").eq("experiment_id",id).order("created_at")
  ]);
  for (const r of [eventsRes,evalRes,diaryRes,materialsRes,lotsRes]) if (r.error) return show("Erro ao abrir ficha: " + r.error.message,"erro");
  state.events=eventsRes.data||[]; state.evaluations=evalRes.data||[]; state.diary=diaryRes.data||[];
  const materials=materialsRes.data||[];
  const usedLots=lotsRes.data||[];
  const detail=$("[data-experiment-detail]");
  let packagingPreview="";const imagePath=experiment.packaging_image_path||experiment.formulation_snapshot?.packaging_image_path;
  if(imagePath){const signed=await supabase.storage.from("laboratorio-digital").createSignedUrl(imagePath,3600);if(!signed.error&&signed.data?.signedUrl)packagingPreview='<div class="lab-detail"><strong>Foto da embalagem do experimento</strong><p><img src="'+safe(signed.data.signedUrl)+'" alt="Foto da embalagem do experimento" style="max-width:180px;max-height:220px;object-fit:contain;border-radius:10px"></p></div>';}
  const processInfo=experimentProcess(experiment);
  const finalDay=Math.max(...configuredOlfactoryDays(experiment));
  const finalEvaluation=state.evaluations.find(item=>Number(item.day_after_filtration)===finalDay);
  const {data:existingProduction}=await supabase.from("lab_production_batches").select("id,batch_code,status").eq("experiment_id",id).maybeSingle();
  const canConvert=Boolean(finalEvaluation?.status==="completed"&&!existingProduction&&experiment.filtration_at);
  detail.innerHTML = '<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><span class="lab-chip">' + safe(experiment.code) + '</span><h2 style="margin:9px 0 5px">' + safe(experiment.title) + '</h2><p class="lab-muted">' + safe(isAromatizer(experiment)&&!experiment.filtration_at?"Em maturação — aguardando registro":experiment.formulation_development_plan?.process?.type==="anhydrous_maturation"?"Em maturação":(labelStatus[experiment.status]||experiment.status)) + ' · Criado em ' + fmtDate(experiment.created_at) + '</p></div><div class="lab-actions"><button class="btn-p" type="button" data-pdf-experiment="' + safe(id) + '">Gerar ficha PDF</button>'+(canConvert?'<button class="btn-p btn-p-dourado" type="button" data-convert-production="'+safe(id)+'">Liberar experimento para fracionamento</button>':existingProduction?'<span class="lab-chip">Lote '+safe(existingProduction.batch_code)+' criado</span>':'')+'</div></div>' +
  '<div class="lab-grid"><div class="lab-stat"><small>Método</small><strong style="font-size:18px">' + safe(experiment.extraction_method||"—") + '</strong></div><div class="lab-stat"><small>Solvente</small><strong style="font-size:18px">' + safe(experiment.solvent||"—") + '</strong></div><div class="lab-stat"><small>Relação vegetal/solvente</small><strong style="font-size:18px">' + safe(experiment.plant_solvent_ratio||"—") + '</strong></div></div>' +
  packagingPreview+'<div class="lab-detail">'+(experiment.formulation_snapshot?.code?'<p><strong>Formulação de origem:</strong> '+safe(experiment.formulation_snapshot.code)+' v'+safe(experiment.formulation_snapshot.version)+' — '+safe(experiment.formulation_snapshot.name)+' · composição original preservada</p>':'')+(experiment.formulation_snapshot?.batch_plan?'<p><strong>Lote experimental único:</strong> '+safe(experiment.formulation_snapshot.batch_plan.units)+' unidade(s) × '+safe(experiment.formulation_snapshot.batch_plan.unit_net_content)+' '+safe(experiment.formulation_snapshot.batch_plan.unit_net_unit)+' · rendimento total previsto: '+safe(experiment.formulation_snapshot.batch_plan.total_quantity)+' '+safe(experiment.formulation_snapshot.batch_plan.total_unit)+' · fator de escala: '+safe(experiment.formulation_snapshot.batch_plan.scale_factor)+' · envase: pendente</p>':'')+'<p><strong>Planejamento das etapas:</strong> registro após '+safe(processInfo.noun)+' ao concluir o processamento · análises olfativas: '+safe(formatOrdinalDays(experiment.olfactory_analysis_days||[7,14,21]))+' após o registro · alerta antecipado: '+safe(experiment.evaluation_alert_days_before??3)+' dia(s).</p><p><strong>Objetivo:</strong> ' + safe(experiment.objective||"Não informado") + '</p><p><strong>Hipótese:</strong> ' + safe(experiment.hypothesis||"Não informada") + '</p><p><strong>Condições:</strong> ' + safe(experiment.maceration_conditions||"Não informadas") + '</p><p><strong>Início do processo:</strong> ' + fmtDateTime(experiment.maceration_start_at) + ' · <strong>Registro após '+safe(processInfo.noun)+':</strong> ' + fmtDateTime(experiment.filtration_at) + '</p><p><strong>Repouso (quando aplicável) iniciado:</strong> ' + fmtDateTime(experiment.rest_started_at) + '</p></div>' +
  '<div class="lab-card"><h3>Cronograma do experimento</h3><p class="lab-muted">Etapas calculadas automaticamente conforme o método selecionado.</p><div class="lab-grid">' + '<div class="lab-stat"><small>Início do processo</small><strong>'+safe(fmtDate(experiment.maceration_start_at)) + '</strong></div>' + '<div class="lab-stat"><small>Previsão do registro após '+safe(processInfo.noun)+'</small><strong>'+safe(fmtDate(dateAfter(experiment.maceration_start_at,experiment.planned_maceration_days??30)))+'</strong></div>' + '<div class="lab-stat"><small>'+safe(processInfo.title)+'</small><strong>'+safe(experiment.filtration_at?fmtDate(experiment.filtration_at):"Aguardando registro") + '</strong><span class="lab-chip">'+(experiment.filtration_at?"Registrado":"Pendente") + '</span></div>' + (processInfo.noun==="filtração"?'<div class="lab-stat"><small>Fim previsto do repouso (' + safe(experiment.planned_rest_days??7) + ' dias)</small><strong>'+safe(fmtDate(dateAfter(experiment.filtration_at||dateAfter(experiment.maceration_start_at,experiment.planned_maceration_days??30),experiment.planned_rest_days??7)))+'</strong></div>':'') + '</div></div>' +
  '<div class="lab-card"><h3>Calendário das avaliações olfativas</h3><p class="lab-muted">Datas calculadas automaticamente a partir do registro após '+safe(processInfo.noun)+', conforme os intervalos configurados neste experimento.</p>' + (experiment.filtration_at ? '<div class="lab-grid">' + (experiment.olfactory_analysis_days||[7,14,21]).map(day=>{const evaluation=state.evaluations.find(item=>Number(item.day_after_filtration)===Number(day));const due=evaluation?.due_date?fmtDate(evaluation.due_date):evaluationDateFromFiltration(experiment.filtration_at,day);const status=evaluation?.status==="completed"?"Concluída":evaluation?.status==="skipped"?"Não realizada":evaluation?"Pendente":"Formulário ainda não gerado";return '<div class="lab-stat"><small>'+safe(day)+'º dia após o registro</small><strong style="font-size:22px">'+safe(due)+'</strong><span class="lab-chip">'+safe(status)+'</span></div>';}).join("") + '</div>' : '<p class="lab-empty">As datas serão calculadas assim que o registro após o processamento for salvo.</p>') + '</div>' +
  '<h3>Matérias-primas utilizadas</h3>' + (materials.length ? '<ul>' + materials.map(m=>'<li>'+(m.is_primary?'<strong>Principal · </strong>':'<strong>Complementar · </strong>')+safe(m.material_name_snapshot)+' — '+safe(m.quantity)+' '+safe(m.unit)+'</li>').join("")+'</ul>' : '<p class="lab-muted">Nenhuma matéria-prima vinculada.</p>') +
  (usedLots.length ? '<h4>Lotes consumidos</h4><ul>' + usedLots.map(l=>'<li>'+safe(l.material_name_snapshot)+' · Lote '+safe(l.lot_code_snapshot)+' — '+safe(l.quantity_used)+' '+safe(l.unit)+'</li>').join("")+'</ul>' : '') +
  '<div class="lab-card lab-process-record"><div class="lab-diary-heading"><h3 style="margin:0">'+safe(processInfo.title)+'</h3><button type="button" class="btn-p" data-toggle-process-record aria-expanded="false" aria-controls="process-record-content">＋ Abrir formulário</button></div><div id="process-record-content" hidden><p class="lab-muted">Registre os dados imediatamente após a etapa de '+safe(processInfo.verb)+'. Este registro é separado das avaliações olfativas posteriores.</p><form id="form-filtration" class="lab-form-grid"><div class="lab-field"><label for="filtration-date">'+safe(processInfo.dateLabel)+'</label><input id="filtration-date" type="datetime-local" required value="' + localDateTime(experiment.filtration_at) + '"></div><div class="lab-field"><label for="filtration-volume">Volume recuperado</label><input id="filtration-volume" type="number" min="0" step="0.01" name="filtration_volume" value="'+(experiment.yield_amount==null?"":safe(experiment.yield_amount))+'"></div><div class="lab-field"><label for="filtration-unit">Unidade do volume</label><input id="filtration-unit" name="filtration_unit" value="'+safe(experiment.yield_unit||"mL")+'"></div><div class="lab-field"><label for="filtration-color">Cor e transparência</label><input id="filtration-color" name="filtration_color" value="'+safe(experiment.filtration_color_transparency||"")+'" placeholder="Descreva cor e transparência"></div><div class="lab-field"><label for="filtration-sediments">Presença de sedimentos</label><input id="filtration-sediments" name="filtration_sediments" value="'+safe(experiment.filtration_sediments||"")+'" placeholder="Ausente, leve, moderada…"></div><div class="lab-field"><label for="filtration-intensity">Intensidade aromática (0–5)</label><select id="filtration-intensity" name="filtration_intensity"><option value="">Não avaliada</option>'+[0,1,2,3,4,5].map(n=>'<option value="'+n+'" '+(Number(experiment.filtration_olfactory_intensity)===n?"selected":"")+'>'+n+'</option>').join("")+'</select></div><div class="lab-field full"><label for="filtration-quality">Qualidade olfativa percebida</label><textarea id="filtration-quality" name="filtration_quality">'+safe(experiment.filtration_olfactory_quality||"")+'</textarea></div><div class="lab-field full"><label for="filtration-conclusion">Conclusão experimental</label><textarea id="filtration-conclusion" name="filtration_conclusion">'+safe(experiment.conclusion||"")+'</textarea></div><div class="lab-field full"><strong>Classificação olfativa (conforme o caderno)</strong><div class="lab-checks">'+[['olfactory_interesting','Aroma interessante'],['olfactory_very_intense','Muito intenso'],['olfactory_weak','Fraco'],['olfactory_herbal','Herbal'],['olfactory_floral','Floral'],['olfactory_spicy','Especiado'],['needs_investigation','Necessita nova investigação']].map(([name,label])=>'<label><input type="checkbox" name="'+name+'" '+(experiment[name]?"checked":"")+'> '+label+'</label>').join("")+'</div></div><div class="lab-field full"><label for="filtration-comments">Comentários</label><textarea id="filtration-comments" name="filtration_comments">'+safe(experiment.filtration_comments||"")+'</textarea></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">Salvar registro após o processamento</button></div></form></div></div>' +
  '<div class="lab-card lab-filtration-record"><div class="lab-diary-heading"><h3 style="margin:0">Etapa Olfativa</h3><button type="button" class="btn-p" data-toggle-filtration-record aria-expanded="false" aria-controls="filtration-record-content">＋ Abrir</button></div><div id="filtration-record-content" hidden><p class="lab-muted">As fichas previstas aparecem assim que o registro após '+safe(processInfo.noun)+' for salvo. Selecione uma etapa para abrir seu formulário.</p>'+(experiment.filtration_at?'<nav class="lab-evaluation-menu" aria-label="Formulários de avaliação olfativa">'+configuredOlfactoryDays(experiment).map((day,index)=>{const e=state.evaluations.find(item=>Number(item.day_after_filtration)===Number(day));return '<button type="button" class="lab-evaluation-shortcut" data-open-evaluation="'+(e?safe(e.id):'')+'" '+(!e?'disabled':'')+'><span class="lab-evaluation-icon">▤</span><strong>Ficha do '+day+'º dia</strong><small>'+(e?(e.status==="completed"?"Concluída":e.status==="skipped"?"Não realizada":"Aguardando preenchimento"):"Agendamento pendente")+'</small><span class="lab-chip">'+(e?(e.status==="completed"?"Concluída":"Pendente"):"Aguardando")+'</span></button>';}).join("")+'</nav>':'<p class="lab-muted">Os acessos às fichas serão exibidos automaticamente assim que o registro após o processamento for salvo.</p>')+configuredOlfactoryDays(experiment).map(day=>{const e=state.evaluations.find(item=>Number(item.day_after_filtration)===Number(day));const evalId=e?.id||"";return '<section class="lab-eval" id="lab-evaluation-'+day+'"><div class="lab-diary-heading"><div><h4 style="margin:0">'+(experiment.formulation_development_plan?.maturation_workflow?.enabled?(index+2)+'ª análise olfativa — +'+day+' dias após a 1ª':'Avaliação — '+day+'º dia')+'</h4><p class="lab-muted" style="margin:5px 0 0">Data prevista: '+(e?.due_date?fmtDate(e.due_date):experiment.filtration_at?fmtDate(evaluationDateFromFiltration(experiment.filtration_at,day)):"Aguardando registro")+'</p></div><div class="lab-actions">'+(e?'<span class="lab-chip">'+(e.status==="completed"?"Concluída":e.status==="skipped"?"Não realizada":"Pendente")+'</span>':'<span class="lab-chip">Aguardando ficha</span>')+'<button type="button" class="btn-p" data-toggle-evaluation="'+(e?safe(e.id):'preview-'+day)+'" aria-expanded="false">'+(e&&e.status==="completed"?"＋ Ver / editar avaliação":"＋ Adicionar avaliação")+'</button></div></div>'+(e?'<form class="lab-form-grid" data-evaluation="'+safe(e.id)+'" hidden><div class="lab-field"><label>Intensidade (0–5)</label><select name="intensity"><option value="">Selecione…</option>'+[{value:0,label:"0 — Ausente"},{value:1,label:"1 — Muito fraco"},{value:2,label:"2 — Fraco"},{value:3,label:"3 — Moderado"},{value:4,label:"4 — Intenso"},{value:5,label:"5 — Muito intenso"}].map(option=>'<option value="'+option.value+'" '+(Number(e.olfactory_intensity)===option.value?"selected":"")+'>'+option.label+'</option>').join("")+'</select></div><div class="lab-field"><label>Nota predominante</label><input name="predominant_note" value="'+safe(e.predominant_note||"")+'"></div><div class="lab-field"><label>Notas secundárias</label><input name="secondary_notes" value="'+safe(e.secondary_notes||"")+'"></div><div class="lab-field full"><label>Mudanças / observações</label><textarea name="changes_observations">'+safe(e.changes_observations||"")+'</textarea></div>'+renderOlfactoryTestSheetFields(e.olfactory_test_sheet||{},experiment)+'<div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">Salvar avaliação do dia '+day+'</button><button class="btn-p" type="button" data-cancel-evaluation="'+safe(e.id)+'">Cancelar</button></div></form><div data-photos="'+safe(e.id)+'" class="lab-actions"></div>':'<form class="lab-form-grid" data-evaluation-preview="'+day+'" hidden><div class="lab-field"><label>Intensidade (0–5)</label><select name="intensity"><option value="">Selecione…</option>'+[{value:0,label:"0 — Ausente"},{value:1,label:"1 — Muito fraco"},{value:2,label:"2 — Fraco"},{value:3,label:"3 — Moderado"},{value:4,label:"4 — Intenso"},{value:5,label:"5 — Muito intenso"}].map(option=>'<option value="'+option.value+'">'+option.label+'</option>').join("")+'</select></div><div class="lab-field"><label>Nota predominante</label><input name="predominant_note"></div><div class="lab-field"><label>Notas secundárias</label><input name="secondary_notes"></div><div class="lab-field full"><label>Mudanças / observações</label><textarea name="changes_observations"></textarea></div>'+renderOlfactoryTestSheetFields({},experiment)+'<div class="lab-field full"><p class="lab-muted">Pré-visualização do formulário. A ficha oficial será criada após o registro da filtração; este preenchimento de teste não será salvo.</p><button class="btn-p" type="button" data-cancel-preview="'+day+'">Fechar pré-visualização</button></div></form>')+'</section>';}).join("") +(state.evaluations.some(e=>!configuredOlfactoryDays(experiment).includes(Number(e.day_after_filtration))&&(e.status==="completed"||e.status==="skipped"))?'<div class="lab-detail"><strong>Histórico de avaliações anteriores</strong><p class="lab-muted">Registros concluídos ou encerrados que não fazem mais parte do cronograma atual foram preservados.</p>'+state.evaluations.filter(e=>!configuredOlfactoryDays(experiment).includes(Number(e.day_after_filtration))&&(e.status==="completed"||e.status==="skipped")).map(e=>'<p>Dia '+safe(e.day_after_filtration)+' · '+(e.status==="completed"?"Concluída":"Não realizada")+' · '+fmtDate(e.due_date)+'</p>').join("")+'</div>':'')+'</div></div>' +
  '<div class="lab-card lab-diary-card"><div class="lab-diary-heading"><div><h3 style="margin:0">Diário experimental</h3><p class="lab-muted" style="margin:5px 0 0">Registros complementares e ocorrências fora das avaliações programadas.</p></div><button type="button" class="btn-p" id="toggle-diary" aria-expanded="false" aria-controls="diary-content">＋ Novo registro</button></div><div id="diary-content" hidden><form id="form-diary" class="lab-form-grid" style="margin-top:16px"><div class="lab-field"><label>Título ou identificação</label><input name="title" required maxlength="180" placeholder="Ex.: Alteração de coloração"></div><div class="lab-field"><label>Tipo de registro</label><select name="entry_type"><option value="observation">Observação</option><option value="procedure">Procedimento</option><option value="measurement">Medição</option><option value="decision">Decisão</option><option value="issue">Ocorrência</option></select></div><div class="lab-field full"><label>Descrição da ocorrência</label><textarea name="content" required placeholder="Descreva o que observou, alguma alteração ou decisão realizada…"></textarea></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">Salvar registro</button><button class="btn-p" type="button" id="cancel-diary">Cancelar</button></div></form></div><div class="lab-diary-history" style="margin-top:14px">'+(state.diary.length?state.diary.map(d=>'<details class="lab-diary-entry"><summary><strong>'+safe(d.title)+'</strong><span class="lab-muted">'+fmtDateTime(d.entry_at)+' · '+safe(d.entry_type)+'</span></summary><p>'+safe(d.content)+'</p></details>').join(""):'<p class="lab-muted">Nenhum registro complementar até o momento.</p>')+'</div></div>' +
  '<div class="lab-card"><h3>Linha do tempo</h3>'+(state.events.length?state.events.map(ev=>'<div class="lab-detail"><strong>'+safe(ev.title)+'</strong><div class="lab-muted">'+fmtDateTime(ev.occurred_at)+' · '+safe(ev.event_type)+'</div><p>'+safe(ev.description||"")+'</p></div>').join(""):'<p class="lab-muted">Nenhum evento registrado.</p>')+'</div>';
  const processToggle=detail.querySelector("[data-toggle-process-record]");
  processToggle?.addEventListener("click",()=>{const content=detail.querySelector("#process-record-content");const opening=content.hidden;content.hidden=!opening;processToggle.setAttribute("aria-expanded",String(opening));processToggle.textContent=opening?"− Recolher formulário":"＋ Abrir formulário";if(opening)detail.querySelector("#filtration-date")?.focus({preventScroll:true});});
  const filtrationToggle=detail.querySelector("[data-toggle-filtration-record]");
  filtrationToggle?.addEventListener("click",()=>{const content=detail.querySelector("#filtration-record-content");const opening=content.hidden;content.hidden=!opening;filtrationToggle.setAttribute("aria-expanded",String(opening));filtrationToggle.textContent=opening?"− Recolher":"＋ Abrir";});
  await loadEvaluationPhotos();
  $$(".lab-evaluation-shortcut[data-open-evaluation]",detail).forEach(button=>button.addEventListener("click",()=>{
    const item=state.evaluations.find(e=>e.id===button.dataset.openEvaluation);
    const target=item?detail.querySelector("#lab-evaluation-"+item.day_after_filtration):null;
    if(target){target.scrollIntoView({behavior:"smooth",block:"start"});target.querySelector("[data-toggle-evaluation]")?.click();}
  }));
  $$("[data-toggle-evaluation]",detail).forEach(button=>button.addEventListener("click",()=>{
    const key=button.dataset.toggleEvaluation;
    const form=key.startsWith("preview-")
      ? detail.querySelector('[data-evaluation-preview="'+key.slice(8)+'"]')
      : detail.querySelector('[data-evaluation="'+key+'"]');
    if(!form)return;
    const opening=form.hidden;form.hidden=!opening;
    button.setAttribute("aria-expanded",String(opening));
    button.textContent=opening?"− Recolher formulário":(key.startsWith("preview-")?"＋ Adicionar avaliação":(form.querySelector('[name="intensity"]').value!==""||form.querySelector('[name="predominant_note"]').value||form.querySelector('[name="secondary_notes"]').value||form.querySelector('[name="changes_observations"]').value?"＋ Ver / editar avaliação":"＋ Adicionar avaliação"));
    if(opening)form.querySelector("select,input,textarea")?.focus({preventScroll:true});
  }));
  $$("[data-cancel-preview]",detail).forEach(button=>button.addEventListener("click",()=>{
    const day=button.dataset.cancelPreview;
    const form=detail.querySelector('[data-evaluation-preview="'+day+'"]');
    if(form)form.hidden=true;
    const toggle=detail.querySelector('[data-toggle-evaluation="preview-'+day+'"]');
    if(toggle){toggle.setAttribute("aria-expanded","false");toggle.textContent="＋ Adicionar avaliação";}
  }));
  $$("[data-cancel-evaluation]",detail).forEach(button=>button.addEventListener("click",()=>{
    const form=detail.querySelector('[data-evaluation="'+button.dataset.cancelEvaluation+'"]');
    if(form)form.hidden=true;
    const toggle=detail.querySelector('[data-toggle-evaluation="'+button.dataset.cancelEvaluation+'"]');
    if(toggle){toggle.setAttribute("aria-expanded","false");toggle.textContent="＋ Adicionar avaliação";}
  }));
  $("#form-filtration",detail).addEventListener("submit", async ev=>{
    ev.preventDefault();
    const date=$("#filtration-date",detail).value;
    const f=ev.currentTarget; const volume=f.elements.filtration_volume.value; const intensity=f.elements.filtration_intensity.value;
    const filtrationPayload={filtration_at:new Date(date).toISOString(),status:"filtered",yield_amount:volume===""?null:Number(volume),yield_unit:f.elements.filtration_unit.value.trim()||"mL",filtration_color_transparency:f.elements.filtration_color.value.trim()||null,filtration_sediments:f.elements.filtration_sediments.value.trim()||null,filtration_olfactory_intensity:intensity===""?null:Number(intensity),filtration_olfactory_quality:f.elements.filtration_quality.value.trim()||null,conclusion:f.elements.filtration_conclusion.value.trim()||null,olfactory_interesting:f.elements.olfactory_interesting.checked,olfactory_very_intense:f.elements.olfactory_very_intense.checked,olfactory_weak:f.elements.olfactory_weak.checked,olfactory_herbal:f.elements.olfactory_herbal.checked,olfactory_floral:f.elements.olfactory_floral.checked,olfactory_spicy:f.elements.olfactory_spicy.checked,needs_investigation:f.elements.needs_investigation.checked,filtration_comments:f.elements.filtration_comments.value.trim()||null};
    const {error}=await supabase.from("lab_experiments").update(filtrationPayload).eq("id",id);
    if(error)return show("Erro ao salvar o registro após o processamento: "+error.message,"erro");
    const configuredDays=experiment.olfactory_analysis_days||[7,14,21];
    for(const day of configuredDays){
      const dueDate=dateAfter(new Date(date).toISOString(),Number(day));
      const {data:existing,error:readError}=await supabase.from("lab_evaluations").select("id,status").eq("experiment_id",id).eq("day_after_filtration",day).maybeSingle();
      if(readError)throw readError;
      if(existing?.status==="completed")continue;
      if(existing){
        const {error:updateError}=await supabase.from("lab_evaluations").update({due_date:dueDate,status:"pending"}).eq("id",existing.id);
        if(updateError)throw updateError;
      }else{
        const {error:insertError}=await supabase.from("lab_evaluations").insert({experiment_id:id,day_after_filtration:day,due_date:dueDate,status:"pending"});
        if(insertError)throw insertError;
      }
    }
    await supabase.from("lab_events").insert({experiment_id:id,event_type:experimentProcess(experiment).eventType,occurred_at:new Date(date).toISOString(),title:experimentProcess(experiment).eventTitle,description:"Registro do processamento e criação das avaliações olfativas.",created_by:contexto.session.user.id});
    if(experimentProcess(experiment).noun==="filtração") await supabase.from("lab_events").insert({experiment_id:id,event_type:"rest_started",occurred_at:new Date(date).toISOString(),title:"Início do repouso",description:"Agenda de análises olfativas criada conforme o planejamento individual deste experimento.",created_by:contexto.session.user.id});
    await loadExperiments(); await openExperiment(id); await loadDashboard();
    show(experimentProcess(experiment).title+" salvo. Etapa olfativa programada conforme o planejamento deste experimento.");
  });
  const diaryToggle=$("#toggle-diary",detail),diaryContent=$("#diary-content",detail),diaryForm=$("#form-diary",detail);
  diaryToggle.addEventListener("click",()=>{const opening=diaryContent.hidden;diaryContent.hidden=!opening;diaryToggle.setAttribute("aria-expanded",String(opening));diaryToggle.textContent=opening?"－ Fechar formulário":"＋ Novo registro";if(opening)diaryForm.elements.title.focus();});
  $("#cancel-diary",detail).addEventListener("click",()=>{diaryForm.reset();diaryContent.hidden=true;diaryToggle.setAttribute("aria-expanded","false");diaryToggle.textContent="＋ Novo registro";});
  $("#form-diary",detail).addEventListener("submit",async ev=>{
    ev.preventDefault(); const f=ev.currentTarget;
    const {error}=await supabase.from("lab_diary_entries").insert({experiment_id:id,title:f.elements.title.value.trim(),entry_type:f.elements.entry_type.value,content:f.elements.content.value.trim(),created_by:contexto.session.user.id});
    if(error)return show("Erro ao salvar diário: "+error.message,"erro");
    await supabase.from("lab_events").insert({experiment_id:id,event_type:"other",title:"Registro adicionado ao diário",description:f.elements.title.value.trim(),created_by:contexto.session.user.id});
    await openExperiment(id); show("Registro adicionado ao diário experimental.");
  });
  $$("[data-evaluation]",detail).forEach(form=>form.addEventListener("submit",async ev=>{
    ev.preventDefault(); const f=ev.currentTarget; const evaluationId=f.dataset.evaluation;
    const intensityValue=f.elements.intensity.value; const payload={olfactory_intensity:intensityValue===""?null:Number(intensityValue),predominant_note:f.elements.predominant_note.value.trim()||null,secondary_notes:f.elements.secondary_notes.value.trim()||null,changes_observations:f.elements.changes_observations.value.trim()||null,notes:f.elements.changes_observations.value.trim()||null,olfactory_test_sheet:readOlfactoryTestSheet(f),evaluated_at:new Date().toISOString(),status:"completed",created_by:contexto.session.user.id};
    const {error}=await supabase.from("lab_evaluations").update(payload).eq("id",evaluationId);
    if(error)return show("Erro ao salvar avaliação: "+error.message,"erro");
    await supabase.from("lab_events").insert({experiment_id:id,event_type:"evaluation_due",title:"Avaliação do "+(state.evaluations.find(x=>x.id===evaluationId)?.day_after_filtration||"") +"º dia registrada",description:"Avaliação sensorial e parâmetros documentados.",created_by:contexto.session.user.id});
    await openExperiment(id); await loadDashboard(); show("Avaliação salva no histórico do experimento.");
  }));
  $("[data-pdf-experiment]",detail).addEventListener("click",()=>generatePdf(id));
  const convertButton=detail.querySelector("[data-convert-production]");
  if(convertButton)convertButton.addEventListener("click",async()=>{
    const bulk=Number(experiment.yield_amount);
    if(!Number.isFinite(bulk)||bulk<=0)return show("Registre primeiro o volume recuperado no processamento para liberar o fracionamento.","erro");
    const productName=prompt("Nome do produto que será originado deste experimento:",experiment.title);
    if(!productName?.trim())return;
    const fractionCount=Number(prompt("Quantas unidades/frascos serão fracionados deste único lote?","20"));
    if(!Number.isInteger(fractionCount)||fractionCount<1)return show("Informe uma quantidade inteira de frações.","erro");
    const fractionVolume=Number(prompt("Volume de cada fração (ex.: 50):",String(bulk/fractionCount)));
    if(!Number.isFinite(fractionVolume)||fractionVolume<=0)return show("Informe o volume válido de cada fração.","erro");
    const fractionUnit=prompt("Unidade de cada fração (mL, g etc.):",experiment.yield_unit||"mL")||"mL";
    const batchCode=prompt("Código único do lote de produção:","LOT-"+experiment.code+"-"+new Date().toISOString().slice(0,10).replaceAll("-",""));
    if(!batchCode?.trim())return;
    const expiresAt=prompt("Validade do produto final (AAAA-MM-DD). Não copie a validade das matérias-primas:", "");
    if(expiresAt&&!/^\d{4}-\d{2}-\d{2}$/.test(expiresAt))return show("Data de validade inválida. Use AAAA-MM-DD.","erro");
    const expiryBasis=prompt("Fundamento técnico da validade do produto final:","");
    if(!expiryBasis?.trim())return show("Informe o fundamento técnico da validade do produto final.","erro");
    const code="PRD-"+experiment.code.replace(/[^a-z0-9]/gi,"").toUpperCase();
    const {data:product,error:productError}=await supabase.from("lab_manufactured_products").insert({
      name:productName.trim(),code,category:"perfumaria",product_type:"Produto originado de experimento",description:"Produto derivado do experimento "+experiment.code,
      formula_id:experiment.formulation_id||null,formula_version:experiment.formulation_version||null,formula_snapshot:experiment.formulation_snapshot||{},
      shelf_life_days:null,expiry_basis:expiryBasis,created_by:contexto.session.user.id,status:"development"
    }).select("id").single();
    if(productError)return show("Não foi possível criar o produto: "+productError.message,"erro");
    const {data:batch,error:batchError}=await supabase.from("lab_production_batches").insert({
      product_id:product.id,batch_code:batchCode.trim(),formulation_id:experiment.formulation_id||null,formulation_version:experiment.formulation_version||null,
      formulation_snapshot:experiment.formulation_snapshot||{},experiment_id:id,planned_quantity:bulk,planned_unit:experiment.yield_unit||"mL",
      bulk_quantity:bulk,bulk_unit:experiment.yield_unit||"mL",fraction_count:fractionCount,fraction_volume:fractionVolume,fraction_unit:fractionUnit,
      produced_quantity:fractionCount,released_quantity:fractionCount,rejected_quantity:0,unit:"un",started_at:new Date().toISOString().slice(0,10),
      manufacture_date:new Date().toISOString().slice(0,10),expires_at:expiresAt||null,expiry_basis:expiryBasis,
      packaging:fractionVolume+" "+fractionUnit+" por frasco",process_notes:"Fracionamento único do experimento "+experiment.code,
      status:"in_progress",created_by:contexto.session.user.id
    }).select("id").single();
    if(batchError){await supabase.from("lab_manufactured_products").delete().eq("id",product.id);return show("Produto criado, mas o lote não foi criado: "+batchError.message,"erro");}
    const steps=["Conferência do histórico experimental e matérias-primas","Preparação do volume obtido","Fracionamento / envase das unidades","Identificação das frações e lote","Conferência final e documentação técnica"];
    const {error:stepError}=await supabase.from("lab_production_steps").insert(steps.map((title,i)=>({batch_id:batch.id,step_order:i+1,title,status:"pending"})));
    if(stepError)return show("Lote criado, mas o roteiro de fracionamento precisa ser conferido: "+stepError.message,"erro");
    show("Experimento convertido em um único lote de produção com "+fractionCount+" frações. Conclua o roteiro e a qualidade para gerar a ficha técnica e liberar para venda.");
    window.location.href="/painel/admin/producao-rastreabilidade.html?batch="+encodeURIComponent(batch.id);
  });
  document.dispatchEvent(new CustomEvent("lab:experiment-opened",{detail:{experiment}}));
}

async function loadEvaluationPhotos() {
  for (const evaluation of state.evaluations) {
    const {data,error}=await supabase.from("lab_evaluation_photos").select("*").eq("evaluation_id",evaluation.id).order("created_at");
    if(error||!data?.length)continue;
    const urls=await Promise.all(data.map(async photo=>{
      const {data:signed}=await supabase.storage.from("laboratorio-digital").createSignedUrl(photo.storage_path,3600);
      return signed?.signedUrl ? '<a href="'+safe(signed.signedUrl)+'" target="_blank" rel="noopener"><img class="lab-photo" src="'+safe(signed.signedUrl)+'" alt="'+safe(photo.caption||"Foto da avaliação")+'"></a>' : "";
    }));
    const target=$('[data-photos="'+evaluation.id+'"]');
    if(target)target.innerHTML=urls.join("");
  }
}

async function loadDashboard() {
  const [m,e,p]=await Promise.all([
    supabase.from("lab_raw_materials").select("id",{count:"exact",head:true}),
    supabase.from("lab_experiments").select("id",{count:"exact",head:true}),
    supabase.from("lab_evaluations").select("id",{count:"exact",head:true}).eq("status","pending")
  ]);
  $("[data-stat=materials]").textContent=m.count??"—";
  $("[data-stat=experiments]").textContent=e.count??"—";
  $("[data-stat=pending]").textContent=p.count??"—";
  renderStockAlerts();

  // Aviso rápido: somente a próxima etapa pendente de cada experimento.
  // A timeline individual continua responsável por exibir o histórico completo.
  const [{data:evaluations,error},{data:dashboardExperiments,error:experimentsError}]=await Promise.all([
    supabase.from("lab_evaluations").select("*").order("due_date"),
    supabase.from("lab_experiments").select("*")
  ]);
  if(error||experimentsError){$("[data-upcoming]").textContent="Não foi possível carregar as próximas etapas.";return;}
  const today=new Date();today.setHours(0,0,0,0);
  const todayKey=today.getFullYear()+"-"+String(today.getMonth()+1).padStart(2,"0")+"-"+String(today.getDate()).padStart(2,"0");
  const evaluationByKey=new Map((evaluations||[]).map(item=>[item.experiment_id+"|"+Number(item.day_after_filtration),item]));
  const nextSteps=[];
  (dashboardExperiments||[]).forEach(experiment=>{
    if((!experiment.maceration_start_at&&experimentProcess(experiment).noun!=="homogeneização"&&experimentProcess(experiment).noun!=="maturação")||["completed","archived"].includes(experiment.status))return;
    const addNext=(date,label,status="Data prevista",keepStatus=false)=>{
      if(!date)return;
      const key=String(date).slice(0,10);
      const overdue=key<todayKey;
      nextSteps.push({experiment,date:key,label,status:keepStatus?status:(overdue?"Prazo ultrapassado":status),overdue});
    };

    // 1. Enquanto não houver registro após a etapa de processamento, mostrar a contagem real
    // dos dias desde a data de início da maceração cadastrada no experimento.
    if(!experiment.filtration_at){
      if(!experiment.maceration_start_at){
        const processInfo=experimentProcess(experiment);
        addNext(experiment.created_at,processInfo.noun==="homogeneização"?"Início da homogeneização":processInfo.noun==="maturação"?"Início da maturação":"Início da maceração","Aguardando início do processo",true);
        return;
      }
      const maturationWorkflow=experiment.formulation_development_plan?.maturation_workflow||null;
      const configuredMaturation=Boolean(maturationWorkflow?.enabled&&/matura/i.test(maturationWorkflow?.method||""));
      const duration=Number(configuredMaturation?(maturationWorkflow.initial_post_maturation_record_after_days||experiment.planned_maceration_days||3):(experiment.planned_maceration_days??30));
      const startKey=String(experiment.maceration_start_at).slice(0,10);
      const startDate=new Date(startKey+"T12:00:00");
      const todayDate=new Date(todayKey+"T12:00:00");
      const elapsed=Math.floor((todayDate-startDate)/86400000);
      const remaining=duration-elapsed;
      let macerationStatus;
      if(elapsed<0){
        macerationStatus="Inicia em "+Math.abs(elapsed)+" dia(s)";
      }else if(remaining>0){
        macerationStatus="Dia "+(elapsed+1)+" de "+duration+" — faltam "+remaining+" dia(s)";
      }else if(remaining===0){
        macerationStatus="Prazo atingido — aguardando "+experimentProcess(experiment).title.toLowerCase();
      }else{
        macerationStatus=experimentProcess(experiment).title+" pendente — prazo ultrapassado há "+Math.abs(remaining)+" dia(s)";
      }
      addNext(dateAfter(experiment.maceration_start_at,duration),configuredMaturation?"Primeiro registro após maturação ("+duration+" dias)":"Fim do processo ("+duration+" dias) — "+experimentProcess(experiment).title,macerationStatus,true);
      return;
    }

    // 2. Após a filtração, respeitar o repouso; homogeneização libera a etapa olfativa sem repouso adicional.
    const processInfo=experimentProcess(experiment);
    const restStart=experiment.rest_started_at||experiment.filtration_at;
    const restEnd=processInfo.noun==="filtração"?dateAfter(restStart,experiment.planned_rest_days??7):null;
    if(restEnd&&String(restEnd).slice(0,10)>=todayKey){
      addNext(restEnd,"Término do repouso");
      return;
    }

    // 3. Repouso encerrado: mostrar apenas a primeira avaliação ainda não concluída.
    const upcomingEvaluation=(experiment.olfactory_analysis_days||[7,14,21])
      .map(day=>({day:Number(day),saved:evaluationByKey.get(experiment.id+"|"+Number(day))}))
      .filter(item=>item.saved?.status!=="completed"&&item.saved?.status!=="skipped")
      .map(item=>({
        ...item,
        due:item.saved?.due_date||dateAfter(experiment.filtration_at,item.day)
      }))
      .filter(item=>item.due)
      .sort((a,b)=>String(a.due).localeCompare(String(b.due)))[0];
    if(upcomingEvaluation){
      const evaluationIndex=(experiment.olfactory_analysis_days||[7,14,21]).map(Number).indexOf(Number(upcomingEvaluation.day));
      const nextLabel=configuredMaturation?(evaluationIndex+2)+"ª análise olfativa após maturação":"Avaliação olfativa — "+upcomingEvaluation.day+"º dia";
      addNext(upcomingEvaluation.due,nextLabel,upcomingEvaluation.saved?.status==="pending"?"Agendada":"Data prevista");
    }
  });

  nextSteps.sort((a,b)=>a.date.localeCompare(b.date)||String(a.experiment.code).localeCompare(String(b.experiment.code)));
  if(!nextSteps.length){
    $("[data-upcoming]").innerHTML='<div class="lab-empty">Não há próximas etapas pendentes para os experimentos em acompanhamento.</div>';
    return;
  }
  $("[data-upcoming]").innerHTML='<div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>Data</th><th>Experimento</th><th>Próxima etapa</th><th>Situação</th><th>Ação</th></tr></thead><tbody>'+
    nextSteps.map(item=>'<tr data-open-experiment-row="'+safe(item.experiment.id)+'" role="button" tabindex="0" title="Abrir a ficha deste experimento" style="cursor:pointer"><td>'+fmtDate(item.date)+'</td><td><strong>'+safe(item.experiment.code)+'</strong> — '+safe(item.experiment.title)+'</td><td>'+safe(item.label)+'</td><td><span class="lab-chip">'+safe(item.status)+'</span></td><td><button type="button" class="btn-p btn-p-secundario" data-open-experiment="'+safe(item.experiment.id)+'">Abrir experimento</button> '+(item.experiment.filtration_at?'':'<button type="button" class="btn-p btn-p-dourado" data-register-filtration="'+safe(item.experiment.id)+'">Registrar '+safe(experimentProcess(item.experiment).noun)+'</button>')+'</td></tr>').join("")+
    '</tbody></table></div>';
  const abrirFichaDashboard = async (id) => { switchTab("experimentos"); await openExperiment(id); };
  $$("[data-open-experiment-row]",$("[data-upcoming]")).forEach(row=>{
    row.addEventListener("click",event=>{if(event.target.closest("button,a"))return;abrirFichaDashboard(row.dataset.openExperimentRow);});
    row.addEventListener("keydown",event=>{if(event.key!=="Enter"&&event.key!==" ")return;if(event.target.closest("button,a"))return;event.preventDefault();abrirFichaDashboard(row.dataset.openExperimentRow);});
  });
  $$("[data-open-experiment]",$("[data-upcoming]")).forEach(button=>button.addEventListener("click",()=>abrirFichaDashboard(button.dataset.openExperiment)));
  $$("[data-register-filtration]",$("[data-upcoming]")).forEach(button=>button.addEventListener("click",async()=>{
    const id=button.dataset.registerFiltration;
    switchTab("experimentos");
    await openExperiment(id);
    const form=$("#form-filtration",$("[data-experiment-detail]"));
    if(form){
      const detail=$("[data-experiment-detail]");
      const toggle=detail.querySelector("[data-toggle-process-record]");
      const content=detail.querySelector("#process-record-content");
      if(content?.hidden){content.hidden=false;toggle?.setAttribute("aria-expanded","true");if(toggle)toggle.textContent="− Recolher formulário";}
      form.scrollIntoView({behavior:"smooth",block:"center"});
      $("#filtration-date",detail)?.focus({preventScroll:true});
    }
  }));

}

async function loadAudit() {
  const {data,error}=await supabase.from("lab_audit_log").select("id,table_name,record_id,action,old_data,new_data,changed_at").order("changed_at",{ascending:false}).limit(100);
  if(error){$("[data-audit]").innerHTML='<tr><td colspan="4">Não foi possível consultar o histórico.</td></tr>';return;}
  $("[data-audit]").innerHTML=data?.length?data.map(a=>'<tr><td>'+fmtDateTime(a.changed_at)+'</td><td>'+safe(a.table_name)+'<div class="lab-muted">'+safe(a.record_id)+'</div></td><td>'+safe(a.action)+'</td><td>'+safe(a.new_data?.title||a.new_data?.name||a.new_data?.code||a.old_data?.title||a.old_data?.name||"Alteração registrada")+'</td></tr>').join(""):'<tr><td colspan="4" class="lab-empty">Nenhuma alteração registrada.</td></tr>';
}

$("#compare-button").addEventListener("click",async()=>{
  const a=state.experiments.find(x=>x.id===$("#compare-a").value);
  const b=state.experiments.find(x=>x.id===$("#compare-b").value);
  if(!a||!b)return show("Selecione dois experimentos para comparar.","erro");
  if(a.id===b.id)return show("Escolha dois experimentos diferentes.","erro");
  const fields=[["Método","extraction_method"],["Solvente","solvent"],["Concentração (%)","solvent_concentration"],["Volume","solvent_volume"],["Massa vegetal","plant_mass"],["Relação","plant_solvent_ratio"],["Início da maceração","maceration_start_at"],["Registro após o processamento","filtration_at"],["Temperatura (°C)","temperature_c"],["pH inicial","ph_initial"],["Status","status"]];
  $("[data-comparison]").innerHTML='<div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>Parâmetro</th><th>'+safe(a.code)+'</th><th>'+safe(b.code)+'</th></tr></thead><tbody>'+fields.map(([label,key])=>'<tr><th>'+label+'</th><td>'+safe(key==="status"?(labelStatus[a[key]]||a[key]):key.includes("_at")?fmtDateTime(a[key]):a[key]??"—")+'</td><td>'+safe(key==="status"?(labelStatus[b[key]]||b[key]):key.includes("_at")?fmtDateTime(b[key]):b[key]??"—")+'</td></tr>').join("")+'</tbody></table></div>';
  const [evalA,evalB]=await Promise.all([
    supabase.from("lab_evaluations").select("day_after_filtration,ph").eq("experiment_id",a.id).order("day_after_filtration"),
    supabase.from("lab_evaluations").select("day_after_filtration,ph").eq("experiment_id",b.id).order("day_after_filtration")
  ]);
  if(evalA.error||evalB.error)return show("Não foi possível carregar os dados de pH para o gráfico.","erro");
  // Compara apenas os pontos que existem nos cronogramas dos dois experimentos.
  const days=configuredOlfactoryDays(a).filter(day=>configuredOlfactoryDays(b).includes(day));
  const xAt=i=>120+(days.length<=1?0:i*360/(days.length-1)), yAt=v=>210-(Number(v)/14)*160;
  const points=(rows)=>days.map((day,i)=>{const item=(rows||[]).find(x=>Number(x.day_after_filtration)===day);return item&&item.ph!==null?{x:xAt(i),y:yAt(item.ph),v:Number(item.ph),day}:null;}).filter(Boolean);
  const pa=points(evalA.data),pb=points(evalB.data);
  const grid=[0,3.5,7,10.5,14].map(v=>'<line x1="78" y1="'+yAt(v)+'" x2="540" y2="'+yAt(v)+'" stroke="#e8e8e2"/><text x="62" y="'+(yAt(v)+4)+'" text-anchor="end" font-size="11" fill="#788078">'+v+'</text>').join("");
  const series=(pts,color)=>pts.map(p=>'<circle cx="'+p.x+'" cy="'+p.y+'" r="5" fill="'+color+'"><title>D'+p.day+': pH '+p.v+'</title></circle>').join("");
  const poly=(pts,color)=>pts.length>1?'<polyline points="'+pts.map(p=>p.x+","+p.y).join(" ")+'" fill="none" stroke="'+color+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>':"";
  const xlabels=days.map((d,i)=>'<text x="'+xAt(i)+'" y="235" text-anchor="middle" font-size="12" fill="#788078">D'+d+'</text>').join("");
  const chart=(pa.length||pb.length)?'<div class="lab-card" style="margin-top:16px"><h3>Evolução comparativa do pH</h3><p class="lab-muted">Pontos de avaliação em comum aos dois cronogramas: '+safe(formatOrdinalDays(days)||"nenhum")+'.</p><svg viewBox="0 0 600 250" role="img" aria-label="Gráfico comparativo de pH nos dias configurados em comum pelos experimentos" style="width:100%;max-width:760px;height:auto">'+grid+'<line x1="78" y1="50" x2="78" y2="210" stroke="#aeb4ac"/>'+xlabels+poly(pa,"#b58a45")+poly(pb,"#55786a")+series(pa,"#b58a45")+series(pb,"#55786a")+'</svg><p class="lab-muted"><span style="color:#b58a45">●</span> '+safe(a.code)+' &nbsp; <span style="color:#55786a">●</span> '+safe(b.code)+' · Escala de pH: 0 a 14</p></div>':'<div class="lab-card" style="margin-top:16px"><h3>Evolução comparativa do pH</h3><p class="lab-muted">'+(days.length?"O gráfico será exibido quando houver valores de pH registrados nos dias em comum: "+safe(formatOrdinalDays(days))+".":"Os experimentos não possuem dias de avaliação em comum para comparação direta.")+'</p></div>';
  $("[data-comparison]").insertAdjacentHTML("beforeend",chart);
});

async function generatePdf(id) {
  const experiment=state.experiments.find(e=>e.id===id);
  if(!experiment)return;
  try{
    const mod=await import("https://cdn.jsdelivr.net/npm/jspdf@2.5.2/+esm");
    const doc=new mod.jsPDF();
    let y=18;
    const line=(text,size=10)=>{doc.setFontSize(size);const lines=doc.splitTextToSize(String(text||"—"),175);if(y+lines.length*6>280){doc.addPage();y=18;}doc.text(lines,18,y);y+=lines.length*6+2;};
    doc.setFontSize(17);doc.text("ESPECIALISTA EM PELE",18,y);y+=9;
    doc.setFontSize(14);doc.text("Ficha técnica de experimento",18,y);y+=10;
    line("Código: "+experiment.code,11);line("Experimento: "+experiment.title,11);line("Status: "+(labelStatus[experiment.status]||experiment.status));
    line("Objetivo: "+experiment.objective);line("Hipótese: "+experiment.hypothesis);
    line("Método: "+experiment.extraction_method);line("Solvente: "+experiment.solvent);
    line("Concentração: "+experiment.solvent_concentration+"%");line("Volume: "+experiment.solvent_volume+" "+experiment.solvent_volume_unit);
    line("Massa vegetal: "+experiment.plant_mass+" "+experiment.plant_mass_unit);line("Relação: "+experiment.plant_solvent_ratio);
    line("Condições: "+experiment.maceration_conditions);line("Início da maceração: "+fmtDateTime(experiment.maceration_start_at));
    line("Registro após "+experimentProcess(experiment).noun+": "+fmtDateTime(experiment.filtration_at));if(experimentProcess(experiment).noun==="filtração")line("Início do repouso: "+fmtDateTime(experiment.rest_started_at));
    if(experiment.formulation_snapshot?.code){y+=4;line("FORMULAÇÃO DE ORIGEM",12);line(experiment.formulation_snapshot.code+" v"+experiment.formulation_snapshot.version+" — "+experiment.formulation_snapshot.name);line("Fator de escala: "+(experiment.formulation_snapshot.scale_factor??"—"));for(const item of experiment.formulation_snapshot.ingredients||[])line(item.ingredient_name+": "+item.execution_quantity+" "+item.execution_unit+" · estoque: "+item.stock_item_name+" · "+item.raw_material_id);}y+=4;line("AVALIAÇÕES",12);
    for(const e of state.evaluations){line(e.day_after_filtration+"º dia — "+fmtDate(e.due_date)+" — "+(e.status==="completed"?"Concluída":"Pendente"));line("Aparência: "+e.appearance+" | Cor: "+e.color+" | Odor: "+e.odor);line("Textura: "+e.texture+" | pH: "+e.ph);line("Observações: "+e.notes);const sheet=e.olfactory_test_sheet||{};line("Ficha olfativa — "+(sheet.code||""));line("Preparo: "+fmtDateTime(sheet.prepared_at));line("Matérias-primas / fornecedor / lote: "+sheet.raw_material_supplier_lot);line("Volumes / proporção: "+sheet.volumes_proportion);line("Fita olfativa: "+sheet.olfactory_strip);line("Impressão inicial: "+sheet.initial_impression);for(const [key,label] of [["15_min","15 minutos"],["1_hour","1 hora"],["4_hours","4 horas"],["24_hours","24 horas"]]){const item=(sheet.evolution||{})[key]||{};line(label+": "+fmtDateTime(item.observed_at)+" · intensidade "+(item.intensity??"—")+"/5 · "+item.notes);}line("Comparação com teste anterior: "+sheet.comparison_previous);line("Decisão: "+sheet.decision);line("Observações olfativas: "+sheet.observations);}
    y+=4;line("DIÁRIO EXPERIMENTAL",12);
    for(const d of state.diary){line(fmtDateTime(d.entry_at)+" — "+d.title);line(d.content);}
    y+=4;line("LINHA DO TEMPO",12);
    for(const ev of state.events){line(fmtDateTime(ev.occurred_at)+" — "+ev.title);line(ev.description);}
    doc.save(experiment.code.toLowerCase()+".pdf");
  }catch(error){show("Não foi possível gerar o PDF. Verifique a conexão e tente novamente: "+error.message,"erro");}
}

document.addEventListener("lab:open-related-experiment",async event=>{
  const id=event.detail?.id;if(!id)return;
  try{switchTab("experimentos");await openExperiment(id);}
  catch(error){show("Não foi possível abrir o experimento vinculado: "+error.message,"erro");}
});

document.addEventListener("lab:experiments-refresh",async event=>{
  try{
    await Promise.all([loadMaterials(),loadStockMovements(),loadExperiments(),loadDashboard()]);
    const id=event.detail?.id;
    if(id){switchTab("experimentos");await openExperiment(id);}
  }catch(error){show("O experimento foi criado, mas a atualização da tela falhou: "+error.message,"erro");}
});


const COLLECTION_CODE="COLECAO-BOTANICA-2026-12";
const COLLECTION_DEFAULT={
 general_notes:"Coleção com três produtos: Óleo de Massagem Lavanda, Manteiga Ultra Nutrição — Cupuaçu e Desodorante — Cupuaçu, Lavanda e Baunilha. Valores registrados em 12/12/2026.",
 products:[
  {id:"massagem",name:"Óleo de Massagem Lavanda",icon:"✧",subtotal:324.55,notes:"Quatro apresentações de embalagem previstas. O frasco premium de 100 ml é separado do PET âmbar comum de 100 ml.",items:[
   {name:"Óleo essencial de lavanda",purchase:"2 frascos",quantity:2,total:22},
   {name:"Frasco de vidro âmbar 30 ml",purchase:"30 unidades",quantity:30,total:60.26},
   {name:"Frasco PET âmbar 60 ml",purchase:"40 unidades",quantity:40,total:56},
   {name:"Frasco PET âmbar 100 ml",purchase:"30 unidades",quantity:30,total:64.20},
   {name:"Óleo-base",purchase:"1 litro",quantity:1,total:66},
   {name:"Frasco premium 100 ml",purchase:"2 unidades",quantity:2,total:16.82},
   {name:"Embalagem de papel",purchase:"20 unidades",quantity:20,total:39.27}
  ]},
  {id:"manteiga",name:"Manteiga Ultra Nutrição — Cupuaçu",icon:"❋",subtotal:157.36,notes:"Peso de referência informado para a fórmula: 48 g ou 48,5 g; manter como pendência de confirmação antes de fechar o custo por unidade. A embalagem comprada é tubo dourado de 50 g.",items:[
   {name:"Bisnaga dourada 50 g",purchase:"10 unidades",quantity:10,total:39.38},
   {name:"Manteiga de cupuaçu",purchase:"500 g",quantity:1,total:37.99},
   {name:"Óleo de amêndoas doces",purchase:"500 ml",quantity:1,total:28.99},
   {name:"Óleo essencial",purchase:"2 frascos de 10 ml",quantity:2,total:22},
   {name:"Óleo de aloe vera",purchase:"100 ml",quantity:1,total:29}
  ]},
  {id:"desodorante",name:"Desodorante — Cupuaçu, Lavanda e Baunilha",icon:"✺",subtotal:170.79,notes:"Frete de R$ 16,79 incluído neste subtotal. Tubos transparentes: 10 unidades; este registro não efetua baixa de estoque ou envase.",items:[
   {name:"Absoluto de baunilha",purchase:"1 frasco de 5 ml",quantity:1,total:39.99},
   {name:"Tubo transparente 50 g",purchase:"10 unidades",quantity:10,total:23.63},
   {name:"Cera de candelila",purchase:"100 g",quantity:1,total:16.37},
   {name:"Hidróxido de magnésio",purchase:"100 g",quantity:1,total:32.57},
   {name:"Tapioca puri",purchase:"100 g",quantity:1,total:21.46},
   {name:"Vitamina E",purchase:"25 g",quantity:1,total:19.98},
   {name:"Frete da compra",purchase:"1 cobrança",quantity:1,total:16.79}
  ]}
 ],
 shared:{
  equipment:{name:"Impressora",total:258.79,contributions:[{name:"Contribuição da mãe",amount:200},{name:"Contribuição da usuária",amount:58.79}],notes:"Equipamento compartilhado. Não ratear o valor integral automaticamente em um único produto."},
  labels:{name:"Etiquetas",total:161.59,notes:"465 etiquetas no total, separadas por modelo.",items:[
   {name:"Dourada 5 × 3 cm",purchase:"230 unidades",quantity:230,total:59.99},
   {name:"Branca 5 × 8 cm",purchase:"95 unidades",quantity:95,total:48},
   {name:"Transparente circular 5 × 5 cm",purchase:"140 unidades",quantity:140,total:53.60}
  ]}
 }
};

const money=value=>Number(value||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const collectionTable=items=>'<div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>Item / material</th><th>Apresentação comprada</th><th>Quantidade</th><th>Custo total</th><th>Custo por unidade comprada</th></tr></thead><tbody>'+items.map(item=>'<tr><td><strong>'+safe(item.name)+'</strong></td><td>'+safe(item.purchase)+'</td><td>'+safe(item.quantity)+'</td><td>'+money(item.total)+'</td><td>'+money(Number(item.total||0)/Math.max(1,Number(item.quantity||1)))+'</td></tr>').join("")+'</tbody></table></div>';
let collectionRecord=null;
let collectionFormulas=[];
let collectionIngredients=[];
let collectionMaterials=[];
let labelOptions=[{id:"",name:"Não selecionada",cost:0}];
function refreshCollectionLabelOptions(payload){
 const items=payload.shared?.labels?.items||[];
 const legacyIds={"dourada 5 3 cm":"gold","branca 5 8 cm":"white","transparente circular 5 5 cm":"clear"};
 labelOptions=[{id:"",name:"Não selecionada",cost:0},...items.map((item,index)=>{
  const id=item.id||legacyIds[normalizeName(item.name)]||("label-"+index);
  item.id=id;
  const quantity=Math.max(1,Number(item.quantity)||1),total=Number(item.total)||0;
  return {id,name:item.name,cost:total/quantity};
 })];
}
const normalizeName=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function findCollectionMaterial(ingredient){
 const name=normalizeName(ingredient.ingredient_name_snapshot);
 if(ingredient.raw_material_id)return collectionMaterials.find(m=>m.id===ingredient.raw_material_id)||null;
 if(name.includes("base vegetal")||name.includes("oleo neutro"))return collectionMaterials.find(m=>normalizeName(m.name).includes("oleo neutro"))||null;
 if(name.includes("lavanda verdadeira")||name.includes("oleo essencial de lavanda"))return collectionMaterials.find(m=>normalizeName(m.name).includes("oleo essencial de lavanda"))||null;
 if(name.includes("oleo de babosa")||name.includes("aloe vera"))return collectionMaterials.find(m=>normalizeName(m.name).includes("aloe vera"))||null;
 if(name.includes("amendoas"))return collectionMaterials.find(m=>normalizeName(m.name).includes("amendoas doces"))||null;
 if(name.includes("cup uacu")||name.includes("cupuaçu")||name.includes("cupua"))return collectionMaterials.find(m=>normalizeName(m.name).includes("cupua"))||null;
 return collectionMaterials.find(m=>normalizeName(m.name)===name)||null;
}
function getFormula(code){
 const rows=collectionFormulas.filter(f=>f.code===code).sort((a,b)=>b.version-a.version);
 return rows[0]||null;
}
function formulaRows(formula){
 return formula?collectionIngredients.filter(i=>i.formulation_id===formula.id).sort((a,b)=>a.sort_order-b.sort_order):[];
}
function ingredientUnitCost(ingredient,settings={}){
 const material=findCollectionMaterial(ingredient);
 if(!material||material.purchase_price==null||!(Number(material.purchase_pack_quantity)>0))return {cost:null,reason:"Preço de compra ou vínculo com estoque não disponível."};
 const qty=Number(ingredient.quantity||0),unit=String(ingredient.unit||"").toLowerCase(),stockUnit=String(material.stock_unit||"").toLowerCase();
 if(unit===stockUnit||(["ml","ml"].includes(unit)&&["ml","ml"].includes(stockUnit))||(["g"].includes(unit)&&["g"].includes(stockUnit))){
  return {cost:qty*Number(material.purchase_price)/Number(material.purchase_pack_quantity),material};
 }
 if(normalizeName(ingredient.ingredient_name_snapshot).includes("vitamina e")&&unit==="ml"&&stockUnit==="g"&&Number(settings.vitaminEDensity)>0){
  const grams=qty*Number(settings.vitaminEDensity);
  return {cost:grams*Number(material.purchase_price)/Number(material.purchase_pack_quantity),material,converted:true};
 }
 if(normalizeName(ingredient.ingredient_name_snapshot).includes("amendoas")&&unit==="g"&&stockUnit==="ml"&&Number(settings.almondOilDensity)>0){
  const ml=qty/Number(settings.almondOilDensity);
  return {cost:ml*Number(material.purchase_price)/Number(material.purchase_pack_quantity),material,converted:true,conversionNote:"Densidade configurada: "+settings.almondOilDensity+" g/mL ("+ml.toFixed(3)+" mL)"};
 }
 return {cost:null,reason:"Unidade da fórmula ("+ingredient.unit+") diferente da unidade de compra ("+material.stock_unit+"); falta densidade/conversão validada.",material};
}
function calculateFormula(formula,settings={},product=null){
 const rows=formulaRows(formula);
 let total=0,complete=rows.length>0;
 const details=rows.map(ingredient=>{
  let result=ingredientUnitCost(ingredient,settings);
  const purchase=(product?.items||[]).find(item=>normalizeName(item.name)===normalizeName(ingredient.ingredient_name_snapshot));
  const formulaUnit=String(ingredient.unit||"").toLowerCase(),purchaseUnit=String(purchase?.unit||"").toLowerCase();
  if(result.cost==null&&purchase&&purchaseUnit&&purchaseUnit===formulaUnit&&Number(purchase.quantity)>0){
   result={cost:Number(ingredient.quantity||0)*Number(purchase.total||0)/Number(purchase.quantity),reason:null,material:null,collectionPurchase:true};
  }
  if(result.cost==null)complete=false;else total+=result.cost;
  return {...ingredient,cost:result.cost,material:result.material,reason:result.reason,converted:result.converted,conversionNote:result.conversionNote,collectionPurchase:result.collectionPurchase};
 });
 return {total,complete,details};
}
function getProduct(payload,id){return (payload.products||[]).find(p=>p.id===id)||{};}
function unitPurchaseCost(product,match){const item=(product.items||[]).find(x=>normalizeName(x.name).includes(normalizeName(match)));return item?Number(item.total||0)/Math.max(1,Number(item.quantity||1)):0;}
function selectedLabelCost(settings,key){const selected=labelOptions.find(x=>x.id===(settings.labels||{})[key]);return selected?.cost||0;}
function renderFormulaCostBlock(product,formula,settings,variant){
 const calc=calculateFormula(formula,settings);
 const rows=calc.details.map((item,index)=>{const m=item.material;const stock=m?'<small class="lab-muted">Estoque: '+safe(m.name)+' · saldo: '+safe(m.stock_quantity)+' '+safe(m.stock_unit)+' · compra: '+money(m.purchase_price)+' / '+safe(m.purchase_pack_quantity)+' '+safe(m.stock_unit)+'</small>':'<small class="lab-muted">Material não vinculado ao estoque</small>';const note=item.reason?'<small class="lab-muted">'+safe(item.reason)+'</small>':item.conversionNote?'<small class="lab-muted">'+safe(item.conversionNote)+'</small>':item.converted?'<small class="lab-muted">Conversão validada por densidade configurada</small>':'<small class="lab-muted">Unidade da fórmula compatível com o estoque</small>';return '<tr><td>'+safe(item.ingredient_name_snapshot)+'</td><td>'+safe(item.quantity)+' '+safe(item.unit)+'</td><td>'+(item.cost==null?'<span class="lab-chip">Pendente</span>':money(item.cost))+'</td><td>'+stock+'<br>'+note+'</td></tr>';}).join("");
 return '<div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>Ingrediente da fórmula unitária</th><th>Quantidade</th><th>Custo consumido</th><th>Conferência · estoque</th></tr></thead><tbody>'+rows+'</tbody></table></div><p class="lab-muted">Fórmula: '+safe(formula?.code||"Não localizada")+(formula?" · v"+formula.version+" · lote de referência "+safe(formula.target_batch_quantity)+" "+safe(formula.target_batch_unit):"")+'. Os valores de compra e saldos são lidos do Estoque Clínico; nenhuma baixa de estoque é realizada.</p>';
}
function labelSelect(settings,key,label="Modelo de etiqueta"){
 const value=(settings.labels||{})[key]||"";
 return '<label class="lab-field"><span>'+safe(label)+'</span><select data-cost-label="'+safe(key)+'">'+labelOptions.map(x=>'<option value="'+safe(x.id)+'" '+(x.id===value?'selected':'')+'">'+safe(x.name)+(x.cost?' · '+money(x.cost)+'/un.':'')+'</option>').join("")+'</select></label>';
}
function secondaryLabelCost(settings,key){
 const selected=(settings.secondaryLabels||{})[key]||{};
 return selectedLabelCost({labels:selected},"front")+selectedLabelCost({labels:selected},"back");
}
function secondaryPackageOptions(payload,settings,key){
 const items=payload.shared?.secondaryPackages||[];
 const selected=(settings.secondaryPackages||{})[key]||"";
 return '<label class="lab-field"><span>Embalagem de papel</span><select data-secondary-package="'+safe(key)+'"><option value="">Não utilizar embalagem secundária</option>'+items.map(item=>'<option value="'+safe(item.id)+'" '+(item.id===selected?'selected':'')+'>'+safe(item.name)+' · '+money(Number(item.total||0)/Math.max(1,Number(item.quantity)||1))+'/un.</option>').join("")+'</select></label>';
}
function secondaryPackageCost(payload,settings,key){
 const selected=(settings.secondaryPackages||{})[key]||"";
 const item=(payload.shared?.secondaryPackages||[]).find(x=>x.id===selected);
 return item?Number(item.total||0)/Math.max(1,Number(item.quantity)||1):0;
}
function secondaryPackagingBlock(payload,settings,key){
 const selected=(settings.secondaryLabels||{})[key]||{};
 const select=(side,label)=>'<label class="lab-field"><span>'+label+'</span><select data-secondary-label="'+safe(key)+'" data-side="'+side+'">'+labelOptions.map(x=>'<option value="'+safe(x.id)+'" '+(x.id===(selected[side]||"")?'selected':'')+'>'+safe(x.name)+(x.cost?' · '+money(x.cost)+'/un.':'')+'</option>').join("")+'</select></label>';
 const packageCost=secondaryPackageCost(payload,settings,key);
 return '<div class="lab-detail" style="margin-top:12px"><h4>Embalagem secundária · papel</h4><p class="lab-muted">Selecione uma embalagem cadastrada e as etiquetas da frente e do verso. O custo por unidade é calculado automaticamente a partir do cadastro compartilhado.</p><div class="lab-form-grid">'+secondaryPackageOptions(payload,settings,key)+select("front","Etiqueta frontal")+select("back","Etiqueta traseira")+'<div class="lab-field"><span>Custo da embalagem de papel</span><strong>'+money(packageCost)+'</strong></div><div class="lab-field"><span>Custo das etiquetas externas</span><strong>'+money(secondaryLabelCost(settings,key))+'</strong></div><div class="lab-field"><span>Total da embalagem secundária</span><strong>'+money(packageCost+secondaryLabelCost(settings,key))+'</strong></div></div></div>';
}
function renderCollection(payload){
 const host=$("[data-collection-content]");if(!host)return;
 const products=payload.products||[],productTotal=products.reduce((s,p)=>s+Number(p.subtotal||0),0);
 payload.shared=payload.shared||{};payload.shared.secondaryPackages=payload.shared.secondaryPackages||[];
 if(!payload.shared.secondaryPackages.length){const legacy=(payload.products||[]).find(p=>p.id==="massagem")?.items?.find(x=>normalizeName(x.name).includes("embalagem de papel"));if(legacy)payload.shared.secondaryPackages.push({id:"paper-massage-initial",name:"Embalagem de papel (compra inicial do óleo)",quantity:Number(legacy.quantity)||1,total:Number(legacy.total)||0});}
 if(!payload.costing_settings)payload.costing_settings={};
 payload.costing_settings.secondaryPackages=payload.costing_settings.secondaryPackages||{};
 if(!payload.costing_settings.secondaryPackages.massagem&&payload.shared.secondaryPackages.some(x=>x.id==="paper-massage-initial"))payload.costing_settings.secondaryPackages.massagem="paper-massage-initial";
 const sharedEquipment=payload.shared?.equipment||{},sharedLabels=payload.shared?.labels||{};
 const sharedTotal=(sharedEquipment.items?.length?sharedEquipment.items.reduce((sum,item)=>sum+Number(item.total||0),0):Number(sharedEquipment.total||0))+(sharedLabels.items||[]).reduce((sum,item)=>sum+Number(item.total||0),0)+(payload.shared?.secondaryPackages||[]).reduce((sum,item)=>sum+Number(item.total||0),0);
 $("[data-collection-products-total]").textContent=money(productTotal);$("[data-collection-shared-total]").textContent=money(sharedTotal);$("[data-collection-grand-total]").textContent=money(productTotal+sharedTotal);
 refreshCollectionLabelOptions(payload);
 const settings=payload.costing_settings||{markup:400,labels:{},includeMassagePaper:false,vitaminEDensity:""};
 const markup=Number(settings.markup??400);
 const massage=getProduct(payload,"massagem"),butter=getProduct(payload,"manteiga"),deo=getProduct(payload,"desodorante");
 const oilVariants=[
  {key:"oil30",label:"Óleo de massagem · 30 ml",code:"FORM-LAV-030",pack:unitPurchaseCost(massage,"vidro âmbar 30 ml")},
  {key:"oil60",label:"Óleo de massagem · 60 ml",code:"FORM-LAV-060",pack:unitPurchaseCost(massage,"pet âmbar 60 ml")},
  {key:"oil100",label:"Óleo de massagem · 100 ml",code:"FORM-LAV-100",pack:unitPurchaseCost(massage,"pet âmbar 100 ml")},
  {key:"oilPremium",label:"Óleo de massagem · 100 ml Premium",code:"FORM-LAV-100",pack:unitPurchaseCost(massage,"frasco premium 100 ml")}
 ];
 const paperCost=secondaryPackageCost(payload,settings,"massagem");
 const oilHtml=oilVariants.map(v=>{
  const formula=getFormula(v.code),calc=calculateFormula(formula,settings),labelCost=selectedLabelCost(settings,v.key);
  const secondaryCost=paperCost+secondaryLabelCost(settings,"massagem");
  const packaging=v.pack+secondaryCost;
  const total=calc.total+packaging+labelCost;
  const price=total*(1+markup/100);
  const incomplete=!calc.complete;
  return '<details class="lab-subaccordion"><summary><span>'+safe(v.label)+'</span><span class="lab-accordion-hint">Ver fórmula e custos</span></summary><div class="lab-subaccordion-content">'+renderFormulaCostBlock(massage,formula,settings,v.key)+'<div class="lab-form-grid"><div class="lab-field"><label>Embalagem primária</label><strong>'+money(v.pack)+'</strong></div><div class="lab-field"><label>Etiqueta</label><strong>'+money(labelCost)+'</strong></div>'+(paperCost>0?'<div class="lab-field"><label>Embalagem secundária</label><strong>'+money(paperCost)+'</strong></div>':'')+'<div class="lab-field"><label>Custo de fórmula</label><strong>'+money(calc.total)+(incomplete?' · parcial':'')+'</strong></div><div class="lab-field"><label>Custo direto calculado</label><strong>'+money(total)+'</strong></div><div class="lab-field"><label>Valor de venda estimado ('+markup+'% sobre custo)</label><strong>'+money(price)+(incomplete?' · estimativa parcial':'')+'</strong></div></div>'+(incomplete?'<p class="lab-muted">O custo/preço é parcial porque há ingrediente sem preço/unidade compatível.</p>':'')+'</div></details>';
 }).join("");
 const butterFormula=getFormula("FORM-MUNCL-20261207"),butterCalc=calculateFormula(butterFormula,settings);
 const butterPack=unitPurchaseCost(butter,"bisnaga dourada 50 g"),butterLabel=selectedLabelCost(settings,"butter");
 const butterSecondaryCost=secondaryPackageCost(payload,settings,"butter")+secondaryLabelCost(settings,"butter");
 const butterTotal=butterCalc.total+butterPack+butterLabel+butterSecondaryCost;
 const butterHtml='<details class="lab-subaccordion"><summary><span>Fórmula unitária · Manteiga Ultra Nutrição</span><span class="lab-accordion-hint">Ver fórmula e custos</span></summary><div class="lab-subaccordion-content">'+renderFormulaCostBlock(butter,butterFormula,settings,"butter")+'<div class="lab-form-grid"><div class="lab-field"><label>Bisnaga dourada 50 g</label><strong>'+money(butterPack)+'</strong></div><div class="lab-field"><label>Etiqueta</label><strong>'+money(butterLabel)+'</strong></div><div class="lab-field"><label>Custo dos ingredientes</label><strong>'+money(butterCalc.total)+'</strong></div><div class="lab-field"><label>Custo direto calculado</label><strong>'+money(butterTotal)+(butterCalc.complete?'':' · parcial')+'</strong></div><div class="lab-field"><label>Preço sugerido ('+markup+'% sobre custo)</label><strong>'+money(butterTotal*(1+markup/100))+(butterCalc.complete?'':' · estimativa parcial')+'</strong></div></div><p class="lab-muted">Usando a versão mais recente cadastrada (v'+safe(butterFormula?.version||"—")+'). A composição combina g e mL; o custo é somado por unidade de compra, sem presumir conversão entre massa e volume. Confirme também o rendimento final real.</p></div></details>';
 const deoFormula=getFormula("FORM-DES-LAV-BAUN-20261210"),deoCalc=calculateFormula(deoFormula,settings);
 const deoPack=unitPurchaseCost(deo,"tubo transparente 50 g"),deoLabel=selectedLabelCost(settings,"deo");
 const deoFreight=16.79/10;
 const deoSecondaryCost=secondaryPackageCost(payload,settings,"desodorante")+secondaryLabelCost(settings,"desodorante");
 const deoTotal=deoCalc.total+deoPack+deoLabel+deoFreight+deoSecondaryCost;
 const deoHtml='<details class="lab-subaccordion"><summary><span>Fórmula unitária · Desodorante 50 g</span><span class="lab-accordion-hint">Ver fórmula e custos</span></summary><div class="lab-subaccordion-content">'+renderFormulaCostBlock(deo,deoFormula,settings,"deo")+'<div class="lab-form-grid"><div class="lab-field"><label>Tubo transparente 50 g</label><strong>'+money(deoPack)+'</strong></div><div class="lab-field"><label>Etiqueta</label><strong>'+money(deoLabel)+'</strong></div><div class="lab-field"><label>Frete rateado (10 tubos)</label><strong>'+money(deoFreight)+'</strong></div><div class="lab-field"><label>Custo dos ingredientes</label><strong>'+money(deoCalc.total)+(deoCalc.complete?'':' · parcial')+'</strong></div><div class="lab-field"><label>Custo direto calculado</label><strong>'+money(deoTotal)+(deoCalc.complete?'':' · parcial')+'</strong></div><div class="lab-field"><label>Preço sugerido ('+markup+'% sobre custo)</label><strong>'+money(deoTotal*(1+markup/100))+(deoCalc.complete?'':' · estimativa parcial')+'</strong></div></div><div class="lab-field" style="margin-top:10px"><label>Densidade da Vitamina E (g/mL), se confirmada na ficha técnica</label><input type="number" min="0.0001" step="0.0001" value="'+safe(settings.vitaminEDensity||"")+'" data-vitamin-e-density placeholder="Informe somente após confirmar"><small class="lab-muted">A fórmula usa 0,50 mL, mas o estoque está cadastrado em gramas. Sem densidade validada, esse ingrediente fica pendente e o preço não é apresentado como definitivo.</small></div></div></details>';
 const balm=getProduct(payload,"balm-limpeza");
 const balmFormula=getFormula("FORM-BALM-MAKEUP-20261220-001"),balmCalc=calculateFormula(balmFormula,settings,balm);
 const balmPack=unitPurchaseCost(balm,"pote de vidro âmbar 50 g com tampa dourada"),balmLidLabel=selectedLabelCost(settings,"balmLid"),balmFrontLabel=selectedLabelCost(settings,"balmFront");
 const balmLabelsTotal=balmLidLabel+balmFrontLabel;
 const balmTotal=balmCalc.total+balmPack+balmLabelsTotal;
 const balmHtml='<details class="lab-subaccordion"><summary><span>Fórmula unitária · Removedor de maquiagem 50 gramas</span><span class="lab-accordion-hint">Ver fórmula e custos</span></summary><div class="lab-subaccordion-content">'+renderFormulaCostBlock(balm,balmFormula,settings,"balm-limpeza")+'<div class="lab-field" style="margin:10px 0"><label>Densidade do óleo de amêndoas doces (g/mL)</label><input type="number" min="0.0001" step="0.0001" value="'+safe(settings.almondOilDensity||"")+'" data-almond-oil-density placeholder="Informe após confirmar na ficha técnica"><small class="lab-muted">'+(Number(settings.almondOilDensity)>0?("Conversão aplicada: 14,5 g ÷ "+Number(settings.almondOilDensity).toLocaleString("pt-BR")+" g/mL = "+(14.5/Number(settings.almondOilDensity)).toLocaleString("pt-BR",{maximumFractionDigits:3})+" mL. Custo calculado conforme a compra cadastrada no estoque."):"Necessária para converter os 14,5 g da fórmula ao estoque cadastrado em mL. Sem densidade validada, o custo consumido permanece pendente.")+'</small></div><div class="lab-form-grid"><div class="lab-field"><label>Pote de vidro âmbar 50 g com tampa dourada</label><strong>'+money(balmPack)+' por unidade</strong><small class="lab-muted">Compra: 10 unidades · R$ 76,32 · custo unitário: '+money(balmPack)+'</small></div><div class="lab-field"><label>Etiqueta superior da tampa</label><strong>'+money(balmLidLabel)+'</strong></div><div class="lab-field"><label>Etiqueta frontal</label><strong>'+money(balmFrontLabel)+'</strong></div><div class="lab-field"><label>Custo dos ingredientes</label><strong>'+money(balmCalc.total)+(balmCalc.complete?'':' · parcial')+'</strong></div><div class="lab-field"><label>Custo direto calculado</label><strong>'+money(balmTotal)+(balmCalc.complete?'':' · parcial')+'</strong></div><div class="lab-field"><label>Preço sugerido ('+markup+'% sobre custo)</label><strong>'+money(balmTotal*(1+markup/100))+(balmCalc.complete?'':' · estimativa parcial')+'</strong></div></div><p class="lab-muted">Fórmula anidra de 50 g: manteiga de karité, óleo de amêndoas doces e vitamina E. Não utiliza manteiga de cupuaçu, tapioca, hidrolato de camomila, absoluto de baunilha ou óleo essencial.</p></div></details>';
 const cards=products.map(p=>'<article class="lab-card lab-product-card" id="colecao-produto-'+safe(p.id)+'"><details class="lab-accordion" data-product-accordion><summary class="lab-accordion-summary"><span class="lab-accordion-title"><span aria-hidden="true" class="lab-product-icon">'+safe(p.icon)+'</span><span>'+safe(p.name)+'</span></span><span class="lab-accordion-meta"><span class="lab-chip">Subtotal de compras '+money(p.subtotal)+'</span><span class="lab-accordion-hint">Abrir produto</span></span></summary><div class="lab-accordion-content"><p class="lab-muted">Compras e materiais vinculados a este produto.</p>'+collectionTable(p.items||[])+'<form class="lab-form-grid" data-collection-note="'+safe(p.id)+'" style="margin-top:14px"><div class="lab-field full"><label>Anotações deste produto</label><textarea name="notes" maxlength="3000">'+safe(p.notes||"")+'</textarea></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">Salvar anotações</button></div></form>'+(p.id==="massagem"?'<div class="lab-detail"><h3>Fórmula e custo por apresentação</h3>'+oilHtml+''+labelSelect(settings,"oil30")+labelSelect(settings,"oil60")+labelSelect(settings,"oil100")+labelSelect(settings,"oilPremium")+secondaryPackagingBlock(payload,settings,"massagem")+'</div>':p.id==="manteiga"?'<div class="lab-detail"><h3>Fórmula e custo por unidade</h3>'+butterHtml+labelSelect(settings,"butter")+secondaryPackagingBlock(payload,settings,"butter")+'</div>':p.id==="balm-limpeza"?'<div class="lab-detail"><h3>Fórmula e custo por unidade</h3>'+balmHtml+labelSelect(settings,"balmLid","Etiqueta superior · tampa do pote")+labelSelect(settings,"balmFront","Etiqueta frontal")+'</div>':'<div class="lab-detail"><h3>Fórmula e custo por unidade</h3>'+deoHtml+labelSelect(settings,"deo")+secondaryPackagingBlock(payload,settings,"desodorante")+'</div>')+'</div></details></article>').join("");
 const eq=payload.shared?.equipment||{},labels=payload.shared?.labels||{};
 const equipmentItems=eq.items?.length?eq.items:[{id:"equipment-initial",name:eq.name||"Impressora",quantity:1,total:Number(eq.total)||0,purchase:"1 unidade"}];
 const equipmentTotal=equipmentItems.reduce((sum,item)=>sum+Number(item.total||0),0);
 const secondaryPackages=payload.shared.secondaryPackages||[];
 const secondaryPackageTotal=secondaryPackages.reduce((sum,item)=>sum+Number(item.total||0),0);
 const labelItems=labels.items||[],labelTotal=labelItems.reduce((sum,item)=>sum+Number(item.total||0),0);
 const labelUnits=labelItems.reduce((sum,item)=>sum+Number(item.quantity||0),0);
 host.innerHTML='<div class="lab-card"><h2>Precificação da coleção</h2><p class="lab-muted">O acréscimo padrão é de 400% sobre o custo (custo × 5). Altere abaixo para simular outra margem de acréscimo. Taxas, mão de obra e impostos não entram automaticamente.</p><div class="lab-field" style="max-width:240px"><label>Acréscimo sobre o custo (%)</label><input type="number" min="0" step="1" value="'+markup+'" data-collection-markup></div></div>'+cards+
 '<article class="lab-card"><div class="lab-diary-heading"><div><h2>⌁ Equipamentos compartilhados</h2><p class="lab-muted">Investimentos separados dos custos diretos dos produtos.</p></div><span class="lab-chip">'+money(equipmentTotal)+'</span></div>'+collectionTable(equipmentItems.map(item=>({...item,purchase:item.purchase||((Number(item.quantity)||1)+" unidades")})))+'<form class="lab-form-grid" data-add-equipment style="margin-top:14px"><div class="lab-field"><label>Nome do equipamento</label><input name="name" required maxlength="120" placeholder="Ex.: Impressora térmica"></div><div class="lab-field"><label>Quantidade de unidades</label><input name="quantity" type="number" min="1" step="1" value="1" required></div><div class="lab-field"><label>Custo total da compra (R$)</label><input name="total" type="number" min="0.01" step="0.01" required></div><div class="lab-field"><label>Custo por unidade</label><output data-equipment-unit-cost>—</output></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">+ Adicionar equipamento</button></div></form><form class="lab-form-grid" data-collection-note="equipment" style="margin-top:14px"><div class="lab-field full"><label>Anotações dos equipamentos</label><textarea name="notes" maxlength="3000">'+safe(eq.notes||"")+'</textarea></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">Salvar anotações</button></div></form></article>'+
 '<article class="lab-card"><div class="lab-diary-heading"><div><h2>▧ Embalagens secundárias · papel</h2><p class="lab-muted">Cadastre cada modelo uma única vez. Depois, selecione-o nos produtos compatíveis; o custo por unidade entra automaticamente na precificação.</p></div><span class="lab-chip">'+money(secondaryPackageTotal)+'</span></div>'+collectionTable(secondaryPackages.map(item=>({...item,purchase:(Number(item.quantity)||1)+' unidades',unit_cost:money(Number(item.total||0)/Math.max(1,Number(item.quantity)||1))})))+'<form class="lab-form-grid" data-add-secondary-package style="margin-top:14px"><div class="lab-field"><label>Nome / identificação da embalagem</label><input name="name" required maxlength="120" placeholder="Ex.: Caixa de papel kraft"></div><div class="lab-field"><label>Quantidade comprada</label><input name="quantity" type="number" min="1" step="1" value="1" required></div><div class="lab-field"><label>Valor total da compra (R$)</label><input name="total" type="number" min="0.01" step="0.01" required></div><div class="lab-field"><label>Custo calculado por unidade</label><output data-secondary-package-unit-cost>—</output></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">+ Cadastrar embalagem</button></div></form></article>'+
 '<article class="lab-card"><div class="lab-diary-heading"><div><h2>▤ Etiquetas</h2><p class="lab-muted">Cadastre novos modelos; o custo unitário será calculado e a etiqueta aparecerá nos seletores de produtos e embalagens.</p></div><span class="lab-chip">'+money(labelTotal)+' · '+labelUnits+' unidades</span></div>'+collectionTable(labelItems)+'<form class="lab-form-grid" data-add-label style="margin-top:14px"><div class="lab-field"><label>Nome / identificação da etiqueta</label><input name="name" required maxlength="120" placeholder="Ex.: Dourada redonda 5 cm"></div><div class="lab-field"><label>Quantidade de unidades compradas</label><input name="quantity" type="number" min="1" step="1" value="1" required></div><div class="lab-field"><label>Custo total da compra (R$)</label><input name="total" type="number" min="0.01" step="0.01" required></div><div class="lab-field"><label>Custo por unidade</label><output data-label-unit-cost>—</output></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">+ Adicionar etiqueta</button></div></form><form class="lab-form-grid" data-collection-note="labels" style="margin-top:14px"><div class="lab-field full"><label>Anotações das etiquetas</label><textarea name="notes" maxlength="3000">'+safe(labels.notes||"")+'</textarea></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">Salvar anotações</button></div></form></article>'+
 '<article class="lab-card"><h2>Observações gerais da coleção</h2><form class="lab-form-grid" data-collection-note="general"><div class="lab-field full"><textarea name="notes" maxlength="3000">'+safe(payload.general_notes||"")+'</textarea></div><div class="lab-field full lab-actions"><button class="btn-p btn-p-dourado" type="submit">Salvar observações gerais</button></div></form></article>';
 const updateUnitPreview=(form,selector)=>{
  const quantity=Number(form.elements.quantity.value),total=Number(form.elements.total.value);
  const output=form.querySelector(selector);
  if(output)output.textContent=quantity>0&&total>=0?money(total/quantity):"—";
 };
 const addLabelForm=host.querySelector("[data-add-label]");
 if(addLabelForm){
  ["input","change"].forEach(type=>addLabelForm.addEventListener(type,()=>updateUnitPreview(addLabelForm,"[data-label-unit-cost]")));
  addLabelForm.addEventListener("submit",async event=>{
   event.preventDefault();const name=addLabelForm.elements.name.value.trim(),quantity=Number(addLabelForm.elements.quantity.value),total=Number(addLabelForm.elements.total.value);
   if(!name||!Number.isInteger(quantity)||quantity<1||!Number.isFinite(total)||total<=0)return show("Informe nome, quantidade válida e custo total maior que zero.","erro");
   const next=JSON.parse(JSON.stringify(collectionRecord.payload||COLLECTION_DEFAULT));next.shared=next.shared||{};next.shared.labels=next.shared.labels||{items:[]};next.shared.labels.items=next.shared.labels.items||[];
   next.shared.labels.items.push({id:"label-"+Date.now(),name,quantity,total,purchase:quantity+" unidades"});
   next.shared.labels.total=next.shared.labels.items.reduce((sum,item)=>sum+Number(item.total||0),0);
   const saved=await supabase.from("lab_collections").update({payload:next}).eq("id",collectionRecord.id).select("*").single();
   if(saved.error)return show("Não foi possível cadastrar a etiqueta: "+saved.error.message,"erro");
   collectionRecord=saved.data;renderCollection(saved.data.payload);show("Etiqueta cadastrada. Custo unitário: "+money(total/quantity)+".");
  });
 }
 const addEquipmentForm=host.querySelector("[data-add-equipment]");
 if(addEquipmentForm){
  ["input","change"].forEach(type=>addEquipmentForm.addEventListener(type,()=>updateUnitPreview(addEquipmentForm,"[data-equipment-unit-cost]")));
  addEquipmentForm.addEventListener("submit",async event=>{
   event.preventDefault();const name=addEquipmentForm.elements.name.value.trim(),quantity=Number(addEquipmentForm.elements.quantity.value),total=Number(addEquipmentForm.elements.total.value);
   if(!name||!Number.isInteger(quantity)||quantity<1||!Number.isFinite(total)||total<=0)return show("Informe nome, quantidade válida e custo total maior que zero.","erro");
   const next=JSON.parse(JSON.stringify(collectionRecord.payload||COLLECTION_DEFAULT));next.shared=next.shared||{};next.shared.equipment=next.shared.equipment||{items:[]};
   const shared=next.shared.equipment;
   if(!Array.isArray(shared.items)||!shared.items.length)shared.items=[{id:"equipment-initial",name:shared.name||"Impressora",quantity:1,total:Number(shared.total)||0,purchase:"1 unidade"}];
   shared.items.push({id:"equipment-"+Date.now(),name,quantity,total,purchase:quantity+" unidades"});
   shared.total=shared.items.reduce((sum,item)=>sum+Number(item.total||0),0);
   const saved=await supabase.from("lab_collections").update({payload:next}).eq("id",collectionRecord.id).select("*").single();
   if(saved.error)return show("Não foi possível cadastrar o equipamento: "+saved.error.message,"erro");
   collectionRecord=saved.data;renderCollection(saved.data.payload);show("Equipamento cadastrado. Custo por unidade: "+money(total/quantity)+".");
  });
 }
 host.querySelectorAll("[data-collection-note]").forEach(form=>form.addEventListener("submit",async event=>{
  event.preventDefault();const key=form.dataset.collectionNote,notes=form.elements.notes.value.trim();
  const next=JSON.parse(JSON.stringify(collectionRecord.payload||COLLECTION_DEFAULT));
  if(key==="general")next.general_notes=notes;else if(key==="equipment")next.shared.equipment.notes=notes;else if(key==="labels")next.shared.labels.notes=notes;else{const p=next.products.find(x=>x.id===key);if(p)p.notes=notes;}
  const saved=await supabase.from("lab_collections").update({payload:next}).eq("id",collectionRecord.id).select("*").single();
  if(saved.error){show("Não foi possível salvar as anotações: "+saved.error.message,"erro");return;}
  collectionRecord=saved.data;renderCollection(saved.data.payload);show("Anotações salvas na Coleção.");
 }));
 const persistSettings=async patch=>{
  const next=JSON.parse(JSON.stringify(collectionRecord.payload||COLLECTION_DEFAULT));
  next.costing_settings={...(next.costing_settings||{markup:400,labels:{},includeMassagePaper:false}),...patch};
  const saved=await supabase.from("lab_collections").update({payload:next}).eq("id",collectionRecord.id).select("*").single();
  if(saved.error){show("Não foi possível salvar a configuração de custos: "+saved.error.message,"erro");return;}
  collectionRecord=saved.data;renderCollection(saved.data.payload);show("Configuração de custos salva.");
 };
 host.querySelector("[data-collection-markup]")?.addEventListener("change",e=>persistSettings({markup:Math.max(0,Number(e.target.value)||0)}));
 host.querySelector("[data-vitamin-e-density]")?.addEventListener("change",e=>persistSettings({vitaminEDensity:e.target.value?Number(e.target.value):""}));
 host.querySelector("[data-almond-oil-density]")?.addEventListener("change",e=>persistSettings({almondOilDensity:e.target.value?Number(e.target.value):""}));
 host.querySelector("[data-massage-paper]")?.addEventListener("change",e=>persistSettings({includeMassagePaper:e.target.checked}));
 host.querySelectorAll("[data-cost-label]").forEach(el=>el.addEventListener("change",e=>{
  const labels={...(collectionRecord.payload?.costing_settings?.labels||{}),[e.target.dataset.costLabel]:e.target.value};
  persistSettings({labels});
 }));
 host.querySelectorAll("[data-secondary-label]").forEach(el=>el.addEventListener("change",e=>{
  const key=e.target.dataset.secondaryLabel,side=e.target.dataset.side;
  const secondaryLabels={...(collectionRecord.payload?.costing_settings?.secondaryLabels||{})};
  secondaryLabels[key]={...(secondaryLabels[key]||{}),[side]:e.target.value};
  persistSettings({secondaryLabels});
 }));
 host.querySelectorAll("[data-secondary-package]").forEach(el=>el.addEventListener("change",e=>{
  const key=e.target.dataset.secondaryPackage;
  const secondaryPackages={...(collectionRecord.payload?.costing_settings?.secondaryPackages||{}),[key]:e.target.value};
  persistSettings({secondaryPackages});
 }));
 const addSecondaryPackageForm=host.querySelector("[data-add-secondary-package]");
 if(addSecondaryPackageForm){
  ["input","change"].forEach(type=>addSecondaryPackageForm.addEventListener(type,()=>updateUnitPreview(addSecondaryPackageForm,"[data-secondary-package-unit-cost]")));
  addSecondaryPackageForm.addEventListener("submit",async event=>{
   event.preventDefault();const name=addSecondaryPackageForm.elements.name.value.trim(),quantity=Number(addSecondaryPackageForm.elements.quantity.value),total=Number(addSecondaryPackageForm.elements.total.value);
   if(!name||!Number.isInteger(quantity)||quantity<1||!Number.isFinite(total)||total<=0)return show("Informe nome, quantidade válida e valor total maior que zero.","erro");
   const next=JSON.parse(JSON.stringify(collectionRecord.payload||COLLECTION_DEFAULT));next.shared=next.shared||{};next.shared.secondaryPackages=next.shared.secondaryPackages||[];
   next.shared.secondaryPackages.push({id:"paper-"+Date.now(),name,quantity,total});
   const saved=await supabase.from("lab_collections").update({payload:next}).eq("id",collectionRecord.id).select("*").single();
   if(saved.error)return show("Não foi possível cadastrar a embalagem: "+saved.error.message,"erro");
   collectionRecord=saved.data;renderCollection(saved.data.payload);show("Embalagem cadastrada. Custo unitário: "+money(total/quantity)+".");
  });
 }
}

const ACCOUNTING_COLLECTION_ID="486d3e8c-e0ec-4f33-86bf-551cd786e5d8";
const ACCOUNTING_PRODUCT_SLUGS={
 "aromatizante-flor-pitanga":"aromatizante-de-ambiente-flor-de-pitanga",
 "aromatizante-iris-negra":"aromatizante-de-ambiente-iris-negra",
 "aromatizante-magnolia":"aromatizante-de-ambiente-magnolia",
 "balm-limpeza":"balm-de-limpeza-facial",
 "desodorante":"desodorante-natural-lavanda-baunilha-36239",
 "manteiga":"manteiga-corporal-de-cupuacu-laranja",
 "oil30":"oleo-de-massagem-30ml",
 "oil60":"oleo-de-massagem-60ml",
 "oil100":"oleo-de-massagem-100ml",
 "oilPremium":"lavanda-linha-premium-100-ml",
 "oleo-facial-5ml":"oleo-de-massagem-facial-5ml-lavanda",
 "oleo-facial-10ml":"oleo-de-massagem-facial-10ml-lavanda",
 "vela-baunilha":"vela-aromatica-de-baunilha"
};
let accountingYear="2027";
let accountingRealtime=null;
const accountingMoney=value=>value===null||value===undefined||!Number.isFinite(Number(value))?"—":Number(value).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
function accountingVariantFor(row,product){
 const variants=(product?.catalog_product_variants||[]).filter(v=>v.active!==false);
 const digits=String(row.product||"").match(/(\d+)\s*(ml|g)\b/i);
 if(!digits)return variants.length===1?variants[0]:null;
 const amount=digits[1];
 return variants.find(v=>String(v.label||"").replace(/\D/g,"")===amount)||null;
}
function renderAccounting(payload,products){
 const host=$("[data-accounting-content]"),status=$("[data-accounting-status]");
 if(!host)return;
 const rawAccounting=payload?.accounting;const accounting=typeof rawAccounting==="string"?JSON.parse(rawAccounting):(rawAccounting||{});const yearData=accounting.years?.[accountingYear]||{};
 const rows=Array.isArray(yearData.products)?yearData.products:[];
 if(accountingYear==="2028"||rows.length===0){
  host.innerHTML='<div class="lab-empty">A Coleção 2028 está reservada para os próximos produtos. Nenhum produto ou custo foi cadastrado neste ano.</div>';
  status.textContent="Coleção vazia";return;
 }
 const bySlug=new Map((products||[]).map(p=>[p.slug,p]));
 const rendered=rows.map(row=>{
  const slug=ACCOUNTING_PRODUCT_SLUGS[row.product_id],product=slug?bySlug.get(slug):null;
  const variant=accountingVariantFor(row,product);
  const cost=row.unit_cost===null||row.unit_cost===undefined?null:Number(row.unit_cost);
  const price=variant&&variant.price!==null&&variant.price!==undefined?Number(variant.price):null;
  const validCost=cost!==null&&Number.isFinite(cost),validPrice=price!==null&&Number.isFinite(price);
  const profit=validCost&&validPrice?price-cost:null;
  const margin=profit!==null&&price>0?(profit/price)*100:null;
  const issue=!product?"Produto não localizado no Showroom":!variant?"Apresentação não localizada no Showroom":!validPrice?"Preço não cadastrado":!validCost?"Custo não cadastrado":"";
  return {row,cost:validCost?cost:null,price:validPrice?price:null,profit,margin,issue};
 });
 const linked=rendered.filter(x=>!x.issue).length;
 status.textContent=linked+" de "+rows.length+" vinculados";
 host.innerHTML='<div class="lab-table-wrap"><table class="lab-table lab-accounting-table"><thead><tr><th>Produto</th><th>Custo de produção unitário</th><th>Valor de venda</th><th>Lucro bruto unitário</th><th>Margem de lucro sobre a venda</th></tr></thead><tbody>'+rendered.map(item=>'<tr><td><strong>'+safe(item.row.product||"Produto sem nome")+'</strong>'+(item.issue?'<div class="lab-accounting-missing">'+safe(item.issue)+'</div>':'')+'</td><td>'+accountingMoney(item.cost)+'</td><td>'+accountingMoney(item.price)+'</td><td class="'+(item.profit!==null&&item.profit>=0?"lab-accounting-profit":"")+'">'+accountingMoney(item.profit)+'</td><td>'+(item.margin===null?"—":item.margin.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})+"%")+'</td></tr>').join("")+'</tbody></table></div><p class="lab-accounting-footnote">Os custos vêm dos registros existentes da coleção. Os preços são lidos em tempo real das variantes ativas do Showroom. '+(rendered.some(x=>x.issue)?"Itens com vínculo ausente são identificados na própria linha; nenhum preço foi presumido.":"")+'</p>';
}
async function loadAccounting(){
 const host=$("[data-accounting-content]"),status=$("[data-accounting-status]");
 if(!host)return;
 host.innerHTML='<div class="lab-empty">Consultando custos e preços do Showroom…</div>';
 if(status)status.textContent="Carregando…";
 try{
  const [collectionRes,productsRes]=await Promise.all([
   supabase.from("lab_collections").select("payload").eq("id",ACCOUNTING_COLLECTION_ID).maybeSingle(),
   supabase.from("catalog_products").select("id,name,slug,catalog_product_variants(id,label,price,active)")
  ]);
  if(collectionRes.error)throw collectionRes.error;
  if(productsRes.error)throw productsRes.error;
  if(!collectionRes.data)throw new Error("Registro da coleção não encontrado.");
  renderAccounting(collectionRes.data.payload,productsRes.data||[]);
 }catch(error){
  console.error("Contabilidade geral:",error);
  host.innerHTML='<div class="lab-empty">Não foi possível carregar a contabilidade. '+safe(error?.message||String(error))+'</div>';
  if(status)status.textContent="Erro de integração";
 }
}
function setupAccounting(){
 document.querySelectorAll("[data-accounting-year]").forEach(button=>button.addEventListener("click",()=>{
  accountingYear=button.dataset.accountingYear;
  document.querySelectorAll("[data-accounting-year]").forEach(tab=>{const active=tab===button;tab.classList.toggle("active",active);tab.setAttribute("aria-pressed",String(active));});
  loadAccounting();
 }));
 if(!accountingRealtime&&supabase.channel){
  accountingRealtime=supabase.channel("lab-accounting-showroom-sync").on("postgres_changes",{event:"*",schema:"public",table:"catalog_product_variants"},()=>loadAccounting()).subscribe();
 }
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&document.querySelector("#painel-colecao.active"))loadAccounting();});
}
setupAccounting();

async function loadCollection(){
 const host=$("[data-collection-content]");if(!host)return;
 const {data,error}=await supabase.from("lab_collections").select("*").eq("collection_code",COLLECTION_CODE).maybeSingle();if(error)throw error;
 if(data){collectionRecord=data;}else{
  const inserted=await supabase.from("lab_collections").insert({collection_code:COLLECTION_CODE,name:"Coleção — Linha Botânica",description:"Registro de custos e compras dos três produtos, equipamento e etiquetas.",payload:COLLECTION_DEFAULT,created_by:contexto.session.user.id}).select("*").single();
  if(inserted.error)throw inserted.error;collectionRecord=inserted.data;
 }
 const [formulasRes,materialsRes]=await Promise.all([
  supabase.from("lab_formulations").select("*").in("code",["FORM-DES-LAV-BAUN-20261210","FORM-MUNCL-20261207","FORM-BALM-MAKEUP-20261220-001","FORM-LAV-030","FORM-LAV-060","FORM-LAV-100"]),
  supabase.from("lab_raw_materials").select("id,name,stock_unit,purchase_price,purchase_pack_quantity").eq("active",true)
 ]);
 if(formulasRes.error)throw formulasRes.error;if(materialsRes.error)throw materialsRes.error;
 collectionFormulas=formulasRes.data||[];collectionMaterials=materialsRes.data||[];
 const ids=collectionFormulas.map(x=>x.id);
 if(ids.length){
  const ingredientsRes=await supabase.from("lab_formulation_ingredients").select("*").in("formulation_id",ids).order("sort_order");
  if(ingredientsRes.error)throw ingredientsRes.error;collectionIngredients=ingredientsRes.data||[];
 }
 renderCollection(collectionRecord.payload||COLLECTION_DEFAULT);
 await loadAccounting();
}

async function runStartupTask(label, task) {
  let timeoutId;
  try {
    // Nenhuma consulta individual pode manter todo o laboratório preso
    // indefinidamente em "Carregando…".
    await Promise.race([
      Promise.resolve().then(task),
      new Promise((_, reject) => {
        timeoutId = window.setTimeout(
          () => reject(new Error("A consulta excedeu 20 segundos. Verifique a conexão com o banco.")),
          20000
        );
      })
    ]);
    return true;
  } catch (error) {
    console.error("Laboratório Digital — " + label + ":", error);
    show("Não foi possível carregar " + label + ": " + (error?.message || error), "erro");
    return false;
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId);
  }
}

async function init() {
  // Inicia todas as áreas juntas. Uma consulta lenta ou travada não impede
  // as demais seções de buscar e exibir seus próprios dados.
  const tasks = [
    ["matérias-primas e lotes", loadMaterials],
    ["equipamentos", loadEquipment],
    ["coleção", loadCollection],
    ["movimentações de estoque", loadStockMovements],
    ["experimentos", loadExperiments],
    ["dashboard", loadDashboard],
    ["histórico", loadAudit],
    ["biblioteca, formulações e análises", () =>
      initLaboratorioPesquisa({ supabase, userId: contexto.session.user.id, show })]
  ];
  await Promise.all(tasks.map(([label, task]) => runStartupTask(label, task)));
}
init();
