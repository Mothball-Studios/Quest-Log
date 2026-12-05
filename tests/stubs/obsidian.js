/**
 * Minimal `obsidian` module stub for headless tests.
 *
 * The real plugin imports a handful of classes from the Obsidian runtime. This
 * file reproduces just enough of that surface to construct the plugin, open the
 * view, and drive the UI against jsdom. It is not a compatibility layer: if a
 * new Obsidian API is used by src/, add it here and a real-vault smoke test
 * still needs to pass.
 */

function makeEl(tag, opts = {}) {
  const el = document.createElement(tag);
  if (opts.cls) el.className = Array.isArray(opts.cls) ? opts.cls.join(" ") : opts.cls;
  if (opts.text != null) el.setText(String(opts.text));
  if (opts.attr) for (const [k, v] of Object.entries(opts.attr)) el.setAttribute(k, v);
  if (opts.type) el.setAttribute("type", opts.type);
  if (opts.href) el.setAttribute("href", opts.href);
  return el;
}

class Plugin {
  constructor(app, manifest) {
    this.app = app;
    this.manifest = manifest || { id: "quest-log", dir: ".obsidian/plugins/quest-log", version: "0.0.0" };
    this.commands = [];
    this.ribbon = [];
    this.settingTabs = [];
  }
  addCommand(cmd) { this.commands.push(cmd); return cmd; }
  addRibbonIcon(icon, title, cb) { this.ribbon.push({ icon, title, cb }); return { remove() {} }; }
  addSettingTab(tab) { this.settingTabs.push(tab); }
  registerView(type, factory) { (this.app._views ||= new Map()).set(type, factory); }
  registerEvent() {}
  registerDomEvent() {}
  registerInterval() {}
  _dataPath() { return (this.manifest.dir || ".obsidian/plugins/quest-log") + "/data.json"; }
  async loadData() {
    const p = this._dataPath();
    if (this.app.vault && this.app.vault.store.has(p)) {
      try { return JSON.parse(this.app.vault.store.get(p)); } catch (_e) { return null; }
    }
    return this.app.__data ?? null;
  }
  async saveData(d) {
    const clone = JSON.parse(JSON.stringify(d));
    this.app.__data = clone;
    this.app.__saves = (this.app.__saves || 0) + 1;
    if (this.app.vault) {
      // Obsidian's saveData writes data.json inside the plugin dir; the live-sync
      // watcher reads that same file through the vault adapter.
      this.app.vault.store.set(this._dataPath(), JSON.stringify(clone));
      this.app.vault._mtime = this.app.vault._mtime || new Map();
      this.app.vault._mtime.set(this._dataPath(), Date.now() + (this.app.__saves || 0));
    }
  }
}

class View {
  constructor(leaf) {
    this.leaf = leaf;
    this.app = leaf && leaf.app;
    this.containerEl = document.createElement("div");
    this.containerEl.className = "workspace-leaf-content";
    const header = document.createElement("div");
    header.className = "view-header";
    const content = document.createElement("div");
    content.className = "view-content";
    this.containerEl.appendChild(header);
    this.containerEl.appendChild(content);
  }
  getViewType() { return "view"; }
  getDisplayText() { return "View"; }
  getIcon() { return ""; }
  registerEvent() {}
  registerDomEvent() {}
  registerInterval() {}
  addAction() { return { remove() {} }; }
}

class ItemView extends View {
  constructor(leaf) { super(leaf); }
}

class Modal {
  constructor(app) { this.app = app; this.titleEl = document.createElement("h2"); this.contentEl = document.createElement("div"); }
  open() { document.body.appendChild(this.contentEl); if (this.onOpen) this.onOpen(); }
  close() { if (this.onClose) this.onClose(); this.contentEl.remove(); }
}

class Setting {
  constructor(containerEl) {
    this.settingEl = makeEl("div", { cls: "setting-item" });
    if (containerEl) containerEl.appendChild(this.settingEl);
    this.components = [];
  }
  setName(n) { this.settingEl.createEl("div", { cls: "setting-item-name", text: n }); return this; }
  setDesc(d) { this.settingEl.createEl("div", { cls: "setting-item-description", text: d }); return this; }
  setHeading() { return this; }
  addText(cb) {
    const input = makeEl("input", { type: "text" });
    this.settingEl.appendChild(input);
    cb({ inputEl: input, setValue: (v) => { input.value = v; return this; }, onChange: () => this, setPlaceholder: () => this });
    return this;
  }
  addTextArea(cb) {
    const input = makeEl("textarea");
    this.settingEl.appendChild(input);
    cb({ inputEl: input, setValue: (v) => { input.value = v; return this; }, onChange: () => this });
    return this;
  }
  addToggle(cb) {
    const input = makeEl("input", { type: "checkbox" });
    this.settingEl.appendChild(input);
    cb({ inputEl: input, setValue: (v) => { input.checked = Boolean(v); return this; }, onChange: () => this });
    return this;
  }
  addSlider(cb) {
    const input = makeEl("input", { type: "range" });
    this.settingEl.appendChild(input);
    cb({
      sliderEl: input,
      setLimits: () => this,
      setValue: (v) => { input.value = v; return this; },
      setDynamicTooltip: () => this,
      onChange: () => this,
    });
    return this;
  }
  addButton(cb) {
    const btn = makeEl("button");
    this.settingEl.appendChild(btn);
    cb({ buttonEl: btn, setButtonText: (t) => { btn.textContent = t; return this; }, setCta: () => this, onClick: () => this });
    return this;
  }
  addDropdown(cb) {
    const select = makeEl("select");
    this.settingEl.appendChild(select);
    cb({ selectEl: select, addOption: () => this, setValue: () => this, onChange: () => this });
    return this;
  }
}

class PluginSettingTab {
  constructor(app, plugin) { this.app = app; this.plugin = plugin; this.containerEl = document.createElement("div"); }
  display() {}
}

class Notice {
  constructor(message) { (globalThis.__notices ||= []).push(String(message)); }
  hide() {}
}

class TAbstractFile {}
class TFile extends TAbstractFile {}
class TFolder extends TAbstractFile {}

const Platform = { isDesktop: true, isMobile: false, isDesktopApp: true, isMobileApp: false };

function setIcon(el, name) { el.setAttribute("data-icon", name); }
function setTooltip() {}
function normalizePath(p) { return String(p).replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, ""); }
async function requestUrl() { throw new Error("requestUrl is not stubbed"); }
function debounce(fn) { return fn; }

module.exports = {
  Plugin,
  View,
  ItemView,
  Modal,
  Setting,
  PluginSettingTab,
  Notice,
  TAbstractFile,
  TFile,
  TFolder,
  Platform,
  setIcon,
  setTooltip,
  normalizePath,
  requestUrl,
  debounce,
};
