import { initFormulationDevelopment } from "/painel/assets/js/laboratorio-formulacao-desenvolvimento.js?v=20261225-categorias-v1";

const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateBR = v => v ? new Date(v+"T12:00:00").toLocaleDateString("pt-BR") : "—";
const expiryText = lot => lot.expiry_indefinite ? "Prazo indeterminado" : lot.expires_at ? dateBR(lot.expires_at) : "Não informada";
const numberBR = v => v == null || v === "" ? "—" : Number(v).toLocaleString("pt-BR",{maximumFractionDigits:4});
const opts = (rows, label) => '<option value="">Selecione…</option>' + rows.map(x=>'<option value="'+esc(x.id)+'">'+esc(label(x))+'</option>').join("");
const formData = form => Object.fromEntries(new FormData(form).entries());
const LAB_CATEGORY_LABELS = {aromas:"Aromas",manteigas:"Manteigas",oleos_massagem:"Óleos de massagem",extratos:"Extratos",balms:"Balms",desodorantes:"Desodorantes",velas:"Velas",outros:"Outros"};
const val = (form, name) => String(form.elements[name]?.value ?? "").trim();
const notify = (show, msg, type) => show(msg, type || "sucesso");

function renderManufacturingProcess(raw) {
  const lines=String(raw||"").replace(/\r/g,"").split("\n").map(x=>x.trim());
  const title=lines.shift()||"Processo de fabricação";
  const sections=[];let current={title:"Preparação",lines:[]};
  const flush=()=>{if(current.lines.some(x=>x.trim()))sections.push(current);};
  for(const line of lines){
    const step=line.match(/^Etapa\s+\d+\s*[—–-]\s*(.+)$/i);
    const named=line.match(/^(Orientações técnicas complementares|Resultado esperado)\s*$/i);
    if(step||named){flush();current={title:line,lines:[]};}else current.lines.push(line);
  }
  flush();
  const renderLines=items=>{
    const blocks=[];let paragraph=[],list=[];
    const flushParagraph=()=>{if(paragraph.length){blocks.push("<p>"+paragraph.map(esc).join(" ")+"</p>");paragraph=[];}};
    const flushList=()=>{if(list.length){blocks.push("<ul>"+list.map(x=>"<li>"+esc(x)+"</li>").join("")+"</ul>");list=[];}};
    for(const line of items){
      if(!line){flushParagraph();flushList();continue;}
      if(/^[-•]\s+/.test(line)){flushParagraph();list.push(line.replace(/^[-•]\s+/,""));continue;}
      flushList();paragraph.push(line);
    }
    flushParagraph();flushList();return blocks.join("");
  };
  return '<style>.lab-manufacturing-process{margin:16px 0}.lab-manufacturing-process>details{border:1px solid #e9dfcf;border-radius:12px;background:#fff;overflow:hidden}.lab-manufacturing-process>details>summary{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:15px 17px;background:#f8f5ef;color:#44382e;font-weight:700;cursor:pointer;list-style:none}.lab-manufacturing-process>details>summary::-webkit-details-marker{display:none}.lab-manufacturing-process>details>summary:after{content:"＋";display:inline-flex;align-items:center;justify-content:center;flex:0 0 28px;width:28px;height:28px;border-radius:50%;background:#f3e9dc;color:#755a3a;font-size:19px;line-height:1}.lab-manufacturing-process>details[open]>summary:after{content:"−"}.lab-manufacturing-process .lab-manufacturing-body{padding:8px 17px}</style>'+
    '<details><summary><span><span style="display:block;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#8b7355;margin-bottom:4px">Procedimento técnico</span><span>'+esc(title)+'</span><span style="display:block;font-size:12px;font-weight:400;color:#766d63;margin-top:4px">Abrir para visualizar as etapas de preparo</span></span></summary><div class="lab-manufacturing-body">'+
    sections.map(section=>{
      const number=(section.title.match(/^Etapa\\s+(\\d+)/i)||[])[1]||"•";
      return '<section style="border:1px solid #e9e3da;border-radius:12px;padding:14px 16px;margin:10px 0;background:#fff"><div style="display:flex;gap:10px;align-items:center;margin-bottom:8px"><span style="display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:28px;padding:0 7px;border-radius:50%;background:#f3e9dc;color:#755a3a;font-weight:700;font-size:13px">'+number+'</span><h4 style="margin:0;color:#4d4034">'+esc(section.title)+'</h4></div><div style="line-height:1.65;color:#514a43">'+renderLines(section.lines)+'</div></section>';
    }).join("")+
    '</div></details></section>';
}

