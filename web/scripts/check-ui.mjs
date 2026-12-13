import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { compile } from './compile.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const slots = [{item:'stone',count:32}, {item:'oak_planks',count:4}, ...Array(7).fill(null)];
const inventory = {menu:1, revision:1, layout:'player', slots:[...Array(37).fill(null), ['polished_blackstone_pressure_plate',32], ['oak_planks',4], ...Array(7).fill(null)], cursor:null, pending:false};
inventory.slots[28] = ['polished_blackstone_pressure_plate',32];

function batch(header) {
  const json = Buffer.from(JSON.stringify(header));
  const bytes = Buffer.alloc(2 + json.length + (header.section ? 8192 : 0));
  bytes.writeUInt16LE(json.length);
  json.copy(bytes, 2);
  if (header.section) for (let i=0; i<256; i++) bytes.writeUInt16LE(1, 2 + json.length + 2*i);
  return bytes;
}

async function exercise(width, height, hasTouch) {
  const page = await browser.newPage({ viewport:{width,height}, hasTouch });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e); });
  const capture = async name => {
    if (process.argv[2]) await page.screenshot({path:join(process.argv[2],`${width}-${name}.png`)});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name);
  };
  let seq = 0, ack = 0, mode = 'available', granted = false, expired = false, accepted = false;
  const parked = !hasTouch || width > height;
  const clicks = [];
  const contents = structuredClone(inventory);
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (['/', '/viewer.css','/viewer-bundle.js'].includes(path)) return route.fulfill({
      path: join(dist, path === '/' ? 'index.html' : path.slice(1)),
      headers: { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; worker-src blob:; style-src 'self'; img-src 'self' blob:; connect-src 'self' https://cdn.jsdelivr.net; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" },
    });
    if (path === '/session') return route.fulfill(accepted ? {json:{lease:'aa'}} : {status:403});
    if (path !== '/next') return route.fulfill({status:404});
    if (expired) return route.fulfill({status:410});
    const frame = route.request().postDataJSON()?.i;
    if (frame) {
      ack = frame[1];
      if (frame[2] === 1) mode = 'play';
      if (frame[2] === 2) mode = 'inventory';
      contents.pending = frame[2] === 3;
      if (frame[2] === 3) {
        const [slot, op, button] = frame.slice(5);
        clicks.push([slot, op, button]);
        if (op === 0 && button === 0) [contents.cursor, contents.slots[slot]] = [contents.slots[slot], contents.cursor];
        contents.revision++;
      }
      if (frame[2] === 0 && mode !== 'available') mode = 'pause';
      if (frame[2] === 4) mode = 'pause';
      if (frame[2] === (parked ? 7 : 5)) granted = false;
    }
    const control = granted ? {grant:1, ack, mode, canReturn:!parked && !contents.cursor, canChat:true, checkpoint:mode === 'available' || !parked ? 'none' : 'parked', canResume:parked && !contents.cursor, canRestart:parked && !contents.cursor, inventory:mode === 'inventory' ? contents : undefined} : null;
    const initial = seq === 0 ? {air:[0],center:[0,0,0],eye:[8,3,2],look:[0,-0.25,1],section:{kind:'states',position:[0,0,0]},hud:{health:19,food:18,selected:0,slots,mining:null},chat:{epoch:1,entries:[[1,'Ready at the bridge.']]}} : {};
    return route.fulfill({body:batch({epoch:1, seq:++seq, status:'ready',protocol:777,yaw:0,control,...initial})});
  });
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.requestPointerLock = () => Promise.reject(new Error('No capture'));
    window.meshReplies = 0;
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', ({data}) => { if (data.vertices?.[0]?.length) window.meshReplies++; });
      }
    };
  });
  await page.goto(hasTouch ? 'http://192.0.2.1/' : 'http://localhost/');
  const at = id => page.locator('#'+id);
  const click = id => hasTouch ? at(id).tap() : at(id).click();
  await capture('pair');
  for (const value of ['bad','a'.repeat(64)]) {
    await at('secret').fill(value);
    await click('connect');
    await at('pair-error').waitFor();
  }
  accepted = true;
  await at('secret').fill('a'.repeat(64));
  await click('connect');
  await at('view-toggle').waitFor();
  await at('scene-status').waitFor({state:'hidden'});
  assert.ok(await page.evaluate(() => window.meshReplies > 0), 'embedded worker returned terrain');
  if (hasTouch) assert.equal(await page.evaluate(() => isSecureContext), false);
  assert.equal(await at('take-control').isVisible(),false);
  await capture('watch');
  if (!hasTouch) {
    await page.evaluate(() => {
      const gl = document.querySelector('.viewport > canvas').getContext('webgl2');
      window.loss = gl.getExtension('WEBGL_lose_context');
      window.loss.loseContext();
    });
    await at('renderer-status').waitFor();
    await page.evaluate(() => window.loss.restoreContext());
    await at('renderer-status').waitFor({state:'hidden'});
    await at('scene-status').waitFor({state:'hidden'});
  }
  await click('view-toggle');
  await click('show-hud');
  await capture('settings');
  await page.keyboard.press('Escape');
  assert.equal(await at('hud').isVisible(),false);
  granted = true;
  await click('take-control');
  if (!hasTouch) await click('play-keyboard');
  await page.waitForSelector('body[data-mode="play"]');
  await at('hud').waitFor();
  await page.waitForFunction(() => document.querySelector('#mode-label').value === 'Manual');
  await capture('play');
  await page.keyboard.press('t');
  await at('chat-input').fill('Walking');
  await capture('chat');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await at('pause-menu').waitFor();
  await capture('pause');
  if (parked) {
    await click('restart-script');
    await capture('restart');
    await page.keyboard.press('Escape');
  }
  await click('open-inventory');
  await page.locator('[data-slot]').first().waitFor();
  await page.locator('[data-slot="28"]').focus();
  await page.waitForFunction(() => /stone/i.test(document.querySelector('#item-detail').textContent));
  const fallback = await page.evaluate(() => {
    const cell = document.querySelector('[data-slot="28"]');
    const label = cell.querySelector('.item');
    const bounds = cell.getBoundingClientRect(), text = label.getBoundingClientRect();
    const next = document.querySelector('[data-slot="37"]').getBoundingClientRect();
    return {
      noIcon: cell.hasAttribute('data-no-icon'),
      contained: text.left >= bounds.left && text.right <= bounds.right && text.top >= bounds.top && text.bottom <= bounds.bottom,
      pointerEvents: getComputedStyle(label).pointerEvents,
      nextSlot: document.elementFromPoint(next.x + next.width / 2, next.y + 2)?.closest('[data-slot]')?.dataset.slot,
    };
  });
  assert.deepEqual(fallback, {noIcon:true, contained:true, pointerEvents:'none', nextSlot:'37'}, 'raised fallback label must not cover the slot below');
  await capture('inventory');
  await page.evaluate(() => {
    const panel = document.querySelector('#inventory-panel');
    const slot = document.querySelector('[data-slot="37"]');
    const measure = () => [panel.getBoundingClientRect().width, slot.getBoundingClientRect().x];
    window.inventoryStart = measure();
    window.inventoryPending = [];
    const grid = document.querySelector('#inventory');
    const observer = new MutationObserver(() => {
      if (panel.hidden) return observer.disconnect();
      if (grid.getAttribute('aria-busy') === 'true') window.inventoryPending.push(measure());
    });
    observer.observe(grid, {attributes:true, attributeFilter:['aria-busy']});
  });
  const slot = n => page.locator(`[data-slot="${n}"]`);
  const edge = {x:(await slot(37).boundingBox()).width / 2, y:2};
  if (hasTouch) {
    await slot(37).tap({position:edge});
    await at('carried').waitFor();
    await page.waitForSelector('#inventory[aria-busy="false"]');
    await slot(39).tap();
    await at('carried').waitFor({state:'hidden'});
    assert.deepEqual(clicks, [[37,0,0],[39,0,0]]);
  } else {
    const frame = page.waitForRequest(req => req.url().endsWith('/next') && req.postDataJSON()?.i?.[2] === 3);
    await slot(37).click({modifiers:['Shift'], position:edge});
    await (await frame).response();
    await page.waitForRequest(req => req.url().endsWith('/next') && req.postDataJSON()?.i?.[2] === 2);
    assert.deepEqual(clicks, [[37,1,0]]);
  }
  await page.waitForSelector('#inventory[aria-busy="false"]');
  const [start, pending] = await page.evaluate(() => [window.inventoryStart, window.inventoryPending]);
  assert.ok(pending.length > 0);
  for (const bounds of pending) assert.deepEqual(bounds, start, 'inventory shifted during click');
  if (parked) {
    await click('close-inventory');
    await click('resume-script');
  } else await at('inventory-panel .return-script').click();
  await page.waitForSelector('body[data-mode="view"]');
  await click('view-toggle');
  await click('view-reset');
  assert.equal(await at('hud').isVisible(),true);
  expired = true;
  await at('connection').waitFor();
  await capture('expired');
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`Passed ${width}×${height}`);
}

