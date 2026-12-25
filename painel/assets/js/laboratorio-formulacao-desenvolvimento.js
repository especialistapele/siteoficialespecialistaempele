const $ = (s, root=document) => root.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const br = v => v ? new Date(v+"T12:00:00").toLocaleDateString("pt-BR") : "—";
const isoDate = d => {const x=new Date(d);return x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0");};
const plusDays = (date,days) => {if(!date)return "";const d=new Date(date+"T12:00:00");d.setDate(d.getDate()+Number(days||0));return isoDate(d);};
const field = (label,name,value="",type="text",extra="") => '<div class="lab-field"><label>'+label+'</label><input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></div>';
const select = (label,name,options,value="") => '<div class="lab-field"><label>'+label+'</label><select name="'+name+'">'+options.map(x=>'<option value="'+esc(x[0])+'" '+(x[0]===value?'selected':'')+'>'+esc(x[1])+'</option>').join("")+'</select></div>';
const textarea = (label,name,value="",full=true) => '<div class="lab-field '+(full?'full':'')+'"><label>'+label+'</label><textarea name="'+name+'">'+esc(value)+'</textarea></div>';
const getForm = form => Object.fromEntries(new FormData(form).entries());

export function initFormulationDevelopment({supabase,userId,show}) {
  const notify=(message,type="sucesso")=>show(message,type);
  async function signedPhoto(path){if(!path)return "";const {data,error}=await supabase.storage.from("laboratorio-digital").createSignedUrl(path,3600);if(error)throw error;return data?.signedUrl||"";}
  async function loadBatch(formulationId){const {data,error}=await supabase.from("lab_formulation_batches").select("*").eq("formulation_id",formulationId).order("created_at",{ascending:false}).limit(1).maybeSingle();if(error)throw error;return data;}
  async function loadAssessments({formulationId,experimentId,batchId}){let q=supabase.from("lab_formulation_assessments").select("*").eq("batch_id",batchId).order("created_at",{ascending:true});q=experimentId?q.eq("experiment_id",experimentId):q.eq("formulation_id",formulationId);const {data,error}=await q;if(error)throw error;return data||[];}
  function batchCard(batch,formulation,experimentId=""){
    const expected=batch?.maturation_started_at?plusDays(batch.maturation_started_at,batch.maturation_days||6):"";
    const now=isoDate(new Date());
    const available=Boolean(expected&&now>=expected);
    return '<section class="lab-card" data-dev-batch="'+esc(batch.id)+'"><h3>Lote e maturação</h3><p class="lab-muted">Lote planejado: '+Number(batch.planned_quantity||50)+' '+esc(batch.planned_unit||"g")+' · '+Number(batch.planned_quantity||50)/50+' unidades nominais de 50 g · sem filtração</p>'+(batch.experiment_id?'<p><span class="lab-chip">Transformado em experimento</span> <button type="button" data-dev-open-experiment="'+esc(batch.experiment_id)+'">Abrir experimento vinculado</button></p>':'<p><button type="button" class="btn-p btn-p-dourado" data-dev-create-experiment>Transformar fórmula em experimento</button></p>')+'<form class="lab-form-grid" data-dev-batch-form>'+
      field("Código do lote","batch_code",batch.batch_code||"")+
      field("Data de fabricação","manufacture_date",batch.manufacture_date||"","date")+
      field("Início da maturação","maturation_started_at",batch.maturation_started_at||"","date")+
      field("Período de maturação (dias)","maturation_days",batch.maturation_days||6,"number",'min="1" max="365" required')+
      field("Validade (preencher após definição técnica)","expiry_date",batch.expiry_date||"","date")+
      field("Responsável pela fabricação","manufacture_responsible",batch.manufacture_responsible||"")+
      '<div class="lab-field"><label>Condições de armazenamento</label><input name="storage_conditions" value="'+esc(batch.storage_conditions||"")+'"></div>'+
      textarea("Observações","notes",batch.notes||"")+
      '<div class="lab-field full"><p class="lab-detail"><strong>Primeira avaliação prevista:</strong> <span data-dev-due>'+br(expected)+'</span><br><strong>Situação:</strong> <span data-dev-status>'+(!batch.maturation_started_at?"Aguardando início da maturação":available?"Avaliação disponível":"Aguardando maturação")+'</span></p></div>'+
      '<div class="lab-field full lab-actions"><button type="submit" class="btn-p btn-p-dourado">Salvar dados do lote</button></div></form></section>';
  }
  const visualFields=[
    ["container_opened_at","Data de abertura do recipiente","date"],["appearance","Aparência geral","text"],["color","Coloração","text"],["texture","Textura","text"],
    ["visual_uniformity","Uniformidade visual","select"],["lumps","Presença de grumos","select"],
    ["phase_separation","Presença de separação de fases","select"],["visible_changes","Alterações visíveis","text"],
    ["overall_appearance","Aspecto geral da preparação","text"],["homogeneous","A preparação apresenta aspecto homogêneo?","select"],
    ["texture_uniform","A textura está uniforme?","select"],["regional_differences","Diferenças visíveis entre regiões","select"],
    ["component_separation","Sinais de separação dos componentes","select"],["conclusion","Conclusão da avaliação","select"]
  ];
  const olfactoryFields=[
    ["intensity","Intensidade do aroma","text"],["predominant","Característica predominante","text"],
    ["orange_perception","Percepção do aroma de lavanda","text"],["aromatic_balance","Equilíbrio entre lavanda e baunilha","text"],
    ["unwanted_odors","Presença de odores indesejados","text"],["changes","Alterações percebidas em relação ao aroma esperado","text"],
    ["conclusion","Conclusão da avaliação olfativa","select"]
  ];
  const responseOptions=[["","Selecione…"],["Satisfatório","Satisfatório"],["Necessita acompanhamento","Necessita acompanhamento"],["Insatisfatório","Insatisfatório"],["Não avaliado","Não avaliado"]];
  function financeCard(batch){
    const acquisition=batch.acquisition_costs||{},direct=batch.direct_costs||{},commercial=batch.commercial_plan||{};
    const money=v=>"R$ "+Number(v||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
    const sale=Number(commercial.sale_price_brl??49.90),fee=Number(commercial.partner_commission_brl??sale*Number(commercial.partner_commission_percent??20)/100),net=Number(commercial.manufacturer_net_brl??sale-fee),profit=Number(commercial.estimated_profit_per_unit_brl??net-Number(direct.per_unit_brl??7.86)),roi=Number(commercial.estimated_return_percent??(Number(direct.per_unit_brl??7.86)?profit/Number(direct.per_unit_brl??7.86)*100:0)),projection=commercial.projection_10||{revenue_brl:sale*10,commission_brl:fee*10,net_brl:net*10,direct_cost_brl:Number(direct.lot_10_units_brl??78.62),profit_brl:net*10-Number(direct.lot_10_units_brl??78.62)};
    const acqItems=(acquisition.items||[]).map(x=>'<li>'+esc(x.name)+': '+esc(x.quantity)+' — '+money(x.cost_brl)+'</li>').join("");
    const directItems=(direct.items||[]).map(x=>'<li>'+esc(x.name)+': '+money(x.cost_brl)+'</li>').join("");
    return '<section class="lab-card"><h3>Custos, investimento e precificação</h3><div class="lab-grid"><div class="lab-stat"><small>Investimento de aquisição</small><strong>'+money(acquisition.total_brl||182.79)+'</strong></div><div class="lab-stat"><small>Custo direto estimado por pote</small><strong>'+money(direct.per_unit_brl||7.86)+'</strong></div><div class="lab-stat"><small>Custo direto estimado do lote</small><strong>'+money(direct.lot_10_units_brl||78.62)+'</strong></div></div><div class="lab-grid"><div class="lab-stat"><small>Comissão por unidade</small><strong>'+money(fee)+'</strong></div><div class="lab-stat"><small>Líquido da fabricante</small><strong>'+money(net)+'</strong></div><div class="lab-stat"><small>Lucro estimado por pote</small><strong>'+money(profit)+'</strong></div><div class="lab-stat"><small>Retorno sobre custo direto</small><strong>'+roi.toLocaleString("pt-BR",{maximumFractionDigits:1})+'%</strong></div></div><p><strong>Projeção para 10 potes:</strong> Faturamento '+money(projection.revenue_brl)+' · comissão '+money(projection.commission_brl)+' · líquido '+money(projection.net_brl)+' · custo direto '+money(projection.direct_cost_brl)+' · lucro '+money(projection.profit_brl)+'.</p><div class="lab-form-grid"><div class="lab-field"><strong>Matérias-primas e embalagens adquiridas</strong><ul>'+acqItems+'</ul></div><div class="lab-field"><strong>Custos diretos proporcionais por unidade</strong><ul>'+directItems+'</ul></div></div><form class="lab-form-grid" data-dev-finance-form>'+
      field("Preço de venda por pote (R$)","sale_price_brl",commercial.sale_price_brl??49.90,"number",'min="0" step="0.01"')+
      field("Comissão da parceira (%)","partner_commission_percent",commercial.partner_commission_percent??20,"number",'min="0" max="100" step="0.01"')+
      field("Investimento total de aquisição (R$)","acquisition_total_brl",acquisition.total_brl??182.79,"number",'min="0" step="0.01"')+
      field("Custo direto por pote (R$)","direct_cost_per_unit_brl",direct.per_unit_brl??7.86,"number",'min="0" step="0.01"')+
      field("Custo direto do lote de 10 potes (R$)","direct_cost_lot_brl",direct.lot_10_units_brl??78.62,"number",'min="0" step="0.01"')+
      '<div class="lab-field full"><button type="submit" class="btn-p btn-p-dourado">Salvar custos e precificação</button></div></form>'+
      '<p class="lab-muted">Valores informados são estimativas; rótulos, lacres, frete, mão de obra, perdas, testes e regularização não estão incluídos. A avaliação sensorial e os 6 dias de maturação não comprovam segurança, estabilidade ou autorização de comercialização.</p></section>';
  }
  function assessmentForm(type,record,available){
    const visual=type==="visual_homogeneity",title=visual?"Análise 01 — Avaliação Visual e Homogeneização":"Análise 02 — Avaliação Olfativa";
    const fields=visual?visualFields:olfactoryFields,results=record?.results||{};
    const controls=fields.map(([name,label,kind])=>kind==="select"?select(label,name,responseOptions,results[name]||""):field(label,name,results[name]||"",kind==="date"?"date":"text")).join("");
    return '<section class="lab-eval" data-dev-assessment="'+type+'" data-assessment-id="'+esc(record?.id||"")+'"><h4>'+title+'</h4>'+
      '<form class="lab-form-grid" data-dev-assessment-form>'+
      field("Data da avaliação","evaluated_at",record?.evaluated_at?record.evaluated_at.slice(0,10):"","date",available?"":"disabled")+
      field("Responsável pela avaliação","responsible",record?.responsible||"","text",available?"":"disabled")+
      field("Tempo decorrido desde a fabricação (dias)","elapsed_days",record?.elapsed_days??"","number",available?'min="0"':'disabled')+
      '<div class="lab-field"><label>Status do registro</label><select name="status" '+(available?"":"disabled")+'>'+[["pending","Pendente"],["completed","Concluída"],["not_evaluated","Não avaliada"]].map(x=>'<option value="'+x[0]+'" '+((record?.status||"pending")===x[0]?'selected':'')+'>'+x[1]+'</option>').join("")+'</select></div>'+
      controls+textarea(visual?"Observações adicionais":"Observações olfativas livres","notes",record?.notes||"")+
      (visual?'<div class="lab-field full"><label>Fotografias da preparação</label><input name="photos" type="file" accept="image/*" multiple '+(available?"":"disabled")+'></div>':'')+
      '<div class="lab-field full lab-actions"><button type="submit" class="btn-p btn-p-dourado" '+(available?"":"disabled")+'>'+(record?.id?"Salvar alterações":"Salvar avaliação")+'</button></div></form>'+
      (record?.photo_paths?.length?'<div class="lab-actions" data-dev-photos>'+record.photo_paths.map((p,i)=>'<span class="lab-muted">Foto '+(i+1)+'</span>').join("")+'</div>':'')+
      (record?.created_at?'<p class="lab-muted">Registro criado em '+new Date(record.created_at).toLocaleString("pt-BR")+' · alterações auditadas</p>':'')+'</section>';
  }
  function decisionCard(batch,canDecide){
    const current=batch.commercial_plan?.technical_decision||"";
    return '<section class="lab-card"><h3>Decisão técnica para envase</h3><p class="lab-muted">A conclusão das análises não aprova automaticamente o produto. Registre uma decisão explícita.</p><form class="lab-form-grid" data-dev-decision-form>'+select("Decisão técnica","technical_decision",[["","Selecione…"],["approved","Aprovado para envase"],["adjustments","Necessita de ajustes"],["observation","Manter em observação"],["rejected","Reprovado para envase"]],current)+textarea("Justificativa da decisão","technical_decision_notes",batch.commercial_plan?.technical_decision_notes||"")+'<div class="lab-field full"><button type="submit" class="btn-p btn-p-dourado" '+(canDecide?"":"disabled")+'>Salvar decisão técnica</button></div></form></section>';
  }
  function fillingForm(batch,records,experimentId="",canFill=false){
    const last=records?.[0];
    return '<section class="lab-card" data-dev-filling><h3>Etapa posterior — Envase do Lote</h3><p class="lab-muted">Não há filtração neste processo. O envase só é liberado após 6 dias completos de maturação e conclusão das avaliações visual e olfativa.</p>'+(canFill?'<p class="lab-chip">Pré-requisitos de maturação e avaliações atendidos. A decisão técnica ainda é necessária.</p>':'<p class="lab-empty">Envase bloqueado: aguarde a maturação e conclua as duas avaliações com status “Concluída”.</p>')+'<form class="lab-form-grid" data-dev-filling-form>'+
      field("Data do envase","filling_date",last?.filling_date||"","date")+
      field("Massa total disponível (g)","total_mass_available",last?.total_mass_available??"","number",'min="0" step="0.001"')+
      field("Quantidade de potes envasados","filled_count",last?.filled_count??"","number",'min="0" step="1"')+
      field("Peso efetivo por pote (g)","unit_weight",last?.unit_weight??50,"number",'min="0" step="0.001"')+
      field("Perdas durante o processo (g)","losses",last?.losses??"","number",'min="0" step="0.001"')+
      field("Responsável pelo envase","responsible",last?.responsible||"")+
      textarea("Observações do envase","observations",last?.observations||"")+
      '<div class="lab-field full lab-actions"><button type="submit" class="btn-p btn-p-dourado" '+(canFill?"":"disabled")+'>Salvar registro de envase</button></div></form></section>';
  }
  function planningCard(formulation){
    return '<section class="lab-card" data-dev-planner><h3>Planejar lote de produção</h3><p class="lab-muted">Escala a fórmula original sem alterá-la. O planejamento não consome estoque nem confirma fabricação.</p><form class="lab-form-grid" data-dev-plan-form>'+
      field("Quantidade de bisnagas de 50 g","unit_count",10,"number",'min="1" max="500" step="1" required')+
      '<div class="lab-field full"><p class="lab-detail" data-dev-plan-summary>Informe a quantidade para calcular ingredientes, embalagem e custos estimados.</p></div><div class="lab-field full"><button type="submit" class="btn-p btn-p-dourado">Criar planejamento do lote</button></div></form></section>';
  }
  async function createPlan(host,formulation){
    const form=host.querySelector("[data-dev-plan-form]");if(!form)return;
    form.addEventListener("submit",async ev=>{
      ev.preventDefault();const units=Math.floor(Number(getForm(form).unit_count));
      if(!Number.isInteger(units)||units<1||units>500)return notify("Informe entre 1 e 500 unidades.","erro");
      const {data:ingredients,error}=await supabase.from("lab_formulation_ingredients").select("id,raw_material_id,ingredient_name_snapshot,quantity,unit,sort_order").eq("formulation_id",formulation.id).order("sort_order");
      if(error)return notify("Não foi possível carregar a composição: "+error.message,"erro");
      if(!ingredients?.length)return notify("A fórmula não possui ingredientes cadastrados.","erro");
      const ids=ingredients.map(x=>x.raw_material_id).filter(Boolean);
      const stockQuery=await supabase.from("lab_raw_materials").select("id,name,stock_quantity,stock_unit,purchase_price,purchase_pack_quantity").in("id",ids);
      if(stockQuery.error)return notify("Não foi possível consultar o estoque: "+stockQuery.error.message,"erro");
      const stock=new Map((stockQuery.data||[]).map(x=>[x.id,x]));
      const scaled=ingredients.map(x=>{const qty=Number(x.quantity)*units,mat=stock.get(x.raw_material_id);const sameUnit=mat&&String(mat.stock_unit||"").toLowerCase()===String(x.unit||"").toLowerCase();const cost=sameUnit&&Number(mat.purchase_pack_quantity)>0?qty*Number(mat.purchase_price||0)/Number(mat.purchase_pack_quantity):null;return {name:x.ingredient_name_snapshot,raw_material_id:x.raw_material_id,per_unit:Number(x.quantity),unit:x.unit,quantity:qty,stock_quantity:mat?Number(mat.stock_quantity):null,stock_unit:mat?.stock_unit||null,stock_sufficient:sameUnit?Number(mat.stock_quantity)>=qty:null,cost_brl:cost,unit_compatible:sameUnit};});
      const unresolved=scaled.filter(x=>x.cost_brl===null);
      const ingredientCost=scaled.reduce((sum,x)=>sum+(x.cost_brl||0),0);
      const {data:packaging,error:packError}=await supabase.from("commercial_stock_products").select("id,name,unit,cost_price,stock_quantity").eq("sku","EMB-BISNAGA-DESOD-50G").maybeSingle();
      if(packError)return notify("Não foi possível consultar as embalagens: "+packError.message,"erro");
      const packagingCost=packaging?Number(packaging.cost_price||0)*units:null;
      const shortages=scaled.filter(x=>x.stock_sufficient===false);
      const stockWarnings=scaled.filter(x=>x.stock_sufficient===null);
      const totalKnownCost=ingredientCost+(packagingCost??0);const unitCost=(totalKnownCost)/units;if(!packaging)unresolved.push({name:"Bisnaga transparente para desodorante 50 g"});
      const code=(formulation.code||"FORMULA")+"-LOTE-"+Date.now().toString().slice(-8);
      const plan={unit_count:units,unit_net_content:50,unit_net_unit:"g",total_quantity:units*50,total_unit:"g",scale_factor:units,ingredients:scaled,ingredient_cost_brl:ingredientCost,packaging:{product_id:packaging?.id||null,name:packaging?.name||"Bisnaga transparente para desodorante 50 g",quantity:units,unit_cost_brl:Number(packaging?.cost_price||0),total_cost_brl:packagingCost,stock_quantity:packaging?Number(packaging.stock_quantity):null},estimated_unit_cost_brl:unresolved.length?null:unitCost,estimated_total_cost_brl:unresolved.length?null:totalKnownCost,unresolved_cost_items:unresolved.map(x=>x.name),stock_shortages:shortages.map(x=>x.name),stock_unit_review:stockWarnings.map(x=>x.name),inventory_decrement:"Somente após confirmação de produção e envase."};
      const payload={formulation_id:formulation.id,batch_code:code,planned_quantity:units*50,planned_unit:"g",maturation_days:6,status:"planned",acquisition_costs:{items:scaled.map(x=>({name:x.name,quantity:x.quantity+" "+x.unit,cost_brl:x.cost_brl})),total_brl:ingredientCost+packagingCost},direct_costs:{items:scaled.map(x=>({name:x.name,cost_brl:x.cost_brl})).concat([{name:"Bisnaga 50 g",cost_brl:packagingCost}]),per_unit_brl:unresolved.length?null:unitCost,lot_10_units_brl:unresolved.length?null:unitCost*10},commercial_plan:{unit_count:units,packaging:plan.packaging,production_plan:plan},notes:"Planejamento criado sem baixa de estoque. Custos incompletos quando a unidade de compra e a unidade de fórmula não coincidem; validar densidade/conversão antes da produção."};
      const inserted=await supabase.from("lab_formulation_batches").insert(payload).select("*").single();
      if(inserted.error)return notify("Não foi possível criar o planejamento: "+inserted.error.message,"erro");
      const warning=[!packaging?"Embalagem não encontrada no estoque comercial; custo e baixa permanecem pendentes.":"",packaging&&Number(packaging.stock_quantity)<units?"Embalagens insuficientes para o lote planejado.":"",shortages.length?"Estoque insuficiente: "+shortages.map(x=>x.name).join(", "):"",unresolved.length?"Custo pendente por unidade/conversão não validada: "+unresolved.map(x=>x.name).join(", "):"",stockWarnings.length?"Unidade de estoque requer conferência: "+stockWarnings.map(x=>x.name).join(", "):""].filter(Boolean).join(" ");
      notify("Planejamento criado para "+units+" bisnaga(s), sem baixa de estoque. "+warning,warning?"aviso":"sucesso");
      await renderHost(host,{formulation});
    });
  }
  async function renderHost(host,{formulation,experiment}){
    try{
      host.querySelector("[data-development-workflow]")?.remove();
      const formulationId=formulation?.id||experiment?.formulation_id;
      const batch=experiment?.formulation_batch_id
        ? (await supabase.from("lab_formulation_batches").select("*").eq("id",experiment.formulation_batch_id).single()).data
        : await loadBatch(formulationId);
      if(!batch){if(formulation){host.insertAdjacentHTML("beforeend",'<div data-development-workflow>'+planningCard(formulation)+'</div>');await createPlan(host,formulation);}else host.insertAdjacentHTML("beforeend",'<div class="lab-empty">Nenhum lote de desenvolvimento vinculado.</div>');return;}
      const linkedExperimentId=experiment?.id||batch.experiment_id||null;
      const records=await loadAssessments({formulationId,experimentId:linkedExperimentId,batchId:batch.id});
      if(batch.experiment_id){const convertButton=host.querySelector("[data-formula-create-experiment]");if(convertButton){convertButton.disabled=true;convertButton.textContent="Experimento já criado para este lote";}}
      const due=batch.maturation_started_at?plusDays(batch.maturation_started_at,batch.maturation_days||6):"";
      const available=Boolean(due&&isoDate(new Date())>=due);
      const fillingQuery=await supabase.from("lab_formulation_fillings").select("*").eq("batch_id",batch.id).order("created_at",{ascending:false}).limit(1);
      if(fillingQuery.error)throw fillingQuery.error;
      const visual=records.filter(x=>x.analysis_type==="visual_homogeneity").at(-1);
      const olfactory=records.filter(x=>x.analysis_type==="olfactory").at(-1);
      const assessmentsReady=Boolean(visual?.status==="completed"&&olfactory?.status==="completed");
      const canDecide=Boolean(available&&assessmentsReady);
      const decisionApproved=batch.commercial_plan?.technical_decision==="approved";
      const canFill=Boolean(canDecide&&decisionApproved);
      const history=records.length?'<div class="lab-card"><h3>Histórico cronológico das análises</h3>'+records.map(x=>'<div class="lab-diary-entry"><strong>'+esc(x.analysis_type==="visual_homogeneity"?"Avaliação visual e homogeneização":"Avaliação olfativa")+'</strong><span class="lab-muted"> · '+br(x.evaluated_at?.slice(0,10))+' · '+esc(x.status)+'</span><p>'+esc(x.notes||"Sem observações")+'</p></div>').join("")+'</div>':'';
      if(experiment){Array.from(host.querySelectorAll(".lab-card")).forEach(card=>{const heading=card.querySelector("h3");if(heading&&["Cronograma do experimento","Calendário das avaliações olfativas"].includes(heading.textContent.trim()))card.remove();});const planBlock=Array.from(host.querySelectorAll(".lab-detail")).find(node=>node.textContent.includes("Planejamento das etapas:"));planBlock?.remove();}
      host.insertAdjacentHTML("beforeend",'<div data-development-workflow>'+batchCard(batch,formulation||experiment.formulation_snapshot||{},experiment?.id||"")+financeCard(batch)+
        '<section class="lab-card"><h3>Acompanhamento e Análises da Formulação</h3><p class="lab-muted">Os formulários ficam disponíveis somente após 6 dias completos contados do início real da maturação. Nenhum resultado é preenchido automaticamente.</p>'+
        assessmentForm("visual_homogeneity",visual,available)+assessmentForm("olfactory",olfactory,available)+'</section>'+
        decisionCard(batch,canDecide)+fillingForm(batch,fillingQuery.data||[],experiment?.id||"",canFill)+history+'</div>');
      const root=host.querySelector("[data-development-workflow]");
      root.querySelector("[data-dev-finance-form]").addEventListener("submit",async ev=>{
        ev.preventDefault();const d=getForm(ev.currentTarget);
        const price=Number(d.sale_price_brl),commission=Number(d.partner_commission_percent),acquisitionTotal=Number(d.acquisition_total_brl),unitCost=Number(d.direct_cost_per_unit_brl),lotCost=Number(d.direct_cost_lot_brl);
        if(!(price>=0&&commission>=0&&commission<=100&&acquisitionTotal>=0&&unitCost>=0&&lotCost>=0))return notify("Revise os valores de preço, comissão e custos.","erro");
        const fee=price*commission/100,net=price-fee,profit=net-unitCost;
        const previous=batch.commercial_plan||{},oldDirect=batch.direct_costs||{};
        const commercial={...previous,sale_price_brl:price,partner_commission_percent:commission,partner_commission_brl:fee,manufacturer_net_brl:net,estimated_profit_per_unit_brl:profit,estimated_return_percent:unitCost?profit/unitCost*100:0,projection_10:{revenue_brl:price*10,commission_brl:fee*10,net_brl:net*10,direct_cost_brl:lotCost,profit_brl:net*10-lotCost},finance_history:[...(previous.finance_history||[]),{saved_at:new Date().toISOString(),previous:{sale_price_brl:previous.sale_price_brl??null,partner_commission_percent:previous.partner_commission_percent??null,acquisition_total_brl:batch.acquisition_costs?.total_brl??null,direct_cost_per_unit_brl:oldDirect.per_unit_brl??null,direct_cost_lot_brl:oldDirect.lot_10_units_brl??null},current:{sale_price_brl:price,partner_commission_percent:commission,acquisition_total_brl:acquisitionTotal,direct_cost_per_unit_brl:unitCost,direct_cost_lot_brl:lotCost}}]};
        const direct={...oldDirect,per_unit_brl:unitCost,lot_10_units_brl:lotCost};
        const acquisitionUpdated={...(batch.acquisition_costs||{}),total_brl:acquisitionTotal};
        const {error}=await supabase.from("lab_formulation_batches").update({commercial_plan:commercial,direct_costs:direct,acquisition_costs:acquisitionUpdated}).eq("id",batch.id);
        if(error)return notify("Não foi possível salvar a precificação: "+error.message,"erro");
        notify("Custos e precificação atualizados. O histórico de alterações foi preservado.");await renderHost(host,{formulation,experiment});
      });
      root.querySelector("[data-dev-open-experiment]")?.addEventListener("click",ev=>document.dispatchEvent(new CustomEvent("lab:open-related-experiment",{detail:{id:ev.currentTarget.dataset.devOpenExperiment}})));
      root.querySelector("[data-dev-decision-form]").addEventListener("submit",async ev=>{
        ev.preventDefault();const d=getForm(ev.currentTarget);
        if(!canDecide)return notify("A decisão só pode ser registrada após os 6 dias e as duas avaliações concluídas.","erro");
        const previous=batch.commercial_plan||{};
        const next={...previous,technical_decision:d.technical_decision||null,technical_decision_notes:d.technical_decision_notes||null,technical_decision_at:new Date().toISOString(),technical_decision_history:[...(previous.technical_decision_history||[]),{decision:previous.technical_decision||null,notes:previous.technical_decision_notes||null,recorded_at:previous.technical_decision_at||null},{decision:d.technical_decision||null,notes:d.technical_decision_notes||null,recorded_at:new Date().toISOString()}]};
        const saved=await supabase.from("lab_formulation_batches").update({commercial_plan:next}).eq("id",batch.id);
        if(saved.error)return notify("Não foi possível salvar a decisão: "+saved.error.message,"erro");
        notify("Decisão técnica registrada no histórico do lote.");
        await renderHost(host,{formulation,experiment});
      });

      root.querySelector("[data-dev-create-experiment]")?.addEventListener("click",async()=>{
        if(!formulation?.id)return notify("A fórmula de origem não foi identificada.","erro");
        if(!batch.maturation_started_at)return notify("Registre o início real da maturação antes de criar o experimento vinculado.","erro");
        const snapshot=batch.commercial_plan?.production_plan||{};
        const formulaSnapshot={code:formulation.code,name:formulation.name,version:formulation.version,ingredients:snapshot.ingredients||[],batch_plan:{units:snapshot.unit_count||1,unit_net_content:50,unit_net_unit:"g",total_quantity:batch.planned_quantity,total_unit:"g",scale_factor:snapshot.scale_factor||1}};
        const code=(formulation.code||"FORMULA")+"-EXP-"+Date.now().toString().slice(-8);
        const insert=await supabase.from("lab_experiments").insert({
          code,title:"Desenvolvimento — "+(formulation.name||"Formulação"),category:formulation.category||null,
          objective:"Avaliar o comportamento físico, visual e olfativo da formulação anidra durante a maturação.",
          hypothesis:"A formulação manterá homogeneidade, consistência e equilíbrio aromático durante o período de maturação.",
          extraction_method:"Desenvolvimento de formulação anidra — sem maceração ou filtração",
          status:"in_progress",created_by:userId,
          formulation_id:formulation.id,formulation_version:formulation.version||1,
          formulation_snapshot:formulaSnapshot,formulation_batch_id:batch.id,
          maceration_start_at:new Date(batch.maturation_started_at+"T12:00:00").toISOString(),
          planned_maceration_days:batch.maturation_days||6,
          formulation_development_plan:{process:{type:"anhydrous_maturation",maturation_days:batch.maturation_days||6},unit_count:snapshot.unit_count||1,inventory_decrement:"Somente após confirmação de produção e envase."}
        }).select("id").single();
        if(insert.error)return notify("Não foi possível criar o experimento: "+insert.error.message,"erro");
        const linked=await supabase.from("lab_formulation_batches").update({experiment_id:insert.data.id}).eq("id",batch.id);
        if(linked.error)return notify("Experimento criado, mas não foi possível vinculá-lo ao lote: "+linked.error.message,"erro");
        notify("Experimento criado e vinculado ao lote, preservando a fórmula original.");
        document.dispatchEvent(new CustomEvent("lab:open-related-experiment",{detail:{id:insert.data.id}}));
      });

      root.querySelector("[data-dev-batch-form]").addEventListener("submit",async ev=>{
        ev.preventDefault();const f=ev.currentTarget,d=getForm(f),start=d.maturation_started_at||null,days=Number(d.maturation_days||6);
        const expected=start?plusDays(start,days):null;
        const payload={batch_code:d.batch_code||null,manufacture_date:d.manufacture_date||null,maturation_started_at:start,maturation_days:days,first_evaluation_due:expected,expiry_date:d.expiry_date||null,manufacture_responsible:d.manufacture_responsible||null,storage_conditions:d.storage_conditions||null,notes:d.notes||null,status:!start?"planned":isoDate(new Date())>=expected?"evaluation_due":"maturing"};
        const {error}=await supabase.from("lab_formulation_batches").update(payload).eq("id",batch.id);
        if(error)return notify("Não foi possível salvar o lote: "+error.message,"erro");
        notify("Dados do lote e cronograma de maturação salvos.");await renderHost(host,{formulation,experiment});
      });
      root.querySelectorAll("[data-dev-assessment]").forEach(section=>{
        section.querySelector("form").addEventListener("submit",async ev=>{
          ev.preventDefault();
          const currentBatch=await supabase.from("lab_formulation_batches").select("maturation_started_at,maturation_days").eq("id",batch.id).single();
          if(currentBatch.error)return notify("Não foi possível validar a maturação: "+currentBatch.error.message,"erro");
          const assessmentDue=currentBatch.data.maturation_started_at?plusDays(currentBatch.data.maturation_started_at,currentBatch.data.maturation_days||6):"";
          if(!assessmentDue||isoDate(new Date())<assessmentDue)return notify("Avaliação bloqueada: aguarde os 6 dias completos de maturação.","erro");
          const form=ev.currentTarget,d=getForm(form),type=section.dataset.devAssessment;
          const results={};(type==="visual_homogeneity"?visualFields:olfactoryFields).forEach(([key])=>{results[key]=d[key]||null;});
          const paths=[...(section.dataset.assessmentId&&((type==="visual_homogeneity"?visual:olfactory)?.photo_paths||[])||[])];
          const files=Array.from(form.elements.photos?.files||[]);
          for(const file of files){if(file.size>8*1024*1024)return notify("Cada fotografia deve ter no máximo 8 MB.","erro");const path="formulacoes/"+formulationId+"/"+batch.id+"/"+type+"/"+Date.now()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");const up=await supabase.storage.from("laboratorio-digital").upload(path,file,{upsert:false,contentType:file.type});if(up.error)return notify("Falha ao enviar fotografia: "+up.error.message,"erro");paths.push(path);}
          const payload={formulation_id:linkedExperimentId?null:formulationId,experiment_id:linkedExperimentId,batch_id:batch.id,analysis_type:type,evaluated_at:d.evaluated_at?new Date(d.evaluated_at+"T12:00:00").toISOString():null,responsible:d.responsible||null,elapsed_days:d.elapsed_days===""?null:Number(d.elapsed_days),status:d.status||"pending",results,notes:d.notes||null,photo_paths:paths,updated_by:userId,created_by:userId};
          const existingId=section.dataset.assessmentId;
          const res=existingId?await supabase.from("lab_formulation_assessments").update(payload).eq("id",existingId):await supabase.from("lab_formulation_assessments").insert(payload);
          if(res.error)return notify("Não foi possível salvar a análise: "+res.error.message,"erro");
          notify("Análise salva no histórico do lote.");await renderHost(host,{formulation,experiment});
        });
      });
      root.querySelector("[data-dev-filling-form]").addEventListener("submit",async ev=>{
        ev.preventDefault();
        const freshBatch=await supabase.from("lab_formulation_batches").select("maturation_started_at,maturation_days,commercial_plan").eq("id",batch.id).single();
        if(freshBatch.error)return notify("Não foi possível validar a maturação: "+freshBatch.error.message,"erro");
        const dueDate=freshBatch.data.maturation_started_at?plusDays(freshBatch.data.maturation_started_at,freshBatch.data.maturation_days||6):"";
        if(!dueDate||isoDate(new Date())<dueDate)return notify("Envase bloqueado: são necessários 6 dias completos de maturação.","erro");
        const freshAssessments=await supabase.from("lab_formulation_assessments").select("analysis_type,status").eq("batch_id",batch.id);
        if(freshAssessments.error)return notify("Não foi possível validar as avaliações: "+freshAssessments.error.message,"erro");
        const completedTypes=new Set((freshAssessments.data||[]).filter(x=>x.status==="completed").map(x=>x.analysis_type));
        if(!completedTypes.has("visual_homogeneity")||!completedTypes.has("olfactory"))return notify("Envase bloqueado: conclua as avaliações visual e olfativa antes de registrar o envase.","erro");
        if(freshBatch.data.commercial_plan?.technical_decision!=="approved")return notify("Envase bloqueado: registre a decisão técnica “Aprovado para envase”.","erro");
        const d=getForm(ev.currentTarget);
        const payload={formulation_id:linkedExperimentId?null:formulationId,experiment_id:linkedExperimentId,batch_id:batch.id,filling_date:d.filling_date||null,total_mass_available:d.total_mass_available===""?null:Number(d.total_mass_available),filled_count:d.filled_count===""?null:Number(d.filled_count),unit_weight:d.unit_weight===""?null:Number(d.unit_weight),unit_weight_unit:"g",losses:d.losses===""?null:Number(d.losses),losses_unit:"g",observations:d.observations||null,responsible:d.responsible||null,created_by:userId};
        const {data:confirmed,error}=await supabase.rpc("confirm_lab_formulation_filling",{p_batch_id:batch.id,p_filling:payload});
        if(error)return notify("Envase não confirmado; nenhuma baixa foi efetivada: "+error.message,"erro");
        notify("Envase confirmado. Matérias-primas, lotes e embalagens foram baixados em uma única operação, com histórico de movimentações.");
        await renderHost(host,{formulation,experiment});
      });
    }catch(error){host.insertAdjacentHTML("beforeend",'<div class="lab-empty">Não foi possível carregar o acompanhamento: '+esc(error.message)+'</div>');}
  }
  document.addEventListener("lab:formulation-viewer-opened",ev=>{
    const host=ev.detail?.host,formulation=ev.detail?.formulation;if(host&&formulation)renderHost(host,{formulation});
  });
  document.addEventListener("lab:experiment-opened",ev=>{
    const host=document.querySelector("[data-experiment-detail]"),experiment=ev.detail?.experiment;
    if(host&&experiment?.formulation_development_plan?.process?.type==="anhydrous_maturation")renderHost(host,{experiment});
  });
}
