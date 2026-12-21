// ============================================================
//  ORÇAMENTOS EM PDF — Exames e Manipulação
//  Gerados no formulário, sem salvar o atendimento. Podem ser baixados (PDF)
//  ou impressos direto. A4 em pé: dados da farmácia, cliente (se escolhido),
//  itens com valores, total, detalhes (ex.: prazo), validade e quem emitiu.
// ============================================================

import { EMPRESA, formatarDataBR, imprimirDocumento } from './pdf.js';

/** Dados públicos da farmácia (os mesmos do rodapé do site). */
export const DADOS_FARMACIA = {
  cnpj: '53.835.152/0001-70',
  endereco: 'Dt. Jorrinho s/n, Tucano — BA, CEP 48790-000',
  whatsapp: '(75) 99115-4571',
};
/** Por quantos dias o orçamento vale. */
export const VALIDADE_DIAS = 7;

/** Título, cabeçalho da coluna e nome do arquivo de cada tipo de orçamento. */
export const TIPOS_ORCAMENTO = {
  exames: { titulo: 'ORÇAMENTO DE EXAMES', coluna: 'Exame', arquivo: 'orcamento-exames', contagem: 'exame(s)' },
  manipulacao: { titulo: 'ORÇAMENTO DE MANIPULAÇÃO', coluna: 'Fórmula / composição', arquivo: 'orcamento-manipulacao', contagem: 'fórmula(s)' },
};

const moeda = v => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);

