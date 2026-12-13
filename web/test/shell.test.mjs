import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { compile } from '../scripts/compile.mjs';

const source = compile('viewer-shell', true);
function setup(storage = {}) {
  const nodes = new Map();
  const classes = new Set();
  const node = selector => {
    if (!nodes.has(selector)) {
      const listeners = {};
      nodes.set(selector, {
        hidden:true, addEventListener(name, cb) { listeners[name] = cb; },
        setAttribute() {}, focus() { document.activeElement = this; },
        click() { listeners.click(); }, change() { listeners.change(); },
      });
    }
    return nodes.get(selector);
  };
  const document = {
    querySelector:node, addEventListener() {},
    body:{dataset:{},classList:{contains:name=>classes.has(name), toggle(name,on) { if (on) classes.add(name); else classes.delete(name); }}},
  };
  const exports = {};
  runInNewContext(source, {exports, document, window:{localStorage:storage}});
  const shell = new exports.ViewerShell();
  shell.status('ready',true,'');
  return {shell, node, classes, document};
}

test('watch settings survive reload without hiding controls in play', () => {
  const saved = new Map();
  const storage = {getItem:key=>saved.get(key), setItem:(key,value)=>saved.set(key,value)};
  const {node} = setup(storage);
  for (const choice of ['hud','chat','cues']) {
    const input = node('#show-'+choice);
    input.checked = false;
    input.change();
  }
  assert.deepEqual([...saved.keys()], ['rosegold-viewer.watch']);
  const page = setup(storage);
  assert.equal(page.classes.size,3);
  page.shell.setMode('idle','pending');
  assert.equal(page.node('#mode-label').value,'Intervening…');
  page.shell.setMode('play','none',false);
  assert.equal(page.node('#mode-label').value,'Intervening…');
  page.shell.setMode('play','none',true);
  assert.equal(page.node('#mode-label').value,'Manual');
  assert.equal(page.classes.size,0);
  page.shell.setMode('view');
  assert.equal(page.classes.size,3);
  page.node('#view-reset').click();
  assert.equal(setup(storage).classes.size,0);
});

test('storage errors do not block local choices or Escape focus restoration', () => {
  const {node,shell,classes,document} = setup();
  node('#view-toggle').click();
  assert.equal(document.activeElement,node('#show-hud'));
  node('#show-hud').checked = false;
  node('#show-hud').change();
  assert.ok(classes.has('hide-hud'));
  assert.ok(shell.handleKey({code:'Escape',preventDefault(){}}));
  assert.equal(document.activeElement,node('#view-toggle'));
  assert.equal(node('#view-panel').hidden,true);
});

test('drawing notice follows first presentation, world changes, and context recovery', () => {
  const {node,shell} = setup();
  const scene = node('#scene-status');
  shell.world(1);
  assert.equal(scene.hidden,false);
  shell.frame();
  shell.world(1);
  assert.equal(scene.hidden,true);
  shell.world(2);
  assert.equal(scene.hidden,false);
  shell.renderer(false);
  assert.equal(scene.hidden,true);
  shell.renderer(true);
  assert.equal(scene.hidden,false);
  shell.frame();
  assert.equal(scene.hidden,true);
  shell.status('expired',false,'Pair again');
  assert.equal(node('#pair-error').value,'Pair again');
  assert.equal(node('#view-toggle').hidden,true);
});
