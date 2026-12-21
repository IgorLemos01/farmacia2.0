import { beforeEach, describe, expect, it, vi } from 'vitest';
import { campo, digitarEEscolher, enviar, guardar, ler } from './ajuda.js';

const exame = (id, nome, valor) => ({ id, nome, valor, ativo: true, criado_em: '2026-10-01T09:00:00', atualizado_em: '2026-10-01T09:00:00' });
const CLIENTE = { id: 1, nome: 'Ana Souza', telefone: '(79) 99999-0000' };
const linhas = () => [...document.querySelectorAll('#orc_itens tr')];
const total = () => campo('orc_total').textContent.replace(/\s/g, ' ');

let alerta, baixar;

async function montarTela() {
  vi.resetModules();
  vi.stubEnv('VITE_API_URL', '');
  baixar = vi.fn(async () => 'orcamento.pdf');
  vi.doMock('../src/js/orcamento.js', async () => ({ ...(await vi.importActual('../src/js/orcamento.js')), baixarPdfOrcamentoRegistrado: baixar }));
  const { renderOrcamentos } = await import('../src/js/views/orcamentos.js');
  document.body.innerHTML = '<div id="c"></div>';
  await renderOrcamentos(document.getElementById('c'));
  return document.getElementById('c');
}

beforeEach(() => {
  localStorage.clear();
  alerta = vi.fn();
  vi.stubGlobal('alert', alerta);
  vi.stubGlobal('confirm', vi.fn(() => true));
  guardar('clientes', [CLIENTE]);
  guardar('catalogo_exames', [exame(1, 'Glicemia em jejum', 10), exame(2, 'Hemograma completo', 20)]);
  guardar('orcamentos', []);
});

async function abrir() {
  await montarTela();
  campo('btnAbrirModalOrcamento').click();
}

