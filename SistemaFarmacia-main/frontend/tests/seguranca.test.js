import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// O .htaccess libera só scripts do próprio site (sem 'unsafe-inline'): um onclick="..." no HTML quebraria
// em produção e, pior, abriria a porta para código injetado. Tudo deve usar addEventListener / data-acao.
const raiz = process.cwd() + '/'; // o vitest roda dentro de frontend/
const arquivos = (dir, saida = []) => {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) arquivos(caminho, saida);
    else if (/\.(js|html)$/.test(nome)) saida.push(caminho);
  }
  return saida;
};

describe('política de segurança do conteúdo (CSP)', () => {
  it('nenhum arquivo do sistema usa atributos de evento inline (onclick=, onerror=...) nem javascript:', () => {
    const candidatos = [...arquivos(join(raiz, 'src')), ...readdirSync(raiz).filter(n => n.endsWith('.html')).map(n => join(raiz, n))];
    const achados = [];
    for (const arq of candidatos) {
      readFileSync(arq, 'utf8').split('\n').forEach((linha, i) => {
        if (/\son[a-z]+\s*=\s*["']/i.test(linha) && !/^\s*(\/\/|\*)/.test(linha)) achados.push(`${arq.replace(raiz, '')}:${i + 1}`);
        if (/href\s*=\s*["']javascript:/i.test(linha)) achados.push(`${arq.replace(raiz, '')}:${i + 1}`);
      });
    }
    expect(achados).toEqual([]);
  });

  it('o .htaccess não libera script inline', () => {
    const htaccess = readFileSync(join(raiz, 'public/.htaccess'), 'utf8');
    const csp = htaccess.split('\n').find(l => l.includes('Content-Security-Policy'));
    expect(csp).toMatch(/script-src 'self';/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  });
});
