/**
 * Test environment: jsdom + Obsidian's HTMLElement helpers + a fake vault.
 *
 * Obsidian ships Prototype extensions (createEl, empty, setText, addClass ...)
 * that plugin code takes for granted. jsdom has none of them, so they are
 * installed here before the plugin bundle is required.
 */
const path = require("node:path");
const { JSDOM } = require("jsdom");

const REPO = path.resolve(__dirname, "..");

function installDomExtensions(win) {
  const { document } = win;
  const proto = win.Element.prototype;

  if (!proto.createEl) {
    proto.createEl = function (tag, opts = {}, cb) {
      const el = document.createElement(tag);
      if (opts.cls) el.className = Array.isArray(opts.cls) ? opts.cls.join(" ") : opts.cls;
      if (opts.text != null) el.setText(String(opts.text));
      if (opts.attr) for (const [k, v] of Object.entries(opts.attr)) el.setAttribute(k, v);
      if (opts.type) el.setAttribute("type", opts.type);
      if (opts.value != null) el.value = opts.value;
      if (opts.placeholder) el.setAttribute("placeholder", opts.placeholder);
      this.appendChild(el);
      if (cb) cb(el);
      return el;
    };
    proto.createDiv = function (opts, cb) { return this.createEl("div", opts, cb); };
    proto.createSpan = function (opts, cb) { return this.createEl("span", opts, cb); };
    proto.empty = function () { while (this.firstChild) this.removeChild(this.firstChild); return this; };
    proto.setText = function (t) { this.textContent = t; return this; };
    proto.appendText = function (t) { this.appendChild(document.createTextNode(t)); return this; };
    proto.addClass = function (...c) { this.classList.add(...c.filter(Boolean)); return this; };
    proto.removeClass = function (...c) { this.classList.remove(...c.filter(Boolean)); return this; };
    proto.toggleClass = function (c, on) { this.classList.toggle(c, on); return this; };
    proto.hasClass = function (c) { return this.classList.contains(c); };
    proto.setAttr = function (k, v) { this.setAttribute(k, String(v)); return this; };
    proto.getAttr = function (k) { return this.getAttribute(k); };
    proto.detach = function () { if (this.parentNode) this.parentNode.removeChild(this); return this; };
    proto.insertAfter = function (node) {
      if (this.parentNode) this.parentNode.insertBefore(node, this.nextSibling);
      return this;
    };
    proto.find = function (sel) { return this.querySelector(sel); };
    proto.findAll = function (sel) { return Array.from(this.querySelectorAll(sel)); };
    Object.defineProperty(proto, "innerText", {
      configurable: true,
      get() { return this.textContent; },
      set(v) { this.textContent = v; },
    });
  }
}

function installBrowserStubs(win) {
  win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  win.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  win.matchMedia = win.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  win.requestAnimationFrame = win.requestAnimationFrame || ((cb) => win.setTimeout(() => cb(Date.now()), 0));
  win.cancelAnimationFrame = win.cancelAnimationFrame || ((id) => win.clearTimeout(id));
  win.HTMLElement.prototype.scrollIntoView = function () {};
  win.HTMLElement.prototype.scrollTo = function () {};
}

function setupDom() {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const win = dom.window;
  installDomExtensions(win);
  installBrowserStubs(win);
  global.window = win;
  global.document = win.document;
  global.navigator = win.navigator;
  global.HTMLElement = win.HTMLElement;
  global.Element = win.Element;
  global.Node = win.Node;
  global.getComputedStyle = win.getComputedStyle.bind(win);
  global.activeWindow = win;
  global.activeDocument = win.document;
  global.requestAnimationFrame = win.requestAnimationFrame;
  global.cancelAnimationFrame = win.cancelAnimationFrame;
  global.ResizeObserver = win.ResizeObserver;
  global.IntersectionObserver = win.IntersectionObserver;
  global.__notices = [];
  return win;
}

/** In-memory vault adapter: files are plain strings keyed by path. */
function createVault(files = {}) {
  const store = new Map(Object.entries(files));
  const listeners = {};
  return {
    store,
    files: () => Object.fromEntries(store),
    async exists(p) { return store.has(p) || [...store.keys()].some((k) => k.startsWith(p.replace(/\/$/, "") + "/")); },
    async read(p) {
      if (!store.has(p)) throw new Error(`ENOENT ${p}`);
      return store.get(p);
    },
    async write(p, data) { store.set(p, String(data)); this.emit("modify", p); },
    async stat(p) {
      if (!store.has(p)) return null;
      const s = store.get(p);
      return { type: "file", size: s.length, mtime: (this._mtime ||= new Map()).get(p) || 1 };
    },
    async mkdir() {},
    async remove(p) { store.delete(p); },
    getAbstractFileByPath(p) {
      const norm = String(p).replace(/^\/+|\/+$/g, "");
      if (store.has(norm)) return { path: norm, name: norm.split("/").pop() };
      const prefix = norm + "/";
      if ([...store.keys()].some((k) => k.startsWith(prefix))) return { path: norm, name: norm.split("/").pop(), children: [] };
      return null;
    },
    async createFolder(p) {
      const norm = String(p).replace(/^\/+|\/+$/g, "");
      store.set(norm + "/.keep", "");
    },
    async create(p, data) {
      const norm = String(p).replace(/^\/+|\/+$/g, "");
      if (store.has(norm)) throw new Error("File already exists: " + norm);
      store.set(norm, String(data));
      return { path: norm };
    },
    async modify(file, data) {
      store.set(file.path, String(data));
      return file;
    },
    on(name, cb) { (listeners[name] ||= []).push(cb); return { unregister() {} }; },
    off(name, cb) { listeners[name] = (listeners[name] || []).filter((f) => f !== cb); },
    emit(name, p) { for (const cb of listeners[name] || []) cb({ path: p }); },
    getResourcePath: (p) => `app://local/${p}`,
  };
}

function createApp(files) {
  const vault = createVault(files);
  vault.adapter = vault; // Obsidian exposes the file adapter here; sync.js uses vault.adapter
  const leaves = [];
  const app = {
    vault,
    workspace: {
      getLeavesOfType(type) { return leaves.filter((l) => l.view && l.view.getViewType() === type); },
      getLeaf() {
        const leaf = {
          app,
          view: null,
          async setViewState(state) {
            const factory = app._views.get(state.type);
            this.view = factory(this);
            await this.view.onOpen();
          },
        };
        leaves.push(leaf);
        return leaf;
      },
      revealLeaf() {},
      on() { return { unregister() {} }; },
      getActiveViewOfType() { return null; },
    },
    _views: new Map(),
  };
  return app;
}

/** Loads the built bundle against the stub runtime. */
function loadPlugin(app, { files } = {}) {
  if (files) for (const [k, v] of Object.entries(files)) app.vault.store.set(k, v);
  // eslint-disable-next-line import/no-dynamic-require, global-require
  delete require.cache[require.resolve(path.join(REPO, "tests/.build/plugin.cjs"))];
  const mod = require(path.join(REPO, "tests/.build/plugin.cjs"));
  const PluginClass = mod.plugin.default || mod.plugin;
  const plugin = new PluginClass(app, {
    id: "quest-log",
    name: "Quest Log",
    version: "1.0.0",
    dir: ".obsidian/plugins/quest-log",
  });
  plugin.app = app;
  return { plugin, mod };
}

module.exports = { REPO, setupDom, createApp, createVault, loadPlugin, installDomExtensions };
