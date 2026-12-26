(() => {
  'use strict';
  // 本机核心服务桥接：客户端只负责显示与转发操作，关键校验（时长/付款/管理员）由隐藏核心服务计算
  const BASE = 'http://127.0.0.1:8095';
  const KEY = 'wyzf-install';
  let install = '';
  try { install = localStorage.getItem(KEY) || ''; } catch (e) { install = ''; }
  if (!install) {
    install = 'I' + Math.random().toString(36).slice(2, 10).toUpperCase() + Date.now().toString(36).toUpperCase();
    try { localStorage.setItem(KEY, install); } catch (e) { /* ignore */ }
  }
  const state = { online: false, locked: false, alerts: 0, adminAccount: null };
  async function post(path, body) {
    try {
      const r = await fetch(BASE + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ install }, body || {}))
      });
      if (!r.ok) return null;
      const j = await r.json();
      if (path === '/api/core/hello' || path === '/api/core/status') {
        state.online = true;
        state.locked = !!(j && j.locked);
        state.alerts = (j && j.alerts) || 0;
        state.adminAccount = (j && j.adminAccount) || null;
      }
      return j;
    } catch (e) {
      state.online = false;
      return null;
    }
  }
  async function hello() { return post('/api/core/hello', {}); }
  async function status() { return post('/api/core/status', {}); }
  async function whoami(account) { return post('/api/core/whoami', { account }); }
  async function timeInit(a) {
    return post('/api/core/time/init', {
      account: a.account, admin: !!a.admin, todaySeconds: a.todaySeconds,
      date: a.date, timeCardUntil: a.timeCardUntil || 0, timeCardName: a.timeCardName || ''
    });
  }
  async function timeTick(account, active, localToday, localCardUntil) {
    return post('/api/core/time/tick', { account, active: !!active, localToday, localCardUntil });
  }
  async function timeGrant(account, sec, reason) {
    return post('/api/core/time/grant', { account, sec: Number(sec) || 0, reason: reason || '' });
  }
  async function timeGrantCard(account, cardMs, cardName, reason) {
    return post('/api/core/time/grant', { account, cardMs: Number(cardMs) || 0, cardName: cardName || '', reason: reason || '' });
  }
  async function orderCreate(o) {
    return post('/api/core/order/create', { orderId: o.id, account: o.account, sku: o.sku || '', price: o.price, title: o.title, kind: o.kind });
  }
  async function orderPay(o) {
    return post('/api/core/order/pay', { orderId: o.id, price: o.price, account: o.account });
  }
  async function orderConfirm(o) {
    return post('/api/core/order/confirm', { orderId: o.id, price: o.price, account: o.account });
  }
  async function orderAdminGrant(o) {
    return post('/api/core/order/admin-grant', { orderId: o.id, account: o.account, sku: o.sku || '', price: o.price, title: o.title, kind: o.kind, payload: o.payload || {} });
  }
  async function fundsWithdraw(amount, note, ref) {
    return post('/api/core/funds/withdraw', { amount, note, ref });
  }
  async function adminClaim(data) { return post('/api/core/admin/claim', data); }
  async function adminVerify(data) { return post('/api/core/admin/verify', data); }

  window.CoreBridge = {
    install: () => install,
    post, hello, status, whoami, timeInit, timeTick, timeGrant, timeGrantCard,
    orderCreate, orderPay, orderConfirm, orderAdminGrant, fundsWithdraw, adminClaim, adminVerify,
    isLocked: () => state.locked,
    isOnline: () => state.online,
    adminAccount: () => state.adminAccount,
    state: () => state
  };

  // 定期同步核心状态：异常时由核心服务下发锁定标记
  setInterval(() => {
    try { if (window.Wallet && window.Wallet.isLoggedIn && window.Wallet.isLoggedIn()) status(); } catch (e) { /* ignore */ }
  }, 4000);
})();