describe('tela de orçamentos', () => {
  it('mostra a lista vazia e abre o formulário', async () => {
    const c = await montarTela();
    expect(c.textContent).toContain('Nenhum orçamento registrado.');
    campo('btnAbrirModalOrcamento').click();
    expect(campo('modalNovoOrcamento').classList.contains('active')).toBe(true);
  });

  it('monta o orçamento com exames do catálogo, item avulso, quantidade e desconto, e salva com o total certo', async () => {
    await abrir();
    await digitarEEscolher(campo('orc_paciente'), 'ana', 'Ana Souza');
    await digitarEEscolher(campo('orc_busca'), 'glic', 'Glicemia em jejum');
    await digitarEEscolher(campo('orc_busca'), 'hemo', 'Hemograma completo');
    campo('btnItemAvulso').click();
    const avulso = linhas()[2];
    avulso.querySelector('.orc-nome').value = 'Minoxidil 5% 60 ml';
    avulso.querySelector('.orc-valor').value = '89,90';
    avulso.querySelector('.orc-valor').dispatchEvent(new Event('input'));
    linhas()[0].querySelector('.orc-qtd').value = '2';
    linhas()[0].querySelector('.orc-qtd').dispatchEvent(new Event('input'));
    expect(campo('orc_subtotal').textContent).toContain('129,90'); // 2×10 + 20 + 89,90
    campo('orc_desconto').value = '9,90';
    campo('orc_desconto').dispatchEvent(new Event('input'));
    expect(total()).toContain('120,00');

    campo('orc_obs').value = 'Prazo: 5 dias úteis.';
    enviar('formNovoOrcamento');
    await vi.waitFor(() => expect(ler('orcamentos')).toHaveLength(1));
    const salvo = ler('orcamentos')[0];
    expect(salvo).toMatchObject({ cliente_id: 1, cliente_nome: 'Ana Souza', desconto: 9.9, status: 'Pendente', validade_dias: 7, observacoes: 'Prazo: 5 dias úteis.' });
    expect(salvo.itens.map(i => [i.nome, i.quantidade, i.valor])).toEqual([['Glicemia em jejum', 2, 10], ['Hemograma completo', 1, 20], ['Minoxidil 5% 60 ml', 1, 89.9]]);
    await vi.waitFor(() => expect(document.querySelector('#c tbody').textContent.replace(/\s/g, ' ')).toContain('R$ 120,00'));
    expect(document.querySelector('#c tbody').textContent).toContain('Pendente');
    expect(document.querySelector('#c tbody td').textContent).toBe('0001'); // número sequencial
  });

  it('o mesmo exame escolhido de novo aumenta a quantidade em vez de repetir a linha', async () => {
    await abrir();
    await digitarEEscolher(campo('orc_busca'), 'glic', 'Glicemia');
    await digitarEEscolher(campo('orc_busca'), 'glic', 'Glicemia');
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0].querySelector('.orc-qtd').value).toBe('2');
    expect(total()).toContain('20,00');
  });

  it('avisa quando falta cliente, item, descrição, valor ou quando o desconto passa da soma', async () => {
    await abrir();
    enviar('formNovoOrcamento');
    expect(alerta).toHaveBeenLastCalledWith('Escolha o cliente (ou cadastre um novo pela busca).');
    await digitarEEscolher(campo('orc_paciente'), 'ana', 'Ana Souza');
    enviar('formNovoOrcamento');
    expect(alerta).toHaveBeenLastCalledWith('Adicione pelo menos um item ao orçamento.');
    campo('btnItemAvulso').click();
    enviar('formNovoOrcamento');
    expect(alerta).toHaveBeenLastCalledWith('Item 1: informe a descrição.');
    linhas()[0].querySelector('.orc-nome').value = 'Pomada';
    enviar('formNovoOrcamento');
    expect(alerta.mock.lastCall[0]).toContain('informe um valor válido');
    linhas()[0].querySelector('.orc-valor').value = '10';
    campo('orc_desconto').value = '50';
    enviar('formNovoOrcamento');
    expect(alerta).toHaveBeenLastCalledWith('O desconto não pode ser maior que a soma dos itens.');
    expect(ler('orcamentos')).toHaveLength(0);
  });

  it('"Salvar e gerar PDF" salva e baixa o PDF do orçamento salvo', async () => {
    await abrir();
    await digitarEEscolher(campo('orc_paciente'), 'ana', 'Ana Souza');
    await digitarEEscolher(campo('orc_busca'), 'glic', 'Glicemia');
    campo('btnSalvarPdfOrcamento').click();
    await vi.waitFor(() => expect(baixar).toHaveBeenCalledOnce());
    expect(baixar.mock.calls[0][0]).toMatchObject({ cliente_nome: 'Ana Souza', valor: 10, itens: [{ nome: 'Glicemia em jejum' }] });
    expect(ler('orcamentos')).toHaveLength(1);
  });

  it('edita (itens, situação, desconto) sem trocar o cliente, e exclui', async () => {
    guardar('orcamentos', [{ id: 5, cliente_id: 1, cliente_nome: 'Ana Souza', data: '2026-12-01', validade_dias: 7, desconto: 0, status: 'Pendente', itens: [{ id: 1, nome: 'TSH', quantidade: 1, valor: 13 }] }]);
    const c = await montarTela();
    expect(c.textContent).toContain('0005');
    c.querySelector('[data-acao="editar"]').click();
    await vi.waitFor(() => expect(campo('orc_paciente').value).toBe('Ana Souza'));
    expect(campo('orc_paciente').readOnly).toBe(true);
    expect(linhas()).toHaveLength(1);
    linhas()[0].querySelector('.orc-qtd').value = '3';
    linhas()[0].querySelector('.orc-qtd').dispatchEvent(new Event('input'));
    campo('orc_status').value = 'Aprovado';
    campo('orc_desconto').value = '4';
    enviar('formNovoOrcamento');
    await vi.waitFor(() => expect(ler('orcamentos')[0].status).toBe('Aprovado'));
    expect(ler('orcamentos')[0]).toMatchObject({ desconto: 4, cliente_id: 1 });
    expect(ler('orcamentos')[0].itens[0].quantidade).toBe(3);

    await vi.waitFor(() => expect(document.querySelector('[data-acao="excluir"]')).toBeTruthy());
    document.querySelector('[data-acao="excluir"]').click();
    await vi.waitFor(() => expect(ler('orcamentos')).toHaveLength(0));
  });

  it('o nome do cliente e dos itens entram como texto, nunca como HTML', async () => {
    guardar('orcamentos', [{ id: 1, cliente_id: 1, cliente_nome: '<img src=x onerror="window.__xss=1">', data: '2026-12-01', status: 'Pendente', itens: [{ id: 1, nome: '<b>X</b>', quantidade: 1, valor: 1 }] }]);
    const c = await montarTela();
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('tbody b')).toBeNull();
    expect(window.__xss).toBeUndefined();
  });
});