async function checkInstances() {
  const page = await browser.newPage();
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({contentType:'text/html', body:'<canvas width="256" height="256"></canvas>'});
    const module = /^\/([\w-]+)\.js$/.exec(path);
    return module ? route.fulfill({contentType:'text/javascript', body:compile(module[1])}) : route.abort();
  });
  await page.goto('http://localhost/');
  const result = await page.evaluate(async () => {
    const { EntityLayer } = await import('/entity-layer.js');
    const { cameraMatrix } = await import('/camera.js');
    const gl = document.querySelector('canvas').getContext('webgl2');
    const draw = gl.drawArraysInstanced.bind(gl);
    let instances = 0;
    gl.drawArraysInstanced = (...args) => { instances = Math.max(instances, args[3]); draw(...args); };
    const image = document.createElement('canvas');
    image.width = image.height = 64;
    const ctx = image.getContext('2d');
    ctx.fillStyle = 'red';
    ctx.fillRect(0,0,64,64);
    const layer = new EntityLayer();
    layer.attach(gl);
    layer.setPack({ image, width:64, height:64, rects:new Map([['cow',{x:0,y:0,w:64,h:64}]]) });
    layer.replaceAll([-1,1].map((x,id) => ({ id, kind:'cow', x, y:0, z:4, yaw:0, pitch:0 })));
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    layer.draw({gl, camera:cameraMatrix([0,0,1],1,0), eye:[0,1,0], atlas:null, atlasTexture:null});
    const pixels = new Uint8Array(256*256*4);
    gl.readPixels(0,0,256,256,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    const halves = [0,0];
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 100) halves[(i / 4 % 256) >> 7]++;
    layer.dispose();
    return {instances, halves, error:gl.getError()};
  });
  assert.equal(result.error, 0);
  assert.equal(result.instances, 2);
  assert.ok(result.halves.every(count => count > 100), JSON.stringify(result));
  console.log('Passed instanced WebGL2 pixel check');
  const distant = await page.evaluate(async () => {
    const { TerrainRenderer } = await import('/renderer.js');
    const { sky } = await import('/atmosphere.js');
    const canvas = document.querySelector('canvas');
    const gl = canvas.getContext('webgl2');
    const renderer = new TerrainRenderer(canvas, {airStateIds:[0], workerFactory:()=>null, meshBudgetMs:1000});
    renderer.setPose([8,8,0],[0,0,1],0);
    const cells = new Uint16Array(4096).fill(0xffff);
    for (let y=6; y<10; y++) for (let x=6; x<10; x++) cells[x+256*y] = 1;
    renderer.setGhosts([0,0,4],cells);
    await new Promise(requestAnimationFrame);
    const pixel = () => {
      const rgba = new Uint8Array(4);
      gl.readPixels(128,128,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      return [...rgba];
    };
    const ghost = pixel();
    renderer.setPaths([{name:'far route',color:0xff0000,points:[[6,8,64],[8,8,64],[10,8,64]]}]);
    await new Promise(requestAnimationFrame);
    const path = pixel();
    renderer.dispose();
    return {ghost, path, sky:sky.map(value=>Math.round(value*255)), error:gl.getError()};
  });
  assert.equal(distant.error,0);
  assert.ok(distant.ghost.slice(0,3).some((value,axis)=>Math.abs(value-distant.sky[axis])>8),'ghosts remain visible at 64 blocks');
  assert.deepEqual(distant.path,[255,0,0,255],'distant paths retain their color');
  console.log('Passed distant overlay WebGL2 pixel check');
  const measure = (nearest, leaves=false) => page.evaluate(async ({nearest, leaves}) => {
    const { TerrainRenderer } = await import('/renderer.js');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    document.body.append(canvas);
    const renderer = new TerrainRenderer(canvas, {airStateIds:[0], meshBudgetMs:1000});
    const gl = canvas.getContext('webgl2');
    const image = document.createElement('canvas');
    image.width = 48;
    image.height = 16;
    const ctx = image.getContext('2d');
    ctx.fillStyle = '#f0f';
    ctx.fillRect(0,0,48,16);
    for (let x=0; x<16; x++) for (let y=0; y<16; y++) {
      ctx.fillStyle = (x+y)%2 ? '#fff' : '#000';
      ctx.fillRect(16+x,y,1,1);
    }
    if (nearest) {
      const param = gl.texParameteri.bind(gl);
      gl.texParameteri = (target,name,value) => param(target,name,
        name === gl.TEXTURE_MIN_FILTER || name === gl.TEXTURE_MAG_FILTER ? gl.NEAREST : value);
    }
    if (leaves) for (let i=0; i<16; i+=4) ctx.clearRect(16+i,0,1,16);
    renderer.setAtlas({image, columns:3, rows:1, tilesFor:()=>Array(6).fill(1), modelFor:()=>leaves?'leaves':undefined});
    const floor = new Uint16Array(4096);
    floor.fill(1,0,256);
    for (const x of [-1,0]) for (const z of [0,1]) renderer.replaceSection([x,0,z],floor);
    renderer.setManual(true);
    let last, near, changed=0, colored=0, contrast=0, flashes=0;
    for (let i=0; i<10; i++) {
      const yaw = i * 0.13, a = yaw * Math.PI / 180;
      renderer.setPose([0,2.5,0],[-Math.sin(a),0,Math.cos(a)],yaw);
      await new Promise(requestAnimationFrame);
      const pixels = new Uint8Array(160*16*4);
      gl.readPixels(48,100,160,16,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      for (let j=0; j<pixels.length; j+=4) {
        if (Math.abs(pixels[j]-pixels[j+1]) > 2) colored++;
        if (last && Math.abs(pixels[j]-last[j]) > 32) changed++;
      }
      last=pixels.slice();
      gl.readPixels(48,0,160,16,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      for (let j=0; j<pixels.length; j+=4) {
        if (Math.abs(pixels[j]-pixels[j+1]) > 2) colored++;
        if (near && Math.abs(pixels[j]-near[j]) > 200) flashes++;
        if (pixels[j]<10 || pixels[j]>245) contrast++;
      }
      near=pixels;
    }
    renderer.setPose([0,1.45,0],[0,0,1],0);
    await new Promise(requestAnimationFrame);
    const close = new Uint8Array(160*16*4);
    gl.readPixels(48,0,160,16,gl.RGBA,gl.UNSIGNED_BYTE,close);
    let crisp = 0;
    for (let j=0; j<close.length; j+=4) if (close[j]<10 || close[j]>245) crisp++;
    renderer.dispose();
    return {changed, colored, contrast, flashes, crisp, error:gl.getError()};
  }, {nearest, leaves});
  const baseline = await measure(true);
  const sweep = await measure(false);
  const leaves = await measure(false,true);
  console.log('Terrain sweep', {baseline, sweep, leaves});
  assert.equal(leaves.error,0);
  assert.ok(leaves.changed<200 && leaves.flashes<1000,'dense foliage stays stable during rotation');
  assert.ok(leaves.crisp>1000 && leaves.crisp<sweep.crisp*0.9,'leaf holes and solid pixels both survive');
  assert.ok(baseline.changed>1000, 'control sweep must reproduce shimmer');
  assert.equal(sweep.error,0);
  assert.equal(sweep.colored,0,'sky cracks or adjacent atlas colors');
  assert.ok(baseline.flashes>1000 && sweep.flashes<baseline.flashes/10,'nearby texels should not flash on turns');
  assert.ok(sweep.contrast>10000 && sweep.crisp>2000,'texture interiors stay sharp as the camera approaches');
  assert.ok(sweep.changed<200,'distant checkerboard shimmers during rotation');
  await page.close();
}

try {
  await checkInstances();
  await exercise(1280,800,false);
  await exercise(390,844,true);
  await exercise(740,360,true);
} finally {
  await browser.close();
}
