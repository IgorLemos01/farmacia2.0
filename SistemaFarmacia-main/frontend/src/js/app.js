// ============================================================
//  APP.JS — PONTO DE ENTRADA DO FRONTEND MINIMALISTA
// ============================================================

import { state } from './state.js';
import { api, sessao, MODO_DEMO } from './api.js';
import { escapeHtml, iniciais } from './utils.js';
import { aplicarPermissoesNaTela } from './menu.js';
import { PERFIS, podeAcessar, primeiraRotaPermitida } from './permissoes.js';

// Cada tela é carregada só quando aberta (divisão de código): o primeiro carregamento do sistema baixa bem menos JavaScript.
const ROUTE_CONFIG = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Visão geral e relatórios por serviço.',
    render: (area, busca) => import('./views/dashboard.js').then(m => m.renderDashboard(area, busca)),
  },
  clientes: {
    title: 'Clientes & Pacientes',
    subtitle: 'Gestão completa com prontuário e histórico 360° unificado.',
    render: (area, busca) => import('./views/clientes.js').then(m => m.renderClientes(area, busca)),
  },
  manipulacoes: {
    title: 'Laboratório de Manipulação',
    subtitle: 'Controle de fórmulas, dosagens e prazos de entrega.',
    render: (area, busca) => import('./views/manipulacoes.js').then(m => m.renderManipulacoes(area, busca)),
  },
  exames: {
    title: 'Exames & Procedimentos',
    subtitle: 'Acompanhamento clínico e exames rápidos realizados.',
    render: (area, busca) => import('./views/exames.js').then(m => m.renderExames(area, busca)),
  },
  receitas: {
    title: 'Receituário Médico',
    subtitle: 'Registro de medicamentos prescritos e médicos responsáveis.',
    render: (area, busca) => import('./views/receitas.js').then(m => m.renderReceitas(area, busca)),
  },
  orcamentos: {
    title: 'Orçamentos',
    subtitle: 'Orçamentos dos clientes, com PDF pronto para enviar ou imprimir.',
    render: (area, busca) => import('./views/orcamentos.js').then(m => m.renderOrcamentos(area, busca)),
  },
  configuracoes: {
    title: 'Configurações',
    subtitle: 'Gestão de usuários e acessos ao sistema.',
    render: (area, busca) => import('./views/configuracoes.js').then(m => m.renderConfiguracoes(area, busca)),
  },
};

/** Botão que abre o formulário de "novo" em cada tela (usado pelo menu Novo Atendimento). */
const BOTAO_NOVO = {
  manipulacoes: 'btnAbrirModalManip',
  exames: 'btnAbrirModalExame',
  receitas: 'btnAbrirModalReceita',
  orcamentos: 'btnAbrirModalOrcamento',
  clientes: 'btnAbrirModalCliente',
};

class AppRouter {
  constructor() {
    this.abrirAoCarregar = null; // tela cujo formulário de "novo" abre assim que ela carregar
    this.mainContent = document.getElementById('mainContentArea');
    this.titleEl = document.getElementById('pageTitleText');
    this.subtitleEl = document.getElementById('pageSubtitleText');
    this.searchInput = document.getElementById('globalSearchInput');

    this.initEventListeners();
  }

  navigate(route) {
    // Tela inexistente ou sem permissão: ignora (o menu já esconde esses itens)
    if (!ROUTE_CONFIG[route] || !podeAcessar(state.currentUser, route)) return;
    state.navigate(route);
  }

  renderCurrent() {
    const route = state.currentRoute;
    const config = ROUTE_CONFIG[route];

    // Atualiza cabeçalho
    if (this.titleEl) this.titleEl.textContent = config.title;
    if (this.subtitleEl) this.subtitleEl.textContent = config.subtitle;

    // Atualiza links da sidebar
    document.querySelectorAll('.nav-item').forEach(item => {
      const target = item.getAttribute('data-route');
      if (target === route) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });

    // Renderiza a view ativa; falhas da API viram uma mensagem na tela
    if (this.mainContent) {
      Promise.resolve(config.render(this.mainContent, state.searchTerm)).then(() => {
        const pendente = this.abrirAoCarregar;
        this.abrirAoCarregar = null;
        if (pendente === route) document.getElementById(BOTAO_NOVO[route])?.click();
      }).catch(err => {
        if (err.status === 401) return; // a tela de login já foi exibida
        this.mainContent.innerHTML = `
          <div class="card" style="text-align: center; padding: 40px; color: var(--text-muted);">
            <p style="font-weight: 700; color: var(--text-title); margin-bottom: 6px;">Não foi possível carregar os dados.</p>
            <p style="font-size: 0.85rem;">${escapeHtml(err.message)}</p>
          </div>`;
      });
    }
  }

  /** Vai para a tela e já abre o formulário de cadastro dela. */
  novoAtendimento(route) {
    if (!BOTAO_NOVO[route] || !podeAcessar(state.currentUser, route)) return;
    this.abrirAoCarregar = route;
    state.navigate(route);
  }

