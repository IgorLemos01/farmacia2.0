// ============================================================
//  VIEW: ORÇAMENTOS — registra os orçamentos dos clientes e gera o PDF
//
//  Cada orçamento tem vários itens (exames do catálogo ou itens avulsos, como uma
//  fórmula de manipulação), com quantidade e valor unitário editáveis, desconto,
//  validade e situação (Pendente, Aprovado, Recusado). O PDF sai do orçamento salvo.
// ============================================================

import { api, sessao } from '../api.js';
import { baixarPdfOrcamentoRegistrado, imprimirPdfOrcamentoRegistrado, numeroOrcamento } from '../orcamento.js';
import { criarAutocomplete } from '../autocomplete.js';
import { parseValorBR } from '../csv.js';
import { formatarDataBR } from '../pdf.js';
import { criarSeletorPaciente } from '../seletorPaciente.js';
import { botoesAcoes, confirmarEExcluir, escapeHtml as esc, formatarMoeda, hojeISO, ligarAcoes, semAcento } from '../utils.js';

const MAX_ITENS = 40; // mesmo limite da API
const MAX_NA_LISTA = 2;
const SITUACOES = ['Pendente', 'Aprovado', 'Recusado'];
const CLASSE_SITUACAO = { Pendente: 'badge-warning', Aprovado: 'badge-success', Recusado: 'badge-danger' };
const ICONE_LIXO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';
const ICONE_PDF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 12v6M9 15l3 3 3-3"/></svg>';
const ICONE_IMPRIMIR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>';

/** "13.5" → "13,50" (para os campos de valor). */
const valorParaCampo = v => Number(v ?? 0).toFixed(2).replace('.', ',');
const arredondar = n => Math.round(n * 100) / 100;

function itensDaLinha(o) {
  const itens = o.itens || [];
  const visiveis = itens.slice(0, MAX_NA_LISTA)
    .map(i => `<span class="badge badge-info" style="font-size: 0.76rem; font-weight: 600;">${esc(i.nome)}${i.quantidade > 1 ? ` ×${Number(i.quantidade)}` : ''}</span>`).join(' ');
  const resto = itens.length - MAX_NA_LISTA;
  return `<div class="lista-badges">${visiveis}${resto > 0 ? ` <span class="badge badge-neutral">+ ${resto}</span>` : ''}</div>`;
}

