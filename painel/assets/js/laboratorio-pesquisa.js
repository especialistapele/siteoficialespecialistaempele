const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateBR = v => v ? new Date(v+"T12:00:00").toLocaleDateString("pt-BR") : "—";
const numberBR = v => v == null || v === "" ? "—" : Number(v).toLocaleString("pt-BR",{maximumFractionDigits:4});
const opts = (rows, label) => '<option value="">Selecione…</option>' + rows.map(x=>'<option value="'+esc(x.id)+'">'+esc(label(x))+'</option>').join("");
const formData = form => Object.fromEntries(new FormData(form).entries());
const val = (form, name) => String(form.elements[name]?.value ?? "").trim();
const notify = (show, msg, type) => show(msg, type || "sucesso");

export async function initLaboratorioPesquisa({supabase,userId,show}) {
  const state={materials:[],experiments:[],references:[],lots:[],formulations:[],studies:[],quality:[]};
  const reloadMaterials=async()=>{const r=await supabase.from("lab_raw_materials").select("id,name,botanical_name").eq("active",true).order("name");if(r.error)throw r.error;state.materials=r.data||[];$("#lot-material").innerHTML=opts(state.materials,x=>x.name);};
  const reloadExperiments=async()=>{const r=await supabase.from("lab_experiments").select("id,code,title").order("created_at",{ascending:false});if(r.error)throw r.error;state.experiments=r.data||[];$("#ref-experiment").innerHTML=opts(state.experiments,x=>x.code+" — "+x.title);$("#lot-experiment").innerHTML=opts(state.experiments,x=>x.code+" — "+x.title);};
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
  function renderLots(){
    $("[data-lots]").innerHTML=state.lots.length?state.lots.map(x=>'<tr><td><strong>'+esc(x.lot_code)+'</strong><div class="lab-muted">'+esc(x.lab_raw_materials?.name||"")+'</div></td><td>'+esc(x.supplier||"—")+'</td><td>'+dateBR(x.received_at)+'</td><td>'+dateBR(x.expires_at)+'</td><td>'+numberBR(x.quantity_available)+' '+esc(x.unit)+'</td><td><span class="lab-chip">'+esc(x.status)+'</span></td><td><button type="button" data-lot-status="'+esc(x.id)+'">Alterar status</button></td></tr>').join(""):'<tr><td colspan="7" class="lab-empty">Nenhum lote cadastrado.</td></tr>';
  }
  $("#form-lot").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;
    const qty=val(f,"quantity");
    const payload={raw_material_id:val(f,"raw_material_id"),lot_code:val(f,"lot_code"),supplier:val(f,"supplier")||null,received_at:val(f,"received_at")||null,harvested_at:val(f,"harvested_at")||null,expires_at:val(f,"expires_at")||null,quantity_received:qty?Number(qty):null,quantity_available:qty?Number(qty):null,unit:val(f,"unit"),storage_conditions:val(f,"storage_conditions")||null,notes:val(f,"notes")||null,created_by:userId};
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
    $("[data-formulations]").innerHTML=state.formulations.length?state.formulations.map(x=>'<tr><td><strong>'+esc(x.code)+'</strong></td><td>'+esc(x.name)+'</td><td>v'+x.version+'</td><td>'+esc(x.formulation_type||"—")+'</td><td><span class="lab-chip">'+esc(x.status)+'</span></td><td><button type="button" data-formula-pdf="'+esc(x.id)+'">PDF</button> <button type="button" data-formula-version="'+esc(x.id)+'">Criar nova versão</button></td></tr>').join(""):'<tr><td colspan="6" class="lab-empty">Nenhuma formulação cadastrada.</td></tr>';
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
    const pdf=ev.target.closest("[data-formula-pdf]");const clone=ev.target.closest("[data-formula-version]");
    if(pdf){await pdfFormulation(pdf.dataset.formulaPdf);return;}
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
    const lines=["Código: "+f.code+" · Versão: "+f.version,"Nome: "+f.name,"Objetivo: "+f.objective,"Tipo: "+f.formulation_type,"Lote-alvo: "+f.target_batch_quantity+" "+f.target_batch_unit,"Status: "+f.status,"Composição:" ,...(data||[]).map(x=>x.ingredient_name_snapshot+" — "+x.percentage+"% · "+(x.phase||"") +" · "+(x.function||"")),"Processo: "+f.process_description,"Embalagem: "+f.packaging,"Notas: "+f.notes];
    await pdfDoc("Ficha técnica de formulação",lines,f.code.toLowerCase()+"-v"+f.version+".pdf");
  }
  async function pdfStudy(id){
    const s=state.studies.find(x=>x.id===id);if(!s)return;
    const {data,error}=await supabase.from("lab_stability_points").select("*").eq("study_id",id).order("day_number");
    if(error)return notify(show,"Falha ao ler avaliações: "+error.message,"erro");
    const lines=["Lote: "+s.batch_code,"Formulação: "+(s.lab_formulations?.code||"")+" "+(s.lab_formulations?.name||""),"Tipo: "+s.study_type,"Início: "+s.start_date,"Condição: "+s.storage_condition,"Embalagem: "+s.packaging,"Critérios de aceitação: "+s.acceptance_criteria,...(data||[]).flatMap(p=>["D"+p.day_number+" · "+p.due_date+" · "+p.status,"Aparência: "+p.appearance+" · Cor: "+p.color+" · Odor: "+p.odor+" · Textura: "+p.texture,"pH: "+p.ph+" · Viscosidade: "+p.viscosity+" · Densidade: "+p.density,"Notas: "+p.notes]),"Conclusão: "+s.conclusion];
    await pdfDoc("Relatório de estabilidade",lines,"estabilidade-"+s.batch_code.toLowerCase()+".pdf");
  }

  // Calculadoras orientativas: registram cálculos locais, sem alterar fórmulas ou experimentos.
  $("#ratio-calc").addEventListener("submit",ev=>{ev.preventDefault();const f=ev.currentTarget;const m=Number(val(f,"plant_mass"));const v=Number(val(f,"solvent_volume"));if(!(m>0&&v>0))return notify(show,"Informe massa vegetal e volume do solvente maiores que zero.","erro");$("#ratio-result").textContent="Relação aproximada: 1 : "+numberBR(v/m)+" (massa em g / volume em mL).";});
  $("#dilution-calc").addEventListener("submit",ev=>{ev.preventDefault();const f=ev.currentTarget;const c1=Number(val(f,"stock"));const c2=Number(val(f,"target"));const v2=Number(val(f,"final_volume"));if(!(c1>0&&c2>0&&v2>0&&c2<=c1))return notify(show,"Confira as concentrações e o volume final. A concentração-alvo deve ser menor ou igual à inicial.","erro");const v1=c2*v2/c1;$("#dilution-result").textContent="Volume da solução concentrada: "+numberBR(v1)+" mL. Completar com veículo até "+numberBR(v2)+" mL (volume teórico).";});
  $("#batch-calc").addEventListener("submit",ev=>{ev.preventDefault();const f=ev.currentTarget;const total=Number(val(f,"batch_total"));const lines=val(f,"batch_percentages").split("\n").map(x=>x.trim()).filter(Boolean).map(x=>{const p=x.split("|");return {name:p[0]?.trim(),pct:Number(p[1])};});if(!(total>0)||!lines.length||lines.some(x=>!x.name||!Number.isFinite(x.pct)||x.pct<0||x.pct>100))return notify(show,"Use uma linha por ingrediente no formato Nome | percentual.","erro");const sum=lines.reduce((s,x)=>s+x.pct,0);$("#batch-result").innerHTML='<p><strong>Soma:</strong> '+numberBR(sum)+'%</p><div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>Ingrediente</th><th>%</th><th>Quantidade</th></tr></thead><tbody>'+lines.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+numberBR(x.pct)+'%</td><td>'+numberBR(total*x.pct/100)+' g</td></tr>').join("")+'</tbody></table></div>'+(Math.abs(sum-100)>0.01?'<p class="lab-muted">Atenção: a soma não fecha 100%. Confira a composição antes de usar.</p>':'<p class="lab-muted">Soma da composição: 100%.</p>');});

  await Promise.all([reloadMaterials(),reloadExperiments(),reloadReferences(),reloadLots(),reloadFormulations(),reloadStudies()]);
  fillQualityTarget();await reloadQuality();
}