  initEventListeners() {
    // Menu "Novo Atendimento"
    const botaoNovo = document.getElementById('btnNovoAtendimento');
    const menuNovo = document.getElementById('menuNovoAtendimento');
    if (botaoNovo && menuNovo) {
      const fecharMenu = () => { menuNovo.hidden = true; botaoNovo.setAttribute('aria-expanded', 'false'); };
      botaoNovo.addEventListener('click', (e) => {
        e.stopPropagation();
        menuNovo.hidden = !menuNovo.hidden;
        botaoNovo.setAttribute('aria-expanded', String(!menuNovo.hidden));
        if (!menuNovo.hidden) menuNovo.querySelector('[data-novo]:not([style*="none"])')?.focus();
      });
      menuNovo.querySelectorAll('[data-novo]').forEach(op => {
        op.addEventListener('click', () => { fecharMenu(); this.novoAtendimento(op.dataset.novo); });
      });
      document.addEventListener('click', (e) => { if (!menuNovo.hidden && !menuNovo.contains(e.target)) fecharMenu(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menuNovo.hidden) { fecharMenu(); botaoNovo.focus(); } });
    }

    // Cliques na navegação
    document.querySelectorAll('[data-route]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const route = el.getAttribute('data-route');
        this.navigate(route);
      });
    });

    // Campo de busca com debounce
    if (this.searchInput) {
      let timeout;
      this.searchInput.addEventListener('input', (e) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
          const term = e.target.value.trim();
          state.setSearch(term);
          // Se pesquisou e não está em clientes, navega para clientes
          if (term && state.currentRoute !== 'clientes') {
            this.navigate('clientes');
          } else if (state.currentRoute === 'clientes') {
            this.renderCurrent();
          }
        }, 250);
      });
    }

    // Atalho de teclado (Ctrl + K) para buscar cliente; o Ctrl + F do navegador continua normal
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (this.searchInput) {
          this.searchInput.focus();
          this.searchInput.select();
        }
      }
    });
  }
}

// ── Sessão ──────────────────────────────────────────────────
// A entrada acontece na página login.html; aqui só conferimos a sessão e aplicamos as permissões.

function irParaLogin({ expirou = false } = {}) {
  window.location.replace(expirou ? 'login.html?expirou=1' : 'login.html');
}

function exibirUsuario(usuario) {
  state.currentUser = usuario;
  document.getElementById('userNameText').textContent = usuario?.nome || '';
  // cargo cadastrado (ex.: "Farmacêutica Responsável"); sem cargo, o perfil
  document.getElementById('userRoleText').textContent = usuario?.cargo || PERFIS[usuario?.perfil] || '';
  const avatar = document.getElementById('userAvatar');
  if (avatar) avatar.textContent = iniciais(usuario?.nome);
}

function revelarTela() {
  document.body.classList.remove('carregando');
}

function mostrarAviso(titulo, texto, { botao } = {}) {
  const area = document.getElementById('mainContentArea');
  area.innerHTML = `
    <div class="card" style="text-align: center; padding: 48px 24px;">
      <p style="font-size: 1.05rem; font-weight: 800; color: var(--text-title); margin-bottom: 6px;">${escapeHtml(titulo)}</p>
      <p style="font-size: 0.88rem; color: var(--text-muted);">${escapeHtml(texto)}</p>
      ${botao ? `<button type="button" class="btn btn-primary" id="btnAvisoAcao" style="margin-top: 18px;">${escapeHtml(botao)}</button>` : ''}
    </div>`;
  return document.getElementById('btnAvisoAcao');
}

async function iniciarSessao(router) {
  document.getElementById('btnSair').addEventListener('click', () => {
    sessao.limpar();
    irParaLogin();
  });
  window.addEventListener('fc:sessao-expirada', () => irParaLogin({ expirou: true }));
  // O nome mostrado no topo acompanha edições do próprio perfil
  window.addEventListener('fc:usuario-atualizado', () => exibirUsuario(sessao.usuario()));

  if (MODO_DEMO) document.getElementById('badgeModoDemo').style.display = '';

  if (!sessao.autenticado()) {
    irParaLogin();
    return;
  }

  // Busca o usuário atual: valida o token e traz o perfil e os módulos de agora
  // (o administrador pode ter mudado as permissões desde o login).
  let usuario;
  try {
    usuario = await api.me();
  } catch (err) {
    if (err.status === 401) {
      irParaLogin({ expirou: true });
      return;
    }
    revelarTela();
    document.querySelector('.sidebar')?.setAttribute('hidden', '');
    mostrarAviso('Não foi possível conectar', err.message, { botao: 'Tentar novamente' })?.addEventListener('click', () => window.location.reload());
    return;
  }

  exibirUsuario(usuario);
  aplicarPermissoesNaTela(usuario);

  const inicial = primeiraRotaPermitida(usuario);
  revelarTela();
  if (!inicial) {
    mostrarAviso('Nenhum módulo liberado', 'Seu usuário ainda não tem acesso a nenhuma tela. Peça a um administrador para liberar.');
    return;
  }
  state.currentRoute = inicial;
  router.renderCurrent();
}

// Inicializa a aplicação ao carregar o DOM
document.addEventListener('DOMContentLoaded', () => {
  const router = new AppRouter();
  window.appRouter = router;

  state.subscribe(() => {
    router.renderCurrent();
  });

  iniciarSessao(router);
});