describe('PDF do orçamento registrado', () => {
  it('traz a farmácia, o número, o cliente, os itens com quantidade, desconto, total, validade e quem emitiu', async () => {
    const { montarPdfOrcamentoRegistrado, nomeArquivoOrcamentoRegistrado, numeroOrcamento } = await import('../src/js/orcamento.js');
    const { jsPDF } = await import('jspdf');
    const o = {
      id: 7, cliente_nome: 'Ana Souza', cliente_telefone: '(79) 99999-0000', data: '2026-12-01', validade_dias: 7, valido_ate: '2026-12-08',
      status: 'Pendente', desconto: 5, observacoes: 'Prazo: 5 dias úteis.',
      itens: [{ nome: 'Glicemia em jejum', quantidade: 2, valor: 10 }, { nome: 'TSH', quantidade: 1, valor: 25.5 }],
    };
    const t = montarPdfOrcamentoRegistrado(jsPDF, o, { nome: 'Leandro', registro_profissional: 'CRF-BA 9992' }).output();
    for (const esperado of ['COUTO LTDA', '53.835.152/0001-70', '0007', 'Ana Souza', 'Glicemia em jejum', 'TSH', '45,50', '40,50', '08/12/2026', 'Prazo: 5 dias', 'Leandro', 'CRF-BA 9992', 'ina 1 de 1']) {
      expect(t, esperado).toContain(esperado);
    }
    expect(numeroOrcamento(7)).toBe('0007');
    expect(nomeArquivoOrcamentoRegistrado(o)).toBe('orcamento-0007-ana-souza-2026-12-01.pdf');
  });

  it('um orçamento grande passa para outra página, com o cabeçalho da tabela repetido e a paginação certa', async () => {
    const { montarPdfOrcamentoRegistrado } = await import('../src/js/orcamento.js');
    const { jsPDF } = await import('jspdf');
    const itens = Array.from({ length: 40 }, (_, i) => ({ nome: `Exame número ${i + 1}`, quantidade: 1, valor: 10 }));
    const doc = montarPdfOrcamentoRegistrado(jsPDF, { id: 1, cliente_nome: 'Ana', data: '2026-12-01', itens });
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    expect(doc.output()).toContain('400,00');
  });
});

describe('API de demonstração dos orçamentos', () => {
  async function api() {
    vi.resetModules();
    vi.stubEnv('VITE_API_URL', '');
    return (await import('../src/js/api.js')).api;
  }

  it.each([
    [{ itens: [] }, 'pelo menos um item'],
    [{ itens: [{ nome: '', valor: 5 }] }, 'Descrição'],
    [{ itens: [{ nome: 'X', valor: -1 }] }, 'negativo'],
    [{ itens: [{ nome: 'X', valor: 5, quantidade: 0 }] }, 'Quantidade'],
    [{ itens: [{ nome: 'X', valor: 5 }], desconto: 99 }, 'desconto'],
    [{ itens: [{ nome: 'X', valor: 5 }], status: 'Outro' }, 'Situação'],
  ])('recusa dados inválidos %#', async (extra, trecho) => {
    const a = await api();
    await expect(a.cadastrarOrcamento({ cliente_id: 1, ...extra })).rejects.toThrow(new RegExp(trecho, 'i'));
  });

  it('cliente com orçamento não pode ser excluído', async () => {
    const a = await api();
    await a.cadastrarOrcamento({ cliente_id: 1, itens: [{ nome: 'TSH', valor: 13 }] });
    await expect(a.excluirCliente(1)).rejects.toThrow(/orçamentos vinculados/);
  });
});
