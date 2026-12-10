// ============================================================
// Gera UMA página HTML estática por artigo do blog publicado,
// em /blog/<slug>.html (buscados direto no Supabase), no mesmo
// esquema de scripts/gerar-paginas-tratamentos.mjs.
//
//   1 artigo publicado = 1 página estática com SEO próprio.
//
// O que este script também faz (veja scripts/lib/conteudo.mjs):
//  - artigo despublicado/excluído  -> a página é apagada (404)
//  - slug alterado                 -> a URL antiga vira redirecionamento
//                                     para a nova (mesmo ID BLOG-xxxxxx)
//  - URL antiga /blog/artigos/<slug>.html -> redirecionamento para /blog/<slug>.html
//  - atualiza a listagem estática em /blog/index.html (links internos
//    rastreáveis pelo Google, sem depender de JavaScript)
//
// Roda pelo GitHub Actions (.github/workflows/atualizar-sitemap.yml)
// e também manualmente:
//
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/gerar-paginas-artigos.mjs
// ============================================================

import {
  SITE, SUPABASE_ANON_KEY, slugifyUrl, escapeHtml, dataBR, dataISO, urlSegura, renderizarConteudo,
  textoPuro, resumir, tituloSeo, buscar, dimensoesImagem, attrDim, cabecalho, rodape, marcadorId,
  sincronizarPastas, injetarLista,
} from "./lib/conteudo.mjs";

export { slugifyUrl };

const PASTA = "blog";
const PASTA_LEGADA = "blog/artigos"; // URL antiga das páginas estáticas de artigo
const AUTOR = { "@type": "Person", name: "Danielle Brito", url: `${SITE}/quemsomos.html` };
const EDITORA = {
  "@type": "Organization", name: "Especialista em Pele", url: `${SITE}/`,
  logo: { "@type": "ImageObject", url: `${SITE}/assets/logo-especialista.webp` },
};

