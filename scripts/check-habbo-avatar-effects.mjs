// Executa com conta descartável; veja docs/correcao-efeitos-habbo.md para as variáveis de ambiente.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const { QA_USERNAME: username, QA_PASSWORD: password } = process.env;
const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
assert(username && password, 'Defina QA_USERNAME e QA_PASSWORD para uma conta descartável.');
const { chromium } = await import(pathToFileURL(path.join(source, 'node_modules/playwright/index.mjs')));
const { PNG } = await import(pathToFileURL(path.join(source, 'node_modules/pngjs/lib/png.js')));
const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_EXECUTABLE, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1100, height: 850 } });
  const base = process.env.WEB_URL ?? 'https://localhost';
  page.on('dialog', dialog => dialog.dismiss());
  await page.goto(base);
  await page.evaluate(async ({ username, password }) => fetch('/account/submit', {
    method: 'POST', body: new URLSearchParams({ username, password }),
  }), { username, password });
  await page.goto(base + '/client', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__vm?.mcp_eval_lingo, null, { timeout: 60000 });
  const run = async code => {
    let timer;
    let result;
    try {
      const response = await Promise.race([
        page.evaluate(code => window.__vm.mcp_eval_lingo(code), code),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Sem resposta: ${code}`)), 15000); }),
      ]);
      result = JSON.parse(response);
    } finally {
      clearTimeout(timer);
    }
    assert.equal(result.success, true, `${code}: ${JSON.stringify(result)}`);
    return result;
  };
  for (let attempt = 0; ; attempt++) {
    const loaded = JSON.parse(await page.evaluate(() => window.__vm.mcp_eval_lingo('getmemnum("Avatar Effect Class")')));
    if (loaded.success && Number(loaded.result_value) > 0) break;
    assert(attempt < 60, 'Classe dos efeitos não carregou.');
    await page.waitForTimeout(1000);
  }
  const sprites = [];
  for (const [name, width, height] of [['bg', 80, 120], ['fg', 64, 116]]) {
    await run(`createMember("fx-probe-${name}", #bitmap)`);
    await run(`member(getmemnum("fx-probe-${name}")).image = image(${width}, ${height}, 32)`);
    const sprite = Number((await run(`reserveSprite("fx-probe-${name}")`)).result_value);
    sprites.push(sprite);
    await run(`sprite(${sprite}).member = member(getmemnum("fx-probe-${name}"))`);
    await run(`sprite(${sprite}).rect = rect(100, 100, ${100 + width}, ${100 + height})`);
    await run(`sprite(${sprite}).locZ = ${10000000 + sprites.length}`);
    await run(`sprite(${sprite}).visible = 1`);
    await run(`sprite(${sprite}).ink = 0`);
  }
  const sprite = sprites[1];
  await run('member(getmemnum("fx-probe-bg")).image.fill(rect(0,0,80,120), rgb(80,100,120))');
  await run('member(getmemnum("fx-probe-fg")).image.fill(rect(0,0,64,116), rgb(255,255,255))');
  await run('member(getmemnum("fx-probe-fg")).image.fill(rect(20,30,45,90), rgb(150,80,40))');
  await run(`sprite(${sprite}).bgColor = rgb(255,255,255)`);
  const canvas = page.locator('canvas').first();
  const canvasWidth = await canvas.evaluate(el => el.width);
  for (const ink of [37, 39]) {
    await run(`sprite(${sprite}).ink = ${ink}`);
    await page.waitForTimeout(500);
    const shot = await canvas.screenshot();
    const png = PNG.sync.read(shot);
    const pixel = (x,y) => {
      const offset = (Math.floor(y * png.width / canvasWidth) * png.width + Math.floor(x * png.width / canvasWidth)) * 4;
      return [...png.data.subarray(offset, offset + 3)];
    };
    if (process.env.SHOT_DIR) {
      fs.mkdirSync(process.env.SHOT_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, `ink-${ink}.png`), shot);
    }
    assert.deepEqual(pixel(110,110), [80,100,120], `Ink ${ink}: fundo branco deve ser transparente`);
    assert.deepEqual(pixel(130,150), ink === 37 ? [150,100,120] : [80,80,40], `Ink ${ink}: composição incorreta`);
    console.log(`OK: ink ${ink} preserva o fundo e compõe a figura.`);
  }
  // Área branca fechada dentro da figura: a máscara não deve apagar o detalhe.
  await run('member(getmemnum("fx-probe-fg")).image.fill(rect(25,40,30,50), rgb(255,255,255))');
  await run('createObject("fx-probe", "Avatar Effect Class")');
  for (const effect of [11, 12]) {
    const avatar = `[#pSprite: sprite(${sprite}), #pXFactor: 64, #pPeopleSize: "h"]`;
    const call = `getObject("fx-probe").define(${effect}, member(getmemnum("fx.${effect}")).text, ${avatar})`;
    await run(call);
    await run(call); // Exercita também a comparação que evita atribuições repetidas.
    const colors = effect === 11 ? [[0,255,0], [0,119,0]] : [[102,204,255], [204,255,255]];
    for (const [index, prop] of ['color', 'bgColor'].entries()) {
      const color = await run(`sprite(${sprite}).${prop}`);
      assert.match(color.result_value, new RegExp(colors[index].join('.*')));
    }
    await page.waitForTimeout(500);
    const shot = await canvas.screenshot();
    const png = PNG.sync.read(shot);
    const pixel = (x,y) => {
      const offset = (Math.floor(y * png.width / canvasWidth) * png.width + Math.floor(x * png.width / canvasWidth)) * 4;
      return [...png.data.subarray(offset, offset + 3)];
    };
    if (process.env.SHOT_DIR) {
      fs.mkdirSync(process.env.SHOT_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, `effect-${effect}.png`), shot);
    }
    assert.deepEqual(pixel(110,110), [80,100,120], `Efeito ${effect}: máscara deve preservar o cenário`);
    assert.deepEqual(pixel(130,160), effect === 11 ? [0,207,0] : [168,237,255], `Efeito ${effect}: figura deve usar as duas cores`);
    assert.deepEqual(pixel(127,145), effect === 11 ? colors[1] : colors[0], `Efeito ${effect}: detalhe branco interno deve permanecer visível`);
    console.log(`OK: efeito ${effect} colore a figura e mantém a silhueta sem retângulo.`);
  }
  for (const prop of ['foreColor', 'backColor']) {
    await run(`sprite(${sprite}).${prop} = 17`);
    assert.equal(Number((await run(`sprite(${sprite}).${prop}`)).result_value), 17);
    await run(`sprite(${sprite}).${prop} = 17`);
    await run(`sprite(${sprite}).${prop} = rgb(12,34,56)`);
    await run(`sprite(${sprite}).${prop} = rgb(12,34,56)`);
    const color = await run(`sprite(${sprite}).${prop === 'foreColor' ? 'color' : 'bgColor'}`);
    assert.match(color.result_value, /12.*34.*56/);
  }
  console.log('OK: foreColor/backColor preservam índices de paleta e RGB.');
} finally {
  await browser.close();
}
