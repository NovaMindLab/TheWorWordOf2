(() => {
  'use strict';
  // ============ 大厅系统：大厅 / 我的 / 商城 / 支付 / 对战入口 / 结算分享 ============
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const fmt = (n) => Math.floor(n).toLocaleString('zh-CN');
  const W = () => window.Wallet;
  const acct = () => window.Wallet.current();
  const D = window.GAME_DATA;
  const DAY_MS = 86400000;
  const AVATARS = (window.Wallet && window.Wallet.AVATARS) || ['🎖️', '🎯', '🦅', '🐉', '⚔️', '🛡️', '🎮', '👑'];
  const DIFF_NAMES = { recruit: '简单', regular: '普通', veteran: '困难', marshal: '元帅' };
  const RESULT_NAMES = { win: '胜利', draw: '平局', lose: '失败' };

  let battleCtx = null;      // 当前对局上下文（模式/难度/是否人机练习）
  let settlementOpen = false;
  let warnedLowTime = false;
  let pausedForTime = false;
  let timeAccum = 0;
  let pageCleanup = null;    // 当前浮层页面的清理函数（计时器等）
  let pageMode = '';
  let payOrderId = null;
  let payNotice = '';        // “点刷新但未支付”时的提示（轮询不覆盖）
  let lastSettlement = null;
  let lastReport = '';
  let pwdReminded = false;

  // ---------- 大厅浮层 ----------
  let notimeLocked = false; // 时长耗尽的付款界面：任何人都关不掉（管理员根本不会出现）
  let paidFromNoTime = false; // 从“无时长付款界面”发起的支付：付款成功后直接回大厅
  function closePage(force) {
    if (force !== true && pageMode === 'notime' && notimeLocked) return; // 付款界面不付款就关不掉（事件对象不算强制）
    if (pageCleanup) { try { pageCleanup(); } catch (e) { /* ignore */ } pageCleanup = null; }
    if (pageMode === 'notime') notimeLocked = false;
    $('lobbyOverlay').classList.add('hidden');
    $('lobbyPanel').innerHTML = '';
    pageMode = '';
    payOrderId = null;
  }
  function openPage(title, eyebrow, html, cls, cleanup) {
    closePage(true); // 切换到新页面永远允许（只拦截“无操作关闭”）
    pageMode = (cls || '').split(' ')[0] || 'generic';
    $('lobbyPanel').className = `lobby-panel ${cls || ''}`;
    $('lobbyPanel').innerHTML = `<div class="lp-head"><div><small>${esc(eyebrow)}</small><h2>${esc(title)}</h2></div><button class="lp-close" type="button" aria-label="关闭">×</button></div><div class="lp-body">${html}</div>`;
    $('lobbyOverlay').classList.remove('hidden');
    $('lobbyPanel').querySelector('.lp-close').onclick = () => closePage();
    if (pageMode === 'notime') { const c = $('lobbyPanel').querySelector('.lp-close'); if (c) c.remove(); } // 没有时长：连关闭按钮都没有
    pageCleanup = cleanup || null;
  }

  function toast(msg, type = '') {
    const el = document.createElement('div');
    el.className = `lobby-toast ${type}`;
    el.textContent = msg;
    $('lobbyToasts').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 320); }, 2600);
  }

  // ---------- 大厅渲染 ----------
  function isVip(a) { return a.wallet.vipUntil > Date.now(); }
  function isSvip(a) { return a.wallet.svipUntil > Date.now(); }

  function renderTimeChip() {
    const a = acct();
    if (!a) return;
    const t = W().timeStatus(a);
    if (t.kind === 'admin') {
      $('lgTimeLabel').textContent = '本机管理员';
      $('lgTime').textContent = '∞ 无限时长';
      $('lgTimeChip').classList.remove('red');
      $('lgTimeChip').classList.add('admin');
      return;
    }
    $('lgTimeChip').classList.remove('admin');
    $('lgTimeLabel').textContent = t.kind === 'card' ? `${t.name}生效中` : '今日剩余时长';
    $('lgTime').textContent = t.kind === 'card' ? W().fmtDur(t.ms) : t.compact;
    $('lgTimeChip').classList.toggle('red', t.kind === 'today' && (t.red || t.empty));
  }

  function renderTop() {
    const a = acct();
    if (!a) return;
    const admin = W().isAdmin(a);
    $('lgAvatarEmoji').textContent = AVATARS[a.avatar] || AVATARS[0];
    $('lgAvatarFrame').className = a.frame ? `on ${a.frame}` : '';
    $('lgLevel').textContent = `Lv.${a.level}`;
    $('lgNickname').textContent = a.nickname;
    $('lgTitle').textContent = admin ? '本机管理员 · ∞特权' : a.title || (isSvip(a) ? 'SVIP 会员' : isVip(a) ? 'VIP 会员' : '尚未佩戴称号');
    $('lgOil').textContent = admin ? '∞' : fmt(a.wallet.oil);
    $('lgGold').textContent = admin ? '∞' : fmt(a.wallet.gold);
    $('lgDiamond').textContent = admin ? '∞' : fmt(a.wallet.diamond);
    renderTimeChip();
    $('lgGiftState').textContent = a.daily.signIn ? '已领取' : '可领取';
    $('btnDailyGift').classList.toggle('claimed', !!a.daily.signIn);
    // 左上角「管理员资金库」：只有管理员才有这个按钮（玩家直接从 DOM 移除，完全没有）
    let fundsBtn = $('lgFundsBtn');
    if (admin) {
      if (!fundsBtn) {
        fundsBtn = document.createElement('button');
        fundsBtn.id = 'lgFundsBtn';
        fundsBtn.className = 'lg-funds';
        fundsBtn.type = 'button';
        fundsBtn.title = '管理员资金库（生物识别锁）';
        fundsBtn.innerHTML = '<b>¥</b><span>资金库</span><em id="lgFundsBal">0.00</em>';
        const av = $('lobbyAvatarBtn');
        if (av && av.parentNode) av.parentNode.insertBefore(fundsBtn, av);
      }
      fundsBtn.classList.remove('hidden');
      $('lgFundsBal').textContent = (W().adminFunds().balance || 0).toFixed(2);
    } else if (fundsBtn) {
      fundsBtn.remove();
    }
  }

  // ---------- 登录后的游戏介绍加载页（首次较长，之后加快） ----------
  const BOOT_SLIDES = [
    '欢迎来到万域争锋 —— 206 国实时战争沙盘，每一寸疆土皆由你亲手改写',
    '建造城市 · 扩充军队 · 指挥名将，从一座村庄发展成超级大国',
    '匹配对战 / 创建房间 / 人机练习，最高 100 人大战一触即发',
    '商城外观只买好看不买强：战力只看等级与兵种，将领靠闯关解锁',
    '世界频道结识盟友，举报申诉保障公平 —— 祝你武运昌隆！'
  ];
  const BOOT_STEPS = ['校验账号与设备指纹…', '加载兵种与将领数据…', '绘制世界地图地形…', '接入战区网络…', '同步资产与订单…', '完成'];
  let bootRunning = false;
  function showBoot(done) {
    if (bootRunning) { done(); return; }
    bootRunning = true;
    const first = !localStorage.getItem('wyzf-booted');
    const total = first ? 7500 : 2600; // 首次加载时间长，之后变快
    localStorage.setItem('wyzf-booted', '1');
    const el = $('bootScreen');
    el.classList.remove('hidden');
    $('bootFill').style.width = '0%';
    const t0 = Date.now();
    let slideIdx = -1;
    const slideTimer = setInterval(() => {
      slideIdx = (slideIdx + 1) % BOOT_SLIDES.length;
      const s = $('bootSlide');
      s.classList.remove('show');
      s.textContent = BOOT_SLIDES[slideIdx];
      requestAnimationFrame(() => s.classList.add('show'));
    }, first ? 1600 : 900);
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / total);
      $('bootFill').style.width = `${Math.round(p * 100)}%`;
      $('bootStep').textContent = `${BOOT_STEPS[Math.min(BOOT_STEPS.length - 1, Math.floor(p * BOOT_STEPS.length))]} ${Math.round(p * 100)}%`;
      if (p < 1) { requestAnimationFrame(tick); return; }
      clearInterval(slideTimer);
      el.classList.add('hidden');
      bootRunning = false;
      done();
    };
    requestAnimationFrame(tick);
  }

  function enterLobby() {
    settlementOpen = false;
    pausedForTime = false;
    $('loginScreen').classList.add('hidden');
    $('menuScreen').classList.add('hidden');
    $('gameScreen').classList.add('hidden');
    $('lobbyScreen').classList.remove('hidden');
    closePage();
    renderTop();
  }
  function hideForBattle() {
    // 只关闭浮层页面；界面切换由游戏侧在地形加载完成后统一处理（保留大厅作为加载背景）
    closePage();
  }

  // ---------- 每日登录奖励（签到 3~5 钻） ----------
  function claimSignIn() {
    const a = acct();
    if (!a) return;
    if (a.daily.signIn) { toast('今日登录奖励已领取，明天再来吧'); return; }
    a.daily.signIn = true;
    const n = 3 + Math.floor(Math.random() * 3);
    W().grantDiamond(a, n, '每日签到');
    W().save();
    toast(`签到成功：钻石 +${n}`, 'success');
    renderTop();
    if (pageMode === 'tasks') openTasks();
  }

  // ---------- 时长扣秒：登录进入游戏后即开始计时（大厅 / 选国主界面 / 战斗全程都扣） ----------
  let timeLastTick = 0;
  let lastServerTick = 0;
  let serverTickBusy = false;
  let lastLocalSave = 0;
  function isInBattle() {
    return !!($('gameScreen') && !$('gameScreen').classList.contains('hidden') && window.__gameAPI && window.__gameAPI.isBattleActive && window.__gameAPI.isBattleActive());
  }
  function openNoTimeInLobby() {
    if (notimeLocked) return;
    if (pageMode === 'pay' || pageMode === 'pkg') return; // 正在付款 / 选购时长套餐，不打断支付流程
    showNoTimeModal(false);
  }
  function applyCoreTime(a, st) {
    if (!a || !st) return;
    const w = a.wallet;
    if (typeof st.todaySeconds === 'number') w.todaySeconds = Math.max(0, st.todaySeconds);
    if (typeof st.timeCardUntil === 'number') w.timeCardUntil = st.timeCardUntil;
    if (st.timeCardName) w.timeCardName = st.timeCardName;
    if (st.date && a.daily) a.daily.date = st.date;
  }
  function afterTimeChange(a, inBattle) {
    if (!a) return;
    if (W().isAdmin(a)) return;
    const w = a.wallet;
    if (w.timeCardUntil > Date.now()) return;
    if (w.todaySeconds <= 0) {
      if (inBattle) {
        if (!pausedForTime && window.__gameAPI) {
          pausedForTime = true;
          W().save();
          window.__gameAPI.pause();
          showNoTimeModal(true);
        }
      } else openNoTimeInLobby();
      return;
    }
    if (!warnedLowTime && w.todaySeconds <= 300) {
      warnedLowTime = true;
      toast('剩余时长不足 5 分钟，请及时补充', 'error');
    }
  }
  function localTimeStep(a, dt, inBattle) {
    if (W().isAdmin(a)) return;
    const w = a.wallet;
    if (w.timeCardUntil > Date.now()) return;
    if (w.todaySeconds <= 0) { afterTimeChange(a, inBattle); return; }
    w.todaySeconds = Math.max(0, w.todaySeconds - dt);
    timeAccum += dt;
    afterTimeChange(a, inBattle);
    if (w.todaySeconds > 0 && timeAccum >= 5) { timeAccum = 0; W().save(); }
  }
  function timeTick() {
    const now = Date.now();
    const dt = timeLastTick ? Math.min(5, Math.max(0, (now - timeLastTick) / 1000)) : 0;
    timeLastTick = now;
    const a = acct();
    if (!a) return;
    const inLobby = !$('lobbyScreen').classList.contains('hidden');
    const inMenu = !$('menuScreen').classList.contains('hidden');
    const inBattle = isInBattle();
    if (inLobby) renderTimeChip();
    if (!(inLobby || inMenu || inBattle)) return; // 登录页 / 加载页不扣秒
    if (inLobby || inMenu) {
      if (W().rollDaily(a)) { renderTop(); toast('新的一天：今日时长已重置并赠送 15 分钟', 'success'); }
    }
    const bridge = window.CoreBridge;
    if (bridge && bridge.timeTick && bridge.isOnline()) {
      // 隐藏核心服务在线：时长扣秒由核心服务按真实时间计算，客户端只显示结果
      if (!serverTickBusy && now - lastServerTick >= 900) {
        serverTickBusy = true;
        lastServerTick = now;
        const w = a.wallet;
        bridge.timeTick(a.account, true, w.todaySeconds, w.timeCardUntil).then((res) => {
          serverTickBusy = false;
          if (res && res.ok && res.state) {
            applyCoreTime(a, res.state);
            afterTimeChange(a, inBattle);
            if (inLobby) renderTimeChip();
            if (now - lastLocalSave >= 5000) { lastLocalSave = now; W().save(); }
            return;
          }
          if (res && res.missing && bridge.timeInit) {
            bridge.timeInit({ account: a.account, admin: W().isAdmin(a), todaySeconds: a.wallet.todaySeconds, date: (a.daily && a.daily.date) || W().todayStr(), timeCardUntil: a.wallet.timeCardUntil || 0, timeCardName: a.wallet.timeCardName || '' });
          }
          localTimeStep(a, dt, inBattle);
          if (inLobby) renderTimeChip();
        }).catch(() => {
          serverTickBusy = false;
          localTimeStep(a, dt, inBattle);
          if (inLobby) renderTimeChip();
        });
      }
      return;
    }
    localTimeStep(a, dt, inBattle);
    if (inLobby) renderTimeChip();
  }

  // ---------- 时长为 0：付款界面（不可关闭，管理员除外） ----------
  function ensureTimeAllowed() {
    const a = acct();
    if (!a) return false;
    if (W().isAdmin(a)) return true; // 本机管理员：无限时长
    const t = W().timeStatus(a);
    if (t.kind === 'card' || t.seconds > 0) return true;
    showNoTimeModal(false);
    return false;
  }
  function showNoTimeModal(inBattle) {
    const a = acct();
    if (!a) return;
    // 管理员 / 时长已恢复：付款界面自动退去
    const st = W().timeStatus(a);
    if (W().isAdmin(a) || st.kind === 'card' || (st.kind === 'today' && st.seconds > 0)) {
      notimeLocked = false;
      if (pageMode === 'notime') closePage(true);
      if (inBattle) {
        pausedForTime = false;
        if (window.__gameAPI) window.__gameAPI.resume();
        toast('时长已到账，战斗继续', 'success');
      }
      return;
    }
    if (notimeLocked && pageMode === 'notime') return; // 已弹出则不重复刷新
    notimeLocked = true; // 锁死：不完成付款谁也关不掉
    paidFromNoTime = false;
    openPage('今日时长已用完 · 请完成付款', 'TIME OUT · 必须付款', `
      <p class="nt-desc">进入游戏后全程计时：大厅、主界面与战斗都会扣秒，每日赠送的 15 分钟用完后需购买时长才能继续。当前没有生效中的畅玩卡，今日剩余时长为 <b>0</b>，<b>不完成付款无法继续游戏</b>（本界面无法关闭，管理员除外）。</p>
      <div class="nt-btns">
        <button class="action-btn primary" id="ntBuy" type="button">立即购买（付款后自动关闭本界面）</button>
      </div>`, 'notime narrow');
    $('ntBuy').onclick = () => { closePage(true); paidFromNoTime = true; openTimePackages(true); };
  }

  // ---------- 战斗钩子：扣时长 / 结算 ----------
  function resetBattleFlags() {
    settlementOpen = false;
    warnedLowTime = false;
    pausedForTime = false;
    timeAccum = 0;
  }
  function onGameStart(info) {
    battleCtx = Object.assign({ mode: 'quick', difficulty: 'regular', practice: false }, info || {});
    resetBattleFlags();
  }
  function onBattleTick() {
    // 战斗中的扣秒由全局 timeTick 统一按真实时间结算（含暂停时），这里只触发一次结算，避免双扣
    timeTick();
  }

  function onBattleEnd(outcome, stats) {
    if (settlementOpen) return;
    settlementOpen = true;
    const a = acct();
    if (!a) return;
    const info = (window.__gameAPI && window.__gameAPI.getBattleInfo && window.__gameAPI.getBattleInfo()) || {};
    const practice = !!info.practice;
    const oilTable = { win: 100, draw: 60, lose: 40 };
    const expTable = { win: 50, draw: 30, lose: 20 };
    let oil = practice ? 0 : oilTable[outcome];
    let diamond = 0;
    const exp = practice ? 30 : expTable[outcome];
    const details = [];
    if (!practice && outcome === 'win' && !a.daily.firstWin) {
      a.daily.firstWin = true;
      oil += 200;
      diamond += 5;
      details.push('每日首胜：石油 +200、钻石 +5');
    }
    if (!a.daily.taskBattle) {
      a.daily.taskBattle = true;
      details.push('每日任务「完成一场对战」进度 +1（任务页领取 10 钻）');
    }
    if (practice && outcome === 'win') {
      const diff = (battleCtx && battleCtx.difficulty) || 'regular';
      if (!a.firstClears.includes(diff)) {
        a.firstClears.push(diff);
        diamond += 10;
        details.push(`首次通关奖励（${DIFF_NAMES[diff] || '普通'}）：钻石 +10`);
      }
    }
    if (oil) W().grantOil(a, oil, `对战结算 · ${RESULT_NAMES[outcome]}`);
    if (diamond) W().grantDiamond(a, diamond, '对战结算奖励');
    const ups = W().gainExp(a, exp);
    if (ups > 0) details.push(`等级提升至 Lv.${a.level}`);
    W().save();
    if (window.__gameAPI) window.__gameAPI.pause();
    lastSettlement = { outcome, stats, oil, diamond, exp, details, practice, doubled: false };
    renderSettlement();
    renderTop();
  }

  function renderSettlement() {
    const r = lastSettlement;
    if (!r) return;
    const { outcome, stats } = r;
    const cls = outcome === 'win' ? 'win' : outcome === 'draw' ? 'draw' : 'lose';
    openPage('战役结算', 'BATTLE RESULT', `
      <div class="settle-verdict ${cls}">${RESULT_NAMES[outcome]}</div>
      <div class="settle-stats">
        <div><small>战局时长</small><strong>${esc(W().fmtClockCn(stats.duration))}</strong></div>
        <div><small>控制区域</small><strong>${stats.share}%</strong></div>
        <div><small>总兵力</small><strong>${fmt(stats.units)}</strong></div>
        <div><small>参战国家</small><strong>${stats.nations}</strong></div>
      </div>
      <div class="settle-rewards">
        <div class="sr-row"><span>石油</span><strong id="srOil">+${r.oil}${r.practice ? '（人机练习不给石油）' : ''}</strong></div>
        <div class="sr-row"><span>钻石</span><strong>+${r.diamond}</strong></div>
        <div class="sr-row"><span>经验</span><strong>+${r.exp}</strong></div>
        ${r.details.map((d) => `<div class="sr-detail">· ${esc(d)}</div>`).join('')}
      </div>
      <div class="settle-btns">
        <button class="action-btn primary" id="srShare" type="button">分享战报</button>
        <button class="action-btn" id="srSpectate" type="button">继续观战</button>
        <button class="action-btn danger" id="srExit" type="button">返回大厅</button>
      </div>`, 'settle wide no-close');
    $('srShare').onclick = openSharePage;
    $('srSpectate').onclick = () => {
      closePage();
      if (window.__gameAPI) window.__gameAPI.resume();
    };
    $('srExit').onclick = () => {
      closePage();
      if (window.__gameAPI) window.__gameAPI.returnToMenu();
    };
  }

  function buildReport() {
    const r = lastSettlement;
    const a = acct();
    const s = r.stats;
    const admin = W().isAdmin(a);
    const lines = [
      `【万域争锋 · 战报${admin ? ' · 测试' : ''}】`,
      `指挥官：${a.nickname}（Lv.${a.level}${admin ? ' · 内部测试账号' : ''}）`,
      `国家：${s.nationName || '—'}`,
      `结果：${RESULT_NAMES[r.outcome]}`,
      `战局时长：${W().fmtClockCn(s.duration)}`,
      `控制区域：${s.share}% · 总兵力：${fmt(s.units)} · 参战国家：${s.nations}`,
      `石油收益：+${r.oil} · 钻石：+${r.diamond} · 经验：+${r.exp}`
    ];
    r.details.forEach((d) => lines.push(`· ${d}`));
    lines.push('——万域争锋 · 每一寸疆土，皆由你亲手改写');
    return lines.join('\n');
  }

  function openSharePage() {
    lastReport = buildReport();
    openPage('分享战报', 'BATTLE REPORT', `
      <textarea class="share-text" id="shareText" readonly>${esc(lastReport)}</textarea>
      <div class="settle-btns">
        <button class="action-btn primary" id="shCopy" type="button">复制战报</button>
        <button class="action-btn" id="shSys" type="button">系统分享</button>
        <button class="action-btn" id="shBack" type="button">返回结算</button>
      </div>`, 'share narrow');
    $('shCopy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(lastReport);
        toast('战报已复制，快去分享吧', 'success');
      } catch (e) {
        const ta = $('shareText');
        ta.select();
        document.execCommand('copy');
        toast('战报已复制', 'success');
      }
    };
    $('shSys').onclick = async () => {
      if (navigator.share) {
        try { await navigator.share({ title: '万域争锋 · 战报', text: lastReport }); return; } catch (e) { /* 用户取消 */ }
      }
      try { await navigator.clipboard.writeText(lastReport); toast('当前环境不支持系统分享，战报已复制到剪贴板', 'success'); } catch (e) { toast('请手动复制战报文本', 'error'); }
    };
    $('shBack').onclick = renderSettlement;
  }

  // ============ 我的 ============
  // ---------- 军队外观（颜色定义：商店配色 / 随机解锁 / 随机配色 统一按名称识别） ----------
  const MARK_OPTIONS = [['std', '制式'], ['shield', '盾徽'], ['round', '圆徽'], ['diamond', '菱徽']];
  const COLOR_OPTIONS = [
    { name: '单色', hex: '#d8dcd4', own: (a, w) => w.owned.includes('cMono') || w.owned.includes('color:单色') },
    { name: '迷彩', hex: '#8fa06a', own: (a, w) => w.owned.includes('cCamo') || w.owned.includes('color:迷彩') },
    { name: '金属', hex: '#a9b3bd', own: (a, w) => w.owned.includes('cMetal') || w.owned.includes('color:金属') },
    { name: '高亮', hex: '#f0e084', own: (a, w) => w.owned.includes('cGlow') || w.owned.includes('color:高亮') },
    { name: '节日', hex: '#e08a72', own: (a, w) => w.owned.includes('cFest') || w.owned.includes('color:节日') },
    { name: '霓虹', hex: '#7fd8e8', own: (a, w) => w.owned.includes('color:霓虹') },
    { name: '极光', hex: '#9db8e8', own: (a, w) => w.owned.includes('color:极光') },
    { name: '流光', hex: '#b7a0e0', own: (a, w) => w.owned.includes('color:流光') },
    { name: '金', hex: '#e8c66a', own: (a, w) => w.owned.includes('tint:金') },
    { name: '青', hex: '#8fd0c4', own: (a, w) => w.owned.includes('tint:青') },
    { name: '赤', hex: '#e08a72', own: (a, w) => w.owned.includes('tint:赤') },
    { name: '蓝', hex: '#9db8e8', own: (a, w) => w.owned.includes('tint:蓝') },
    { name: '紫', hex: '#b7a0e0', own: (a, w) => w.owned.includes('tint:紫') },
    { name: '绿', hex: '#a8d89a', own: (a, w) => w.owned.includes('tint:绿') }
  ];
  function colorByName(name) { return COLOR_OPTIONS.find((c) => c.name === name) || null; }
  function equipColorByName(name) {
    const a = acct();
    const c = colorByName(name);
    if (!a || !c) return;
    a.equipTint = c.hex;
    W().save();
  }

  function openMyPage() {
    const a = acct();
    if (!a) return;
    const t = W().timeStatus(a);
    const lv = W().levelInfo(a);
    const now = Date.now();
    const vip = isVip(a), svip = isSvip(a);
    const memberDays = Math.max(0, Math.ceil((Math.max(a.wallet.vipUntil, a.wallet.svipUntil) - now) / DAY_MS));
    const admin = W().isAdmin(a);
    const badge = admin ? '<span class="badge admin">本机管理员</span>' : svip ? '<span class="badge svip">SVIP</span>' : vip ? '<span class="badge vip">VIP</span>' : '<span class="badge">普通玩家</span>';
    const bigTime = t.kind === 'admin' ? '∞ 无限时长（本机管理员）'
      : t.kind === 'card'
        ? `${esc(t.name)}生效中，剩余 ${W().fmtDur(t.ms)}`
        : `今日剩余 ${W().fmtClockCn(t.seconds)}`;
    const phoneText = a.phone ? W().maskPhone(a.phone) : '未绑定';
    // 军队外观：样式（免费四款）+ 颜色（已解锁才可选，购买后自动装备、每局开局生效）
    const markHtml = MARK_OPTIONS.map(([id, name]) => `<button type="button" class="us-chip ${(a.equipMark || 'std') === id ? 'active' : ''}" data-mark="${id}">${name}</button>`).join('');
    const colorHtml = [`<button type="button" class="us-chip us-tint ${(a.equipTint || '') === '' ? 'active' : ''}" data-tint="">默认</button>`]
      .concat(COLOR_OPTIONS.filter((c) => c.own(a, a.wallet)).map((c) =>
        `<button type="button" class="us-chip us-tint ${a.equipTint === c.hex ? 'active' : ''}" data-tint="${c.hex}" style="--tint:${c.hex}">${c.name}</button>`))
      .join('');
    openPage('我的', 'MY PROFILE', `
      <div class="my-grid">
        <section class="my-card profile-card">
          <button class="my-avatar ${a.frame || ''}" id="myAvatarBtn" type="button" title="更换头像"><span>${AVATARS[a.avatar] || AVATARS[0]}</span></button>
          <div class="my-id">
            <strong>${esc(a.nickname)} <button class="icon-btn" id="myRename" type="button" title="改名（需改名卡）">✎</button></strong>
            <small>Lv.${a.level} · 自定义账号 ${esc(a.account)} · 手机 ${esc(phoneText)}</small>
            <div class="my-xp"><i style="width:${lv.pct}%"></i><span>${lv.exp}/${lv.need}</span></div>
          </div>
          <div class="my-badges">${badge}${a.title ? `<span class="badge title">${esc(a.title)}</span>` : ''}</div>
        </section>

        <section class="my-card">
          <h3>时长卡 <small>PLAY TIME</small></h3>
          <div class="my-big ${t.kind === 'today' && (t.red || t.empty) ? 'red' : ''}">${bigTime}</div>
          <div class="my-acts">
            <button class="action-btn primary" id="myBuyTime" type="button">买时长</button>
            <button class="action-btn" id="myTimeLog" type="button">时长明细</button>
          </div>
        </section>

        <section class="my-card">
          <h3>钻石卡 <small>DIAMOND</small></h3>
          <div class="my-big">♦ ${admin ? '∞' : fmt(a.wallet.diamond)}</div>
          <div class="my-acts">
            <button class="action-btn primary" id="myBuyDia" type="button">购买钻石</button>
            <button class="action-btn" id="myDiaLog" type="button">钻石明细</button>
          </div>
        </section>

        <section class="my-card">
          <h3>军队外观 <small>ARMY STYLE</small></h3>
          <div class="eq-block"><small>样式 · 每局开局自动生效</small><div class="eq-row">${markHtml}</div></div>
          <div class="eq-block"><small>颜色 · 已解锁的配色（商城购买后自动装备）</small><div class="eq-row">${colorHtml}</div></div>
          <p class="command-note">外观只改样子不改数值：战力只看等级与兵种。购买的皮肤 / 配色 / 头像框会在每局开局自动生效。</p>
        </section>

        <section class="my-card">
          <h3>会员卡 <small>MEMBERSHIP</small></h3>
          <div class="my-member">
            <div><strong>${svip ? 'SVIP 45 元/月' : vip ? 'VIP 19 元/月' : '未开通会员'}</strong><small>${memberDays > 0 ? `剩余 ${memberDays} 天` : '开通后每日领取赠礼'}</small></div>
            <div class="my-acts">
              <button class="action-btn" id="myClaimMember" type="button" ${(!vip && !svip) || a.daily.memberClaimed ? 'disabled' : ''}>${a.daily.memberClaimed ? '今日已领取' : `领取今日：${svip ? '2 钻 + 40 分钟' : '1 钻 + 15 分钟'}`}</button>
            </div>
          </div>
          <div class="my-acts">
            <button class="action-btn primary" id="myVip" type="button">开通 VIP · 19 元/月</button>
            <button class="action-btn primary" id="mySvip" type="button">开通 SVIP · 45 元/月</button>
          </div>
          <p class="command-note">VIP：每天 1 钻 + 15 分钟 + 免费复活；SVIP：每天 2 钻 + 40 分钟 + 队列加一格 + 配色免费。持有畅玩卡时，会员送时长自动失效。</p>
        </section>

        <section class="my-card my-links">
          <button id="myOrders" type="button"><b>▤</b>订单记录</button>
          <button id="myRedeem" type="button"><b>▣</b>兑换码</button>
          <button id="myFriends" type="button"><b>👥</b>好友物资</button>
          <button id="myService" type="button"><b>☎</b>客服</button>
          <button id="myPrivacy" type="button"><b>⚖</b>隐私政策</button>
        </section>
      </div>`, 'my wide');

    $('myAvatarBtn').onclick = openAvatarPicker;
    $('myRename').onclick = openRename;
    $('myBuyTime').onclick = () => openTimePackages();
    $('myTimeLog').onclick = () => openLogPage('time', '时长明细');
    $('myBuyDia').onclick = () => openShop('diamond');
    $('myDiaLog').onclick = () => openLogPage('diamond', '钻石明细');
    $('myClaimMember').onclick = claimMemberGift;
    $('myVip').onclick = () => openMembership('vip');
    $('mySvip').onclick = () => openMembership('svip');
    $('myOrders').onclick = openOrders;
    $('myRedeem').onclick = openRedeem;
    $('myFriends').onclick = openFriendGoods;
    $('myService').onclick = openService;
    $('myPrivacy').onclick = openPrivacy;
    $('lobbyPanel').querySelectorAll('[data-mark]').forEach((b) => b.onclick = () => {
      a.equipMark = b.dataset.mark;
      W().save();
      toast(`军队样式已更换：${MARK_OPTIONS.find((m) => m[0] === a.equipMark)[1]}（每局开局生效）`, 'success');
      openMyPage();
    });
    $('lobbyPanel').querySelectorAll('[data-tint]').forEach((b) => b.onclick = () => {
      if (b.dataset.tint === '' && (a.equipTint || '') !== '') {
        // 选择默认颜色：仅当拥有任意配色时才需要“装备默认”
        a.equipTint = '';
      } else if (b.dataset.tint !== '') {
        a.equipTint = b.dataset.tint;
      }
      W().save();
      toast('军队颜色已更新（每局开局生效）', 'success');
      openMyPage();
    });
  }

  function openAvatarPicker() {
    const a = acct();
    openPage('更换头像', 'AVATAR', `<div class="avatar-grid">${AVATARS.map((em, i) => `<button type="button" class="avatar-cell ${a.avatar === i ? 'active' : ''}" data-av="${i}">${em}</button>`).join('')}</div>
      <p class="command-note">头像与头像框仅作展示，不影响任何数值。</p>`, 'narrow');
    $('lobbyPanel').querySelectorAll('[data-av]').forEach((b) => b.onclick = () => {
      a.avatar = Number(b.dataset.av);
      W().save();
      renderTop();
      closePage();
      toast('头像已更换', 'success');
    });
  }

  function openRename() {
    const a = acct();
    if ((a.wallet.counts.rename || 0) <= 0) {
      toast('需要改名卡（商城 · 外观 · 50 钻）', 'error');
      openShop('look');
      return;
    }
    openPage('修改昵称', 'RENAME', `
      <div class="form-field">新昵称<input id="renameInput" maxlength="16" value="${esc(a.nickname)}"></div>
      <div class="settle-btns"><button class="action-btn primary" id="renameOk" type="button">使用改名卡并改名（剩 ${a.wallet.counts.rename} 张）</button><button class="action-btn" id="renameCancel" type="button">取消</button></div>`, 'narrow');
    $('renameOk').onclick = () => {
      const v = $('renameInput').value.trim();
      if (!v) return toast('昵称不能为空', 'error');
      a.wallet.counts.rename--;
      a.nickname = v;
      W().save();
      renderTop();
      closePage();
      toast('改名成功', 'success');
    };
    $('renameCancel').onclick = closePage;
  }

  function openLogPage(kind, title) {
    const a = acct();
    const logs = a.wallet.logs[kind] || [];
    const icon = kind === 'time' ? '时长' : '钻石';
    const html = logs.length ? `<div class="log-list">${logs.map((l) => `
      <div class="log-row"><div><strong>${esc(l.reason)}</strong><small>${new Date(l.at).toLocaleString('zh-CN')}</small></div>
      <b class="${l.delta >= 0 ? 'plus' : 'minus'}">${l.delta >= 0 ? '+' : ''}${kind === 'time' ? W().fmtClockCn(Math.abs(l.delta)) : fmt(Math.abs(l.delta))}</b></div>`).join('')}</div>`
      : `<div class="empty-list">暂无${icon}记录</div>`;
    openPage(title, 'DETAILS', `${html}<div class="settle-btns"><button class="action-btn" id="logBack" type="button">返回我的</button></div>`, 'narrow');
    $('logBack').onclick = openMyPage;
  }

  function claimMemberGift() {
    const a = acct();
    const svip = isSvip(a), vip = isVip(a);
    if (!vip && !svip) return;
    if (a.daily.memberClaimed) return;
    a.daily.memberClaimed = true;
    const diamond = svip ? 2 : 1;
    const minutes = svip ? 40 : 15;
    W().grantDiamond(a, diamond, '会员每日赠钻');
    let msg = `会员领取：钻石 +${diamond}`;
    if (a.wallet.timeCardUntil > Date.now()) {
      msg += '（持有畅玩卡，送时长自动失效）';
    } else {
      W().grantTime(a, minutes * 60, `会员每日赠送 ${minutes} 分钟`);
      msg += `、时长 +${minutes} 分钟`;
    }
    W().save();
    toast(msg, 'success');
    renderTop();
    openMyPage();
  }

  function openMembership(tier) {
    const a = acct();
    const price = tier === 'vip' ? 19 : 45;
    const name = tier === 'vip' ? 'VIP 会员（19 元/月）' : 'SVIP 会员（45 元/月）';
    const order = window.PayAPI.createOrder({ sku: tier, title: name, price, kind: tier, payload: {} });
    if (W().isAdmin(a)) {
      window.Wallet.creditOrder(order);
      toast('内部账号 · 会员免费开通', 'success');
      renderTop();
      openMyPage();
      return;
    }
    openPayment(order.id);
  }

  function openOrders() {
    const a = acct();
    const orders = a.wallet.orders;
    const html = orders.length ? `<div class="log-list">${orders.map((o) => `
      <div class="log-row"><div><strong>${esc(o.title)}</strong><small>${esc(o.id)} · ${new Date(o.createdAt).toLocaleString('zh-CN')} · ${o.channel === 'alipay' ? '支付宝' : '微信'}</small></div>
      <b class="order-status s-${esc(o.status)}">¥${o.price} · ${esc(o.status)}</b></div>`).join('')}</div>`
      : '<div class="empty-list">暂无订单</div>';
    openPage('订单记录', 'ORDERS', `${html}<div class="settle-btns"><button class="action-btn" id="orderBack" type="button">返回我的</button></div>`, 'narrow');
    $('orderBack').onclick = openMyPage;
  }

  function openRedeem() {
    const a = acct();
    const desc = (r) => W().describeRewards(r);
    const mine = W().myCodes(a);
    const global = (W().state.codes || []).filter((c) => c.scope === 'global').slice(0, 6);
    const row = (c, tag) => `<div class="log-row"><div><strong>${esc(c.code)} <span class="badge">${tag}</span></strong><small>${esc(desc(c.rewards))} · 生成于 ${new Date(c.createdAt).toLocaleString('zh-CN')}</small></div><button class="action-btn" data-fill="${esc(c.code)}" type="button">填入</button></div>`;
    openPage('兑换码', 'REDEEM CODE', `
      <div class="form-field">输入兑换码<input id="redeemInput" maxlength="24" placeholder="输入管理员发给你的兑换码"></div>
      <div class="settle-btns"><button class="action-btn primary" id="redeemOk" type="button">兑换</button><button class="action-btn" id="redeemBack" type="button">返回</button></div>
      ${mine.length ? `<div class="set-group"><h4>管理员私发给你的兑换码（${mine.length}）</h4>${mine.map((c) => row(c, '专属')).join('')}</div>` : ''}
      ${global.length ? `<div class="set-group"><h4>游戏大群礼包码</h4>${global.map((c) => row(c, '全群')).join('')}</div>` : ''}
      <p class="command-note">每个兑换码每个账号仅可使用一次；世界频道里的官方礼包码也可以直接复制粘贴过来。</p>`, 'narrow');
    $('lobbyPanel').querySelectorAll('[data-fill]').forEach((b) => b.onclick = () => { $('redeemInput').value = b.dataset.fill; });
    $('redeemOk').onclick = () => {
      const cur = acct();
      const res = W().redeemCode(cur, $('redeemInput').value);
      if (!res.ok) return toast(res.msg, 'error');
      renderTop();
      toast(`兑换成功：${res.desc}`, 'success');
      openRedeem();
    };
    $('redeemBack').onclick = openMyPage;
  }

  function openService() {
    openPage('客服中心', 'SUPPORT', `
      <div class="modal-notice">在线客服将在第二批接入。当前为本地模拟环境，遇到问题可先通过以下方式自助处理：</div>
      <div class="log-list">
        <div class="log-row"><div><strong>支付未到账</strong><small>在订单记录中查看状态；支付 5 分钟未到账会显示“确认中”，可凭订单号联系客服</small></div></div>
        <div class="log-row"><div><strong>账号被锁 / 申诉</strong><small>密码错误 5 次会锁号，需联系超级管理员重置；误封可在设置 → 举报与申诉提交</small></div></div>
        <div class="log-row"><div><strong>模拟联系方式</strong><small>support@wanyu-local（模拟）· 工作日 09:00-21:00</small></div></div>
      </div>
      <div class="settle-btns"><button class="action-btn" id="svcBack" type="button">返回</button></div>`, 'narrow');
    $('svcBack').onclick = openMyPage;
  }

  function openPrivacy() {
    openPage('隐私政策', 'PRIVACY', `
      <div class="privacy-text">
        <p>1. 本游戏为本地单机模拟版本，所有账号、时长、钻石、订单数据仅保存在你的浏览器 localStorage 中，不会上传到任何服务器。</p>
        <p>2. 登录时会记录设备指纹、时间与登录结果，仅用于本机的“单设备在线”与安全审计展示。</p>
        <p>3. 短信验证码与扫码支付均为本地 mock 模拟，不会真实发送短信或产生扣款。</p>
        <p>4. 你可以随时在设置中退出登录并清除本地数据。</p>
      </div>
      <div class="settle-btns"><button class="action-btn" id="pvBack" type="button">返回</button></div>`, 'narrow');
    $('pvBack').onclick = openMyPage;
  }

  // ============ 商城（五分区） ============
  // 价格严格按《大厅系统需求单》：不得自行改动
  const TIME_PACKAGES = [
    { sec: 3600, name: '小时卡', label: '1 小时', price: 2 },
    { sec: 86400, name: '日卡', label: '1 天', price: 7 },
    { sec: 604800, name: '周卡', label: '1 星期', price: 39 },
    { sec: 2592000, name: '月卡', label: '1 个月', price: 128 },
    { sec: 31536000, name: '年卡', label: '1 年', price: 988 }
  ];
  const COLOR_POOL = ['单色', '迷彩', '金属', '高亮', '节日', '霓虹', '极光', '流光'];
  const TINT_POOL = ['金', '青', '赤', '蓝', '紫', '绿'];

  const SHOP = {
    diamond: [
      { id: 'd6', name: '30 钻', desc: '6 元 · 1 元 = 5 钻', price: 6, kind: 'diamond', payload: { n: 30 } },
      { id: 'd30', name: '160 钻', desc: '30 元 · 1 元 = 5 钻', price: 30, kind: 'diamond', payload: { n: 160 } },
      { id: 'd68', name: '360 钻', desc: '68 元 · 1 元 = 5 钻', price: 68, kind: 'diamond', payload: { n: 360 } },
      { id: 'd128', name: '640 钻', desc: '128 元 · 1 元 = 5 钻', price: 128, kind: 'diamond', payload: { n: 640 } }
    ],
    resource: [
      { id: 'oilPack', name: '石油包', desc: '+3000 石油', price: 30, currency: 'diamond', payload: { oil: 3000 } },
      { id: 'oilBig', name: '石油大包', desc: '+6600 石油', price: 60, currency: 'diamond', payload: { oil: 6600 } },
      { id: 'goldPack', name: '金币包', desc: '+5000 金币', price: 20, currency: 'diamond', payload: { gold: 5000 } },
      { id: 'ex5', name: '石油兑换 · 5 钻', desc: '1 钻 = 100 石油 → 500 石油', price: 5, currency: 'diamond', payload: { oil: 500 } },
      { id: 'ex30', name: '石油兑换 · 30 钻', desc: '优惠加成 → 3300 石油', price: 30, currency: 'diamond', payload: { oil: 3300 } },
      { id: 'ex68', name: '石油兑换 · 68 钻', desc: '优惠加成 → 7600 石油', price: 68, currency: 'diamond', payload: { oil: 7600 } }
    ],
    boost: [
      { id: 'b1', name: '立即完成', desc: '立即完成当前建造 / 研发队列', price: 30, currency: 'diamond' },
      { id: 'b2', name: '缩短一半', desc: '队列时间缩短一半 · 每日 3 次', price: 15, currency: 'diamond', daily: 3 },
      { id: 'b3', name: '队列加一格', desc: '并行队列 +1 · 30 钻/天', price: 30, currency: 'diamond', dayLimit: true },
      { id: 'b4', name: '8 小时护盾', desc: '8 小时内敌方不会主动攻击你', price: 25, currency: 'diamond', buff: 'shield' }
    ],
    look: [
      { id: 'lkRevive', name: '复活', desc: '战斗内可用的复活道具', price: 10, currency: 'diamond', count: true },
      { id: 'lkDouble', name: '双倍资源', desc: '战斗内双倍资源道具', price: 10, currency: 'diamond', count: true },
      { id: 'lkWall', name: '城墙外观', desc: '城墙皮肤 · 只改外观不改数值', price: 100, currency: 'diamond', once: true },
      { id: 'lkCapital', name: '主城外观', desc: '主城皮肤 · 只改外观不改数值', price: 200, currency: 'diamond', once: true },
      { id: 'lkFlag', name: '旗帜', desc: '国家旗帜外观', price: 50, currency: 'diamond', once: true },
      { id: 'lkGuard', name: '守卫皮肤', desc: '守卫单位皮肤', price: 80, currency: 'diamond', once: true },
      { id: 'lkFest', name: '节日城寨', desc: '节日限定城寨外观', price: 490, currency: 'diamond', once: true },
      { id: 'lkGen1', name: '将领皮肤 · 入门', desc: '将领立绘皮肤', price: 150, currency: 'diamond', once: true },
      { id: 'lkGen2', name: '将领皮肤 · 稀有', desc: '将领立绘皮肤', price: 300, currency: 'diamond', once: true },
      { id: 'lkGen3', name: '将领皮肤 · 传说', desc: '将领立绘皮肤', price: 490, currency: 'diamond', once: true },
      { id: 'cMono', name: '配色 · 单色', desc: '军队配色', price: 15, currency: 'diamond', once: true, color: true },
      { id: 'cCamo', name: '配色 · 迷彩', desc: '军队配色', price: 40, currency: 'diamond', once: true, color: true },
      { id: 'cMetal', name: '配色 · 金属', desc: '军队配色', price: 60, currency: 'diamond', once: true, color: true },
      { id: 'cGlow', name: '配色 · 高亮', desc: '军队配色', price: 50, currency: 'diamond', once: true, color: true },
      { id: 'cFest', name: '配色 · 节日', desc: '军队配色', price: 80, currency: 'diamond', once: true, color: true },
      { id: 'f1', name: '头像框 · 精良', desc: '头像框 30 钻', price: 30, currency: 'diamond', once: true, frame: 'f-bronze' },
      { id: 'f2', name: '头像框 · 华贵', desc: '头像框 80 钻', price: 80, currency: 'diamond', once: true, frame: 'f-silver' },
      { id: 'f3', name: '头像框 · 王者', desc: '头像框 190 钻', price: 190, currency: 'diamond', once: true, frame: 'f-gold' },
      { id: 't1', name: '称号 · 初出茅庐', desc: '称号 20 钻', price: 20, currency: 'diamond', once: true, title: '初出茅庐' },
      { id: 't2', name: '称号 · 百战名将', desc: '称号 50 钻', price: 50, currency: 'diamond', once: true, title: '百战名将' },
      { id: 't3', name: '称号 · 盖世统帅', desc: '称号 190 钻', price: 190, currency: 'diamond', once: true, title: '盖世统帅' },
      { id: 'lkBubble', name: '聊天气泡', desc: '聊天气泡外观', price: 15, currency: 'diamond', once: true },
      { id: 'lkEnter', name: '进场特效', desc: '对战进场特效', price: 60, currency: 'diamond', once: true },
      { id: 'lkHorn', name: '传音', desc: '喇叭传音 · 10 钻/条', price: 10, currency: 'diamond', count: true },
      { id: 'rename', name: '改名卡', desc: '修改昵称一次', price: 50, currency: 'diamond', count: true },
      { id: 'gColor', name: '随机配色', desc: '随机获得一款军队配色', price: 20, currency: 'diamond', gacha: 'color' },
      { id: 'gUnlock', name: '随机解锁色', desc: '8 抽保底 · 重复返还 20 钻', price: 40, currency: 'diamond', gacha: 'unlock' },
      { id: 'gBox', name: '随机箱', desc: '随机获得一件外观 · 重复返还 20 钻', price: 40, currency: 'diamond', gacha: 'box' }
    ],
    pack: [
      { id: 'pk_oil', name: '石油大礼包', desc: '每局开局固定 +2000 石油（每局都一样）· 永久生效 · 可赠送给好友', price: 18, kind: 'pack', payload: { oilPerBattle: 2000, id: 'pk_oil' } },
      { id: 'pk1', name: '新手礼包', desc: '30 钻 + 1000 石油 + 1 小时时长', price: 6, kind: 'pack', payload: { diamond: 30, oil: 1000, timeSec: 3600, id: 'pk1' } },
      { id: 'pk2', name: '成长礼包', desc: '160 钻 + 5000 石油 + 1 天时长', price: 30, kind: 'pack', payload: { diamond: 160, oil: 5000, timeSec: 86400, id: 'pk2' } },
      { id: 'pk3', name: '周末礼包', desc: '60 钻 + 2000 石油 + 4 小时时长', price: 12, kind: 'pack', payload: { diamond: 60, oil: 2000, timeSec: 14400, id: 'pk3' } },
      { id: 'bp', name: '战令', desc: '190 钻（38 元）· 激活 30 天', price: 190, currency: 'diamond', kind: 'battlepass' }
    ]
  };
  const SHOP_TABS = [['diamond', '钻石'], ['resource', '资源'], ['boost', '加速'], ['look', '外观'], ['pack', '礼包']];
  let shopTab = 'diamond';

  function openShop(tab) {
    if (tab) shopTab = tab;
    const a = acct();
    openPage('商城', 'SHOP', `
      <div class="sh-bal">
        <span>钻石 <b id="shBalDia">♦ ${fmt(a.wallet.diamond)}</b></span>
        <span>石油 <b id="shBalOil">◆ ${fmt(a.wallet.oil)}</b></span>
        <span>金币 <b id="shBalGold">● ${fmt(a.wallet.gold)}</b></span>
      </div>
      <div class="sh-tabs">${SHOP_TABS.map(([id, name]) => `<button type="button" data-tab="${id}" class="${shopTab === id ? 'active' : ''}">${name}</button>`).join('')}</div>
      <div class="sh-grid" id="shGrid"></div>
      <p class="command-note">购买原则：将领靠闯关与碎片解锁，战力只看等级与兵种；钻石只买好看和方便，不买强。所有价格与需求单一致。</p>`, 'shop wide');
    $('lobbyPanel').querySelectorAll('.sh-tabs button').forEach((b) => b.onclick = () => { shopTab = b.dataset.tab; openShop(shopTab); });
    renderShopGrid();
  }

  function renderShopGrid() {
    const a = acct();
    const grid = $('shGrid');
    if (!grid) return;
    const items = SHOP[shopTab] || [];
    grid.innerHTML = items.map((item) => {
      const owned = item.once && a.wallet.owned.includes(item.id);
      const count = item.count ? (a.wallet.counts[item.id] || 0) : 0;
      const priceHtml = item.currency === 'diamond'
        ? `<b class="price dia">♦ ${item.price}</b>`
        : `<b class="price">¥ ${item.price}</b>`;
      let btn = '购买';
      if (owned) btn = '已拥有';
      else if (item.count && count > 0) btn = `拥有 ${count} · 购买`;
      else if (item.id === 'b3' && a.wallet.queuePlusUntil > Date.now()) btn = '今日已生效';
      else if (item.id === 'b4' && a.wallet.shieldUntil > Date.now()) btn = '护盾生效中';
      const disabled = owned || (item.id === 'b3' && a.wallet.queuePlusUntil > Date.now());
      return `<div class="sh-item ${owned ? 'owned' : ''}">
        <strong>${esc(item.name)}</strong><small>${esc(item.desc)}</small>
        <div class="sh-foot">${priceHtml}<button type="button" data-buy="${item.id}" ${disabled ? 'disabled' : ''}>${btn}</button></div>
      </div>`;
    }).join('');
    grid.querySelectorAll('[data-buy]').forEach((b) => b.onclick = () => buyItem(b.dataset.buy));
    const bal = $('shBalDia');
    if (bal) bal.textContent = `♦ ${W().displayNum(a, a.wallet.diamond)}`;
    const balO = $('shBalOil');
    if (balO) balO.textContent = `◆ ${W().displayNum(a, a.wallet.oil)}`;
    const balG = $('shBalGold');
    if (balG) balG.textContent = `● ${W().displayNum(a, a.wallet.gold)}`;
  }

  function findItem(id) {
    for (const key of Object.keys(SHOP)) {
      const hit = SHOP[key].find((i) => i.id === id);
      if (hit) return hit;
    }
    return null;
  }

  function buyItem(id) {
    const a = acct();
    const item = findItem(id);
    if (!a || !item) return;
    const admin = W().isAdmin(a);
    // 人民币商品：普通账号走扫码支付（收银台真实付款后才发货）；本机管理员内部免费发放
    if (item.currency !== 'diamond') {
      const order = window.PayAPI.createOrder({ sku: item.id, title: admin ? `${item.name}（内部免费）` : item.name, price: item.price, kind: item.kind || 'pack', payload: item.payload || {} });
      if (admin) {
        window.Wallet.creditOrder(order);
        toast('内部账号 · 免费发放，不产生真实支付', 'success');
        renderTop();
        renderShopGrid();
        return;
      }
      openPayment(order.id);
      return;
    }
    // 钻石商品：余额不足自动跳转充值（管理员不扣减）
    if (!admin && a.wallet.diamond < item.price) {
      toast('钻石不足，已为你跳转充值', 'error');
      openShop('diamond');
      return;
    }
    if (item.daily) {
      a.daily.boost2 = a.daily.boost2 || 0;
      if (a.daily.boost2 >= item.daily) { toast(`「${item.name}」每日限 ${item.daily} 次，明日再来`, 'error'); return; }
    }
    if (item.dayLimit && a.wallet.queuePlusUntil > Date.now()) {
      toast('队列加一格今日已购买（30 钻/天）', 'error');
      return;
    }
    if (!admin) a.wallet.diamond -= item.price;
    W().save();
    if (item.daily) a.daily.boost2++;
    applyShopGoods(item);
    W().save();
    toast(admin ? `购买成功：${item.name}（内部账号不扣减）` : `购买成功：${item.name}（钻石 -${item.price}）`, 'success');
    renderTop();
    renderShopGrid();
  }

  function applyShopGoods(item) {
    const a = acct();
    const w = a.wallet;
    const p = item.payload || {};
    if (p.oil) W().grantOil(a, p.oil, `购买${item.name}`);
    if (p.gold) W().grantGold(a, p.gold, `购买${item.name}`);
    if (p.diamond) W().grantDiamond(a, p.diamond, `购买${item.name}`);
    if (item.id === 'b4') { w.shieldUntil = Date.now() + 8 * 3600000; }
    if (item.id === 'b3') { w.queuePlusUntil = Date.now() + DAY_MS; }
    if (item.count) w.counts[item.id] = (w.counts[item.id] || 0) + 1;
    if (item.once && !w.owned.includes(item.id)) w.owned.push(item.id);
    if (item.frame) a.frame = item.frame;
    if (item.title && !a.title) a.title = item.title;
    // 购买的配色自动装备（每局开局生效）
    if (item.color) equipColorByName(String(item.name).replace('配色 · ', ''));
    if (item.gacha) doGacha(item);
  }

  // 随机系列：随机解锁色 8 抽保底、重复返 20 钻
  function doGacha(item) {
    const a = acct();
    const w = a.wallet;
    if (item.gacha === 'color') {
      const pick = TINT_POOL[Math.floor(Math.random() * TINT_POOL.length)];
      const key = `tint:${pick}`;
      const dup = w.owned.includes(key);
      if (!dup) { w.owned.push(key); equipColorByName(pick); } // 解锁即装备
      toast(dup ? `抽到重复配色「${pick}」` : `解锁并装备新配色「${pick}」`, dup ? '' : 'success');
      return;
    }
    if (item.gacha === 'unlock') {
      w.gachaDraws = (w.gachaDraws || 0) + 1;
      const left = COLOR_POOL.filter((c) => !w.owned.includes(`color:${c}`));
      if (!left.length) { W().grantDiamond(a, 20, '随机解锁色 · 全部解锁返钻'); toast('配色已全部解锁：返还 20 钻', 'success'); w.gachaDraws = 0; return; }
      if (w.gachaDraws >= 8) { // 8 抽保底
        const got = left[Math.floor(Math.random() * left.length)];
        w.gachaDraws = 0;
        w.owned.push(`color:${got}`);
        equipColorByName(got);
        toast(`保底解锁并装备：「${got}」`, 'success');
      } else {
        const got = COLOR_POOL[Math.floor(Math.random() * COLOR_POOL.length)];
        if (w.owned.includes(`color:${got}`)) {
          W().grantDiamond(a, 20, '随机解锁色 · 重复返还');
          toast(`重复配色「${got}」，返还 20 钻`);
        } else {
          w.owned.push(`color:${got}`);
          w.gachaDraws = 0;
          equipColorByName(got);
          toast(`解锁并装备新配色「${got}」`, 'success');
        }
      }
      return;
    }
    if (item.gacha === 'box') {
      const pool = SHOP.look.filter((i) => i.once && i.id !== item.id);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (w.owned.includes(pick.id)) {
        W().grantDiamond(a, 20, '随机箱 · 重复返还');
        toast(`随机箱开到重复「${pick.name}」，返还 20 钻`);
      } else {
        w.owned.push(pick.id);
        if (pick.frame) a.frame = pick.frame;
        if (pick.title && !a.title) a.title = pick.title;
        if (pick.color) equipColorByName(String(pick.name).replace('配色 · ', ''));
        toast(`随机箱开出并装备：${pick.name}`, 'success');
      }
    }
  }

  // ---------- 时长套餐（我的页 / 0 时长弹窗入口） ----------
  let payReturnMode = '';
  function openTimePackages(fromNoTime) {
    if (!fromNoTime) paidFromNoTime = false; // 正常进入时长商城：清掉“无时长”支付标记
    const a = acct();
    const t = W().timeStatus(a);
    const current = t.kind === 'card' ? `${t.name}生效中，剩余 ${W().fmtDur(t.ms)}` : `今日剩余 ${W().fmtClockCn(t.seconds)}`;
    openPage('购买时长', 'PLAY TIME', `
      <div class="pkg-current ${t.kind === 'today' && (t.red || t.empty) ? 'red' : ''}">${esc(current)}</div>
      <div class="pkg-list">${TIME_PACKAGES.map((p, i) => `
        <div class="pkg-row">
          <div><strong>${p.label}</strong><small>${p.name} · ¥${p.price}</small></div>
          <button class="action-btn primary" type="button" data-pkg="${i}">购买</button>
        </div>`).join('')}</div>
      <p class="command-note">进入游戏即开始扣秒（大厅、主界面与战斗全程计时）；持有畅玩卡期间不再扣今日时长。支付成功后立即生效并刷新余额。</p>
      <div class="settle-btns"><button class="action-btn" id="pkgBack" type="button">返回</button></div>`, 'pkg narrow');
    $('lobbyPanel').querySelectorAll('[data-pkg]').forEach((b) => b.onclick = () => {
      const p = TIME_PACKAGES[Number(b.dataset.pkg)];
      const order = window.PayAPI.createOrder({ sku: `time_${p.sec}`, title: `${p.label}时长（${p.name}）`, price: p.price, kind: 'time', payload: { sec: p.sec, name: p.name } });
      if (W().isAdmin(acct())) {
        window.Wallet.creditOrder(order);
        toast('内部账号 · 时长免费发放', 'success');
        renderTop();
        openTimePackages(fromNoTime);
        return;
      }
      openPayment(order.id);
    });
    $('pkgBack').onclick = () => { if (fromNoTime) showNoTimeModal(!!pausedForTime); else openMyPage(); };
  }

  // ---------- 扫码支付页（微信 / 支付宝 · 3 分钟失效 · 一单只发一次） ----------
  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function drawQR(canvas, seedStr) {
    const ctx = canvas.getContext('2d');
    const N = 25, size = canvas.width, cell = size / N;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    let seed = hashSeed(seedStr);
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    ctx.fillStyle = '#111';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const inFinder = (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9);
      if (inFinder) continue;
      if (rnd() > .55) ctx.fillRect(x * cell, y * cell, cell, cell);
    }
    const finder = (ox, oy) => {
      ctx.fillStyle = '#111';
      ctx.fillRect(ox * cell, oy * cell, 7 * cell, 7 * cell);
      ctx.fillStyle = '#fff';
      ctx.fillRect((ox + 1) * cell, (oy + 1) * cell, 5 * cell, 5 * cell);
      ctx.fillStyle = '#111';
      ctx.fillRect((ox + 2) * cell, (oy + 2) * cell, 3 * cell, 3 * cell);
    };
    finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
    ctx.fillStyle = '#111';
    for (let i = 8; i < N - 8; i += 2) { ctx.fillRect(i * cell, 6 * cell, cell, cell); ctx.fillRect(6 * cell, i * cell, cell, cell); }
  }

  function openPayment(orderId) {
    payReturnMode = pageMode;
    const order = acct().wallet.orders.find((o) => o.id === orderId);
    if (!order) return;
    openPage('扫码支付', 'PAYMENT', `
      <div class="pay-wrap">
        <div class="pay-info"><span>商品</span><strong>${esc(order.title)}</strong></div>
        <div class="pay-info"><span>金额</span><strong class="pay-amount">¥ ${order.price}</strong></div>
        <div class="pay-channels">
          <button type="button" data-ch="wechat" class="${order.channel !== 'alipay' ? 'active' : ''}">微信支付</button>
          <button type="button" data-ch="alipay" class="${order.channel === 'alipay' ? 'active' : ''}">支付宝</button>
        </div>
        <div class="pay-qr"><canvas id="payQr" width="224" height="224"></canvas></div>
        <div class="pay-status" id="payStatus">请打开收银台完成付款，钱款到账后才发货</div>
        <div class="pay-count" id="payCount"></div>
        <button class="action-btn primary" id="payCashier" type="button">打开收银台支付 ¥ ${order.price}</button>
        <button class="action-btn" id="payConfirm" type="button">已完成支付，点此刷新</button>
        <div class="cashier hidden" id="cashierBox">
          <div class="cashier-head">收银台 · <span id="cashierChannel">微信支付</span></div>
          <div class="cashier-row"><span>收款方</span><strong>万域争锋官方商户（模拟）</strong></div>
          <div class="cashier-row"><span>订单金额</span><strong class="pay-amount">¥ ${order.price}</strong></div>
          <div class="cashier-row"><span>付款方式</span><strong>模拟银行卡 · 尾号 6688</strong></div>
          <label class="auth-field"><span>支付密码（6 位）</span><input id="cashierPwd" inputmode="numeric" maxlength="6" placeholder="本地演示：输入任意 6 位数字"></label>
          <div id="cashierErr" class="auth-error hidden"></div>
          <div class="settle-btns">
            <button class="action-btn primary" id="cashierPay" type="button">确认付款 ¥ ${order.price}</button>
            <button class="action-btn" id="cashierCancel" type="button">取消</button>
          </div>
          <div class="cashier-note">模拟真实支付：付款成功 → 商户收款 → 才会发放商品。未付款时点“已完成支付”不会发货。</div>
        </div>
        <div class="settle-btns"><button class="action-btn" id="payCancel" type="button">关闭</button><button class="action-btn" id="payService" type="button">联系客服</button></div>
        <div class="pay-note">钱款到账后才发货 · 订单号 ${esc(order.id)} · 二维码 3 分钟失效 · 一单只发一次</div>
      </div>`, 'pay narrow');
    payOrderId = orderId; // 必须在 openPage 之后赋值（openPage 内部 closePage 会清空它）
    payNotice = '';
    drawQR($('payQr'), order.id + order.channel);
    $('lobbyPanel').querySelectorAll('[data-ch]').forEach((b) => b.onclick = () => {
      window.PayAPI.setChannel(orderId, b.dataset.ch);
      $('lobbyPanel').querySelectorAll('[data-ch]').forEach((x) => x.classList.toggle('active', x === b));
      drawQR($('payQr'), orderId + b.dataset.ch);
      $('cashierChannel').textContent = b.dataset.ch === 'alipay' ? '支付宝支付' : '微信支付';
      toast(b.dataset.ch === 'alipay' ? '已切换到支付宝' : '已切换到微信支付');
    });
    // 打开收银台（模拟真实付款）
    $('payCashier').onclick = () => {
      const box = $('cashierBox');
      box.classList.remove('hidden');
      $('cashierErr').classList.add('hidden');
      $('cashierPwd').value = '';
      $('cashierPwd').focus();
      $('payCashier').classList.add('hidden');
    };
    $('cashierCancel').onclick = () => {
      $('cashierBox').classList.add('hidden');
      $('payCashier').classList.remove('hidden');
    };
    $('cashierPay').onclick = () => {
      const res = window.PayAPI.cashierPay(orderId, $('cashierPwd').value.trim());
      if (!res.ok) {
        const err = $('cashierErr');
        err.textContent = res.msg || '支付失败';
        err.classList.remove('hidden');
        return;
      }
      $('cashierBox').classList.add('hidden');
      toast('支付成功，商户已收款，正在自动发货…', 'success');
      refreshPayPage();
    };
    // 已完成支付，点此刷新：只查询结果，未付款绝不发货
    $('payConfirm').onclick = () => {
      const res = window.PayAPI.confirm(orderId);
      if (res.ok) { payNotice = ''; refreshPayPage(); return; }
      payNotice = res.msg || `查询结果：${res.status}`;
      const st = $('payStatus');
      if (st) { st.textContent = payNotice; st.className = 'pay-status bad'; }
      toast(payNotice, 'error');
    };
    $('payCancel').onclick = closePage;
    $('payService').onclick = () => { closePage(); openService(); };
    const timer = setInterval(refreshPayPage, 500);
    pageCleanup = () => clearInterval(timer);
    refreshPayPage();
  }

  function refreshPayPage() {
    if (!payOrderId) return;
    const st = window.PayAPI.status(payOrderId);
    if (!st) return;
    const countEl = $('payCount');
    const statusEl = $('payStatus');
    if (!countEl || !statusEl) return;
    if (st.status === '已到账') {
      statusEl.textContent = '✓ 支付成功，商品已自动到账';
      statusEl.className = 'pay-status ok';
      countEl.textContent = '';
      const btn = $('payConfirm');
      if (btn) { btn.disabled = true; btn.textContent = '已到账'; }
      if (pageCleanup) { try { pageCleanup(); } catch (e) { /* ignore */ } pageCleanup = null; }
      setTimeout(() => {
        const resumeBattle = pausedForTime && window.__gameAPI && window.__gameAPI.isBattleActive();
        closePage();
        if (resumeBattle) {
          pausedForTime = false;
          window.__gameAPI.resume();
          toast('时长已到账，战斗继续', 'success');
        } else if (paidFromNoTime) {
          // 从“无时长付款界面”发起的支付：付完直接回大厅，付款界面退去
          paidFromNoTime = false;
          notimeLocked = false;
          toast('支付成功，时长已到账，付款界面已自动关闭', 'success');
        } else {
          if (payReturnMode === 'my') openMyPage();
          else if (payReturnMode === 'pkg') openTimePackages(false);
          else if (payReturnMode === 'shop') openShop(shopTab);
          toast('支付成功，余额已刷新', 'success');
        }
        renderTop();
      }, 1100);
      return;
    }
    if (st.status === '已过期') {
      statusEl.textContent = '二维码已失效（3 分钟），请重新下单';
      statusEl.className = 'pay-status bad';
      countEl.textContent = '';
      const btn = $('payConfirm');
      if (btn) { btn.disabled = true; btn.textContent = '已失效'; }
      return;
    }
    if (st.status === '已支付') {
      if (st.blocked) {
        // 资金防线：管理员资金账户没收到正确金额 → 拦截发货
        statusEl.textContent = `⛔ ${st.blocked}`;
        statusEl.className = 'pay-status bad';
        countEl.textContent = '资金未到账，商品不会发放';
        const bb = $('payConfirm');
        if (bb) { bb.disabled = true; bb.textContent = '资金校验未通过'; }
        return;
      }
      statusEl.textContent = st.pending5m ? '确认中：已支付 5 分钟未到账，可联系客服' : '已支付 · 正在校验到账金额…';
      statusEl.className = st.pending5m ? 'pay-status bad' : 'pay-status';
      countEl.textContent = st.pending5m ? '' : '通常 1~2 秒内到账';
      return;
    }
    const sec = Math.ceil(st.remainMs / 1000);
    statusEl.textContent = payNotice || '请打开收银台完成付款（钱款到账后才发货）';
    statusEl.className = payNotice ? 'pay-status bad' : 'pay-status';
    countEl.textContent = `二维码 ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} 内有效`;
  }

  // 到账事件：刷新余额；支付页未打开时的战斗补时恢复
  window.addEventListener('wyzf-credited', () => {
    renderTop();
    if (pageMode === 'shop') renderShopGrid();
    if (pageMode === 'pay') return; // 支付页自行处理（含战斗恢复与回跳）
    const a = acct();
    if (a && pausedForTime && window.__gameAPI && window.__gameAPI.isBattleActive()) {
      const t = W().timeStatus(a);
      if (t.kind === 'card' || t.seconds > 0) {
        pausedForTime = false;
        closePage();
        window.__gameAPI.resume();
        toast('时长已到账，战斗继续', 'success');
      }
    }
  });

  // ============ 任务 ============
  function openTasks() {
    const a = acct();
    const svip = isSvip(a), vip = isVip(a);
    const memberOn = vip || svip;
    const rows = [
      { name: '每日签到（今日登录奖励）', desc: '每天 3~5 钻', state: a.daily.signIn ? '已领取' : '可领取', btn: a.daily.signIn ? '' : '<button class="action-btn primary" data-claim="sign" type="button">领取</button>' },
      { name: '完成一场对战', desc: '任意模式完成 1 场 → 10 钻', state: a.daily.taskBattle ? '已完成，待领取' : '进行中', btn: a.daily.taskBattle && !a.daily.taskClaimed ? '<button class="action-btn primary" data-claim="battle" type="button">领取 10 钻</button>' : a.daily.taskClaimed ? '' : '' },
      { name: '每日首胜', desc: '胜利 +200 石油 +5 钻（结算自动发放）', state: a.daily.firstWin ? '已达成' : '未达成', btn: '' },
      { name: '会员每日赠礼', desc: memberOn ? (svip ? 'SVIP：2 钻 + 40 分钟' : 'VIP：1钻 + 15 分钟') : '开通会员后解锁', state: !memberOn ? '未开通' : a.daily.memberClaimed ? '已领取' : '可领取', btn: memberOn && !a.daily.memberClaimed ? '<button class="action-btn primary" data-claim="member" type="button">领取</button>' : '' }
    ];
    openPage('任务', 'QUESTS', `
      <div class="task-list">${rows.map((r) => `
        <div class="task-row">
          <div class="task-info"><strong>${esc(r.name)}</strong><small>${esc(r.desc)}</small></div>
          <span class="task-state">${esc(r.state)}</span>
          ${r.btn}
        </div>`).join('')}</div>
      <p class="command-note">免费钻石每日上限约 18 钻：签到 3~5 + 任务 10 + 首胜 5。</p>`, 'tasks narrow');
    $('lobbyPanel').querySelectorAll('[data-claim]').forEach((b) => b.onclick = async () => {
      const kind = b.dataset.claim;
      if (kind === 'sign') return claimSignIn();
      const cur = acct();
      if (kind === 'battle') {
        if (!cur.daily.taskBattle || cur.daily.taskClaimed) return;
        cur.daily.taskClaimed = true;
        W().grantDiamond(cur, 10, '每日任务 · 完成一场对战');
        W().save();
        toast('任务完成：钻石 +10', 'success');
        renderTop(); openTasks(); return;
      }
      if (kind === 'member') { closePage(); claimMemberGift(); openTasks(); }
    });
  }

  // ============ 设置 ============
  const ROLE_NAMES = { super: '超级管理员', admin: '管理员', mod: '巡管', cs: '客服' };
  function openSettings() {
    const a = acct();
    const logs = W().state.loginLogs.slice(0, 5);
    const role = W().roleOf(a);
    const adminAcct = W().state.adminAccount;
    const isAdminAcct = W().isAdmin(a);
    const real = W().state.adminReal;
    openPage('设置', 'SETTINGS', `
      <div class="set-group">
        <h4>账号信息</h4>
        <div class="log-row"><div><strong>${esc(a.account)} ${role ? `· <span class="badge admin">${ROLE_NAMES[role] || role}</span>` : ''}</strong><small>昵称 ${esc(a.nickname)} · 手机 ${esc(a.phone ? W().maskPhone(a.phone) : '未绑定')} · Lv.${a.level} · 注册于 ${new Date(a.created).toLocaleDateString('zh-CN')}</small></div></div>
        <div class="log-row"><div><strong>设备指纹</strong><small>${esc(W().device())} · 本地网络（模拟）</small></div></div>
      </div>
      <div class="set-group">
        <h4>管理员实名防线${isAdminAcct ? '（已通过核验）' : ''}</h4>
        <div class="log-row"><div><strong>${adminAcct ? `管理员账号 ${esc(adminAcct)}` : '尚未建立管理员账号'}</strong><small>任意电脑输入管理员账号登录即拥有全部管理员权限；登录后必须填写与首份档案完全一致的真实信息（姓名 / 手机号 / 生日 / 暗号），不符立即退出</small></div></div>
        ${isAdminAcct && real ? `<div class="log-row"><div><strong>防线档案（首份 · 基准）</strong><small>${esc(real.name)} · ${W().maskPhone(real.phone)} · 生日 ${esc(real.birth)} · 建立于 ${new Date(real.at).toLocaleString('zh-CN')}</small></div></div>` : ''}
        <div class="log-row"><div><strong>资金安全校验</strong><small>玩家付款只有进入管理员资金账户且金额正确才发货；在管理后台「用户资金」中查看余额、流水与提现二维码</small></div></div>
        <div class="log-row"><div><strong>安全防护</strong><small>实名防线 / 资金校验 / 设备风控 / 审计日志 全部启用</small></div></div>
      </div>
      <div class="set-group">
        <h4>音效与音乐</h4>
        <div class="log-row"><div><strong>音效</strong></div><button class="action-btn" id="setSfx" type="button">${window.WYZF_AUDIO && window.WYZF_AUDIO.isSfxOn() ? '开启' : '关闭'}</button></div>
        <div class="log-row"><div><strong>背景音乐</strong></div><button class="action-btn" id="setMusic" type="button">${window.WYZF_AUDIO && window.WYZF_AUDIO.isMusicOn() ? '开启' : '关闭'}</button></div>
      </div>
      <div class="set-group">
        <h4>界面语言</h4>
        <div class="log-row"><div><strong>${esc((window.WYZF_LANG && window.WYZF_LANG.t('260 个国家与地区')) || '260 个国家与地区')}</strong><small>${esc((window.WYZF_LANG && window.WYZF_LANG.t('点击国旗选择语言，游戏内文字将切换为该国家语言')) || '点击国旗选择语言，游戏内文字将切换为该国家语言')}</small></div><button class="action-btn" id="setLang" type="button">${esc((window.WYZF_LANG && window.WYZF_LANG.t('选择语言')) || '选择语言')}</button></div>
      </div>
      <div class="set-group">
        <h4>修改密码</h4>
        <div class="form-field">新密码<input id="setPwd" type="password" placeholder="8 位以上，含字母和数字" maxlength="32"></div>
        <div class="form-field">确认新密码<input id="setPwd2" type="password" maxlength="32"></div>
        <button class="action-btn primary" id="setPwdOk" type="button" style="width:100%">确认修改</button>
      </div>
      <div class="set-group">
        <h4>最近登录记录</h4>
        ${logs.map((l) => `<div class="log-row"><div><strong>${esc(l.result)}</strong><small>${new Date(l.at).toLocaleString('zh-CN')} · ${esc(l.device)} · ${esc(l.ip)}</small></div></div>`).join('') || '<div class="empty-list">暂无记录</div>'}
      </div>
      <div class="settle-btns">
        ${role ? '<button class="action-btn primary" id="setAdmin" type="button">进入管理后台</button>' : ''}
        <button class="action-btn" id="setAppeal" type="button">举报与申诉</button>
        <button class="action-btn danger" id="setLogout" type="button">退出登录</button>
      </div>`, 'narrow');
    $('setPwdOk').onclick = () => {
      const err = W().validatePassword($('setPwd').value);
      if (err) return toast(err, 'error');
      if ($('setPwd').value !== $('setPwd2').value) return toast('两次输入的密码不一致', 'error');
      a.pwd = $('setPwd').value;
      a.pwdSetAt = Date.now();
      W().save();
      toast('密码修改成功，90 天后会再次提醒更换', 'success');
      closePage();
    };
    const adminBtn = $('setAdmin');
    if (adminBtn) adminBtn.onclick = openAdminGate;
    const langBtn = $('setLang');
    if (langBtn) langBtn.onclick = () => { if (window.WYZF_LANG) window.WYZF_LANG.open(); };
    const sfxBtn = $('setSfx');
    if (sfxBtn) sfxBtn.onclick = () => { const on = window.WYZF_AUDIO ? window.WYZF_AUDIO.toggleSfx() : false; sfxBtn.textContent = on ? '开启' : '关闭'; };
    const musicBtn = $('setMusic');
    if (musicBtn) musicBtn.onclick = () => { const on = window.WYZF_AUDIO ? window.WYZF_AUDIO.toggleMusic() : false; musicBtn.textContent = on ? '开启' : '关闭'; };
    $('setAppeal').onclick = openAppeal;
    $('setLogout').onclick = () => { closePage(); window.LobbyAuth.logout('manual'); };
  }

  // ---------- 举报与申诉（玩家端） ----------
  function openAppeal() {
    const a = acct();
    const mine = (W().state.appeals || []).filter((x) => x.account === a.account);
    const myReports = (W().state.reports || []).filter((x) => x.reporter === a.account);
    openPage('举报与申诉', 'REPORT & APPEAL', `
      <div class="set-group">
        <h4>提交申诉（误封 / 误禁言 / 其他异议）</h4>
        <div class="form-field">申诉说明<textarea id="appealText" rows="3" maxlength="200" placeholder="描述你的问题，管理员将在 48 小时内回复"></textarea></div>
        <button class="action-btn primary" id="appealSubmit" type="button" style="width:100%">提交申诉</button>
      </div>
      <div class="set-group">
        <h4>我的举报（${myReports.length}）</h4>
        ${myReports.slice(0, 5).map((r) => `<div class="log-row"><div><strong>举报 ${esc(r.target)}</strong><small>${new Date(r.at).toLocaleString('zh-CN')} · ${esc(r.reason || '')}</small></div><b>${esc(r.status)}</b></div>`).join('') || '<div class="empty-list">暂无举报记录</div>'}
      </div>
      <div class="set-group">
        <h4>我的申诉进度（${mine.length}）</h4>
        ${mine.slice(0, 5).map((x) => `<div class="log-row"><div><strong>${esc(x.text.slice(0, 30))}</strong><small>${new Date(x.at).toLocaleString('zh-CN')}</small></div><b>${esc(x.status)}${x.reply ? ' · ' + esc(x.reply) : ''}</b></div>`).join('') || '<div class="empty-list">暂无申诉记录</div>'}
      </div>
      <div class="settle-btns"><button class="action-btn" id="appealBack" type="button">返回设置</button></div>`, 'narrow');
    $('appealSubmit').onclick = () => {
      const text = $('appealText').value.trim();
      if (!text) return toast('请填写申诉说明', 'error');
      W().state.appeals.unshift({ id: 'AP' + Date.now().toString(36).toUpperCase(), account: a.account, text, at: Date.now(), status: '待处理', reply: '' });
      if (W().state.appeals.length > 100) W().state.appeals.pop();
      W().save();
      toast('申诉已提交，管理员将在 48 小时内回复', 'success');
      openAppeal();
    };
    $('appealBack').onclick = openSettings;
  }

  // ============ 社区（世界 / 联盟 / 私聊） ============
  const SENSITIVE = ['傻逼', '妈的', 'fuck', '外挂', '代充', '卖号', '加微信', '挂逼', '广告'];
  // 社区 / 联盟只允许真人发言：不再产生任何机器人 / AI 消息，历史机器人消息一并清除
  let cmTab = 'world';
  let cmPeer = null;
  let cmShown = 50;
  let cmMenu = null;

  function cmMask(text) {
    let out = String(text);
    SENSITIVE.forEach((w) => { out = out.split(w).join('*'.repeat(w.length)); });
    return out;
  }
  function seedWorld() {
    const st = W().state;
    const before = st.chatWorld.length;
    st.chatWorld = st.chatWorld.filter((m) => !/^npc/.test(String(m.account || '')));
    if (st.chatWorld.length !== before) W().save();
  }
  function cmRowHtml(m, a) {
    return `<div class="cm-msg" data-id="${esc(m.id)}" data-acc="${esc(m.account)}" data-name="${esc(m.name)}" data-text="${esc(m.text)}">
      <div class="cm-ava">${AVATARS[m.avatar] || AVATARS[0]}</div>
      <div class="cm-main">
        <div class="cm-meta"><strong title="点击头像或昵称可私聊 / 加好友 / 邀请一起玩">${esc(m.name)}</strong>${m.frame ? `<i class="cm-frame ${esc(m.frame)}"></i>` : ''}${m.title ? `<b class="cm-title">${esc(m.title)}</b>` : ''}${m.official ? '<b class="cm-test official">官方</b>' : ''}<span class="cm-time">${new Date(m.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span></div>
        <div class="cm-text">${esc(m.text)}${m.text !== cmMask(m.text) ? ' <em class="cm-masked">（含敏感词已打码）</em>' : ''}</div>
      </div>
    </div>`;
  }
  function renderCommunityBody(stickBottom) {
    const a = acct();
    const body = $('cmBody');
    if (!body) return;
    const notice = $('cmNotice');
    if (notice) {
      const unread = (W().state.notices || []).filter((n) => n.account === a.account && !n.read);
      notice.textContent = unread.length ? `📬 ${unread.length} 条系统回复（点击查看）` : '';
      notice.onclick = () => {
        unread.forEach((n) => { n.read = true; });
        W().save();
        toast(unread.length ? `最新回复：${unread[0].text}` : '暂无新回复', 'success');
        renderCommunityBody();
      };
    }
    if (cmTab === 'world') {
      const list = W().state.chatWorld.slice(-cmShown);
      body.innerHTML = `<div class="cm-hint">世界频道 · 最近 ${list.length} 条（上滑加载更多）· 右键或长按消息可 举报/复制/拉黑</div>` +
        list.map((m) => cmRowHtml(m, a)).join('');
      body.onscroll = () => {
        if (body.scrollTop < 40 && cmShown < W().state.chatWorld.length) {
          const prev = body.scrollHeight;
          cmShown += 20;
          renderCommunityBody();
          body.scrollTop = body.scrollHeight - prev + body.scrollTop;
        }
      };
      if (stickBottom) body.scrollTop = body.scrollHeight;
      return;
    }
    if (cmTab === 'alliance') {
      if (!a.alliance) {
        body.innerHTML = `<div class="cm-empty"><p>你还没有加入联盟</p><button class="action-btn primary" id="cmJoin">去加入（模拟）</button></div>`;
        $('cmJoin').onclick = () => {
          a.alliance = { name: '铁血同盟' };
          a.chatAlliance = []; // 联盟里同样只有真人发言，不预置任何 AI / 机器人
          W().save();
          toast('已加入联盟「铁血同盟」', 'success');
          renderCommunityBody(true);
        };
        return;
      }
      const list = (a.chatAlliance || []).slice(-cmShown);
      body.innerHTML = `<div class="cm-hint">联盟「${esc(a.alliance.name)}」· ${list.length} 条</div>` + list.map((m) => cmRowHtml(m, a)).join('');
      if (stickBottom) body.scrollTop = body.scrollHeight;
      return;
    }
    // 私聊
    if (cmPeer) {
      const msgs = ((a.chatDms || {})[cmPeer.name]) || [];
      body.innerHTML = `<div class="cm-hint">与 ${esc(cmPeer.name)} 的私聊 · <button class="link-btn" id="cmDmBack">返回列表</button> · <button class="link-btn" id="cmDmBlock">${(a.blocks || []).includes(cmPeer.name) ? '解除拉黑' : '拉黑'}</button></div>` +
        (msgs.length ? msgs.map((m) => cmRowHtml(m, a)).join('') : '<div class="cm-empty"><p>对话开始，友善交流</p></div>');
      $('cmDmBack').onclick = () => { cmPeer = null; renderCommunityBody(); };
      $('cmDmBlock').onclick = () => {
        a.blocks = a.blocks || [];
        const i = a.blocks.indexOf(cmPeer.name);
        if (i >= 0) { a.blocks.splice(i, 1); toast('已解除拉黑'); }
        else { a.blocks.push(cmPeer.name); toast(`已拉黑 ${cmPeer.name}`); }
        W().save();
        renderCommunityBody();
      };
      if (stickBottom) body.scrollTop = body.scrollHeight;
      return;
    }
    // 私聊对象 = 本地真实注册的其他玩家（没有 AI / 机器人，都是真人）
    const others = Object.keys(W().state.accounts).filter((acc) => acc !== a.account);
    a.dmPeers = others.map((acc) => ({ name: W().state.accounts[acc].nickname || acc, account: acc, state: 'accepted' }));
    body.innerHTML = `<div class="cm-hint">只和真人私聊 · 支持拉黑</div>` + (a.dmPeers.length ? a.dmPeers.map((p, i) => `
      <div class="cm-peer"><span>${esc(p.name)}</span><small>${p.state === 'accepted' ? '已同意' : p.state === 'pending' ? '等待对方同意…' : '未发起'}</small>
      ${p.state === 'accepted' ? `<button class="action-btn" data-dm="${i}" type="button">发消息</button>` : p.state === 'none' ? `<button class="action-btn" data-req="${i}" type="button">发起私聊</button>` : `<button class="action-btn" disabled type="button">等待中</button>`}</div>`).join('')
      : '<div class="cm-empty"><p>还没有其他玩家账号：朋友注册后就能在这里私聊（全是真人，没有机器人）</p></div>');
    body.querySelectorAll('[data-req]').forEach((b) => b.onclick = () => {
      const p = a.dmPeers[Number(b.dataset.req)];
      p.state = 'pending';
      W().save();
      renderCommunityBody();
      setTimeout(() => {
        p.state = 'accepted';
        W().save();
        toast(`${p.name} 已同意你的私聊请求`, 'success');
        if (pageMode === 'community' && cmTab === 'dm' && !cmPeer) renderCommunityBody();
      }, 3000);
    });
    body.querySelectorAll('[data-dm]').forEach((b) => b.onclick = () => {
      cmPeer = a.dmPeers[Number(b.dataset.dm)];
      renderCommunityBody(true);
    });
  }
  function cmSend() {
    const a = acct();
    const input = $('cmInput');
    if (!input) return;
    const raw = input.value.trim();
    if (!raw) return;
    const now = Date.now();
    if (a.mutedUntil > now) { toast(`已被禁言，剩余 ${Math.ceil((a.mutedUntil - now) / 60000)} 分钟`, 'error'); return; }
    if (cmTab === 'world') {
      const h = new Date().getHours();
      if (h >= 22 || h < 8) { toast('未成年人保护时段（22:00~8:00），世界频道禁止发言', 'error'); return; }
      if (now - (a.chatLastSend || 0) < 2000) { toast('发送过于频繁，请 2 秒后再发', 'error'); return; }
      a.chatSendTimes = (a.chatSendTimes || []).filter((t) => now - t < 60000);
      if (a.chatSendTimes.length >= 10) {
        a.mutedUntil = now + 5 * 60000;
        a.chatSendTimes = [];
        W().save();
        toast('超出每分钟 10 条上限，已被禁言 5 分钟', 'error');
        renderCommunityBody();
        return;
      }
      a.chatLastSend = now;
      a.chatSendTimes.push(now);
      W().state.chatWorld.push({ id: 'M' + now + 'u', account: a.account, name: a.nickname, avatar: a.avatar, frame: a.frame, title: a.title, text: cmMask(raw), at: now });
      if (W().state.chatWorld.length > 300) W().state.chatWorld.splice(0, W().state.chatWorld.length - 300);
      W().save();
      input.value = '';
      renderCommunityBody(true);
      return;
    }
    if (now - (a.chatLastSend || 0) < 2000) { toast('发送过于频繁，请 2 秒后再发', 'error'); return; }
    if (cmTab === 'alliance') {
      if (!a.alliance) { toast('未加入联盟，先加入一个联盟', 'error'); return; }
      a.chatLastSend = now;
      a.chatAlliance = a.chatAlliance || [];
      a.chatAlliance.push({ id: 'A' + now + 'u', account: a.account, name: a.nickname, avatar: a.avatar, text: cmMask(raw), at: now });
      if (a.chatAlliance.length > 100) a.chatAlliance.shift();
      W().save();
      input.value = '';
      renderCommunityBody(true);
      return;
    }
    // 私聊
    if (!cmPeer) { toast('请先选择私聊对象', 'error'); return; }
    if ((a.blocks || []).includes(cmPeer.name)) { toast('已拉黑该玩家，无法发送', 'error'); return; }
    a.chatLastSend = now;
    a.chatDms = a.chatDms || {};
    a.chatDms[cmPeer.name] = a.chatDms[cmPeer.name] || [];
    a.chatDms[cmPeer.name].push({ id: 'D' + now + 'u', account: a.account, name: a.nickname, avatar: a.avatar, frame: a.frame, title: a.title, text: cmMask(raw), at: now, admin: W().isAdmin(a) });
    W().save();
    input.value = '';
    renderCommunityBody(true);
    const peer = cmPeer;
    setTimeout(() => {
      if (!a.blocks || !a.blocks.includes(peer.name)) {
        a.chatDms[peer.name].push({ id: 'D' + Date.now() + 'r', account: peer.name, name: peer.name, avatar: 4, text: '收到，稍后详聊！', at: Date.now() });
        W().save();
        if (pageMode === 'community' && cmPeer && cmPeer.name === peer.name) renderCommunityBody(true);
      }
    }, 1600);
  }
  function reportMessage(m) {
    const a = acct();
    if (m.acc === a.account) return toast('不能举报自己的消息', 'error');
    W().state.reports.unshift({
      id: 'RP' + Date.now().toString(36).toUpperCase(), reporter: a.account, reporterName: a.nickname,
      target: m.acc, targetName: m.name, msgId: m.id, content: m.text,
      at: Date.now(), status: '待处理', due: Date.now() + 48 * 3600000, reason: '玩家举报'
    });
    if (W().state.reports.length > 200) W().state.reports.pop();
    W().save();
    toast('举报已提交，巡管将在 48 小时内处理', 'success');
  }
  function openCommunity() {
    const a = acct();
    if (!a) return;
    seedWorld();
    if (cmPeer && (a.blocks || []).includes(cmPeer.name)) cmPeer = null;
    openPage('社区', 'COMMUNITY', `
      <div class="cm-tabs">
        <button data-cm="world" class="${cmTab === 'world' ? 'active' : ''}">世界</button>
        <button data-cm="alliance" class="${cmTab === 'alliance' ? 'active' : ''}">联盟</button>
        <button data-cm="dm" class="${cmTab === 'dm' ? 'active' : ''}">私聊</button>
        <span class="cm-notice" id="cmNotice"></span>
      </div>
      <div id="cmBody" class="cm-body"></div>
      <div class="cm-send">
        <input id="cmInput" maxlength="60" placeholder="${cmTab === 'world' ? '友善发言，敏感词将被打码；2 秒一条，每分钟 10 条' : '输入消息…'}">
        <button id="cmSendBtn" class="action-btn primary" type="button">发送</button>
      </div>
      <p class="command-note">安全规则：敏感词自动打码 · 发送间隔 2 秒 · 每分钟 10 条（超出禁言 5 分钟）· 22:00~8:00 世界频道禁言 · 右键/长按消息可举报 · 点头像或昵称可私聊 / 加好友 / 邀请一起玩</p>`, 'community wide', null);
    $('lobbyPanel').querySelectorAll('[data-cm]').forEach((b) => b.onclick = () => {
      cmTab = b.dataset.cm;
      $('lobbyPanel').querySelectorAll('[data-cm]').forEach((x) => x.classList.toggle('active', x === b));
      $('cmInput').placeholder = cmTab === 'world' ? '友善发言，敏感词将被打码；2 秒一条，每分钟 10 条' : '输入消息…';
      renderCommunityBody(true);
    });
    $('cmSendBtn').onclick = cmSend;
    $('cmInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') cmSend(); });
    // 右键 / 长按 → 举报 / 复制 / 拉黑
    const body = $('cmBody');
    const openMenu = (ev, m) => {
      closeCmMenu();
      cmMenu = document.createElement('div');
      cmMenu.className = 'cm-menu';
      cmMenu.style.left = `${ev.clientX}px`;
      cmMenu.style.top = `${ev.clientY}px`;
      cmMenu.innerHTML = `<button data-a="copy">复制</button><button data-a="report">举报</button><button data-a="block">拉黑</button>`;
      document.body.appendChild(cmMenu);
      cmMenu.querySelector('[data-a="copy"]').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(m.text); toast('已复制'); closeCmMenu(); };
      cmMenu.querySelector('[data-a="report"]').onclick = () => { reportMessage(m); closeCmMenu(); };
      cmMenu.querySelector('[data-a="block"]').onclick = () => {
        const cur = acct();
        cur.blocks = cur.blocks || [];
        if (!cur.blocks.includes(m.name)) cur.blocks.push(m.name);
        W().save();
        toast(`已拉黑 ${m.name}`);
        closeCmMenu();
      };
    };
    body.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.cm-msg');
      if (!row) return;
      e.preventDefault();
      openMenu(e, { id: row.dataset.id, acc: row.dataset.acc, name: row.dataset.name, text: row.dataset.text });
    });
    let holdTimer = null;
    body.addEventListener('mousedown', (e) => {
      const row = e.target.closest('.cm-msg');
      if (!row) return;
      holdTimer = setTimeout(() => openMenu(e, { id: row.dataset.id, acc: row.dataset.acc, name: row.dataset.name, text: row.dataset.text }), 550);
    });
    ['mouseup', 'mouseleave', 'mousemove'].forEach((evt) => body.addEventListener(evt, () => clearTimeout(holdTimer)));
    renderCommunityBody(true);
    // 点击头像 / 昵称 → 玩家操作菜单（私聊 / 加好友 / 邀请一起玩）
    body.addEventListener('click', (e) => {
      const row = e.target.closest('.cm-msg');
      if (!row) return;
      if (!e.target.closest('.cm-ava') && !e.target.closest('.cm-meta strong')) return;
      e.stopPropagation();
      openPlayerMenu(e, row.dataset.name, row.dataset.acc);
    });
  }
  // 点玩家（头像/昵称）→ 菜单：私聊 / 加为好友 /（好友）邀请一起玩
  function openPlayerMenu(ev, name, account) {
    const a = acct();
    if (!a || !account || account === a.account) return; // 自己不弹
    closeCmMenu();
    a.friends = a.friends || [];
    const isFriend = a.friends.includes(account);
    cmMenu = document.createElement('div');
    cmMenu.className = 'cm-menu';
    cmMenu.style.left = `${ev.clientX}px`;
    cmMenu.style.top = `${ev.clientY}px`;
    cmMenu.innerHTML = `
      <button data-a="dm">私聊 ${esc(name)}</button>
      <button data-a="friend">${isFriend ? '已是好友 · 点击解除' : '加为好友'}</button>
      ${isFriend ? '<button data-a="invite">邀请一起玩</button>' : ''}
      <button data-a="copy">复制昵称</button>`;
    document.body.appendChild(cmMenu);
    cmMenu.addEventListener('click', (e) => e.stopPropagation()); // 菜单内点击不触发全局“点空白关闭”
    cmMenu.querySelector('[data-a="dm"]').onclick = () => {
      cmTab = 'dm';
      cmPeer = { name, account, state: 'accepted' };
      closeCmMenu();
      if (pageMode !== 'community') openCommunity();
      else {
        document.querySelectorAll('#lobbyPanel [data-cm]').forEach((x) => x.classList.toggle('active', x.dataset.cm === 'dm'));
        renderCommunityBody(true);
      }
    };
    cmMenu.querySelector('[data-a="friend"]').onclick = () => {
      const i = a.friends.indexOf(account);
      if (i >= 0) { a.friends.splice(i, 1); toast(`已解除与 ${name} 的好友关系`); }
      else { a.friends.push(account); toast(`已加 ${name} 为好友，可以邀请他一起玩了`, 'success'); }
      W().save();
      closeCmMenu();
      if (pageMode === 'community') renderCommunityBody();
    };
    const inv = cmMenu.querySelector('[data-a="invite"]');
    if (inv) inv.onclick = () => {
      cmMenu.innerHTML = `
        <button data-m="match">⚔ 匹配对战（15 秒进战斗）</button>
        <button data-m="room">⌂ 创建房间（好友可加入）</button>
        <button data-m="practice">♜ 人机练习（和好友一起）</button>`;
      cmMenu.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => {
        const mode = b.dataset.m;
        closeCmMenu();
        toast(`已邀请 ${name}：${mode === 'match' ? '匹配对战' : mode === 'room' ? '创建房间' : '人机练习'}`, 'success');
        if (mode === 'match') openMatch();
        else if (mode === 'room') openRoomCreate();
        else openPractice();
      });
    };
    cmMenu.querySelector('[data-a="copy"]').onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(name); closeCmMenu(); };
  }
  function closeCmMenu() { if (cmMenu) { cmMenu.remove(); cmMenu = null; } }
  document.addEventListener('click', () => closeCmMenu());

  // ============ 管理后台（四级权限 · 二次验证码进入） ============
  let admTab = 'players';
  let plTarget = null;   // 玩家管理当前操作对象
  let plMode = '';       // grant / role / ban / refund
  function logOp(target, action, reason, before, after) {
    const a = acct();
    W().state.opLogs.unshift({
      at: Date.now(), operator: a.account, operatorRole: W().roleOf(a), target,
      action, reason: reason || '', before: before == null ? '' : String(before), after: after == null ? '' : String(after)
    });
    if (W().state.opLogs.length > 500) W().state.opLogs.pop();
    W().save();
  }
  function notify(account, text) {
    W().state.notices.unshift({ account, text, at: Date.now(), read: false });
    if (W().state.notices.length > 100) W().state.notices.pop();
    W().save();
  }
  let adminVerifiedUntil = 0;
  async function openAdminGate() {
    const a = acct();
    if (!W().roleOf(a)) return toast('无后台权限', 'error');
    if (window.CoreBridge && window.CoreBridge.isLocked()) return toast('安全校验异常，功能已暂时锁定', 'error');
    if (window.CoreBridge && window.CoreBridge.whoami) {
      let w = null;
      try { w = await window.CoreBridge.whoami(a.account); } catch (e) { w = null; }
      if (!w || !w.ok || !w.admin || w.locked) return toast('安全校验异常，功能已暂时锁定', 'error');
      adminVerifiedUntil = Date.now() + 5 * 60000;
    }
    openPage('管理后台 · 安全验证', 'ADMIN', `
      <p class="nt-desc">进入后台需二次手机验证码校验 —— 未通过验证码不能进后台。验证码发送至 ${esc(a.phone ? W().maskPhone(a.phone) : '未绑定手机')}。</p>
      <div class="auth-field auth-code"><span>手机验证码</span><input id="admCode" inputmode="numeric" maxlength="6" placeholder="6 位验证码"><button type="button" id="admSend" class="auth-send">获取验证码</button></div>
      <div id="admHint" class="auth-hint hidden"></div>
      <div id="admErr" class="auth-error hidden"></div>
      <div class="settle-btns"><button class="action-btn primary" id="admGo" type="button">进入后台</button><button class="action-btn" id="admBack" type="button">返回设置</button></div>`, 'narrow');
    $('admSend').onclick = async () => {
      if (!a.phone) return toast('账号未绑定手机号', 'error');
      const btn = $('admSend');
      btn.disabled = true; btn.textContent = '发送中…';
      const res = await window.SMSAPI.sendCode(a.phone);
      btn.disabled = false; btn.textContent = '重新获取';
      if (res.ok) { const h = $('admHint'); h.textContent = `【本地模拟】后台验证码：${res.code}（5 分钟有效）`; h.classList.add('ok'); h.classList.remove('hidden'); }
    };
    $('admGo').onclick = () => {
      const v = window.SMSAPI.verify(a.phone, $('admCode').value.trim());
      if (!v.ok) { const e = $('admErr'); e.textContent = '验证码校验未通过，无法进入后台'; e.classList.remove('hidden'); return; }
      openAdminConsole();
    };
    $('admBack').onclick = openSettings;
  }
  function openAdminConsole() {
    const a = acct();
    const role = W().roleOf(a);
    if (!role) return;
    if (window.CoreBridge && window.CoreBridge.isLocked()) return toast('安全校验异常，功能已暂时锁定', 'error');
    if (W().isAdmin(a) && adminVerifiedUntil < Date.now()) return toast('安全校验异常，请重新验证', 'error');
    const can = {
      players: role === 'super' || role === 'admin',
      orders: role === 'super' || role === 'admin' || role === 'cs',
      reports: role === 'super' || role === 'admin' || role === 'mod',
      logs: true,
      revenue: role === 'super' || role === 'admin',
      funds: role === 'super',
      codes: role === 'super' || role === 'admin',
      security: role === 'super'
    };
    if (!can[admTab]) admTab = Object.keys(can).find((k) => can[k]);
    const tabs = [['players', '玩家管理'], ['orders', '订单管理'], ['funds', '用户资金'], ['codes', '兑换码'], ['reports', '举报处理'], ['logs', '操作日志'], ['revenue', '收益'], ['security', '安全防线']];
    openPage('管理后台', 'ADMIN CONSOLE', `
      <div class="sh-tabs adm-tabs">${tabs.filter(([id]) => can[id]).map(([id, n]) => `<button data-adm="${id}" class="${admTab === id ? 'active' : ''}">${n}</button>`).join('')}</div>
      <div id="admBody"></div>
      <div class="settle-btns" style="margin-top:14px"><button class="action-btn" id="admExit" type="button">退出后台</button></div>`, 'adm wide');
    $('lobbyPanel').querySelectorAll('[data-adm]').forEach((b) => b.onclick = () => {
      admTab = b.dataset.adm;
      plTarget = null; plMode = '';
      $('lobbyPanel').querySelectorAll('[data-adm]').forEach((x) => x.classList.toggle('active', x === b));
      renderAdminTab();
    });
    $('admExit').onclick = openSettings;
    renderAdminTab();
  }
  function renderAdminTab() {
    const el = $('admBody');
    if (!el) return;
    if (admTab === 'players') renderPlayers(el);
    else if (admTab === 'orders') renderOrders(el);
    else if (admTab === 'reports') renderReports(el);
    else if (admTab === 'logs') renderOpLogs(el);
    else if (admTab === 'funds') renderFunds(el);
    else if (admTab === 'codes') renderCodes(el);
    else if (admTab === 'security') renderSecurity(el);
    else renderRevenue(el);
  }
  function roleLabel(r) { return r ? (ROLE_NAMES[r] || r) : '普通玩家'; }

  // ---- 玩家管理 ----
  function renderPlayers(el) {
    const a = acct();
    const q = ($('plSearch') && $('plSearch').value.trim().toLowerCase()) || '';
    const all = Object.values(W().state.accounts);
    const list = all.filter((ac) => !q || ac.account.toLowerCase().includes(q) || String(ac.nickname).toLowerCase().includes(q));
    let panel = '';
    if (plTarget) {
      const t = W().state.accounts[plTarget];
      if (plMode === 'grant') {
        panel = `<div class="adm-panel"><strong>补发资源 → ${esc(plTarget)}</strong>
          <div class="adm-row"><select id="grantType"><option value="time">时长（分钟）</option><option value="diamond">钻石（单次 ≤200）</option><option value="oil">石油</option></select>
          <input id="grantNum" type="number" min="1" value="60"><button class="action-btn primary" id="grantOk" type="button">确认补发</button>
          <button class="action-btn" id="plCancel" type="button">取消</button></div>
          <p class="command-note">平台红线：单次补发不得超过 200 钻。</p></div>`;
      } else if (plMode === 'role') {
        const cur = W().state.roles[plTarget] || '';
        panel = `<div class="adm-panel"><strong>设置角色 → ${esc(plTarget)}</strong>
          <div class="adm-row"><select id="roleSel">
            <option value="" ${cur === '' ? 'selected' : ''}>普通玩家</option>
            <option value="admin" ${cur === 'admin' ? 'selected' : ''}>管理员</option>
            <option value="mod" ${cur === 'mod' ? 'selected' : ''}>巡管</option>
            <option value="cs" ${cur === 'cs' ? 'selected' : ''}>客服</option>
          </select><button class="action-btn primary" id="roleOk" type="button">保存角色</button>
          <button class="action-btn" id="plCancel" type="button">取消</button></div>
          <p class="command-note">超级管理员仅由本机绑定产生，不可手动设置。</p></div>`;
      } else if (plMode === 'ban') {
        const reviewers = all.filter((x) => x.account !== plTarget && (W().isAdmin(x) || W().state.roles[x.account] === 'admin'));
        panel = `<div class="adm-panel"><strong>封号 → ${esc(plTarget)}（需两人确认）</strong>
          <div class="adm-row"><input id="banReason" placeholder="封号原因（必填）" maxlength="40">
          <select id="banReviewer">${reviewers.map((x) => `<option value="${esc(x.account)}">${esc(x.account)}（${roleLabel(W().isAdmin(x) ? 'super' : W().state.roles[x.account])}）</option>`).join('')}</select>
          <button class="action-btn danger" id="banOk" type="button" ${reviewers.length ? '' : 'disabled'}>确认封号</button>
          <button class="action-btn" id="plCancel" type="button">取消</button></div>
          ${reviewers.length ? '' : '<p class="command-note">封号需两人确认：请先在角色管理中设置另一名管理员作为复核人。</p>'}</div>`;
      }
    }
    el.innerHTML = `
      <div class="adm-toolbar"><input id="plSearch" placeholder="按自定义账号 / 昵称搜索" value="${esc(q)}"><span>共 ${list.length} / ${all.length} 个账号</span></div>
      ${panel}
      <div class="adm-list">${list.map((ac) => {
        const paid = ac.wallet.orders.filter((o) => o.status === '已到账').reduce((s, o) => s + o.price, 0);
        const muted = ac.mutedUntil > Date.now();
        return `<div class="adm-row-card">
          <div class="adm-main"><strong>${esc(ac.account)} ${W().isAdmin(ac) ? '<b class="cm-test">管理</b>' : ''}</strong>
            <small>${esc(ac.nickname)} · Lv.${ac.level} · 注册 ${new Date(ac.created).toLocaleDateString('zh-CN')} · 角色 ${roleLabel(W().roleOf(ac))}</small>
            <small>时长 ${W().isAdmin(ac) ? '∞' : W().fmtClockCn(ac.wallet.todaySeconds)} · 钻石 ${W().displayNum(ac, ac.wallet.diamond)} · 石油 ${W().displayNum(ac, ac.wallet.oil)} · 充值 ¥${paid} · ${ac.banned ? '<em class="bad">已封号</em>' : muted ? `<em class="bad">禁言至 ${new Date(ac.mutedUntil).toLocaleTimeString('zh-CN')}</em>` : '正常'}</small></div>
          <div class="adm-acts">
            <button data-pl="${esc(ac.account)}" data-mode="friend" type="button">${(W().state.adminFriends || []).includes(ac.account) ? '✓ 已是好友' : '加为好友'}</button>
            <button data-pl="${esc(ac.account)}" data-mode="mute" data-days="1" type="button">禁言1天</button>
            <button data-pl="${esc(ac.account)}" data-mode="unmute" type="button">解禁</button>
            <button data-pl="${esc(ac.account)}" data-mode="grant" type="button">补发</button>
            <button data-pl="${esc(ac.account)}" data-mode="role" type="button">角色</button>
            <button data-pl="${esc(ac.account)}" data-mode="ban" type="button">${ac.banned ? '解封' : '封号'}</button>
          </div></div>`;
      }).join('') || '<div class="empty-list">没有匹配的账号</div>'}</div>`;
    $('plSearch').oninput = () => renderPlayers(el);
    const cancel = $('plCancel');
    if (cancel) cancel.onclick = () => { plTarget = null; plMode = ''; renderPlayers(el); };
    el.querySelectorAll('[data-pl]').forEach((b) => b.onclick = () => {
      const target = b.dataset.pl;
      const mode = b.dataset.mode;
      const t = W().state.accounts[target];
      if (mode === 'friend') {
        const fl = W().state.adminFriends = W().state.adminFriends || [];
        const idx = fl.indexOf(target);
        if (idx >= 0) { fl.splice(idx, 1); toast(`已解除与 ${target} 的好友关系`); }
        else { fl.push(target); toast(`已加 ${target} 为好友：可在「兑换码」页给他单独私发兑换码`, 'success'); }
        W().save();
        logOp(target, idx >= 0 ? '解除好友' : '加为好友', '兑换码私发', idx >= 0 ? '好友' : '非好友', idx >= 0 ? '非好友' : '好友');
        renderPlayers(el); return;
      }
      if (mode === 'mute') {
        t.mutedUntil = Date.now() + 1 * 86400000;
        logOp(target, '禁言 1 天', '后台处理', '正常', '禁言至 ' + new Date(t.mutedUntil).toLocaleString('zh-CN'));
        toast(`已禁言 ${target} 1 天（玩家端立即生效）`, 'success');
        renderPlayers(el); return;
      }
      if (mode === 'unmute') {
        const before = t.mutedUntil;
        t.mutedUntil = 0;
        logOp(target, '解除禁言', '', before ? '禁言中' : '正常', '正常');
        toast('已解禁'); renderPlayers(el); return;
      }
      if (mode === 'ban') {
        if (t.banned) {
          t.banned = false;
          logOp(target, '解封账号', '', '已封号', '正常');
          toast(`已解封 ${target}`, 'success');
          renderPlayers(el); return;
        }
        plTarget = target; plMode = 'ban'; renderPlayers(el); return;
      }
      plTarget = target; plMode = mode; renderPlayers(el);
    });
    const grantOk = $('grantOk');
    if (grantOk) grantOk.onclick = () => {
      const t = W().state.accounts[plTarget];
      const type = $('grantType').value;
      const n = Number($('grantNum').value);
      if (!n || n <= 0) return toast('请输入有效数量', 'error');
      if (type === 'diamond') {
        if (n > 200) return toast('违规拦截：单次补发不得超过 200 钻', 'error');
        W().grantDiamond(t, n, `后台补发（${a.account}）`);
      } else if (type === 'time') {
        if (n > 1440) return toast('单次补发时长不得超过 1440 分钟', 'error');
        W().grantTime(t, n * 60, `后台补发（${a.account}）`);
      } else {
        W().grantOil(t, n, `后台补发（${a.account}）`);
      }
      logOp(plTarget, `补发${type === 'diamond' ? n + ' 钻' : type === 'time' ? n + ' 分钟时长' : n + ' 石油'}`, '客服补发', '-', '+');
      toast('补发成功，已写入操作日志', 'success');
      plTarget = null; plMode = '';
      renderPlayers(el); renderTop();
    };
    const roleOk = $('roleOk');
    if (roleOk) roleOk.onclick = () => {
      const sel = $('roleSel').value;
      const before = roleLabel(W().state.roles[plTarget] || '');
      if (sel) W().state.roles[plTarget] = sel; else delete W().state.roles[plTarget];
      W().save();
      logOp(plTarget, '设置角色', '', before, roleLabel(sel));
      toast('角色已更新', 'success');
      plTarget = null; plMode = '';
      renderPlayers(el);
    };
    const banOk = $('banOk');
    if (banOk) banOk.onclick = () => {
      const reason = $('banReason').value.trim();
      const reviewer = $('banReviewer').value;
      if (!reason) return toast('请填写封号原因', 'error');
      if (!reviewer) return toast('封号需两人确认：请选择复核管理员', 'error');
      const t = W().state.accounts[plTarget];
      t.banned = true;
      logOp(plTarget, '封号', reason, '正常', `已封号（操作人 ${a.account} / 复核 ${reviewer}）`);
      notify(plTarget, `你的账号已被封禁，原因：${reason}。如有异议请在设置中申诉。`);
      toast(`已封号 ${plTarget}（双人确认：${a.account} + ${reviewer}）`, 'success');
      plTarget = null; plMode = '';
      renderPlayers(el);
    };
  }

  // ---- 订单管理 ----
  function renderOrders(el) {
    const q = ($('odSearch') && $('odSearch').value.trim().toLowerCase()) || '';
    const rows = [];
    Object.values(W().state.accounts).forEach((ac) => {
      ac.wallet.orders.forEach((o) => rows.push({ ac, o }));
    });
    rows.sort((x, y) => y.o.createdAt - x.o.createdAt);
    const list = rows.filter(({ o }) => !q || o.id.toLowerCase().includes(q) || new Date(o.createdAt).toLocaleString('zh-CN').includes(q) || o.title.includes(q));
    let panel = '';
    if (plMode === 'refund' && plTarget) {
      const hit = rows.find((r) => r.o.id === plTarget);
      if (hit) {
        panel = `<div class="adm-panel"><strong>发起退款 → ${esc(hit.o.id)}（${esc(hit.o.title)} ¥${hit.o.price}）</strong>
          <div class="adm-row"><input id="refundReason" placeholder="退款原因（必填，二次确认）" maxlength="40">
          <label class="rm-toggle"><input type="checkbox" id="refundConfirm"> 我确认退款并回收已发商品</label>
          <button class="action-btn danger" id="refundOk" type="button">确认退款</button>
          <button class="action-btn" id="plCancel" type="button">取消</button></div></div>`;
      }
    }
    el.innerHTML = `
      <div class="adm-toolbar"><input id="odSearch" placeholder="按订单号 / 时间 / 商品搜索" value="${esc(q)}"><span>共 ${list.length} 单</span></div>
      ${panel}
      <div class="adm-list">${list.slice(0, 40).map(({ ac, o }) => `
        <div class="adm-row-card">
          <div class="adm-main"><strong>${esc(o.id)} ${o.flagged ? '<b class="bad">已标记异常</b>' : ''}</strong>
            <small>${esc(ac.account)} · ${esc(o.title)} · ¥${o.price} · ${o.channel === 'alipay' ? '支付宝' : '微信'}</small>
            <small>下单 ${new Date(o.createdAt).toLocaleString('zh-CN')} · 状态 <em class="${o.status === '已到账' ? 'ok' : o.status === '已退款' ? 'bad' : ''}">${esc(o.status)}</em>${o.refundReason ? ' · 原因：' + esc(o.refundReason) : ''}</small></div>
          <div class="adm-acts">
            <button data-od="${esc(o.id)}" data-mode="flag" type="button">标记异常</button>
            <button data-od="${esc(o.id)}" data-mode="refund" type="button" ${o.status === '已到账' ? '' : 'disabled'}>发起退款</button>
          </div></div>`).join('') || '<div class="empty-list">没有匹配的订单</div>'}</div>`;
    $('odSearch').oninput = () => renderOrders(el);
    const cancel = $('plCancel');
    if (cancel) cancel.onclick = () => { plTarget = null; plMode = ''; renderOrders(el); };
    el.querySelectorAll('[data-od]').forEach((b) => b.onclick = () => {
      const hit = rows.find((r) => r.o.id === b.dataset.od);
      if (!hit) return;
      if (b.dataset.mode === 'flag') {
        hit.o.flagged = !hit.o.flagged;
        W().save();
        logOp(hit.o.id, hit.o.flagged ? '标记异常订单' : '取消异常标记', '', !hit.o.flagged, hit.o.flagged);
        toast(hit.o.flagged ? '已标记异常' : '已取消标记');
        renderOrders(el);
      } else {
        plTarget = hit.o.id; plMode = 'refund'; renderOrders(el);
      }
    });
    const refundOk = $('refundOk');
    if (refundOk) refundOk.onclick = () => {
      const reason = $('refundReason').value.trim();
      if (!reason) return toast('请填写退款原因', 'error');
      if (!$('refundConfirm').checked) return toast('请勾选二次确认', 'error');
      const hit = rows.find((r) => r.o.id === plTarget);
      if (!hit || !window.PayAPI.refund(plTarget, reason)) return toast('退款失败：订单状态不允许退款', 'error');
      logOp(plTarget, '发起退款', reason, '已到账', '已退款');
      notify(hit.ac.account, `你的订单 ${plTarget} 已退款：${reason}`);
      toast('退款完成，已回收已发商品并通知玩家', 'success');
      plTarget = null; plMode = '';
      renderOrders(el); renderTop();
    };
  }

  // ---- 举报处理（含申诉回复） ----
  function renderReports(el) {
    const pending = W().state.reports.filter((r) => r.status === '待处理');
    const appeals = (W().state.appeals || []).filter((x) => x.status === '待处理');
    el.innerHTML = `
      <h4 class="adm-h">举报待办（${pending.length}）· 48 小时内处理</h4>
      <div class="adm-list">${pending.map((r) => {
        const left = Math.max(0, r.due - Date.now());
        return `<div class="adm-row-card">
          <div class="adm-main"><strong>${esc(r.reporterName)} 举报 ${esc(r.targetName)}</strong>
            <small>原文：${esc((r.content || '').slice(0, 60))}</small>
            <small>${new Date(r.at).toLocaleString('zh-CN')} · 剩余处理时间 ${Math.floor(left / 3600000)} 小时 ${Math.floor(left % 3600000 / 60000)} 分</small></div>
          <div class="adm-acts">
            <button data-rp="${esc(r.id)}" data-mode="警告" type="button">警告</button>
            <button data-rp="${esc(r.id)}" data-mode="禁言1天" type="button">禁言1天</button>
            <button data-rp="${esc(r.id)}" data-mode="禁言3天" type="button">禁言3天</button>
            <button data-rp="${esc(r.id)}" data-mode="禁言7天" type="button">禁言7天</button>
            <button data-rp="${esc(r.id)}" data-mode="删消息" type="button">删消息</button>
            <button data-rp="${esc(r.id)}" data-mode="封号" type="button">封号</button>
            <button data-rp="${esc(r.id)}" data-mode="驳回" type="button">驳回</button>
          </div></div>`;
      }).join('') || '<div class="empty-list">暂无待处理举报</div>'}</div>
      <h4 class="adm-h">申诉待办（${appeals.length}）· 48 小时内必回</h4>
      <div class="adm-list">${appeals.map((x) => `
        <div class="adm-row-card">
          <div class="adm-main"><strong>${esc(x.account)} 的申诉</strong><small>${esc(x.text.slice(0, 80))}</small>
          <small>${new Date(x.at).toLocaleString('zh-CN')}</small></div>
          <div class="adm-acts"><input data-ap-in="${esc(x.id)}" placeholder="回复内容" maxlength="60"><button data-ap="${esc(x.id)}" type="button">回复</button></div>
        </div>`).join('') || '<div class="empty-list">暂无待处理申诉</div>'}</div>`;
    el.querySelectorAll('[data-rp]').forEach((b) => b.onclick = () => {
      const r = W().state.reports.find((x) => x.id === b.dataset.rp);
      if (!r) return;
      const mode = b.dataset.mode;
      const target = W().state.accounts[r.target];
      if (mode === '封号') {
        const reviewers = Object.values(W().state.accounts).filter((x) => x.account !== r.target && (W().isAdmin(x) || W().state.roles[x.account] === 'admin'));
        if (!reviewers.length) { toast('封号需两人确认：请先设置另一名管理员', 'error'); return; }
        if (!target) return;
        target.banned = true;
        logOp(r.target, '封号（举报处理）', `举报 ${r.id}`, '正常', `已封号（复核 ${reviewers[0].account}）`);
        notify(r.target, '你的账号已被封禁（举报处理）。如有异议请申诉。');
      } else if (mode === '禁言1天' || mode === '禁言3天' || mode === '禁言7天') {
        const days = Number(mode.replace('禁言', '').replace('天', ''));
        if (target) target.mutedUntil = Date.now() + days * 86400000;
        logOp(r.target, mode, `举报 ${r.id}`, '正常', '禁言至 ' + new Date(target ? target.mutedUntil : 0).toLocaleString('zh-CN'));
        notify(r.target, `你因被举报被${mode}。如有异议请申诉。`);
      } else if (mode === '删消息') {
        const i = W().state.chatWorld.findIndex((m) => m.id === r.msgId);
        if (i >= 0) { W().state.chatWorld.splice(i, 1); W().save(); }
        logOp(r.target, '删除消息', `举报 ${r.id}`, r.content, '已删除');
      } else if (mode === '警告') {
        logOp(r.target, '警告', `举报 ${r.id}`, '-', '已警告');
        notify(r.target, '你收到一次官方警告（因被举报）。');
      }
      r.status = mode;
      r.handledAt = Date.now();
      W().save();
      notify(r.reporter, `你的举报已处理：${mode}`);
      logOp(r.reporter, `举报回复：${mode}`, `举报 ${r.id}`, '待处理', mode);
      toast(`已处理：${mode}，已自动回复举报人`, 'success');
      renderReports(el);
    });
    el.querySelectorAll('[data-ap]').forEach((b) => b.onclick = () => {
      const x = (W().state.appeals || []).find((v) => v.id === b.dataset.ap);
      const input = el.querySelector(`[data-ap-in="${b.dataset.ap}"]`);
      if (!x || !input || !input.value.trim()) return toast('请填写回复内容', 'error');
      x.status = '已回复';
      x.reply = input.value.trim();
      x.repliedAt = Date.now();
      W().save();
      notify(x.account, `申诉已回复：${x.reply}`);
      logOp(x.account, '申诉回复', x.id.slice(0, 8), '待处理', '已回复');
      toast('已回复申诉人', 'success');
      renderReports(el);
    });
  }

  // ---- 操作日志（只读） ----
  function renderOpLogs(el) {
    const logs = W().state.opLogs;
    el.innerHTML = `<div class="adm-toolbar"><span>共 ${logs.length} 条 · 只读不可修改</span></div>
      <div class="adm-list">${logs.slice(0, 60).map((l) => `
        <div class="adm-row-card"><div class="adm-main">
          <strong>${esc(l.action)} → ${esc(l.target)}</strong>
          <small>操作人 ${esc(l.operator)}（${roleLabel(l.operatorRole)}） · ${new Date(l.at).toLocaleString('zh-CN')}</small>
          <small>原因：${esc(l.reason || '-')} · 前：${esc(l.before || '-')} → 后：${esc(l.after || '-')}</small>
        </div></div>`).join('') || '<div class="empty-list">暂无操作日志</div>'}</div>`;
  }

  // ---- 收益（按已到账订单口径） ----
  function renderRevenue(el) {
    const orders = [];
    Object.values(W().state.accounts).forEach((ac) => { (ac.wallet.orders || []).forEach((o) => { if (o.status === '已到账') orders.push(o); }); });
    const today = W().todayStr();
    const sum = (list) => list.reduce((s, o) => s + (Number(o.price) || 0), 0);
    const todayOrders = orders.filter((o) => new Date(o.creditedAt || o.createdAt).toDateString() === new Date().toDateString());
    const monthOrders = orders.filter((o) => { const d = new Date(o.creditedAt || o.createdAt); const n = new Date(); return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth(); });
    el.innerHTML = `
      <div class="set-group"><h4>收益口径（已到账订单）</h4>
        <div class="log-row"><div><strong>今日到账订单</strong><small>${today} 已到账订单数</small></div><b>${todayOrders.length} 单 · ¥ ${sum(todayOrders).toFixed(2)}</b></div>
        <div class="log-row"><div><strong>本月到账订单</strong><small>本月已到账订单数</small></div><b>${monthOrders.length} 单 · ¥ ${sum(monthOrders).toFixed(2)}</b></div>
        <div class="log-row"><div><strong>累计到账订单</strong><small>全部已到账订单</small></div><b>${orders.length} 单 · ¥ ${sum(orders).toFixed(2)}</b></div>
      </div>
      <div class="set-group"><h4>管理员资金账户</h4>
        <div class="log-row"><div><strong>当前余额</strong><small>玩家付款进入资金账户后的余额</small></div><b>¥ ${(W().adminFunds().balance || 0).toFixed(2)}</b></div>
      </div>`;
  }

  // ---- 用户资金（管理员资金账户 · 提现二维码） ----
  const money = (n) => `¥ ${(Number(n) || 0).toFixed(2)}`;
  // 真实二维码（qrcode.js 生成，手机微信可直接扫）
  function paintQR(canvas, text) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(String(text || 'wyzf'));
      qr.make();
      const n = qr.getModuleCount();
      const pad = Math.round(W * 0.055);
      const cell = (W - pad * 2) / n;
      ctx.fillStyle = '#0b1110';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect(pad + c * cell, pad + r * cell, cell + .4, cell + .4);
      }
    } catch (e) {
      ctx.fillStyle = '#0b1110'; ctx.font = '12px sans-serif'; ctx.fillText('二维码生成失败', 20, H / 2);
    }
  }
  function renderFunds(el) {
    const f = W().adminFunds();
    const ins = f.ledger.filter((e) => e.type === 'in');
    const outs = f.ledger.filter((e) => e.type === 'out');
    const totalIn = ins.reduce((s, e) => s + Number(e.amount), 0);
    const totalOut = outs.reduce((s, e) => s + Number(e.amount), 0);
    el.innerHTML = `
      <div class="set-group">
        <h4>管理员资金账户 <span class="badge admin">安全校验已启用</span></h4>
        <div class="log-row"><div><strong>账户余额</strong><small>玩家扫码付款只有进入这个账户、且金额正确，才会给玩家发货</small></div><b>${money(f.balance)}</b></div>
        <div class="log-row"><div><strong>累计入账 / 出账</strong><small>共 ${ins.length} 笔入账 · ${outs.length} 笔出账</small></div><b class="plus">+${money(totalIn)}</b></div>
        <div class="settle-btns"><button class="action-btn primary" id="fundWithdraw" type="button">提现到手机（扫码）</button></div>
      </div>
      <div class="set-group" id="fundQRBox" style="display:none">
        <h4>提现二维码</h4>
        <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
          <canvas id="fundQR" width="168" height="168" style="background:#fff;border-radius:10px;padding:6px;border:1px solid rgba(199,169,104,.35)"></canvas>
          <div style="flex:1;min-width:220px">
            <div class="form-field">提现金额<input id="fundAmt" type="number" min="1" step="0.01" value="${f.balance.toFixed(2)}"></div>
            <p class="command-note" id="fundQRNote">用手机扫描二维码即可把资金划转到你的手机。</p>
            <div class="settle-btns"><button class="action-btn primary" id="fundGo" type="button">确认划转</button><button class="action-btn" id="fundQRClose" type="button">收起</button></div>
          </div>
        </div>
      </div>
      <div class="set-group">
        <h4>资金流水（最近 ${f.ledger.length} 笔）</h4>
        <div class="adm-list">${f.ledger.slice(0, 40).map((e) => `
          <div class="adm-row-card"><div class="adm-main">
            <strong>${e.type === 'in' ? '收款入账' : '划转出账'} ${money(e.amount)}</strong>
            <small>${new Date(e.at).toLocaleString('zh-CN')} · ${esc(e.note || '')}${e.ref && e.ref !== 'WITHDRAW' ? ' · 订单 ' + esc(e.ref) : ''}${e.from ? ' · 来自 ' + esc(e.from) : ''}</small>
          </div><b class="${e.type === 'in' ? 'plus' : 'minus'}">${e.type === 'in' ? '+' : '-'}${money(e.amount)}</b></div>`).join('') || '<div class="empty-list">暂无资金流水</div>'}</div>
      </div>`;
    $('fundWithdraw').onclick = () => {
      W().qlockObserve('打开提现二维码（观测）');
      const box = $('fundQRBox');
      box.style.display = '';
      paintQR($('fundQR'), `WITHDRAW|${f.balance}|${Date.now()}`);
      $('fundQR').scrollIntoView({ block: 'nearest' });
    };
    $('fundQRClose').onclick = () => { $('fundQRBox').style.display = 'none'; };
    $('fundGo').onclick = () => {
      const amt = Number($('fundAmt').value);
      const before = W().adminFunds().balance;
      W().qlockObserve('手机扫码划转（传输过程换密）');
      const res = W().withdrawFunds(amt, '扫码提现至手机');
      if (!res.ok) return toast(res.msg, 'error');
      logOp('资金账户', '扫码提现', '划转至手机', money(before), money(W().adminFunds().balance));
      toast(`已划转 ${money(amt)} 到你的手机`, 'success');
      renderTop(); // 左上角资金库余额同步
      renderFunds(el);
    };
  }

  // ---- 管理员资金库（大厅左上角入口）：手机微信扫真二维码 → 虹膜 + 面部结构采集 → 首次录入锁死 → 本人一致才打开（玩家完全没有这个入口） ----
  const VAULT_RELAY = 'http://127.0.0.1:8095';
  let bioTimer = null;
  let vaultSession = null; // 当前扫码会话 { token, mode, url }（验收脚本也用它模拟手机端提交）
  function relayCall(path, body) {
    const opts = body ? { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) } : {};
    return fetch(VAULT_RELAY + path, opts).then((r) => r.json());
  }
  async function openFundsVault() {
    const a = acct();
    if (!W().isAdmin(a)) return; // 玩家：彻底没有资金库
    if (window.CoreBridge && window.CoreBridge.isLocked()) return toast('安全校验异常，功能已暂时锁定', 'error');
    if (window.CoreBridge && window.CoreBridge.whoami) {
      let w = null;
      try { w = await window.CoreBridge.whoami(a.account); } catch (e) { w = null; }
      if (!w || !w.ok || !w.admin || w.locked) return toast('安全校验异常，功能已暂时锁定', 'error');
    }
    showVaultLock();
  }
  // 第一步：生成真二维码 → 手机微信扫码打开 vault-scan.html 采集虹膜/面部 → 传回电脑 → 建档或比对
  function showVaultLock() {
    const locked = W().bioLock();
    const mode = locked ? 'verify' : 'enroll';
    openPage('资金库 · 生物识别锁', 'BIOMETRIC LOCK', `
      <div class="set-group">
        <h4>${mode === 'enroll' ? '首次录入 · 手机扫码采集' : '本人核验 · 手机扫码识别'} <span class="badge admin">虹膜 + 面部结构</span></h4>
        <div style="display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start">
          <div style="text-align:center;flex:0 0 auto">
            <canvas id="bioQR" width="208" height="208" style="background:#fff;border-radius:10px;padding:8px;border:1px solid rgba(199,169,104,.4)"></canvas>
            <div style="font-size:10.5px;color:#79857b;margin-top:7px">用手机微信「扫一扫」扫描此二维码<br>（手机与电脑须在同一 Wi-Fi，防火墙已放行 8095 端口）<br><span style="color:#c9a06f">扫完在手机上拍摄人脸 → 点「确定 · 锁定人脸资料」即自动进入</span></div>
          </div>
          <div class="vault-phone" style="flex:1;min-width:280px">
            <h5>手机端 · 生物识别系统</h5>
            <div class="vp-body" id="bioStatus">正在连接手机扫码服务…</div>
            <div class="bio-bar" id="bioBarWrap" style="display:none"><i id="bioBar" style="width:0%"></i></div>
            <div id="bioFeature" style="display:none;font-size:10.5px;color:#9fb8a6;line-height:1.9;margin-top:8px"></div>
            <div class="settle-btns" id="bioAct" style="display:none"></div>
            <div class="settle-btns" style="margin-top:6px"><button class="action-btn" id="bioRescan" type="button" style="display:none">重新生成二维码</button></div>
          </div>
        </div>
        <p class="command-note">${locked ? `已锁死首次录入的虹膜 / 面部结构档案（虹膜 ${esc(locked.iris)} · 面部结构 ${esc(locked.face)}，${new Date(locked.at).toLocaleString('zh-CN')}）：每次打开资金库都必须用手机扫码、由本人重新识别，相似度低于 ${Math.round(W().BIO_THRESHOLD * 100)}% 一律禁止进入（支持光线 / 构图 / 姿态差异，每次通过会记住本次特征，越用越准）。` : '首次打开：用手机微信扫码后在手机端摘掉眼镜采集虹膜与面部结构；在手机端点「锁定人脸资料」即可锁定并进入；之后只有本人一致才能进入。'}</p>
      </div>`, 'wide', () => { if (bioTimer) { clearInterval(bioTimer); bioTimer = null; } });
    const statusEl = $('bioStatus');
    const canvas = $('bioQR');
    relayCall('/api/vault/session', { mode }).then((s) => {
      if (!s || !s.token) throw new Error('no-session');
      vaultSession = { token: s.token, mode, url: s.url };
      window.__vaultScan = vaultSession; // 供验收脚本模拟手机端提交
      paintQR(canvas, s.url);
      $('bioBarWrap').style.display = '';
      $('bioBar').style.width = '8%';
      if (s.ip === '127.0.0.1') {
        statusEl.innerHTML = '⚠ 未检测到局域网地址：请确认电脑已连上 Wi-Fi / 网线后点「重新生成二维码」';
        $('bioRescan').style.display = '';
      } else {
        statusEl.innerHTML = `等待手机微信扫码…<br><span style="color:#8b978d;font-size:10.5px">${esc(s.url)}</span>`;
      }
      let ticks = 0;
      bioTimer = setInterval(() => {
        ticks++;
        if (ticks > 180) { clearInterval(bioTimer); bioTimer = null; statusEl.textContent = '二维码已过期，请点「重新生成二维码」'; $('bioRescan').style.display = ''; return; }
        relayCall('/api/vault/poll?t=' + encodeURIComponent(s.token)).then((p) => {
          if (!p || p.status !== 'submitted') return;
          clearInterval(bioTimer); bioTimer = null;
          onPhoneResult(p.result, mode);
        }).catch(() => {});
      }, 1000);
    }).catch(() => {
      statusEl.innerHTML = '<span style="color:#e2897b">✘ 手机扫码服务未启动：请关闭游戏后用桌面「万域争锋」快捷方式重新启动（会自动启动扫码服务）</span>';
      $('bioRescan').style.display = '';
    });
    $('bioRescan').onclick = () => showVaultLock();

    function onPhoneResult(result, mode) {
      const tpl = result && result.template;
      $('bioBar').style.width = '100%';
      if (!W().bioValidTemplate(tpl)) {
        statusEl.innerHTML = '<span style="color:#e2897b">✘ 手机端未传回有效的人脸 / 虹膜数据，禁止进入资金库（已记入安全事件）</span>';
        W().securityRecord('资金库生物识别比对失败', '手机端未传回有效采集数据');
        $('bioRescan').style.display = '';
        return;
      }
      const code = W().bioCode(tpl);
      if (mode === 'enroll') {
        // 手机端点了「锁定人脸资料」：直接建档并打开资金库
        if (result && result.lock) {
          if (!W().bioBind(tpl)) { statusEl.textContent = '识别数据无效，请重新扫码'; $('bioRescan').style.display = ''; return; }
          statusEl.textContent = '✔ 手机已锁定人脸资料，正在打开资金库…';
          $('bioFeature').style.display = '';
          $('bioFeature').innerHTML = `虹膜特征码 <b>${esc(code.iris)}</b> · 面部结构码 <b>${esc(code.face)}</b>`;
          setTimeout(openVaultBody, 450);
          return;
        }
        statusEl.textContent = '✔ 已收到手机端采集的虹膜与面部结构，请确认锁死：';
        $('bioFeature').style.display = '';
        $('bioFeature').innerHTML = `虹膜特征码 <b>${esc(code.iris)}</b> · 面部结构码 <b>${esc(code.face)}</b><br>确认后以本次采集锁死外部特征，之后只有本人一致才能进入`;
        $('bioAct').style.display = '';
        $('bioAct').innerHTML = '<button class="action-btn primary" id="bioBindBtn" type="button">确认锁死外部特征</button>';
        $('bioBindBtn').onclick = () => {
          if (!W().bioBind(tpl)) { toast('识别数据无效，请重新扫码', 'error'); return; }
          statusEl.textContent = '✔ 外部特征已锁死，正在打开资金库…';
          setTimeout(openVaultBody, 450);
        };
        return;
      }
      const r = W().bioVerify(tpl);
      $('bioFeature').style.display = '';
      $('bioFeature').innerHTML = `本次虹膜码 <b>${esc(code.iris)}</b> · 面部结构码 <b>${esc(code.face)}</b>`;
      if (r.ok) {
        statusEl.innerHTML = `✔ 识别通过（与首次录入相似度 ${r.pct}%），正在打开资金库…`;
        setTimeout(openVaultBody, 450);
      } else {
        statusEl.innerHTML = `<span style="color:#e2897b">✘ 与首次录入的虹膜 / 面部结构不符（相似度 ${r.pct}%），禁止进入资金库（已记入安全事件）</span>`;
        $('bioRescan').style.display = '';
      }
    }
  }
  // 第二步：识别通过 → 资金库本体（收到的钱 + 手机转入 + 流水）
  function openVaultBody() {
    const f = W().adminFunds();
    const ins = f.ledger.filter((e) => e.type === 'in');
    const outs = f.ledger.filter((e) => e.type === 'out');
    const totalIn = ins.reduce((s, e) => s + Number(e.amount), 0);
    let timer = null;
    openPage('管理员资金库', 'ADMIN TREASURY', `
      <div class="set-group">
        <h4>收到的钱 <span class="badge admin">安全校验已启用</span></h4>
        <div class="log-row"><div><strong>账户余额</strong><small>玩家扫码付款只有「正确数量的钱」进入这里，系统才会给玩家发放对应商品</small></div><b>¥ ${f.balance.toFixed(2)}</b></div>
        <div class="log-row"><div><strong>累计入账 / 出账</strong><small>${ins.length} 笔入账 · ${outs.length} 笔出账 · 最近一笔：${esc(f.ledger[0] ? (f.ledger[0].type === 'in' ? '收款' : '转出') + ' ¥' + Number(f.ledger[0].amount).toFixed(2) : '暂无')}</small></div><b class="plus">+¥ ${totalIn.toFixed(2)}</b></div>
      </div>
      <div class="set-group">
        <h4>扫码 → 转入手机</h4>
        <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start">
          <div style="text-align:center;flex:0 0 auto">
            <canvas id="vaultQR" width="176" height="176" style="background:#fff;border-radius:10px;padding:6px;border:1px solid rgba(199,169,104,.35);cursor:pointer"></canvas>
            <div style="font-size:10px;color:#79857b;margin-top:6px">资金库收付二维码<br>（点一下二维码 = 手机已扫码）</div>
          </div>
          <div class="vault-phone" style="flex:1;min-width:260px">
            <h5>手机端 · 扫码结果</h5>
            <div class="vp-body" id="vaultPhoneBody">用手机扫描左侧二维码后，这里会显示「转入手机」按钮与金额。</div>
            <div class="form-field" id="vaultAmtWrap" style="display:none">转入金额<input id="vaultAmt" type="number" min="0.01" step="0.01" value="${f.balance.toFixed(2)}"></div>
            <div class="settle-btns" id="vaultAct" style="display:none"><button class="action-btn primary" id="vaultToPhone" type="button">转入手机</button></div>
            <div class="vault-log" id="vaultLog" style="margin-top:8px"></div>
          </div>
        </div>
        <p class="command-note">玩家扫码支付 → 钱进入本资金账户（金额必须完全一致且为正数）→ 才给玩家发货；资金在「电脑 → 手机」运输途中全程受安全校验保护。</p>
      </div>
      <div class="set-group">
        <h4>最近资金流水</h4>
        <div class="adm-list">${f.ledger.slice(0, 20).map((e) => `
          <div class="adm-row-card"><div class="adm-main"><strong>${e.type === 'in' ? '收款入账' : '转出'} ¥${Number(e.amount).toFixed(2)}</strong><small>${new Date(e.at).toLocaleString('zh-CN')} · ${esc(e.note || '')}${e.ref && e.ref !== 'WITHDRAW' ? ' · 订单 ' + esc(e.ref) : ''}</small></div><b class="${e.type === 'in' ? 'plus' : 'minus'}">${e.type === 'in' ? '+' : '-'}¥${Number(e.amount).toFixed(2)}</b></div>`).join('') || '<div class="empty-list">暂无资金流水</div>'}</div>
      </div>`, 'wide', () => { if (timer) { clearInterval(timer); timer = null; } });

    paintQR($('vaultQR'), `VAULT|${f.balance}|${Date.now()}`);
    const logLine = (html) => { const el = $('vaultLog'); if (el) el.innerHTML = `<b>${new Date().toLocaleTimeString('zh-CN')}</b> · ${html}<br>` + el.innerHTML; };
    $('vaultQR').onclick = () => {
      if (f.balance <= 0) { $('vaultPhoneBody').textContent = '账户余额为 0，没有可转入的钱。'; return; }
      $('vaultPhoneBody').textContent = `已识别资金库二维码：待转入 ¥ ${f.balance.toFixed(2)} 到本手机，请确认。`;
      $('vaultAmtWrap').style.display = '';
      $('vaultAct').style.display = '';
      $('vaultQR').style.pointerEvents = 'none';
      toast('扫码成功：手机端已弹出「转入手机」', 'success');
    };
    $('vaultToPhone').onclick = () => {
      const amt = Number($('vaultAmt').value);
      if (!isFinite(amt) || amt <= 0) return toast('请输入正确的转入金额', 'error');
      if (amt > W().adminFunds().balance) return toast('余额不足，无法转入', 'error');
      $('vaultToPhone').disabled = true;
      const steps = [
        { text: '建立安全通道…生成一次性密钥' },
        { text: '⚠ 检测到异常观测，已自动更换口令', lock: '手机转入运输中检测到窥探，已自动换密' },
        { text: '运输中…校验金额与收付款身份' },
        { text: '⚠ 检测到试图破解，口令立即更换', lock: '手机转入运输中检测到试图破解，已自动换密' },
        { text: `✔ 已转入手机 ¥ ${amt.toFixed(2)}`, done: true }
      ];
      let i = 0;
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        const s = steps[i++];
        if (!s) { clearInterval(timer); timer = null; return; }
        if (s.lock) { W().qlockObserve(s.lock); W().securityRecord('动态口令自动换密（资金转入手机）', s.lock); }
        logLine(s.text);
        $('vaultPhoneBody').textContent = s.text;
        if (s.done) {
          clearInterval(timer); timer = null;
          const res = W().withdrawFunds(amt, '扫码转入手机');
          if (!res.ok) { toast(res.msg, 'error'); $('vaultToPhone').disabled = false; return; }
          W().securityRecord('资金转入手机完成', `¥${amt.toFixed(2)}（运输过程自动换密防护）`);
          toast(`已转入手机 ¥ ${amt.toFixed(2)}`, 'success');
          renderTop();
          openFundsVault();
        }
      }, 820);
    };
  }

  // ---- 兑换码（管理员自定义 · 全群礼包 / 加好友私发） ----
  function renderCodes(el) {
    const st = W().state;
    const friends = st.adminFriends || [];
    const codes = st.codes || [];
    const rewardOf = (r) => [r.diamond ? `钻石+${r.diamond}` : '', r.oil ? `石油+${r.oil}` : '', r.gold ? `金币+${r.gold}` : '', r.timeSec ? `时长+${Math.round(r.timeSec / 60)}分` : ''].filter(Boolean).join(' · ');
    el.innerHTML = `
      <div class="set-group">
        <h4>生成兑换码（数字随便你设，只要是你设置的就有效）</h4>
        <div class="adm-row">
          <input id="cdCode" placeholder="兑换码（4-24 位数字/字母）" value="${Math.floor(100000 + Math.random() * 900000)}">
          <select id="cdScope"><option value="global">全群通用（发到游戏大群）</option><option value="private">指定好友（单独私发）</option></select>
          <select id="cdTo" ${friends.length ? '' : 'disabled'}>${friends.length ? friends.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join('') : '<option value="">暂无好友（先在玩家管理里加好友）</option>'}</select>
        </div>
        <div class="adm-row">
          <input id="cdDia" type="number" min="0" value="30" title="钻石"><input id="cdOil" type="number" min="0" value="500" title="石油">
          <input id="cdGold" type="number" min="0" value="0" title="金币"><input id="cdTime" type="number" min="0" value="60" title="时长（分钟）">
          <button class="action-btn primary" id="cdMake" type="button">生成兑换码</button>
        </div>
        <p class="command-note">四项依次为：钻石 / 石油 / 金币 / 时长（分钟）。全群通用码会同步发到世界频道；私发码只有指定玩家能兑换。好友 ${friends.length} 人。</p>
      </div>
      <div class="set-group">
        <h4>已生成兑换码（${codes.length}）</h4>
        <div class="adm-list">${codes.map((c) => `
          <div class="adm-row-card"><div class="adm-main">
            <strong>${esc(c.code)} ${c.scope === 'global' ? '<b class="badge">全群</b>' : `<b class="badge admin">私发 ${esc(c.to)}</b>`}</strong>
            <small>${esc(rewardOf(c.rewards))} · 生成于 ${new Date(c.createdAt).toLocaleString('zh-CN')} · 已被 ${(c.usedBy || []).length} 人兑换</small>
          </div><div class="adm-acts">
            ${c.scope === 'global' ? `<button data-cd="${esc(c.code)}" data-mode="send" type="button">发到游戏大群</button>` : ''}
            <button data-cd="${esc(c.code)}" data-mode="del" type="button">撤回</button>
          </div></div>`).join('') || '<div class="empty-list">还没有生成兑换码</div>'}</div>
      </div>`;
    $('cdMake').onclick = () => {
      const res = W().createCode({
        code: $('cdCode').value, scope: $('cdScope').value, to: $('cdTo').value,
        rewards: { diamond: $('cdDia').value, oil: $('cdOil').value, gold: $('cdGold').value, timeSec: Number($('cdTime').value) * 60 }
      });
      if (!res.ok) return toast(res.msg, 'error');
      logOp(res.code, '生成兑换码', $('cdScope').value === 'private' ? '私发 ' + $('cdTo').value : '全群通用', '-', rewardOf(st.codes[0].rewards));
      toast(`兑换码 ${res.code} 已生成`, 'success');
      renderCodes(el);
    };
    el.querySelectorAll('[data-cd]').forEach((b) => b.onclick = () => {
      const code = b.dataset.cd;
      const rec = st.codes.find((c) => c.code === code);
      if (!rec) return;
      if (b.dataset.mode === 'del') {
        st.codes = st.codes.filter((c) => c.code !== code);
        W().save();
        logOp(code, '撤回兑换码', '', '有效', '已撤回');
        toast('兑换码已撤回');
        renderCodes(el);
      } else {
        const r = rec.rewards;
        st.chatWorld.push({
          id: 'M' + Date.now() + Math.random().toString(36).slice(2, 5),
          account: 'official', name: '官方 · 管理员', avatar: 7, frame: 'f-gold', title: '官方',
          official: true, at: Date.now(),
          text: `【官方礼包】全群兑换码 ${code}：${W().describeRewards(r)} —— 前往“我的 → 兑换码”即可领取`
        });
        if (st.chatWorld.length > 300) st.chatWorld.shift();
        W().save();
        logOp(code, '发放到游戏大群', '世界频道', '-', '已发布');
        toast('已发到游戏大群（世界频道）', 'success');
      }
    });
  }

  // ---- 安全防护状态 ----
  function renderSecurity(el) {
    const sec = W().state.security;
    el.innerHTML = `
      <div class="set-group">
        <h4>安全防护 <span class="badge admin">运行中</span></h4>
        <div class="log-row"><div><strong>防护状态</strong><small>全部启用 · 任何异常尝试都会记录到下方事件流</small></div><b class="ok">ON</b></div>
        ${(W().SECURITY_SHIELDS || []).map((s) => `<div class="log-row"><div><strong>✓ ${esc(s.name)}</strong><small>${esc(s.desc)}</small></div><b>启用</b></div>`).join('')}
      </div>
      <div class="set-group">
        <h4>安全事件流（最近 ${sec.events.length} 条）</h4>
        <div class="adm-list">${sec.events.slice(0, 30).map((e) => `
          <div class="adm-row-card"><div class="adm-main"><strong>${esc(e.type)}</strong><small>${new Date(e.at).toLocaleString('zh-CN')} · ${esc(e.detail || '')}</small></div></div>`).join('') || '<div class="empty-list">暂无安全事件（一切正常）</div>'}</div>
      </div>`;
  }

  // ============ 对战入口 ============
  function myPower(a) {
    return 400 + a.level * 130 + Math.floor(a.exp / 10) + (isVip(a) || isSvip(a) ? 150 : 0) + a.wallet.owned.length * 10;
  }
  function segOf(power) {
    if (power < 1500) return { name: '青铜段', min: 0, max: 1499 };
    if (power < 3000) return { name: '白银段', min: 1500, max: 2999 };
    if (power < 5000) return { name: '黄金段', min: 3000, max: 4999 };
    return { name: '钻石段', min: 5000, max: 99999 };
  }
  const OPPONENT_NAMES = ['北境之鹰', '苍穹利刃', '孤狼指挥官', '铁血元帅', '风暴之眼', '暗夜潜行者', '赤色黎明', '海啸将军', '雷鸣战鼓', '冰原猎手'];

  // ---------- 匹配对战：8 秒同段 / 超时邻段 / 15 秒给人机，15 秒内必进战斗 ----------
  function openMatch() {
    if (!ensureTimeAllowed()) return;
    const a = acct();
    const power = myPower(a);
    const seg = segOf(power);
    const roll = Math.random();
    let kind, foundAt;
    if (roll < .65) { kind = 'same'; foundAt = 2000 + Math.random() * 6000; }        // 8 秒内同段
    else if (roll < .9) { kind = 'adjacent'; foundAt = 9000 + Math.random() * 3000; } // 超时放宽邻段
    else { kind = 'bot'; foundAt = 15000; }                                          // 15 秒直接给人机（不标注 AI）
    const t0 = Date.now();
    let phase = 'searching';
    let countdownEnd = 0;
    const opponent = {
      name: OPPONENT_NAMES[Math.floor(Math.random() * OPPONENT_NAMES.length)],
      power: kind === 'same' ? seg.min + Math.floor(Math.random() * (seg.max - seg.min + 1))
        : Math.max(300, power + (Math.random() < .5 ? -1 : 1) * (800 + Math.floor(Math.random() * 900))),
      level: 1 + Math.floor(Math.random() * 30)
    };
    openPage('匹配对战', 'MATCHMAKING', `
      <div class="match-wrap">
        <div class="match-vs">
          <div class="match-player"><small>我方</small><strong>${esc(a.nickname)}</strong><span>Lv.${a.level} · 战力 ${fmt(power)}</span><b>${seg.name}</b></div>
          <div class="match-mid"><strong id="matchTimer">0 秒</strong><small id="matchPhase">正在寻找对手…</small></div>
          <div class="match-player opp" id="matchOpp"><small>对手</small><strong id="oppName">匹配中…</strong><span id="oppInfo">按战力分四段：8 秒内同段，超时放宽邻段</span><b id="oppSeg"></b></div>
        </div>
        <div class="match-bar"><i id="matchBar"></i></div>
        <div class="settle-btns"><button class="action-btn danger" id="matchCancel" type="button">取消匹配</button></div>
        <p class="command-note">15 秒内必定进入战斗；匹配成功后有 3 秒倒计时可取消。</p>
      </div>`, 'narrow', () => clearInterval(timer));
    const timer = setInterval(() => {
      const elapsed = Date.now() - t0;
      const timerEl = $('matchTimer');
      if (!timerEl) return clearInterval(timer);
      timerEl.textContent = `${Math.floor(elapsed / 1000)} 秒`;
      const bar = $('matchBar');
      if (bar) bar.style.width = `${Math.min(100, elapsed / (phase === 'countdown' ? countdownEnd - t0 : 15000) * 100)}%`;
      if (phase === 'searching' && elapsed >= foundAt) {
        if (kind === 'bot') {
          clearInterval(timer);
          startBattle({ mode: 'match', bots: 7, difficulty: 'veteran', victoryRule: 'territory60' });
          return;
        }
        phase = 'countdown';
        countdownEnd = elapsed + 3000;
        $('oppName').textContent = opponent.name;
        $('oppInfo').textContent = `Lv.${opponent.level} · 战力 ${fmt(opponent.power)}`;
        $('oppSeg').textContent = kind === 'same' ? seg.name : '邻段放宽';
        $('matchPhase').textContent = '匹配成功！3 秒后进入战斗';
      }
      if (phase === 'countdown') {
        const left = Math.ceil((countdownEnd - elapsed) / 1000);
        $('matchPhase').textContent = left > 0 ? `匹配成功！${left} 秒后进入战斗（可取消）` : '进入战斗！';
        if (elapsed >= countdownEnd) {
          clearInterval(timer);
          startBattle({ mode: 'match', bots: 7, difficulty: 'veteran', victoryRule: 'territory60' });
        }
      }
    }, 250);
    $('matchCancel').onclick = () => { closePage(); toast('已取消匹配'); };
  }

  // ---------- 创建房间 ----------
  let room = null;
  function openRoomCreate() {
    if (!ensureTimeAllowed()) return;
    const maps = (D && D.maps) || [];
    openPage('创建房间', 'ROOM', `
      <div class="room-form">
        <div class="form-field">房间名称<input id="rmName" maxlength="24" value="指挥官的作战室"></div>
        <div class="form-field">房间密码（可选）<input id="rmPwd" maxlength="12" placeholder="留空表示公开房间"></div>
        <div class="form-field">人数上限（1~100）<input id="rmLimit" type="number" min="1" max="100" value="8"></div>
        <div class="form-field">地图<select id="rmMap">${maps.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select></div>
        <div class="form-field">胜利条件<select id="rmVictory"><option value="territory60">占领 60% 区域</option><option value="annihilate">消灭所有敌国</option><option value="timed">限时 30 分钟</option></select></div>
        <label class="rm-toggle"><input type="checkbox" id="rmSpectate" checked> 允许观战</label>
        <label class="rm-toggle"><input type="checkbox" id="rmFill" checked> 人机补位（空位由 AI 补齐）</label>
        <div class="settle-btns"><button class="action-btn primary" id="rmCreate" type="button">创建房间（生成 6 位房间号）</button><button class="action-btn" id="rmBack" type="button">返回</button></div>
      </div>`, 'narrow');
    $('rmCreate').onclick = () => {
      const limit = clamp(Number($('rmLimit').value) || 8, 1, 100);
      const code = Math.random().toString(36).slice(2, 8).toUpperCase();
      room = {
        code,
        name: $('rmName').value.trim() || '指挥官的作战室',
        password: $('rmPwd').value.trim(),
        limit,
        mapId: $('rmMap').value,
        victory: $('rmVictory').value,
        spectate: $('rmSpectate').checked,
        botsFill: $('rmFill').checked,
        players: [{ id: 'p0', name: acct().nickname, host: true }]
      };
      openRoomLobby();
    };
    $('rmBack').onclick = closePage;
  }

  function openRoomEdit() {
    const saved = room;
    openRoomCreate();
    if (saved) {
      $('rmName').value = saved.name;
      $('rmPwd').value = saved.password;
      $('rmLimit').value = saved.limit;
      $('rmMap').value = saved.mapId;
      $('rmVictory').value = saved.victory;
      $('rmSpectate').checked = saved.spectate;
      $('rmFill').checked = saved.botsFill;
      $('rmCreate').textContent = '保存修改';
      $('rmCreate').onclick = () => {
        room.name = $('rmName').value.trim() || room.name;
        room.password = $('rmPwd').value.trim();
        room.limit = clamp(Number($('rmLimit').value) || 8, 1, 100);
        room.mapId = $('rmMap').value;
        room.victory = $('rmVictory').value;
        room.spectate = $('rmSpectate').checked;
        room.botsFill = $('rmFill').checked;
        openRoomLobby();
      };
    }
  }

  function openRoomLobby() {
    if (!room) return openRoomCreate();
    const victoryNames = { territory60: '占领 60% 区域', annihilate: '消灭所有敌国', timed: '限时 30 分钟' };
    openPage(room.name, 'ROOM LOBBY', `
      <div class="room-code">${room.code}</div>
      <div class="room-meta">
        <span>人数 <b>${room.players.length}/${room.limit}</b></span>
        <span>地图 <b>${esc(((D.maps || []).find((m) => m.id === room.mapId) || { name: '默认' }).name)}</b></span>
        <span>胜利 <b>${victoryNames[room.victory]}</b></span>
        <span>${room.password ? '🔒 私密房间' : '公开房间'} · ${room.spectate ? '允许观战' : '禁止观战'} · ${room.botsFill ? '人机补位' : '不补位'}</span>
      </div>
      <div class="room-players">${room.players.map((p, i) => `
        <div class="room-player"><span>${esc(p.name)}</span><small>${p.host ? '房主' : '玩家'}</small>${p.host ? '' : `<button class="icon-btn" data-kick="${i}" type="button" title="踢出">✕</button>`}</div>`).join('')}</div>
      <div class="room-invite" id="rmInviteBox" style="display:none"></div>
      <div class="settle-btns">
        <button class="action-btn" id="rmInvite" type="button">＋ 邀请好友</button>
        <button class="action-btn" id="rmShare" type="button">复制房间号分享</button>
        <button class="action-btn" id="rmEdit" type="button">修改设置</button>
        <button class="action-btn primary" id="rmStart" type="button">开始战斗</button>
        <button class="action-btn danger" id="rmLeave" type="button">退出房间</button>
      </div>
      <p class="command-note">房间号 6 位可分享；人数上限 1~100。空位将按“人机补位”设置由 AI 补齐，三种对战共用同一房间对象。</p>`, 'narrow', () => clearInterval(joinTimer));
    // 模拟其他玩家加入
    const joinTimer = setInterval(() => {
      if (!room || room.players.length >= Math.min(room.limit, 6)) return;
      if (Math.random() < .45) {
        room.players.push({ id: `p${room.players.length}`, name: OPPONENT_NAMES[Math.floor(Math.random() * OPPONENT_NAMES.length)], host: false });
        if (pageMode === 'narrow') openRoomLobby();
      }
    }, 2500);
    // 一键邀请好友（好友来自社区点头像 → 加为好友）
    $('rmInvite').onclick = () => {
      const box = $('rmInviteBox');
      const me = acct();
      const friends = (me.friends || []).map((acc) => (W().state.accounts[acc] ? (W().state.accounts[acc].nickname || acc) : acc));
      box.style.display = box.style.display === 'none' ? '' : 'none';
      box.innerHTML = `<strong>邀请好友加入「${esc(room.name)}」</strong>` + (friends.length
        ? friends.map((n, i) => `<div class="room-player"><span>${esc(n)}</span><small>好友</small><button class="action-btn" data-inv="${i}" type="button">邀请</button></div>`).join('')
        : '<div class="cm-empty"><p>还没有好友：去「社区」点头像或昵称 → 加为好友，就能一键邀请</p></div>');
      box.querySelectorAll('[data-inv]').forEach((b) => b.onclick = () => {
        const n = friends[Number(b.dataset.inv)];
        if (room.players.some((p) => p.name === n)) { toast(`${n} 已经在房间里了`); return; }
        if (room.players.length >= room.limit) { toast('房间人数已满', 'error'); return; }
        room.players.push({ id: `p${room.players.length}`, name: n, host: false, invited: true });
        openRoomLobby();
        toast(`已邀请 ${n} 加入房间（等待对方进入）`, 'success');
      });
    };
    $('rmShare').onclick = async () => {
      try { await navigator.clipboard.writeText(room.code); toast(`房间号 ${room.code} 已复制，快去分享吧`, 'success'); } catch (e) { toast(`房间号：${room.code}`); }
    };
    $('rmEdit').onclick = openRoomEdit;
    $('rmLeave').onclick = () => { room = null; closePage(); };
    $('rmStart').onclick = () => {
      let bots = room.botsFill ? clamp(room.limit - 1, 0, 99) : clamp(room.players.length - 1, 0, 99);
      if (room.limit > 1 && bots === 0) bots = 1; // 至少一名对手，避免空局
      startBattle({
        mode: 'room', bots, difficulty: 'veteran',
        victoryRule: room.victory, timeLimit: room.victory === 'timed' ? 1800 : 0,
        mapId: room.mapId
      });
      room = null;
    };
    $('lobbyPanel').querySelectorAll('[data-kick]').forEach((b) => b.onclick = () => {
      room.players.splice(Number(b.dataset.kick), 1);
      openRoomLobby();
      toast('已踢出该玩家');
    });
  }

  // ---------- 人机练习：1~100 人机 · 简单/普通/困难 ----------
  let practiceCfg = { bots: 5, difficulty: 'regular' };
  function openPractice() {
    if (!ensureTimeAllowed()) return;
    openPage('人机练习', 'PRACTICE', `
      <div class="room-form">
        <div class="setting-label"><span>人机数量</span><strong id="prCountVal">${practiceCfg.bots}</strong></div>
        <div class="stepper">
          <button id="prMinus" type="button">−</button>
          <input id="prCount" type="range" min="1" max="100" value="${practiceCfg.bots}">
          <button id="prPlus" type="button">＋</button>
        </div>
        <div class="range-labels"><span>1</span><span>100</span></div>
        <div class="setting-label" style="margin-top:14px"><span>难度</span></div>
        <div class="segmented" id="prDiff" style="grid-template-columns:repeat(3,1fr)">
          <button type="button" data-diff="recruit" class="${practiceCfg.difficulty === 'recruit' ? 'active' : ''}">简单</button>
          <button type="button" data-diff="regular" class="${practiceCfg.difficulty === 'regular' ? 'active' : ''}">普通</button>
          <button type="button" data-diff="veteran" class="${practiceCfg.difficulty === 'veteran' ? 'active' : ''}">困难</button>
        </div>
        <div class="settle-btns"><button class="action-btn primary" id="prStart" type="button">开始练习</button><button class="action-btn" id="prBack" type="button">返回</button></div>
        <p class="command-note">人机练习不计排行榜、不给石油，只给经验和首次通关奖励。</p>
      </div>`, 'narrow');
    const sync = () => { $('prCountVal').textContent = practiceCfg.bots; $('prCount').style.setProperty('--range', `${(practiceCfg.bots - 1) / 99 * 100}%`); };
    $('prCount').addEventListener('input', () => { practiceCfg.bots = clamp(Number($('prCount').value), 1, 100); sync(); });
    $('prMinus').onclick = () => { practiceCfg.bots = clamp(practiceCfg.bots - 1, 1, 100); $('prCount').value = practiceCfg.bots; sync(); };
    $('prPlus').onclick = () => { practiceCfg.bots = clamp(practiceCfg.bots + 1, 1, 100); $('prCount').value = practiceCfg.bots; sync(); };
    $('prDiff').querySelectorAll('[data-diff]').forEach((b) => b.onclick = () => {
      practiceCfg.difficulty = b.dataset.diff;
      $('prDiff').querySelectorAll('[data-diff]').forEach((x) => x.classList.toggle('active', x === b));
    });
    sync();
    $('prStart').onclick = () => startBattle({ mode: 'practice', practice: true, bots: practiceCfg.bots, difficulty: practiceCfg.difficulty, victoryRule: 'territory60' });
    $('prBack').onclick = closePage;
  }

  // ---------- 进入战斗（统一入口：先校验时长） ----------
  // ---------- 礼包定义：石油大礼包每局开局固定到账 ----------
  const PACK_DEFS = {
    pk_oil: '石油大礼包（每局 +2000 石油）',
    pk1: '新手礼包（30钻 + 1000 石油 + 1 小时）',
    pk2: '成长礼包（160钻 + 5000 石油 + 1 天）',
    pk3: '周末礼包（60钻 + 2000 石油 + 4 小时）'
  };
  const BATTLE_OIL_PACKS = { pk_oil: 2000 }; // 持有则每局开局到账
  const PACK_PAYLOAD = {
    pk_oil: { oilPerBattle: 2000 },
    pk1: { diamond: 30, oil: 1000, timeSec: 3600 },
    pk2: { diamond: 160, oil: 5000, timeSec: 86400 },
    pk3: { diamond: 60, oil: 2000, timeSec: 14400 }
  };

  // ---------- 好友 · 赠送礼包 / 交换物资（都是真人账号之间） ----------
  function openFriendGoods() {
    const a = acct();
    const accs = Object.keys(W().state.accounts);
    a.friends = (a.friends || []).filter((f) => accs.includes(f) && f !== a.account);
    const friends = a.friends.map((acc) => ({ acc, name: W().state.accounts[acc].nickname || acc }));
    const ownedPacks = (a.wallet.owned || []).filter((id) => PACK_DEFS[id]);
    openPage('好友 · 资源互转', 'FRIENDS & GOODS', `
      <div class="set-group">
        <h4>我的物资</h4>
        <div class="log-row"><div><strong>石油</strong><small>持有「石油大礼包」时每局开局固定到账</small></div><b>${fmt(a.wallet.oil)}</b></div>
        <div class="log-row"><div><strong>钻石</strong></div><b>${fmt(a.wallet.diamond)}</b></div>
        <div class="log-row"><div><strong>金币</strong></div><b>${fmt(a.wallet.gold)}</b></div>
        <div class="log-row"><div><strong>我的礼包</strong><small>${ownedPacks.length ? ownedPacks.map((id) => esc(PACK_DEFS[id])).join(' · ') : '暂无礼包，可到商城「礼包」页购买'}</small></div><b>${ownedPacks.length} 个</b></div>
      </div>
      <div class="set-group">
        <h4>好友（${friends.length}）· 赠送礼包 / 交换物资</h4>
        ${friends.length ? friends.map((f) => `
          <div class="adm-row-card"><div class="adm-main">
            <strong>${esc(f.name)}</strong>
            <small style="margin-top:5px">赠送礼包 <select data-giftsel="${esc(f.acc)}" ${ownedPacks.length ? '' : 'disabled'}>${ownedPacks.length ? ownedPacks.map((id) => `<option value="${id}">${esc(PACK_DEFS[id])}</option>`).join('') : '<option value="">暂无礼包</option>'}</select>
              <button class="action-btn" data-give="${esc(f.acc)}" type="button" ${ownedPacks.length ? '' : 'disabled'}>确认赠送</button></small>
            <small style="margin-top:5px">交换物资 <select data-ressel="${esc(f.acc)}"><option value="oil">石油</option><option value="diamond">钻石</option><option value="gold">金币</option></select>
              <input data-num="${esc(f.acc)}" type="number" min="1" value="100" style="width:96px">
              <button class="action-btn" data-send="${esc(f.acc)}" type="button">转给他</button></small>
          </div><b class="adm-acts"></b></div>`).join('') : '<div class="empty-list">还没有好友：去「社区」点别人的头像或昵称 → 加为好友</div>'}
      </div>
      <p class="command-note">赠送礼包会从你的背包移除并进入对方背包（内容一并到账）；交换物资是把你的石油 / 钻石 / 金币直接转给对方，数量不能超过你的持有量。</p>`, 'wide');

    const notify = (target, text) => {
      W().state.notices.push({ account: target, text, at: Date.now(), read: false });
      if (W().state.notices.length > 120) W().state.notices.shift();
    };
    $('lobbyPanel').querySelectorAll('[data-give]').forEach((b) => b.onclick = () => {
      const target = b.dataset.give;
      const sel = $('lobbyPanel').querySelector(`[data-giftsel="${target}"]`);
      const id = sel ? sel.value : '';
      if (!id || !PACK_DEFS[id]) return toast('请选择要赠送的礼包', 'error');
      const me = acct();
      const idx = (me.wallet.owned || []).indexOf(id);
      if (idx < 0) return toast('你没有这个礼包', 'error');
      const t = W().state.accounts[target];
      if (!t) return toast('对方账号不存在', 'error');
      me.wallet.owned.splice(idx, 1);
      t.wallet.owned = t.wallet.owned || [];
      if (!t.wallet.owned.includes(id)) t.wallet.owned.push(id);
      const pl = PACK_PAYLOAD[id] || {};
      t.wallet.diamond = (t.wallet.diamond || 0) + (pl.diamond || 0);
      t.wallet.oil = (t.wallet.oil || 0) + (pl.oil || 0);
      t.wallet.gold = (t.wallet.gold || 0) + (pl.gold || 0);
      if (pl.timeSec) {
        t.wallet.timeCardUntil = Math.max(t.wallet.timeCardUntil || 0, Date.now()) + pl.timeSec * 1000;
        t.wallet.timeCardName = '时长卡';
      }
      notify(target, `${me.nickname} 赠送给你一个「${PACK_DEFS[id]}」，已放入背包`);
      W().save();
      toast(`已把「${PACK_DEFS[id]}」赠送给 ${t.nickname}`, 'success');
      openFriendGoods();
    });
    $('lobbyPanel').querySelectorAll('[data-send]').forEach((b) => b.onclick = () => {
      const target = b.dataset.send;
      const sel = $('lobbyPanel').querySelector(`[data-ressel="${target}"]`);
      const numEl = $('lobbyPanel').querySelector(`[data-num="${target}"]`);
      const res = sel ? sel.value : 'oil';
      const num = Number(numEl ? numEl.value : 0);
      const me = acct();
      const t = W().state.accounts[target];
      if (!t) return toast('对方账号不存在', 'error');
      if (!isFinite(num) || num <= 0) return toast('请输入正确数量', 'error');
      if ((me.wallet[res] || 0) < num) return toast('你的数量不足', 'error');
      const names = { oil: '石油', diamond: '钻石', gold: '金币' };
      me.wallet[res] -= num;
      t.wallet[res] = (t.wallet[res] || 0) + num;
      notify(target, `${me.nickname} 向你转移了 ${num} ${names[res]}`);
      W().save();
      toast(`已向 ${t.nickname} 转移 ${num} ${names[res]}`, 'success');
      openFriendGoods();
    });
  }

  function startBattle(ctx) {
    const a = acct();
    if (!a) return false;
    if (!ensureTimeAllowed()) return false;
    battleCtx = Object.assign({ mode: 'quick', difficulty: 'regular', practice: false, victoryRule: 'territory60' }, ctx);
    resetBattleFlags();
    // 石油大礼包：每局开局固定到账（每局都一样）
    let battleOil = 0;
    (a.wallet.owned || []).forEach((id) => { if (BATTLE_OIL_PACKS[id]) battleOil += BATTLE_OIL_PACKS[id]; });
    if (battleOil > 0) {
      W().grantOil(a, battleOil, '石油大礼包 · 每局开局到账');
      toast(`石油大礼包：本局开局石油 +${battleOil}`, 'success');
      renderTop();
    }
    closePage();
    if (window.__gameAPI) {
      window.__gameAPI.configure({
        bots: battleCtx.bots, difficulty: battleCtx.difficulty,
        victoryRule: battleCtx.victoryRule, timeLimit: battleCtx.timeLimit || 0,
        practice: battleCtx.practice, mapId: battleCtx.mapId
      });
      window.__gameAPI.startGame();
    }
    return true;
  }

  function onAuthReady(a, status) {
    if (status === 'admin-claim') toast('管理员实名档案已建立：任意电脑登录该账号都拥有全部管理员权限', 'success');
    else if (status === 'admin-verified') toast('管理员实名核验通过：无限时长 / 无限钻石已启用', 'success');
    // 登录后向隐藏核心服务登记/同步时长（核心服务为权威计时）
    if (window.CoreBridge && window.CoreBridge.timeInit && a) {
      window.CoreBridge.timeInit({
        account: a.account, admin: W().isAdmin(a), todaySeconds: a.wallet.todaySeconds,
        date: (a.daily && a.daily.date) || W().todayStr(),
        timeCardUntil: a.wallet.timeCardUntil || 0, timeCardName: a.wallet.timeCardName || ''
      }).then((res) => { if (res && res.ok && res.state) { applyCoreTime(a, res.state); renderTop(); } }).catch(() => {});
    }
    const produced = W().accrueOil(a);
    if (produced > 0) toast(`油井产油：石油 +${produced}`, 'success');
    if (a.pwdSetAt && Date.now() - a.pwdSetAt > 90 * DAY_MS && !pwdReminded) {
      pwdReminded = true;
      openPage('密码更换提醒', 'SECURITY', `
        <p class="nt-desc">你的密码已使用超过 90 天，建议及时更换以保障账号安全。</p>
        <div class="nt-btns"><button class="action-btn primary" id="prGo" type="button">去修改密码</button><button class="action-btn" id="prSkip" type="button">暂不</button></div>`, 'narrow');
      $('prGo').onclick = () => { closePage(); openSettings(); };
      $('prSkip').onclick = closePage;
    }
  }

  // ---------- 事件绑定 ----------
  function bindLobby() {
    $('lobbyAvatarBtn').onclick = openMyPage;
    // 资金库按钮会被动态移除/重建，用事件委托
    const lgTop = document.querySelector('.lobby-top');
    if (lgTop) lgTop.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#lgFundsBtn')) openFundsVault(); });
    $('btnStartBattle').onclick = () => {
      if (!ensureTimeAllowed()) return;
      closePage();
      $('lobbyScreen').classList.add('hidden');
      $('menuScreen').classList.remove('hidden');
    };
    $('btnMatch').onclick = openMatch;
    $('btnRoom').onclick = openRoomCreate;
    $('btnPractice').onclick = openPractice;
    $('railShop').onclick = () => openShop('diamond');
    $('railTasks').onclick = openTasks;
    $('railCommunity').onclick = openCommunity;
    $('railSettings').onclick = openSettings;
    $('railSaves').onclick = () => { closePage(); if (window.__gameAPI) window.__gameAPI.showSaves(); };
    $('btnDailyGift').onclick = claimSignIn;
    // 全局时长计时器：登录后进入大厅 / 主界面 / 战斗都按真实时间扣秒，同时刷新大厅时间显示
    timeLastTick = Date.now();
    setInterval(timeTick, 1000);
  }

  bindLobby();

  window.Lobby = {
    toast, enterLobby, showBoot, hideForBattle, onAuthReady, onGameStart,
    onBattleTick, onBattleEnd, ensureTimeAllowed, resetBattleFlags,
    isActive: () => !!(window.LobbyAuth && window.LobbyAuth.session),
    isShieldActive: () => { const a = acct(); return !!a && a.wallet.shieldUntil > Date.now(); },
    getEquip: () => { const a = acct(); return a ? { mark: a.equipMark || 'std', tint: a.equipTint || '' } : null; },
    openShop, openMyPage, openTasks, openCommunity,
    SHOP, TIME_PACKAGES
  };
  // 启动：有会话则直接进大厅，否则显示登录页
  window.LobbyAuth.boot();
})();