// Ajustes editoriais persistentes para artigos cuja descrição automática
// ou relação de tratamento não está suficientemente específica no registro.
const SEO_ARTIGOS = {
  "controle-da-oleosidade": {
    description: "Saiba como controlar a oleosidade da pele sem ressecar, preservar a barreira cutânea e montar uma rotina de cuidados equilibrada.",
  },
  "como-escolher-um-tratamento-para-melasma": {
    description: "Veja como avaliar o melasma, entender os fatores envolvidos e organizar fotoproteção, tratamento individualizado e manutenção.",
    treatment: { name: "Melasma", slug: "melasma" },
    relatedSlugs: ["melasma-hormonal", "melasma-na-gravidez", "melasma-resistente"],
  },
  "melasma-hormonal": {
    description: "Entenda a relação entre alterações hormonais e melasma, os fatores que também influenciam a pigmentação e os cuidados que merecem atenção.",
    treatment: { name: "Melasma", slug: "melasma" },
    relatedSlugs: ["como-escolher-um-tratamento-para-melasma", "melasma-na-gravidez", "melasma-resistente"],
  },
  "melasma-na-gravidez": {
    description: "Saiba por que o melasma pode surgir na gravidez, como reforçar a fotoproteção e por que produtos e procedimentos exigem avaliação específica nesse período.",
    treatment: { name: "Melasma", slug: "melasma" },
    relatedSlugs: ["como-escolher-um-tratamento-para-melasma", "melasma-hormonal", "melasma-resistente"],
  },
  "melasma-resistente": {
    description: "Entenda por que o melasma pode persistir ou voltar, o que revisar antes de intensificar o tratamento e quando é importante reavaliar o diagnóstico.",
    treatment: { name: "Melasma", slug: "melasma" },
    relatedSlugs: ["como-escolher-um-tratamento-para-melasma", "melasma-hormonal", "melasma-na-gravidez"],
  },
  "rejuvenescimento-facial-ou-harmonizacao": {
    description: "Entenda a diferença entre rejuvenescimento facial e harmonização e conheça uma abordagem focada na saúde, função e qualidade da pele.",
  },
  "o-que-e-regeneracao-cutanea": {
    description: "Entenda o que é regeneração cutânea, como a barreira da pele participa desse processo e quais hábitos apoiam uma rotina de cuidados consciente.",
  },
  "por-que-a-acne-persiste": {
    description: "Descubra por que a acne pode persistir após diferentes tratamentos e quais fatores merecem avaliação para orientar os cuidados da pele.",
    treatment: { name: "Acne", slug: "acne" },
  },
  "acne-e-estresse": {
    description: "Veja como estresse, sono e hábitos podem influenciar a acne e quais cuidados ajudam a proteger a barreira cutânea durante períodos difíceis.",
    treatment: { name: "Acne", slug: "acne" },
    relatedSlugs: ["acne-hormonal-feminina", "por-que-a-acne-persiste", "controle-da-oleosidade"],
  },
  "acne-hormonal-feminina": {
    description: "Entenda sinais que podem acompanhar a acne hormonal feminina, fatores envolvidos e cuidados individualizados para pele acneica.",
    treatment: { name: "Acne", slug: "acne" },
    relatedSlugs: ["acne-e-estresse", "por-que-a-acne-persiste", "controle-da-oleosidade"],
  },
  "barreira-cutanea-danificada": {
    description: "Conheça sinais de uma barreira cutânea danificada, fatores que aumentam a sensibilidade e cuidados para apoiar a recuperação da pele.",
    imageAlt: "Ilustração das camadas protetoras da pele e de um escudo, representando a barreira cutânea.",
    relatedSlugs: ["o-que-e-regeneracao-cutanea", "pele-seca-ou-desidratada", "pele-sensivel-ou-rosacea"],
  },
  "como-escolher-protetor-solar-para-melasma": {
    description: "Saiba como escolher e aplicar protetor solar no melasma, incluindo proteção UVA/UVB, cor, reaplicação e cuidados complementares.",
    imageAlt: "Ilustração de protetor solar sob um sol dourado, representando a fotoproteção no cuidado do melasma.",
    treatment: { name: "Melasma", slug: "melasma" },
    relatedSlugs: ["como-escolher-um-tratamento-para-melasma", "melasma-hormonal", "hiperpigmentacao"],
  },
  "rotina-skincare-pele-adulta": {
    description: "Monte uma rotina de skincare para pele adulta com etapas essenciais de manhã e à noite, sem excesso de produtos ou ativos.",
    imageAlt: "Ilustração de frascos de limpeza, sérum e hidratante organizados para uma rotina de skincare.",
    relatedSlugs: ["controle-da-oleosidade", "erros-na-rotina-de-skincare", "acne-hormonal-feminina"],
  },
  "pele-apos-35-anos": {
    description: "Entenda as mudanças da pele após os 35 anos e como adaptar hidratação, fotoproteção e cuidados de rejuvenescimento com realismo.",
    imageAlt: "Ilustração de rosto com traços suaves e linhas douradas, representando cuidados com a pele ao longo do tempo.",
    treatment: { name: "Rejuvenescimento facial", slug: "rejuvenescimento" },
    relatedSlugs: ["rejuvenescimento-facial-ou-harmonizacao", "o-que-e-regeneracao-cutanea", "linhas-de-expressao"],
  },
  "niacinamida-vitamina-c-acido-hialuronico": {
    description: "Compare niacinamida, vitamina C e ácido hialurônico: para que servem, como escolher formulações e evitar combinações irritantes.",
    imageAlt: "Ilustração de moléculas conectadas, representando ativos cosméticos como niacinamida, vitamina C e ácido hialurônico.",
    relatedSlugs: ["controle-da-oleosidade", "erros-na-rotina-de-skincare", "o-que-e-regeneracao-cutanea"],
  },
  "bakuchiol-beneficios-evidencias": {
    description: "Veja o que estudos indicam sobre bakuchiol, seus possíveis benefícios, limites da evidência e cuidados ao incluir o ativo na rotina.",
    imageAlt: "Ilustração botânica de folhas verdes, representando o bakuchiol e a pesquisa em cosméticos.",
    treatment: { name: "Rejuvenescimento facial", slug: "rejuvenescimento" },
    relatedSlugs: ["rejuvenescimento-facial-ou-harmonizacao", "o-que-e-regeneracao-cutanea", "pele-apos-35-anos"],
  },
  "pele-sensivel-ou-rosacea": {
    description: "Aprenda a diferenciar pele sensível de sinais compatíveis com rosácea e conheça cuidados suaves e situações que pedem avaliação.",
    imageAlt: "Ilustração de rosto com áreas rosadas nas bochechas, representando sensibilidade cutânea e rosácea.",
    treatment: { name: "Rosácea", slug: "rosacea" },
    relatedSlugs: ["barreira-cutanea-danificada", "erros-na-rotina-de-skincare", "o-que-e-regeneracao-cutanea"],
  },
  "cicatrizes-de-acne-manchas-marcas": {
    description: "Entenda a diferença entre manchas, marcas e cicatrizes de acne e por que cada alteração pode exigir uma estratégia diferente.",
    imageAlt: "Ilustração de rosto com marcas pontuais e círculos de destaque, representando marcas e cicatrizes de acne.",
    treatment: { name: "Cicatrizes de acne", slug: "cicatriz" },
    relatedSlugs: ["por-que-a-acne-persiste", "acne-hormonal-feminina", "como-escolher-um-tratamento-para-melasma"],
  },
  "limpeza-de-pele-nanotecnologica-diferenca": {
    title: "Limpeza de Pele Profunda e Nanotecnológica | Especialista em Pele",
    description: "Entenda a limpeza de pele profunda e o protocolo nanotecnológico da Especialista em Pele, com atendimentos em Araruama e Copacabana.",
    imageAlt: "Limpeza de pele nanotecnológica com protocolo profissional de limpeza facial profunda.",
    treatment: { name: "Limpeza de pele", slug: "limpeza-de-pele" },
    relatedSlugs: ["limpeza-de-pele-profunda-quando-fazer", "barreira-cutanea-danificada", "pele-seca-ou-desidratada"],
  },
  "limpeza-de-pele-profunda-quando-fazer": {
    description: "Saiba quando a limpeza de pele profunda pode ser indicada, quais são seus limites e como cuidar da pele após o procedimento.",
    imageAlt: "Imagem de capa sobre limpeza de pele profunda e cuidados após o procedimento.",
    treatment: { name: "Limpeza de pele", slug: "limpeza de pele" },
    relatedSlugs: ["controle-da-oleosidade", "por-que-a-acne-persiste", "acne-hormonal-feminina"],
  },
  "resveratrol-na-pele": {
    description: "Conheça as evidências sobre resveratrol na pele, seus potenciais efeitos antioxidantes e os limites dos estudos sobre cosméticos.",
    imageAlt: "Ilustração de uma estrutura molecular, representando pesquisas sobre resveratrol na pele.",
    treatment: { name: "Rejuvenescimento facial", slug: "rejuvenescimento" },
    relatedSlugs: ["o-que-e-regeneracao-cutanea", "rejuvenescimento-facial-ou-harmonizacao", "pele-apos-35-anos"],
  },
  "erros-na-rotina-de-skincare": {
    description: "Descubra erros comuns na rotina de skincare, sinais de excesso de ativos e como simplificar os cuidados para reduzir irritações.",
    imageAlt: "Ilustração de vários frascos de skincare, representando o excesso de produtos na rotina.",
    relatedSlugs: ["rotina-skincare-pele-adulta", "controle-da-oleosidade", "pele-sensivel-ou-rosacea"],
  },
  "pele-seca-ou-desidratada": {
    description: "Aprenda a diferenciar pele seca de desidratação, reconhecer sinais comuns e escolher cuidados que respeitem a barreira cutânea.",
    imageAlt: "Ilustração de uma gota de água sobre camadas da pele, representando hidratação e barreira cutânea.",
    relatedSlugs: ["barreira-cutanea-danificada", "o-que-e-regeneracao-cutanea", "erros-na-rotina-de-skincare"],
  },

  "alopecia-feminina-queda-cabelo": { description: "Entenda as principais causas de queda de cabelo feminina, como diferenciar eflúvio telógeno e alopecia androgenética e quando investigar.", imageAlt: "Ilustração editorial sobre queda capilar feminina e avaliação dos folículos.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-androgenetica-feminina", "queda-pos-parto-efluvio-telogeno", "queda-cabelo-menopausa"] },
  "alopecia-androgenetica-feminina": { description: "Saiba reconhecer sinais de alopecia androgenética feminina, afinamento no topo e miniaturização dos fios e entenda como é feita a investigação.", imageAlt: "Ilustração editorial de padrão de afinamento capilar feminino.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-feminina-queda-cabelo", "queda-cabelo-menopausa", "nutricao-deficiencias-queda-capilar"] },
  "queda-pos-parto-efluvio-telogeno": { description: "Entenda por que a queda de cabelo pode aumentar após o parto, quando costuma começar, quanto pode durar e quais sinais exigem avaliação.", imageAlt: "Ilustração editorial do ciclo capilar e da queda pós-parto.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-feminina-queda-cabelo", "queda-cabelo-menopausa", "efluvio-telogeno-homens"] },
  "queda-cabelo-menopausa": { description: "Conheça fatores relacionados à queda de cabelo na menopausa, diferenças entre afinamento e eflúvio e quando procurar investigação médica.", imageAlt: "Ilustração editorial sobre mudanças hormonais e saúde capilar na menopausa.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-feminina-queda-cabelo", "alopecia-androgenetica-feminina", "nutricao-deficiencias-queda-capilar"] },
  "alopecia-tracao-quebra-quimica": { description: "Aprenda a diferenciar alopecia por tração, quebra química e queda pela raiz, reconhecendo sinais de dano e quando interromper agressões.", imageAlt: "Ilustração editorial de fios submetidos à tração e danos na haste capilar.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-feminina-queda-cabelo", "microscopia-digital-capilar", "alopecia-areata"] },
  "alopecia-androgenetica-masculina": { description: "Entenda a alopecia androgenética masculina, os sinais nas entradas e na coroa, a miniaturização folicular e a importância do diagnóstico.", imageAlt: "Ilustração editorial sobre padrão masculino de afinamento capilar.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["efluvio-telogeno-homens", "alopecia-areata", "microscopia-digital-capilar"] },
  "efluvio-telogeno-homens": { description: "Saiba por que homens podem apresentar queda difusa após febre, cirurgia, estresse ou perda de peso e como investigar o eflúvio telógeno.", imageAlt: "Ilustração editorial do ciclo de crescimento dos fios e eflúvio telógeno.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-androgenetica-masculina", "alopecia-feminina-queda-cabelo", "nutricao-deficiencias-queda-capilar"] },
  "alopecia-areata": { description: "Conheça os sinais da alopecia areata, por que podem surgir falhas localizadas e por que a avaliação médica é importante para o diagnóstico.", imageAlt: "Ilustração editorial de falhas localizadas associadas à alopecia areata.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-androgenetica-masculina", "alopecia-tracao-quebra-quimica", "microscopia-digital-capilar"] },
  "nutricao-deficiencias-queda-capilar": { description: "Entenda como alimentação, ferro, proteínas e algumas deficiências podem se relacionar à queda capilar e por que suplementar sem exames é arriscado.", imageAlt: "Ilustração editorial de nutrição e nutrientes relacionados à saúde dos cabelos.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-feminina-queda-cabelo", "queda-cabelo-menopausa", "efluvio-telogeno-homens"] },
  "microscopia-digital-capilar": { description: "Veja o que a microscopia digital capilar pode observar, quais são seus limites e por que não substitui diagnóstico médico de alopecia.", imageAlt: "Ilustração editorial de microscopia digital aplicada à observação do couro cabeludo.", treatment: { name: "Terapia Capilar", slug: "terapia-capilar" }, relatedSlugs: ["alopecia-androgenetica-feminina", "alopecia-androgenetica-masculina", "alopecia-areata"] },
};

