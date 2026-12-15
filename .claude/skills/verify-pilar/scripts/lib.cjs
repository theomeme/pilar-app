// Utilitários para dirigir o Pilar como um vendedor: navegador, login pelo link do e-mail
// (lido no Mailpit do Supabase local), evidências e leitura do banco com a chave de serviço.
// Uso em uma jornada: const v = require("./lib.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");

const RAIZ = execSync("git rev-parse --show-toplevel", { cwd: __dirname }).toString().trim();
const ESTADO = path.join(RAIZ, ".verify", "estado");

function lerEstado() {
  const arquivo = path.join(ESTADO, "supabase.env");
  if (!fs.existsSync(arquivo)) throw new Error("Nenhuma instância: rode scripts/iniciar.sh antes.");
  const env = {};
  for (const linha of fs.readFileSync(arquivo, "utf8").split("\n")) {
    const m = linha.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  env.APP_URL = fs.readFileSync(path.join(ESTADO, "url"), "utf8").trim();
  return env;
}

function carregarPlaywright() {
  try {
    return require("playwright");
  } catch {
    try {
      return require(require.resolve("playwright", { paths: [RAIZ] }));
    } catch {
      throw new Error(
        "Playwright não encontrado. Instale sem mexer no package.json: npm i --no-save playwright && npx playwright install chromium",
      );
    }
  }
}

// Pasta de evidências desta execução: .verify/evidencias/<feature>-<carimbo>/ (sobrevive ao encerrar.sh).
function pastaEvidencias(feature) {
  const carimbo = new Date().toISOString().replace(/[:.]/g, "-");
  const pasta = path.join(RAIZ, ".verify", "evidencias", `${feature}-${carimbo}`);
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

async function abrirNavegador() {
  const { chromium } = carregarPlaywright();
  const navegador = await chromium.launch();
  const contexto = await navegador.newContext({ locale: "pt-BR", viewport: { width: 1100, height: 800 } });
  const pagina = await contexto.newPage();
  return { navegador, contexto, pagina };
}

// Registra um passo: screenshot + snapshot ARIA do <main>, numerados na ordem da jornada.
function criarRegistro(pasta, pagina) {
  let n = 0;
  const passos = [];
  return {
    passos,
    async passo(nome, observado) {
      n += 1;
      const base = `${String(n).padStart(2, "0")}-${nome}`;
      await pagina.screenshot({ path: path.join(pasta, `${base}.png`), fullPage: true });
      const aria = await pagina.locator("body").ariaSnapshot().catch(() => "");
      fs.writeFileSync(path.join(pasta, `${base}.aria.txt`), aria);
      passos.push({ passo: base, url: pagina.url(), observado });
      console.log(`✓ ${base}: ${observado}`);
    },
  };
}

// E-mail único por execução: o RLS isola os dados de cada vendedor, então não há reset de banco.
function emailDeTeste() {
  return `verifica+${Date.now()}@pilar.test`;
}

// Login real: pede o link na tela, lê o e-mail no Mailpit e abre o link no MESMO contexto
// (o fluxo PKCE guarda o code_verifier em cookie do navegador que pediu o link).
async function entrar(pagina, env, email) {
  await pagina.goto(`${env.APP_URL}/login`);
  await pagina.getByLabel("E-mail").fill(email);
  await pagina.getByRole("button", { name: "Receber link de acesso" }).click();
  await pagina.getByText("Enviamos um link de acesso para o seu e-mail.").waitFor();

  let link;
  for (let i = 0; i < 30 && !link; i++) {
    const busca = await fetch(`${env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const { messages = [] } = await busca.json();
    if (messages.length) {
      const msg = await (await fetch(`${env.MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json();
      link = (msg.Text + msg.HTML).match(/https?:\/\/[^\s"<>]+\/auth\/v1\/verify[^\s"<>]*/)?.[0]?.replace(/&amp;/g, "&");
    }
    if (!link) await new Promise((r) => setTimeout(r, 500));
  }
  if (!link) throw new Error(`Nenhum e-mail com link de acesso chegou para ${email} no Mailpit.`);
  await pagina.goto(link);
  await pagina.waitForURL("**/painel");
  return link;
}

// Leitura independente do banco (chave de serviço, ignora RLS). Só para conferir efeitos, nunca para agir.
async function consultar(env, caminho) {
  const r = await fetch(`${env.API_URL}/rest/v1/${caminho}`, {
    headers: { apikey: env.SERVICE_ROLE_KEY, authorization: `Bearer ${env.SERVICE_ROLE_KEY}` },
  });
  if (!r.ok) throw new Error(`Consulta ${caminho} falhou: ${r.status} ${await r.text()}`);
  return r.json();
}

function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(`Falhou: ${mensagem}`);
}

module.exports = {
  RAIZ,
  lerEstado,
  pastaEvidencias,
  abrirNavegador,
  criarRegistro,
  emailDeTeste,
  entrar,
  consultar,
  afirmar,
};
