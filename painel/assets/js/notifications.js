// notifications.js — centro de notificações do painel administrativo
const DIAS_SEMANA = 7;
const LS_PREFIX = "dq-admin-notificacao-dismissed:";

const ICONES = {
  lead: "👤",
  agenda: "🗓️",
  artigo: "📝",
  resultado: "📸",
  ga4: "📊",
  estoque: "📦",
  laboratorio: "🧪",
  estoque_comercial: "🛍️",
};

function chave(item) {
  return LS_PREFIX + item.id;
}

export function estaDispensada(item) {
  return localStorage.getItem(chave(item)) === "1";
}

export function dispensar(item) {
  localStorage.setItem(chave(item), "1");
}

export function limparDispensadas() {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(LS_PREFIX))
    .forEach((key) => localStorage.removeItem(key));
}

function inicioHoje() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function dataHoraAgendamento(item) {
  const valor = `${item.appointment_date}T${String(item.appointment_time || "00:00:00").slice(0, 8)}`;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatarDataHora(d) {
  if (!d) return "Data não informada";
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatarData(d) {
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function diferencaDias(data) {
  return Math.floor((data - inicioHoje()) / 86400000);
}

function textoRelativoAgenda(d) {
  const dias = diferencaDias(d);
  if (dias === 0) return "Hoje";
  if (dias === 1) return "Amanhã";
  if (dias > 1) return `Em ${dias} dias`;
  return "Próximo atendimento";
}

export async function carregarNotificacoes(supabase) {
  const { data: config, error: configError } = await supabase
    .from("configuracoes")
    .select("notificacoes_leads, notificacoes_agenda, notificacoes_artigos, notificacoes_resultados")
    .eq("id", 1)
    .single();

  if (configError) throw configError;

  const itens = [];
  const hoje = inicioHoje();
  const revisoesGA4 = [
    { id: "ga4:revisao-2026-11-02", dia: "2026-11-02", titulo: "Primeira conferência do Google GA4", descricao: "Verificar se a tag G-YPF8LKST26 começou a registrar usuários, sessões, páginas acessadas e cliques no WhatsApp.", detalhe: "Revisão inicial da coleta — Marketing · Melhorias do site." },
    { id: "ga4:revisao-2026-11-04", dia: "2026-11-04", titulo: "Segunda conferência do Google GA4", descricao: "Comparar os dados com a primeira conferência, avaliar evolução e identificar falhas ou oportunidades de melhoria.", detalhe: "Segunda leitura da coleta — Marketing · Melhorias do site." },
  ];
  revisoesGA4.forEach((lembrete) => { const quando = new Date(lembrete.dia + "T09:00:00"); if (hoje >= quando) itens.push({ ...lembrete, tipo: "ga4", href: "/painel/admin/melhorias-site.html", data: quando, prioridade: "alta" }); });

  if (config.notificacoes_leads) {
    const { data, error } = await supabase
      .from("pre_atendimentos")
      .select("id, full_name, queixa_principal, created_at, status")
      .eq("status", "novo")
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw error;

    (data || []).forEach((lead) => {
      itens.push({
        id: `lead:${lead.id}`,
        tipo: "lead",
        titulo: "Novo lead no pré-atendimento",
        descricao: `${lead.full_name} enviou um pré-atendimento${lead.queixa_principal ? ` sobre ${lead.queixa_principal}` : ""}.`,
        detalhe: `Recebido em ${formatarDataHora(new Date(lead.created_at))}`,
        href: "/painel/admin/pre-atendimentos.html",
        data: new Date(lead.created_at),
        prioridade: "alta",
      });
    });
  }

  if (config.notificacoes_agenda) {
    const { data, error } = await supabase
      .from("appointments")
      .select("id, appointment_date, appointment_time, description, tipo, status, patients(full_name)")
      .in("status", ["agendado", "confirmado"])
      .order("appointment_date", { ascending: true })
      .order("appointment_time", { ascending: true })
      .limit(20);
    if (error) throw error;

    const proximos = (data || [])
      .map((item) => ({ ...item, quando: dataHoraAgendamento(item) }))
      .filter((item) => item.quando && item.quando >= hoje)
      .sort((a, b) => a.quando - b.quando);

    if (proximos[0]) {
      const item = proximos[0];
      itens.push({
        id: `agenda:${item.id}`,
        tipo: "agenda",
        titulo: `Próximo atendimento — ${textoRelativoAgenda(item.quando)}`,
        descricao: item.patients?.full_name || "Paciente sem nome",
        detalhe: `${formatarDataHora(item.quando)}${item.tipo ? ` · ${item.tipo}` : ""}`,
        href: "/painel/admin/agenda.html",
        data: item.quando,
        prioridade: diferencaDias(item.quando) <= 1 ? "alta" : "normal",
      });
    }
  }

  if (config.notificacoes_artigos) {
    const { data, error } = await supabase
      .from("articles")
      .select("id, title, published, published_at, created_at, scheduled_at")
      .limit(100);
    if (error) throw error;

    const artigos = data || [];
    const agendados = artigos
      .filter((item) => !item.published && item.scheduled_at)
      .map((item) => ({ ...item, quando: new Date(item.scheduled_at) }))
      .filter((item) => !Number.isNaN(item.quando.getTime()) && item.quando.getTime() > Date.now())
      .sort((a, b) => a.quando - b.quando);

    const publicados = artigos
      .filter((item) => item.published)
      .slice()
      .sort((a, b) => {
        const da = new Date(a.published_at || a.created_at).getTime();
        const db = new Date(b.published_at || b.created_at).getTime();
        return db - da;
      });

    const ultimo = publicados[0];
    const ultimaData = ultimo ? new Date(ultimo.published_at || ultimo.created_at) : null;

    // Se existe uma publicação futura programada, a meta de conteúdo já está planejada.
    if (!agendados.length && (!ultimaData || (Date.now() - ultimaData.getTime()) >= DIAS_SEMANA * 86400000)) {
      itens.push({
        id: "conteudo:artigo-semanal",
        tipo: "artigo",
        titulo: "Hora de programar um artigo",
        descricao: ultimo ? `O último artigo publicado foi em ${formatarData(ultimaData)} e não há artigo programado.` : "Ainda não há artigo publicado nem publicação programada.",
        detalhe: "Meta: manter pelo menos 1 artigo publicado a cada 7 dias ou já deixar a próxima publicação programada.",
        href: "/painel/admin/blog.html",
        data: ultimaData || hoje,
        prioridade: "alta",
      });
    }
  }

  if (config.notificacoes_resultados) {
    const { data, error } = await supabase
      .from("results")
      .select("id, title, published_at, created_at")
      .eq("published", true)
      .eq("consent_confirmed", true)
      .limit(50);
    if (error) throw error;

    const ordenados = (data || []).slice().sort((a, b) => {
      const da = new Date(a.published_at || a.created_at).getTime();
      const db = new Date(b.published_at || b.created_at).getTime();
      return db - da;
    });
    const ultimo = ordenados[0];
    const ultimaData = ultimo ? new Date(ultimo.published_at || ultimo.created_at) : null;
    if (!ultimaData || (Date.now() - ultimaData.getTime()) >= DIAS_SEMANA * 86400000) {
      itens.push({
        id: "conteudo:resultado-semanal",
        tipo: "resultado",
        titulo: "Hora de publicar um novo resultado",
        descricao: ultimo ? `O último resultado publicado foi em ${formatarData(ultimaData)}.` : "Ainda não há resultado publicado.",
        detalhe: "Meta: pelo menos 1 resultado publicado a cada 7 dias.",
        href: "/painel/admin/resultados.html",
        data: ultimaData || hoje,
        prioridade: "alta",
      });
    }
  }


  // Análises olfativas da segunda etapa: alertar 3 dias antes, no dia previsto e enquanto estiverem atrasadas.
  // O aviso é persistente: só desaparece quando a avaliação for concluída no Laboratório Digital.
  const { data: analises, error: analisesError } = await supabase
    .from("lab_evaluations")
    .select("id, experiment_id, day_after_filtration, due_date, status")
    .eq("status", "pending")
    .order("due_date", { ascending: true });
  if (analisesError) throw analisesError;

  const idsExperimentos = [...new Set((analises || []).map(item => item.experiment_id))];
  let experimentosLab = [];
  if (idsExperimentos.length) {
    const { data, error } = await supabase
      .from("lab_experiments")
      .select("id, code, title, evaluation_alert_days_before")
      .in("id", idsExperimentos);
    if (error) throw error;
    experimentosLab = data || [];
  }
  const mapaExperimentos = new Map(experimentosLab.map(item => [item.id, item]));
  (analises || []).forEach((analise) => {
    const experimento = mapaExperimentos.get(analise.experiment_id) || {};
    const dataAnalise = new Date(`${analise.due_date}T12:00:00`);
    const dias = diferencaDias(dataAnalise);
    const antecedencia = Math.max(0, Number(experimento.evaluation_alert_days_before ?? 3));
    if (dias > antecedencia) return;
    const etapa = Number(analise.day_after_filtration);
    const quando = dias < 0 ? `Atrasada há ${Math.abs(dias)} dia(s)` : dias === 0 ? "Realizar hoje" : `Programada para daqui a ${dias} dia(s)`;
    itens.push({
      id: `laboratorio:avaliacao:${analise.id}`,
      tipo: "laboratorio",
      titulo: `Análise olfativa — ${etapa}º dia`,
      descricao: `${experimento.code || "Experimento"} · ${experimento.title || "Sem título"}`,
      detalhe: `${quando} · Data prevista: ${formatarData(dataAnalise)} · Após a filtragem`,
      href: "/painel/admin/laboratorio.html",
      data: dataAnalise,
      prioridade: dias <= 1 ? "alta" : "normal",
      persistente: true,
    });
  });

  // Validade do Estoque Comercial: módulo independente do Laboratório Digital.
  // Avisos persistentes enquanto houver saldo ativo de produto vencido ou a vencer.
  const { data: produtosComerciais, error: produtosComerciaisError } = await supabase
    .from("commercial_stock_products")
    .select("id, name, sku, stock_quantity, unit, expires_at")
    .eq("active", true)
    .gt("stock_quantity", 0)
    .not("expires_at", "is", null)
    .order("expires_at", { ascending: true });
  if (produtosComerciaisError) throw produtosComerciaisError;

  const hojeLocal = inicioHoje();
  (produtosComerciais || []).forEach((produto) => {
    const partes = String(produto.expires_at).slice(0, 10).split("-").map(Number);
    if (partes.length !== 3 || partes.some((parte) => !Number.isFinite(parte))) return;
    const validade = new Date(partes[0], partes[1] - 1, partes[2]);
    if (Number.isNaN(validade.getTime())) return;
    const dias = Math.round((validade.getTime() - hojeLocal.getTime()) / 86400000);
    if (dias > 30) return;

    const vencido = dias < 0;
    const iminente = !vencido && dias <= 7;
    const situacao = vencido
      ? `Vencido há ${Math.abs(dias)} dia(s)`
      : dias === 0
        ? "Vence hoje"
        : `Vence em ${dias} dia(s)`;
    const validadeFormatada = formatarData(validade);
    const saldo = Number(produto.stock_quantity || 0);
    const unidade = produto.unit || "un";
    itens.push({
      id: `estoque-comercial:validade:${produto.id}:${produto.expires_at}`,
      tipo: "estoque_comercial",
      titulo: vencido
        ? `Produto comercial vencido — ${produto.name}`
        : iminente
          ? `Validade iminente — ${produto.name}`
          : `Produto próximo do vencimento — ${produto.name}`,
      descricao: `${situacao}. Saldo disponível: ${saldo.toLocaleString("pt-BR")} ${unidade}.`,
      detalhe: `Validade: ${validadeFormatada}${produto.sku ? ` · SKU: ${produto.sku}` : ""} · Estoque Comercial`,
      href: "/painel/admin/estoque-comercial.html",
      data: validade,
      prioridade: vencido || iminente ? "alta" : "normal",
      persistente: true,
    });
  });

  // Reprocessamento de materiais esterilizáveis: cria atalhos diretos para abrir um novo ciclo.
  const { data: ciclosEsterilizacao, error: ciclosEsterilizacaoError } = await supabase
    .from("clinic_sterilization_cycles")
    .select("id, item_id, cycle_number, sterilized_at, next_sterilization_due, status")
    .not("next_sterilization_due", "is", null)
    .order("sterilized_at", { ascending: false });
  if (ciclosEsterilizacaoError) throw ciclosEsterilizacaoError;
  const ultimoCicloPorItem = new Map();
  (ciclosEsterilizacao || []).forEach((ciclo) => {
    if (!ultimoCicloPorItem.has(ciclo.item_id)) ultimoCicloPorItem.set(ciclo.item_id, ciclo);
  });
  const ciclosComPrazo = [...ultimoCicloPorItem.values()].filter((ciclo) => {
    if (ciclo.status !== "released") return false;
    const dataPrevista = new Date(`${ciclo.next_sterilization_due}T12:00:00`);
    return !Number.isNaN(dataPrevista.getTime()) && diferencaDias(dataPrevista) <= 30;
  });
  const idsMateriaisEsterilizaveis = [...new Set(ciclosComPrazo.map((ciclo) => ciclo.item_id))];
  let materiaisEsterilizaveis = [];
  if (idsMateriaisEsterilizaveis.length) {
    const { data, error } = await supabase
      .from("clinic_stock_items")
      .select("id, name")
      .eq("category", "esterilizavel")
      .in("id", idsMateriaisEsterilizaveis);
    if (error) throw error;
    materiaisEsterilizaveis = data || [];
  }
  const mapaMateriaisEsterilizaveis = new Map(materiaisEsterilizaveis.map((item) => [item.id, item]));
  ciclosComPrazo.forEach((ciclo) => {
    const material = mapaMateriaisEsterilizaveis.get(ciclo.item_id);
    if (!material) return;
    const dataPrevista = new Date(`${ciclo.next_sterilization_due}T12:00:00`);
    const dias = diferencaDias(dataPrevista);
    const situacao = dias < 0
      ? `Reprocessamento atrasado há ${Math.abs(dias)} dia(s)`
      : dias === 0
        ? "Reprocessamento previsto para hoje"
        : `Nova esterilização prevista em ${dias} dia(s)`;
    itens.push({
      id: `estoque-clinico:esterilizacao:${material.id}:${ciclo.id}`,
      tipo: "estoque",
      titulo: `Esterilização necessária — ${material.name}`,
      descricao: situacao,
      detalhe: `Ciclo #${ciclo.cycle_number} · Data prevista: ${formatarData(dataPrevista)} · Estoque Clínico`,
      href: `/painel/admin/estoque-clinico.html?tab=sterilization&item_id=${encodeURIComponent(material.id)}`,
      data: dataPrevista,
      prioridade: dias <= 7 ? "alta" : "normal",
      persistente: true,
    });
  });

  const [materiasRes, equipamentosRes] = await Promise.all([
    supabase.from("lab_raw_materials").select("id,name,stock_quantity,stock_unit,minimum_stock").eq("active",true),
    supabase.from("lab_equipment").select("id,name,stock_quantity,stock_unit,minimum_stock").eq("active",true),
  ]);
  if (materiasRes.error) throw materiasRes.error;
  if (equipamentosRes.error) throw equipamentosRes.error;
  const estoqueBaixo = [
    ...(materiasRes.data || []).map(x => ({...x, grupo:"Matéria-prima", chave:"materia-prima"})),
    ...(equipamentosRes.data || []).map(x => ({...x, grupo:"Utensílio/material", chave:"utensilio"})),
  ].filter(x => Number(x.stock_quantity || 0) <= Number(x.minimum_stock || 0));
  estoqueBaixo.forEach(item => {
    const saldo = Number(item.stock_quantity || 0), minimo = Number(item.minimum_stock || 0);
    itens.push({id:`estoque:${item.chave}:${item.id}:${saldo}`,tipo:"estoque",titulo:saldo<=0?"Estoque zerado — "+item.name:"Estoque abaixo do mínimo — "+item.name,descricao:`${item.grupo}: ${saldo} ${item.stock_unit}. Limite mínimo: ${minimo} ${item.stock_unit}.`,detalhe:"Atualize o estoque no Laboratório Digital · Controle de estoque.",href:"/painel/admin/laboratorio.html",data:hoje,prioridade:"alta"});
  });
  return itens.sort((a, b) => {
    const peso = { alta: 0, normal: 1 };
    return (peso[a.prioridade] - peso[b.prioridade]) || ((b.data?.getTime?.() || 0) - (a.data?.getTime?.() || 0));
  });
}

function escapeHtml(value) { const el = document.createElement('div'); el.textContent = value == null ? '' : String(value); return el.innerHTML; }

export function renderNotificacao(item) {
  return `
    <article class="notificacao-item notificacao-item--${item.prioridade}" data-notificacao-id="${escapeHtml(item.id)}" data-notificacao-href="${escapeHtml(item.href)}" role="link" tabindex="0" title="Toque para abrir este item" style="cursor:pointer" aria-label="Abrir ${escapeHtml(item.titulo)}">
      <div class="notificacao-item__icone" aria-hidden="true">${ICONES[item.tipo] || "•"}</div>
      <div class="notificacao-item__corpo">
        <div class="notificacao-item__topo">
          <strong>${escapeHtml(item.titulo)}</strong>
          ${item.persistente ? "" : `<button type="button" class="notificacao-item__fechar" data-dispensar-notificacao="${escapeHtml(item.id)}" aria-label="Dispensar">×</button>`}
        </div>
        <p>${escapeHtml(item.descricao)}</p>
        <small>${escapeHtml(item.detalhe)}</small>
        <a class="btn-p btn-p-mini btn-p-fora notificacao-item__acao" href="${escapeHtml(item.href)}">Abrir</a>
      </div>
    </article>`;
}

export function renderResumoNotificacoes(itens) {
  const ativas = itens.filter((item) => !estaDispensada(item));
  if (!ativas.length) return `<div class="notificacoes-vazio"><strong>Tudo em dia.</strong><span>Nenhuma notificação pendente no momento.</span></div>`;
  return ativas.map(renderNotificacao).join("");
}

export function contarAtivas(itens) {
  return itens.filter((item) => !estaDispensada(item)).length;
}

export function ligarDispensas(container, onChange) {
  container.addEventListener("click", (event) => {
    const dismiss = event.target.closest("[data-dispensar-notificacao]");
    if (dismiss) {
      event.preventDefault();
      event.stopPropagation();
      dispensar({ id: dismiss.dataset.dispensarNotificacao });
      dismiss.closest("[data-notificacao-id]")?.remove();
      onChange?.();
      return;
    }
    const card = event.target.closest("[data-notificacao-href]");
    if (!card || event.target.closest("a, button")) return;
    window.location.assign(card.dataset.notificacaoHref);
  });
  container.addEventListener("keydown", (event) => {
    const card = event.target.closest("[data-notificacao-href]");
    if (!card || (event.key !== "Enter" && event.key !== " ")) return;
    if (event.target.closest("a, button")) return;
    event.preventDefault();
    window.location.assign(card.dataset.notificacaoHref);
  });
}
