import assert from "node:assert/strict";
import { sanitizarHtmlRico, hrefSeguroHtml } from "./lib/conteudo.mjs";
import { paginaHtml } from "./gerar-paginas-artigos.mjs";

// Segurança de links: somente HTTP(S), caminhos internos e âncoras.
assert.equal(hrefSeguroHtml("javascript:alert(1)"), "");
assert.equal(hrefSeguroHtml("data:text/html,teste"), "");
assert.equal(hrefSeguroHtml("//evil.example/path"), "");
assert.equal(hrefSeguroHtml("/tratamentos/acne.html"), "/tratamentos/acne.html");
assert.equal(hrefSeguroHtml("#perguntas"), "#perguntas");
assert.match(hrefSeguroHtml("https://example.org/fonte"), /^https:\/\//);

// O sanitizador mantém links úteis, mas remove atributos executáveis e protocolos perigosos.
const rico = sanitizarHtmlRico(
  '<p>Referência: <a href="https://example.org/artigo" onclick="alert(1)" target="_blank">fonte científica</a>; ' +
  '<a href="javascript:alert(1)">link inválido</a></p><script>alert(2)</script>'
);
assert.match(rico, /<a href="https:\/\/example\.org\/artigo">fonte científica<\/a>/);
assert.doesNotMatch(rico, /onclick|target=|javascript:|<script/i);

// IDs de âncoras são preservados somente em H2/H3 com formato seguro.
const ancoraSegura = sanitizarHtmlRico('<h2 id="secao-segura" onclick="alert(1)">Seção</h2>');
assert.ok(ancoraSegura.includes('<h2 id="secao-segura">Seção</h2>'));
assert.doesNotMatch(ancoraSegura, /onclick/);

// Teste do artigo de Limpeza de Pele Nanotecnológica: título SEO específico,
// canonical e sumário navegável com IDs preservados após sanitização.
const paginaNano = paginaHtml({
  id: 71,
  public_id: "BLOG-000071",
  slug: "limpeza-de-pele-nanotecnologica-diferenca",
  title: "Limpeza de Pele Nanotecnológica: entenda a diferença para a limpeza convencional",
  excerpt: "Compare a limpeza de pele convencional e a nanotecnológica, conheça as etapas profissionais e os cuidados após a extração.",
  content: '<div><p><strong>Neste artigo</strong></p><ul><li><a href="#diferenca">Diferença entre os procedimentos</a></li></ul><h2 id="diferenca">Diferença entre os procedimentos</h2></div>',
  cover_image_url: "https://clwaotfbqwvxpykruwed.supabase.co/storage/v1/object/public/site-media/tratamentos/limpeza%20de%20pele-1789596370003.webp",
  published_at: "2026-12-10T12:00:00.000Z",
  updated_at: "2026-12-10T12:00:00.000Z",
  faq: [],
}, { relacionados: [] });
assert.ok(paginaNano.includes("<title>Limpeza de Pele Nanotecnológica | Especialista em Pele</title>"));
assert.ok(paginaNano.includes('name="description" content="Conheça a limpeza de pele profunda com técnica profissional, extração criteriosa e finalização nanotecnológica. Saiba mais sobre esse protocolo."'));
assert.ok(paginaNano.includes('og:type" content="article"'));
assert.ok(paginaNano.includes('name="robots" content="index,follow,max-image-preview:large,max-snippet:-1"'));
assert.ok(paginaNano.includes('<h2 id="diferenca">Diferença entre os procedimentos</h2>'));
assert.match(paginaNano, /href="#diferenca"/);
assert.ok(paginaNano.includes('/tratamentos/limpeza-de-pele.html'));
assert.ok(paginaNano.includes('<link rel="canonical" href="https://www.especialistaempele.com.br/blog/limpeza-de-pele-nanotecnologica-diferenca.html">'));

// Teste de regressão do HTML gerado: metadados, canonical, schema e link interno.
const pagina = paginaHtml({
  id: 17,
  public_id: "BLOG-000017",
  slug: "teste-seo-artigo",
  title: "Barreira cutânea: sinais e cuidados",
  excerpt: "Entenda os sinais de uma barreira cutânea fragilizada e os cuidados para apoiar a recuperação da pele.",
  content: '<p>Consulte <a href="https://example.org/referencia">esta referência</a>.</p>',
  cover_image_url: null,
  published_at: "2026-12-08T12:00:00.000Z",
  updated_at: "2026-12-08T12:00:00.000Z",
  faq: [{ pergunta: "Quando procurar avaliação?", resposta: "Quando os sintomas persistirem." }],
});
assert.match(pagina, /<title>Barreira cutânea: sinais e cuidados — Especialista em Pele<\/title>/);
assert.match(pagina, /<meta name="description" content="Entenda os sinais/);
assert.match(pagina, /<link rel="canonical" href="https:\/\/www\.especialistaempele\.com\.br\/blog\/teste-seo-artigo\.html">/);
assert.match(pagina, /"@type":"Article"/);
assert.match(pagina, /"@type":"FAQPage"/);
assert.match(pagina, /<a href="https:\/\/example\.org\/referencia">esta referência<\/a>/);
assert.match(pagina, /<meta name="conteudo-id" content="BLOG-000017">/);


const paginaLimpeza = paginaHtml({
  id: 25,
  public_id: "BLOG-000025",
  slug: "limpeza-de-pele-profunda-quando-fazer",
  title: "Limpeza de Pele Profunda: Quando Fazer e Quais Cuidados Ter Depois",
  excerpt: "Saiba quando a limpeza de pele profunda pode ser indicada e quais cuidados ter depois.",
  content: "<p>Conteúdo educativo.</p>",
  cover_image_url: null,
  published_at: "2027-01-05T12:00:00.000Z",
  updated_at: "2027-01-05T12:00:00.000Z",
  faq: [],
  cta_label: "Conheça a limpeza de pele profissional",
  cta_url: "https://www.especialistaempele.com.br/tratamentos/limpeza-de-pele.html",
}, { relacionados: [{ slug: "controle-da-oleosidade", title: "Controle da Oleosidade" }] });
assert.match(paginaLimpeza, /href="\/tratamentos\/limpeza-de-pele\.html">Conheça o tratamento: Limpeza de pele<\/a>/);
assert.match(paginaLimpeza, /href="https:\/\/www\.especialistaempele\.com\.br\/tratamentos\/limpeza-de-pele\.html">Conheça a limpeza de pele profissional<\/a>/);
assert.match(paginaLimpeza, /href="\/blog\/controle-da-oleosidade\.html">Controle da Oleosidade<\/a>/);

console.log("SEO artigos: sanitização de links e âncoras, segurança, metadados, tratamento e HTML gerado passaram.");