export async function renderOrcamentos(container) {
  const [orcamentos, catalogo] = await Promise.all([
    api.listarOrcamentos(),
    api.listarCatalogoExames({ apenasAtivos: true }).catch(() => []), // o catálogo é só uma ajuda: sem ele, os itens são avulsos
  ]);

  container.innerHTML = `
    <div class="card" style="padding: 0; overflow: hidden;">
      <div style="padding: 20px 24px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--border-light); flex-wrap: wrap; gap: 14px;">
        <div>
          <h2 style="font-size: 1.25rem; font-weight: 800; color: var(--text-title); letter-spacing: -0.4px;">Orçamentos</h2>
          <p style="font-size: 0.82rem; color: var(--text-muted);">Registre o orçamento do cliente e gere o PDF para enviar ou imprimir</p>
        </div>
        <button class="btn btn-primary" id="btnAbrirModalOrcamento">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Novo Orçamento
        </button>
      </div>

      <div class="table-responsive">
        <table class="table-modern">
          <thead>
            <tr>
              <th>Nº</th>
              <th>Cliente</th>
              <th>Itens</th>
              <th>Data / Validade</th>
              <th>Total</th>
              <th>Situação</th>
              <th style="text-align: right;">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${orcamentos.length === 0
              ? `<tr><td colspan="7" style="text-align: center; padding: 40px; color: var(--text-muted);">Nenhum orçamento registrado.</td></tr>`
              : orcamentos.map(o => `
                  <tr>
                    <td style="font-weight: 700; color: var(--text-muted);">${esc(numeroOrcamento(o.id))}</td>
                    <td><div style="font-weight: 700; color: var(--text-title);">${esc(o.cliente_nome || 'Cliente #' + o.cliente_id)}</div></td>
                    <td style="max-width: 300px;">${itensDaLinha(o)}</td>
                    <td>
                      <div>${esc(formatarDataBR(o.data) || '-')}</div>
                      <div style="font-size: 0.72rem; color: var(--text-muted);">válido até ${esc(formatarDataBR(o.valido_ate) || '-')}</div>
                    </td>
                    <td>
                      <div style="font-weight: 700;">${formatarMoeda(o.valor)}</div>
                      ${o.desconto > 0 ? `<div style="font-size: 0.72rem; color: var(--text-muted);">desconto de ${formatarMoeda(o.desconto)}</div>` : ''}
                    </td>
                    <td><span class="badge ${CLASSE_SITUACAO[o.status] || 'badge-neutral'}">${esc(o.status)}</span></td>
                    <td style="text-align: right;">
                      <div class="row-actions">
                        <button type="button" class="btn-icon" data-acao="pdf" data-id="${esc(o.id)}" title="Baixar PDF" aria-label="Baixar PDF">${ICONE_PDF}</button>
                        <button type="button" class="btn-icon" data-acao="imprimir" data-id="${esc(o.id)}" title="Imprimir" aria-label="Imprimir">${ICONE_IMPRIMIR}</button>
                        ${botoesAcoes(o.id)}
                      </div>
                    </td>
                  </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- MODAL: ORÇAMENTO -->
    <div class="modal-overlay" id="modalNovoOrcamento">
      <div class="modal-card modal-wide">
        <div class="modal-header">
          <h3 class="modal-title" id="tituloModalOrcamento">Novo Orçamento</h3>
          <button class="modal-close" id="btnFecharModalOrcamento" type="button">&times;</button>
        </div>
        <form id="formNovoOrcamento" novalidate>
          <div class="form-grid">
            <div class="form-group form-group-full">
              <label class="form-label" for="orc_paciente">Cliente <span class="req">*</span></label>
              <div id="orc_paciente_area"></div>
            </div>

            <div class="form-group form-group-full">
              <label class="form-label" for="orc_busca">Itens do orçamento <span class="req">*</span></label>
              <div style="display: flex; gap: 8px; align-items: flex-start;">
                <div style="flex: 1;"><input type="text" class="form-input" id="orc_busca" autocomplete="off"
                            placeholder="🔍 Busque um exame do catálogo e pressione Enter…"/></div>
                <button type="button" class="btn btn-secondary" id="btnItemAvulso" title="Adiciona uma linha em branco para digitar a descrição e o valor (ex.: fórmula de manipulação)">+ Item avulso</button>
              </div>
              <div class="carrinho">
                <table class="carrinho-tabela">
                  <thead><tr><th>#</th><th>Descrição</th><th style="width: 70px;">Qtd</th><th style="width: 120px;">Valor unit. (R$)</th><th style="width: 110px; text-align: right;">Subtotal</th><th style="width: 44px;"></th></tr></thead>
                  <tbody id="orc_itens"></tbody>
                  <tfoot>
                    <tr><td colspan="4"><span id="orc_qtd">0 item(ns)</span></td><td class="carrinho-total" colspan="2">Subtotal: <strong id="orc_subtotal">R$ 0,00</strong></td></tr>
                    <tr><td colspan="4" style="text-align: right;"><label for="orc_desconto">Desconto (R$)</label></td><td colspan="2"><input type="text" class="form-input" id="orc_desconto" inputmode="decimal" placeholder="0,00" style="text-align: right;"/></td></tr>
                    <tr><td colspan="4"></td><td class="carrinho-total" colspan="2">Total: <strong id="orc_total">R$ 0,00</strong></td></tr>
                  </tfoot>
                </table>
              </div>
              <small id="dicaOrcamento" role="status" class="form-dica"></small>
            </div>

            <div class="form-group">
              <label class="form-label" for="orc_data">Data do Orçamento</label>
              <input type="date" class="form-input" id="orc_data" value="${hojeISO()}"/>
            </div>

            <div class="form-group">
              <label class="form-label" for="orc_validade">Validade (dias)</label>
              <input type="number" class="form-input" id="orc_validade" min="1" max="365" step="1" value="7"/>
            </div>

            <div class="form-group">
              <label class="form-label" for="orc_status">Situação</label>
              <select class="form-select" id="orc_status">
                ${SITUACOES.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}
              </select>
            </div>

            <div class="form-group form-group-full">
              <label class="form-label" for="orc_obs">Observações (saem no PDF)</label>
              <textarea class="form-textarea" id="orc_obs" maxlength="5000" placeholder="Prazo de entrega, condições de pagamento, orientações de preparo…"></textarea>
            </div>
          </div>

          <div class="form-acoes">
            <button type="button" class="btn btn-secondary" id="btnCancelarOrcamento">Cancelar</button>
            <button type="button" class="btn btn-secondary" id="btnSalvarPdfOrcamento" title="Salva o orçamento e baixa o PDF">📄 Salvar e gerar PDF</button>
            <button type="submit" class="btn btn-primary" id="btnSalvarOrcamento">Salvar Orçamento</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const campo = id => document.getElementById(id);
  const modal = campo('modalNovoOrcamento');
  const form = campo('formNovoOrcamento');
  const busca = campo('orc_busca');
  const corpoItens = campo('orc_itens');
  const dica = campo('dicaOrcamento');
  const btnSalvar = campo('btnSalvarOrcamento');
  const btnSalvarPdf = campo('btnSalvarPdfOrcamento');
  let editando = null;

  const seletor = criarSeletorPaciente({ raiz: campo('orc_paciente_area'), id: 'orc_paciente' });
  if (!catalogo.length) busca.placeholder = '🔍 Catálogo de exames indisponível — use "+ Item avulso"';

  // ── Itens ───────────────────────────────────────────────
  const linhas = () => [...corpoItens.querySelectorAll('tr')];
  const valorDaLinha = tr => parseValorBR(tr.querySelector('.orc-valor').value);
  const qtdDaLinha = tr => {
    const t = tr.querySelector('.orc-qtd').value.trim();
    return /^\d+$/.test(t) && Number(t) >= 1 && Number(t) <= 999 ? Number(t) : null;
  };
  const descontoDigitado = () => {
    const t = campo('orc_desconto').value.trim();
    return t === '' ? 0 : parseValorBR(t);
  };

  function atualizarTotais() {
    const todas = linhas();
    let subtotal = 0;
    let invalido = false;
    todas.forEach((tr, i) => {
      tr.querySelector('.carrinho-ordem').textContent = String(i + 1);
      const v = valorDaLinha(tr);
      const q = qtdDaLinha(tr);
      tr.querySelector('.orc-valor').classList.toggle('invalido', v === null);
      tr.querySelector('.orc-qtd').classList.toggle('invalido', q === null);
      const sub = tr.querySelector('.orc-subtotal');
      if (v === null || q === null) { invalido = true; sub.textContent = '—'; } else { subtotal += v * q; sub.textContent = formatarMoeda(v * q); }
    });
    const desconto = descontoDigitado();
    campo('orc_desconto').classList.toggle('invalido', desconto === null);
    campo('orc_qtd').textContent = `${todas.length} item(ns)`;
    campo('orc_subtotal').textContent = invalido ? '—' : formatarMoeda(subtotal);
    campo('orc_total').textContent = invalido || desconto === null ? '—' : formatarMoeda(subtotal - desconto);
    campo('orc_total').closest('tfoot').hidden = !todas.length;
    corpoItens.closest('.carrinho').classList.toggle('vazio', !todas.length);
    busca.disabled = todas.length >= MAX_ITENS;
  }

  function adicionarLinha({ nome = '', quantidade = 1, valor = 0, avulso = false }) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="carrinho-ordem"></td>
      <td><input type="text" class="form-input orc-nome" maxlength="300" aria-label="Descrição do item" style="text-align: left;"/></td>
      <td><input type="text" class="form-input orc-qtd" inputmode="numeric" aria-label="Quantidade"/></td>
      <td><input type="text" class="form-input orc-valor" inputmode="decimal" aria-label="Valor unitário"/></td>
      <td class="orc-subtotal" style="text-align: right; font-weight: 600;"></td>
      <td><button type="button" class="btn-icon btn-icon-danger" title="Remover item" aria-label="Remover item">${ICONE_LIXO}</button></td>`;
    const inputNome = tr.querySelector('.orc-nome');
    inputNome.value = nome;
    tr.querySelector('.orc-qtd').value = String(quantidade);
    const inputValor = tr.querySelector('.orc-valor');
    inputValor.value = avulso && !valor ? '' : valorParaCampo(valor);
    inputNome.addEventListener('input', () => inputNome.classList.remove('invalido'));
    tr.querySelector('.orc-qtd').addEventListener('input', atualizarTotais);
    inputValor.addEventListener('input', atualizarTotais);
    inputValor.addEventListener('blur', () => {
      const v = parseValorBR(inputValor.value);
      if (v !== null) inputValor.value = valorParaCampo(v);
    });
    tr.querySelector('button').onclick = () => { tr.remove(); atualizarTotais(); busca.focus(); };
    corpoItens.appendChild(tr);
    atualizarTotais();
    return tr;
  }

  const jaNoOrcamento = nome => linhas().find(tr => semAcento(tr.querySelector('.orc-nome').value) === semAcento(nome));

  function adicionarDoCatalogo(item) {
    dica.textContent = '';
    const repetido = jaNoOrcamento(item.nome);
    if (repetido) {
      // o mesmo exame de novo soma na quantidade
      const q = repetido.querySelector('.orc-qtd');
      q.value = String((Number(q.value) || 1) + 1);
      dica.textContent = `"${item.nome}" já estava no orçamento: a quantidade foi aumentada.`;
      repetido.classList.add('destaque');
      setTimeout(() => repetido.classList.remove('destaque'), 1200);
      atualizarTotais();
    } else {
      adicionarLinha({ nome: item.nome, valor: item.valor });
    }
    busca.value = '';
    busca.focus();
  }

  criarAutocomplete({
    input: busca,
    maximo: 12,
    buscar: termo => {
      const t = semAcento(termo);
      return catalogo
        .filter(c => !t || semAcento(c.nome).includes(t))
        .sort((a, b) => {
          const pa = semAcento(a.nome).startsWith(t) ? 0 : 1;
          const pb = semAcento(b.nome).startsWith(t) ? 0 : 1;
          return pa - pb || a.nome.localeCompare(b.nome, 'pt-BR');
        });
    },
    rotulo: c => c.nome,
    detalhe: c => formatarMoeda(c.valor),
    aoEscolher: adicionarDoCatalogo,
  });

  campo('btnItemAvulso').onclick = () => {
    if (linhas().length >= MAX_ITENS) return;
    adicionarLinha({ avulso: true }).querySelector('.orc-nome').focus();
  };
  campo('orc_desconto').addEventListener('input', atualizarTotais);
  campo('orc_desconto').addEventListener('blur', () => {
    const v = descontoDigitado();
    if (v) campo('orc_desconto').value = valorParaCampo(v);
  });
  busca.addEventListener('keydown', ev => { if (ev.key === 'Enter') ev.preventDefault(); });

  // ── Abrir / fechar ──────────────────────────────────────
  async function abrirModal(orcamento = null) {
    editando = orcamento;
    form.reset();
    corpoItens.replaceChildren();
    dica.textContent = '';
    seletor.limpar({ focar: false });
    campo('orc_data').value = hojeISO();
    campo('orc_validade').value = '7';
    campo('orc_status').value = 'Pendente';
    campo('tituloModalOrcamento').textContent = orcamento ? `Editar Orçamento Nº ${numeroOrcamento(orcamento.id)}` : 'Novo Orçamento';
    btnSalvar.textContent = orcamento ? 'Salvar Alterações' : 'Salvar Orçamento';
    btnSalvar.disabled = false;
    btnSalvarPdf.disabled = false;

    if (orcamento) {
      campo('orc_data').value = orcamento.data || hojeISO();
      campo('orc_validade').value = String(orcamento.validade_dias || 7);
      campo('orc_status').value = orcamento.status || 'Pendente';
      campo('orc_obs').value = orcamento.observacoes || '';
      campo('orc_desconto').value = orcamento.desconto > 0 ? valorParaCampo(orcamento.desconto) : '';
      (orcamento.itens || []).forEach(i => adicionarLinha({ nome: i.nome, quantidade: i.quantidade, valor: i.valor }));
      // o cliente de um orçamento já registrado não pode ser trocado
      let dados;
      try { dados = await api.obterCliente(orcamento.cliente_id); } catch (_) { dados = { id: orcamento.cliente_id, nome: orcamento.cliente_nome || 'Cliente', telefone: orcamento.cliente_telefone || '' }; }
      seletor.definir(dados, { podeTrocar: false });
    }
    atualizarTotais();
    modal.classList.add('active');
    if (!orcamento) seletor.input.focus();
  }
  const fecharModal = () => modal.classList.remove('active');

  campo('btnAbrirModalOrcamento').onclick = () => abrirModal();
  campo('btnFecharModalOrcamento').onclick = fecharModal;
  campo('btnCancelarOrcamento').onclick = fecharModal;

  const porId = id => orcamentos.find(x => String(x.id) === String(id));
  const comPdf = (id, botao, gerar) => async () => {
    const o = porId(id);
    if (!o) return;
    botao.disabled = true;
    try { await gerar(o, sessao.usuario()); } catch (err) { alert('Não foi possível gerar o PDF: ' + err.message); } finally { botao.disabled = false; }
  };
  ligarAcoes(container, {
    pdf: (id, botao) => comPdf(id, botao, baixarPdfOrcamentoRegistrado)(),
    imprimir: (id, botao) => comPdf(id, botao, imprimirPdfOrcamentoRegistrado)(),
    editar: id => abrirModal(porId(id)),
    excluir: id => confirmarEExcluir({
      mensagem: `Excluir o orçamento Nº ${numeroOrcamento(id)} de ${porId(id)?.cliente_nome || 'este cliente'}? Esta ação não pode ser desfeita.`,
      excluir: () => api.excluirOrcamento(id),
      aoConcluir: () => renderOrcamentos(container),
    }),
  });

  // ── Salvar ──────────────────────────────────────────────
  function coletar() {
    if (!editando && !seletor.paciente) throw new Error('Escolha o cliente (ou cadastre um novo pela busca).');
    const todas = linhas();
    if (!todas.length) throw new Error('Adicione pelo menos um item ao orçamento.');
    const itens = todas.map((tr, i) => {
      const nome = tr.querySelector('.orc-nome').value.trim();
      if (!nome) { tr.querySelector('.orc-nome').classList.add('invalido'); throw new Error(`Item ${i + 1}: informe a descrição.`); }
      const quantidade = qtdDaLinha(tr);
      if (quantidade === null) throw new Error(`Item ${i + 1} (${nome}): informe uma quantidade de 1 a 999.`);
      const valor = valorDaLinha(tr);
      if (valor === null) throw new Error(`Item ${i + 1} (${nome}): informe um valor válido, ex.: 15,00.`);
      return { nome, quantidade, valor };
    });
    const desconto = descontoDigitado();
    if (desconto === null) throw new Error('Desconto inválido. Use, por exemplo, 5,00.');
    const subtotal = arredondar(itens.reduce((t, i) => t + i.quantidade * i.valor, 0));
    if (desconto > subtotal) throw new Error('O desconto não pode ser maior que a soma dos itens.');
    const validade = Number(campo('orc_validade').value);
    if (!Number.isInteger(validade) || validade < 1 || validade > 365) throw new Error('A validade deve ficar entre 1 e 365 dias.');
    const corpo = {
      itens,
      desconto,
      validade_dias: validade,
      data: campo('orc_data').value || hojeISO(),
      status: campo('orc_status').value,
      observacoes: campo('orc_obs').value.trim() || null,
    };
    if (!editando) corpo.cliente_id = seletor.paciente.id;
    return corpo;
  }

  async function salvar(gerarPdf) {
    let corpo;
    try { corpo = coletar(); } catch (err) { alert(err.message); return; }
    btnSalvar.disabled = true;
    btnSalvarPdf.disabled = true;
    let salvo;
    try {
      salvo = editando ? await api.atualizarOrcamento(editando.id, corpo) : await api.cadastrarOrcamento(corpo);
    } catch (err) {
      alert('Erro ao salvar: ' + err.message);
      btnSalvar.disabled = false;
      btnSalvarPdf.disabled = false;
      return;
    }
    fecharModal();
    await renderOrcamentos(container);
    if (gerarPdf) {
      try { await baixarPdfOrcamentoRegistrado(salvo, sessao.usuario()); } catch (err) { alert('O orçamento foi salvo, mas não foi possível gerar o PDF: ' + err.message); }
    }
  }

  form.onsubmit = (e) => { e.preventDefault(); salvar(false); };
  btnSalvarPdf.onclick = () => salvar(true);
}