export async function buscarArtigosPublicados() {
  return buscar("articles?select=*,treatments(name,slug)&published=eq.true&order=published_at.desc");
}

export function urlDoArtigo(a) { return `${SITE}/blog/${a.slug}.html`; }

function cardArtigo(a) {
  const img = urlSegura(a.cover_image_url);
  return `<article class="card"><div class="card__img">${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(a.title)}" style="width:100%;height:100%;object-fit:cover" loading="lazy">` : ""}</div><div class="card__corpo"><span class="card__meta">${escapeHtml(dataBR(a.published_at))}</span><h3>${escapeHtml(a.title)}</h3><p>${escapeHtml(a.excerpt)}</p><a class="card__link" href="/blog/${escapeHtml(a.slug)}.html">Ler artigo →</a></div></article>`;
}

export function paginaHtml(a, { relacionados = [], dimCapa = null } = {}) {
  const seoArtigo = SEO_ARTIGOS[a.slug] || {};
  const tituloCompleto = seoArtigo.title || tituloSeo(a.title);
  const corpo = renderizarConteudo(a.content || "");
  const descricaoMeta = seoArtigo.description || resumir((a.excerpt || "").trim() || textoPuro(corpo) || "Conteúdo educativo sobre saúde da pele — Especialista em Pele.");
  const urlCanonica = urlDoArtigo(a);
  const capa = urlSegura(a.cover_image_url);
  const imagemMeta = capa || `${SITE}/assets/hero-fallback.webp`;
  const altCapa = seoArtigo.imageAlt || `Imagem de capa do artigo: ${a.title}`;
  const publicado = dataISO(a.published_at);
  const modificado = dataISO(a.updated_at) || publicado;
  const trat = a.treatments || seoArtigo.treatment || null;
  // URLs podem vir com separadores HTML codificados mais de uma vez no registro.
  // Normaliza-os antes de escapar o atributo HTML para evitar hrefs quebrados.
  const ctaUrlRaw = String(a.cta_url ?? "").replace(/&(?:amp;)+/gi, "&");
  const ctaUrl = a.cta_url ? urlSegura(ctaUrlRaw, { relativa: true }) : "";
  const faq = Array.isArray(a.faq) ? a.faq.map((item) => ({ pergunta: String(item?.pergunta ?? item?.question ?? "").trim(), resposta: String(item?.resposta ?? item?.answer ?? "").trim() })).filter((item) => item.pergunta && item.resposta) : [];
  const ctaHtml = a.cta_label && ctaUrl
    ? `<p class="texto-centro" style="margin-top:28px"><a class="btn btn-dourado" href="${escapeHtml(ctaUrl)}">${escapeHtml(a.cta_label)}</a></p>` : "";

  const imagemSchema = capa
    ? { "@type": "ImageObject", url: capa, contentUrl: capa, caption: altCapa, ...(dimCapa ? { width: dimCapa.w, height: dimCapa.h } : {}) }
    : `${SITE}/assets/hero-fallback.webp`;

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${urlCanonica}#artigo`,
        identifier: a.public_id || undefined,
        headline: a.title.slice(0, 110),
        description: descricaoMeta,
        image: imagemSchema,
        datePublished: publicado,
        dateModified: modificado,
        author: AUTOR,
        publisher: EDITORA,
        inLanguage: "pt-BR",
        isAccessibleForFree: true,
        articleSection: trat?.name || undefined,
        wordCount: textoPuro(corpo).split(/\s+/).filter(Boolean).length,
        mainEntityOfPage: { "@type": "WebPage", "@id": urlCanonica },
      },
      ...(faq.length ? [{ "@type": "FAQPage", "@id": `${urlCanonica}#faq`, mainEntity: faq.map((item) => ({ "@type": "Question", name: item.pergunta, acceptedAnswer: { "@type": "Answer", text: item.resposta } })) }] : []),
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Início", item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: "Conhecimento", item: `${SITE}/blog/` },
          { "@type": "ListItem", position: 3, name: a.title, item: urlCanonica },
        ],
      },
    ],
  };

  const dataTxt = dataBR(a.published_at);
  const atualizadoTxt = dataBR(a.updated_at);
  const mostrarAtualizacao = a.updated_at && a.published_at && atualizadoTxt && atualizadoTxt !== dataTxt;

  const maisLinks = [
    trat?.slug ? `<li><a href="/tratamentos/${escapeHtml(slugifyUrl(trat.slug))}.html">Conheça o tratamento: ${escapeHtml(trat.name)}</a></li>` : "",
    trat?.slug ? `<li><a href="/resultados/">Veja resultados reais de ${escapeHtml(trat.name)}</a></li>` : `<li><a href="/resultados/">Veja resultados reais</a></li>`,
    ...relacionados.map((r) => `<li><a href="/blog/${escapeHtml(r.slug)}.html">${escapeHtml(r.title)}</a></li>`),
  ].filter(Boolean).join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(tituloCompleto)}</title>
