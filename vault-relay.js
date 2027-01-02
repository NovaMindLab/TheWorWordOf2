// 万域争锋 · 本机核心服务（8095 端口，随游戏启动）
// 职责：手机扫码识别中继 + 加密核心存储（AES-256-GCM）+ 时长/付款/管理员校验 + 核心文件完整性巡检
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const root = __dirname;
const PORT = 8095;
const sessions = new Map(); // token -> { mode, status, result, at }

// ---------- 隐藏核心存储：AES-256-GCM 加密，存放在用户目录隐藏位置（不在游戏目录、不暴露给客户端界面） ----------
const CORE_DIR = path.join(process.env.LOCALAPPDATA || os.homedir(), 'WYZF');
const CORE_FILE = path.join(CORE_DIR, 'core.dat');
const KEY_SALT = 'WYZF-CORE-v1-9f3a7c';
const ADMIN_CODE_HASH = '23f46aae9aab82e5395a94de24a1eb97af7053a0622baad23ceb783eec1b6ade';
const PROTECTED_FILES = ['game.js', 'lobby.js', 'account.js', 'data.js', 'index.html', 'styles.css', 'vault-scan.html', 'core-bridge.js', 'vault-relay.js', 'qrcode.js', 'editor.html', 'editor-server.js', '启动万域争锋.bat', '卸载万域争锋.bat', 'lang.js', 'lang-dict-1.js', 'lang-dict-2.js', 'lang-dict-3.js', 'lang-dict-4.js', 'lang-dict-5.js', 'lang-dict-6.js', 'lang-dict-7.js', 'lang-dict-8.js', 'lang-dict-9.js', 'lang-dict-10.js', 'lang-dict-11.js', 'lang-dict-12.js', 'lang-dict-13.js', 'lang-dict-14.js', 'lang-dict-15.js', 'lang-dict-16.js', 'audio.js'];
// 服务端权威商品目录：客户端只能传 sku，价格 / 类型 / 发货内容一律由核心服务决定
const SKU_CATALOG = {
  d6: { price: 6, kind: 'diamond', title: '30 钻', payload: { n: 30 } },
  d30: { price: 30, kind: 'diamond', title: '160 钻', payload: { n: 160 } },
  d68: { price: 68, kind: 'diamond', title: '360 钻', payload: { n: 360 } },
  d128: { price: 128, kind: 'diamond', title: '640 钻', payload: { n: 640 } },
  pk_oil: { price: 18, kind: 'pack', title: '石油大礼包', payload: { oilPerBattle: 2000, id: 'pk_oil' } },
  pk1: { price: 6, kind: 'pack', title: '新手礼包', payload: { diamond: 30, oil: 1000, timeSec: 3600, id: 'pk1' } },
  pk2: { price: 30, kind: 'pack', title: '成长礼包', payload: { diamond: 160, oil: 5000, timeSec: 86400, id: 'pk2' } },
  pk3: { price: 12, kind: 'pack', title: '周末礼包', payload: { diamond: 60, oil: 2000, timeSec: 14400, id: 'pk3' } },
  vip: { price: 19, kind: 'vip', title: 'VIP 会员（19 元/月）', payload: {} },
  svip: { price: 45, kind: 'svip', title: 'SVIP 会员（45 元/月）', payload: {} },
  time_3600: { price: 2, kind: 'time', title: '1 小时时长（小时卡）', payload: { sec: 3600, name: '小时卡' } },
  time_86400: { price: 7, kind: 'time', title: '1 天时长（日卡）', payload: { sec: 86400, name: '日卡' } },
  time_604800: { price: 39, kind: 'time', title: '1 星期时长（周卡）', payload: { sec: 604800, name: '周卡' } },
  time_2592000: { price: 128, kind: 'time', title: '1 个月时长（月卡）', payload: { sec: 2592000, name: '月卡' } },
  time_31536000: { price: 988, kind: 'time', title: '1 年时长（年卡）', payload: { sec: 31536000, name: '年卡' } }
};
let core = null;
let saveTimer = null;