export async function initLaboratorioPesquisa({supabase,userId,show}) {
  const state={materials:[],experiments:[],references:[],lots:[],formulations:[],studies:[],quality:[],methods:[]};
  const reloadProcessMethods=async()=>{
    const r=await supabase.from("lab_process_methods").select("id,name").eq("active",true).order("name");
    if(r.error)throw r.error;state.methods=r.data||[];
    document.querySelectorAll("[data-method-select]").forEach(select=>{
      const current=select.value,known=state.methods.some(x=>x.name===current);
      select.innerHTML='<option value="">Selecione…</option>'+state.methods.map(x=>'<option value="'+esc(x.name)+'">'+esc(x.name)+'</option>').join("")+'<option value="__other__">Outros</option>';
      if(current&&current!=="__other__"&&!known)select.insertAdjacentHTML("beforeend",'<option value="'+esc(current)+'">'+esc(current)+'</option>');
      select.value=current&&current!=="__other__"?current:"";
      const add=select.parentElement.querySelector("[data-method-adder]");
      if(add&&!add.dataset.ready){
        add.dataset.ready="true";
        add.innerHTML='<div style="margin-top:7px"><button type="button" class="btn-p" data-method-add-toggle hidden>＋ Adicionar método</button><div data-method-add-form hidden style="gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap"><input type="text" maxlength="100" placeholder="Nome do novo método" data-method-new style="flex:1;min-width:160px"><button type="button" class="btn-p btn-p-dourado" data-method-save>Salvar método</button></div></div>';
        const toggle=add.querySelector("[data-method-add-toggle]"),form=add.querySelector("[data-method-add-form]");
        select.addEventListener("change",()=>{toggle.hidden=select.value!=="__other__";if(select.value!=="__other__")form.hidden=true;});
        toggle.addEventListener("click",()=>{form.hidden=!form.hidden;if(!form.hidden)add.querySelector("[data-method-new]").focus();});
        add.querySelector("[data-method-save]").addEventListener("click",async()=>{
          const targetSelect=select,input=add.querySelector("[data-method-new]"),name=input.value.trim();
          if(!name)return notify(show,"Digite o nome do método.","erro");
          let method=state.methods.find(x=>x.name.toLocaleLowerCase("pt-BR")===name.toLocaleLowerCase("pt-BR"));
          if(!method){
            const saved=await supabase.from("lab_process_methods").insert({name,created_by:userId}).select("id,name").single();
            if(saved.error)return notify(show,"Não foi possível adicionar o método: "+saved.error.message,"erro");
            method=saved.data;
          }
          await reloadProcessMethods();
          targetSelect.value=method.name;targetSelect.dispatchEvent(new Event("change",{bubbles:true}));
          input.value="";form.hidden=true;toggle.hidden=true;
          notify(show,"Método adicionado à lista compartilhada e selecionado nos formulários.");
        });
      }
      const toggle=add?.querySelector("[data-method-add-toggle]");if(toggle)toggle.hidden=select.value!=="__other__";
    });
  };
  await reloadProcessMethods();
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


  async function uploadPackagingImage(formulationId,file){
    if(!file)return null;
    if(!file.type?.startsWith("image/"))throw new Error("Selecione um arquivo de imagem.");
    if(file.size>8*1024*1024)throw new Error("A imagem deve ter no máximo 8 MB.");
    const ext=(file.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"")||"jpg";
    const path="formulacoes/"+formulationId+"/embalagem-"+Date.now()+"."+ext;
    const {error:uploadError}=await supabase.storage.from("laboratorio-digital").upload(path,file,{upsert:true,contentType:file.type});
    if(uploadError)throw uploadError;
    const {error:updateError}=await supabase.from("lab_formulations").update({packaging_image_path:path}).eq("id",formulationId);
    if(updateError)throw updateError;
    return path;
  }
  async function packagingImageUrl(path){
    if(!path)return "";
    const {data,error}=await supabase.storage.from("laboratorio-digital").createSignedUrl(path,3600);
    if(error)throw error;
    return data?.signedUrl||"";
  }
  const reloadFormulations=async()=>{
    const r=await supabase.from("lab_formulations").select("*").order("code").order("version",{ascending:false});
    if(r.error)throw r.error;state.formulations=r.data||[];
    $("#stability-formulation").innerHTML=opts(state.formulations,x=>x.code+" v"+x.version+" — "+x.name);
    renderFormulations();
  };
  async function renderFormulations(){
    const categoryFilter=$("#formulation-category-filter")?.value||"";
    const visibleFormulations=state.formulations.filter(x=>!categoryFilter||(categoryFilter==="__unclassified__"?!x.category:x.category===categoryFilter));
    const rows=await Promise.all(visibleFormulations.map(async x=>{
      let image="";
      if(x.packaging_image_path){
        try{
          const url=await packagingImageUrl(x.packaging_image_path);
          if(url)image='<img src="'+esc(url)+'" alt="Embalagem de '+esc(x.name)+'" loading="lazy" style="display:block;width:58px;height:72px;object-fit:contain;border:1px solid #e7e3da;border-radius:8px;background:#fff;padding:3px">';
        }catch(error){console.warn("Não foi possível carregar a imagem da embalagem:",error);}
      }
      const packagingCell=image||'<span class="lab-muted">Sem foto</span>';
      return '<tr><td>'+packagingCell+'</td><td><strong>'+esc(x.code)+'</strong></td><td>'+esc(x.name)+'</td><td><select data-formula-category="'+esc(x.id)+'" aria-label="Categoria da fórmula"><option value="">Classificar…</option>'+Object.entries(LAB_CATEGORY_LABELS).map(([value,label])=>'<option value="'+value+'" '+(x.category===value?'selected':'')+'>'+label+'</option>').join("")+'</select></td><td>v'+x.version+'</td><td>'+esc(x.formulation_type||"—")+'</td><td><span class="lab-chip">'+esc(x.status==="in_review"?"Desenvolvimento / Em avaliação":x.status)+'</span></td><td><button type="button" data-formula-open="'+esc(x.id)+'">Abrir fórmula</button> <button type="button" data-formula-pdf="'+esc(x.id)+'">PDF</button> <button type="button" data-formula-version="'+esc(x.id)+'">Criar nova versão</button> <button type="button" data-formula-delete="'+esc(x.id)+'" class="btn-p btn-p-perigo">Excluir</button></td></tr>';
    }));
    $("[data-formulations]").innerHTML=rows.length?rows.join(""):'<tr><td colspan="8" class="lab-empty">Nenhuma formulação encontrada nesta categoria.</td></tr>';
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
    const statusLabels={draft:"Rascunho",in_review:"Desenvolvimento / Em avaliação",active:"Ativa",approved:"Aprovada",archived:"Arquivada"};
    const rows=(data||[]).map((item,index)=>{
      const dropReference = {
        "7257f35b-c2d9-4880-9c35-db3b35cf0ca0": "3 gotas (estimativa)",
        "3c1af045-bf83-408e-9547-f8c7bbee6b32": "21 gotas (estimativa)",
        "e9c9f35a-7e05-44a3-80d5-bdb215e0010a": "13 gotas (estimativa)",
        "2121d70c-7063-4fab-a48c-e8cb262b7a2b": "13 gotas (estimativa)",
        "1d1b0beb-e707-43a1-8962-07b39054d9e9": "13 gotas (estimativa)"
      }[item.id];
      const amount=item.quantity==null?"—":numberBR(item.quantity)+" "+esc(item.unit||"")+(dropReference?" · "+dropReference:"");
      const percentage=item.percentage==null||Number(item.percentage)===0?"—":numberBR(item.percentage)+"%";
      return '<tr><td>'+(index+1)+'</td><td><strong>'+esc(item.ingredient_name_snapshot)+'</strong></td><td>'+amount+'</td><td>'+percentage+'</td><td>'+esc(item.phase||"—")+'</td><td>'+esc(item.function||"—")+'</td></tr>';
    }).join("");
    $("[data-formula-viewer-title]",viewer).textContent=f.code+" · "+f.name+" · v"+f.version;
    content.innerHTML='<div class="lab-grid"><div class="lab-stat"><small>Tipo</small><strong>'+esc(f.formulation_type||"—")+'</strong></div><div class="lab-stat"><small>Lote-alvo</small><strong>'+esc(f.target_batch_quantity==null?"—":numberBR(f.target_batch_quantity)+" "+(f.target_batch_unit||""))+'</strong></div><div class="lab-stat"><small>Situação</small><strong>'+esc(statusLabels[f.status]||f.status||"—")+'</strong></div></div>'+
      '<div class="lab-detail"><strong>Imagem da embalagem</strong>'+(f.packaging_image_path?'<p><img data-formula-package-preview alt="Embalagem da formulação" style="max-width:180px;max-height:220px;object-fit:contain;border-radius:10px"></p>':'<p class="lab-muted">Nenhuma imagem enviada ainda.</p>')+'<div class="lab-field"><label>Enviar / substituir foto da embalagem</label><input type="file" accept="image/*" data-formula-package-upload="'+esc(f.id)+'"><small class="lab-muted">Imagem privada do laboratório · máximo 8 MB. Será reutilizada no experimento derivado.</small></div></div>'+'<p><strong>Objetivo:</strong> '+esc(f.objective||"Não informado")+'</p>'+
      '<h4>Composição cadastrada</h4><div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>#</th><th>Ingrediente</th><th>Quantidade</th><th>Percentual</th><th>Fase</th><th>Função</th></tr></thead><tbody>'+(rows||'<tr><td colspan="6" class="lab-empty">Nenhum ingrediente cadastrado.</td></tr>')+'</tbody></table></div>'+
      '<p><strong>Método:</strong> '+esc(f.method||"Não informado")+'</p>'+((f.code==="FORM-MANTEIGA-CUPUACU-LARANJA-20261221"&&Number(f.version)===5)||String(f.code||"").startsWith("FORM-OLEO-FACIAL-MASSAGEM-")?renderManufacturingProcess(f.process_description):'<div class="lab-detail"><strong>Processo de fabricação:</strong><p style="white-space:pre-line">'+esc(f.process_description||"Não informado")+'</p></div>')+
      '<p><strong>Embalagem:</strong> '+esc(f.packaging||"Não informada")+'</p>'+
      '<p><strong>Notas:</strong> '+esc(f.notes||"Nenhuma")+'</p>'+
      '<div class="lab-actions"><button type="button" class="btn-p btn-p-dourado" data-formula-create-experiment="'+esc(f.id)+'">Transformar fórmula em experimento</button></div>'+
      '<p class="lab-muted">A fórmula original permanece preservada. O estoque só será movimentado após a confirmação final do novo experimento.</p>';
    document.dispatchEvent(new CustomEvent("lab:formulation-viewer-opened",{detail:{formulation:f,host:content}}));
    if(f.packaging_image_path){try{const url=await packagingImageUrl(f.packaging_image_path);const img=$("[data-formula-package-preview]",content);if(img)img.src=url;}catch(err){notify(show,"Não foi possível carregar a imagem da embalagem: "+err.message,"erro");}}
  }

  async function startExperimentFromFormulation(formulationId) {
    const formulation=state.formulations.find(x=>x.id===formulationId);
    if(!formulation)return;
    const [ingredientsRes,materialsRes,lotsRes,batchRes]=await Promise.all([
      supabase.from("lab_formulation_ingredients").select("*").eq("formulation_id",formulationId).order("sort_order"),
      supabase.from("lab_raw_materials").select("id,name,botanical_name,stock_unit,stock_quantity,minimum_stock,expires_at,expiry_indefinite,active").eq("active",true).order("name"),
      supabase.from("lab_material_lots").select("id,raw_material_id,lot_code,quantity_available,unit,expires_at,status").order("expires_at",{ascending:true,nullsFirst:false}),
      supabase.from("lab_formulation_batches").select("*").eq("formulation_id",formulationId).order("created_at",{ascending:false}).limit(1).maybeSingle()
    ]);
    for(const r of [ingredientsRes,materialsRes,lotsRes,batchRes])if(r.error)throw r.error;
    const ingredients=ingredientsRes.data||[],materials=materialsRes.data||[],lots=lotsRes.data||[],sourceBatch=batchRes.data||null;
    const developmentPlan={...(formulation.development_plan||{}),batch:sourceBatch?{id:sourceBatch.id,batch_code:sourceBatch.batch_code,planned_quantity:sourceBatch.planned_quantity,planned_unit:sourceBatch.planned_unit,maturation_days:sourceBatch.maturation_days,maturation_started_at:sourceBatch.maturation_started_at,first_evaluation_due:sourceBatch.first_evaluation_due}:null};
    const maturationWorkflow=developmentPlan.maturation_workflow||null;
    const usesConfiguredMaturation=Boolean(maturationWorkflow?.enabled&&maturationWorkflow?.method==="Maturação");
    if(!ingredients.length)throw new Error("Esta formulação não possui ingredientes para converter em experimento.");
    let dialog=$("#formulation-experiment-dialog");
    if(!dialog){
      document.body.insertAdjacentHTML("beforeend",'<dialog id="formulation-experiment-dialog" style="border:0;border-radius:16px;padding:22px;max-width:1120px;width:calc(100% - 24px);max-height:92vh;overflow:auto;box-shadow:0 18px 60px #0003"><div class="lab-actions" style="justify-content:space-between"><div><h2 style="margin:0">Preparar experimento a partir da formulação</h2><p class="lab-muted">Ajuste as dosagens, vincule cada ingrediente ao estoque e revise o cronograma antes de confirmar.</p></div><button type="button" data-conversion-close>Fechar</button></div><form id="formulation-experiment-form" class="lab-form-grid"><div class="lab-field full"><div class="lab-detail" style="margin-top:12px"><h3 style="margin:0 0 8px">Primeiro, dimensione seu lote experimental</h3><p data-formula-base class="lab-muted" style="margin:0 0 10px"></p><p class="lab-muted">A fórmula unitária cadastrada será a base. Informe quantos potes ou unidades deseja preparar; o sistema calcula automaticamente o total e ajusta todos os ingredientes para um único experimento.</p><div class="lab-form-grid"><div class="lab-field"><label>Quantos potes / unidades deseja preparar? *</label><input name="lot_units" type="number" min="1" step="1" required></div><div class="lab-field"><label>Conteúdo de cada pote / unidade *</label><input name="unit_net_content" type="number" min="0.000001" step="any" required inputmode="decimal" placeholder="Informe o conteúdo líquido"></div><div class="lab-field"><label>Unidade do conteúdo</label><input name="unit_net_unit" readonly></div><div class="lab-field"><label>Total necessário para o lote</label><input name="lot_total_preview" readonly></div></div><p data-lot-plan-preview class="lab-muted">Informe a quantidade de unidades e o conteúdo efetivo para calcular o lote.</p></div></div><div class="lab-field"><label>Nome do experimento *</label><input name="title" required maxlength="180"></div><div class="lab-field"><label>Objetivo</label><input name="objective"></div><div class="lab-field"><label>Método</label><select name="method" data-method-select><option value="">Selecione…</option><option value="Maturação de homogeneização de gradiente">Maturação de homogeneização de gradiente</option><option value="__other__">Outros</option></select><div data-method-adder></div></div><div class="lab-field"><label>Concentração do solvente (%)</label><input name="concentration" type="number" min="0" max="100" step="0.01"></div><div class="lab-field"><label>Solvente / veículo</label><input name="solvent"></div><div class="lab-field"><label>Volume do solvente</label><input name="solvent_volume" type="number" min="0" step="0.001"></div><div class="lab-field"><label>Unidade do volume</label><select name="solvent_volume_unit"><option>mL</option><option>L</option></select></div><div class="lab-field"><label>Massa vegetal</label><input name="plant_mass" type="number" min="0" step="0.001"></div><div class="lab-field"><label>Unidade da massa</label><select name="plant_mass_unit"><option>g</option><option>kg</option></select></div><div class="lab-field"><label>Relação planta:solvente</label><input name="ratio" placeholder="Calculada quando possível"></div><div class="lab-field"><label>Início da maceração</label><input name="start" type="datetime-local" required></div><div class="lab-field"><label>Maceração até filtragem (dias)</label><input name="maceration_days" type="number" min="1" max="365" value="30" required></div><div class="lab-field"><label>Repouso após filtragem (dias)</label><input name="rest_days" type="number" min="0" max="365" value="7" required></div><div class="lab-field"><label>Análises olfativas (dias após filtragem)</label><input name="olfactory_days" value="7, 14, 21" required></div><div class="lab-field"><label>Antecedência dos alertas (dias)</label><input name="alert_days" type="number" min="0" max="30" value="3" required></div><div class="lab-field full"><label>Condições de maceração / processo</label><textarea name="conditions"></textarea></div><div class="lab-field full"><div class="lab-detail"><strong>Dosimetria da execução</strong><p class="lab-muted">O fator de escala multiplica as quantidades originais. Depois, você pode ajustar cada ingrediente individualmente. A fórmula cadastrada não será alterada.</p><div class="lab-form-grid"><div class="lab-field"><label>Fator de escala</label><input name="scale" type="number" min="0.0001" step="0.0001" value="1" readonly></div><div class="lab-field"><label>Origem da composição</label><input name="source" readonly></div></div></div></div><div class="lab-field full"><h3>Ingredientes, dosagens e origem do estoque</h3><div class="lab-table-wrap"><table class="lab-table"><thead><tr><th>Ingrediente da fórmula</th><th>Quantidade desta execução</th><th>Unidade</th><th>Item correspondente no estoque</th><th>Saldo / lotes disponíveis</th></tr></thead><tbody data-conversion-ingredients></tbody></table></div></div><div class="lab-field full"><div data-conversion-summary class="lab-detail">Vincule todos os ingredientes a matérias-primas cadastradas no estoque.</div></div><div class="lab-field full lab-actions"><button type="button" data-conversion-cancel class="btn-p">Cancelar</button><button type="submit" class="btn-p btn-p-dourado">Confirmar execução e baixar estoque</button></div></form></dialog>');
      dialog=$("#formulation-experiment-dialog");
    }
    const form=$("#formulation-experiment-form",dialog);
    form.reset();
    const now=new Date();const pad=n=>String(n).padStart(2,"0");
    const nowLocal=now.getFullYear()+"-"+pad(now.getMonth()+1)+"-"+pad(now.getDate())+"T"+pad(now.getHours())+":"+pad(now.getMinutes());
    const set=(name,value)=>{if(form.elements[name])form.elements[name].value=value??"";};
    set("title",formulation.name+" — Execução");
    set("objective",formulation.objective||"");
    set("conditions",formulation.process_description||"");
     set("method",formulation.method||"");
    set("source",formulation.code+" v"+formulation.version);
    const formulaBaseLabel=form.querySelector("[data-formula-base]");if(formulaBaseLabel){const packagePlan=developmentPlan.packaging_plan;const packageSummary=packagePlan?.units?.length?" Envase previsto: "+packagePlan.units.map(x=>x.quantity+" × "+x.unit_volume_ml+" mL ("+x.container+")").join("; ")+". Total: "+packagePlan.total_volume_ml+" mL.":"";formulaBaseLabel.textContent="Fórmula cadastrada: "+(formulation.target_batch_quantity||"—")+" "+(formulation.target_batch_unit||"")+" por lote/base."+packageSummary;}
    set("start",sourceBatch?.maturation_started_at?sourceBatch.maturation_started_at+"T09:00":nowLocal);
    const plannedUnits=Number(developmentPlan.process?.planned_units||sourceBatch?.filled_count||1);
    set("lot_units",plannedUnits);
    set("unit_net_unit",formulation.target_batch_unit||"g");
    const batchQuantity=Number(sourceBatch?.planned_quantity||0);
    const batchUnitMatches=String(sourceBatch?.planned_unit||"").toLowerCase()===String(formulation.target_batch_unit||"").toLowerCase();
    const inferredUnitContent=plannedUnits>0&&batchQuantity>0&&batchUnitMatches?batchQuantity/plannedUnits:Number(formulation.target_batch_quantity||0);
    set("unit_net_content",developmentPlan.process?.net_content_per_unit??developmentPlan.process?.effective_unit_weight??(inferredUnitContent>0?inferredUnitContent:""));
    const processOnlyFields=["concentration","solvent","solvent_volume","solvent_volume_unit","plant_mass","plant_mass_unit","ratio","rest_days","olfactory_days","alert_days"];
    const conditionalRequiredFields=["rest_days","olfactory_days","alert_days"];
    // O diálogo é reutilizado: restaura visibilidade e obrigatoriedade antes de carregar outra fórmula.
    processOnlyFields.forEach(name=>{
      const input=form.elements.namedItem(name);
      const field=input?.closest(".lab-field");
      if(field)field.hidden=false;
      if(input&&conditionalRequiredFields.includes(name))input.required=true;
    });
    ["maceration_days","olfactory_days"].forEach(name=>{const input=form.elements.namedItem(name);if(input)input.readOnly=false;});
    const defaultStartLabel=form.elements.namedItem("start")?.closest(".lab-field")?.querySelector("label");if(defaultStartLabel)defaultStartLabel.textContent="Início da maceração";
    const defaultDurationLabel=form.elements.namedItem("maceration_days")?.closest(".lab-field")?.querySelector("label");if(defaultDurationLabel)defaultDurationLabel.textContent="Maceração até filtragem (dias)";
    const defaultRestLabel=form.elements.namedItem("rest_days")?.closest(".lab-field")?.querySelector("label");if(defaultRestLabel)defaultRestLabel.textContent="Repouso após filtragem (dias)";
    const defaultOlfactoryLabel=form.elements.namedItem("olfactory_days")?.closest(".lab-field")?.querySelector("label");if(defaultOlfactoryLabel)defaultOlfactoryLabel.textContent="Análises olfativas (dias após filtragem)";
    const defaultConditionsLabel=form.elements.namedItem("conditions")?.closest(".lab-field")?.querySelector("label");if(defaultConditionsLabel)defaultConditionsLabel.textContent="Condições de maceração / processo";
    if(usesConfiguredMaturation){
      const initialRecordDays=Number(maturationWorkflow.initial_post_maturation_record_after_days||3);
      const olfactoryDays=Array.isArray(maturationWorkflow.olfactory_evaluation_days)&&maturationWorkflow.olfactory_evaluation_days.length
        ? maturationWorkflow.olfactory_evaluation_days.map(Number).filter(day=>Number.isInteger(day)&&day>0)
        : [3,6,10];
      set("method",maturationWorkflow.method||"Maturação");
      set("maceration_days",initialRecordDays);
      set("rest_days",0);
      set("olfactory_days",olfactoryDays.join(", "));
      set("alert_days",3);
      const startLabel=form.elements.namedItem("start")?.closest(".lab-field")?.querySelector("label");if(startLabel)startLabel.textContent="Início do experimento / maturação";
      const durationLabel=form.elements.namedItem("maceration_days")?.closest(".lab-field")?.querySelector("label");if(durationLabel)durationLabel.textContent="Período de maturação até a 1ª análise olfativa (dias)";
      const restInput=form.elements.namedItem("rest_days");if(restInput){restInput.required=false;const restField=restInput.closest(".lab-field");if(restField)restField.hidden=true;}
      const methodSelect=form.elements.namedItem("method");
      if(methodSelect&&!Array.from(methodSelect.options).some(option=>option.value===(maturationWorkflow.method||"Maturação"))){const option=document.createElement("option");option.value=maturationWorkflow.method||"Maturação";option.textContent=maturationWorkflow.method||"Maturação";methodSelect.appendChild(option);}
      if(methodSelect)methodSelect.value=maturationWorkflow.method||"Maturação";
      ["concentration","solvent","solvent_volume","solvent_volume_unit","plant_mass","plant_mass_unit","ratio"].forEach(name=>{const input=form.elements.namedItem(name);const field=input?.closest(".lab-field");if(field)field.hidden=true;if(input)input.required=false;});
      ["maceration_days","olfactory_days"].forEach(name=>{const input=form.elements.namedItem(name);if(input)input.readOnly=true;});
      const conditionsLabel=form.elements.namedItem("conditions")?.closest(".lab-field")?.querySelector("label");if(conditionsLabel)conditionsLabel.textContent="Etapas e observações da maturação / homogeneização";
    }
    if(developmentPlan.process?.type==="anhydrous_maturation"){
      set("method","Maturação de preparação anidra (sem filtração)");
      set("maceration_days",developmentPlan.process.maturation_days||15);
      set("rest_days",0);
      set("olfactory_days","15");
      set("scale",1);
      processOnlyFields.forEach(name=>{
        const input=form.elements.namedItem(name);
        const field=input?.closest(".lab-field");
        if(field)field.hidden=true;
        if(input&&conditionalRequiredFields.includes(name))input.required=false;
      });
      const startLabel=form.elements.namedItem("start")?.closest(".lab-field")?.querySelector("label");if(startLabel)startLabel.textContent="Início da maturação";
      const durationLabel=form.elements.namedItem("maceration_days")?.closest(".lab-field")?.querySelector("label");if(durationLabel)durationLabel.textContent="Período de maturação (dias)";
    }
    const applyMaturationSelection=()=>{
      const selected=String(val(form,"method")||"");
      const isMaturation=/matura/i.test(selected);
      const startLabel=form.elements.namedItem("start")?.closest(".lab-field")?.querySelector("label");
      const durationLabel=form.elements.namedItem("maceration_days")?.closest(".lab-field")?.querySelector("label");
      const restInput=form.elements.namedItem("rest_days"),restField=restInput?.closest(".lab-field");
      const olfactoryLabel=form.elements.namedItem("olfactory_days")?.closest(".lab-field")?.querySelector("label");
      const conditionsLabel=form.elements.namedItem("conditions")?.closest(".lab-field")?.querySelector("label");
      if(startLabel)startLabel.textContent=isMaturation?"Início da maturação":"Início da maceração";
      if(durationLabel)durationLabel.textContent=isMaturation?"Prazo para o primeiro registro após maturação (dias)":"Maceração até filtragem (dias)";
      if(restField)restField.hidden=isMaturation;
      if(restInput){restInput.required=!isMaturation;if(isMaturation)restInput.value="0";}
      if(olfactoryLabel)olfactoryLabel.textContent=isMaturation?"Dias das análises olfativas após a 1ª análise":"Análises olfativas (dias após filtragem)";
      if(conditionsLabel)conditionsLabel.textContent=isMaturation?"Etapas e observações da maturação":"Condições de maceração / processo";
    };
    const stockOptions='<option value="">Selecione o item correspondente…</option>'+materials.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+(m.botanical_name?" — "+esc(m.botanical_name):"")+' · '+esc(m.stock_unit)+'</option>').join("");
    const rows=ingredients.map((item,index)=>{
      const itemUnit=item.unit&&item.unit!=="%"?item.unit:(formulation.target_batch_unit||"");
      let base=item.quantity!=null&&item.unit!=="%"?Number(item.quantity):(item.percentage&&formulation.target_batch_quantity?Number(formulation.target_batch_quantity)*Number(item.percentage)/100:0);
      const quantity=Number.isFinite(base)?base:0;
      const stockId=item.raw_material_id&&materials.some(m=>m.id===item.raw_material_id)?item.raw_material_id:"";
      const unitChoices=["mg","g","kg","mL","L","un"];if(itemUnit&&!unitChoices.includes(itemUnit))unitChoices.push(itemUnit);
      const unitControl='<select data-conversion-unit>'+unitChoices.map(unit=>'<option value="'+esc(unit)+'" '+(unit===itemUnit?'selected':'')+'>'+esc(unit)+'</option>').join("")+'</select>';
      return '<tr data-conversion-row="'+index+'" data-base-quantity="'+quantity+'" data-current-unit="'+esc(itemUnit||unitChoices[0])+'" data-formula-ingredient-id="'+esc(item.id)+'"><td><strong>'+esc(item.ingredient_name_snapshot)+'</strong><div class="lab-muted">'+esc(item.phase||"")+(item.function?" · "+esc(item.function):"")+'</div></td><td><input data-conversion-quantity type="number" min="0.000001" step="0.000001" value="'+quantity+'" style="min-width:110px;width:100%"></td><td>'+unitControl+'</td><td><select data-conversion-stock required>'+stockOptions+'</select></td><td><small data-conversion-availability class="lab-muted">Selecione o item do estoque.</small></td></tr>';
    }).join("");
    $("[data-conversion-ingredients]",form).innerHTML=rows;
    ingredients.forEach((item,index)=>{const row=$('[data-conversion-row="'+index+'"]',form);if(item.raw_material_id&&materials.some(m=>m.id===item.raw_material_id))$("[data-conversion-stock]",row).value=item.raw_material_id;});
    const initialScale=Number(form.elements.namedItem("scale")?.value||1);
    if(initialScale!==1)$$("[data-conversion-row]",form).forEach(row=>$("[data-conversion-quantity]",row).value=(Number(row.dataset.baseQuantity)*initialScale).toFixed(6).replace(/\.?0+$/, ""));
    const lotPlanPreview=$("[data-lot-plan-preview]",form),lotTotalField=form.elements.namedItem("lot_total_preview");
    const baseBatchQuantity=Number(formulation.target_batch_quantity||0),baseBatchUnit=String(formulation.target_batch_unit||"").toLowerCase();
    const unitFactors={mg:{group:"mass",factor:0.001},g:{group:"mass",factor:1},kg:{group:"mass",factor:1000},ml:{group:"volume",factor:1},l:{group:"volume",factor:1000}};
    function updateLotPlan(){
      const units=Number(form.elements.namedItem("lot_units")?.value||0),net=Number(form.elements.namedItem("unit_net_content")?.value||0);
      const unit=String(form.elements.namedItem("unit_net_unit")?.value||formulation.target_batch_unit||"").toLowerCase(),base=unitFactors[baseBatchUnit],content=unitFactors[unit];
      const valid=Number.isInteger(units)&&units>0&&Number.isFinite(net)&&net>0&&baseBatchQuantity>0&&base&&content&&base.group===content.group;
      if(!valid){if(lotTotalField)lotTotalField.value="";if(lotPlanPreview)lotPlanPreview.textContent=!baseBatchQuantity?"Defina o rendimento-base da fórmula antes de escalonar o lote.":base&&content&&base.group!==content.group?"As unidades do conteúdo e da fórmula são incompatíveis; não haverá conversão entre massa e volume.":"Informe unidades e conteúdo efetivo válidos.";return false;}
      const total=units*net,totalInBase=total*content.factor/base.factor,scale=totalInBase/baseBatchQuantity;if(!Number.isFinite(scale)||scale<=0)return false;
      form.elements.namedItem("scale").value=String(Number(scale.toFixed(8)));if(lotTotalField)lotTotalField.value=numberBR(total)+" "+(formulation.target_batch_unit||"");
      const mixedUnits=new Set(ingredients.map(x=>String(x.unit||"").toLowerCase()).filter(x=>x&&x!=="%"));
      const mixedWarning=(mixedUnits.has("g")||mixedUnits.has("kg"))&&(mixedUnits.has("ml")||mixedUnits.has("l"))?" Atenção: a composição mistura massa e volume; o rendimento informado é nominal e não será validado pela soma g/mL. Nenhuma conversão será presumida.":"";
      if(lotPlanPreview)lotPlanPreview.textContent=units+" unidade(s) × "+numberBR(net)+" "+(formulation.target_batch_unit||"")+" = "+numberBR(totalInBase)+" "+(formulation.target_batch_unit||"")+" no lote único · rendimento-base da fórmula: "+numberBR(baseBatchQuantity)+" "+(formulation.target_batch_unit||"")+" · fator de escala: "+numberBR(scale)+"."+mixedWarning;
      $$("[data-conversion-row]",form).forEach(row=>{$("[data-conversion-quantity]",row).value=(Number(row.dataset.baseQuantity)*scale).toFixed(6).replace(/\.?0+$/,"");updateAvailability(row);});syncDerivedQuantities();return true;
    }
    form.elements.namedItem("lot_units")?.addEventListener("input",updateLotPlan);form.elements.namedItem("unit_net_content")?.addEventListener("input",updateLotPlan);updateLotPlan();
    const solventRows=ingredients.filter(x=>/solvente|veículo|veiculo/i.test((x.phase||"")+" "+(x.function||"")));
    const plantRows=ingredients.filter(x=>!solventRows.includes(x)&&["g","kg"].includes(String(x.unit||"").toLowerCase()));
    const volumeRows=solventRows.filter(x=>["ml","l"].includes(String(x.unit||"").toLowerCase()));
    const toMl=x=>Number(x.quantity||0)*(String(x.unit||"").toLowerCase()==="l"?1000:1);
    const toG=x=>Number(x.quantity||0)*(String(x.unit||"").toLowerCase()==="kg"?1000:1);
    if(solventRows.length)set("solvent",solventRows.map(x=>x.ingredient_name_snapshot).join(" + "));
    if(volumeRows.length){set("solvent_volume",volumeRows.reduce((sum,x)=>sum+toMl(x),0));set("solvent_volume_unit","mL");}
    if(plantRows.length){set("plant_mass",plantRows.reduce((sum,x)=>sum+toG(x),0));set("plant_mass_unit","g");}
    if(plantRows.length&&volumeRows.length)set("ratio","1:"+numberBR(volumeRows.reduce((sum,x)=>sum+toMl(x),0)/Math.max(0.000001,plantRows.reduce((sum,x)=>sum+toG(x),0))));
    function stockFor(id){return materials.find(x=>x.id===id);}
    function conversionUnit(row){const node=$("[data-conversion-unit]",row);return node.tagName==="SELECT"?node.value:node.textContent.trim();}
    // Densidades de referência a 20 °C (g/mL). Óleo de amêndoas doces refinado: faixa técnica 0,911–0,920; referência operacional 0,915 g/mL.
    function materialConversion(quantity,fromUnit,toUnit,material){
      const from=String(fromUnit||"").toLowerCase(),to=String(toUnit||"").toLowerCase();
      if(from===to)return {quantity:Number(quantity),converted:false};
      const name=String(material?.name||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
      const almondOil=/amendoas doces/.test(name)&&/oleo vegetal|oleo de amendoas|oleo de amendoa/.test(name);
      const orangeEssentialOil=/oleo essencial de laranja/.test(name);
      if(almondOil&&from==="g"&&to==="ml")return {quantity:Number(quantity)/0.915,converted:true,density:0.915,label:"densidade de referência 0,915 g/mL (20 °C)"};
      if(almondOil&&from==="ml"&&to==="g")return {quantity:Number(quantity)*0.915,converted:true,density:0.915,label:"densidade de referência 0,915 g/mL (20 °C)"};
      // Óleo essencial de laranja-doce (Citrus sinensis): referência operacional 0,846 g/mL,
      // ponto médio da faixa 0,842–0,850 a 20 °C indicada em especificações técnicas/ISO 3140.
      if(orangeEssentialOil&&from==="g"&&to==="ml")return {quantity:Number(quantity)/0.846,converted:true,density:0.846,label:"densidade de referência 0,846 g/mL (20 °C; faixa técnica 0,842–0,850)"};
      if(orangeEssentialOil&&from==="ml"&&to==="g")return {quantity:Number(quantity)*0.846,converted:true,density:0.846,label:"densidade de referência 0,846 g/mL (20 °C; faixa técnica 0,842–0,850)"};
      return null;
    }
    function updateAvailability(row){
      const id=$("[data-conversion-stock]",row).value,material=stockFor(id);
      const unit=conversionUnit(row);
      const qty=Number($("[data-conversion-quantity]",row).value||0);
      if(!material){$("[data-conversion-availability]",row).textContent="Selecione o item do estoque.";return;}
      const materialLots=lots.filter(l=>l.raw_material_id===id);
      const validLots=materialLots.filter(l=>l.status==="available"&&Number(l.quantity_available||0)>0&&(!l.expires_at||l.expires_at>=new Date().toISOString().slice(0,10)));
      const lotBalance=validLots.reduce((sum,l)=>sum+Number(l.quantity_available||0),0);
      const available=materialLots.length?lotBalance:Number(material.stock_quantity||0);
      const stockQty=materialConversion(qty,unit,material.stock_unit,material);
      const unitMatches=String(unit).toLowerCase()===String(material.stock_unit).toLowerCase()||Boolean(stockQty);
      const required=stockQty?stockQty.quantity:qty;
      const exp=material.expires_at&&!material.expiry_indefinite&&material.expires_at<new Date().toISOString().slice(0,10);
      $("[data-conversion-availability]",row).textContent="Disponível: "+numberBR(available)+" "+material.stock_unit+(materialLots.length?" em "+validLots.length+" lote(s) válidos · FEFO":" · saldo geral")+(stockQty?.converted?" · baixa convertida: "+numberBR(required)+" "+material.stock_unit+" ("+stockQty.label+")":unitMatches?"":" · UNIDADE INCOMPATÍVEL")+(exp?" · MATÉRIA-PRIMA VENCIDA":"")+(required>available?" · SALDO INSUFICIENTE":"");
    }
    function conversionValidation(){
      const totals=new Map();const snapshot=[];let issues=[];
      $$("[data-conversion-row]",form).forEach(row=>{
        const index=Number(row.dataset.conversionRow),source=ingredients[index],id=$("[data-conversion-stock]",row).value,material=stockFor(id);
        const quantity=Number($("[data-conversion-quantity]",row).value),unit=conversionUnit(row);
        if(!material){issues.push("Vincule "+source.ingredient_name_snapshot+" a um item do estoque.");return;}
        if(!Number.isFinite(quantity)||quantity<=0){issues.push("Informe uma quantidade positiva para "+source.ingredient_name_snapshot+".");return;}
        const stockConversion=materialConversion(quantity,unit,material.stock_unit,material);
        if(String(unit).toLowerCase()!==String(material.stock_unit).toLowerCase()&&!stockConversion){issues.push("A unidade de "+source.ingredient_name_snapshot+" ("+unit+") não corresponde à unidade de estoque de "+material.name+" ("+material.stock_unit+"). Não há fator de conversão cadastrado para esta matéria-prima.");return;}
        const stockQuantity=stockConversion?stockConversion.quantity:quantity;
        const current=totals.get(id)||{raw_material_id:id,quantity:0,unit:material.stock_unit,is_primary:totals.size===0,material};
        current.quantity+=stockQuantity;totals.set(id,current);
        snapshot.push({formulation_ingredient_id:source.id,ingredient_name:source.ingredient_name_snapshot,phase:source.phase||null,function:source.function||null,formula_quantity:source.quantity,formula_unit:source.unit,percentage:source.percentage,execution_quantity:stockQuantity,execution_unit:material.stock_unit,formula_execution_quantity:quantity,formula_execution_unit:unit,conversion_factor:stockConversion?.converted?{type:"density",density_g_ml:stockConversion.density,reference_temperature_c:20,description:stockConversion.label}:null,raw_material_id:id,stock_item_name:material.name});
        updateAvailability(row);
      });
      for(const item of totals.values()){
        const itemLots=lots.filter(l=>l.raw_material_id===item.raw_material_id);
        const validLots=itemLots.filter(l=>l.status==="available"&&Number(l.quantity_available||0)>0&&(!l.expires_at||l.expires_at>=new Date().toISOString().slice(0,10)));
        const available=itemLots.length?validLots.reduce((sum,l)=>sum+Number(l.quantity_available||0),0):Number(item.material.stock_quantity||0);
        if(item.quantity>available)issues.push("Saldo insuficiente de "+item.material.name+": necessário "+numberBR(item.quantity)+" "+item.unit+", disponível "+numberBR(available)+" "+item.unit+".");
        if(itemLots.length&&validLots.length===0)issues.push("Não há lotes válidos disponíveis para "+item.material.name+".");
        if(item.material.expires_at&&!item.material.expiry_indefinite&&item.material.expires_at<new Date().toISOString().slice(0,10))issues.push(item.material.name+" está vencida.");
      }
      const summary=Array.from(totals.values()).map(item=>'<li><strong>'+esc(item.material.name)+'</strong>: '+numberBR(item.quantity)+' '+esc(item.unit)+' · saldo atual '+numberBR(item.material.stock_quantity)+' '+esc(item.unit)+' · lote(s) alocados automaticamente por vencimento (FEFO)</li>').join("");
      $("[data-conversion-summary]",form).innerHTML=(issues.length?'<strong style="color:#a33">Revise antes de continuar:</strong><ul>'+issues.map(esc).map(x=>"<li>"+x+"</li>").join("")+'</ul>':'<strong>Estoque validado.</strong><ul>'+summary+'</ul><p class="lab-muted">A baixa será feita uma única vez, após sua confirmação final. Quando houver lotes, o banco registra cada lote efetivamente utilizado no histórico do experimento.</p>');
      return {ok:issues.length===0,issues,materials:Array.from(totals.values()).map(({material,...x})=>x),snapshot};
    }
    function syncDerivedQuantities(){
      if(developmentPlan.process?.type==="anhydrous_maturation")return;
      let volumeMl=0,massG=0;let hasVolume=false,hasMass=false;
      const solventNames=[];
      $$("[data-conversion-row]",form).forEach(row=>{
        const index=Number(row.dataset.conversionRow),source=ingredients[index],unit=conversionUnit(row).toLowerCase(),quantity=Number($("[data-conversion-quantity]",row).value||0);
        const isSolvent=/solvente|veículo|veiculo/i.test((source.phase||"")+" "+(source.function||""));
        if(isSolvent){solventNames.push(source.ingredient_name_snapshot);if(unit==="ml"||unit==="l"){volumeMl+=quantity*(unit==="l"?1000:1);hasVolume=true;}}
        else if(unit==="g"||unit==="kg"){massG+=quantity*(unit==="kg"?1000:1);hasMass=true;}
      });
      if(solventNames.length)set("solvent",[...new Set(solventNames)].join(" + "));
      if(hasVolume){set("solvent_volume",volumeMl);set("solvent_volume_unit","mL");}
      if(hasMass){set("plant_mass",massG);set("plant_mass_unit","g");}
      if(hasVolume&&hasMass)set("ratio","1:"+numberBR(volumeMl/Math.max(0.000001,massG)));
    }
    form.oninput=event=>{
      if(event.target.matches('[name="lot_units"],[name="unit_net_content"]'))updateLotPlan();
      if(event.target.matches("[data-conversion-quantity]")){const row=event.target.closest("[data-conversion-row]");if(row)updateAvailability(row);syncDerivedQuantities();}
    };
    form.onchange=event=>{
      const row=event.target.closest("[data-conversion-row]");
      if(row&&event.target.matches("[data-conversion-unit]")){
        const oldUnit=row.dataset.currentUnit||"",newUnit=event.target.value;
        const factors={mg:{group:"mass",factor:0.001},g:{group:"mass",factor:1},kg:{group:"mass",factor:1000},ml:{group:"volume",factor:1},l:{group:"volume",factor:1000},un:{group:"count",factor:1}};
        const oldFactor=factors[oldUnit.toLowerCase()],newFactor=factors[newUnit.toLowerCase()];
        if(oldFactor&&newFactor&&oldFactor.group!==newFactor.group){event.target.value=oldUnit;return notify(show,"Não é possível converter massa, volume e unidades entre si sem dados adicionais.","erro");}
        if(oldFactor&&newFactor&&oldUnit.toLowerCase()!==newUnit.toLowerCase()){
          const input=$("[data-conversion-quantity]",row),ratio=oldFactor.factor/newFactor.factor;
          input.value=(Number(input.value||0)*ratio).toFixed(6).replace(/\.?0+$/,"");
          row.dataset.baseQuantity=String(Number(row.dataset.baseQuantity||0)*ratio);
        }else if(!oldFactor||!newFactor){if(oldUnit.toLowerCase()!==newUnit.toLowerCase()){event.target.value=oldUnit;return notify(show,"Esta unidade não possui conversão automática. Cadastre o estoque com a mesma unidade da fórmula.","erro");}}
        row.dataset.currentUnit=newUnit;
        updateAvailability(row);syncDerivedQuantities();
      }
      if(row&&event.target.matches("[data-conversion-stock]"))updateAvailability(row);
    };
    form.querySelectorAll("[data-conversion-row]").forEach(updateAvailability);
    const close=()=>dialog.close();
    dialog.querySelectorAll("[data-conversion-close],[data-conversion-cancel]").forEach(btn=>btn.onclick=close);
    form.onsubmit=async ev=>{
      ev.preventDefault();
      if(val(form,"method")==="__other__")return notify(show,"Use “＋ Adicionar método” para cadastrar e selecionar um novo método.","erro");
      if(!updateLotPlan())return notify(show,"Informe o rendimento total do lote: quantidade de unidades e conteúdo efetivo por unidade, em unidade compatível com a fórmula.","erro");
      const validation=conversionValidation();
      if(!validation.ok)return notify(show,validation.issues[0],"erro");
      const selectedMethod=val(form,"method")||formulation.method||"Maceração";
      const usesMaturationMethod=usesConfiguredMaturation||/matura/i.test(selectedMethod);
      const configuredOlfactoryDays=usesConfiguredMaturation
        ? (Array.isArray(maturationWorkflow.olfactory_evaluation_days)&&maturationWorkflow.olfactory_evaluation_days.length?maturationWorkflow.olfactory_evaluation_days.map(Number):[3,6,10])
        : null;
      const days=configuredOlfactoryDays||val(form,"olfactory_days").split(/[;,\\s]+/).filter(Boolean).map(Number);
      const rest=usesMaturationMethod?0:Number(val(form,"rest_days")),maceration=usesConfiguredMaturation?Number(maturationWorkflow.initial_post_maturation_record_after_days||3):Number(val(form,"maceration_days")),alertDays=Number(val(form,"alert_days"));
      if(!Number.isInteger(maceration)||maceration<1||maceration>365||!Number.isInteger(rest)||rest<0||rest>365||!Number.isInteger(alertDays)||alertDays<0||alertDays>30||!days.length||days.some(x=>!Number.isInteger(x)||x<1||x>365)||new Set(days).size!==days.length)return notify(show,"Revise os prazos do processo, repouso, alertas e análises olfativas.","erro");
      days.sort((a,b)=>a-b);if(!usesMaturationMethod&&days[0]<rest)return notify(show,"A primeira análise olfativa não pode ocorrer antes do fim do repouso configurado.","erro");
      const start=val(form,"start");if(!start)return notify(show,"Informe a data e hora de início do processo.","erro");
      const solventVolume=val(form,"solvent_volume"),plantMass=val(form,"plant_mass");
      const payload={
        code:"LAB-"+new Date().toISOString().replace(/[-:TZ.]/g,"").slice(2,14)+"-"+Math.random().toString(36).slice(2,5).toUpperCase(),
        title:val(form,"title"),objective:val(form,"objective")||null,hypothesis:null,
        extraction_method:usesConfiguredMaturation?(maturationWorkflow.method||"Maturação"):(val(form,"method")||formulation.method||"Maceração"),solvent:val(form,"solvent")||null,
        solvent_concentration:val(form,"concentration")?Number(val(form,"concentration")):null,
        solvent_volume:solventVolume?Number(solventVolume):null,solvent_volume_unit:val(form,"solvent_volume_unit")||"mL",
        plant_mass:plantMass?Number(plantMass):null,plant_mass_unit:val(form,"plant_mass_unit")||"g",
        plant_solvent_ratio:val(form,"ratio")||null,maceration_start_at:new Date(start).toISOString(),
        planned_maceration_days:maceration,planned_rest_days:rest,olfactory_analysis_days:days,
        evaluation_alert_days_before:alertDays,maceration_conditions:val(form,"conditions")||null,
        status:"macerating",formulation_id:formulation.id,formulation_version:formulation.version,
        formulation_batch_id:sourceBatch?.id||null,
        formulation_development_plan:usesMaturationMethod?{...developmentPlan,maturation_workflow:{...(maturationWorkflow||{}),enabled:true,method:selectedMethod,initial_post_maturation_record_after_days:maceration,olfactory_evaluation_days:days}}:developmentPlan,
        category:formulation.category||null,formulation_snapshot:{code:formulation.code,name:formulation.name,version:formulation.version,category:formulation.category||null,formulation_type:formulation.formulation_type,objective:formulation.objective,process_description:formulation.process_description,method:selectedMethod,packaging:formulation.packaging,packaging_image_path:formulation.packaging_image_path||null,notes:formulation.notes,target_batch_quantity:formulation.target_batch_quantity,target_batch_unit:formulation.target_batch_unit,scale_factor:Number(val(form,"scale")||1),batch_plan:{units:Number(val(form,"lot_units")),unit_net_content:Number(val(form,"unit_net_content")),unit_net_unit:formulation.target_batch_unit||"g",total_quantity:Number(val(form,"lot_units"))*Number(val(form,"unit_net_content")),total_unit:formulation.target_batch_unit||"g",formula_base_quantity:Number(formulation.target_batch_quantity),formula_base_unit:formulation.target_batch_unit||"g",scale_factor:Number(val(form,"scale")),single_experiment:true,packaging_stage:"pending",packaging_plan:developmentPlan.packaging_plan||null,density_control:developmentPlan.unit_formula?.density_g_ml==null?{required:true,status:"Pendente de medição; não assumir equivalência entre g e mL"}:null},ingredients:validation.snapshot,development_plan:usesMaturationMethod?{...developmentPlan,maturation_workflow:{...(maturationWorkflow||{}),enabled:true,method:selectedMethod,initial_post_maturation_record_after_days:maceration,olfactory_evaluation_days:days}}:developmentPlan,batch:developmentPlan.batch},
        packaging_image_path:formulation.packaging_image_path||null
      };
      const submit=ev.submitter; if(submit){submit.disabled=true;submit.textContent="Registrando experimento…";}
      try{
        const {data,error}=await supabase.rpc("lab_create_experiment_with_materials",{p_experiment:payload,p_materials:validation.materials});
        if(error)throw error;
        const experimentId=data?.id||data?.[0]?.id;
        if(!experimentId)throw new Error("O banco não retornou o identificador do experimento.");
        if(formulation.packaging_image_path){const imageUpdate=await supabase.from("lab_experiments").update({packaging_image_path:formulation.packaging_image_path}).eq("id",experimentId);if(imageUpdate.error)throw imageUpdate.error;}
        dialog.close();notify(show,"Lote experimental único criado: "+val(form,"lot_units")+" unidade(s) de "+val(form,"unit_net_content")+" "+(formulation.target_batch_unit||"")+" previstas. Foi criado um único experimento, com matérias-primas e lotes rastreados; o envase ficará para uma etapa posterior. A fórmula original foi preservada.");
        document.dispatchEvent(new CustomEvent("lab:experiments-refresh",{detail:{id:experimentId}}));
      }catch(error){notify(show,"Não foi possível criar o experimento ou baixar o estoque: "+error.message,"erro");}
      finally{if(submit){submit.disabled=false;submit.textContent="Revisar experimento e estoque";}}
    };
    await reloadProcessMethods();
     const methodSelect=form.querySelector("[data-method-select]");
     if(methodSelect&&!Array.from(methodSelect.options).some(option=>option.value==="Maturação"))methodSelect.add(new Option("Maturação","Maturação"));
     if(methodSelect){
       methodSelect.value=usesConfiguredMaturation?(maturationWorkflow.method||"Maturação"):(formulation.method||"");
       if(!methodSelect.dataset.maturationChangeBound){methodSelect.addEventListener("change",applyMaturationSelection);methodSelect.dataset.maturationChangeBound="true";}
       applyMaturationSelection();
     }
     dialog.showModal();
  }

  $("#formulation-category-filter")?.addEventListener("change",renderFormulations);
  $("#form-formulation").addEventListener("submit",async ev=>{
    ev.preventDefault();const f=ev.currentTarget;if(val(f,"method")==="__other__")return notify(show,"Use “＋ Adicionar método” para cadastrar e selecionar um novo método.","erro");const code=val(f,"code")||"FORM-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,5).toUpperCase();
    const lines=val(f,"ingredients").split("\n").map(x=>x.trim()).filter(Boolean).map((line,i)=>{const p=line.split("|").map(x=>x.trim());return {ingredient_name_snapshot:p[0]||"Ingrediente",percentage:Number(p[1]||0),phase:p[2]||null,function:p[3]||null,sort_order:i};});
    if(!lines.length)return notify(show,"Inclua ao menos um ingrediente no formato indicado.","erro");
    if(lines.some(x=>!Number.isFinite(x.percentage)||x.percentage<0||x.percentage>100))return notify(show,"Confira os percentuais dos ingredientes (0 a 100).","erro");
    const total=lines.reduce((s,x)=>s+x.percentage,0);
    if(Math.abs(total-100)>0.01&&!confirm("A soma da fórmula está em "+numberBR(total)+"%. Deseja salvar mesmo assim?"))return;
    const {data,error}=await supabase.from("lab_formulations").insert({code,name:val(f,"name"),method:val(f,"method")||null,objective:val(f,"objective")||null,formulation_type:val(f,"formulation_type")||null,category:val(f,"category")||null,target_batch_quantity:val(f,"batch_quantity")?Number(val(f,"batch_quantity")):null,target_batch_unit:val(f,"batch_unit"),process_description:val(f,"process_description")||null,packaging:val(f,"packaging")||null,notes:val(f,"notes")||null,created_by:userId}).select().single();
    if(error)return notify(show,"Não foi possível criar a formulação: "+error.message,"erro");
    const {error:ingError}=await supabase.from("lab_formulation_ingredients").insert(lines.map(x=>({...x,formulation_id:data.id,unit:"%",created_at:new Date().toISOString()})));
    if(ingError)return notify(show,"Formulação criada, mas houve falha ao salvar ingredientes: "+ingError.message,"erro");
    const packageFile=f.elements.packaging_image?.files?.[0];if(packageFile){try{await uploadPackagingImage(data.id,packageFile);}catch(imageError){notify(show,"Formulação criada, mas a imagem não foi enviada: "+imageError.message,"erro");}}
    f.reset();await reloadFormulations();notify(show,"Formulação "+code+" v1 cadastrada.");
  });
  $("[data-formulations]").closest(".lab-card").addEventListener("change",async ev=>{
    const category=ev.target.closest("[data-formula-category]");if(category){const {error}=await supabase.from("lab_formulations").update({category:category.value||null}).eq("id",category.dataset.formulaCategory);if(error){notify(show,"Não foi possível classificar a fórmula: "+error.message,"erro");return;}await reloadFormulations();notify(show,"Categoria da formulação atualizada.");return;}const upload=ev.target.closest("[data-formula-package-upload]");if(!upload)return;
    const file=upload.files?.[0];if(!file)return;upload.disabled=true;
    try{await uploadPackagingImage(upload.dataset.formulaPackageUpload,file);await reloadFormulations();await openFormulation(upload.dataset.formulaPackageUpload);notify(show,"Imagem da embalagem salva e vinculada à formulação.");}
    catch(error){notify(show,"Não foi possível enviar a imagem: "+error.message,"erro");}
    finally{upload.disabled=false;}
  });
  $("[data-formulations]").closest(".lab-card").addEventListener("click",async ev=>{
    const open=ev.target.closest("[data-formula-open]");const close=ev.target.closest("[data-formula-close]");
    const createExperiment=ev.target.closest("[data-formula-create-experiment]");
    const pdf=ev.target.closest("[data-formula-pdf]");const clone=ev.target.closest("[data-formula-version]");
    const remove=ev.target.closest("[data-formula-delete]");
    if(open){await openFormulation(open.dataset.formulaOpen);return;}
    if(createExperiment){try{await startExperimentFromFormulation(createExperiment.dataset.formulaCreateExperiment);}catch(error){notify(show,"Não foi possível preparar a conversão: "+error.message,"erro");}return;}
    if(close){$("[data-formula-viewer]").hidden=true;return;}
    if(pdf){await pdfFormulation(pdf.dataset.formulaPdf);return;}
    if(remove){
      const target=state.formulations.find(x=>x.id===remove.dataset.formulaDelete);if(!target)return;
      if(!confirm('Excluir definitivamente a fórmula '+target.code+' v'+target.version+' — '+target.name+'? Os ingredientes e verificações de qualidade vinculados também serão excluídos. Esta ação não pode ser desfeita.'))return;
      const {data:deletion,error}=await supabase.rpc("lab_delete_formulation_safely",{p_formulation_id:target.id});
      if(error)return notify(show,"Não foi possível excluir a fórmula: "+error.message,"erro");
      if(!$("[data-formula-viewer]").hidden&&$("[data-formula-viewer-title]").textContent.startsWith(target.code+" ·"))$("[data-formula-viewer]").hidden=true;
      await reloadFormulations();notify(show,"Fórmula excluída com segurança. "+(deletion?.batches_deleted||0)+" lote(s) apenas planejado(s) e "+(deletion?.pending_assessments_deleted||0)+" avaliação(ões) pendente(s) removidos.");
      return;
    }
    if(!clone)return;
    const source=state.formulations.find(x=>x.id===clone.dataset.formulaVersion);if(!source)return;
    const {data:ingredients,error:readError}=await supabase.from("lab_formulation_ingredients").select("*").eq("formulation_id",source.id).order("sort_order");
    if(readError)return notify(show,"Falha ao ler ingredientes: "+readError.message,"erro");
    const {data:newVersion,error}=await supabase.from("lab_formulations").insert({code:source.code,name:source.name,version:source.version+1,previous_version_id:source.id,objective:source.objective,formulation_type:source.formulation_type,category:source.category||null,method:source.method||null,target_batch_quantity:source.target_batch_quantity,target_batch_unit:source.target_batch_unit,process_description:source.process_description,method:source.method||null,packaging:source.packaging,packaging_image_path:source.packaging_image_path||null,status:"draft",notes:source.notes,created_by:userId}).select().single();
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

  initFormulationDevelopment({supabase,userId,show});
  await Promise.all([reloadMaterials(),reloadExperiments(),reloadReferences(),reloadLots(),reloadFormulations(),reloadStudies()]);
  fillQualityTarget();await reloadQuality();await reloadCalculationHistory();
}
