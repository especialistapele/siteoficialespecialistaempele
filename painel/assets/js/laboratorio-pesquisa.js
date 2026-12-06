const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateBR = v => v ? new Date(v+"T12:00:00").toLocaleDateString("pt-BR") : "—";
const expiryText = lot => lot.expiry_indefinite ? "Prazo indeterminado" : lot.expires_at ? dateBR(lot.expires_at) : "Não informada";
const numberBR = v => v == null || v === "" ? "—" : Number(v).toLocaleString("pt-BR",{maximumFractionDigits:4});
const opts = (rows, label) => '<option value="">Selecione…</option>' + rows.map(x=>'<option value="'+esc(x.id)+'">'+esc(label(x))+'</option>').join("");
const formData = form => Object.fromEntries(new FormData(form).entries());
const val = (form, name) => String(form.elements[name]?.value ?? "").trim();
const notify = (show, msg, type) => show(msg, type || "sucesso");

export async function initLaboratorioPesquisa({supabase,userId,show}) {
  const state={materials:[],experiments:[],references:[],lots:[],formulations:[],studies:[],quality:[]};
  const reloadMaterials=async()=>{const r=await supabase.from("lab_raw_materials").select("id,name,botanical_name").eq("active",true).order("name");if(r.error)throw r.error;state.materials=r.data||[];$("#lot-material").innerHTML=opts(state.materials,x=>x.name);};
  const reloadExperiments=async()=>{const r=await supabase.from("lab_experiments").select("id,code,title").order("created_at",{ascending:false});if(r.error)throw r.error;state.experiments=r.data||[];$("#ref-experiment").innerHTML=opts(state.experiments,x=>x.code+" — "+x.title);$("#lot-experiment").innerHTML=opts(state.experiments,x=>x.code+" — "+x.title);$("#calc-experiment").innerHTML=opts(state.experiments,x=>x.code+" — "+x.title);};
  const reloadReferences=async()=>{const r=await supabase.from("lab_references").select("*").order("created_at",{ascending:false});if(r.error)throw r.error;state.references=r.data||[];renderReferences();$("#ref-link").innerHTML=opts(state.references,x=>x.title);};
  function renderReferences(){
    const term=($("#reference-search").value||"").toLocaleLowerCase("pt-BR");
    const rows=state.references.filter(x=>[x.title,x.authors,x.publication,x.doi,(x.keywords||[]).join(" ")].join(" ").toLocaleLowerCase("pt-BR").includes(term));
    $("[data-references]").innerHTML=rows.length?rows.map(x=>'<tr><td><strong>'+esc(x.title)+'</strong><div class="lab-muted">'+esc(x.authors||"")+'</div></td><td>'+esc(x.source_type)+'</td><td>'+esc(x.publication||"")+' '+esc(x.publication_year||"")+'</td><td>'+(x.doi?'<a target="_blank" rel="noopener" href="https://doi.org/'+encodeURIComponent(x.doi)+'">DOI</a>':x.url?'<a target="_blank" rel="noopener" href="'+esc(x.url)+'">Abrir</a>':"—")+'</td></tr>').join(""):'<tr><td colspan="4" class="lab-empty">Nenhuma referência cadastrada.</td></tr>';
  }
  $("#reference-search").addEventListener("input",renderReferences);
  $("#form-reference").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;
    const keywords=val(f,"keywords").split(",").map(x=>x.trim()).filter(Boolean);
    const {error}=await supabase.from("lab_references").insert({source_type:val(f,"source_type"),title:val(f,"title"),authors:val(f,"authors")||null,publication:val(f,"publication")||null,publication_year:val(f,"publication_year")?Number(val(f,"publication_year")):null,doi:val(f,"doi")||null,url:val(f,"url")||null,abstract:val(f,"abstract")||null,keywords,notes:val(f,"notes")||null,created_by:userId});
    if(error)return notify(show,"Não foi possível salvar a referência: "+error.message,"erro");
    f.reset();await reloadReferences();notify(show,"Referência bibliográfica adicionada à biblioteca.");
  });
  $("#form-reference-link").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;
    const {error}=await supabase.from("lab_experiment_references").insert({experiment_id:val(f,"experiment_id"),reference_id:val(f,"reference_id"),relation_note:val(f,"relation_note")||null,created_by:userId});
    if(error)return notify(show,"Não foi possível vincular a referência: "+error.message,"erro");
    f.reset();notify(show,"Referência vinculada ao experimento.");
  });

  const reloadLots=async()=>{
    const r=await supabase.from("lab_material_lots").select("*,lab_raw_materials(name)").order("created_at",{ascending:false});
    if(r.error)throw r.error;state.lots=r.data||[];
    $("#lot-link").innerHTML=opts(state.lots,x=>(x.lot_code+" — "+(x.lab_raw_materials?.name||"Matéria-prima")));
    renderLots();
  };
  document.addEventListener("lab:lots-refresh",reloadLots);
  function renderLots(){
    $("[data-lots]").innerHTML=state.lots.length?state.lots.map(x=>'<tr><td><strong>'+esc(x.lot_code)+'</strong><div class="lab-muted">'+esc(x.lab_raw_materials?.name||"")+'</div></td><td>'+esc(x.supplier||"—")+'</td><td>'+dateBR(x.received_at)+'</td><td>'+expiryText(x)+(x.source_material_record?'<div class="lab-muted">Vinculado à biblioteca</div>':'')+'</td><td>'+numberBR(x.quantity_available)+' '+esc(x.unit)+'</td><td><span class="lab-chip">'+esc(x.status)+'</span></td><td><button type="button" data-lot-status="'+esc(x.id)+'">Alterar status</button></td></tr>').join(""):'<tr><td colspan="7" class="lab-empty">Nenhum lote cadastrado.</td></tr>';
  }
  $("#lot-expiry-type").addEventListener("change",()=>{$("#lot-expires-at").disabled=$("#lot-expiry-type").value!=="date";if($("#lot-expiry-type").value!=="date")$("#lot-expires-at").value="";});
  $("#form-lot").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;
    const qty=val(f,"quantity");
    const payload={raw_material_id:val(f,"raw_material_id"),lot_code:val(f,"lot_code"),supplier:val(f,"supplier")||null,received_at:val(f,"received_at")||null,harvested_at:val(f,"harvested_at")||null,expires_at:val(f,"expiry_type")==="date"?(val(f,"expires_at")||null):null,expiry_indefinite:val(f,"expiry_type")==="indefinite",quantity_received:qty?Number(qty):null,quantity_available:qty?Number(qty):null,unit:val(f,"unit"),storage_conditions:val(f,"storage_conditions")||null,notes:val(f,"notes")||null,created_by:userId};
    const {error}=await supabase.from("lab_material_lots").insert(payload);
    if(error)return notify(show,"Não foi possível cadastrar o lote: "+error.message,"erro");
    f.reset();await reloadLots();notify(show,"Lote cadastrado e disponível para rastreabilidade.");
  });
  $("[data-lots]").addEventListener("click",async ev=>{
    const b=ev.target.closest("[data-lot-status]");if(!b)return;
    const lot=state.lots.find(x=>x.id===b.dataset.lotStatus);if(!lot)return;
    const states=["available","quarantined","depleted","expired","discarded"];
    const next=states[(states.indexOf(lot.status)+1)%states.length];
    const {error}=await supabase.from("lab_material_lots").update({status:next}).eq("id",lot.id);
    if(error)return notify(show,"Falha ao atualizar lote: "+error.message,"erro");
    await reloadLots();notify(show,"Status do lote alterado para "+next+".");
  });
  $("#form-lot-use").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;const lot=state.lots.find(x=>x.id===val(f,"lot_id"));
    if(!lot)return notify(show,"Selecione um lote.","erro");
    if(val(f,"unit")!==lot.unit)return notify(show,"A unidade informada precisa ser igual à unidade do saldo do lote ("+lot.unit+").","erro");
    const qty=Number(val(f,"quantity_used"));
    if(lot.quantity_available!=null&&qty>Number(lot.quantity_available))return notify(show,"A quantidade informada supera o saldo disponível do lote.","erro");
    const {error}=await supabase.from("lab_experiment_lots").insert({experiment_id:val(f,"experiment_id"),lot_id:lot.id,quantity_used:qty,unit:val(f,"unit"),lot_code_snapshot:lot.lot_code,material_name_snapshot:lot.lab_raw_materials?.name||"Matéria-prima",notes:val(f,"notes")||null,created_by:userId});
    if(error)return notify(show,"Não foi possível vincular o lote: "+error.message,"erro");
    if(lot.quantity_available!=null){const upd=await supabase.from("lab_material_lots").update({quantity_available:Math.max(0,Number(lot.quantity_available)-qty),status:Math.max(0,Number(lot.quantity_available)-qty)===0?"depleted":lot.status}).eq("id",lot.id);if(upd.error)return notify(show,"Uso registrado, mas não foi possível atualizar o saldo: "+upd.error.message,"erro");}
    f.reset();await reloadLots();notify(show,"Lote vinculado ao experimento e saldo atualizado.");
  });

  const reloadFormulations=async()=>{
    const r=await supabase.from("lab_formulations").select("*").order("code").order("version",{ascending:false});
    if(r.error)throw r.error;state.formulations=r.data||[];
    $("#stability-formulation").innerHTML=opts(state.formulations,x=>x.code+" v"+x.version+" — "+x.name);
    renderFormulations();
  };
  function renderFormulations(){
    $("[data-formulations]").innerHTML=state.formulations.length?state.formulations.map(x=>'<tr><td><strong>'+esc(x.code)+'</strong></td><td>'+esc(x.name)+'</td><td>v'+x.version+'</td><td>'+esc(x.formulation_type||"—")+'</td><td><span class="lab-chip">'+esc(x.status)+'</span></td><td><button type="button" data-formula-open="'+esc(x.id)+'">Abrir fórmula</button> <button type="button" data-formula-pdf="'+esc(x.id)+'">PDF</button> <button type="button" data-formula-version="'+esc(x.id)+'">Criar nova versão</button> <button type="button" data-formula-delete="'+esc(x.id)+'" class="btn-p btn-p-perigo">Excluir</button></td></tr>').join(""):'<tr><td colspan="6" class="lab-empty">Nenhuma formulação cadastrada.</td></tr>';
    const list=$("[data-formulations]");
    if(!list.closest(".lab-card").querySelector("[data-formula-viewer]"))list.closest(".lab-card").insertAdjacentHTML("beforeend",'<section data-formula-viewer class="lab-detail" hidden aria-live="polite" style="margin-top:18px"><div class="lab-actions" style="justify-content:space-between;align-items:center"><h3 data-formula-viewer-title style="margin:0">Detalhes da fórmula</h3><button type="button" data-formula-close>Fechar</button></div><div data-formula-viewer-content></div></section>');
  }
  async function openFormulation(id){
    const f=state.formulations.find(x=>x.id===id);if(!f)return;
    const viewer=$("[data-formula-viewer]");const content=$("[data-formula-viewer-content]",viewer);
    viewer.hidden=false;content.innerHTML='<p class="lab-muted">Carregando composição…</p>';
    viewer.scrollIntoView({behavior:"smooth",block:"nearest"});
    const {data,error}=await supabase.from("lab_formulation_ingredients").select("*").eq("formulation_id",id).order("sort_order");
    if(error){content.innerHTML='<p class="lab-empty">Não foi possível carregar a composição: '+esc(error.message)+'</p>';return;}
    const statusLabels={draft:"Rascunho",active:"Ativa",approved:"Aprovada",archived:"Arquivada"};
    const rows=(data||[]).map((item,index)=>{
      const amount=item.quantity==null?"—":numberBR(item.quantity)+" "+esc(item.unit||"");
      const percentage=item.percentage==null||Number(item.percentage)===0?"—":numberBR(item.percentage)+"%";
      return '<tr><td>'+(index+1)+'</td><td><strong>'+esc(item.ingredient_name_snapshot)+'</strong></td><td>'+amount+'</td><td>'+percentage+'</td><td>'+esc(item.phase||"—")+'</td><td>'+esc(item.function||"—")+'</td></tr>';
    }).join("");
    $("[data-formula-viewer-title]",viewer).textContent=f.code+" · "+f.name+" · v"+f.version;
    content.innerHTML='<div class="lab-grid"><div class="lab-stat"><small>Tipo</small><strong>'+esc(f.formulation_type||"—")+'</strong></div><div class="lab-stat"><small>Lote-alvo</small><strong>'+esc(f.target_batch_quantity==null?"—":numberBR(f.target_batch_quantity)+" "+(f.target_batch_unit||""))+'</strong></div><div class="lab-stat"><small>Situação</small><strong>'+esc(statusLabels[f.status]||f.status||"—")+'</strong></div></div>'+
      '<p><strong>Objetivo:</strong> '+esc(f.objective||"Não informado")+'</p>'+
      '<h4>Composição cadastrada</h4><div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>#</th><th>Ingrediente</th><th>Quantidade</th><th>Percentual</th><th>Fase</th><th>Função</th></tr></thead><tbody>'+(rows||'<tr><td colspan="6" class="lab-empty">Nenhum ingrediente cadastrado.</td></tr>')+'</tbody></table></div>'+
      '<p><strong>Processo de fabricação:</strong><br>'+esc(f.process_description||"Não informado")+'</p>'+
      '<p><strong>Embalagem:</strong> '+esc(f.packaging||"Não informada")+'</p>'+
      '<p><strong>Notas:</strong> '+esc(f.notes||"Nenhuma")+'</p>'+
      '<p class="lab-muted">Visualização somente leitura. Abrir esta fórmula não cria experimento, não reserva e não movimenta estoque.</p>';
  }
  $("#form-formulation").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;const code=val(f,"code")||"FORM-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,5).toUpperCase();
    const lines=val(f,"ingredients").split("\n").map(x=>x.trim()).filter(Boolean).map((line,i)=>{const p=line.split("|").map(x=>x.trim());return {ingredient_name_snapshot:p[0]||"Ingrediente",percentage:Number(p[1]||0),phase:p[2]||null,function:p[3]||null,sort_order:i};});
    if(!lines.length)return notify(show,"Inclua ao menos um ingrediente no formato indicado.","erro");
    if(lines.some(x=>!Number.isFinite(x.percentage)||x.percentage<0||x.percentage>100))return notify(show,"Confira os percentuais dos ingredientes (0 a 100).","erro");
    const total=lines.reduce((s,x)=>s+x.percentage,0);
    if(Math.abs(total-100)>0.01&&!confirm("A soma da fórmula está em "+numberBR(total)+"%. Deseja salvar mesmo assim?"))return;
    const {data,error}=await supabase.from("lab_formulations").insert({code,name:val(f,"name"),objective:val(f,"objective")||null,formulation_type:val(f,"formulation_type")||null,target_batch_quantity:val(f,"batch_quantity")?Number(val(f,"batch_quantity")):null,target_batch_unit:val(f,"batch_unit"),process_description:val(f,"process_description")||null,packaging:val(f,"packaging")||null,notes:val(f,"notes")||null,created_by:userId}).select().single();
    if(error)return notify(show,"Não foi possível criar a formulação: "+error.message,"erro");
    const {error:ingError}=await supabase.from("lab_formulation_ingredients").insert(lines.map(x=>({...x,formulation_id:data.id,unit:"%",created_at:new Date().toISOString()})));
    if(ingError)return notify(show,"Formulação criada, mas houve falha ao salvar ingredientes: "+ingError.message,"erro");
    f.reset();await reloadFormulations();notify(show,"Formulação "+code+" v1 cadastrada.");
  });
  $("[data-formulations]").addEventListener("click",async ev=>{
    const open=ev.target.closest("[data-formula-open]");const close=ev.target.closest("[data-formula-close]");
    const pdf=ev.target.closest("[data-formula-pdf]");const clone=ev.target.closest("[data-formula-version]");
    const remove=ev.target.closest("[data-formula-delete]");
    if(open){await openFormulation(open.dataset.formulaOpen);return;}
    if(close){$("[data-formula-viewer]").hidden=true;return;}
    if(pdf){await pdfFormulation(pdf.dataset.formulaPdf);return;}
    if(remove){
      const target=state.formulations.find(x=>x.id===remove.dataset.formulaDelete);if(!target)return;
      if(!confirm('Excluir definitivamente a fórmula '+target.code+' v'+target.version+' — '+target.name+'? Os ingredientes e verificações de qualidade vinculados também serão excluídos. Esta ação não pode ser desfeita.'))return;
      const {count,error:checkError}=await supabase.from("lab_stability_studies").select("id",{count:"exact",head:true}).eq("formulation_id",target.id);
      if(checkError)return notify(show,"Não foi possível verificar vínculos de estabilidade: "+checkError.message,"erro");
      if(count>0)return notify(show,"Esta fórmula possui estudo(s) de estabilidade vinculado(s). Para preservar o histórico técnico, não é permitido excluí-la.","erro");
      const {error}=await supabase.from("lab_formulations").delete().eq("id",target.id);
      if(error)return notify(show,"Não foi possível excluir a fórmula: "+error.message,"erro");
      if(!$("[data-formula-viewer]").hidden&&$("[data-formula-viewer-title]").textContent.startsWith(target.code+" ·"))$("[data-formula-viewer]").hidden=true;
      await reloadFormulations();notify(show,"Fórmula excluída com sucesso.");
      return;
    }
    if(!clone)return;
    const source=state.formulations.find(x=>x.id===clone.dataset.formulaVersion);if(!source)return;
    const {data:ingredients,error:readError}=await supabase.from("lab_formulation_ingredients").select("*").eq("formulation_id",source.id).order("sort_order");
    if(readError)return notify(show,"Falha ao ler ingredientes: "+readError.message,"erro");
    const {data:newVersion,error}=await supabase.from("lab_formulations").insert({code:source.code,name:source.name,version:source.version+1,previous_version_id:source.id,objective:source.objective,formulation_type:source.formulation_type,target_batch_quantity:source.target_batch_quantity,target_batch_unit:source.target_batch_unit,process_description:source.process_description,packaging:source.packaging,status:"draft",notes:source.notes,created_by:userId}).select().single();
    if(error)return notify(show,"Não foi possível criar versão: "+error.message,"erro");
    if(ingredients?.length){const copy=ingredients.map(({id,created_at,...x})=>({...x,formulation_id:newVersion.id}));const ins=await supabase.from("lab_formulation_ingredients").insert(copy);if(ins.error)return notify(show,"Nova versão criada, mas os ingredientes não foram copiados: "+ins.error.message,"erro");}
    await reloadFormulations();notify(show,"Criada a versão "+newVersion.version+" em rascunho. A versão anterior foi preservada.");
  });

  const reloadStudies=async()=>{
    const r=await supabase.from("lab_stability_studies").select("*,lab_formulations(code,name,version)").order("created_at",{ascending:false});
    if(r.error)throw r.error;state.studies=r.data||[];renderStudies();
  };
  async function renderStudyPoints(studyId){
    const {data,error}=await supabase.from("lab_stability_points").select("*").eq("study_id",studyId).order("day_number");
    if(error)return notify(show,"Falha ao carregar pontos de estabilidade: "+error.message,"erro");
    const target=$('[data-stability-points="'+studyId+'"]');if(!target)return;
    target.innerHTML=(data||[]).map(p=>'<form class="lab-eval lab-form-grid" data-stability-point="'+esc(p.id)+'"><div><strong>D'+p.day_number+' · '+dateBR(p.due_date)+'</strong><div class="lab-muted">'+esc(p.status)+'</div></div><div class="lab-field"><label>pH</label><input name="ph" type="number" min="0" max="14" step="0.01" value="'+(p.ph??"")+'"></div><div class="lab-field"><label>Aparência</label><input name="appearance" value="'+esc(p.appearance||"")+'"></div><div class="lab-field"><label>Cor</label><input name="color" value="'+esc(p.color||"")+'"></div><div class="lab-field"><label>Odor</label><input name="odor" value="'+esc(p.odor||"")+'"></div><div class="lab-field"><label>Textura</label><input name="texture" value="'+esc(p.texture||"")+'"></div><div class="lab-field"><label>Viscosidade</label><input name="viscosity" type="number" step="0.01" value="'+(p.viscosity??"")+'"></div><div class="lab-field"><label>Densidade</label><input name="density" type="number" step="0.0001" value="'+(p.density??"")+'"></div><div class="lab-field full"><label>Observações</label><textarea name="notes">'+esc(p.notes||"")+'</textarea></div><div class="lab-field full"><button class="btn-p btn-p-dourado" type="submit">Salvar ponto D'+p.day_number+'</button></div></form>').join("")||'<p class="lab-empty">Sem pontos de avaliação.</p>';
    $$("[data-stability-point]",target).forEach(form=>form.addEventListener("submit",async ev=>{
      ev.preventDefault();const f=ev.currentTarget;const valNum=n=>val(f,n)===""?null:Number(val(f,n));
      const payload={ph:valNum("ph"),appearance:val(f,"appearance")||null,color:val(f,"color")||null,odor:val(f,"odor")||null,texture:val(f,"texture")||null,viscosity:valNum("viscosity"),density:valNum("density"),notes:val(f,"notes")||null,status:"completed",evaluated_at:new Date().toISOString(),created_by:userId};
      const {error}=await supabase.from("lab_stability_points").update(payload).eq("id",f.dataset.stabilityPoint);
      if(error)return notify(show,"Erro ao salvar ponto: "+error.message,"erro");
      await renderStudyPoints(studyId);await reloadStudies();notify(show,"Ponto de estabilidade salvo.");
    }));
  }
  function renderStudies(){
    $("[data-studies]").innerHTML=state.studies.length?state.studies.map(s=>'<div class="lab-detail"><strong>'+esc(s.batch_code)+' · '+esc(s.lab_formulations?.code||"")+' v'+esc(s.lab_formulations?.version||"")+' — '+esc(s.lab_formulations?.name||"")+'</strong><div class="lab-muted">'+esc(s.study_type)+' · Início '+dateBR(s.start_date)+' · '+esc(s.status)+'</div><p>'+esc(s.storage_condition||"Condição não informada")+'</p><div class="lab-actions"><button type="button" data-study-open="'+esc(s.id)+'">Avaliações programadas</button><button type="button" data-study-pdf="'+esc(s.id)+'">Relatório PDF</button></div><div data-stability-points="'+esc(s.id)+'"></div></div>').join(""):'<div class="lab-empty">Nenhum estudo de estabilidade cadastrado.</div>';
  }
  $("#form-stability").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;const days=val(f,"evaluation_days").split(",").map(x=>Number(x.trim())).filter(x=>Number.isInteger(x)&&x>=0);
    if(!days.length||!days.includes(0))return notify(show,"Informe os dias como 0, 7, 14, 30, 60, 90. Inclua D0 (linha de base).","erro");
    const unique=[...new Set(days)].sort((a,b)=>a-b);
    const {error}=await supabase.from("lab_stability_studies").insert({formulation_id:val(f,"formulation_id"),batch_code:val(f,"batch_code"),study_type:val(f,"study_type"),start_date:val(f,"start_date"),evaluation_days:unique,storage_condition:val(f,"storage_condition")||null,packaging:val(f,"packaging")||null,protocol:val(f,"protocol")||null,acceptance_criteria:val(f,"acceptance_criteria")||null,created_by:userId});
    if(error)return notify(show,"Não foi possível criar estudo: "+error.message,"erro");
    f.reset();await reloadStudies();notify(show,"Estudo criado. Os pontos de avaliação foram agendados automaticamente.");
  });
  $("[data-studies]").addEventListener("click",async ev=>{
    const open=ev.target.closest("[data-study-open]");const pdf=ev.target.closest("[data-study-pdf]");
    if(open)await renderStudyPoints(open.dataset.studyOpen);
    if(pdf)await pdfStudy(pdf.dataset.studyPdf);
  });

  const reloadQuality=async()=>{
    const r=await supabase.from("lab_quality_checks").select("*,lab_experiments(code,title),lab_formulations(code,name,version),lab_material_lots(lot_code)").order("created_at",{ascending:false}).limit(100);
    if(r.error)throw r.error;state.quality=r.data||[];
    $("[data-quality]").innerHTML=state.quality.length?state.quality.map(q=>'<tr><td>'+esc(q.check_type)+'</td><td>'+esc(q.parameter)+'</td><td>'+esc(q.lab_experiments?.code||q.lab_formulations?.code||q.lab_material_lots?.lot_code||"—")+'</td><td>'+esc(q.result_value||"—")+' '+esc(q.unit||"")+'</td><td><span class="lab-chip">'+esc(q.status)+'</span></td><td>'+dateBR(q.checked_at?.slice(0,10))+'</td></tr>').join(""):'<tr><td colspan="6" class="lab-empty">Nenhum controle de qualidade registrado.</td></tr>';
  };
  const fillQualityTarget=()=>{
    const kind=$("#quality-target-kind").value;
    const rows=kind==="experiment"?state.experiments:kind==="formulation"?state.formulations:state.lots;
    $("#quality-target").innerHTML=opts(rows,x=>kind==="experiment"?x.code+" — "+x.title:kind==="formulation"?x.code+" v"+x.version+" — "+x.name:x.lot_code);
  };
  $("#quality-target-kind").addEventListener("change",fillQualityTarget);
  $("#form-quality").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;const kind=val(f,"target_kind");
    const payload={experiment_id:kind==="experiment"?val(f,"target_id"):null,formulation_id:kind==="formulation"?val(f,"target_id"):null,lot_id:kind==="lot"?val(f,"target_id"):null,check_type:val(f,"check_type"),parameter:val(f,"parameter"),result_value:val(f,"result_value")||null,unit:val(f,"unit")||null,acceptance_criteria:val(f,"acceptance_criteria")||null,status:val(f,"status"),checked_at:new Date().toISOString(),notes:val(f,"notes")||null,created_by:userId};
    const {error}=await supabase.from("lab_quality_checks").insert(payload);
    if(error)return notify(show,"Não foi possível registrar controle: "+error.message,"erro");
    f.reset();fillQualityTarget();await reloadQuality();notify(show,"Controle de qualidade registrado.");
  });

  const exportCsv=(name,rows,columns)=>{
    if(!rows.length)return notify(show,"Não há dados para exportar.","erro");
    const csv=[columns.map(c=>c[0]).join(";"),...rows.map(r=>columns.map(c=>'"'+String(c[1](r)??"").replaceAll('"','""')+'"').join(";"))].join("\r\n");
    const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=name+".csv";a.click();URL.revokeObjectURL(url);
  };
  $$("[data-export]").forEach(b=>b.addEventListener("click",()=>{
    const type=b.dataset.export;
    if(type==="references")exportCsv("laboratorio-referencias",state.references,[["Tipo",x=>x.source_type],["Título",x=>x.title],["Autores",x=>x.authors],["Publicação",x=>x.publication],["Ano",x=>x.publication_year],["DOI",x=>x.doi],["URL",x=>x.url]]);
    if(type==="lots")exportCsv("laboratorio-lotes",state.lots,[["Lote",x=>x.lot_code],["Matéria-prima",x=>x.lab_raw_materials?.name],["Fornecedor",x=>x.supplier],["Recebido",x=>x.received_at],["Validade",x=>x.expires_at],["Saldo",x=>x.quantity_available],["Unidade",x=>x.unit],["Status",x=>x.status]]);
    if(type==="formulations")exportCsv("laboratorio-formulacoes",state.formulations,[["Código",x=>x.code],["Nome",x=>x.name],["Versão",x=>x.version],["Tipo",x=>x.formulation_type],["Status",x=>x.status]]);
    if(type==="quality")exportCsv("laboratorio-controles-qualidade",state.quality,[["Tipo",x=>x.check_type],["Parâmetro",x=>x.parameter],["Resultado",x=>x.result_value],["Unidade",x=>x.unit],["Status",x=>x.status],["Data",x=>x.checked_at]]);
  }));
  async function pdfDoc(title,lines,file){
    try{const mod=await import("https://cdn.jsdelivr.net/npm/jspdf@2.5.2/+esm");const doc=new mod.jsPDF();let y=18;
      const write=(txt,size=10)=>{doc.setFontSize(size);const chunks=doc.splitTextToSize(String(txt??"—"),175);if(y+chunks.length*6>280){doc.addPage();y=18;}doc.text(chunks,18,y);y+=chunks.length*6+2;};
      write("ESPECIALISTA EM PELE",16);write(title,13);for(const line of lines)write(line);doc.save(file);
    }catch(e){notify(show,"Falha ao gerar PDF: "+e.message,"erro");}
  }
  async function pdfFormulation(id){
    const f=state.formulations.find(x=>x.id===id);if(!f)return;
    const {data,error}=await supabase.from("lab_formulation_ingredients").select("*").eq("formulation_id",id).order("sort_order");
    if(error)return notify(show,"Falha ao ler composição: "+error.message,"erro");
    const lines=["Código: "+f.code+" · Versão: "+f.version,"Nome: "+f.name,"Objetivo: "+f.objective,"Tipo: "+f.formulation_type,"Lote-alvo: "+f.target_batch_quantity+" "+f.target_batch_unit,"Status: "+f.status,"Composição:" ,...(data||[]).map(x=>x.ingredient_name_snapshot+" — "+(x.quantity==null?"quantidade não informada":x.quantity+" "+(x.unit||""))+(x.percentage==null||Number(x.percentage)===0?"":" · "+x.percentage+"%")+" · "+(x.phase||"") +" · "+(x.function||"")),"Processo: "+f.process_description,"Embalagem: "+f.packaging,"Notas: "+f.notes];
    await pdfDoc("Ficha técnica de formulação",lines,f.code.toLowerCase()+"-v"+f.version+".pdf");
  }
  async function pdfStudy(id){
    const s=state.studies.find(x=>x.id===id);if(!s)return;
    const {data,error}=await supabase.from("lab_stability_points").select("*").eq("study_id",id).order("day_number");
    if(error)return notify(show,"Falha ao ler avaliações: "+error.message,"erro");
    const lines=["Lote: "+s.batch_code,"Formulação: "+(s.lab_formulations?.code||"")+" "+(s.lab_formulations?.name||""),"Tipo: "+s.study_type,"Início: "+s.start_date,"Condição: "+s.storage_condition,"Embalagem: "+s.packaging,"Critérios de aceitação: "+s.acceptance_criteria,...(data||[]).flatMap(p=>["D"+p.day_number+" · "+p.due_date+" · "+p.status,"Aparência: "+p.appearance+" · Cor: "+p.color+" · Odor: "+p.odor+" · Textura: "+p.texture,"pH: "+p.ph+" · Viscosidade: "+p.viscosity+" · Densidade: "+p.density,"Notas: "+p.notes]),"Conclusão: "+s.conclusion];
    await pdfDoc("Relatório de estabilidade",lines,"estabilidade-"+s.batch_code.toLowerCase()+".pdf");
  }

  // Calculadoras técnicas: resultados matemáticos rastreáveis, sem prescrever formulações.
  const pendingCalculations = new Map();
  const calculationLabels = {
    plant_solvent_ratio: "Relação planta : solvente",
    concentration_percent: "Concentração percentual (% m/m)",
    dilution: "Diluição",
    batch_scaling: "Escalonamento de fórmula",
    unit_conversion: "Conversão de unidades"
  };
  const fmt = value => Number(value).toLocaleString("pt-BR",{maximumFractionDigits:6});
  const saveButtons = type => $$('[data-save-calc="'+type+'"]');
  const setPending = (type, payload, output) => {
    pendingCalculations.set(type,payload);
    saveButtons(type).forEach(button=>button.disabled=false);
    output.dataset.ready="true";
  };
  const resetPending = type => {
    pendingCalculations.delete(type);
    saveButtons(type).forEach(button=>button.disabled=true);
  };
  const reloadCalculationHistory = async () => {
    const {data,error}=await supabase.from("lab_calculation_records")
      .select("id,calculation_type,title,inputs,result,notes,created_at,linked_experiment_id,lab_experiments(code,title)")
      .order("created_at",{ascending:false}).limit(100);
    if(error){$("[data-calculation-history]").innerHTML='<tr><td colspan="5" class="lab-empty">Não foi possível carregar o histórico: '+esc(error.message)+'</td></tr>';return;}
    state.calculations=data||[];
    $("[data-calculation-history]").innerHTML=state.calculations.length?state.calculations.map(row=>{
      const result=row.result||{};
      const summary=result.summary||JSON.stringify(result);
      const exp=row.lab_experiments?row.lab_experiments.code+" — "+row.lab_experiments.title:"—";
      return '<tr><td>'+dateBR(row.created_at.slice(0,10))+'</td><td><strong>'+esc(row.title)+'</strong><div class="lab-muted">'+esc(calculationLabels[row.calculation_type]||row.calculation_type)+'</div></td><td>'+esc(summary)+'</td><td>'+esc(exp)+'</td><td>'+esc(row.notes||"—")+'</td></tr>';
    }).join(""):'<tr><td colspan="5" class="lab-empty">Nenhum cálculo salvo ainda.</td></tr>';
  };
  async function persistCalculation(type){
    const pending=pendingCalculations.get(type);
    if(!pending)return notify(show,"Faça o cálculo antes de salvá-lo.","erro");
    const button=saveButtons(type)[0];if(button)button.disabled=true;
    const payload={
      calculation_type:type,
      title:pending.title,
      inputs:pending.inputs,
      result:pending.result,
      notes:$("#calc-notes").value.trim()||null,
      linked_experiment_id:$("#calc-experiment").value||null,
      created_by:userId
    };
    const {error}=await supabase.from("lab_calculation_records").insert(payload);
    if(error){if(button)button.disabled=false;return notify(show,"Não foi possível salvar o cálculo: "+error.message,"erro");}
    resetPending(type);$("#calc-notes").value="";
    await reloadCalculationHistory();
    notify(show,"Cálculo salvo no histórico técnico do laboratório.");
  }
  $$("[data-save-calc]").forEach(button=>button.addEventListener("click",()=>persistCalculation(button.dataset.saveCalc)));

  $("#ratio-calc").addEventListener("submit",ev=>{
    ev.preventDefault();const f=ev.currentTarget,m=Number(val(f,"plant_mass")),v=Number(val(f,"solvent_volume"));
    if(!(m>0&&v>0))return notify(show,"Informe massa vegetal e volume do solvente maiores que zero.","erro");
    const ratio=v/m,summary="1 g : "+fmt(ratio)+" mL";
    $("#ratio-result").textContent="Relação aproximada: "+summary+" (m/v).";
    setPending("plant_solvent_ratio",{title:"Relação planta : solvente",inputs:{plant_mass_g:m,solvent_volume_ml:v},result:{ratio_ml_per_g:ratio,summary}},$("#ratio-result"));
  });
  $("#concentration-calc").addEventListener("submit",ev=>{
    ev.preventDefault();const f=ev.currentTarget,a=Number(val(f,"active_mass")),t=Number(val(f,"total_mass"));
    if(!(a>=0&&t>0&&a<=t))return notify(show,"A massa do componente deve ser igual ou inferior à massa total da preparação.","erro");
    const pct=a/t*100,summary=fmt(pct)+"% m/m";
    $("#concentration-result").textContent="Concentração calculada: "+summary+".";
    setPending("concentration_percent",{title:"Concentração percentual (% m/m)",inputs:{component_mass_g:a,total_preparation_mass_g:t},result:{percentage:pct,summary}},$("#concentration-result"));
  });
  $("#dilution-calc").addEventListener("submit",ev=>{
    ev.preventDefault();const f=ev.currentTarget,c1=Number(val(f,"stock")),c2=Number(val(f,"target")),v2=Number(val(f,"final_volume"));
    if(!(c1>0&&c2>0&&v2>0&&c2<=c1))return notify(show,"Confira os valores: as concentrações devem ser positivas e a concentração-alvo não pode superar a inicial.","erro");
    const v1=c2*v2/c1,vehicle=v2-v1,summary="Usar "+fmt(v1)+" mL da solução inicial; completar até "+fmt(v2)+" mL";
    $("#dilution-result").textContent=summary+". Volume de veículo estimado: "+fmt(vehicle)+" mL. Completar até o volume final; a aditividade dos volumes não é garantida.";
    setPending("dilution",{title:"Cálculo de diluição",inputs:{initial_concentration_percent:c1,target_concentration_percent:c2,final_volume_ml:v2},result:{stock_volume_ml:v1,vehicle_volume_estimate_ml:vehicle,summary}},$("#dilution-result"));
  });
  $("#batch-calc").addEventListener("submit",ev=>{
    ev.preventDefault();const f=ev.currentTarget,total=Number(val(f,"batch_total"));
    const lines=val(f,"batch_percentages").split("\n").map(x=>x.trim()).filter(Boolean).map(line=>{
      const parts=line.split("|");return {name:parts[0]?.trim(),percentage:Number(parts[1])};
    });
    if(!(total>0)||!lines.length||lines.some(x=>!x.name||!Number.isFinite(x.percentage)||x.percentage<0||x.percentage>100))
      return notify(show,"Use uma linha por ingrediente no formato Nome | percentual, com valores entre 0 e 100.","erro");
    const sum=lines.reduce((acc,x)=>acc+x.percentage,0);
    const scaled=lines.map(x=>({...x,quantity_g:total*x.percentage/100}));
    const summary=scaled.map(x=>x.name+": "+fmt(x.quantity_g)+" g").join("; ");
    $("#batch-result").innerHTML='<p><strong>Soma dos percentuais:</strong> '+fmt(sum)+'%</p><div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>Ingrediente</th><th>%</th><th>Quantidade</th></tr></thead><tbody>'+scaled.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+fmt(x.percentage)+'%</td><td>'+fmt(x.quantity_g)+' g</td></tr>').join("")+'</tbody></table></div>'+(Math.abs(sum-100)>0.01?'<p class="lab-muted">Atenção: a soma não fecha 100%. As quantidades foram calculadas como informadas; revise antes de preparar.</p>':'<p class="lab-muted">Soma dos percentuais: 100%.</p>');
    setPending("batch_scaling",{title:"Escalonamento de fórmula",inputs:{batch_total_g:total,ingredients:lines},result:{percentage_sum:sum,ingredients:scaled,summary}},$("#batch-result"));
  });
  const unitFactors={mg:{group:"mass",factor:0.001},g:{group:"mass",factor:1},kg:{group:"mass",factor:1000},mL:{group:"volume",factor:1},L:{group:"volume",factor:1000}};
  $("#unit-calc").addEventListener("submit",ev=>{
    ev.preventDefault();const f=ev.currentTarget,value=Number(val(f,"value")),from=val(f,"from"),to=val(f,"to");
    if(!Number.isFinite(value)||value<0)return notify(show,"Informe um valor válido e não negativo.","erro");
    if(unitFactors[from].group!==unitFactors[to].group)return notify(show,"Não é possível converter massa em volume sem informar a densidade da substância.","erro");
    const converted=value*unitFactors[from].factor/unitFactors[to].factor,summary=fmt(value)+" "+from+" = "+fmt(converted)+" "+to;
    $("#unit-result").textContent=summary+".";
    setPending("unit_conversion",{title:"Conversão de unidades",inputs:{value,from_unit:from,to_unit:to},result:{converted_value:converted,summary}},$("#unit-result"));
  });
  $$("[data-export]").forEach(button=>{
    if(button.dataset.export!=="calculations")return;
    button.addEventListener("click",()=>{
      const rows=state.calculations||[];
      const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
      const csv=["Data;Tipo;Título;Entradas;Resultado;Observações",...rows.map(x=>[
        x.created_at,calculationLabels[x.calculation_type]||x.calculation_type,x.title,
        JSON.stringify(x.inputs),JSON.stringify(x.result),x.notes||""
      ].map(quote).join(";"))].join("\n");
      const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"});
      const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="historico-calculos-laboratorio.csv";a.click();URL.revokeObjectURL(url);
    });
  });

  await Promise.all([reloadMaterials(),reloadExperiments(),reloadReferences(),reloadLots(),reloadFormulations(),reloadStudies()]);
  fillQualityTarget();await reloadQuality();await reloadCalculationHistory();
}