${marcadorId(a.public_id)}
<meta name="description" content="${escapeHtml(descricaoMeta)}">
<meta name="author" content="Danielle Brito">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta property="og:type" content="article">
<meta property="og:title" content="${escapeHtml(tituloCompleto)}">
<meta property="og:description" content="${escapeHtml(descricaoMeta)}">
<meta property="og:site_name" content="Especialista em Pele">
<meta property="og:url" content="${urlCanonica}">
<meta property="og:image" content="${escapeHtml(imagemMeta)}">
${capa ? `<meta property="og:image:alt" content="${escapeHtml(altCapa)}">` : ""}
${capa && dimCapa ? `<meta property="og:image:width" content="${dimCapa.w}">\n<meta property="og:image:height" content="${dimCapa.h}">` : ""}
<meta property="og:locale" content="pt_BR">
${publicado ? `<meta property="article:published_time" content="${publicado}">` : ""}
${modificado ? `<meta property="article:modified_time" content="${modificado}">` : ""}
<meta property="article:author" content="Danielle Brito">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(tituloCompleto)}">
<meta name="twitter:description" content="${escapeHtml(descricaoMeta)}">
<meta name="twitter:image" content="${escapeHtml(imagemMeta)}">
<link rel="canonical" href="${urlCanonica}">
<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script>
<link rel="stylesheet" href="/assets/css/paginas.css">
<link rel="stylesheet" href="/assets/css/mobile-nav.css">
<style>.artigo-faq{margin-top:44px}.artigo-faq h2{margin-bottom:18px}.artigo-faq details{border-top:1px solid #ddd7c9;padding:16px 0}.artigo-faq details:last-child{border-bottom:1px solid #ddd7c9}.artigo-faq summary{cursor:pointer;font-weight:700;font-size:17px}.artigo-faq .faq-resposta{padding:12px 0 2px}.artigo-faq .faq-resposta p:last-child{margin-bottom:0}.artigo-corpo p{font-size:17px;line-height:1.7;margin-bottom:18px}.artigo-corpo h2{margin:34px 0 12px}.artigo-corpo h3{margin:26px 0 10px}.artigo-corpo ul,.artigo-corpo ol{margin:0 0 18px 22px;font-size:17px;line-height:1.7}.artigo-mais ul{margin:12px 0 0 20px;line-height:1.9}</style>
<link rel="icon" href="/assets/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="512x512" href="/assets/favicon-512.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
</head>
<body data-pagina="blog">
${cabecalho("blog")}
<main>
  <nav class="wrap breadcrumb" aria-label="Você está em"><a href="/">Início</a> &gt; <a href="/blog/">Conhecimento</a> &gt; <span>${escapeHtml(a.title)}</span></nav>
  <article class="secao wrap" style="max-width:70ch">
    <p class="card__meta texto-centro">${dataTxt ? `Publicado em <time datetime="${publicado}">${escapeHtml(dataTxt)}</time>` : ""}${mostrarAtualizacao ? ` · Atualizado em <time datetime="${modificado}">${escapeHtml(atualizadoTxt)}</time>` : ""}${trat ? " · " + escapeHtml(trat.name) : ""}</p>
    <h1 class="texto-centro">${escapeHtml(a.title)}</h1>
    <p class="card__meta texto-centro">Por <a href="/quemsomos.html" rel="author">Danielle Brito</a> — Especialista em Pele</p>
    <img src="${escapeHtml(capa || imagemMeta)}" alt="${escapeHtml(altCapa)}"${attrDim(dimCapa)} style="width:100%;height:auto;border-radius:10px;margin:24px 0" fetchpriority="high" decoding="async" onerror="this.onerror=null;this.src=&#39;${SITE}/assets/hero-fallback.webp&#39;;">
    <div class="artigo-corpo">${corpo}</div>
    ${ctaHtml}
    ${faq.length ? `<section class="artigo-faq" aria-labelledby="faq-titulo"><h2 id="faq-titulo">Perguntas frequentes</h2>${faq.map((item) => `<details><summary>${escapeHtml(item.pergunta)}</summary><div class="faq-resposta">${renderizarConteudo(item.resposta)}</div></details>`).join("")}</section>` : ""}
    <aside class="artigo-mais" style="margin-top:44px"><h2 style="font-size:1.25rem">Continue explorando</h2><ul>${maisLinks}</ul></aside>
  </article>
  <section class="secao fundo-escura texto-centro">
    <div class="wrap">
      <h2>Ficou com alguma dúvida sobre sua pele?</h2>
      <a class="btn btn-claro" data-whatsapp-link href="#" style="margin-top:16px">Falar no WhatsApp</a>
    </div>
  </section>
</main>
${rodape()}
</body>
</html>
`;
}

export async function gerar({ log = console.log } = {}) {
  const artigos = (await buscarArtigosPublicados()).filter((a) => a.public_id && a.slug);

  const itens = [];
  for (const a of artigos) {
    const slugsPreferidos = SEO_ARTIGOS[a.slug]?.relatedSlugs || [];
    const preferidos = slugsPreferidos
      .map((slug) => artigos.find((o) => o.slug === slug && o.id !== a.id))
      .filter(Boolean);
    const mesmoTratamento = artigos.filter((o) => o.id !== a.id && a.treatment_id && o.treatment_id === a.treatment_id);
    const restantes = artigos.filter((o) => o.id !== a.id);
    const relacionados = [...preferidos, ...mesmoTratamento, ...restantes]
      .filter((item, index, todos) => todos.findIndex((outro) => outro.id === item.id) === index)
      .slice(0, 3);
    const dimCapa = await dimensoesImagem(urlSegura(a.cover_image_url));
    itens.push({ id: a.public_id, slug: a.slug, html: paginaHtml(a, { relacionados, dimCapa }) });
  }

  // arquivos antigos de /blog/artigos/<slug>.html (sem marcador) -> reconhecidos pelo slug
  const idPorSlug = new Map(artigos.map((a) => [a.slug, a.public_id]));
  const rel = sincronizarPastas({
    pastas: [PASTA, PASTA_LEGADA], urlBase: `${SITE}/blog`, itens,
    resolverLegado: (slug) => idPorSlug.get(slug) || null, log,
  });

  const lista = artigos.length
    ? artigos.map(cardArtigo).join("")
    : `<p class="texto-suave">Nenhum artigo publicado no momento.</p>`;
  if (injetarLista(`${PASTA}/index.html`, lista)) log(`Listagem estática de /blog/ atualizada (${artigos.length} artigo(s)).`);

  log(`\n${itens.length} página(s) de artigo em /${PASTA}/.`);
  return rel;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!SUPABASE_ANON_KEY) { console.error("Faltou a variável de ambiente SUPABASE_ANON_KEY."); process.exit(1); }
  gerar().then((rel) => { if (rel.erros.length) { console.error("\nERROS:\n" + rel.erros.join("\n")); process.exit(1); } })
    .catch((e) => { console.error(e); process.exit(1); });
}