function machineKey() {
  let user = 'u';
  try { user = os.userInfo().username; } catch (e) { /* ignore */ }
  const seed = [os.hostname(), user, os.platform(), os.arch(), KEY_SALT].join('|');
  return crypto.scryptSync(seed, KEY_SALT, 32);
}
function freshCore() { return { v: 1, installs: {}, admin: null, manifest: null, locked: false, alerts: [], createdAt: Date.now() }; }
function loadCore() {
  try {
    const raw = fs.readFileSync(CORE_FILE, 'utf8');
    const parts = raw.split('.');
    if (parts.length !== 3) throw new Error('bad');
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const data = Buffer.from(parts[2], 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', machineKey(), iv);
    d.setAuthTag(tag);
    const txt = Buffer.concat([d.update(data), d.final()]).toString('utf8');
    const obj = JSON.parse(txt);
    if (!obj || obj.v !== 1) throw new Error('bad');
    obj.installs = obj.installs || {};
    obj.alerts = obj.alerts || [];
    obj.admin = obj.admin || null;
    return obj;
  } catch (e) {
    if (e && e.code !== 'ENOENT' && fs.existsSync(CORE_FILE)) {
      const c = freshCore();
      c.locked = true;
      c.alerts.push({ at: Date.now(), type: '核心存储异常', detail: '核心数据校验失败，已锁定安全功能' });
      return c;
    }
    return freshCore();
  }
}
function saveCore() {
  try {
    fs.mkdirSync(CORE_DIR, { recursive: true });
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', machineKey(), iv);
    const enc = Buffer.concat([c.update(JSON.stringify(core), 'utf8'), c.final()]);
    const tag = c.getAuthTag();
    fs.writeFileSync(CORE_FILE, iv.toString('base64') + '.' + tag.toString('base64') + '.' + enc.toString('base64'));
  } catch (e) { /* ignore */ }
}
function saveCoreSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; saveCore(); }, 1200);
}