function somarDias(iso, dias) {
  const [a, m, d] = iso.split('-').map(Number);
  const data = new Date(a, m - 1, d + dias);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

export function nomeArquivoOrcamento(cliente, data, tipo = 'exames') {
  const nome = String(cliente?.nome || 'cliente').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cliente';
  return `${TIPOS_ORCAMENTO[tipo].arquivo}-${nome}-${data}.pdf`;
}

/**
 * @param {Function} JsPDF
 * @param {object} p
 * @param {'exames'|'manipulacao'} [p.tipo='exames']
 * @param {{nome:string, valor:number}[]} p.itens   Itens e valores.
 * @param {object} [p.cliente]  Cliente escolhido (nome, telefone) — opcional.
 * @param {string} p.data       Data do orçamento (AAAA-MM-DD).
 * @param {[string, string][]} [p.detalhes]  Linhas extras, ex.: [['Prazo de entrega', '20/11/2026']].
 * @param {object} [p.usuario]  Quem emitiu (nome, cargo, registro_profissional).
 */
export function montarPdfOrcamento(JsPDF, { tipo = 'exames', itens, cliente = null, data, detalhes = [], usuario = null }) {
  const cfg = TIPOS_ORCAMENTO[tipo];
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const L = 210, M = 18, LARG = L - 2 * M;
  const total = itens.reduce((t, i) => t + (Number(i.valor) || 0), 0);
  doc.setProperties({ title: `${cfg.titulo} — ${cliente?.nome || 'cliente'}`, subject: EMPRESA, creator: EMPRESA });

  let y = 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(EMPRESA, M, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(`CNPJ ${DADOS_FARMACIA.cnpj} · ${DADOS_FARMACIA.endereco} · WhatsApp ${DADOS_FARMACIA.whatsapp}`, M, y + 6);
  doc.setTextColor(0);
  doc.setDrawColor(7, 33, 98);
  doc.setLineWidth(0.6);
  doc.line(M, y + 10, M + LARG, y + 10);

  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(cfg.titulo, M, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Data: ${formatarDataBR(data)}`, M + LARG, y, { align: 'right' });

  y += 9;
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Cliente:', M, y);
  doc.setFont('helvetica', 'normal');
  doc.text(cliente?.nome || '—', M + 17, y);
  if (cliente?.telefone) {
    doc.setFont('helvetica', 'bold');
    doc.text('WhatsApp:', M + LARG - 55, y);
    doc.setFont('helvetica', 'normal');
    doc.text(cliente.telefone, M + LARG, y, { align: 'right' });
  }

  // Tabela
  y += 9;
  doc.setFillColor(237, 242, 252);
  doc.rect(M, y, LARG, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('#', M + 3, y + 5.4);
  doc.text(cfg.coluna, M + 12, y + 5.4);
  doc.text('Valor', M + LARG - 3, y + 5.4, { align: 'right' });
  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.setDrawColor(220);
  doc.setLineWidth(0.2);
  itens.forEach((item, i) => {
    const linhas = doc.splitTextToSize(String(item.nome || ''), LARG - 50);
    const altura = Math.max(8, linhas.length * 4.6 + 3.4);
    if (y + altura > 260) { doc.addPage('a4', 'portrait'); y = 20; }
    doc.text(String(i + 1), M + 3, y + 5.4);
    doc.text(linhas, M + 12, y + 5.4);
    doc.text(moeda(item.valor), M + LARG - 3, y + 5.4, { align: 'right' });
    y += altura;
    doc.line(M, y, M + LARG, y);
  });

  y += 3;
  doc.setFillColor(7, 33, 98);
  doc.rect(M + LARG - 80, y, 80, 10, 'F');
  doc.setTextColor(255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(`TOTAL: ${moeda(total)}`, M + LARG - 3, y + 6.8, { align: 'right' });
  doc.setTextColor(0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${itens.length} ${cfg.contagem}`, M, y + 6.8);
  y += 18;

  // Detalhes (prazo de entrega, observações...)
  const preenchidos = detalhes.filter(([, valor]) => valor);
  if (preenchidos.length) {
    doc.setFontSize(10);
    for (const [rotulo, valor] of preenchidos) {
      doc.setFont('helvetica', 'bold');
      doc.text(`${rotulo}:`, M, y);
      doc.setFont('helvetica', 'normal');
      const linhas = doc.splitTextToSize(String(valor), LARG - 42);
      doc.text(linhas, M + 40, y);
      y += linhas.length * 4.8 + 2;
    }
    y += 4;
  }

  doc.setFontSize(9);
  doc.setTextColor(70);
  const avisos = [
    `Orçamento válido até ${formatarDataBR(somarDias(data, VALIDADE_DIAS))} (${VALIDADE_DIAS} dias). Valores sujeitos a alteração após essa data.`,
    'Este documento é apenas um orçamento: não é recibo nem comprovante de pagamento.',
  ];
  avisos.forEach(t => { doc.text(doc.splitTextToSize(t, LARG), M, y); y += 5.5; });
  if (usuario?.nome) {
    y += 4;
    doc.text(`Emitido por: ${[usuario.nome, usuario.cargo, usuario.registro_profissional].filter(Boolean).join(' — ')}`, M, y);
  }
  doc.setTextColor(0);
  return doc;
}

async function montar(dados) {
  const { jsPDF } = await import('jspdf');
  return montarPdfOrcamento(jsPDF, dados);
}

/** Baixa o orçamento em PDF. */
export async function baixarPdfOrcamento(dados) {
  const doc = await montar(dados);
  const arquivo = nomeArquivoOrcamento(dados.cliente, dados.data, dados.tipo);
  doc.save(arquivo);
  return arquivo;
}

/** Abre a impressão do orçamento direto (sem baixar). */
export async function imprimirPdfOrcamento(dados) {
  const doc = await montar(dados);
  await imprimirDocumento(doc, nomeArquivoOrcamento(dados.cliente, dados.data, dados.tipo), 'Impressão do orçamento');
}

// ============================================================
//  ORÇAMENTO REGISTRADO (módulo Orçamentos)
//  Modelo completo do PDF: faixa com os dados da farmácia e o número do orçamento,
//  quadro do cliente, tabela com quantidade e valor unitário, subtotal, desconto,
//  total, observações, validade, espaço para assinatura e rodapé com paginação.
// ============================================================

const AZUL = [7, 33, 98];
const AZUL_CLARO = [237, 242, 252];

/** 7 → "0007" (o número que identifica o orçamento no PDF). */
export const numeroOrcamento = id => String(id ?? 0).padStart(4, '0');

export function nomeArquivoOrcamentoRegistrado(orcamento) {
  const nome = String(orcamento?.cliente_nome || 'cliente').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cliente';
  return `orcamento-${numeroOrcamento(orcamento?.id)}-${nome}-${orcamento?.data || 'sem-data'}.pdf`;
}

/**
 * Monta o PDF (A4 em pé) de um orçamento do módulo Orçamentos.
 *
 * @param {Function} JsPDF
 * @param {object} o  Orçamento no formato da API: id, cliente_nome, cliente_telefone, data, validade_dias,
 *                    valido_ate, itens [{nome, quantidade, valor}], desconto, observacoes, status.
 * @param {object} [usuario]  Quem emitiu (nome, cargo, registro_profissional).
 */
export function montarPdfOrcamentoRegistrado(JsPDF, o, usuario = null) {
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const L = 210, M = 16, LARG = L - 2 * M, LIMITE = 262;
  const itens = o.itens || [];
  const subtotal = itens.reduce((t, i) => t + (Number(i.quantidade) || 1) * (Number(i.valor) || 0), 0);
  const desconto = Number(o.desconto) || 0;
  const total = subtotal - desconto;
  const validade = o.valido_ate || somarDias(o.data, o.validade_dias || VALIDADE_DIAS);
  doc.setProperties({ title: `Orçamento ${numeroOrcamento(o.id)} — ${o.cliente_nome || 'cliente'}`, subject: EMPRESA, creator: EMPRESA });

  // Faixa do topo
  doc.setFillColor(...AZUL);
  doc.rect(0, 0, L, 34, 'F');
  doc.setTextColor(255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(EMPRESA, M, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`CNPJ ${DADOS_FARMACIA.cnpj}`, M, 20.5);
  doc.text(DADOS_FARMACIA.endereco, M, 25);
  doc.text(`WhatsApp ${DADOS_FARMACIA.whatsapp}`, M, 29.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('ORÇAMENTO', L - M, 15, { align: 'right' });
  doc.setFontSize(12);
  doc.text(`Nº ${numeroOrcamento(o.id)}`, L - M, 23, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Emitido em ${formatarDataBR(o.data)}`, L - M, 29.5, { align: 'right' });
  doc.setTextColor(0);

  // Quadro do cliente e da validade
  let y = 42;
  doc.setDrawColor(200);
  doc.setLineWidth(0.3);
  doc.roundedRect(M, y, LARG, 27, 1.5, 1.5, 'S');
  const campo = (rotulo, valor, x, yy) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(110);
    doc.text(rotulo.toUpperCase(), x, yy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(0);
    doc.text(String(valor || '—'), x, yy + 5.2);
  };
  campo('Cliente', doc.splitTextToSize(o.cliente_nome || '—', 100)[0], M + 4, y + 6);
  campo('WhatsApp', o.cliente_telefone, M + 4, y + 17);
  campo('Válido até', formatarDataBR(validade), M + 120, y + 6);
  campo('Situação', o.status || 'Pendente', M + 120, y + 17);

  // Tabela
  y += 35;
  const cabecalho = () => {
    doc.setFillColor(...AZUL_CLARO);
    doc.rect(M, y, LARG, 8, 'F');
    doc.setTextColor(0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('#', M + 3, y + 5.4);
    doc.text('Descrição', M + 12, y + 5.4);
    doc.text('Qtd', M + LARG - 62, y + 5.4, { align: 'right' });
    doc.text('Valor unit.', M + LARG - 34, y + 5.4, { align: 'right' });
    doc.text('Subtotal', M + LARG - 3, y + 5.4, { align: 'right' });
    y += 8;
  };
  cabecalho();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setDrawColor(222);
  doc.setLineWidth(0.2);
  itens.forEach((item, i) => {
    const qtd = Number(item.quantidade) || 1;
    const linhas = doc.splitTextToSize(String(item.nome || ''), LARG - 90);
    const altura = Math.max(8, linhas.length * 4.6 + 3.4);
    if (y + altura > LIMITE - 40) { doc.addPage('a4', 'portrait'); y = 20; cabecalho(); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); }
    doc.text(String(i + 1), M + 3, y + 5.4);
    doc.text(linhas, M + 12, y + 5.4);
    doc.text(String(qtd), M + LARG - 62, y + 5.4, { align: 'right' });
    doc.text(moeda(item.valor), M + LARG - 34, y + 5.4, { align: 'right' });
    doc.text(moeda(qtd * (Number(item.valor) || 0)), M + LARG - 3, y + 5.4, { align: 'right' });
    y += altura;
    doc.line(M, y, M + LARG, y);
  });

  // Totais
  if (y + 40 > LIMITE) { doc.addPage('a4', 'portrait'); y = 20; }
  y += 5;
  doc.setFontSize(9.5);
  doc.setTextColor(70);
  doc.text(`${itens.length} item(ns)`, M, y + 4);
  const linhaTotal = (rotulo, valor) => {
    doc.setFont('helvetica', 'normal');
    doc.text(rotulo, M + LARG - 70, y + 4);
    doc.text(valor, M + LARG - 3, y + 4, { align: 'right' });
    y += 6;
  };
  linhaTotal('Subtotal', moeda(subtotal));
  if (desconto > 0) linhaTotal('Desconto', `- ${moeda(desconto)}`);
  y += 1;
  doc.setFillColor(...AZUL);
  doc.rect(M + LARG - 80, y, 80, 11, 'F');
  doc.setTextColor(255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('TOTAL', M + LARG - 76, y + 7.4);
  doc.text(moeda(total), M + LARG - 3, y + 7.4, { align: 'right' });
  doc.setTextColor(0);
  y += 20;

  // Observações
  if (o.observacoes) {
    const linhas = doc.splitTextToSize(String(o.observacoes), LARG - 8);
    const altura = linhas.length * 4.8 + 11;
    if (y + altura > LIMITE - 28) { doc.addPage('a4', 'portrait'); y = 20; }
    doc.setFillColor(...AZUL_CLARO);
    doc.roundedRect(M, y, LARG, altura, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...AZUL);
    doc.text('OBSERVAÇÕES', M + 4, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(0);
    doc.text(linhas, M + 4, y + 11.5);
    y += altura + 6;
  }

  // Condições e assinatura
  if (y + 36 > LIMITE) { doc.addPage('a4', 'portrait'); y = 20; }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(80);
  [
    `Orçamento válido até ${formatarDataBR(validade)} (${o.validade_dias || VALIDADE_DIAS} dias a partir da emissão). Valores sujeitos a alteração após essa data.`,
    'Este documento é apenas um orçamento: não é recibo nem comprovante de pagamento.',
  ].forEach(t => { const l = doc.splitTextToSize(t, LARG); doc.text(l, M, y); y += l.length * 4.4 + 1.5; });
  y += 12;
  doc.setDrawColor(120);
  doc.setLineWidth(0.3);
  doc.line(M, y, M + 78, y);
  doc.line(M + LARG - 78, y, M + LARG, y);
  doc.setFontSize(8.5);
  const emitente = usuario?.nome ? [usuario.nome, usuario.cargo, usuario.registro_profissional].filter(Boolean).join(' — ') : 'Responsável pela farmácia';
  doc.text(doc.splitTextToSize(emitente, 78), M, y + 4.5);
  doc.text('De acordo do cliente', M + LARG - 78, y + 4.5);

  // Rodapé com paginação em todas as páginas
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setDrawColor(...AZUL);
    doc.setLineWidth(0.5);
    doc.line(M, 280, M + LARG, 280);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110);
    doc.text(`${EMPRESA} · Orçamento Nº ${numeroOrcamento(o.id)}`, M, 285);
    doc.text(`Página ${p} de ${paginas}`, M + LARG, 285, { align: 'right' });
  }
  doc.setTextColor(0);
  return doc;
}

async function montarRegistrado(orcamento, usuario) {
  const { jsPDF } = await import('jspdf');
  return montarPdfOrcamentoRegistrado(jsPDF, orcamento, usuario);
}

/** Baixa o PDF de um orçamento registrado. */
export async function baixarPdfOrcamentoRegistrado(orcamento, usuario = null) {
  const doc = await montarRegistrado(orcamento, usuario);
  const arquivo = nomeArquivoOrcamentoRegistrado(orcamento);
  doc.save(arquivo);
  return arquivo;
}

/** Abre a impressão de um orçamento registrado (sem baixar). */
export async function imprimirPdfOrcamentoRegistrado(orcamento, usuario = null) {
  const doc = await montarRegistrado(orcamento, usuario);
  await imprimirDocumento(doc, nomeArquivoOrcamentoRegistrado(orcamento), 'Impressão do orçamento');
}
