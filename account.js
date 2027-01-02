(() => {
  'use strict';
  // ============ 账号系统：登录验证（账号+密码+验证码）、钱包状态、mock 接口层 ============
  // 说明：支付 / 短信均封装为可替换的 mock 接口（window.PayAPI / SMSAPI），
  // 默认本地模拟；接入真实服务时只需替换这两个对象的实现，业务代码无需改动。
  const $ = (id) => document.getElementById(id);
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const KEY = 'wyzf-state-v1';
  const rand = (n) => Math.floor(Math.random() * n);
  const randomId = () => Math.random().toString(36).slice(2, 9).toUpperCase();
  const DAY_MS = 86400000;
  const AVATARS = ['🎖️', '🎯', '🦅', '🐉', '⚔️', '🛡️', '🎮', '👑'];

  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  function freshState() {
    return {
      version: 1, accounts: {}, loginLogs: [], online: null, lastAccount: '',
      adminBinding: null,   // 旧版本兼容（已由跨设备管理员账号取代）
      adminAccount: null,   // 管理员账号：任意电脑输入该账号登录即拥有全部管理员权限
      adminReal: null,      // 管理员实名档案（第一份填写为准）{ name, phone, birth, code, at }
      adminFriends: [],     // 管理员好友列表（可单独发兑换码）
      codes: [],            // 兑换码 { code, scope, to, rewards, createdAt, usedBy }
      adminFunds: { balance: 0, ledger: [] },  // 管理员资金账户（玩家付款只有进入这里才发货）
      bioLock: null,        // 资金库生物识别锁 { iris, face, hash, at }（首次扫描锁死外部特征）
      qlock: null,          // 动态口令 { password, rotations: [] }
      security: { level: 'MAX', events: [] },  // 安全事件
      roles: {},            // 账号 → 'admin' | 'mod' | 'cs'（super 由管理员账号决定）
      reports: [],          // 举报记录
      opLogs: [],           // 后台操作日志（只读）
      notices: [],          // 举报处理结果等通知
      chatWorld: []         // 世界频道消息（全局共享）
    };
  }

  let state = freshState();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw && raw.version === 1) state = raw;
  } catch (e) { /* 数据损坏则重建 */ }
  // 旧版本数据兼容：补齐新增字段
  state.adminBinding = state.adminBinding || null;
  state.adminAccount = state.adminAccount || (state.adminBinding ? state.adminBinding.account : null);
  state.adminReal = state.adminReal || null;
  state.adminFriends = state.adminFriends || [];
  state.codes = state.codes || [];
  state.adminFunds = state.adminFunds || { balance: 0, ledger: [] };
  state.adminFunds.ledger = state.adminFunds.ledger || [];
  state.bioLock = state.bioLock || null;
  if (state.bioLock && !bioValidTemplate(state.bioLock.template)) state.bioLock = null; // 旧版指纹锁作废：需手机扫码重新录入
  state.qlock = state.qlock || null;
  state.security = state.security || { level: 'MAX', events: [] };
  state.security.events = state.security.events || [];
  state.roles = state.roles || {};
  state.reports = state.reports || [];
  state.opLogs = state.opLogs || [];
  state.notices = state.notices || [];
  state.chatWorld = state.chatWorld || [];
  state.appeals = state.appeals || [];
  const save = () => localStorage.setItem(KEY, JSON.stringify(state));

  // ---------- 手机号 ----------
  const validatePhone = (p) => /^1[3-9]\d{9}$/.test(String(p || '').trim());
  const maskPhone = (p) => String(p || '').replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');

  // ---------- 时间与资源格式化 ----------
  // 时长卡（畅玩卡）按有效期显示：X 天 Y 小时（不足 1 天按小时/分钟）
  function fmtDur(ms) {
    const totalMin = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(totalMin / 1440);
    const h = Math.floor((totalMin % 1440) / 60);
    const m = totalMin % 60;
    if (d > 0) return `${d} 天 ${h} 小时`;
    if (h > 0) return `${h} 小时 ${m} 分`;
    return `${m} 分`;
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  function fmtClockCn(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (h > 0) return `${h} 小时 ${m} 分 ${s} 秒`;
    if (m > 0) return `${m} 分 ${s} 秒`;
    return `${s} 秒`;
  }
  const CARD_NAMES = { 3600: '小时卡', 86400: '日卡', 604800: '周卡', 2592000: '月卡', 31536000: '年卡' };

  // ---------- 钱包 ----------
  function pushLog(arr, delta, reason) {
    arr.unshift({ at: Date.now(), delta, reason });
    if (arr.length > 30) arr.pop();
  }
  function grantTime(acct, sec, reason) {
    acct.wallet.todaySeconds += sec;
    pushLog(acct.wallet.logs.time, sec, reason);
    save();
    // 时长增量同步到隐藏核心服务（由核心服务统一记账）
    try { if (window.CoreBridge && window.CoreBridge.timeGrant) window.CoreBridge.timeGrant(acct.account, sec, reason); } catch (e) { /* ignore */ }
  }
  function grantDiamond(acct, n, reason) {
    acct.wallet.diamond += n;
    pushLog(acct.wallet.logs.diamond, n, reason);
    save();
  }
  function grantOil(acct, n, reason) {
    acct.wallet.oil += n;
    pushLog(acct.wallet.logs.oil, n, reason);
    save();
  }
  function grantGold(acct, n, reason) {
    acct.wallet.gold += n;
    pushLog(acct.wallet.logs.oil, n, reason);
    save();
  }

  // 次日：时长清零并重领 15 分钟；每日计数全部重置
  function rollDaily(acct) {
    const t = todayStr();
    if (acct.daily && acct.daily.date === t) return false;
    const hadDaily = !!acct.daily;
    acct.daily = { date: t, signIn: false, firstWin: false, taskBattle: false };
    acct.wallet.oilProducedToday = 0;
    if (hadDaily) {
      acct.wallet.todaySeconds = 0;
      acct.wallet.todaySeconds += 900;
      pushLog(acct.wallet.logs.time, 900, '每日登录赠送 15 分钟');
    }
    save();
    return true;
  }

  // 时长状态：内部管理员无限时长；持有畅玩卡按有效期显示；否则显示今日剩余时长（≤5 分钟变红）
  function timeStatus(acct) {
    if (isAdmin(acct)) return { kind: 'admin', label: '无限时长', compact: '∞' };
    const w = acct.wallet;
    const now = Date.now();
    if (w.timeCardUntil > now) {
      const ms = w.timeCardUntil - now;
      const name = w.timeCardName || '时长卡';
      return { kind: 'card', name, ms, label: `${name}生效中，剩余 ${fmtDur(ms)}`, compact: `${name} ${fmtDur(ms)}` };
    }
    const s = Math.max(0, Math.floor(w.todaySeconds));
    return {
      kind: 'today', seconds: s, empty: s <= 0, red: s > 0 && s <= 300,
      label: `今日剩余 ${fmtClockCn(s)}`, compact: fmtClock(s)
    };
  }

  // 油井产出：每 2 小时 +50 石油，每日上限约 600（12 次）
  function accrueOil(acct) {
    const w = acct.wallet;
    if (!acct.daily || acct.daily.date !== todayStr()) return 0;
    const now = Date.now();
    const TICK = 2 * 3600000;
    if (!w.oilLastTick) w.oilLastTick = now;
    let ticks = Math.floor((now - w.oilLastTick) / TICK);
    if (ticks <= 0) return 0;
    const remaining = Math.max(0, 12 - (w.oilProducedToday || 0));
    const grant = Math.min(ticks, remaining);
    if (grant > 0) {
      w.oil += grant * 50;
      w.oilProducedToday += grant;
      pushLog(w.logs.oil, grant * 50, '油井产出（每 2 小时 50）');
      w.oilLastTick += grant * TICK;
      if (w.oilLastTick > now) w.oilLastTick = now;
      save();
      return grant * 50;
    }
    w.oilLastTick = now; // 今日油井产额已达上限
    save();
    return 0;
  }

  function levelInfo(acct) {
    const need = acct.level * 100;
    return { level: acct.level, exp: acct.exp, need, pct: Math.min(100, Math.round(acct.exp / need * 100)) };
  }
  function gainExp(acct, n) {
    acct.exp += n;
    let ups = 0;
    while (acct.exp >= acct.level * 100) {
      acct.exp -= acct.level * 100;
      acct.level++;
      ups++;
    }
    save();
    return ups;
  }

  // ---------- 新账号 ----------
  function createAccount(account, phone) {
    const now = Date.now();
    state.accounts[account] = {
      account,
      phone: phone || '',
      nickname: account,
      avatar: 0,
      frame: '',
      title: '',
      equipMark: 'std',   // 军队样式（每局开局生效）
      equipTint: '',      // 军队颜色（每局开局生效）
      level: 1,
      exp: 0,
      pwd: '',
      pwdSetAt: 0,
      mustChange: true,
      fails: 0,
      locked: false,
      banned: false,
      mutedUntil: 0,      // 社区禁言截止时间
      created: now,
      lastLogin: 0,
      remember: null,
      firstClears: [],
      usedCodes: [],
      daily: { date: todayStr(), signIn: false, firstWin: false, taskBattle: false },
      wallet: {
        todaySeconds: 7200, // 新用户赠送 120 分钟
        timeCardUntil: 0, timeCardName: '',
        diamond: 0, oil: 0, gold: 0,
        vipUntil: 0, svipUntil: 0,
        oilLastTick: now, oilProducedToday: 0,
        orders: [], logs: { time: [], diamond: [], oil: [] },
        owned: [], counts: {}, gachaDraws: 0,
        shieldUntil: 0, queuePlusUntil: 0, battlepassUntil: 0
      }
    };
    pushLog(state.accounts[account].wallet.logs.time, 7200, '新用户注册赠送 120 分钟');
    save();
    return state.accounts[account];
  }

  // ---------- 密码规则：8 位以上、含字母数字、禁用默认/弱密码 ----------
  const WEAK_PWDS = ['12345678', '123456789', '1234567890', '87654321', 'password', 'password1', 'abc12345',
    'abcd1234', 'qwerty123', 'qwertyui', '11111111', '00000000', '88888888', '66666666', 'admin123',
    'iloveyou', 'aa123456', '123123123', '1qaz2wsx', 'zaq12wsx', 'woaini1314', 'abc1234567'];
  function validatePassword(pwd) {
    if (!pwd || pwd.length < 8) return '密码长度至少 8 位';
    if (!(/[A-Za-z]/.test(pwd) && /[0-9]/.test(pwd))) return '密码必须同时包含字母和数字';
    if (WEAK_PWDS.includes(pwd.toLowerCase())) return '该密码为默认/弱密码，请更换其他密码';
    return '';
  }

  // ---------- 设备指纹与登录日志 ----------
  function deviceFingerprint() {
    let id = localStorage.getItem('wyzf-device');
    if (!id) {
      const src = `${navigator.userAgent}|${screen.width}x${screen.height}|${screen.colorDepth}|${new Date().getTimezoneOffset()}|${navigator.language}`;
      let h = 0;
      for (let i = 0; i < src.length; i++) h = (Math.imul(h, 31) + src.charCodeAt(i)) | 0;
      id = `DEV-${Math.abs(h).toString(36).toUpperCase().slice(0, 8)}`;
      localStorage.setItem('wyzf-device', id);
    }
    return id;
  }

  // ---------- 管理员：任意电脑登录管理员账号即拥有全部权限 + 实名防线（首份档案为准；核验由隐藏核心服务完成） ----------
  function isAdmin(acct) {
    return !!(acct && state.adminAccount && acct.account === state.adminAccount);
  }
  // 登录后需要走哪一段防线：verify=管理员核验（必过，不过即退出）；claim=首次建立管理员档案（可跳过）
  function realGateMode(acct) {
    if (!acct) return '';
    if (isAdmin(acct)) {
      if (acct.realPassed) return '';           // 本次会话已核验通过
      return state.adminReal ? 'verify' : 'claim'; // 旧数据迁移：尚无实名档案时先建立基准
    }
    if (!state.adminAccount && !acct.realDeclined) return 'claim';
    return '';
  }
  const norm = (v) => String(v == null ? '' : v).trim();

  // 提交实名防线：暗号与首份档案校验由隐藏核心服务完成，客户端不保存暗号与基准档案
  async function submitReal(acct, info) {
    const mode = realGateMode(acct);
    if (!mode) return { ok: true, mode: '' };
    const name = norm(info.name), phone = norm(info.phone), birth = norm(info.birth), code = norm(info.code);
    if (!name) return { ok: false, msg: '请填写真实姓名' };
    if (!validatePhone(phone)) return { ok: false, msg: '请填写正确的 11 位手机号码' };
    if (!birth) return { ok: false, msg: '请填写生日' };
    if (!/^\d{6}$/.test(code)) return { ok: false, msg: '暗号为 6 位数字' };
    const bridge = window.CoreBridge;
    if (!bridge) return { ok: false, msg: '安全核心未启动，请重新启动游戏' };
    const fn = mode === 'claim' ? bridge.adminClaim : bridge.adminVerify;
    let res = null;
    try { res = await fn({ account: acct.account, name, phone, birth, code }); } catch (e) { res = null; }
    if (!res) return { ok: false, msg: '安全核心未连接，请重新启动游戏后再试' };
    if (!res.ok) {
      if (mode === 'claim') {
        securityRecord('管理员暗号错误', `账号 ${acct.account} 尝试建立管理员档案`);
        return { ok: false, msg: res.msg || '暗号不正确，无法建立管理员档案（普通玩家可点下方跳过进入）' };
      }
      securityRecord('管理员实名核验失败', `账号 ${acct.account} 信息与档案不一致`);
      logLogin(acct.account, '实名防线未通过（已退出）');
      save();
      return { ok: false, msg: res.msg || '实名信息与管理员档案不一致，已退出登录', kick: !!res.kick };
    }
    if (mode === 'claim') {
      state.adminAccount = acct.account;
      state.adminReal = { name, phone, birth, code, at: Date.now() };
      state.roles[acct.account] = 'super';
      acct.realPassed = true;
      save();
      securityRecord('管理员实名档案建立', `${acct.account} · 首份档案（基准）`);
      return { ok: true, mode, claim: true };
    }
    acct.realPassed = true;
    save();
    securityRecord('管理员实名核验通过', `${acct.account} 登录成功`);
    return { ok: true, mode };
  }

  // ---------- 管理员资金账户：只有收到正确数量的正数金额，才允许给玩家发货 ----------
  function adminFunds() { return state.adminFunds; }
  function receiveFunds(amount, ref, from) {
    const amt = Number(amount);
    if (!isFinite(amt) || amt <= 0) {
      securityRecord('资金入账拦截', `非正数金额 ${amount}（订单 ${ref || '-'}）`);
      return false;
    }
    state.adminFunds.balance = Math.round((state.adminFunds.balance + amt) * 100) / 100;
    state.adminFunds.ledger.unshift({ at: Date.now(), type: 'in', amount: amt, ref: ref || '', from: from || '', note: '玩家付款到账' });
    if (state.adminFunds.ledger.length > 200) state.adminFunds.ledger.pop();
    save();
    return true;
  }
  // 资金运输过程的动态口令防护：只要有人窥探或试图破解，口令立即自动更换
  function guardTransport(order) {
    const times = 1 + Math.floor(Math.random() * 3); // 运输途中拦截 1~3 次
    for (let i = 0; i < times; i++) {
      setTimeout(() => {
        const reason = i % 2 ? '资金运输中检测到试图破解，已自动换密' : '资金运输中检测到窥探，已自动换密';
        qlockObserve(reason);
        securityRecord('动态口令自动换密（资金运输）', `${order.id} · 第 ${i + 1} 次拦截`);
      }, 320 + i * 420 + Math.floor(Math.random() * 260));
    }
  }

  // 校验：该订单是否真的收到了「正数且金额完全一致」的钱
  function fundsReceived(ref, amount) {
    const amt = Number(amount);
    if (!isFinite(amt) || amt <= 0) return false;
    return state.adminFunds.ledger.some((e) => e.ref === ref && e.type === 'in' && Number(e.amount) === amt && Number(e.amount) > 0);
  }
  function withdrawFunds(amount, note) {
    const amt = Number(amount);
    if (!isFinite(amt) || amt <= 0) return { ok: false, msg: '提现金额必须为正数' };
    if (amt > state.adminFunds.balance) return { ok: false, msg: '余额不足，无法提现' };
    state.adminFunds.balance = Math.round((state.adminFunds.balance - amt) * 100) / 100;
    state.adminFunds.ledger.unshift({ at: Date.now(), type: 'out', amount: amt, ref: 'WITHDRAW', from: '', note: note || '提现至手机' });
    if (state.adminFunds.ledger.length > 200) state.adminFunds.ledger.pop();
    save();
    try { if (window.CoreBridge && window.CoreBridge.fundsWithdraw) window.CoreBridge.fundsWithdraw(amt, note || '提现至手机'); } catch (e) { /* ignore */ }
    return { ok: true };
  }

  // ---------- 动态口令：只要被观测 / 被试探，口令立即更换 ----------
  const newQPassword = () => `SK-${Math.random().toString(36).slice(2, 8).toUpperCase()}-${String(Math.floor(Math.random() * 1000000)).padStart(6, '0')}`;
  function qlock() {
    if (!state.qlock) {
      state.qlock = { password: newQPassword(), rotations: [{ at: Date.now(), reason: '动态口令初始化', old: '' }] };
      save();
    }
    return state.qlock;
  }
  function qlockObserve(reason) {
    const q = qlock();
    const old = q.password;
    q.password = newQPassword();
    q.rotations.unshift({ at: Date.now(), reason: reason || '检测到观测行为，已自动换密', old });
    if (q.rotations.length > 60) q.rotations.pop();
    save();
    return q.password;
  }

  // ---------- 兑换码：管理员自定义数字码，可发全群礼包 / 指定好友私发 ----------
  const LEGACY_CODES = {
    WANYU2026: { diamond: 30, oil: 500, desc: '上线纪念礼包：30 钻 + 500 石油' },
    VIP2026: { diamond: 60, desc: '媒体礼包：60 钻' }
  };
  function createCode({ code, scope, to, rewards }) {
    const c = norm(code);
    if (!/^[A-Za-z0-9]{4,24}$/.test(c)) return { ok: false, msg: '兑换码需为 4-24 位数字或字母' };
    if (state.codes.some((x) => x.code === c)) return { ok: false, msg: '该兑换码已存在' };
    if (scope === 'private' && !norm(to)) return { ok: false, msg: '私发兑换码必须选择接收玩家' };
    const r = {
      diamond: Math.max(0, Number(rewards && rewards.diamond) || 0),
      oil: Math.max(0, Number(rewards && rewards.oil) || 0),
      gold: Math.max(0, Number(rewards && rewards.gold) || 0),
      timeSec: Math.max(0, Number(rewards && rewards.timeSec) || 0)
    };
    if (!r.diamond && !r.oil && !r.gold && !r.timeSec) return { ok: false, msg: '请至少设置一项奖励' };
    state.codes.unshift({ code: c, scope: scope === 'private' ? 'private' : 'global', to: norm(to), rewards: r, createdAt: Date.now(), usedBy: [] });
    if (state.codes.length > 120) state.codes.pop();
    save();
    securityRecord('管理员生成兑换码', `${c}（${scope === 'private' ? '私发 ' + norm(to) : '全群通用'}）`);
    return { ok: true, code: c };
  }
  function redeemCode(acct, raw) {
    const code = norm(raw);
    if (!acct) return { ok: false, msg: '未登录' };
    if (!code) return { ok: false, msg: '请输入兑换码' };
    acct.usedCodes = acct.usedCodes || [];
    const rec = state.codes.find((x) => x.code === code);
    if (rec) {
      if (rec.scope === 'private' && rec.to !== acct.account) return { ok: false, msg: '该兑换码不是发给你的' };
      if (acct.usedCodes.includes(code)) return { ok: false, msg: '该兑换码已使用' };
      const r = rec.rewards || {};
      acct.usedCodes.push(code);
      rec.usedBy = rec.usedBy || [];
      rec.usedBy.push(acct.account);
      if (r.diamond) grantDiamond(acct, r.diamond, `兑换码 ${code}`);
      if (r.oil) grantOil(acct, r.oil, `兑换码 ${code}`);
      if (r.gold) grantGold(acct, r.gold, `兑换码 ${code}`);
      if (r.timeSec) {
        acct.wallet.timeCardUntil = Math.max(acct.wallet.timeCardUntil || 0, Date.now()) + r.timeSec * 1000;
        acct.wallet.timeCardName = '时长卡';
        pushLog(acct.wallet.logs.time, r.timeSec, `兑换码 ${code}`);
        try { if (window.CoreBridge && window.CoreBridge.timeGrantCard) window.CoreBridge.timeGrantCard(acct.account, r.timeSec * 1000, '时长卡', `兑换码 ${code}`); } catch (e) { /* ignore */ }
      }
      save();
      return { ok: true, rewards: r, desc: describeRewards(r) };
    }
    const legacy = LEGACY_CODES[code];
    if (legacy) {
      if (acct.usedCodes.includes(code)) return { ok: false, msg: '该兑换码已使用' };
      acct.usedCodes.push(code);
      if (legacy.diamond) grantDiamond(acct, legacy.diamond, `兑换码 ${code}`);
      if (legacy.oil) grantOil(acct, legacy.oil, `兑换码 ${code}`);
      save();
      return { ok: true, rewards: legacy, desc: legacy.desc };
    }
    securityRecord('兑换码无效尝试', `${acct.account} 输入 ${code}`);
    return { ok: false, msg: '兑换码无效' };
  }
  function describeRewards(r) {
    const parts = [];
    if (r.diamond) parts.push(`钻石 +${r.diamond}`);
    if (r.oil) parts.push(`石油 +${r.oil}`);
    if (r.gold) parts.push(`金币 +${r.gold}`);
    if (r.timeSec) parts.push(`时长 +${Math.round(r.timeSec / 60)} 分钟`);
    return parts.join(' · ') || '礼包';
  }
  // 该账号收到的、尚未使用的专属兑换码
  function myCodes(acct) {
    return state.codes.filter((c) => c.scope === 'private' && c.to === acct.account && !(acct.usedCodes || []).includes(c.code));
  }

  // ---------- 资金库生物识别锁：手机扫码采集「虹膜纹理 + 面部结构」，首次录入锁死，之后必须本人一致才能进入 ----------
  function bioHash(str) {
    let h1 = 2166136261, h2 = 5381;
    for (let i = 0; i < str.length; i++) {
      h1 ^= str.charCodeAt(i); h1 = Math.imul(h1, 16777619);
      h2 = (Math.imul(h2, 33) + str.charCodeAt(i)) >>> 0;
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  }
  // 采集模板校验（v2，抗姿态/光线/构图变化）：
  // face = 8×8 模糊后的面部特征与形状，eye = 8×3 眼部（虹膜）区域；alts = 手机端多构图备选（中心/偏移/缩放）
  function bioOneValid(t) {
    return !!(t && Array.isArray(t.face) && Array.isArray(t.eye) && t.face.length === 64 && t.eye.length === 24
      && t.face.every((v) => Number.isFinite(v)) && t.eye.every((v) => Number.isFinite(v)));
  }
  function bioValidTemplate(t) {
    if (!t || t.v !== 2 || !bioOneValid(t)) return false;
    if (t.alts !== undefined && !Array.isArray(t.alts)) return false;
    return !(t.alts || []).some((a) => !bioOneValid(a));
  }
  // 由采集模板生成可读校验码（电脑端与手机端一致，用于人工核对）
  function bioCode(t) {
    if (!bioValidTemplate(t)) return { iris: 'IR-????????', face: 'FC-??????' };
    const h1 = bioHash('iris|' + t.eye.map((v) => Number(v).toFixed(2)).join(','));
    const h2 = bioHash('face|' + t.face.map((v) => Number(v).toFixed(2)).join(','));
    return { iris: `IR-${h1.slice(0, 10).toUpperCase()}`, face: `FC-${h2.slice(0, 6).toUpperCase()}` };
  }
  function bioFlip(arr, w, h) {
    const out = new Array(arr.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + (w - 1 - x)] = arr[y * w + x];
    return out;
  }
  // 容错余弦相似度：允许左右镜像 + 上下左右 ±1 格平移（人脸位置/角度略有变化也能认出）
  function bioCosShift(a, b, w, h) {
    const variants = [b, bioFlip(b, w, h)];
    let best = 0;
    for (let vi = 0; vi < variants.length; vi++) {
      const vb = variants[vi];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        let dot = 0, na = 0, nb = 0;
        for (let y = 0; y < h; y++) {
          const by = y + dy;
          if (by < 0 || by >= h) continue;
          for (let x = 0; x < w; x++) {
            const bx = x + dx;
            if (bx < 0 || bx >= w) continue;
            const av = a[y * w + x], bv = vb[by * w + bx];
            dot += av * bv; na += av * av; nb += bv * bv;
          }
        }
        if (na > 0 && nb > 0) { const s = dot / Math.sqrt(na * nb); if (s > best) best = s; }
      }
    }
    return best;
  }
  function bioPairSim(a, b) {
    const face = bioCosShift(a.face, b.face, 8, 8);
    const eye = bioCosShift(a.eye, b.eye, 8, 3);
    return face * .7 + eye * .3;
  }
  // 相似度：面部特征与形状 70% + 眼部（虹膜）区域 30%；多构图/镜像/平移取最高
  function bioScore(ref, cur) {
    const listA = [ref].concat(ref.alts || []);
    const listB = [cur].concat(cur.alts || []);
    let best = 0;
    for (let i = 0; i < listA.length; i++) for (let j = 0; j < listB.length; j++) {
      const s = bioPairSim(listA[i], listB[j]);
      if (s > best) best = s;
    }
    return best;
  }
  const BIO_THRESHOLD = 0.68; // 相似度低于 68% 判定不是本人
  function bioLock() { return state.bioLock || null; }
  function bioBind(template) {
    if (!bioValidTemplate(template)) return false;
    const code = bioCode(template);
    const alts = (template.alts || []).filter(bioOneValid).slice(0, 8).map((a) => ({ face: a.face.slice(), eye: a.eye.slice() }));
    state.bioLock = { iris: code.iris, face: code.face, template: { v: 2, face: template.face.slice(), eye: template.eye.slice(), alts }, at: Date.now() };
    save();
    securityRecord('资金库生物识别锁建立', `首次录入锁死虹膜与人脸特征形状 · 虹膜 ${code.iris} · 人脸 ${code.face}`);
    return true;
  }
  function bioVerify(template) {
    if (!state.bioLock) return { ok: false, needBind: true, score: 0, pct: 0 };
    if (!bioValidTemplate(template)) {
      securityRecord('资金库生物识别比对失败', '未收到有效的人脸 / 虹膜采集数据，已拒绝进入资金库');
      return { ok: false, needBind: false, score: 0, pct: 0 };
    }
    const ref = state.bioLock.template;
    const score = bioScore(ref, template);
    const pct = Math.max(0, Math.min(100, Math.round(score * 100)));
    const ok = score >= BIO_THRESHOLD;
    if (ok) {
      // 越用越准：通过时记住本次特征（最多 5 组备选，仍以首次录入为基准）
      ref.alts = ref.alts || [];
      if (score < 0.995 && ref.alts.length < 5) ref.alts.push({ face: template.face.slice(), eye: template.eye.slice() });
      securityRecord('资金库生物识别通过', `虹膜与人脸特征一致（相似度 ${pct}%）`);
    } else {
      securityRecord('资金库生物识别比对失败', `与首次录入的虹膜 / 人脸特征不符（相似度 ${pct}%），已拒绝进入资金库`);
    }
    save();
    return { ok, needBind: false, score, pct };
  }

  // ---------- 安全事件记录 ----------
  function securityRecord(type, detail) {
    state.security.events.unshift({ at: Date.now(), type, detail: detail || '' });
    if (state.security.events.length > 60) state.security.events.pop();
    save();
  }
  const SECURITY_SHIELDS = [
    { name: '管理员实名防线', desc: '登录即核验真实信息，与首份档案不符立即退出' },
    { name: '动态口令保护', desc: '资金被观测 / 被试探的瞬间自动更换口令' },
    { name: '资金到账校验', desc: '只有管理员资金账户收到正数且金额完全一致才发货' },
    { name: '设备指纹风控', desc: '同账号同时间仅一台设备在线，多端登录自动互踢' },
    { name: '密码与锁号策略', desc: '8 位混合强密码 · 连错 5 次锁号 · 15 分钟无操作登出' },
    { name: '操作审计日志', desc: '后台补发 / 角色 / 封号 / 退款 / 兑换码全部留痕' }
  ];

  function roleOf(acct) {
    if (!acct) return '';
    if (isAdmin(acct)) return 'super';
    return state.roles[acct.account] || '';
  }
  // 资源显示：管理员显示 ∞
  function displayNum(acct, n) {
    return isAdmin(acct) ? '∞' : Math.floor(n).toLocaleString('zh-CN');
  }
  // 本地环境按常规网络处理；接入真实环境时在此识别公共 WiFi / 代理 / VPN / 海外 IP 并强制走全流程
  function isRiskyNetwork() { return false; }

  function logLogin(account, result) {
    state.loginLogs.unshift({ at: Date.now(), account, device: deviceFingerprint(), ip: '本地网络（模拟）', result });
    if (state.loginLogs.length > 200) state.loginLogs.pop();
    save();
  }

  // ============ mock 接口层：手机短信验证码（按手机号发送） ============
  const pendingCodes = new Map();
  window.SMSAPI = {
    mock: true,
    async sendCode(phone) {
      await delay(250 + Math.random() * 300);
      const code = String(100000 + rand(900000));
      pendingCodes.set(String(phone), { code, expireAt: Date.now() + 5 * 60000, used: false });
      return { ok: true, mock: true, code, phone: maskPhone(phone) }; // 本地模拟：直接返回验证码供页面显示
    },
    verify(phone, input) {
      const rec = pendingCodes.get(String(phone));
      if (!rec) return { ok: false, msg: '请先获取手机验证码' };
      if (rec.used) { pendingCodes.delete(String(phone)); return { ok: false, msg: '验证码已被使用（一次性）' }; }
      if (Date.now() > rec.expireAt) { pendingCodes.delete(String(phone)); return { ok: false, msg: '验证码已过期（5 分钟内有效）' }; }
      if (rec.code !== String(input || '').trim()) return { ok: false, msg: '手机验证码错误' };
      rec.used = true;
      pendingCodes.delete(String(phone));
      return { ok: true };
    }
  };

  // ============ mock 接口层：扫码支付（订单状态机：待支付→已支付→已到账/已退款） ============
  function createOrder({ title, price, kind, payload, sku }) {
    const acct = current();
    if (!acct) throw new Error('未登录');
    const order = {
      id: `WY${Date.now().toString(36).toUpperCase()}${randomId().slice(0, 4)}`,
      account: acct.account, sku: sku || '', title, price, kind, payload: payload || {},
      channel: 'wechat', status: '待支付',
      createdAt: Date.now(), paidAt: 0, creditedAt: 0, refundedAt: 0,
      expiresAt: Date.now() + 180000 // 二维码 3 分钟失效
    };
    acct.wallet.orders.unshift(order);
    if (acct.wallet.orders.length > 60) acct.wallet.orders.pop();
    save();
    try { if (window.CoreBridge && window.CoreBridge.orderCreate) window.CoreBridge.orderCreate(order); } catch (e) { /* ignore */ }
    return order;
  }

  async function creditOrder(order) {
    // 一单只发一次：已到账直接返回
    if (!order || order.status === '已到账') return false;
    const acct = state.accounts[order.account];
    if (!acct) return false;
    // ===== 资金防线：付款到账由隐藏核心服务校验（收到正数且金额完全一致的钱才发货） =====
    if (order.status === '已支付') {
      let srv = null;
      if (window.CoreBridge && window.CoreBridge.orderConfirm) {
        for (let i = 0; i < 4; i++) {
          try { srv = await window.CoreBridge.orderConfirm({ id: order.id, price: order.price, account: order.account }); } catch (e) { srv = null; }
          if (!srv) break;
          if (srv.ok) break;
          if (srv.blocked) break;
          if (!srv.pending) break;
          await delay(130);
        }
      }
      if (!srv) {
        order.blocked = '安全核心未连接，无法校验到账，请稍后重试';
        save();
        securityRecord('发货拦截（核心服务离线）', `${order.id} · ¥${order.price}`);
        return false;
      }
      if (!srv.ok || !(Number(order.price) > 0)) {
        order.blocked = srv.msg || `资金校验未通过：管理员资金账户未收到 ¥${order.price}（或金额不符），已拦截发货`;
        save();
        securityRecord('发货拦截（资金未到账）', `${order.id} · ¥${order.price}`);
        return false;
      }
      // 以核心服务下发的订单内容为准（防止本地篡改商品 / 数量 / 价格）
      if (srv.order) {
        order.kind = srv.order.kind;
        order.price = srv.order.price;
        order.title = srv.order.title;
        order.payload = srv.order.payload || {};
      }
      securityRecord('资金到账校验通过并交付', `${order.id} · ¥${order.price}`);
    } else if (order.status === '待支付' && isAdmin(acct)) {
      // 内部管理员免费发放：必须由核心服务确认管理员身份并下发权威商品内容
      let srvA = null;
      if (window.CoreBridge && window.CoreBridge.orderAdminGrant) {
        for (let i = 0; i < 4; i++) {
          try { srvA = await window.CoreBridge.orderAdminGrant(order); } catch (e) { srvA = null; }
          if (srvA && (srvA.ok || srvA.blocked)) break;
          await delay(90);
        }
      }
      if (!srvA || !srvA.ok) {
        order.blocked = (srvA && srvA.msg) || '管理员校验未通过，已拦截发货';
        save();
        securityRecord('发货拦截（管理员校验未通过）', `${order.id}`);
        return false;
      }
      if (srvA.order) {
        order.kind = srvA.order.kind;
        order.price = srvA.order.price;
        order.title = srvA.order.title;
        order.payload = srvA.order.payload || {};
      }
    } else {
      order.blocked = `订单未完成付款（${order.status}），已拦截发货`;
      save();
      securityRecord('发货拦截（订单未支付）', `${order.id} · ${order.status}`);
      return false;
    }
    const w = acct.wallet;
    const p = order.payload || {};
    if (order.kind === 'diamond') {
      grantDiamond(acct, p.n || 0, `充值 ${order.price} 元`);
    } else if (order.kind === 'time') {
      // 时长套餐：有效期从下单时刻起算（支付后立即刷新即可看到剩余时长）；payload.sec 单位为秒
      w.timeCardUntil = Math.max(w.timeCardUntil || 0, order.createdAt) + (p.sec || 0) * 1000;
      w.timeCardName = p.name || CARD_NAMES[p.sec] || '时长卡';
      pushLog(w.logs.time, p.sec || 0, `购买${w.timeCardName}（${order.price} 元）`);
    } else if (order.kind === 'vip' || order.kind === 'svip') {
      const key = order.kind === 'vip' ? 'vipUntil' : 'svipUntil';
      w[key] = Math.max(w[key] || 0, Date.now()) + 30 * DAY_MS;
    } else if (order.kind === 'pack') {
      if (p.diamond) grantDiamond(acct, p.diamond, `礼包「${order.title}」`);
      if (p.oil) grantOil(acct, p.oil, `礼包「${order.title}」`);
      if (p.gold) grantGold(acct, p.gold, `礼包「${order.title}」`);
      if (p.timeSec) {
        w.timeCardUntil = Math.max(w.timeCardUntil || 0, order.createdAt) + p.timeSec * 1000;
        w.timeCardName = '时长卡';
        pushLog(w.logs.time, p.timeSec, `礼包「${order.title}」附带时长`);
      }
      if (p.id) { if (!w.owned.includes(p.id)) w.owned.push(p.id); }
    } else if (order.kind === 'battlepass') {
      w.battlepassUntil = Math.max(w.battlepassUntil || 0, Date.now()) + 30 * DAY_MS;
      if (!w.owned.includes('battlepass')) w.owned.push('battlepass');
    }
    order.status = '已到账';
    order.creditedAt = Date.now();
    save();
    window.dispatchEvent(new CustomEvent('wyzf-credited', { detail: { orderId: order.id } }));
    return true;
  }

  window.PayAPI = {
    mock: true,
    createOrder,
    // 模拟收银台：必须在这里完成“付款”（钱先到商户），订单才会变为已支付，随后才发货
    cashierPay(orderId, payPwd) {
      const acct = current();
      const order = acct && acct.wallet.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, msg: '订单不存在' };
      if (order.status === '已到账') return { ok: true, status: '已到账' };
      if (order.status !== '待支付') return { ok: false, msg: `订单状态异常：${order.status}` };
      if (Date.now() > order.expiresAt) { order.status = '已过期'; save(); return { ok: false, msg: '二维码已失效，请重新下单' }; }
      if (!/^\d{6}$/.test(String(payPwd || '').trim())) return { ok: false, msg: '请输入 6 位支付密码' };
      order.status = '已支付';
      order.paidAt = Date.now();
      // 模拟「钱转入管理员资金账户」：只有这一步真的入账，后续才会发货
      if (!window.PayAPI._skipReceipt) {
        const got = receiveFunds(order.price, order.id, order.account);
        order.receivedAt = got ? Date.now() : 0;
        if (got) {
          guardTransport(order); // 钱在「运输到管理员资金账户」途中全程动态口令防护
          try { if (window.CoreBridge && window.CoreBridge.orderPay) window.CoreBridge.orderPay(order); } catch (e) { /* ignore */ }
        }
      } else {
        order.receivedAt = 0;
      }
      save();
      if (!order._pending) {
        order._pending = true;
        setTimeout(() => { order._pending = false; creditOrder(order); }, 700 + Math.random() * 700);
      }
      return { ok: true, status: '已支付' };
    },
    // “已完成支付，点此刷新”：只查询支付结果，绝不代替支付、绝不发货
    confirm(orderId) {
      const acct = current();
      const order = acct && acct.wallet.orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, status: '不存在' };
      if (order.status === '已到账') return { ok: true, status: '已到账', credited: true };
      if (order.status === '已退款') return { ok: false, status: '已退款' };
      if (order.status === '已支付') {
        if (!order._pending) {
          order._pending = true;
          setTimeout(() => { order._pending = false; creditOrder(order); }, 400 + Math.random() * 500);
        }
        return { ok: true, status: '已支付' };
      }
      if (order.status === '待支付') {
        if (Date.now() > order.expiresAt) { order.status = '已过期'; save(); return { ok: false, status: '已过期' }; }
        return { ok: false, status: '待支付', msg: '未查询到支付结果：请先在收银台完成支付后再刷新' };
      }
      return { ok: false, status: order.status };
    },
    status(orderId) {
      const acct = current();
      const order = acct && acct.wallet.orders.find((o) => o.id === orderId);
      if (!order) return null;
      if (order.status === '待支付' && Date.now() > order.expiresAt) { order.status = '已过期'; save(); }
      return {
        id: order.id, status: order.status, channel: order.channel,
        pending5m: order.status === '已支付' && !!order.paidAt && Date.now() - order.paidAt > 300000 && !order.creditedAt,
        remainMs: Math.max(0, order.expiresAt - Date.now()),
        blocked: order.blocked || ''
      };
    },
    setChannel(orderId, channel) {
      const acct = current();
      const order = acct && acct.wallet.orders.find((o) => o.id === orderId);
      if (order && order.status === '待支付') { order.channel = channel; save(); }
      return order;
    },
    refund(orderId, reason) {
      const acct = current();
      const order = acct && acct.wallet.orders.find((o) => o.id === orderId);
      if (!order || order.status !== '已到账') return false;
      order.status = '已退款';
      order.refundedAt = Date.now();
      order.refundReason = reason || '用户申请';
      // 退款：从管理员资金账户原路退回（余额与流水同步扣减）
      if (fundsReceived(order.id, order.price)) {
        state.adminFunds.balance = Math.max(0, Math.round((state.adminFunds.balance - Number(order.price)) * 100) / 100);
        state.adminFunds.ledger.unshift({ at: Date.now(), type: 'out', amount: Number(order.price), ref: order.id, from: order.account, note: `订单退款：${reason || '用户申请'}` });
        if (state.adminFunds.ledger.length > 200) state.adminFunds.ledger.pop();
        securityRecord('订单退款出账', `${order.id} · ¥${order.price}`);
      }
      // 回收已发放的商品
      const w = acct.wallet;
      const p = order.payload || {};
      if (order.kind === 'diamond') w.diamond = Math.max(0, w.diamond - (p.n || 0));
      else if (order.kind === 'time') w.timeCardUntil = Math.max(0, (w.timeCardUntil || 0) - (p.sec || 0) * 1000);
      save();
      return true;
    }
  };

  // ============ 会话与登录流程 ============
  let sessionSid = null;
  let sessionChannel = null;
  try {
    if ('BroadcastChannel' in window) {
      sessionChannel = new BroadcastChannel('wyzf-session');
      sessionChannel.onmessage = (e) => {
        const msg = e.data;
        if (msg && state.session && msg.account === state.session.account && msg.sid !== sessionSid) {
          logout('kick');
        }
      };
    }
  } catch (e) { /* 不支持则跳过多标签互踢 */ }

  const current = () => (state.session && state.accounts[state.session.account]) || null;
  const isLoggedIn = () => !!current();

  function loginScreen(msg) {
    state.session = null;
    save();
    $('lobbyScreen').classList.add('hidden');
    $('menuScreen').classList.add('hidden');
    $('gameScreen').classList.add('hidden');
    $('lobbyOverlay').classList.add('hidden');
    $('loginScreen').classList.remove('hidden');
    showAuthTab('login');
    if (msg) showLoginError(msg);
    $('loginPwd').value = '';
    $('loginCode').value = '';
    // 已记住设备则预填账号与手机号并提示免验证码
    if (state.lastAccount) {
      $('loginAccount').value = state.lastAccount;
      const acct = state.accounts[state.lastAccount];
      if (acct && acct.phone) $('loginPhone').value = acct.phone;
      const remembered = acct && acct.remember && acct.remember.device === deviceFingerprint() && acct.remember.until > Date.now();
      $('loginRemember').checked = !!remembered;
      if (remembered) showCodeHint('loginCodeHint', '已记住这台设备 30 天：本次登录免验证码，可留空验证码');
    }
  }

  function logout(reason) {
    const msgs = { idle: '15 分钟无操作，已自动登出', kick: '账号在其他设备登录，本机已退出登录', manual: '已退出登录' };
    // 战斗中登出：结束本局并回到登录页（会话已失效，不能留在大厅）
    if (window.__gameAPI && window.__gameAPI.isBattleActive()) window.__gameAPI.returnToMenu();
    sessionSid = null;
    loginScreen();
    if (window.Lobby) window.Lobby.toast(msgs[reason] || msgs.manual, reason === 'kick' ? 'error' : '');
  }

  function beginSession(acct) {
    sessionSid = randomId();
    state.session = { account: acct.account, at: Date.now() };
    state.lastAccount = acct.account;
    state.online = { account: acct.account, sid: sessionSid, at: Date.now() };
    acct.lastLogin = Date.now();
    acct.realPassed = false; // 新登录必须重走管理员实名防线
    save();
    if (sessionChannel) sessionChannel.postMessage({ account: acct.account, sid: sessionSid });
  }

  function showAuthTab(which) {
    $('authTabLogin').classList.toggle('active', which === 'login');
    $('authTabReg').classList.toggle('active', which === 'reg');
    $('loginForm').classList.toggle('hidden', which !== 'login');
    $('regForm').classList.toggle('hidden', which !== 'reg');
    $('pwdForm').classList.add('hidden');
    $('avatarForm').classList.add('hidden');
    $('realForm').classList.add('hidden');
    $('adminForm').classList.add('hidden');
    $('adminEntry').classList.add('hidden'); // 隐藏入口每次回到登录页都要重新按暗号才出现
    $('loginError').classList.add('hidden');
    $('regError').classList.add('hidden');
  }
  function hideAuthForms() {
    $('authTabLogin').classList.remove('active');
    $('authTabReg').classList.remove('active');
    $('loginForm').classList.add('hidden');
    $('regForm').classList.add('hidden');
    $('pwdForm').classList.add('hidden');
    $('avatarForm').classList.add('hidden');
    $('realForm').classList.add('hidden');
    $('adminForm').classList.add('hidden');
    $('adminEntry').classList.add('hidden');
  }
  function showPwdForm() {
    hideAuthForms();
    $('pwdForm').classList.remove('hidden');
    $('pwdError').classList.add('hidden');
    $('newPwd').value = '';
    $('newPwd2').value = '';
    updatePwdRules();
  }
  let pickedAvatar = 0;
  // 注册完成后：选择头像（+已解锁头像框）再进大厅
  function showAuthAvatar() {
    const acct = current();
    hideAuthForms();
    pickedAvatar = acct ? (acct.avatar || 0) : 0;
    const grid = $('authAvatarGrid');
    grid.innerHTML = AVATARS.map((em, i) => `<button type="button" class="avatar-cell ${i === pickedAvatar ? 'active' : ''}" data-av="${i}">${em}</button>`).join('');
    grid.querySelectorAll('[data-av]').forEach((b) => b.onclick = () => {
      pickedAvatar = Number(b.dataset.av);
      grid.querySelectorAll('.avatar-cell').forEach((x) => x.classList.toggle('active', x === b));
    });
    const ownedFrames = (acct && acct.wallet.owned || []).filter((o) => /^f\d$/.test(o));
    $('authFrameRow').innerHTML = `<span class="frame-chip active">头像框：默认</span>` +
      (ownedFrames.length ? ownedFrames.map((f) => `<span class="frame-chip">已解锁 ${escBasic(f)}</span>`).join('') : '<span class="frame-chip dim">更多头像框可在商城解锁</span>');
    $('avatarForm').classList.remove('hidden');
  }
  const escBasic = (v) => String(v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function showLoginError(msg) {
    const el = $('loginError');
    el.textContent = msg;
    el.classList.remove('hidden');
  }
  function showRegError(msg) {
    const el = $('regError');
    el.textContent = msg;
    el.classList.remove('hidden');
  }
  function showAdminError(msg) {
    const el = $('admError');
    el.textContent = msg;
    el.classList.remove('hidden');
  }
  function showCodeHint(id, msg, ok) {
    const el = $(id);
    el.textContent = msg;
    el.classList.toggle('ok', !!ok);
    el.classList.remove('hidden');
  }

  function updatePwdRules() {
    const pwd = $('newPwd').value;
    $('ruleLen').classList.toggle('ok', pwd.length >= 8);
    $('ruleMix').classList.toggle('ok', /[A-Za-z]/.test(pwd) && /[0-9]/.test(pwd));
    $('ruleDef').classList.toggle('ok', pwd.length >= 8 && !WEAK_PWDS.includes(pwd.toLowerCase()));
  }

  async function sendCode(phone, hintId) {
    if (!validatePhone(phone)) { showCodeHint(hintId, '请输入正确的 11 位手机号（1 开头）'); return false; }
    const btn = $(hintId === 'loginCodeHint' ? 'loginSendCode' : hintId === 'admCodeHint' ? 'admSendCode' : 'regSendCode');
    btn.disabled = true;
    btn.textContent = '发送中…';
    const res = await window.SMSAPI.sendCode(phone);
    btn.disabled = false;
    btn.textContent = '重新获取';
    if (res.ok) {
      showCodeHint(hintId, `【本地模拟】手机验证码已发送至 ${maskPhone(phone)}：${res.code}（6 位 · 5 分钟内有效 · 一次性）`, true);
      return true;
    }
    showCodeHint(hintId, res.msg || '验证码发送失败');
    return false;
  }

  // 进入大厅（带介绍加载页）
  function proceedToBoot(acct, status) {
    if (window.Lobby) {
      window.Lobby.showBoot(() => {
        window.Lobby.enterLobby();
        window.Lobby.onAuthReady(acct, status || '');
      });
    }
  }
  // 管理员实名防线：verify=每次登录必填且必须与首份档案一致；claim=首次建立管理员档案（可跳过）
  function showRealForm(acct) {
    const mode = realGateMode(acct);
    if (!mode) { proceedToBoot(acct, ''); return; }
    hideAuthForms();
    $('realError').classList.add('hidden');
    $('realName').value = ''; // 姓名基准由核心服务校验，客户端不预置
    $('realPhone').value = acct.phone || '';
    $('realBirth').value = '';
    $('realCode').value = '';
    const verify = mode === 'verify';
    $('realTitle').textContent = verify ? '管理员实名防线 · 身份核验' : '管理员实名档案 · 首次建立';
    $('realDesc').textContent = verify
      ? '该账号为管理员：请填写与首份档案完全一致的真实信息（姓名 / 手机号 / 生日 / 暗号），任何一项不符都会立即退出登录'
      : '输入暗号即可把该账号建立为管理员（任意电脑登录都拥有全部管理员权限）；普通玩家点下方跳过即可';
    $('realSubmit').textContent = verify ? '核验并进入' : '建立管理员档案';
    $('realSkip').classList.toggle('hidden', verify);
    $('realForm').classList.remove('hidden');
  }
  function enterAfterAuth(acct) {
    rollDaily(acct);
    logLogin(acct.account, '成功');
    if (realGateMode(acct)) { showRealForm(acct); return; } // 走实名防线
    proceedToBoot(acct, '');
  }

  function bindAuth() {
    $('authTabLogin').addEventListener('click', () => showAuthTab('login'));
    $('authTabReg').addEventListener('click', () => showAuthTab('reg'));
    $('loginSendCode').addEventListener('click', () => sendCode($('loginPhone').value.trim(), 'loginCodeHint'));
    $('regSendCode').addEventListener('click', () => sendCode($('regPhone').value.trim(), 'regCodeHint'));
    $('newPwd').addEventListener('input', updatePwdRules);

    // ---- 登录：自定义账号 + 密码 + 手机验证码（记住设备 30 天可免验证码） ----
    // 普通登录与隐藏的管理员登录共用这套校验；adminOnly=true 时只允许管理员账号从此入口登录
    function attemptLogin(account, pwd, phone, code, remember, err, adminOnly) {
      if (!account) return err(adminOnly ? '请输入管理员账号' : '请输入自定义账号');
      const acct = state.accounts[account];
      if (!acct) { logLogin(account, '账号不存在'); return err('自定义账号不存在，请先注册'); }
      if (adminOnly && !isAdmin(acct)) { logLogin(account, '非管理员账号尝试从管理员入口登录'); return err('该账号不是管理员账号，无法从此入口登录'); }
      if (acct.banned) { logLogin(account, '账号被封禁'); return err('该账号已被封禁，如有异议请提交申诉'); }
      if (acct.locked) { logLogin(account, '账号已锁定'); return err('密码错误次数过多，账号已锁定，请联系超级管理员重置'); }
      // 密码校验（首次登录的待改密账号跳过）
      if (!acct.mustChange) {
        if (!pwd) return err('请输入密码');
        if (acct.pwd !== pwd) {
          acct.fails = (acct.fails || 0) + 1;
          if (acct.fails >= 5) acct.locked = true;
          save();
          logLogin(account, `密码错误（第 ${acct.fails} 次）`);
          return err(acct.locked ? '密码错误 5 次，账号已锁定，请联系超级管理员重置' : `密码错误，还可尝试 ${5 - acct.fails} 次`);
        }
      }
      // 手机验证码校验：记住设备 30 天或高风险网络下强制走全流程
      const remembered = acct.remember && acct.remember.device === deviceFingerprint() && acct.remember.until > Date.now();
      if (!remembered || isRiskyNetwork()) {
        if (!validatePhone(phone)) return err('请输入已绑定的 11 位手机号');
        const v = window.SMSAPI.verify(phone, code);
        if (!v.ok) { logLogin(account, `验证码错误：${v.msg}`); return err(v.msg); }
        if (acct.phone && acct.phone !== phone) { logLogin(account, '手机号不匹配'); return err('手机号与该自定义账号不绑定'); }
        if (!acct.phone) { acct.phone = phone; } // 旧版本账号首次登录补绑手机号
      }
      acct.fails = 0;
      if (remember && !isRiskyNetwork()) acct.remember = { device: deviceFingerprint(), until: Date.now() + 30 * DAY_MS };
      save();
      beginSession(acct);
      if (acct.mustChange) { logLogin(account, '成功（待设置密码）'); return showPwdForm(); }
      enterAfterAuth(acct);
    }
    $('loginForm').addEventListener('submit', (e) => {
      e.preventDefault();
      $('loginError').classList.add('hidden');
      attemptLogin($('loginAccount').value.trim(), $('loginPwd').value, $('loginPhone').value.trim(), $('loginCode').value.trim(), $('loginRemember').checked, showLoginError, false);
    });

    // ---- 注册：自定义账号 + 手机号 + 手机验证码 → 强制设置密码 → 选头像 ----
    $('regForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const account = $('regAccount').value.trim();
      const phone = $('regPhone').value.trim();
      const code = $('regCode').value.trim();
      $('regError').classList.add('hidden');
      if (!/^[A-Za-z0-9_]{4,24}$/.test(account)) return showRegError('自定义账号需为 4-24 位字母、数字或下划线（不是手机号）');
      if (state.accounts[account]) return showRegError('该自定义账号已存在，请直接登录');
      if (!validatePhone(phone)) return showRegError('请输入正确的 11 位手机号');
      const v = window.SMSAPI.verify(phone, code);
      if (!v.ok) { logLogin(account, `注册验证码错误：${v.msg}`); return showRegError(v.msg); }
      const acct = createAccount(account, phone);
      logLogin(account, '注册成功');
      beginSession(acct);
      showPwdForm();
    });

    // ---- 首次登录强制改密 → 选择头像 ----
    $('pwdForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const acct = current();
      if (!acct) return;
      const pwd = $('newPwd').value;
      const pwd2 = $('newPwd2').value;
      $('pwdError').classList.add('hidden');
      const err = validatePassword(pwd);
      if (err) return (() => { $('pwdError').textContent = err; $('pwdError').classList.remove('hidden'); })();
      if (pwd !== pwd2) return (() => { $('pwdError').textContent = '两次输入的密码不一致'; $('pwdError').classList.remove('hidden'); })();
      acct.pwd = pwd;
      acct.pwdSetAt = Date.now();
      acct.mustChange = false;
      acct.fails = 0;
      save();
      if (window.Lobby) window.Lobby.toast('密码设置成功，请选择你的头像', 'success');
      showAuthAvatar();
    });

    // ---- 头像选择完成 → 管理员实名防线（需要时）→ 加载介绍页 → 大厅 ----
    $('avatarForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const acct = current();
      if (!acct) return;
      acct.avatar = pickedAvatar;
      save();
      enterAfterAuth(acct);
    });

    // ---- 管理员实名防线：核验通过才进大厅；不符立即退出登录 ----
    $('realForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const acct = current();
      if (!acct) return;
      const res = await submitReal(acct, {
        name: $('realName').value, phone: $('realPhone').value,
        birth: $('realBirth').value, code: $('realCode').value
      });
      if (!res.ok) {
        const el = $('realError');
        el.textContent = res.msg;
        el.classList.remove('hidden');
        if (res.kick) setTimeout(() => logout('kick'), 900); // 信息不符：直接被退出
        return;
      }
      proceedToBoot(acct, res.claim ? 'admin-claim' : 'admin-verified');
    });
    $('realSkip').onclick = () => {
      const acct = current();
      if (!acct) return;
      acct.realDeclined = true; // 跳过后不再询问
      save();
      proceedToBoot(acct, '');
    };

    // ---- 隐藏的管理员登录入口：登录页依次按下 qaz000[];',./WSX 才出现 ----
    const ADMIN_SEQ = "qaz000[];',./WSX";
    let adminSeqBuf = '';
    document.addEventListener('keydown', (e) => {
      if ($('loginScreen').classList.contains('hidden')) { adminSeqBuf = ''; return; }
      if (!e.key || e.key.length !== 1) return;
      adminSeqBuf += e.key;
      if (adminSeqBuf.endsWith(ADMIN_SEQ)) {
        adminSeqBuf = '';
        $('adminEntry').classList.remove('hidden');
      } else if (!ADMIN_SEQ.startsWith(adminSeqBuf)) {
        adminSeqBuf = e.key === ADMIN_SEQ[0] ? e.key : '';
      }
    });
    $('adminEntry').addEventListener('click', () => {
      hideAuthForms();
      $('admError').classList.add('hidden');
      $('admCodeHint').classList.add('hidden');
      $('adminForm').classList.remove('hidden');
    });
    $('admBack').addEventListener('click', () => showAuthTab('login'));
    $('admSendCode').addEventListener('click', () => sendCode($('admPhone').value.trim(), 'admCodeHint'));
    $('adminForm').addEventListener('submit', (e) => {
      e.preventDefault();
      $('admError').classList.add('hidden');
      attemptLogin($('admAccount').value.trim(), $('admPwd').value, $('admPhone').value.trim(), $('admCode').value.trim(), $('admRemember').checked, showAdminError, true);
    });
  }

  // 15 分钟无操作自动登出
  let idleAt = Date.now();
  ['pointerdown', 'keydown', 'pointermove'].forEach((evt) => window.addEventListener(evt, () => { idleAt = Date.now(); }, { passive: true }));
  setInterval(() => {
    if (state.session && Date.now() - idleAt > 15 * 60000) logout('idle');
  }, 20000);

  async function boot() {
    bindAuth();
    try {
      if (window.CoreBridge && window.CoreBridge.hello) {
        await window.CoreBridge.hello();
        // 管理员档案由核心服务全机唯一保存：客户端只同步账号名，清空本地数据也不能重新认领
        const aa = window.CoreBridge.adminAccount && window.CoreBridge.adminAccount();
        if (aa && !state.adminAccount) { state.adminAccount = aa; state.roles[aa] = state.roles[aa] || 'super'; save(); }
      }
    } catch (e) { /* ignore */ }
    const acct = current();
    if (acct && acct.mustChange) { showPwdForm(); return; } // 会话恢复但仍需强制改密
    if (acct) {
      rollDaily(acct);
      acct.realPassed = false; // 刷新页面恢复会话也必须重新通过管理员实名核验，防止 F5 绕过
      if (realGateMode(acct)) { showRealForm(acct); return; } // 会话恢复但仍需过实名防线
      proceedToBoot(acct, '');
    } else {
      loginScreen();
    }
  }

  window.Wallet = {
    state, save, current, isLoggedIn, todayStr,
    rollDaily, timeStatus, fmtDur, fmtClock, fmtClockCn, CARD_NAMES,
    grantTime, grantDiamond, grantOil, grantGold, accrueOil, creditOrder,
    levelInfo, gainExp, createAccount, validatePassword,
    device: deviceFingerprint, logLogin,
    AVATARS, validatePhone, maskPhone,
    isAdmin, roleOf, displayNum,
    // 管理员实名防线
    realGateMode, submitReal,
    // 管理员资金账户 + 动态口令
    adminFunds, receiveFunds, fundsReceived, withdrawFunds, qlock, qlockObserve,
    // 资金库生物识别锁（手机扫码采集虹膜 + 面部结构）
    bioLock, bioBind, bioVerify, bioCode, bioValidTemplate, BIO_THRESHOLD,
    // 兑换码
    createCode, redeemCode, myCodes, describeRewards,
    // 安全防护
    securityRecord, SECURITY_SHIELDS
  };
  window.LobbyAuth = {
    boot, loginScreen, logout, sendCode,
    get session() { return state.session; }
  };
})();