// ---------- 完整性巡检：核心文件被改动即自动锁定安全功能并记录（仅在服务运行期间生效） ----------
function fileHashes() {
  const out = {};
  for (const f of PROTECTED_FILES) {
    try { out[f] = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex'); }
    catch (e) { out[f] = 'missing'; }
  }
  return out;
}
function checkIntegrity() {
  const now = fileHashes();
  if (!core.manifest || !core.manifest.hashes) { core.manifest = { hashes: now, at: Date.now() }; saveCore(); return true; }
  const old = core.manifest.hashes;
  const changed = PROTECTED_FILES.filter((f) => old[f] !== now[f]);
  if (changed.length) {
    if (!core.locked) {
      core.locked = true;
      core.alerts.unshift({ at: Date.now(), type: '核心文件完整性异常', detail: '检测到核心文件被改动：' + changed.join('、') + '，安全功能已自动锁定' });
      if (core.alerts.length > 100) core.alerts.pop();
      saveCore();
    }
    return false;
  }
  return true;
}

// ---------- 核心数据访问 ----------
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function getInstall(id) {
  if (!id) return null;
  if (!core.installs[id]) core.installs[id] = { id, createdAt: Date.now(), time: {}, admin: null, funds: { balance: 0, ledger: [] }, orders: {}, locked: false, alerts: [] };
  const inst = core.installs[id];
  inst.time = inst.time || {};
  inst.funds = inst.funds || { balance: 0, ledger: [] };
  inst.funds.ledger = inst.funds.ledger || [];
  inst.orders = inst.orders || {};
  inst.alerts = inst.alerts || [];
  return inst;
}
function isLocked(inst) { return !!(core.locked || (inst && inst.locked)); }
function timeState(t) {
  return { todaySeconds: Math.max(0, t.todaySeconds || 0), timeCardUntil: t.timeCardUntil || 0, timeCardName: t.timeCardName || '', date: t.date || todayStr(), admin: !!t.admin, rolled: !!t.rolled };
}
function hashCode(code) { return crypto.createHash('sha256').update(KEY_SALT + String(code || '').trim()).digest('hex'); }
function safeEq(a, b) {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  if (A.length !== B.length) return false;
  try { return crypto.timingSafeEqual(A, B); } catch (e) { return false; }
}
function fundsView(inst) { return { balance: inst.funds.balance, ledger: inst.funds.ledger.slice(0, 60) }; }
function isServerAdmin(account) { return !!(core.admin && core.admin.account === String(account || '')); }
function orderView(o) { return { id: o.id, sku: o.sku || '', title: o.title, price: o.price, kind: o.kind, payload: o.payload || {}, account: o.account }; }
// 已校验付款/管理员发放后，由核心服务直接发放时长卡（客户端无法伪造）
function grantTimeFromOrder(inst, o) {
  const payload = o.payload || {};
  let cardMs = 0, cardName = '';
  if (o.kind === 'time') { cardMs = (Number(payload.sec) || 0) * 1000; cardName = payload.name || '时长卡'; }
  else if (o.kind === 'pack' && payload.timeSec) { cardMs = (Number(payload.timeSec) || 0) * 1000; cardName = '时长卡'; }
  if (cardMs <= 0) return;
  let t = inst.time[o.account];
  if (!t) { t = { todaySeconds: 0, timeCardUntil: 0, timeCardName: '', date: todayStr(), admin: isServerAdmin(o.account), lastTick: Date.now() }; inst.time[o.account] = t; }
  const base = Math.max(t.timeCardUntil || 0, o.createdAt || Date.now());
  t.timeCardUntil = base + cardMs;
  if (cardName) t.timeCardName = cardName;
  t.lastTick = Date.now();
}

function lanIp() {
  const nets = os.networkInterfaces();
  const cands = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      if (/^169\.254\./.test(net.address)) continue;
      cands.push(net.address);
    }
  }
  const score = (ip) => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  cands.sort((a, b) => score(a) - score(b));
  return cands[0] || '127.0.0.1';
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}
function json(res, code, data) {
  cors(res);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function newToken() {
  return Math.random().toString(36).slice(2, 6) + Date.now().toString(36).slice(-4);
}

core = loadCore();
checkIntegrity();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:' + PORT);
  try {
    if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); return res.end(); }
    if (url.pathname === '/api/vault/ping') return json(res, 200, { ok: true, ip: lanIp(), port: PORT });

    // ============ 本机核心服务接口 ============
    if (url.pathname === '/api/core/hello' || url.pathname === '/api/core/status') {
      const body = req.method === 'POST' ? await readBody(req) : {};
      const inst = getInstall(body.install || '');
      if (!inst) return json(res, 400, { ok: false, error: 'missing install' });
      checkIntegrity(); // 每次状态查询同步校验一次核心文件
      return json(res, 200, { ok: true, locked: isLocked(inst), alerts: (inst.alerts || []).length + (core.alerts || []).length, adminAccount: core.admin ? core.admin.account : null, online: true });
    }
    if (url.pathname === '/api/core/whoami' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      if (!inst) return json(res, 400, { ok: false });
      checkIntegrity();
      return json(res, 200, { ok: true, admin: isServerAdmin(body.account), adminBound: !!core.admin, locked: isLocked(inst) });
    }
    if (url.pathname === '/api/core/time/init' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      const account = String(body.account || '');
      if (!inst || !account) return json(res, 400, { ok: false });
      let t = inst.time[account];
      if (!t) {
        t = {
          todaySeconds: Math.max(0, Number(body.todaySeconds) || 0),
          timeCardUntil: Number(body.timeCardUntil) || 0,
          timeCardName: String(body.timeCardName || ''),
          date: String(body.date || todayStr()),
          admin: isServerAdmin(account),
          lastTick: Date.now()
        };
        inst.time[account] = t;
        saveCoreSoon();
      }
      t.admin = isServerAdmin(account);
      return json(res, 200, { ok: true, state: timeState(t), locked: isLocked(inst) });
    }
    if (url.pathname === '/api/core/time/tick' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      const account = String(body.account || '');
      if (!inst || !account) return json(res, 400, { ok: false });
      const t = inst.time[account];
      if (!t) return json(res, 404, { ok: false, missing: true });
      t.admin = isServerAdmin(account); // 管理员身份只由核心服务判定，客户端无法伪造
      const now = Date.now();
      const dt = Math.min(5, Math.max(0, (now - (t.lastTick || now)) / 1000));
      t.lastTick = now;
      const today = todayStr();
      t.rolled = false;
      if (t.date !== today) { t.date = today; t.todaySeconds = 900; t.rolled = true; }
      // 客户端只能主动减少（如清空/退出），不能增加
      if (body.localToday != null && isFinite(Number(body.localToday))) {
        const lt = Math.max(0, Number(body.localToday));
        if (lt < t.todaySeconds) t.todaySeconds = lt;
      }
      if (body.localCardUntil != null && isFinite(Number(body.localCardUntil))) {
        const lc = Math.max(0, Number(body.localCardUntil));
        if (lc < (t.timeCardUntil || 0)) t.timeCardUntil = lc;
      }
      if (!t.admin && (t.timeCardUntil || 0) <= now && body.active) {
        t.todaySeconds = Math.max(0, t.todaySeconds - dt);
      }
      saveCoreSoon();
      return json(res, 200, { ok: true, state: timeState(t), locked: isLocked(inst) });
    }
    if (url.pathname === '/api/core/time/grant' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      const account = String(body.account || '');
      if (!inst || !account) return json(res, 400, { ok: false });
      let t = inst.time[account];
      if (!t) { t = { todaySeconds: 0, timeCardUntil: 0, timeCardName: '', date: todayStr(), admin: isServerAdmin(account), lastTick: Date.now() }; inst.time[account] = t; }
      t.admin = isServerAdmin(account);
      const sec = Number(body.sec) || 0;
      const cardMs = Number(body.cardMs) || 0;
      if (sec > 0) t.todaySeconds += sec;
      if (cardMs > 0) {
        t.timeCardUntil = Math.max(t.timeCardUntil || 0, Date.now()) + cardMs;
        if (body.cardName) t.timeCardName = String(body.cardName);
      }
      t.lastTick = Date.now();
      saveCore();
      return json(res, 200, { ok: true, state: timeState(t) });
    }
    if (url.pathname === '/api/core/order/create' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      const id = String(body.orderId || '');
      if (!inst || !id) return json(res, 400, { ok: false });
      const sku = SKU_CATALOG[String(body.sku || '')];
      if (!sku) return json(res, 200, { ok: false, msg: '商品校验失败' });
      if (!inst.orders[id]) {
        inst.orders[id] = {
          id, sku: String(body.sku), account: String(body.account || ''), price: sku.price,
          title: sku.title, kind: sku.kind, payload: sku.payload,
          status: '待支付', createdAt: Date.now(), paidAt: 0, received: 0
        };
        saveCoreSoon();
      }
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/core/order/admin-grant' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      const id = String(body.orderId || '');
      if (!inst || !id) return json(res, 400, { ok: false });
      checkIntegrity();
      if (isLocked(inst)) return json(res, 200, { ok: false, blocked: true, msg: '安全校验异常：功能已锁定，暂不发货' });
      if (!isServerAdmin(body.account)) return json(res, 200, { ok: false, blocked: true, msg: '管理员校验未通过，已拦截发货' });
      let o = inst.orders[id];
      if (!o) {
        const sku = SKU_CATALOG[String(body.sku || '')];
        if (!sku) return json(res, 200, { ok: false, blocked: true, msg: '商品校验失败' });
        o = {
          id, sku: String(body.sku), account: String(body.account || ''), price: sku.price,
          title: sku.title, kind: sku.kind, payload: sku.payload,
          status: '待支付', createdAt: Date.now(), paidAt: 0, received: 0
        };
        inst.orders[id] = o;
      }
      if (o.status !== '已到账' && o.status !== '已发放') {
        grantTimeFromOrder(inst, o);
        o.status = '已发放';
        o.creditedAt = Date.now();
        saveCore();
      }
      return json(res, 200, { ok: true, order: orderView(o) });
    }
    if (url.pathname === '/api/core/order/pay' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      checkIntegrity();
      if (isLocked(inst)) return json(res, 200, { ok: false, blocked: true, msg: '安全校验异常：功能已锁定，暂不收款' });
      const id = String(body.orderId || '');
      const o = inst && inst.orders[id];
      if (!o) return json(res, 404, { ok: false, msg: '订单不存在' });
      const price = Number(body.price);
      if (!(price > 0) || price !== Number(o.price) || String(body.account || '') !== o.account) {
        return json(res, 200, { ok: false, msg: '金额校验失败' });
      }
      if (o.status === '已支付' || o.status === '已到账') return json(res, 200, { ok: true, funds: fundsView(inst) });
      o.status = '已支付';
      o.paidAt = Date.now();
      o.received = price;
      inst.funds.balance = Math.round((inst.funds.balance + price) * 100) / 100;
      inst.funds.ledger.unshift({ at: Date.now(), type: 'in', amount: price, ref: id, from: o.account, note: '玩家付款到账' });
      if (inst.funds.ledger.length > 200) inst.funds.ledger.pop();
      saveCore();
      return json(res, 200, { ok: true, funds: fundsView(inst) });
    }
    if (url.pathname === '/api/core/order/confirm' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      const id = String(body.orderId || '');
      const price = Number(body.price);
      checkIntegrity();
      if (isLocked(inst)) return json(res, 200, { ok: false, blocked: true, msg: '安全校验异常：功能已锁定，暂不发货' });
      const o = inst && inst.orders[id];
      if (!o) return json(res, 200, { ok: false, blocked: true, msg: `资金校验未通过：管理员资金账户未收到 ¥${price}（或金额不符），已拦截发货` });
      if (o.status === '已到账') return json(res, 200, { ok: true, order: orderView(o), funds: fundsView(inst) });
      if (o.status === '待支付') return json(res, 200, { ok: false, pending: true });
      const got = (inst.funds.ledger || []).some((e) => e.ref === id && e.type === 'in' && Number(e.amount) === price && price > 0);
      if (!(price > 0) || o.status !== '已支付' || Number(o.price) !== price || !got) {
        return json(res, 200, { ok: false, blocked: true, msg: `资金校验未通过：管理员资金账户未收到 ¥${price}（或金额不符），已拦截发货` });
      }
      grantTimeFromOrder(inst, o); // 时长卡由核心服务直接发放
      o.status = '已到账';
      o.creditedAt = Date.now();
      saveCore();
      return json(res, 200, { ok: true, order: orderView(o), funds: fundsView(inst) });
    }
    if (url.pathname === '/api/core/funds/withdraw' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      const amt = Number(body.amount);
      if (!inst) return json(res, 400, { ok: false });
      checkIntegrity();
      if (isLocked(inst)) return json(res, 200, { ok: false, msg: '安全校验异常：功能已锁定' });
      if (!(amt > 0) || amt > inst.funds.balance + 1e-9) return json(res, 200, { ok: false, msg: '余额不足' });
      inst.funds.balance = Math.round((inst.funds.balance - amt) * 100) / 100;
      inst.funds.ledger.unshift({ at: Date.now(), type: 'out', amount: amt, ref: String(body.ref || 'WITHDRAW'), from: '', note: String(body.note || '提现至手机') });
      if (inst.funds.ledger.length > 200) inst.funds.ledger.pop();
      saveCore();
      return json(res, 200, { ok: true, funds: fundsView(inst) });
    }
    if (url.pathname === '/api/core/admin/claim' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      if (!inst) return json(res, 400, { ok: false });
      checkIntegrity();
      if (isLocked(inst)) return json(res, 200, { ok: false, msg: '安全校验异常：功能已锁定' });
      if (core.admin) return json(res, 200, { ok: false, msg: '管理员档案已存在，请走身份核验' });
      const name = String(body.name || '').trim();
      const phone = String(body.phone || '').trim();
      const birth = String(body.birth || '').trim();
      const code = String(body.code || '').trim();
      if (hashCode(code) !== ADMIN_CODE_HASH) {
        inst.alerts.unshift({ at: Date.now(), type: '暗号校验失败', detail: '账号 ' + String(body.account || '') + ' 尝试建立管理员档案' });
        if (inst.alerts.length > 50) inst.alerts.pop();
        saveCoreSoon();
        return json(res, 200, { ok: false, msg: '暗号不正确，无法建立管理员档案（普通玩家可点下方跳过进入）' });
      }
      const account = String(body.account || '');
      // 管理员档案全机唯一（核心服务级），清空浏览器数据 / 新建档案无法重新认领
      core.admin = { account, real: { name, phone, birth, codeHash: hashCode(code), at: Date.now() } };
      let t = inst.time[account];
      if (!t) { t = { todaySeconds: 7200, timeCardUntil: 0, timeCardName: '', date: todayStr(), admin: true, lastTick: Date.now() }; inst.time[account] = t; }
      t.admin = true;
      saveCore();
      return json(res, 200, { ok: true, mode: 'claim', claim: true, real: { name, phone, birth } });
    }
    if (url.pathname === '/api/core/admin/verify' && req.method === 'POST') {
      const body = await readBody(req);
      const inst = getInstall(body.install);
      if (!inst || !core.admin) return json(res, 200, { ok: false, msg: '管理员档案不存在', kick: false });
      checkIntegrity();
      if (isLocked(inst)) return json(res, 200, { ok: false, msg: '安全校验异常：功能已锁定', kick: true });
      const r = core.admin.real || {};
      const name = String(body.name || '').trim();
      const phone = String(body.phone || '').trim();
      const birth = String(body.birth || '').trim();
      const code = String(body.code || '').trim();
      const pass = String(body.account || '') === core.admin.account
        && name === r.name && phone === r.phone && birth === r.birth
        && safeEq(hashCode(code), ADMIN_CODE_HASH) && safeEq(hashCode(code), r.codeHash || ADMIN_CODE_HASH);
      if (!pass) {
        inst.alerts.unshift({ at: Date.now(), type: '管理员核验失败', detail: '账号 ' + String(body.account || '') + ' 信息与档案不一致' });
        if (inst.alerts.length > 50) inst.alerts.pop();
        saveCoreSoon();
        return json(res, 200, { ok: false, msg: '实名信息与管理员档案不一致，已退出登录', kick: true });
      }
      return json(res, 200, { ok: true, mode: 'verify', real: { name: r.name, phone: r.phone, birth: r.birth } });
    }

    // ============ 手机扫码识别中继接口 ============
    if (url.pathname === '/api/vault/session' && req.method === 'POST') {
      const body = await readBody(req);
      const mode = body.mode === 'verify' ? 'verify' : 'enroll';
      const token = newToken();
      sessions.set(token, { mode, status: 'pending', result: null, at: Date.now() });
      const ip = lanIp();
      const link = `http://${ip}:${PORT}/vault-scan.html?t=${token}&m=${mode}`;
      return json(res, 200, { token, url: link, ip, port: PORT });
    }
    if (url.pathname === '/api/vault/poll') {
      const t = url.searchParams.get('t') || '';
      const s = sessions.get(t);
      if (!s) return json(res, 404, { error: '会话不存在或已过期，请重新打开资金库生成二维码' });
      return json(res, 200, { status: s.status, mode: s.mode, result: s.result });
    }
    if (url.pathname === '/api/vault/submit' && req.method === 'POST') {
      const body = await readBody(req);
      const s = sessions.get(body.t || '');
      if (!s) return json(res, 404, { error: '二维码已失效，请在电脑上重新打开资金库' });
      if (s.status !== 'pending') return json(res, 409, { error: '该二维码已完成识别，请勿重复提交' });
      s.status = 'submitted';
      s.result = { template: body.template || null, lock: !!body.lock, meta: body.meta || {}, at: Date.now() };
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/vault-scan.html' || url.pathname === '/vault-scan') {
      const file = path.join(root, 'vault-scan.html');
      const data = fs.readFileSync(file);
      cors(res);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(data);
    }
    if (url.pathname === '/') {
      cors(res);
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('万域争锋 · 本机核心服务运行中');
    }
    cors(res);
    res.writeHead(404); res.end('Not found');
  } catch (e) {
    json(res, 500, { error: String(e && e.message || e) });
  }
});

// 过期会话清理（10 分钟）
setInterval(() => {
  const now = Date.now();
  for (const [t, s] of sessions) if (now - s.at > 10 * 60 * 1000) sessions.delete(t);
}, 60000).unref();

// 后台完整性巡检（服务运行期间持续执行，加密核心文件被改动即自动锁定）
setInterval(() => { try { checkIntegrity(); } catch (e) { /* ignore */ } }, 5000).unref();

server.on('error', () => process.exit(0)); // 已在运行则不重复启动
server.listen(PORT, '0.0.0.0', () => console.log('vault-relay listening on ' + PORT));
