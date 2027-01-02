(() => {
  'use strict';

  const D = window.GAME_DATA;
  if (!D) throw new Error('游戏数据加载失败');
  const $ = (id) => document.getElementById(id);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const format = (n) => Math.floor(n).toLocaleString('zh-CN');
  const esc = (value) => String(value).replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const hash = (x, y = 0, seed = 1) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  function mulberry32(seed) {
    return function () {
      let t = seed += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const randomId = () => Math.random().toString(36).slice(2, 9).toUpperCase();

  const menu = {
    country: D.countries[0],
    region: '全部',
    bots: 5,
    difficulty: 'regular',
    size: 'small',
    mode: D.modes[0],
    map: D.maps[0],
    room: localStorage.getItem('war-smoke-room') || '',
    channel: 'world',
    unread: 0,
    messages: [],
    unitMark: 'std', unitTint: ''
  };
  let game = null;
  let animationId = 0;
  let chatBus = null;

  function flagNode(country, large = false) {
    const el = document.createElement('div');
    el.className = `flag${large ? ' large' : ''}`;
    el.textContent = country.id.toUpperCase();
    const img = document.createElement('img');
    img.alt = `${country.name}国旗`;
    img.loading = 'lazy';
    img.src = `https://flagcdn.com/w160/${country.id}.png`;
    img.onerror = () => img.remove();
    img.onload = () => {
      Array.from(el.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).forEach((node) => node.remove());
    };
    el.appendChild(img);
    return el;
  }

  function initMenu() {
    $('countryCount').textContent = `${D.countries.length} 个国家`;
    $('unitCatalogCount').textContent = `${D.unitTypes.length} 种编制`;
    $('weaponCatalogCount').textContent = `${Object.values(D.weapons).flat().length} 种装备`;
    $('generalCatalogCount').textContent = `${D.generals.length} 位名将`;
    renderCountries();
    renderSelectedNation();
    renderModes();
    renderMaps();
    updateRoomStatus();

    $('countrySearch').addEventListener('input', renderCountries);
    $('regionFilters').addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      menu.region = button.dataset.region;
      $$('#regionFilters button').forEach((b) => b.classList.toggle('active', b === button));
      renderCountries();
    });
    $('botCount').addEventListener('input', () => setBotCount(Number($('botCount').value)));
    $('botMinus').addEventListener('click', () => setBotCount(menu.bots - 1));
    $('botPlus').addEventListener('click', () => setBotCount(menu.bots + 1));
    $('difficultyPicker').addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      menu.difficulty = button.dataset.value;
      $$('#difficultyPicker button').forEach((b) => b.classList.toggle('active', b === button));
    });
    $('sizePicker').addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      menu.size = button.dataset.value;
      $$('#sizePicker button').forEach((b) => b.classList.toggle('active', b === button));
      $('sizeDescription').textContent = menu.size === 'large' ? '大队局 · 一天 = 现实 20 分钟 · 拉锯鏖战' : '小队局 · 一天 = 现实 10 分钟';
    });
    $('saveGamesBtn').addEventListener('click', showSaveGames);
    $('backToLobbyBtn').addEventListener('click', () => { if (window.Lobby) window.Lobby.enterLobby(); });
    $('startGameBtn').addEventListener('click', startGame);
    $('createRoomBtn').addEventListener('click', showCreateRoom);
    $('joinRoomBtn').addEventListener('click', showJoinRoom);
    $('chatBtn').addEventListener('click', openChat);
    $('closeChat').addEventListener('click', () => $('chatDrawer').classList.add('hidden'));
    $('modalClose').addEventListener('click', closeModal);
    $('modalBackdrop').addEventListener('click', (event) => { if (event.target === $('modalBackdrop')) closeModal(); });
    $('chatForm').addEventListener('submit', sendChat);
    $$('.chat-tabs button').forEach((button) => button.addEventListener('click', () => {
      menu.channel = button.dataset.channel;
      $$('.chat-tabs button').forEach((b) => b.classList.toggle('active', b === button));
      renderChat();
    }));
    initChatBus();
    animateAmbient();
  }

  function renderCountries() {
    const query = $('countrySearch').value.trim().toLowerCase();
    const list = D.countries.filter((country) => {
      const inRegion = menu.region === '全部' || country.region === menu.region || (menu.region === '美洲' && /美洲/.test(country.region));
      return inRegion && (!query || `${country.name} ${country.en} ${country.id}`.toLowerCase().includes(query));
    });
    $('countryList').replaceChildren();
    if (!list.length) {
      $('countryList').innerHTML = '<div class="empty-list">没有找到匹配的国家</div>';
      return;
    }
    const fragment = document.createDocumentFragment();
    list.forEach((country) => {
      const button = document.createElement('button');
      button.className = `country-item${menu.country.id === country.id ? ' active' : ''}`;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', menu.country.id === country.id ? 'true' : 'false');
      button.appendChild(flagNode(country));
      const name = document.createElement('span');
      name.className = 'country-name';
      name.textContent = country.name;
      const code = document.createElement('span');
      code.className = 'country-code';
      code.textContent = country.id.toUpperCase();
      button.append(name, code);
      button.addEventListener('click', () => {
        menu.country = country;
        renderCountries();
        renderSelectedNation();
      });
      fragment.appendChild(button);
    });
    $('countryList').appendChild(fragment);
  }

  function renderSelectedNation() {
    const root = $('selectedNation');
    root.replaceChildren(flagNode(menu.country, true));
    const info = document.createElement('div');
    info.innerHTML = `<h3>${esc(menu.country.name)}</h3><p>${esc(menu.country.en.toUpperCase())} · ${esc(menu.country.region)}</p>`;
    const motto = document.createElement('div');
    motto.className = 'nation-motto';
    motto.innerHTML = `NATION SELECTED<br>READY FOR COMMAND`;
    root.append(info, motto);
    // 军队图标与颜色自定义（应用到本局所有玩家部队）
    const styleBar = document.createElement('div');
    styleBar.className = 'unit-style-bar';
    const markStyles = [['std', '制式'], ['shield', '盾徽'], ['round', '圆徽'], ['diamond', '菱徽']];
    const tints = [['', '默认'], ['#e8c66a', '金'], ['#8fd0c4', '青'], ['#e08a72', '赤'], ['#9db8e8', '蓝'], ['#b7a0e0', '紫'], ['#a8d89a', '绿']];
    styleBar.innerHTML = `<small>军队图标 ·颜色</small><div class="us-row">${markStyles.map((s) => `<button type="button" data-mark="${s[0]}" class="us-chip${(menu.unitMark || 'std') === s[0] ? ' active' : ''}">${s[1]}</button>`).join('')}</div><div class="us-row">${tints.map((t) => `<button type="button" data-tint="${t[0]}" class="us-chip us-tint${(menu.unitTint || '') === t[0] ? ' active' : ''}" ${t[0] ? `style="--tint:${t[0]}"` : ''}>${t[1]}</button>`).join('')}</div>`;
    root.append(styleBar);
    styleBar.querySelectorAll('[data-mark]').forEach((b) => b.addEventListener('click', () => { menu.unitMark = b.dataset.mark; renderSelectedNation(); }));
    styleBar.querySelectorAll('[data-tint]').forEach((b) => b.addEventListener('click', () => { menu.unitTint = b.dataset.tint; renderSelectedNation(); }));
  }

  function setBotCount(value) {
    menu.bots = clamp(value, 1, 100);
    $('botCount').value = menu.bots;
    $('botCountValue').textContent = menu.bots;
    $('botCount').style.setProperty('--range', `${(menu.bots - 1) / 99 * 100}%`);
  }

  function renderModes() {
    $('modeList').innerHTML = '';
    D.modes.forEach((mode) => {
      const button = document.createElement('button');
      button.className = `mode-card${menu.mode.id === mode.id ? ' active' : ''}`;
      button.innerHTML = `<span class="mode-icon">${esc(mode.icon || '◈')}</span><span><strong>${esc(mode.name)}</strong><small>${esc(mode.desc)}</small></span>`;
      button.addEventListener('click', () => {
        menu.mode = mode;
        $('modeDescription').textContent = mode.desc;
        renderModes();
      });
      $('modeList').appendChild(button);
    });
    $('modeDescription').textContent = menu.mode.desc;
  }

  function renderMaps() {
    $('mapList').innerHTML = '';
    D.maps.forEach((map, index) => {
      const button = document.createElement('button');
      button.className = `map-card${menu.map.id === map.id ? ' active' : ''}`;
      const thumb = document.createElement('div');
      thumb.className = 'map-thumb';
      const canvas = document.createElement('canvas');
      canvas.width = 180;
      canvas.height = 70;
      thumb.appendChild(canvas);
      const label = document.createElement('div');
      label.className = 'map-card-label';
      label.innerHTML = `<strong>${esc(map.name)}</strong><small>THEATER ${String(index + 1).padStart(2, '0')}</small>`;
      const check = document.createElement('span');
      check.className = 'map-check';
      check.textContent = '✓';
      button.append(thumb, label, check);
      button.addEventListener('click', () => {
        menu.map = map;
        $('mapDescription').textContent = map.desc;
        renderMaps();
      });
      $('mapList').appendChild(button);
      drawMapThumb(canvas, map, index + 11);
    });
    $('mapDescription').textContent = menu.map.desc;
  }

  function drawMapThumb(canvas, map, seed) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#193338');
    gradient.addColorStop(1, '#10282d');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    for (let island = 0; island < 12 + Math.round((map.islands || .2) * 18); island++) {
      const cx = hash(island, 2, seed) * w;
      const cy = hash(island, 3, seed) * h;
      const radius = 8 + hash(island, 4, seed) * 30 * (map.land || .55);
      ctx.beginPath();
      for (let p = 0; p <= 22; p++) {
        const a = p / 22 * Math.PI * 2;
        const r = radius * (.66 + hash(p, island, seed) * .48);
        const x = cx + Math.cos(a) * r * 1.5;
        const y = cy + Math.sin(a) * r * .62;
        if (!p) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createRadialGradient(cx - 5, cy - 5, 1, cx, cy, radius * 1.4);
      const snow = (map.snow || 0) > .35;
      const jungle = (map.jungle || 0) > .35;
      g.addColorStop(0, snow ? '#c3c9bc' : (map.mountain || 0) > .35 ? '#8b8970' : jungle ? '#617957' : '#87916b');
      g.addColorStop(.55, snow ? '#89968a' : jungle ? '#405d43' : '#5c6b50');
      g.addColorStop(1, '#334c3d');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(178,197,156,.25)';
      ctx.lineWidth = .6;
      ctx.stroke();
    }
    ctx.globalAlpha = .13;
    ctx.strokeStyle = '#d3dec5';
    for (let y = 5; y < h; y += 7) {
      ctx.beginPath();
      for (let x = 0; x < w; x += 5) {
        const py = y + Math.sin(x * .12 + y + seed) * 1.2;
        if (!x) ctx.moveTo(x, py); else ctx.lineTo(x, py);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function animateAmbient() {
    const canvas = $('ambientCanvas');
    const ctx = canvas.getContext('2d');
    let particles = [];
    function resize() {
      canvas.width = Math.floor(innerWidth * Math.min(devicePixelRatio, 1.5));
      canvas.height = Math.floor(innerHeight * Math.min(devicePixelRatio, 1.5));
      particles = Array.from({ length: Math.min(70, Math.floor(innerWidth / 18)) }, (_, i) => ({
        x: hash(i, 1, 9) * canvas.width,
        y: hash(i, 2, 9) * canvas.height,
        r: 20 + hash(i, 3, 9) * 100,
        vx: .05 + hash(i, 4, 9) * .14,
        a: .012 + hash(i, 5, 9) * .025
      }));
    }
    resize();
    addEventListener('resize', resize);
    function frame(t) {
      if ($('menuScreen').classList.contains('hidden')) {
        animationId = requestAnimationFrame(frame);
        return;
      }
      const w = canvas.width, h = canvas.height;
      const bg = ctx.createRadialGradient(w * .58, h * .3, 0, w * .55, h * .45, w * .8);
      bg.addColorStop(0, '#223028');
      bg.addColorStop(.45, '#111b17');
      bg.addColorStop(1, '#080d0b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(155,174,145,.035)';
      ctx.lineWidth = 1;
      const grid = Math.max(45, w / 30);
      for (let x = 0; x < w; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      particles.forEach((p, i) => {
        p.x += p.vx;
        if (p.x - p.r > w) p.x = -p.r;
        const y = p.y + Math.sin(t * .00012 + i) * 20;
        const cloud = ctx.createRadialGradient(p.x, y, 0, p.x, y, p.r);
        cloud.addColorStop(0, `rgba(179,188,163,${p.a})`);
        cloud.addColorStop(1, 'rgba(80,95,80,0)');
        ctx.fillStyle = cloud;
        ctx.fillRect(p.x - p.r, y - p.r, p.r * 2, p.r * 2);
      });
      ctx.save();
      ctx.translate(w * .78, h * .49);
      ctx.rotate(-.16);
      ctx.strokeStyle = 'rgba(184,194,163,.035)';
      for (let ring = 0; ring < 10; ring++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, w * (.12 + ring * .018), h * (.17 + ring * .024), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      animationId = requestAnimationFrame(frame);
    }
    animationId = requestAnimationFrame(frame);
  }

  function openModal(html, className = '') {
    $('modal').className = `modal ${className}`;
    $('modalContent').innerHTML = html;
    $('modalBackdrop').classList.remove('hidden');
    $('modalContent').querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeModal));
  }
  function closeModal() { $('modalBackdrop').classList.add('hidden'); }

  function showCreateRoom() {
    const code = randomId().slice(0, 6);
    openModal(`<h2>创建战争房间</h2><p class="modal-subtitle">邀请同一台电脑上的另一个浏览器窗口加入战前频道</p><div class="room-code">${code}</div><div class="form-field">房间名称<input id="roomNameInput" maxlength="24" value="指挥官的作战室"></div><div class="modal-notice">当前版本提供本机房间与聊天同步。创建后会自动加入房间；跨电脑实时对战需要后续部署服务器。</div><button id="confirmCreateRoom" class="action-btn primary" style="width:100%">创建并加入</button>`);
    $('confirmCreateRoom').addEventListener('click', () => {
      menu.room = code;
      localStorage.setItem('war-smoke-room', code);
      initChatBus();
      updateRoomStatus();
      closeModal();
      addChatMessage({ system: true, text: `房间 ${code} 已创建`, channel: 'room' });
      openChat('room');
    });
  }

  function showJoinRoom() {
    openModal(`<h2>加入战争房间</h2><p class="modal-subtitle">输入六位房间代码进入共同聊天频道</p><div class="form-field">房间代码<input id="roomCodeInput" maxlength="6" placeholder="例如 A7K2P9" style="text-transform:uppercase;font:700 24px Rajdhani;letter-spacing:6px;text-align:center"></div><div class="modal-notice">本机房间使用浏览器广播通道同步消息，请确保另一个游戏窗口已经创建相同代码的房间。</div><button id="confirmJoinRoom" class="action-btn primary" style="width:100%">加入房间</button>`);
    $('roomCodeInput').focus();
    $('confirmJoinRoom').addEventListener('click', () => {
      const code = $('roomCodeInput').value.trim().toUpperCase();
      if (code.length !== 6) return;
      menu.room = code;
      localStorage.setItem('war-smoke-room', code);
      initChatBus();
      updateRoomStatus();
      closeModal();
      addChatMessage({ system: true, text: `已加入房间 ${code}`, channel: 'room' });
      openChat('room');
    });
  }

  function updateRoomStatus() {
    $('roomStatus').textContent = menu.room ? `房间 ${menu.room}` : '未加入房间';
  }

  function initChatBus() {
    if (chatBus) chatBus.close();
    chatBus = 'BroadcastChannel' in window ? new BroadcastChannel(`war-smoke-${menu.room || 'world'}`) : null;
    if (chatBus) chatBus.onmessage = (event) => receiveChat(event.data);
  }

  function openChat(channel) {
    if (channel) menu.channel = channel;
    if (menu.channel === 'room' && !menu.room) menu.channel = 'world';
    $$('.chat-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.channel === menu.channel));
    $('chatDrawer').classList.remove('hidden');
    menu.unread = 0;
    $('chatUnread').classList.add('hidden');
    renderChat();
  }

  function addChatMessage(message) {
    menu.messages.push({ ...message, at: message.at || Date.now() });
    if (menu.messages.length > 100) menu.messages.shift();
    renderChat();
  }

  function receiveChat(message) {
    if (!message || message.senderId === chatSenderId) return;
    addChatMessage(message);
    if ($('chatDrawer').classList.contains('hidden') || message.channel !== menu.channel) {
      menu.unread++;
      $('chatUnread').textContent = menu.unread;
      $('chatUnread').classList.remove('hidden');
    }
  }
  const chatSenderId = randomId();

  function sendChat(event) {
    event.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text) return;
    if (menu.channel === 'room' && !menu.room) {
      menu.channel = 'world';
      renderChat();
      return;
    }
    const message = { text, sender: '本地指挥官', senderId: chatSenderId, channel: menu.channel, room: menu.room };
    addChatMessage(message);
    if (chatBus) chatBus.postMessage(message);
    $('chatInput').value = '';
  }

  function renderChat() {
    const messages = menu.messages.filter((m) => (m.channel || 'world') === menu.channel);
    const root = $('chatMessages');
    root.innerHTML = messages.length ? '' : '<div class="chat-system">频道已就绪，向其他指挥官问好</div>';
    messages.forEach((message) => {
      if (message.system) {
        root.insertAdjacentHTML('beforeend', `<div class="chat-system">${esc(message.text)}</div>`);
        return;
      }
      const self = message.senderId === chatSenderId;
      const time = new Date(message.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      root.insertAdjacentHTML('beforeend', `<div class="chat-message${self ? ' self' : ''}"><div class="chat-meta">${esc(message.sender || '指挥官')} · ${time}</div><div class="chat-bubble">${esc(message.text)}</div></div>`);
    });
    root.scrollTop = root.scrollHeight;
  }

  // GAME_ENGINE
  const WORLD_W = 6400;
  const WORLD_H = 4000;
  const GRID_W = 160;
  const GRID_H = 100;
  const CELL_W = WORLD_W / GRID_W;
  const CELL_H = WORLD_H / GRID_H;
  const TAU = Math.PI * 2;
  const nationColors = ['#b8a66a', '#8d5d52', '#607f91', '#7f9160', '#8c6f94', '#b2784f', '#5d8b7b', '#a28c55', '#746c9a', '#a45f69', '#648b9b', '#8b9559', '#9d735e', '#5e8b6a', '#96708b', '#748fa7'];
  const difficultyConfig = {
    recruit: { name: '新兵', ai: .68, income: .75, interval: 8 },
    regular: { name: '老兵', ai: 1, income: 1, interval: 6 },
    veteran: { name: '精英', ai: 1.28, income: 1.3, interval: 4.8 },
    marshal: { name: '元帅', ai: 1.62, income: 1.65, interval: 3.6 }
  };
  const buildTypes = [
    { id: 'capital', name: '首都', icon: '★', cost: 5, category: '核心设施', desc: '在国家任意城市建立首都；没有首都无法生产军队与装备。' },
    { id: 'barracks', name: '陆军兵营', icon: '♟', cost: 180, category: '陆军设施', desc: '训练陆军并提升本地补给效率。' },
    { id: 'airfield', name: '空军基地', icon: '✈', cost: 320, category: '空军设施', desc: '部署航空兵并为返航飞机补给。' },
    { id: 'runway_light', name: '简易跑道', icon: '▭', cost: 300, width: 30, category: '空军设施', desc: '宽度30米，可供战斗机、无人机等轻型飞机起降。' },
    { id: 'runway_std', name: '标准跑道', icon: '▬', cost: 420, width: 45, category: '空军设施', desc: '宽度45米，可供运输机、攻击机起降。' },
    { id: 'runway_heavy', name: '重型跑道', icon: '▮', cost: 560, width: 60, category: '空军设施', desc: '宽度60米，可供轰炸机等重型飞机起降。' },
    { id: 'hangar', name: '飞机机库（掩体）', icon: '⌂', cost: 260, category: '空军设施', desc: '拱形钢筋掩体机库：停放在库内的飞机免受轰炸与攻击伤害（受到的伤害降低55%）；露天停机坪上的飞机没有这层保护。' },
    { id: 'apron', name: '飞机停机坪', icon: '⊞', cost: 240, category: '空军设施', desc: '水泥停机坪与黄色机位标志线：战斗机、直升机与无人机在此露天停放与整备（露天无掩体保护）。' },
    { id: 'helipad', name: '直升机停机坪', icon: 'Ⓗ', cost: 200, category: '空军设施', desc: '圆形停机坪与 H 标志：直升机、无人机起降与悬停整备的专属场地，直升机无需跑道即可在此作业。' },
    { id: 'port', name: '海军港口', icon: '⚓', cost: 340, category: '海军设施', desc: '在近岸水域建设，供海军生产与补给。' },
    { id: 'missile_pad', name: '导弹发射台（露天）', icon: '⌁', cost: 380, category: '战略设施', desc: '简易平台、管线与导轨，承载导弹并发射；护甲很低，被炮弹或导弹命中会引发导弹殉爆，并连锁波及殉爆范围内的其他露天导弹。' },
    { id: 'missile_silo', name: '导弹防御工事（发射井）', icon: '⬢', cost: 980, category: '战略设施', desc: '厚重混凝土掩体与翻盖井盖。内部导弹受工事保护，工事未被打爆前导弹不会被直接引爆；工事血量归零炸开后导弹才会殉爆。' },
    { id: 'radar', name: '预警雷达站', icon: '⌖', cost: 220, category: '战略设施', desc: '扩大视野并提高反间谍警戒。' },
    { id: 'weather_station', name: '天气预报中央局', icon: '☁', cost: 360, category: '战略设施', desc: '气象雷达与观测中枢：在右侧天气篮筐中预报未来7天天气（需先发射气象卫星解锁预报）。' },
    { id: 'satellite_factory', name: '卫星制造厂', icon: '⬡', cost: 520, category: '战略设施', desc: '研制与总装卫星的厂房：点击地图上的工厂购买生产气象卫星，卫星存入库存待发射。' },
    { id: 'satellite_pad', name: '卫星发射台', icon: '▲', cost: 460, category: '战略设施', desc: '运载火箭发射工位：将库存卫星发射入轨，解锁天气预报等太空能力。' },
    { id: 'supply', name: '后勤补给站', icon: '▣', cost: 150, category: '后勤设施', desc: '降低附近部队疲劳并提高恢复速度，为机械部队补充燃油。' },
    { id: 'oil_rig', name: '石油开采设备（抽油机）', icon: '⛽', cost: 160, category: '资源设施', desc: '开采石油必需的机械设备；建造在己方领土内尚未开采的油田附近（或点击油田购买安装），安装后油田持续产出石油，敌军可用导弹或部队摧毁它。' },
    { id: 'light_fort', name: '战壕防御阵地', icon: '◺', cost: 90, category: '防御设施', desc: '锯齿形战壕、沙袋胸墙与铁丝网构成的野战阵地，为周边防守部队提供18%防御加成。' },
    { id: 'bunker', name: '碉堡（宝塔式火力点）', icon: '♜', cost: 180, category: '防御设施', desc: '多层宝塔式钢筋混凝土碉堡，射界开阔、视野极佳，为周边防守部队提供24%防御加成。' },
    { id: 'heavy_fort', name: '重型堡垒工事', icon: '⬢', cost: 240, category: '防御设施', desc: '星形棱堡、城墙与箭楼构成的永备堡垒，为周边防守部队提供34%防御加成。' },
    { id: 'rail', name: '铁路轨道', icon: '▤', cost: 320, category: '交通设施', desc: '从首都铺设铁路到指定位置，火车往返快速运送油料物资，沿线陆军获得机动加成。' },
    { id: 'research', name: '科研中心', icon: '⚗', cost: 600, category: '战略设施', desc: '点击已建成的科研中心可研发新型装备与导弹；高级项目需要足够的工业工厂数量与经济体量支撑。' },
    { id: 'hospital', name: '野战医院', icon: '✚', cost: 160, category: '后勤设施', desc: '帮助休整中的部队恢复兵力。' },
    { id: 'intel', name: '反间谍中心', icon: '▤', cost: 240, category: '战略设施', desc: '提升搜捕高等级敌方间谍的概率。' },
    { id: 'steel', name: '钢铁冶炼厂', icon: '⚙', cost: 420, category: '工业设施', desc: '冶炼特种装甲钢板与舰船结构钢，产品交付后销入国库。', products: [{ name: '特种装甲钢板', kind: 'goods', cost: 180, time: 6, gold: 260, desc: '用于主战坦克与工事装甲的特种钢板。' }, { name: '舰船结构钢', kind: 'goods', cost: 260, time: 8, gold: 390, desc: '高强度舰体钢材，利润更高。' }] },
    { id: 'wheel', name: '航空轮毂制造厂', icon: '◎', cost: 480, category: '工业设施', desc: '制造飞机轮毂与起落架总成，是航空工业的基础配套工厂。', products: [{ name: '航空轮毂组件', kind: 'goods', cost: 220, time: 7, gold: 330, desc: '客机与战机通用的高强度轮毂组件。' }, { name: '起落架总成', kind: 'goods', cost: 280, time: 9, gold: 420, desc: '重型飞机起落架总成。' }] },
    { id: 'engine', name: '动力总成制造厂', icon: '⚙', cost: 560, category: '工业设施', desc: '制造坦克柴油动力包与航空涡扇发动机。', products: [{ name: '坦克柴油动力包', kind: 'goods', cost: 300, time: 8, gold: 440, desc: '大功率坦克发动机。' }, { name: '航空涡扇发动机', kind: 'goods', cost: 380, time: 10, gold: 560, desc: '战斗机与运输机用涡扇发动机。' }] },
    { id: 'armor', name: '装甲车辆总装厂', icon: '⛨', cost: 680, category: '工业设施', desc: '按订单总装主战坦克、步兵战车与自行火炮，下线后直接交付部队。', products: [{ name: '主战坦克', kind: 'unit', domain: 'army', match: '主战坦克', cost: 760, time: 16, desc: '交付一辆主战坦克至首都。' }, { name: '步兵战车', kind: 'unit', domain: 'army', match: '步兵战车|装甲车', cost: 520, time: 12, desc: '交付一辆步兵战车至首都。' }, { name: '自行火炮', kind: 'unit', domain: 'army', match: '自行火炮|火箭炮', cost: 660, time: 14, desc: '交付一辆自行火炮至首都。' }] },
    { id: 'aero', name: '航空器总装厂', icon: '✈', cost: 760, category: '工业设施', desc: '按订单总装战斗机、运输机与轰炸机，下线后交付部队（需配套跑道起降）。', products: [{ name: '战斗机', kind: 'unit', domain: 'air', match: '战斗机', cost: 860, time: 18, desc: '交付一架战斗机至首都。' }, { name: '运输机', kind: 'unit', domain: 'air', match: '运输机', cost: 980, time: 20, desc: '交付一架运输机至首都。' }, { name: '轰炸机', kind: 'unit', domain: 'air', match: '轰炸机', cost: 1200, time: 24, desc: '交付一架轰炸机至首都（需重型跑道）。' }] },
    { id: 'ship', name: '船舶制造厂', icon: '⚓', cost: 820, category: '工业设施', desc: '按订单建造驱逐舰、护卫舰与潜艇，下水后编入海军。', products: [{ name: '驱逐舰', kind: 'unit', domain: 'navy', match: '驱逐舰', cost: 1100, time: 22, desc: '交付一艘驱逐舰。' }, { name: '护卫舰', kind: 'unit', domain: 'navy', match: '护卫舰', cost: 760, time: 16, desc: '交付一艘护卫舰。' }, { name: '潜艇', kind: 'unit', domain: 'navy', match: '潜艇', cost: 980, time: 20, desc: '交付一艘潜艇。' }] },
    { id: 'chem', name: '化工材料厂', icon: '⚗', cost: 360, category: '工业设施', desc: '生产火箭推进剂与复合装甲材料，供军工体系使用。', products: [{ name: '火箭推进剂', kind: 'goods', cost: 200, time: 7, gold: 300, desc: '导弹与火箭发动机燃料。' }, { name: '复合装甲材料', kind: 'goods', cost: 260, time: 8, gold: 390, desc: '现代主战坦克复合装甲。' }] },
    { id: 'micro', name: '电子元件厂', icon: '▣', cost: 440, category: '工业设施', desc: '生产火控雷达芯片与军用通信模块。', products: [{ name: '火控雷达芯片', kind: 'goods', cost: 260, time: 8, gold: 400, desc: '有源相控阵雷达核心芯片。' }, { name: '军用通信模块', kind: 'goods', cost: 200, time: 6, gold: 300, desc: '战术数据链通信模块。' }] },
    { id: 'optics', name: '光学仪器厂', icon: '⌖', cost: 380, category: '工业设施', desc: '生产光电瞄准镜与红外夜视仪。', products: [{ name: '光电瞄准镜', kind: 'goods', cost: 180, time: 6, gold: 270, desc: '坦克与火炮用光电瞄准镜。' }, { name: '红外夜视仪', kind: 'goods', cost: 220, time: 7, gold: 340, desc: '夜战用红外成像仪。' }] },
    { id: 'ordnance', name: '弹药制造厂', icon: '⌁', cost: 400, category: '工业设施', desc: '生产导弹战斗部与大口径炮弹。', products: [{ name: '导弹战斗部', kind: 'goods', cost: 320, time: 9, gold: 480, desc: '各型导弹用高爆战斗部。' }, { name: '大口径炮弹', kind: 'goods', cost: 220, time: 6, gold: 330, desc: '155毫米与125毫米炮弹。' }] },
    { id: 'machinery', name: '精密机床厂', icon: '⚙', cost: 460, category: '工业设施', desc: '制造五轴精密机床与自动化装配线，是工业实力的核心。', products: [{ name: '五轴精密机床', kind: 'goods', cost: 360, time: 10, gold: 540, desc: '航空发动机叶片加工设备。' }, { name: '自动化装配线', kind: 'goods', cost: 440, time: 12, gold: 660, desc: '坦克与飞机总装线。' }] }
  ];
  const FACTORY_IDS = new Set(buildTypes.filter((b) => b.category === '工业设施').map((b) => b.id));
  // 人员编制：坦克 / 飞机 / 装甲车 / 火炮等机械装备必须有对应兵种驾驶，否则不能出动
  const CREW_DEFS = [
    { id: 'crew-tank', crewRole: 'tank', name: '坦克兵', category: '人员编制', icon: '⛨', cost: 120, count: 10, desc: '驾驶并操作主战坦克、履带战车；坦克无人驾驶无法出动。' },
    { id: 'crew-pilot', crewRole: 'pilot', name: '飞行员', category: '人员编制', icon: '✈', cost: 200, count: 10, desc: '驾驶战斗机、轰炸机、直升机与无人机；飞机无人驾驶无法升空。' },
    { id: 'crew-armor', crewRole: 'armor', name: '装甲兵', category: '人员编制', icon: '▣', cost: 100, count: 10, desc: '操作步兵战车、装甲输送车与补给车辆。' },
    { id: 'crew-gunner', crewRole: 'gunner', name: '炮兵', category: '人员编制', icon: '◎', cost: 90, count: 10, desc: '操作自行火炮、牵引火炮、火箭炮与防空系统。' }
  ];
  // 产业链：主战坦克 / 装甲车需要钢铁 + 动力；飞机需要航空轮毂 + 动力 + 空军基地，缺任一环节都无法生产
  const INDUSTRY_CHAINS = {
    tank: ['steel', 'engine'],
    armor: ['steel', 'engine'],
    gunner: ['steel', 'engine'],
    air: ['wheel', 'engine', 'airfield']
  };
  function crewRoleForLabel(label, domain, supply) {
    if (domain === 'air') return 'pilot';
    if (domain === 'sea' || supply) return '';
    if (/坦克/.test(label)) return 'tank';
    if (/装甲|战车|输送车/.test(label)) return 'armor';
    if (/火炮|榴弹|火箭炮|防空/.test(label)) return 'gunner';
    return '';
  }
  function missingIndustryChain(role, domain, player) {
    const key = domain === 'air' ? 'air' : (role === 'pilot' ? '' : role);
    const need = INDUSTRY_CHAINS[key];
    if (!need) return [];
    return need.filter((id) => !game.structures.some((s) => s.nationId === player.id && s.type === id && s.hp > 0))
      .map((id) => { const def = buildTypes.find((b) => b.id === id); return def ? def.name : id; });
  }
  const P5_IDS = ['cn', 'us', 'ru', 'gb', 'fr'];
  const UN_JOIN_POWER = 1800;
  const MISSILE_TYPES = [
    { id: 'scud', name: '飞毛腿-B', icon: '⌁', category: '近程弹道导弹', desc: '简易露天机动发射，成本低、射程短，适合战术打击。', range: 1600, attack: 260, chainRadius: 95, cost: 260, color: '#d9a15e', speed: 760, fx: 'fireball' },
    { id: 'iskander', name: '伊斯坎德尔-M', icon: '⌁', category: '战术弹道导弹', desc: '高精度战术导弹，爆炸威力较大，殉爆范围更广。', range: 2000, attack: 380, chainRadius: 115, cost: 420, color: '#e0b56d', speed: 1080, fx: 'shards' },
    { id: 'tomahawk', name: '战斧巡航导弹', icon: '⌁', category: '远程巡航导弹', desc: '白灰色细长弹体与折叠弹翼，低空巡航，射程远、精度高。', range: 3000, attack: 340, chainRadius: 105, cost: 480, color: '#c9c0a0', speed: 540, fx: 'column' },
    { id: 'df21', name: '东风-21D', icon: '⌁', category: '中程弹道导弹', desc: '机动发射中程弹道导弹，具备强大突防能力。', range: 2700, attack: 500, chainRadius: 145, cost: 680, color: '#e6c17b', speed: 1520, fx: 'mushroom' },
    { id: 'yars', name: '白杨-M', icon: '⌁', category: '洲际弹道导弹', desc: '公路机动洲际导弹，重型弹体，威力巨大。', range: 3800, attack: 700, chainRadius: 190, cost: 1150, color: '#d7b47a', speed: 1860, fx: 'mushroom' },
    { id: 'minuteman', name: '民兵-3', icon: '⌁', category: '洲际弹道导弹', desc: '井基洲际导弹，射程覆盖全球，适合发射井部署。', range: 4100, attack: 720, chainRadius: 195, cost: 1200, color: '#d9c08c', speed: 1960, fx: 'mushroom' },
    { id: 'df41', name: '东风-41', icon: '⌁', category: '洲际弹道导弹', desc: '机动发射洲际导弹，八轴重型发射车，威力与射程顶尖。', range: 4400, attack: 780, chainRadius: 210, cost: 1350, color: '#f0cf88', speed: 2150, fx: 'nuclear' }
  ];
  // 火箭（深空任务）：载重与航程不同
  const ROCKET_TYPES = [
    { id: 'kz1', name: '快舟一号甲', payload: 200, range: 'moon', cost: 620, desc: '小型固体火箭，仅够月球近距任务' },
    { id: 'cz5', name: '长征五号', payload: 800, range: 'moon+mars', cost: 1350, desc: '大型火箭，可执行月球与火星任务' },
    { id: 'starship', name: '星舰', payload: 2200, range: 'moon+mars', cost: 2600, desc: '超重型火箭，载重与航程顶尖' }
  ];
  const MISSION_CMDS = { orbit: ['展开气象观测'], moon: ['采集月球土壤', '拍摄月面照片', '月球背面勘探'], mars: ['采集火星土壤', '拍摄火星地表', '寻找水冰痕迹'] };
  const MISSION_REQ = { orbit: 0, moon: 180, mars: 650 };
  const RESEARCH_PROJECTS = [
    { id: 'f22', name: 'F-22战斗机', domainKey: 'air', weaponName: 'F-22猛禽', icon: '✈', category: '第五代隐身战斗机', specs: [['性能', '隐身超音速巡航 · 推力矢量'], ['吨位', '38 吨'], ['速度', '2.25 马赫'], ['航程', '2960 公里']], cost: 1800, days: 18, prodCost: 950, reqFactories: 1, reqEconomy: 500 },
    { id: 'j20', name: '歼-20威龙', domainKey: 'air', weaponName: '歼-20威龙', icon: '✈', category: '重型隐身战斗机', specs: [['性能', '远程截击 · 有源相控阵雷达'], ['吨位', '37 吨'], ['速度', '2.0 马赫'], ['航程', '5500 公里']], cost: 1700, days: 17, prodCost: 900, reqFactories: 1, reqEconomy: 500 },
    { id: 't99', name: '99A主战坦克', domainKey: 'army', weaponName: '99式主战坦克', icon: '⛨', category: '第三代主战坦克', specs: [['性能', '125毫米滑膛炮 · 主动防护'], ['吨位', '58 吨'], ['速度', '70 公里/时'], ['航程', '600 公里']], cost: 1500, days: 14, prodCost: 760, reqFactories: 1, reqEconomy: 450 },
    { id: 't055', name: '055型驱逐舰', domainKey: 'navy', weaponName: '055型驱逐舰', icon: '⚓', category: '万吨级导弹驱逐舰', specs: [['性能', '112单元垂发 · 双波段雷达'], ['吨位', '12500 吨'], ['速度', '30 节'], ['航程', '9300 公里']], cost: 2200, days: 24, prodCost: 1450, reqFactories: 2, reqEconomy: 800 },
    { id: 'y20', name: '运-20运输机', domainKey: 'air', weaponName: '运-20鲲鹏', icon: '▣', category: '大型军用运输机', specs: [['性能', '战略空运 · 可装载陆军与坦克'], ['吨位', '220 吨'], ['速度', '0.82 马赫'], ['航程', '7800 公里']], cost: 1600, days: 16, prodCost: 850, reqFactories: 1, reqEconomy: 500 },
    { id: 'carrier', name: '福特级航母', domainKey: 'navy', weaponName: '福特级航母', icon: '⚓', category: '核动力航空母舰', specs: [['性能', '电磁弹射 · 核动力'], ['吨位', '100000 吨'], ['速度', '30 节'], ['航程', '无限航程']], cost: 3000, days: 32, prodCost: 2400, reqFactories: 4, reqEconomy: 1400 },
    { id: 's400', name: 'S-400防空系统', domainKey: 'army', weaponName: 'S-400凯旋', icon: '⌖', category: '远程防空导弹系统', specs: [['性能', '远程区域防空 · 多目标拦截'], ['吨位', '46 吨'], ['速度', '60 公里/时'], ['射程', '400 公里']], cost: 1400, days: 12, prodCost: 640, reqFactories: 1, reqEconomy: 450 },
    { id: 'mis_iskander', name: '伊斯坎德尔-M', kind: 'missile', missileId: 'iskander', icon: '⌁', category: '战术弹道导弹', specs: [['外观特征', '单级固体弹体 · 机动发射车'], ['射程', '约 2000 公里'], ['爆炸伤害', '380'], ['殉爆范围', '115 米（衰减连锁）']], cost: 2200, days: 20, prodCost: 420, reqFactories: 1, reqEconomy: 600 },
    { id: 'mis_tomahawk', name: '战斧巡航导弹', kind: 'missile', missileId: 'tomahawk', icon: '⌁', category: '远程巡航导弹', specs: [['外观特征', '白灰色细长弹体 · 折叠弹翼 · 涡扇巡航'], ['射程', '约 3000 公里'], ['爆炸伤害', '340'], ['殉爆范围', '105 米（衰减连锁）']], cost: 2600, days: 24, prodCost: 480, reqFactories: 2, reqEconomy: 800 },
    { id: 'mis_df21', name: '东风-21D', kind: 'missile', missileId: 'df21', icon: '⌁', category: '中程弹道导弹', specs: [['外观特征', '两级固体弹体 · 再入机动弹头'], ['射程', '约 2700 公里'], ['爆炸伤害', '500'], ['殉爆范围', '145 米（衰减连锁）']], cost: 3000, days: 26, prodCost: 680, reqFactories: 2, reqEconomy: 900 },
    { id: 'mis_yars', name: '白杨-M', kind: 'missile', missileId: 'yars', icon: '⌁', category: '洲际弹道导弹', specs: [['外观特征', '重型三级固体弹体 · 八轴机动发射车'], ['射程', '约 3800 公里'], ['爆炸伤害', '700'], ['殉爆范围', '190 米（衰减连锁）']], cost: 4200, days: 34, prodCost: 1150, reqFactories: 4, reqEconomy: 1300 },
    { id: 'mis_minuteman', name: '民兵-3', kind: 'missile', missileId: 'minuteman', icon: '⌁', category: '洲际弹道导弹', specs: [['外观特征', '井基三级固体弹体 · 深埋发射井'], ['射程', '约 4100 公里'], ['爆炸伤害', '720'], ['殉爆范围', '195 米（衰减连锁）']], cost: 4400, days: 36, prodCost: 1200, reqFactories: 4, reqEconomy: 1400 },
    { id: 'mis_df41', name: '东风-41', kind: 'missile', missileId: 'df41', icon: '⌁', category: '洲际弹道导弹', specs: [['外观特征', '三级固体弹体 · 分导式弹头 · 重型机动发射车'], ['射程', '约 4400 公里'], ['爆炸伤害', '780'], ['殉爆范围', '210 米（衰减连锁）']], cost: 5200, days: 40, prodCost: 1350, reqFactories: 5, reqEconomy: 1600 }
  ];
  const STRATEGIC_TYPES = {
    farm: { name: '农田', icon: '❖', color: '#c7b46e', desc: '粮食产区，提供稳定税收与民心' },
    water: { name: '水源', icon: '◉', color: '#7fb4c0', desc: '水源地，提升民心稳定与人口恢复' },
    mine: { name: '矿脉', icon: '◆', color: '#c2a37a', desc: '战略矿产，提供金币与石油产出' },
    pass: { name: '隘口', icon: '⛰', color: '#b8a58a', desc: '交通要冲，提升防御与稳定' },
    port: { name: '港口', icon: '⚓', color: '#8db0c4', desc: '贸易港口，提供商路税收' }
  };
  const SPY_MISSIONS = [
    { id: 'prod', name: '窃取军备生产机密', desc: '潜入军工部门，获取对方正在筹备生产的装备文件，可在情报面板支付金币拦截。', timeMod: 0 },
    { id: 'funds', name: '窃取国库资金', desc: '转移对方国库黄金回国，行动时间稍长，风险较高。', timeMod: 4 },
    { id: 'sabotage', name: '破坏军工生产', desc: '在对方军工厂制造事故，拖延其生产进度并造成资金损失。', timeMod: 6 },
    { id: 'recon', name: '侦察兵力部署', desc: '查明对方军队数量、总兵力与领土规模，耗时较短。', timeMod: -3 }
  ];
  // 每局随机生成虚构地名（避免出现真实地名）
  let cityNames = [];
  function makeCityNames() {
    const pre = ['星', '砚', '云', '墨', '赤', '碧', '玄', '青', '苍', '紫', '岚', '汀', '陌', '麓', '溟', '霄', '澜', '桐', '榆', '松', '鹤', '雁', '泉', '涧', '嶂', '垣', '塬', '朔', '野', '枫'];
    const suf = ['川', '岭', '泽', '港', '山', '原', '门', '湾', '州', '城', '墟', '沙', '泊', '关', '渡', '坪', '滩', '峪'];
    const used = new Set();
    const out = [];
    let guard = 0;
    while (out.length < 120 && guard++ < 3000) {
      const n = pre[Math.floor(Math.random() * pre.length)] + suf[Math.floor(Math.random() * suf.length)];
      if (used.has(n)) continue;
      used.add(n);
      out.push(n);
    }
    return out;
  }

  function playerNation() { return game && game.nations.find((n) => n.isPlayer); }
  function getNation(id) { return game && game.nations.find((n) => n.id === id); }
  function selectedUnits() { return game ? game.units.filter((u) => game.selected.has(u.id) && u.manpower > 0) : []; }
  function getStructure(id) { return game && game.structures.find((s) => s.id === id); }
  function isLand(x, y) { return sampleHeight(x, y) > .02; }
  function terrainName(type) { return (D.terrainInfo && D.terrainInfo[type] && (D.terrainInfo[type].name || D.terrainInfo[type])) || ({ plain: '平原', hill: '丘陵', mountain: '山地', jungle: '丛林', desert: '沙漠', snow: '雪原', water: '海洋' }[type] || type); }
  function isAtWar(a, b) { const na = getNation(a), nb = getNation(b); return !!(na && nb && (na.wars[b] || nb.wars[a])); }
  function isAllied(a, b) { const na = getNation(a), nb = getNation(b); return !!(na && nb && na.alliances[b] && nb.alliances[a]); }
  function factoryCount(nation) { return game ? game.structures.filter((s) => s.nationId === nation.id && FACTORY_IDS.has(s.type)).length : 0; }
  function economyPower(nation) { return Math.round((game.landCounts[nation.id] || 0) * .9 + factoryCount(nation) * 160 + Math.sqrt(Math.max(0, nation.gold)) * 4); }
  function unitCombatPower(unit) {
    const ratio = unit.manpower / Math.max(1, unit.maxManpower);
    return Math.round(unit.attack * ratio * (1 + (unit.combatBonus || 0)) * clamp(1 - unit.fatigue * .006, .3, 1));
  }
  function shadeColor(hex, amount) {
    const clean = String(hex || '#8a8a6a').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
    const num = parseInt(full, 16);
    const r = clamp(((num >> 16) & 255) + amount, 0, 255), g = clamp(((num >> 8) & 255) + amount, 0, 255), b = clamp((num & 255) + amount, 0, 255);
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  }

  function valueNoise(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed);
    const c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  function fbm(x, y, seed) {
    let value = 0, amplitude = .55, frequency = 1, total = 0;
    for (let octave = 0; octave < 4; octave++) {
      value += valueNoise(x * frequency, y * frequency, seed + octave * 7) * amplitude;
      total += amplitude;
      frequency *= 2.03;
      amplitude *= .48;
    }
    return value / total;
  }

  function generateTerrain(mapConfig, seed) {
    const heights = new Float32Array((GRID_W + 1) * (GRID_H + 1));
    const moisture = new Float32Array(heights.length);
    const types = new Array(heights.length);
    // 类地球大陆轮廓：按真实世界的相对位置与大小勾勒各大洲与岛屿
    const landMasses = [
      // 北美洲
      [-.60, -.42, .17, .17], [-.46, -.35, .17, .15], [-.54, -.20, .09, .12], [-.44, -.24, .07, .09], [-.36, -.44, .10, .09],
      // 格陵兰
      [-.28, -.70, .10, .09], [-.24, -.62, .05, .05],
      // 南美洲
      [-.34, .16, .11, .14], [-.37, .34, .085, .15], [-.41, .52, .055, .10], [-.43, .60, .035, .06],
      // 欧洲
      [-.13, -.48, .10, .09], [-.04, -.39, .10, .08], [-.20, -.42, .06, .06], [-.24, -.36, .05, .05], [-.16, -.34, .05, .05],
      // 非洲
      [.01, -.07, .15, .10], [.05, .09, .115, .13], [.10, .27, .08, .13], [.11, .42, .055, .08], [.17, .39, .025, .05],
      // 亚洲
      [.36, -.49, .26, .14], [.52, -.42, .18, .13], [.47, -.31, .15, .10], [.30, -.35, .11, .09],
      [.38, .00, .085, .11], [.46, .06, .05, .08], [.57, .13, .085, .09], [.67, -.13, .05, .055], [.72, -.38, .03, .07], [.66, -.40, .025, .04],
      // 东南亚群岛
      [.62, .24, .10, .05], [.72, .29, .07, .045], [.80, .37, .03, .045], [.84, .54, .03, .05], [.76, .22, .04, .035],
      // 大洋洲
      [.68, .50, .135, .095], [.80, .62, .025, .045],
      // 冰岛及其他岛屿
      [-.36, -.55, .025, .02], [.28, -.20, .025, .03]
    ];
    if ((mapConfig.islands || 0) > .55) {
      for (let i = 0; i < 6; i++) landMasses.push([hash(i, 71, seed) * 1.5 - .75, hash(i, 72, seed) * 1.3 - .65, .018 + hash(i, 73, seed) * .03, .015 + hash(i, 74, seed) * .025]);
    }
    // 沙漠气候区：撒哈拉、阿拉伯、戈壁/中亚、澳洲内陆、北美西南、阿塔卡马、喀拉哈里
    const desertZones = [
      [0.02, -0.02, .17, .13], [0.22, 0.02, .095, .09], [0.42, -0.20, .14, .09],
      [0.69, 0.51, .14, .09], [-0.50, -0.24, .09, .075], [-0.35, 0.27, .04, .085], [0.09, 0.27, .08, .075]
    ];
    for (let gy = 0; gy <= GRID_H; gy++) {
      for (let gx = 0; gx <= GRID_W; gx++) {
        const index = gy * (GRID_W + 1) + gx;
        const nx = gx / GRID_W * 2 - 1, ny = gy / GRID_H * 2 - 1;
        let mass = -1;
        for (const m of landMasses) {
          const dx = (nx - m[0]) / m[2], dy = (ny - m[1]) / m[3];
          mass = Math.max(mass, 1 - Math.sqrt(dx * dx + dy * dy));
        }
        let desertMass = 0;
        for (const z of desertZones) {
          const dx = (nx - z[0]) / z[2], dy = (ny - z[1]) / z[3];
          desertMass = Math.max(desertMass, 1 - Math.sqrt(dx * dx + dy * dy));
        }
        const broad = fbm(gx / 23, gy / 23, seed);
        const detail = fbm(gx / 8, gy / 8, seed + 100);
        const mountainBoost = (mapConfig.mountain || .2) * detail * .26;
        let height = mass * .92 + (broad - .5) * .42 + (detail - .5) * .17 + mountainBoost + ((mapConfig.land || .55) - .55) * .12 - .125;
        if ((mapConfig.islands || 0) > .45) height -= .02 * (1 - mass);
        heights[index] = height;
        const wet = fbm(gx / 18 + 40, gy / 18 - 20, seed + 300);
        moisture[index] = wet;
        let type = 'plain';
        if (height <= .02) type = 'water';
        else if (Math.abs(ny) > .82 - (mapConfig.snow || .1) * .38 || (height > .83 && (mapConfig.snow || 0) > .25)) type = 'snow';
        else if (height > .66 - (mapConfig.mountain || .2) * .12) type = 'mountain';
        else if (desertMass > .06 && wet < .66 && height < .74) type = 'desert';
        else if (height > .37 || detail > .69 - (mapConfig.mountain || .2) * .18) type = 'hill';
        else if (wet > .61 - (mapConfig.jungle || .2) * .3 && Math.abs(ny) < .78) type = 'jungle';
        types[index] = type;
      }
    }
    game.terrain = { heights, moisture, types, seed };
    generateRivers(seed);
  }

  // 河流：从高山源头沿地势一路向下追踪到海洋，形成蜿蜒河道（世界图上的山川水系）
  const RIVER_NAMES = ['星川', '墨江', '苍河', '碧水', '沧澜江', '青岚河', '白泽川', '玄河', '云梦川', '碧落江', '赤水河', '松涛江'];
  function generateRivers(seed) {
    const { heights, types } = game.terrain;
    const gw = GRID_W, gh = GRID_H;
    const stride = gw + 1;
    const total = stride * (gh + 1);
    // 多源 BFS：求每格到海洋（水域）的格距，作为河流入海的导向
    const dist = new Int32Array(total).fill(-1);
    const queue = new Int32Array(total);
    let qh = 0, qt = 0;
    for (let gy = 0; gy <= gh; gy++) for (let gx = 0; gx <= gw; gx++) {
      const i = gy * stride + gx;
      if (types[i] === 'water') { dist[i] = 0; queue[qt++] = i; }
    }
    while (qh < qt) {
      const idx = queue[qh++];
      const gx = idx % stride, gy = (idx - gx) / stride;
      const d = dist[idx] + 1;
      if (gx > 0 && dist[idx - 1] < 0) { dist[idx - 1] = d; queue[qt++] = idx - 1; }
      if (gx < gw && dist[idx + 1] < 0) { dist[idx + 1] = d; queue[qt++] = idx + 1; }
      if (gy > 0 && dist[idx - stride] < 0) { dist[idx - stride] = d; queue[qt++] = idx - stride; }
      if (gy < gh && dist[idx + stride] < 0) { dist[idx + stride] = d; queue[qt++] = idx + stride; }
    }
    // 源头：山地高地优先，不足再补内陆高海拔地区
    const mountainSrc = [], otherSrc = [];
    for (let gy = 4; gy < gh - 4; gy += 2) {
      for (let gx = 4; gx < gw - 4; gx += 2) {
        const i = gy * stride + gx;
        if (types[i] === 'water' || dist[i] < 5) continue;
        if (types[i] === 'mountain' && heights[i] > .42) mountainSrc.push([gx, gy, heights[i] + dist[i] * .007]);
        else if (heights[i] > .45 && dist[i] > 8) otherSrc.push([gx, gy, heights[i] + dist[i] * .005]);
      }
    }
    mountainSrc.sort((a, b) => b[2] - a[2]);
    otherSrc.sort((a, b) => b[2] - a[2]);
    const picked = [];
    const pickFrom = (list, cap, gap) => {
      for (const s of list) {
        if (picked.length >= cap) break;
        if (picked.some((p) => Math.hypot(p[0] - s[0], p[1] - s[1]) < gap)) continue;
        picked.push(s);
      }
    };
    pickFrom(mountainSrc, 10, 10);
    if (picked.length < 14) pickFrom(otherSrc, 14, 9);
    const rivers = [];
    for (const [sx, sy] of picked) {
      let gx = sx, gy = sy;
      const pts = [];
      let guard = 0;
      while (guard++ < 420) {
        pts.push({ x: gx / gw * WORLD_W, y: gy / gh * WORLD_H });
        const ci = gy * stride + gx;
        if (types[ci] === 'water') break;
        const cur = dist[ci];
        if (cur <= 0) break;
        let best = null, bestScore = Infinity;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = gx + dx, ny = gy + dy;
          if (nx < 1 || ny < 1 || nx >= gw || ny >= gh) continue;
          const ni = ny * stride + nx;
          if (dist[ni] < 0 || dist[ni] >= cur) continue; // 只朝离海更近的格子流
          // 地势更低优先 + 轻微蜿蜒（确定性随机）
          const score = heights[ni] + (hash(gx * 7 + dx, gy * 5 + dy, seed + 911) - .5) * .09;
          if (score < bestScore) { bestScore = score; best = [nx, ny]; }
        }
        if (!best) break;
        gx = best[0]; gy = best[1];
      }
      if (pts.length >= 6 && types[gy * stride + gx] === 'water') rivers.push({ name: RIVER_NAMES[rivers.length % RIVER_NAMES.length], pts });
    }
    game.rivers = rivers;
  }

  function sampleHeight(x, y) {
    if (!game || !game.terrain) return 1;
    const gx = clamp(x / CELL_W, 0, GRID_W - .001), gy = clamp(y / CELL_H, 0, GRID_H - .001);
    const x0 = Math.floor(gx), y0 = Math.floor(gy), tx = gx - x0, ty = gy - y0;
    const stride = GRID_W + 1, h = game.terrain.heights;
    const a = h[y0 * stride + x0], b = h[y0 * stride + x0 + 1];
    const c = h[(y0 + 1) * stride + x0], d = h[(y0 + 1) * stride + x0 + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
  }

  function terrainAt(x, y) {
    if (!game || !game.terrain) return { type: 'plain', height: 1, moisture: .5 };
    const gx = clamp(Math.round(x / CELL_W), 0, GRID_W), gy = clamp(Math.round(y / CELL_H), 0, GRID_H);
    const index = gy * (GRID_W + 1) + gx;
    return { type: game.terrain.types[index], height: sampleHeight(x, y), moisture: game.terrain.moisture[index] };
  }

  // 高清地形贴图：6400×4000 与世界 1:1 像素，分块异步生成并回传进度
  async function renderTerrainTexture(onProgress) {
    const low = document.createElement('canvas');
    low.width = 6400;
    low.height = 4000;
    const ctx = low.getContext('2d');
    const W = low.width, H = low.height;
    const image = ctx.createImageData(W, H);
    const data = image.data;
    const seed = game.terrain.seed;
    const bases = {
      plain: [104, 124, 78], hill: [122, 120, 82], mountain: [138, 136, 120],
      jungle: [44, 88, 52], desert: [206, 176, 112], snow: [202, 210, 202]
    };
    const heights = game.terrain.heights, types = game.terrain.types;
    const stride = GRID_W + 1, cellCount = stride * (GRID_H + 1);
    // 预计算每个网格单元的基础色，避免逐像素查表
    const cellColors = new Float32Array(cellCount * 3);
    for (let i = 0; i < cellCount; i++) {
      const c = bases[types[i]] || [192, 180, 138];
      cellColors[i * 3] = c[0]; cellColors[i * 3 + 1] = c[1]; cellColors[i * 3 + 2] = c[2];
    }
    const smooth = (t) => t * t * (3 - 2 * t);
    // 内联双线性高度采样，替代逐像素调用 sampleHeight
    const hAt = (wx, wy) => {
      let gx = wx / CELL_W; gx = gx < 0 ? 0 : gx > GRID_W - .001 ? GRID_W - .001 : gx;
      let gy = wy / CELL_H; gy = gy < 0 ? 0 : gy > GRID_H - .001 ? GRID_H - .001 : gy;
      const xi = gx | 0, yi = gy | 0;
      const ux = smooth(gx - xi), uy = smooth(gy - yi);
      const iA = yi * stride + xi;
      const r1 = heights[iA] + (heights[iA + 1] - heights[iA]) * ux;
      const r2 = heights[iA + stride] + (heights[iA + stride + 1] - heights[iA + stride]) * ux;
      return r1 + (r2 - r1) * uy;
    };
    const gStepX = GRID_W / W, gStepY = GRID_H / H;
    const wStepX = WORLD_W / W, wStepY = WORLD_H / H;
    const chunkRows = 250;
    for (let py = 0; py < H; py++) {
      const y = py * wStepY;
      const gyf = py * gStepY;
      const y0 = gyf | 0;
      const ty = smooth(gyf - y0);
      const rowA = y0 * stride, rowB = rowA + stride;
      const colA0 = rowA * 3, colB0 = rowB * 3;
      for (let px = 0; px < W; px++) {
        const x = px * wStepX;
        const gx = px * gStepX;
        const x0 = gx | 0;
        const tx = smooth(gx - x0);
        const iA = rowA + x0, iB = rowB + x0;
        const ha = heights[iA] + (heights[iA + 1] - heights[iA]) * tx;
        const hb = heights[iB] + (heights[iB + 1] - heights[iB]) * tx;
        const h = ha + (hb - ha) * ty;
        const type = types[iA];
        let r, g, b;
        if (h <= .02) {
          const depth = clamp((.02 - h) * 1.9, 0, 1);
          const wave = Math.sin(x * .014 + y * .01) * 2.2 + Math.sin(x * .05 - y * .033) * 1.3 + Math.sin(x * .11 + y * .07) * .7;
          const shallow = clamp(1 - depth * 3.4, 0, 1);
          r = lerp(15, 50, shallow) - depth * 10 + wave * .9;
          g = lerp(50, 104, shallow) - depth * 22 + wave;
          b = lerp(66, 116, shallow) - depth * 22 + wave * 1.1;
          const shelf = clamp(1 - Math.abs(h - .02) / .02, 0, 1);
          r = lerp(r, 138, shelf * .4); g = lerp(g, 174, shelf * .38); b = lerp(b, 166, shelf * .34);
          if (Math.abs(h - .02) < .006) {
            const foam = .6 + valueNoise(x * .05, y * .05, seed + 7) * .4;
            r = lerp(r, 232, foam * .7); g = lerp(g, 230, foam * .7); b = lerp(b, 208, foam * .62);
          }
        } else {
          // 地形底色双线性平滑过渡（颜色已预计算），消除网格方块边界
          const cA = colA0 + x0 * 3, cB = colB0 + x0 * 3;
          const base = [
            lerp(lerp(cellColors[cA], cellColors[cA + 3], tx), lerp(cellColors[cB], cellColors[cB + 3], tx), ty),
            lerp(lerp(cellColors[cA + 1], cellColors[cA + 4], tx), lerp(cellColors[cB + 1], cellColors[cB + 4], tx), ty),
            lerp(lerp(cellColors[cA + 2], cellColors[cA + 5], tx), lerp(cellColors[cB + 2], cellColors[cB + 5], tx), ty)
          ];
          const altitude = clamp((h - .02) * .36, 0, .3);
          const light = clamp((hAt(x - 16, y - 11) - hAt(x + 16, y + 11)) * 2.05, -.24, .24);
          const micro = (valueNoise(x * .12, y * .12, seed + 31) - .5) * 12 + (hash(px, py, seed) - .5) * 8;
          const speck = valueNoise(x * .34, y * .34, seed + 77);
          const contourPhase = (h * 28 + valueNoise(x * .018, y * .018, seed + 5) * 1.4) % 1;
          const contour = h > .02 && contourPhase < .075 ? .9 : 1;
          r = (base[0] * (1 - altitude) + light * 118 + micro) * contour;
          g = (base[1] * (1 - altitude) + light * 110 + micro) * contour;
          b = (base[2] * (1 - altitude) + light * 92 + micro) * contour;
          if (type === 'plain') {
            const grass = valueNoise(x * .085, y * .085, seed + 211);
            const blade = (hash(px, py, seed + 212) - .5) * 16;
            r += (grass - .5) * 20 + blade * .55; g += (grass - .5) * 26 + blade * .85; b += (grass - .5) * 10 + blade * .3;
          }
          if (type === 'desert') {
            const dune = Math.sin(x * .021 + y * .036 + valueNoise(x * .016, y * .016, seed + 17) * 5.5) * 7
              + Math.sin(x * .058 - y * .016 + valueNoise(x * .03, y * .03, seed + 18) * 3) * 2.4;
            const grain = (hash(px, py, seed + 99) - .5) * 16;
            r += dune * 1.05 + grain; g += dune * .88 + grain * .84; b += dune * .5 + grain * .52;
          }
          if ((type === 'plain' || type === 'hill' || type === 'jungle') && speck > .62) {
            const forest = (speck - .62) / .38;
            r *= 1 - forest * .2; g *= 1 - forest * .08; b *= 1 - forest * .22;
          }
          if (type === 'jungle') {
            const canopy = valueNoise(x * .16, y * .16, seed + 233);
            const leaf = (hash(px, py, seed + 234) - .5) * 14;
            r += (canopy - .5) * 16 + leaf * .5; g += (canopy - .5) * 24 + leaf * .9; b += (canopy - .5) * 10 + leaf * .3;
          }
          if (type === 'mountain') {
            const ridge = Math.abs(valueNoise(x * .06, y * .06, seed + 141) - .5) * 2;
            const strata = valueNoise(x * .13, y * .045, seed + 142) - .5;
            const rock = (hash(px, py, seed + 143) - .5) * 12;
            r += (ridge - .5) * 24 + strata * 14 + rock; g += (ridge - .5) * 24 + strata * 13 + rock; b += (ridge - .5) * 21 + strata * 11 + rock;
          }
          if (type === 'mountain' && h > .8) {
            const snow = clamp((h - .8) * 3, 0, .68);
            r = lerp(r, 216, snow); g = lerp(g, 220, snow); b = lerp(b, 212, snow);
          }
          if (type === 'snow') {
            const sparkle = (hash(px, py, seed + 251) - .5) * 10;
            r += sparkle; g += sparkle; b += sparkle;
          }
          if (h < .05 && type !== 'desert') {
            const sand = clamp(1 - (h - .02) / .03, 0, 1) * .5;
            r = lerp(r, 190, sand); g = lerp(g, 182, sand); b = lerp(b, 140, sand);
          }
        }
        const index = (py * W + px) * 4;
        data[index] = clamp(r, 0, 255); data[index + 1] = clamp(g, 0, 255); data[index + 2] = clamp(b, 0, 255); data[index + 3] = 255;
      }
      if (py % chunkRows === chunkRows - 1) {
        ctx.putImageData(image, 0, 0, 0, py - chunkRows + 1, W, chunkRows);
        if (onProgress) onProgress(py / H);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    const rest = H % chunkRows;
    if (rest) ctx.putImageData(image, 0, 0, 0, H - rest, W, rest);
    // 河流：在贴图上描出沙洲河岸 + 水面 + 高光，随世界地图一起显示
    if (game.rivers && game.rivers.length) {
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const drawRiver = (river, width, style) => {
        ctx.beginPath();
        const pts = river.pts;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
      };
      for (const river of game.rivers) {
        drawRiver(river, 15, 'rgba(206,190,146,.5)');   // 河岸与沙洲
        drawRiver(river, 8.5, 'rgba(54,102,128,.92)');  // 河水
        drawRiver(river, 3, 'rgba(124,180,200,.5)');    // 水面反光
      }
      ctx.restore();
    }
    if (onProgress) onProgress(1);
    game.mapTexture = low;
    // 小地图低分辨率 mip：避免每 0.8 秒把 25.6M 像素全图缩小一次
    const mini = document.createElement('canvas');
    mini.width = 912; mini.height = 570;
    mini.getContext('2d').drawImage(low, 0, 0, 912, 570);
    game.mapTextureMini = mini;
  }

  // 高倍缩放下的地形细节层：草叶、沙丘波纹、丛林树冠、山岩雪顶、雪粒，随缩放自动加密
  function drawTerrainDetails(ctx, z) {
    if (z < .4 || !game.terrain) return;
    const seed = game.terrain.seed;
    const cell = 80;
    const margin = 70;
    const x0 = game.camera.x - margin, y0 = game.camera.y - margin;
    const x1 = game.camera.x + innerWidth / z + margin, y1 = game.camera.y + innerHeight / z + margin;
    const gx0 = Math.floor(x0 / cell), gx1 = Math.floor(x1 / cell), gy0 = Math.floor(y0 / cell), gy1 = Math.floor(y1 / cell);
    const density = clamp((z - .4) * 1.5, 0, 1);
    const count = 2 + Math.floor(density * 6);
    ctx.lineCap = 'round';
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const baseX = gx * cell, baseY = gy * cell;
        const cx = baseX + cell * .5, cy = baseY + cell * .5;
        if (cx < 0 || cy < 0 || cx > WORLD_W || cy > WORLD_H) continue;
        const terrain = terrainAt(cx, cy);
        const type = terrain.type;
        if (type === 'water') continue;
        if (type === 'plain') {
          ctx.lineWidth = 1.15 / z;
          for (let i = 0; i < count; i++) {
            const px = baseX + hash(gx * 31 + i, gy * 17 + i * 3, seed + 201) * cell;
            const py = baseY + hash(gx * 13 + i * 7, gy * 29 + i, seed + 202) * cell;
            const h3 = hash(gx + i * 11, gy + i * 5, seed + 203);
            const s = 4.5 + h3 * 5;
            ctx.strokeStyle = h3 > .52 ? 'rgba(136,168,92,.62)' : 'rgba(88,122,64,.58)';
            ctx.beginPath();
            ctx.moveTo(px - s * .32, py); ctx.quadraticCurveTo(px - s * .5, py - s * .6, px - s * .68, py - s * 1.05);
            ctx.moveTo(px, py); ctx.quadraticCurveTo(px + s * .04, py - s * .75, px + s * .12, py - s * 1.22);
            ctx.moveTo(px + s * .32, py); ctx.quadraticCurveTo(px + s * .5, py - s * .6, px + s * .68, py - s * .98);
            ctx.stroke();
            if (density > .45) {
              ctx.fillStyle = h3 > .72 ? 'rgba(224,212,132,.7)' : 'rgba(176,196,120,.55)';
              ctx.beginPath(); ctx.arc(px + s * .12, py - s * 1.25, 1.1, 0, TAU); ctx.fill();
            }
          }
        } else if (type === 'desert') {
          ctx.lineWidth = 1.05 / z;
          for (let i = 0; i < count; i++) {
            const px = baseX + hash(gx * 37 + i, gy * 19 + i, seed + 301) * cell;
            const py = baseY + hash(gx * 23 + i * 5, gy * 41 + i, seed + 302) * cell;
            const w = 9 + hash(gx + i, gy + i * 3, seed + 303) * 12;
            ctx.strokeStyle = 'rgba(232,204,142,.5)';
            ctx.beginPath(); ctx.moveTo(px - w, py); ctx.quadraticCurveTo(px, py - w * .42, px + w, py); ctx.stroke();
            if (density > .5) {
              ctx.strokeStyle = 'rgba(150,120,74,.35)';
              ctx.beginPath(); ctx.moveTo(px - w * .65, py + 2.6); ctx.quadraticCurveTo(px, py - w * .1, px + w * .65, py + 2.6); ctx.stroke();
            }
          }
        } else if (type === 'jungle') {
          for (let i = 0; i < count + 2; i++) {
            const px = baseX + hash(gx * 43 + i, gy * 31 + i * 7, seed + 401) * cell;
            const py = baseY + hash(gx * 17 + i * 3, gy * 47 + i, seed + 402) * cell;
            const h3 = hash(gx + i, gy + i * 9, seed + 403);
            const rr = 5.2 + h3 * 5.6;
            ctx.fillStyle = 'rgba(18,42,24,.55)';
            ctx.beginPath(); ctx.arc(px + 2.2, py + 3, rr, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(28,44,24,.7)'; ctx.lineWidth = 1.3 / z;
            ctx.beginPath(); ctx.moveTo(px, py + rr * .4); ctx.lineTo(px, py + rr * 1.2); ctx.stroke();
            ctx.fillStyle = h3 > .5 ? 'rgba(54,108,58,.82)' : 'rgba(40,88,48,.82)';
            ctx.beginPath(); ctx.arc(px, py, rr, 0, TAU); ctx.fill();
            ctx.fillStyle = 'rgba(108,158,86,.55)';
            ctx.beginPath(); ctx.arc(px - rr * .32, py - rr * .34, rr * .45, 0, TAU); ctx.fill();
            ctx.fillStyle = 'rgba(30,64,36,.45)';
            ctx.beginPath(); ctx.arc(px + rr * .35, py + rr * .3, rr * .36, 0, TAU); ctx.fill();
          }
        } else if (type === 'mountain') {
          for (let i = 0; i < count; i++) {
            const px = baseX + hash(gx * 29 + i, gy * 37 + i, seed + 501) * cell;
            const py = baseY + hash(gx * 19 + i * 3, gy * 43 + i, seed + 502) * cell;
            const h3 = hash(gx + i * 5, gy + i, seed + 503);
            const s = 6.5 + h3 * 8;
            ctx.fillStyle = 'rgba(58,62,56,.55)';
            ctx.beginPath(); ctx.moveTo(px, py - s); ctx.lineTo(px + s * .85, py + s * .62); ctx.lineTo(px - s * .85, py + s * .62); ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(108,110,98,.6)';
            ctx.beginPath(); ctx.moveTo(px, py - s); ctx.lineTo(px + s * .85, py + s * .62); ctx.lineTo(px + s * .12, py + s * .5); ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(230,234,228,.8)';
            ctx.beginPath(); ctx.moveTo(px, py - s); ctx.lineTo(px + s * .3, py - s * .32); ctx.lineTo(px - s * .3, py - s * .32); ctx.closePath(); ctx.fill();
            if (density > .4) {
              ctx.strokeStyle = 'rgba(30,32,28,.45)'; ctx.lineWidth = 1 / z;
              ctx.beginPath(); ctx.moveTo(px, py - s * .85); ctx.lineTo(px - s * .1, py + s * .45); ctx.stroke();
            }
          }
        } else if (type === 'hill') {
          ctx.lineWidth = 1.1 / z;
          for (let i = 0; i < count; i++) {
            const px = baseX + hash(gx * 33 + i, gy * 27 + i, seed + 601) * cell;
            const py = baseY + hash(gx * 21 + i * 3, gy * 39 + i, seed + 602) * cell;
            const w = 9 + hash(gx + i, gy + i * 3, seed + 603) * 9;
            ctx.strokeStyle = 'rgba(138,130,90,.46)';
            ctx.beginPath(); ctx.moveTo(px - w, py + 2); ctx.quadraticCurveTo(px, py - w * .52, px + w, py + 2); ctx.stroke();
          }
        } else if (type === 'snow') {
          for (let i = 0; i < count; i++) {
            const px = baseX + hash(gx * 39 + i, gy * 23 + i, seed + 701) * cell;
            const py = baseY + hash(gx * 27 + i * 3, gy * 33 + i, seed + 702) * cell;
            ctx.fillStyle = 'rgba(246,250,247,.8)';
            ctx.beginPath(); ctx.arc(px, py, 1.3 + density, 0, TAU); ctx.fill();
          }
        }
      }
    }
  }

  function randomLandPoint(margin = 100) {
    for (let attempt = 0; attempt < 1000; attempt++) {
      const x = margin + game.rng() * (WORLD_W - margin * 2);
      const y = margin + game.rng() * (WORLD_H - margin * 2);
      const terrain = terrainAt(x, y);
      if (terrain.height > .08 && terrain.type !== 'mountain') return { x, y };
    }
    return { x: WORLD_W / 2, y: WORLD_H / 2 };
  }

  function generateCitiesAndResources() {
    cityNames = makeCityNames();
    game.cities = [];
    const used = [];
    for (let i = 0; i < 58; i++) {
      let point = randomLandPoint(170);
      for (let attempt = 0; attempt < 80 && used.some((p) => dist(p, point) < 215); attempt++) point = randomLandPoint(170);
      used.push(point);
      game.cities.push({ id: `city-${i}`, ...point, name: cityNames[i % cityNames.length], population: Math.round(20 + game.rng() * 180) * 10000, destroyed: false });
    }
    game.towns = [];
    const townUsed = [];
    for (let i = 0; i < 120; i++) {
      let point = randomLandPoint(80);
      for (let attempt = 0; attempt < 50 && (used.some((p) => dist(p, point) < 125) || townUsed.some((p) => dist(p, point) < 100)); attempt++) point = randomLandPoint(80);
      townUsed.push(point);
      game.towns.push({ id: `town-${i}`, ...point, name: `${cityNames[(i * 11 + 5) % cityNames.length]}镇`, destroyed: false });
    }
    game.villages = [];
    const villageUsed = [];
    for (let i = 0; i < 235; i++) {
      let point = randomLandPoint(90);
      for (let attempt = 0; attempt < 40 && villageUsed.some((p) => dist(p, point) < 88); attempt++) point = randomLandPoint(90);
      villageUsed.push(point);
      game.villages.push({ id: `village-${i}`, ...point, name: `${cityNames[(i * 7 + 3) % cityNames.length]}${i % 2 ? '庄' : '村'}`, destroyed: false });
    }
    game.resourcePoints = [];
    const pointTypes = [['farm', 26], ['water', 18], ['mine', 22], ['pass', 14], ['port', 12]];
    let rpIndex = 0;
    for (const [type, count] of pointTypes) {
      for (let i = 0; i < count; i++) {
        let point = randomLandPoint(110);
        if (type === 'port') {
          for (let attempt = 0; attempt < 160; attempt++) {
            const candidate = randomLandPoint(110);
            let nearWater = false;
            for (let a = 0; a < 8; a++) if (!isLand(candidate.x + Math.cos(a / 8 * TAU) * 130, candidate.y + Math.sin(a / 8 * TAU) * 130)) { nearWater = true; break; }
            if (nearWater) { point = candidate; break; }
          }
        }
        if (type === 'pass') {
          for (let attempt = 0; attempt < 160; attempt++) {
            const candidate = randomLandPoint(110);
            const t = terrainAt(candidate.x, candidate.y);
            if (t.type === 'mountain' || t.type === 'hill') { point = candidate; break; }
          }
        }
        const baseName = cityNames[(rpIndex * 9 + 2) % cityNames.length];
        game.resourcePoints.push({ id: `point-${rpIndex++}`, type, ...point, name: `${baseName}${STRATEGIC_TYPES[type].name}`, ownerId: null });
      }
    }
    game.mountainPeaks = [];
    for (let gy = 2; gy < GRID_H - 2 && game.mountainPeaks.length < 85; gy += 2) {
      for (let gx = 2; gx < GRID_W - 2 && game.mountainPeaks.length < 85; gx += 2) {
        const x = gx * CELL_W, y = gy * CELL_H, t = terrainAt(x, y);
        if (t.type === 'mountain' && hash(gx, gy, game.terrain.seed + 99) > .8) {
          game.mountainPeaks.push({ x, y, elevation: Math.round((650 + Math.max(0, t.height) * 3900) / 10) * 10 });
        }
      }
    }
    // 山脉命名：挑选互相远离的高峰群作为山脉主峰（全虚构名称）
    game.mountainRanges = [];
    const rangeNames = ['苍岭山脉', '玄岳山脉', '星岫山脉', '云嶂山脉', '碧霄山脉', '赤岩山脉', '墨崖山脉', '青峦山脉'];
    const ranked = game.mountainPeaks.slice().sort((a, b) => b.elevation - a.elevation);
    for (const peak of ranked) {
      if (game.mountainRanges.length >= rangeNames.length) break;
      if (game.mountainRanges.some((r) => Math.hypot(r.x - peak.x, r.y - peak.y) < 760)) continue;
      game.mountainRanges.push({ name: rangeNames[game.mountainRanges.length], x: peak.x, y: peak.y, elevation: peak.elevation });
    }
    game.oilFields = [];
    for (let i = 0; i < 34; i++) {
      const point = randomLandPoint(120);
      game.oilFields.push({ id: `oil-${i}`, ...point, name: `${cityNames[(i * 13 + 4) % cityNames.length]}油田`, exploitedBy: null, structureId: null, rate: 3 + game.rng() * 3 });
    }
  }

  function ruinAt(x, y) {
    if (!game || !game.cities) return null;
    for (const city of game.cities) {
      if (city.destroyed && Math.hypot(city.x - x, city.y - y) < 82) return city;
    }
    return null;
  }

  // 连续领土网格：每个格子归属一个国家，渲染为带国界线的连续版图
  const TERR_W = 320;
  const TERR_H = 200;
  const TERR_CELL_W = WORLD_W / TERR_W;
  const TERR_CELL_H = WORLD_H / TERR_H;
  const TERR_SCALE = 16;
  const GLOBE_ZOOM = .18;
  const SPACE_ZOOM = .1; // 小于该缩放进入外太空视图（无限星空）

  function nationIndex(nationId) { return parseInt(String(nationId).split('-')[1], 10); }

  function gridIndexAt(x, y) {
    const cx = clamp(Math.floor(x / TERR_CELL_W), 0, TERR_W - 1);
    const cy = clamp(Math.floor(y / TERR_CELL_H), 0, TERR_H - 1);
    return cy * TERR_W + cx;
  }

  function ownerAt(x, y) {
    if (!game || !game.territoryGrid) return null;
    if (x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) return null;
    const v = game.territoryGrid[gridIndexAt(x, y)];
    return v ? `nation-${v - 1}` : null;
  }

  function canTakeCell(nationId, existingV) {
    if (!existingV) return true;
    const existing = getNation(`nation-${existingV - 1}`);
    if (!existing || existing.id === nationId) return true;
    const claimer = getNation(nationId);
    if (!claimer) return true;
    if (claimer.isPlayer) return true;
    // AI 不会主动吞并玩家的领土，除非被玩家宣战、攻击、越界或安插间谍激怒
    if (existing.isPlayer && !(claimer.provokedByPlayer || isAtWar(claimer.id, existing.id))) return false;
    return true;
  }

  // 扩张脉冲：占领领土时在地图上扩散一圈国色波纹（全局节流，避免刷屏）
  function pushExpandEffect(nationId, x, y) {
    if (!game || !game.effects) return;
    if (game.expandFxAt && game.time - game.expandFxAt < .4) return;
    game.expandFxAt = game.time;
    const nation = getNation(nationId);
    game.effects.push({ type: 'expand', x, y, age: 0, duration: 1.7, color: nation ? nation.color : '#c7a968', radius: 70 });
  }

  function claimTerritory(nationId, x, y, radius = 90) {
    if (!game || !game.territoryGrid || !isLand(x, y)) return 0;
    const idx = nationIndex(nationId);
    if (Number.isNaN(idx)) return 0;
    const seed = idx + 1;
    const cx0 = Math.floor((x - radius) / TERR_CELL_W), cx1 = Math.floor((x + radius) / TERR_CELL_W);
    const cy0 = Math.floor((y - radius) / TERR_CELL_H), cy1 = Math.floor((y + radius) / TERR_CELL_H);
    let claimed = 0;
    for (let cy = Math.max(0, cy0); cy <= Math.min(TERR_H - 1, cy1); cy++) {
      for (let cx = Math.max(0, cx0); cx <= Math.min(TERR_W - 1, cx1); cx++) {
        const px = (cx + .5) * TERR_CELL_W, py = (cy + .5) * TERR_CELL_H;
        const wobble = .82 + valueNoise(cx * .28, cy * .28, seed) * .36;
        if (Math.hypot(px - x, py - y) > radius * wobble) continue;
        if (!isLand(px, py)) continue;
        const i = cy * TERR_W + cx;
        if (game.territoryGrid[i] !== seed && canTakeCell(nationId, game.territoryGrid[i])) { game.territoryGrid[i] = seed; claimed++; }
      }
    }
    if (claimed) { game.territoryDirty = true; pushExpandEffect(nationId, x, y); }
    return claimed;
  }

  function addTerritory(nationId, x, y, radius = 100) { return claimTerritory(nationId, x, y, radius); }

  // 线条式扩张：沿部队行军路径画出一条连续走廊，扩张到哪线条就延伸到哪
  function claimCorridor(nationId, x1, y1, x2, y2, width = 70) {
    if (!game || !game.territoryGrid) return 0;
    const idx = nationIndex(nationId);
    if (Number.isNaN(idx)) return 0;
    const seed = idx + 1;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(len / 6));
    const half = Math.max(9, width * .5);
    let claimed = 0;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, x = lerp(x1, x2, t), y = lerp(y1, y2, t);
      const cx0 = Math.floor((x - half) / TERR_CELL_W), cx1 = Math.floor((x + half) / TERR_CELL_W);
      const cy0 = Math.floor((y - half) / TERR_CELL_H), cy1 = Math.floor((y + half) / TERR_CELL_H);
      for (let cy = Math.max(0, cy0); cy <= Math.min(TERR_H - 1, cy1); cy++) {
        for (let cx = Math.max(0, cx0); cx <= Math.min(TERR_W - 1, cx1); cx++) {
          const px = (cx + .5) * TERR_CELL_W, py = (cy + .5) * TERR_CELL_H;
          const wobble = .86 + valueNoise(cx * .32, cy * .32, seed) * .28;
          if (Math.hypot(px - x, py - y) > half * wobble) continue;
          if (!isLand(px, py)) continue;
          const i = cy * TERR_W + cx;
          if (game.territoryGrid[i] !== seed && canTakeCell(nationId, game.territoryGrid[i])) { game.territoryGrid[i] = seed; claimed++; }
        }
      }
    }
    if (claimed) { game.territoryDirty = true; pushExpandEffect(nationId, x2, y2); }
    return claimed;
  }

  function hasOwnTerritoryNear(nationId, x, y, radius = 180) {
    if (!game || !game.territoryGrid) return false;
    const idx = nationIndex(nationId) + 1;
    const cx0 = Math.max(0, Math.floor((x - radius) / TERR_CELL_W)), cx1 = Math.min(TERR_W - 1, Math.floor((x + radius) / TERR_CELL_W));
    const cy0 = Math.max(0, Math.floor((y - radius) / TERR_CELL_H)), cy1 = Math.min(TERR_H - 1, Math.floor((y + radius) / TERR_CELL_H));
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (game.territoryGrid[cy * TERR_W + cx] === idx) {
          const px = (cx + .5) * TERR_CELL_W, py = (cy + .5) * TERR_CELL_H;
          if (Math.hypot(px - x, py - y) <= radius) return true;
        }
      }
    }
    return false;
  }

  function transferTerritory(fromId, toId) {
    if (!game || !game.territoryGrid) return;
    const from = nationIndex(fromId) + 1, to = nationIndex(toId) + 1;
    for (let i = 0; i < game.territoryGrid.length; i++) if (game.territoryGrid[i] === from) game.territoryGrid[i] = to;
    game.territoryDirty = true;
  }

  function rebuildTerritoryCanvas() {
    if (!game || !game.territoryGrid) return;
    if (!game.territoryCanvas) {
      game.territoryCanvas = document.createElement('canvas');
      game.territoryCanvas.width = TERR_W * TERR_SCALE;
      game.territoryCanvas.height = TERR_H * TERR_SCALE;
    }
    const ctx = game.territoryCanvas.getContext('2d');
    const cw = TERR_W * TERR_SCALE, ch = TERR_H * TERR_SCALE, cs = TERR_SCALE;
    ctx.clearRect(0, 0, cw, ch);
    game.playerBorderPath = null;
    const grid = game.territoryGrid;
    const counts = {};
    // 收集每个国家的边界边，再连成闭环、做 Chaikin 曲线平滑，避免方格锯齿
    const edgeMaps = new Map();
    const addEdge = (v, x1, y1, x2, y2) => {
      let adj = edgeMaps.get(v);
      if (!adj) { adj = new Map(); edgeMaps.set(v, adj); }
      const k1 = `${x1},${y1}`, k2 = `${x2},${y2}`;
      if (!adj.has(k1)) adj.set(k1, []);
      if (!adj.has(k2)) adj.set(k2, []);
      adj.get(k1).push(k2);
      adj.get(k2).push(k1);
    };
    for (let cy = 0; cy < TERR_H; cy++) {
      for (let cx = 0; cx < TERR_W; cx++) {
        const v = grid[cy * TERR_W + cx];
        if (!v) continue;
        const nation = game.nations[v - 1];
        if (!nation) continue;
        counts[nation.id] = (counts[nation.id] || 0) + 1;
        const left = cx === 0 ? 0 : grid[cy * TERR_W + cx - 1];
        const right = cx === TERR_W - 1 ? 0 : grid[cy * TERR_W + cx + 1];
        const up = cy === 0 ? 0 : grid[(cy - 1) * TERR_W + cx];
        const down = cy === TERR_H - 1 ? 0 : grid[(cy + 1) * TERR_W + cx];
        if (left !== v) addEdge(v, cx, cy, cx, cy + 1);
        if (right !== v) addEdge(v, cx + 1, cy, cx + 1, cy + 1);
        if (up !== v) addEdge(v, cx, cy, cx + 1, cy);
        if (down !== v) addEdge(v, cx, cy + 1, cx + 1, cy + 1);
      }
    }
    const buildSmoothPath = (loops, scale = cs) => {
      const path = new Path2D();
      for (const loop of loops) {
        let pts = loop.map(([x, y]) => ({ x: x * scale, y: y * scale }));
        if (pts.length < 3) continue;
        const simplified = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
          if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) !== 0) simplified.push(b);
        }
        if (simplified.length >= 3) pts = simplified;
        for (let pass = 0; pass < 4; pass++) {
          const out = [];
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i], q = pts[(i + 1) % pts.length];
            out.push({ x: p.x * .75 + q.x * .25, y: p.y * .75 + q.y * .25 });
            out.push({ x: p.x * .25 + q.x * .75, y: p.y * .25 + q.y * .75 });
          }
          pts = out;
        }
        const n = pts.length;
        if (!n) continue;
        path.moveTo((pts[n - 1].x + pts[0].x) / 2, (pts[n - 1].y + pts[0].y) / 2);
        for (let i = 0; i < n; i++) {
          const p = pts[i], q = pts[(i + 1) % n];
          path.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
        }
        path.closePath();
      }
      return path;
    };
    const parseKey = (key) => key.split(',').map(Number);
    const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    edgeMaps.forEach((adj, v) => {
      const nation = game.nations[v - 1];
      if (!nation) return;
      const used = new Set();
      const loops = [];
      adj.forEach((neighbors, startKey) => {
        for (const first of neighbors) {
          const firstKey = edgeKey(startKey, first);
          if (used.has(firstKey)) continue;
          const loop = [];
          let prev = startKey, cur = first, guard = 0;
          used.add(firstKey);
          loop.push(parseKey(startKey));
          while (cur !== startKey && guard++ < 200000) {
            loop.push(parseKey(cur));
            const nexts = adj.get(cur) || [];
            let next = null;
            for (const cand of nexts) {
              if (cand === prev) continue;
              const key = edgeKey(cur, cand);
              if (!used.has(key)) { used.add(key); next = cand; break; }
            }
            if (!next) break;
            prev = cur; cur = next;
          }
          if (loop.length >= 4) loops.push(loop);
        }
      });
      if (!loops.length) return;
      const path = buildSmoothPath(loops);
      // 玩家国界额外保存一份世界坐标路径，用于每帧绘制流动巡逻点线
      if (nation.isPlayer) game.playerBorderPath = buildSmoothPath(loops, TERR_CELL_W);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.fillStyle = nation.color;
      ctx.globalAlpha = nation.isPlayer ? .1 : .065;
      ctx.fill(path, 'evenodd');
      ctx.strokeStyle = nation.color;
      ctx.globalAlpha = nation.isPlayer ? .14 : .09;
      ctx.lineWidth = nation.isPlayer ? 3.2 : 2.2;
      ctx.stroke(path);
      ctx.globalAlpha = nation.isPlayer ? .95 : .86;
      ctx.lineWidth = nation.isPlayer ? .95 : .68;
      ctx.stroke(path);
      ctx.strokeStyle = nation.isPlayer ? '#f8e8bb' : 'rgba(244,240,216,.55)';
      ctx.globalAlpha = nation.isPlayer ? .55 : .22;
      ctx.lineWidth = nation.isPlayer ? .32 : .22;
      ctx.stroke(path);
    });
    ctx.globalAlpha = 1;
    game.landCounts = counts;
    game.territoryDirty = false;
    game.territoryRebuiltAt = game.time;
    game.globeDirty = true;
  }

  function createNations() {
    const pool = D.countries.filter((c) => c.id !== menu.country.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(game.rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const selected = [menu.country, ...pool.slice(0, menu.bots)];
    // 保证联合国五常全部在场
    for (const id of P5_IDS) {
      if (selected.some((c) => c.id === id)) continue;
      const power = D.countries.find((c) => c.id === id);
      if (power) selected.push(power);
    }
    game.nations = selected.map((country, index) => ({
      id: `nation-${index}`, country, color: nationColors[index % nationColors.length], isPlayer: index === 0,
      gold: index === 0 ? (menu.mode.gold || 5000) : 4200,
      oil: index === 0 ? (menu.mode.oil || 1400) : 1200,
      alive: true, vassalOf: null, capitalId: null, spawn: null, aiTimer: game.rng() * 4,
      spyTimer: 45 + game.rng() * 60, aiDelay: 0, nextProduction: null, treaties: {}, relation: 0,
      wars: {}, alliances: {}, tension: 0, stability: 78, warSupport: 100, morale: 100, unrest: 0, embargoUntil: 0, occupation: 0, provokedByPlayer: false
    }));
    const starts = [];
    game.nations.forEach((nation, index) => {
      let city = game.cities[Math.floor(game.rng() * game.cities.length)];
      for (let attempt = 0; attempt < 300 && starts.some((p) => dist(p, city) < Math.min(850, 2200 / Math.sqrt(menu.bots + 1))); attempt++) city = game.cities[Math.floor(game.rng() * game.cities.length)];
      const point = { x: city.x, y: city.y };
      starts.push(point);
      nation.spawn = point;
      // 每局随机领土规模：核心 + 随机数量的外延地块
      const coreR = 185 + game.rng() * 110;
      claimTerritory(nation.id, point.x, point.y, coreR);
      const lobes = 3 + Math.floor(game.rng() * 4);
      for (let j = 0; j < lobes; j++) {
        const a = j / lobes * TAU + game.rng() * .5;
        claimTerritory(nation.id, point.x + Math.cos(a) * (95 + game.rng() * 45), point.y + Math.sin(a) * (85 + game.rng() * 45), 100 + game.rng() * 65);
      }
      if (index !== 0) {
        const capital = { id: `structure-${game.structureSerial++}`, type: 'capital', nationId: nation.id, x: city.x, y: city.y, cityId: city.id, hp: 1000, maxHp: 1000 };
        game.structures.push(capital);
        nation.capitalId = capital.id;
        city.isCapital = true; city.capitalOf = nation.id;
      } else {
        city.isHome = true;
      }
      const viceCity = game.cities.filter((c) => c !== city && !c.isCapital && !c.isVice).sort((a, b) => dist(a, city) - dist(b, city))[0];
      if (viceCity) { viceCity.isVice = true; viceCity.viceOf = nation.id; }
      const normal = D.unitTypes.find((u) => u.name.includes('普通陆军')) || D.unitTypes.find((u) => u.category !== '间谍');
      const logistics = D.unitTypes.find((u) => u.name.includes('后勤')) || normal;
      for (let j = 0; j < (index === 0 ? 3 : 4); j++) {
        createUnit(normal, nation, nation.spawn.x + (j - 1.5) * 82, nation.spawn.y + 100 + (j % 2) * 62, false);
      }
      if (index === 0) createUnit(logistics, nation, nation.spawn.x - 105, nation.spawn.y + 178, false);
      nation.nextProduction = randomProduction(nation);
    });
    const permanent = game.nations.filter((n) => P5_IDS.includes(n.country.id)).map((n) => n.id);
    game.un = { permanent, member: !!game.nations[0] && P5_IDS.includes(game.nations[0].country.id), permanentPlayer: !!game.nations[0] && P5_IDS.includes(game.nations[0].country.id), aidGiven: false };
  }

  function randomProduction(nation) {
    const domains = Object.keys(D.weapons);
    const domain = domains[Math.floor(game.rng() * domains.length)];
    const list = D.weapons[domain];
    const item = list[Math.floor(game.rng() * list.length)];
    return { name: item.name, domain, at: game.time + 30 + game.rng() * 55 };
  }

  function normalizeUnitData(data, domain) {
    const unitDomain = data.domain || domain || 'land';
    const label = `${data.name || ''}${data.category || ''}`;
    let runwayWidth = 0;
    if (unitDomain === 'air') {
      if (/直升机/.test(label)) runwayWidth = 0;
      else if (/轰炸机/.test(label)) runwayWidth = 60;
      else if (/运输机|攻击机/.test(label)) runwayWidth = 45;
      else runwayWidth = 30;
    }
    const transportCapacity = unitDomain === 'air' && /运输机/.test(label) ? (/运-20|C-17|C-5|安-124/.test(label) ? 2400 : 1800) : 0;
    return {
      name: data.name || '未命名部队', category: data.category || data.subcategory || '作战部队',
      domain: unitDomain, cost: Number(data.cost) || 100,
      manpower: Number(data.manpower) || (unitDomain === 'sea' ? 500 : unitDomain === 'air' ? 120 : 1000),
      attack: Number(data.attack) || 40, defense: Number(data.defense) || 35,
      speed: Number(data.speed) || (unitDomain === 'air' ? 150 : unitDomain === 'sea' ? 55 : 65),
      oilUse: Number(data.oilUse) || (/坦克|装甲|飞机|舰|潜艇|轰炸|战斗|运输/.test(data.name) ? .15 : .015),
      range: Number(data.range) || (unitDomain === 'air' ? 95 : unitDomain === 'sea' ? 90 : 48),
      icon: data.icon || (unitDomain === 'air' ? '✈' : unitDomain === 'sea' ? '⚓' : '♟'),
      desc: data.desc || '', level: data.level || 0, terrain: data.terrain || null,
      runwayWidth, transportCapacity
    };
  }

  function findSpawnPoint(x, y, domain) {
    if (domain === 'air') return { x, y };
    const valid = (px, py) => px >= 0 && py >= 0 && px <= WORLD_W && py <= WORLD_H && (domain === 'sea' ? !isLand(px, py) : isLand(px, py));
    if (valid(x, y)) return { x, y };
    for (let radius = 45; radius <= 450; radius += 45) {
      for (let i = 0; i < 16; i++) {
        const angle = i / 16 * TAU;
        const px = x + Math.cos(angle) * radius, py = y + Math.sin(angle) * radius;
        if (valid(px, py)) return { x: px, y: py };
      }
    }
    return null;
  }

  function createUnit(data, nation, x, y, charge = true, silent = false) {
    const stats = normalizeUnitData(data, data.domain);
    const spawn = findSpawnPoint(x, y, stats.domain);
    if (!spawn) { if (nation.isPlayer && !silent) toast('附近没有适合该军种的部署位置', 'error'); return null; }
    x = spawn.x;
    y = spawn.y;
    const label = stats.name + stats.category;
    const supplyFlag = /后勤|物资|补给/.test(label);
    const crewRole = crewRoleForLabel(label, stats.domain, supplyFlag);
    if (charge) {
      if (!nation.capitalId) { if (!silent) toast('必须先建立首都才能生产', 'error'); return null; }
      // 机械装备必须有配对兵种驾驶（坦克兵 / 飞行员 / 装甲兵 / 炮兵）
      if (nation.isPlayer && crewRole) {
        game.crew = game.crew || { tank: 0, pilot: 0, armor: 0, gunner: 0 };
        if ((game.crew[crewRole] || 0) < 1) {
          const def = CREW_DEFS.find((c) => c.crewRole === crewRole);
          if (!silent) toast(`缺少${def.name}：${stats.name} 是机械装备，无人驾驶无法出动，请先在军队面板训练${def.name}`, 'error');
          return null;
        }
        // 产业链检查：坦克 / 装甲 / 火炮 / 飞机缺任一环节都造不出来
        const missing = missingIndustryChain(crewRole, stats.domain, nation);
        if (missing.length) {
          if (!silent) toast(`产业链缺失：生产 ${stats.name} 还需要建造 ${missing.join('、')}`, 'error');
          return null;
        }
      }
      if (nation.gold < stats.cost) { if (nation.isPlayer && !silent) toast('国库金币不足', 'error'); return null; }
      nation.gold -= stats.cost;
      if (nation.isPlayer && crewRole) game.crew[crewRole] -= 1; // 消耗一名对应兵种驾驶
    }
    const mechanical = stats.domain === 'air' || stats.domain === 'sea' || /坦克|装甲|履带|自行火炮|火箭炮|防空/.test(label);
    const maxFuel = mechanical ? Math.round((stats.domain === 'air' ? 420 : stats.domain === 'sea' ? 620 : 340) + stats.manpower * .06) : 0;
    const vision = stats.domain === 'air' ? 220 : stats.domain === 'sea' ? 180 : /侦察/.test(label) ? 260 : /游击/.test(label) ? 170 : /坦克|装甲|履带|自行火炮/.test(label) ? 120 : 145;
    const expansionWidth = stats.domain === 'sea' ? 0 : stats.domain === 'air' ? 62 : /后勤|物资|补给/.test(label) ? 0 : /游击/.test(label) ? 26 : /骑兵/.test(label) ? 34 : /坦克|装甲|履带|自行火炮/.test(label) ? 56 : 40;
    const expansionRate = stats.domain === 'sea' ? 0 : stats.domain === 'air' ? .45 : /游击/.test(label) ? 1.15 : /骑兵/.test(label) ? 1 : /坦克|装甲|履带|自行火炮/.test(label) ? .8 : /后勤|物资|补给/.test(label) ? 0 : .9;
    const unit = {
      id: `unit-${game.unitSerial++}`, nationId: nation.id, name: stats.name, category: stats.category,
      domain: stats.domain, x, y, manpower: stats.manpower, maxManpower: stats.manpower,
      attack: stats.attack, defense: stats.defense, speed: stats.speed, oilUse: stats.oilUse,
      range: stats.range, icon: stats.icon, desc: stats.desc, level: stats.level, terrain: stats.terrain,
      path: [], fatigue: 0, resting: false, cooldown: game.rng(), expandDistance: 0,
      lastX: x, lastY: y, supply: /后勤|物资|补给/.test(label),
      logisticsOnly: /后勤|物资|补给/.test(label),
      guerrilla: /游击/.test(label), armor: /坦克|装甲|履带|自行火炮/.test(label),
      peacekeeper: !!data.peacekeeper || /和平部队/.test(label),
      escort: false, counterNation: null, counterUntil: 0,
      ammo: stats.domain === 'air' ? 100 : null, generalId: null, veteran: 0,
      fuel: maxFuel, maxFuel, mechanical, vision, expansionWidth, expansionRate,
      runwayWidth: stats.runwayWidth || 0, transportCapacity: stats.transportCapacity || (stats.domain === 'sea' ? 420 : 0), cargo: [],
      crewRole: nation.isPlayer ? crewRole : '', crewOk: true,
      autoTarget: null, autoTimer: 0, outOfFuel: false, prototype: false, combatBonus: 0, morale: 100
    };
    game.units.push(unit);
    return unit;
  }

  async function startGame() {
    if (startGame.running) return;
    if (window.Lobby && !window.Lobby.ensureTimeAllowed()) return;
    startGame.running = true;
    if (window.Lobby) { window.Lobby.hideForBattle(); window.Lobby.resetBattleFlags(); }
    // 应用账号的军队外观（每局开局生效：样式 + 颜色）
    if (window.Lobby && window.Lobby.getEquip) {
      const eq = window.Lobby.getEquip();
      if (eq) { menu.unitMark = eq.mark; menu.unitTint = eq.tint; }
    }
    $('startGameBtn').disabled = true;
    closeModal();
    $('chatDrawer').classList.add('hidden');
    const seed = Date.now() % 2147483647;
    game = {
      seed, rng: mulberry32(seed), time: 0, speed: 1, paused: false, lastFrame: performance.now(),
      dayLen: menu.size === 'large' ? 1200 : 600, // 一个游戏日（昼夜+日期+天气周期）：小队局10分钟 / 大队局20分钟
      victoryRule: menu.victoryRule || 'territory60', timeLimit: menu.timeLimit || 0, practice: !!menu.practice,
      nations: [], units: [], structures: [], effects: [], projectiles: [], spies: [], enemySpies: [], intel: [], missions: [],
      cities: [], villages: [], towns: [], resourcePoints: [], oilFields: [], mountainPeaks: [], mountainRanges: [], rivers: [], selected: new Set(), placement: null, panel: null,
      unitSerial: 1, structureSerial: 1, effectSerial: 1, territoryCount: 0,
      territoryGrid: new Int16Array(TERR_W * TERR_H), territoryCanvas: null, territoryDirty: true, territoryRebuiltAt: -10, landCounts: {},
      research: { projects: RESEARCH_PROJECTS.map((p) => ({ ...p, status: '未研发', progress: 0, testProgress: 0, built: 0 })) },
      unlockedMissiles: new Set(['scud']), factoryOrders: [], civilOrders: [], civilBoom: 0, chainQueue: [], crew: { tank: 0, pilot: 0, armor: 0, gunner: 0 }, un: { permanent: [], member: false, permanentPlayer: false, aidGiven: false },
      globeCanvas: null, globeDirty: true, factoryTarget: null, factoryUiAt: 0, unUiAt: 0,
      camera: { x: 0, y: 0, zoom: .42 }, pointer: { x: 0, y: 0, worldX: 0, worldY: 0 },
      routeMode: false, routeDraft: [], aiAccumulator: 0, uiAccumulator: 0, minimapAccumulator: 0,
      eventLog: [], gameEnded: false, __ended: false
    };
    if (window.Lobby) window.Lobby.onGameStart({ practice: game.practice, difficulty: menu.difficulty, mode: menu.practice ? 'practice' : 'quick' });
    menu.victoryRule = 'territory60'; menu.timeLimit = 0; menu.practice = false;
    // 清除上一局的本局限定内容：科研入武器库的武器与自定义导弹不带到新一局
    clearSessionWeapons();
    generateTerrain(menu.map, seed);
    $('loadBar').classList.remove('hidden');
    $('menuScreen').style.pointerEvents = 'none';
    await renderTerrainTexture((p) => { $('loadFill').style.width = `${Math.round(p * 100)}%`; });
    $('loadBar').classList.add('hidden');
    $('menuScreen').style.pointerEvents = '';
    $('menuScreen').classList.add('hidden');
    $('lobbyScreen').classList.add('hidden');
    $('gameScreen').classList.remove('hidden');
    generateCitiesAndResources();
    createNations();
    rebuildTerritoryCanvas();
    const player = playerNation();
    game.camera.x = clamp(player.spawn.x - innerWidth / game.camera.zoom / 2, 0, WORLD_W - innerWidth / game.camera.zoom);
    game.camera.y = clamp(player.spawn.y - innerHeight / game.camera.zoom / 2, 0, WORLD_H - innerHeight / game.camera.zoom);
    $('gameNationName').textContent = menu.country.name;
    const gameFlag = flagNode(menu.country);
    gameFlag.id = 'gameFlag';
    $('gameFlag').replaceWith(gameFlag);
    $$('.side-panel').forEach((p) => p.classList.add('hidden'));
    $('commandDock').classList.add('hidden');
    $('commandMenuBtn').classList.remove('active');
    resizeGameCanvas();
    updateGameUI(true);
    drawMinimap();
    toast(`万域争锋 · 你正在指挥${menu.country.name} · ${menu.mode.name} · ${menu.size === 'large' ? '大队局（一天20分钟）' : '小队局（一天10分钟）'}`, 'success');
    setTimeout(() => { if (game) toast(`金色国界区域为${player.country.name}领土，地图上已标注“我方领土”`); }, 500);
    setTimeout(() => { if (game && !player.capitalId) toast('请先点击左上角指挥菜单 → 建设 → 首都，再选择任意城市建都（5金币）'); }, 1400);
    game.lastFrame = performance.now();
    requestAnimationFrame(gameLoop);
  }

  // GAME_INTERACTION
  function openCatalog(panel) {
    if (!game) return;
    $('selectionPanel').classList.add('hidden');
    $('diplomacyPanel').classList.add('hidden');
    $('intelPanel').classList.add('hidden');
    $('researchPanel').classList.add('hidden');
    $('factoryPanel').classList.add('hidden');
    $('unPanel').classList.add('hidden');
    $('catalogPanel').classList.remove('hidden');
    $('commandDock').classList.add('hidden');
    $('commandMenuBtn').classList.remove('active');
    if (game.panel !== panel) {
      game.catalogFilter = '全部';
      game.catalogSearch = '';
      $('catalogSearch').value = '';
    }
    game.panel = panel;
    if (panel === 'weapons' && !game.weaponDomain) game.weaponDomain = 'army';
    renderCatalog();
  }

  function catalogSource() {
    if (game.panel === 'units') return [...CREW_DEFS, ...D.unitTypes];
    if (game.panel === 'weapons') return game.weaponDomain === 'missile' ? MISSILE_TYPES : [...(D.weapons[game.weaponDomain] || []), ...(game.weaponDomain === 'army' ? MINES : [])];
    if (game.panel === 'build') return buildTypes;
    return D.generals;
  }

  function renderCatalog() {
    const titles = { units: ['ARMED FORCES', '军队编制'], weapons: ['ORDNANCE', '武器军械库'], build: ['CONSTRUCTION', '战区建设'], generals: ['COMMANDERS', '历史将领'] };
    $('panelEyebrow').textContent = titles[game.panel][0];
    $('panelTitle').textContent = titles[game.panel][1];
    $('weaponDomainTabs').classList.toggle('hidden', game.panel !== 'weapons');
    if (game.panel === 'weapons') {
      const domains = { army: '陆军', navy: '海军', air: '空军', missile: '导弹' };
      $('weaponDomainTabs').innerHTML = Object.entries(domains).map(([id, name]) => `<button data-domain="${id}" class="${game.weaponDomain === id ? 'active' : ''}">${name} ${id === 'missile' ? MISSILE_TYPES.length : D.weapons[id].length}</button>`).join('');
      $$('#weaponDomainTabs button').forEach((button) => button.addEventListener('click', () => {
        game.weaponDomain = button.dataset.domain;
        game.catalogFilter = '全部';
        renderCatalog();
      }));
    }
    const source = catalogSource();
    // 部署数量选择（×1 / ×50 / ×100 / ×1000 / ×10000）
    const showCount = game.panel === 'units' || (game.panel === 'weapons' && game.weaponDomain !== 'missile');
    $('deployCountBar').classList.toggle('hidden', !showCount);
    if (showCount) {
      const count = game.deployCount || 1;
      $$('#deployCountBar button').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.count) === count);
        b.onclick = () => { game.deployCount = Number(b.dataset.count); renderCatalog(); };
      });
    }
    const categories = ['全部', ...new Set(source.map((item) => item.category || item.subcategory || item.style || item.branch || '其他'))];
    if (!categories.includes(game.catalogFilter)) game.catalogFilter = '全部';
    $('catalogFilters').innerHTML = categories.map((category) => `<button class="${game.catalogFilter === category ? 'active' : ''}" data-category="${esc(category)}">${esc(category)}</button>`).join('');
    $$('#catalogFilters button').forEach((button) => button.addEventListener('click', () => {
      game.catalogFilter = button.dataset.category;
      renderCatalog();
    }));
    const query = ($('catalogSearch').value || '').trim().toLowerCase();
    const filtered = source.filter((item) => {
      const category = item.category || item.subcategory || item.style || item.branch || '其他';
      return (game.catalogFilter === '全部' || game.catalogFilter === category) && (!query || `${item.name} ${category} ${item.desc || ''} ${item.skill || ''} ${item.style || ''}`.toLowerCase().includes(query));
    });
    $('catalogList').innerHTML = '';
    if (!filtered.length) $('catalogList').innerHTML = '<div class="empty-list">没有匹配的项目</div>';
    const fragment = document.createDocumentFragment();
    filtered.slice(0, 500).forEach((item) => {
      const originalIndex = source.indexOf(item);
      const button = document.createElement('button');
      const active = game.placement && game.placement.item === item;
      button.className = `catalog-item${active ? ' active' : ''}`;
      if (item.crewRole) {
        const trained = ((game.crew && game.crew[item.crewRole]) || 0);
        button.innerHTML = `<span class="unit-glyph">${esc(item.icon)}</span><span class="catalog-item-info"><strong>${esc(item.name)}<b class="tag-crew">编制 ${trained} 人</b></strong><small>${esc(item.desc)}</small><span class="mini-stats"><span>训练 +${item.count} 人 / 次</span><span>机械装备必须有对应兵种驾驶</span></span></span><span class="catalog-cost">${format(item.cost)}<small>金币</small></span>`;
      } else if (game.panel === 'generals') {
        button.innerHTML = `<span class="unit-glyph">★</span><span class="catalog-item-info"><strong>${esc(item.name)}</strong><small>${esc(item.country || '历史名将')} · ${esc(item.style || item.branch || '联合作战')}</small><span class="mini-stats"><span>${esc(item.skill || '指挥光环')}</span></span></span><span class="catalog-cost">150<small>任命</small></span>`;
      } else if (game.panel === 'build') {
        const isFactory = FACTORY_IDS.has(item.id);
        button.innerHTML = `<span class="unit-glyph">${esc(item.icon)}</span><span class="catalog-item-info"><strong>${esc(item.name)}</strong><small>${esc(item.category)} · ${esc(item.desc)}</small><span class="mini-stats"><span>${isFactory ? `可定制 ${item.products.length} 类产品` : '战区设施'}</span></span></span><span class="catalog-cost">${format(item.cost)}<small>金币</small></span>`;
      } else if (game.panel === 'weapons' && item.type === 'mine') {
        button.innerHTML = `<span class="unit-glyph">${esc(item.icon)}</span><span class="catalog-item-info"><strong>${esc(item.name)}</strong><small>${esc(item.category)} · ${esc(item.desc)}</small><span class="mini-stats"><span>伤害 ${item.damage}</span><span>触发 ${item.trigger}m</span><span>埋设于己方领土</span></span></span><span class="catalog-cost">${format(item.cost)}<small>金币</small></span>`;
      } else if (game.panel === 'weapons' && game.weaponDomain === 'missile') {
        const unlocked = game.unlockedMissiles.has(item.id);
        button.innerHTML = `<span class="unit-glyph">${esc(item.icon)}</span><span class="catalog-item-info"><strong>${esc(item.name)}${unlocked ? '' : ' · 未解锁'}</strong><small>${esc(item.category)} · ${esc(item.desc)}</small><span class="mini-stats"><span>射程 ${format(item.range)}</span><span>伤害 ${format(item.attack)}</span><span>殉爆 ${item.chainRadius}</span></span></span><span class="catalog-cost">${format(item.cost)}<small>${unlocked ? '发射' : '需科研'}</small></span>`;
      } else {
        const stats = normalizeUnitData(item, game.panel === 'weapons' ? ({ army: 'land', navy: 'sea', air: 'air', missile: 'missile' }[game.weaponDomain]) : 'land');
        const domainName = { land: '陆军', sea: '海军', air: '空军', missile: '导弹' }[stats.domain] || '军队';
        const label = `${stats.name}${stats.category}`;
        const sup = /后勤|物资|补给/.test(label);
        const role = /间谍/.test(label) ? '' : crewRoleForLabel(label, stats.domain, sup);
        const roleDef = role ? CREW_DEFS.find((c) => c.crewRole === role) : null;
        const trained = role ? ((game.crew && game.crew[role]) || 0) : 0;
        const missing = role ? missingIndustryChain(role, stats.domain, playerNation()) : [];
        const tagRes = item.sessionUnlock ? '<b class="tag-researched">已研发 · 可购买</b>' : '';
        const crewInfo = roleDef ? `<span class="${trained > 0 ? '' : 'warn'}">需${roleDef.name}（编制 ${trained}）</span>` : '';
        const chainInfo = role ? `<span class="${missing.length ? 'warn' : ''}">${missing.length ? `产业链缺：${esc(missing.join('、'))}` : '产业链完整 ✓'}</span>` : '';
        button.innerHTML = `<span class="unit-glyph">${esc(stats.icon)}</span><span class="catalog-item-info"><strong>${esc(item.name)}${tagRes}</strong><small>${esc(item.category || item.subcategory || domainName)}${item.level ? ` · ${item.level}级` : ''}</small><span class="mini-stats"><span>攻 ${Math.round(stats.attack)}</span><span>防 ${Math.round(stats.defense)}</span><span>速 ${Math.round(stats.speed)}</span>${crewInfo}${chainInfo}</span></span><span class="catalog-cost">${format(stats.cost)}<small>金币</small></span>`;
      }
      button.addEventListener('click', () => {
        if (item.crewRole) { trainCrew(item.crewRole); return; }
        chooseCatalogItem(item, originalIndex);
      });
      fragment.appendChild(button);
    });
    $('catalogList').appendChild(fragment);
    const footers = {
      units: '选择编制后点击己方领土部署；间谍需点击他国领土',
      weapons: game.weaponDomain === 'missile' ? '选择导弹后：点己方发射井/发射台=存入；点地图目标=直接发射（需已建造发射设施）' : '选择装备后点击己方区域部署，海军需部署在水域',
      build: '选择设施后点击己方领土；首都可选择任意城市',
      generals: '选择将领后点击进攻目标，拨付所需军种与武器即可出征'
    };
    $('catalogFooter').textContent = footers[game.panel];
  }

  function trainCrew(role) {
    const def = CREW_DEFS.find((c) => c.crewRole === role);
    const player = playerNation();
    if (!def || !player) return;
    if (!player.capitalId) { toast('必须先建立首都才能训练人员', 'error'); return; }
    if (player.gold < def.cost) { toast(`训练 ${def.name} 需要 ${format(def.cost)} 金币`, 'error'); return; }
    player.gold -= def.cost;
    game.crew = game.crew || { tank: 0, pilot: 0, armor: 0, gunner: 0 };
    game.crew[role] = (game.crew[role] || 0) + def.count;
    toast(`已训练 ${def.name} +${def.count}（当前编制 ${game.crew[role]} 人）：可驾驶对应机械装备`, 'success');
    if (game.panel) renderCatalog(); // 只有面板打开时才重绘
    updateGameUI(true);
  }

  function chooseCatalogItem(item) {
    let kind = game.panel;
    if (item.type === 'mine') kind = 'mine';
    if (game.panel === 'units' && (item.category === '间谍' || /间谍/.test(item.name))) kind = 'spy';
    if (game.panel === 'weapons' && game.weaponDomain === 'missile') {
      kind = 'missile';
      if (!game.unlockedMissiles.has(item.id)) { toast(`${item.name} 尚未解锁：请在科研中心完成研发、试射并量产列装`, 'error'); return; }
    }
    setPlacement(kind, item);
    renderCatalog();
  }

  function setPlacement(kind, item) {
    const weaponDomains = { army: 'land', navy: 'sea', air: 'air', missile: 'missile' };
    const domain = kind === 'missile' ? 'missile' : kind === 'weapons' ? weaponDomains[game.weaponDomain] : item.domain || (kind === 'units' || kind === 'spy' ? 'land' : null);
    game.placement = { kind, item, domain };
    game.routeMode = false;
    game.routeDraft = [];
    $('gameCanvas').classList.add('placing');
    $('gameCanvas').classList.remove('routing');
    $('placementHint').classList.remove('hidden');
    const hints = {
      units: `部署 ${item.name}：点击己方领土`, weapons: `部署 ${item.name}：点击己方区域`,
      build: `建设 ${item.name}：${item.id === 'capital' ? '点击任意城市' : '点击己方领土'}`,
      generals: `任命 ${item.name}：点击需要进攻的目标位置`,
      spy: `安插 ${item.name}：点击目标国家领土`, missile: `存储/发射 ${item.name}：点己方发射井或发射台存入，点地图目标直接发射`,
      mine: `埋设 ${item.name}：点击己方领土`
    };
    $('placementHint').querySelector('span').textContent = hints[kind] || '点击地图选择位置';
  }

  function cancelPlacement(silent = false) {
    if (!game) return;
    const had = !!game.placement;
    game.placement = null;
    $('gameCanvas').classList.remove('placing');
    $('placementHint').classList.add('hidden');
    if (game.panel) renderCatalog();
    if (had && !silent) toast('已取消部署，恢复鼠标指针');
  }

  function handlePlacement(x, y) {
    const placement = game.placement;
    if (!placement) return false;
    const player = playerNation();
    const { kind, item } = placement;
    if (kind === 'generals') {
      showGeneralMission(item, { x, y });
      return true;
    }
    if (kind === 'spy') {
      const targetId = ownerAt(x, y);
      const target = getNation(targetId);
      if (!target || target.isPlayer) { toast('请点击其他国家的领土安插间谍', 'error'); return true; }
      showSpyDeployment(item, target);
      return true;
    }
    if (kind === 'missile') {
      // 选中导弹后直接点击己方发射井 / 发射台 = 存储进去（存好就不动了）；发射时再点开设施进入发射模式
      if (!item.launcher) {
        const own = game.structures.find((s) => s.nationId === player.id && (s.type === 'missile_pad' || s.type === 'missile_silo') && s.hp > 0 && dist(s, { x, y }) < 30 / game.camera.zoom + 14);
        if (own) { storeMissileInto(own, item); return true; }
      }
      fireMissile(item, x, y);
      return true;
    }
    if (kind === 'satlaunch') {
      fireSatLaunch(x, y);
      return true;
    }
    if (kind === 'mine') {
      placeMine(item, x, y);
      return true;
    }
    if (kind === 'build') {
      placeBuilding(item, x, y);
      return true;
    }
    if (!player.capitalId) { toast('没有首都，无法生产。请先建设首都', 'error'); return true; }
    const domain = placement.domain || item.domain || 'land';
    if (domain === 'sea' && isLand(x, y)) { toast('海军必须部署在水域', 'error'); return true; }
    if (domain === 'land' && !isLand(x, y)) { toast('陆军不能部署在海洋', 'error'); return true; }
    const nearOwnTerritory = hasOwnTerritoryNear(player.id, x, y, 230);
    const validTerritory = domain === 'land' ? ownerAt(x, y) === player.id : nearOwnTerritory || ownerAt(x, y) === player.id;
    if (!validTerritory) { toast(domain === 'sea' ? '海军需部署在己方海岸附近水域' : '只能在己方控制区域部署部队', 'error'); return true; }
    if (domain === 'air') {
      const stats = normalizeUnitData(item, 'air');
      if (stats.runwayWidth > 0) {
        const runway = game.structures.find((s) => s.nationId === player.id && s.type.startsWith('runway') && (s.width || 0) >= stats.runwayWidth && dist(s, { x, y }) < 520);
        if (!runway) { toast(`没有可用跑道：${stats.name} 需要宽度不小于 ${stats.runwayWidth} 米的己方飞机跑道（建设栏建造）`, 'error'); return true; }
      }
    }
    const deployCount = Math.max(1, game.deployCount || 1);
    if (deployCount > 1) {
      // 批量部署：按黄金角螺旋散布，先预付全款避免中途失败
      const stats0 = normalizeUnitData(item, domain);
      const need = stats0.cost * deployCount;
      if (player.gold < need) { toast(`批量部署 ×${format(deployCount)} 需要 ${format(need)} 金币（当前 ${format(player.gold)}）`, 'error'); return true; }
      let ok = 0;
      for (let i = 0; i < deployCount; i++) {
        const ring = Math.floor(Math.sqrt(i));
        const ang = i * 2.39996;
        const px = x + Math.cos(ang) * ring * 24, py = y + Math.sin(ang) * ring * 24;
        const u = createUnit({ ...item, domain }, player, px, py, true, true);
        if (u) ok++;
        else break;
      }
      if (ok) {
        toast(`已批量部署 ${format(ok)} 支 ${item.name}（共花费 ${format(stats0.cost * ok)} 金币）`, 'success');
        game.effects.push({ type: 'deploy', x, y, age: 0, duration: 1.1, color: player.color });
        if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx('deploy');
        updateGameUI(true);
      }
      return true;
    }
    const unit = createUnit({ ...item, domain }, player, x, y, true);
    if (unit) {
      toast(`${unit.name} 已完成部署（右键可取消继续部署）`, 'success');
      game.effects.push({ type: 'deploy', x, y, age: 0, duration: 1.1, color: player.color });
      if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx('deploy');
      updateGameUI(true);
    }
    return true;
  }

  function placeBuilding(item, x, y) {
    const player = playerNation();
    if (item.id === 'capital') {
      const city = game.cities.reduce((best, c) => dist(c, { x, y }) < dist(best, { x, y }) ? c : best, game.cities[0]);
      if (dist(city, { x, y }) > 150) { toast('请点击地图上的城市建立首都', 'error'); return; }
      if (city.destroyed) { toast('该城市已被炸成废墟，无法建立首都，请选择其他城市', 'error'); return; }
      if (player.gold < item.cost) { toast('金币不足', 'error'); return; }
      const old = getStructure(player.capitalId);
      if (old) game.structures.splice(game.structures.indexOf(old), 1);
      game.cities.forEach((c) => { if (c.capitalOf === player.id) { c.isCapital = false; c.capitalOf = null; } });
      player.gold -= item.cost;
      const capital = { id: `structure-${game.structureSerial++}`, type: 'capital', nationId: player.id, x: city.x, y: city.y, cityId: city.id, hp: 1000, maxHp: 1000 };
      game.structures.push(capital);
      player.capitalId = capital.id;
      city.isCapital = true; city.capitalOf = player.id; city.isHome = false;
      claimTerritory(player.id, city.x, city.y, 155);
      const vice = game.cities.filter((c) => c !== city && !c.isCapital && !c.isVice).sort((a, b) => dist(a, city) - dist(b, city))[0];
      if (vice) { vice.isVice = true; vice.viceOf = player.id; }
      toast(`已在${city.name}建立首都${vice ? `，${vice.name}设为副首都` : ''}，军工生产现已解锁`, 'success');
      cancelPlacement();
      updateGameUI(true);
      return;
    }
    if (!player.capitalId) { toast('请先建立首都', 'error'); return; }
    if (ownerAt(x, y) !== player.id || !isLand(x, y)) { toast('设施只能建设在己方陆地领土', 'error'); return; }
    if (player.gold < item.cost) { toast('国库金币不足', 'error'); return; }
    if (item.id === 'port') {
      let coastal = false;
      for (let a = 0; a < TAU; a += Math.PI / 4) if (!isLand(x + Math.cos(a) * 100, y + Math.sin(a) * 100)) coastal = true;
      if (!coastal) { toast('海军港口需要建设在海岸附近', 'error'); return; }
    }
    const capital = getStructure(player.capitalId);
    if (item.id === 'rail') {
      if (!capital) { toast('铁路需要从首都开始铺设', 'error'); return; }
      if (dist(capital, { x, y }) < 90) { toast('铁路终点需离首都至少90米', 'error'); return; }
    }
    if (item.id === 'oil_rig') {
      const field = game.oilFields.filter((f) => !f.exploitedBy).sort((a, b) => dist(a, { x, y }) - dist(b, { x, y }))[0];
      if (!field || dist(field, { x, y }) > 130) { toast('石油开采设备需要建造在尚未开采的油田附近', 'error'); return; }
      player.gold -= item.cost;
      const rig = { id: `structure-${game.structureSerial++}`, type: 'oil_rig', nationId: player.id, x: field.x, y: field.y, hp: 260, maxHp: 260, fieldId: field.id };
      game.structures.push(rig);
      field.exploitedBy = player.id;
      field.structureId = rig.id;
      claimTerritory(player.id, field.x, field.y, 112);
      game.effects.push({ type: 'deploy', x: field.x, y: field.y, age: 0, duration: 1.2, color: player.color });
      toast(`抽油机安装完成，${field.name || '油田'}开始开采，每秒产出 ${field.rate.toFixed(1)} 石油`, 'success');
      updateGameUI(true);
      return;
    }
    player.gold -= item.cost;
    const isMissilePad = item.id === 'missile_pad', isMissileSilo = item.id === 'missile_silo';
    const hp = isMissileSilo ? 1400 : isMissilePad ? 260 : 600;
    const structure = { id: `structure-${game.structureSerial++}`, type: item.id, nationId: player.id, x, y, hp, maxHp: hp };
    if (item.width) structure.width = item.width;
    if (isMissilePad || isMissileSilo) structure.missileId = 'scud';
    if (item.id === 'rail') {
      structure.fromX = capital.x; structure.fromY = capital.y;
      structure.train = { t: 0, dir: 1, x: capital.x, y: capital.y, load: 0 };
    }
    game.structures.push(structure);
    game.effects.push({ type: 'deploy', x, y, age: 0, duration: 1.2, color: player.color });
    if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx('deploy');
    toast(`${item.name}建设完成`, 'success');
    if (item.id === 'rail') toast('铁路已通车，火车将往返首都运送油料并补给沿线部队');
    if (isMissilePad) toast('露天发射台已部署飞毛腿-B：点击发射台可更换导弹，露天导弹被击中会殉爆并连锁', 'success');
    if (isMissileSilo) toast('发射井已部署飞毛腿-B：厚重混凝土工事可为内部导弹提供55%减伤', 'success');
    if (FACTORY_IDS.has(item.id)) toast('点击地图上的工厂可打开定制生产面板，选择产品、数量并支付定金', 'success');
    updateGameUI(true);
  }

  // 选中导弹 → 点击发射井/发射台：把导弹「存」进去（存入后不再移动，直到点火发射）
  function storeMissileInto(structure, item) {
    const player = playerNation();
    const missile = MISSILE_TYPES.find((m) => m.id === (item.missileId || item.id)) || MISSILE_TYPES[0];
    if (!game.unlockedMissiles.has(missile.id)) { toast(`${missile.name} 尚未解锁：需在科研中心研发、试射并量产列装`, 'error'); return; }
    if (!structure.loadedMissiles) structure.loadedMissiles = [];
    if (structure.loadedMissiles.length >= 4) { toast('弹舱已满（最多 4 枚）', 'error'); return; }
    if (player.gold < missile.cost) { toast(`存储 ${missile.name} 需要 ${format(missile.cost)} 金币`, 'error'); return; }
    player.gold -= missile.cost;
    structure.loadedMissiles.push(missile.id);
    structure.missileId = missile.id;
    cancelPlacement(true);
    toast(`${missile.name} 已存入${structure.type === 'missile_silo' ? '发射井' : '发射台'}（弹舱 ${structure.loadedMissiles.length}/4）：之后点击该设施即可进入发射模式`, 'success');
    game.effects.push({ type: 'deploy', x: structure.x, y: structure.y, age: 0, duration: 1, color: '#e8c07a' });
    updateGameUI(true);
  }

  function fireMissile(item, x, y) {
    const player = playerNation();
    const missile = MISSILE_TYPES.find((m) => m.id === (item.missileId || item.id)) || MISSILE_TYPES[0];
    if (!game.unlockedMissiles.has(missile.id)) { toast(`${missile.name} 尚未解锁：需在科研中心研发、试射并量产列装`, 'error'); return; }
    let launch = item.launcher && item.launcher.hp > 0 ? item.launcher : null;
    if (!launch) {
      const launchers = game.structures.filter((s) => s.nationId === player.id && (s.type === 'missile_pad' || s.type === 'missile_silo') && s.hp > 0);
      if (!launchers.length) { toast('需要先在建设栏建造导弹发射台（露天）或导弹防御工事（发射井）', 'error'); return; }
      launch = launchers.reduce((best, s) => dist(s, { x, y }) < dist(best, { x, y }) ? s : best, launchers[0]);
    }
    if (dist(launch, { x, y }) > missile.range) { toast(`目标超出 ${missile.name} 射程（${Math.round(missile.range)}）`, 'error'); return; }
    // 已装填导弹发射不重复收费；未装填则现场购买
    const loadedList = launch.loadedMissiles || [];
    const loadedIdx = loadedList.indexOf(missile.id);
    if (loadedIdx >= 0) loadedList.splice(loadedIdx, 1);
    else {
      if (player.gold < missile.cost) { toast(`发射 ${missile.name} 需要 ${format(missile.cost)} 金币`, 'error'); return; }
      player.gold -= missile.cost;
    }
    launch.missileId = missile.id;
    game.projectiles.push({ id: `missile-${game.effectSerial++}`, nationId: player.id, name: missile.name, missileId: missile.id, fx: missile.fx, x: launch.x, y: launch.y, sx: launch.x, sy: launch.y, tx: x, ty: y, age: 0, duration: clamp(dist(launch, { x, y }) / (missile.speed || 850), .8, 6), attack: missile.attack, radius: 120 + missile.chainRadius * .55, chainRadius: missile.chainRadius, chainDepth: 0 });
    game.effects.push({ type: 'deploy', x: launch.x, y: launch.y, age: 0, duration: 1.4, color: '#e8c07a' });
    if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx('launch');
    toast(`${missile.name}已点火升空（弹舱剩余 ${loadedList.length}）`, 'success');
    updateGameUI(true);
  }

  function openMissileStructure(structure) {
    const player = playerNation();
    const isSilo = structure.type === 'missile_silo';
    if (!structure.loadedMissiles) structure.loadedMissiles = [];
    const loadCards = MISSILE_TYPES.map((m) => {
      const unlocked = game.unlockedMissiles.has(m.id);
      const loaded = structure.loadedMissiles.filter((id) => id === m.id).length;
      return `<div class="factory-product"><strong>${esc(m.name)}${loaded ? ` · 已装填${loaded}枚` : ''}${unlocked ? '' : ' · 未解锁'}</strong><small>${esc(m.category)} · 射程 ${format(m.range)} · 伤害 ${format(m.attack)} · 殉爆 ${m.chainRadius}m · 弹速 ${m.speed || 850} · 单价 ${format(m.cost)} 金</small>${unlocked ? `<button class="action-btn missile-load" data-id="${m.id}">装填入${isSilo ? '发射井' : '发射台'}（${format(m.cost)} 金）</button>` : '<p class="command-note">需在科研中心完成研发、试射并量产列装后解锁。</p>'}</div>`;
    }).join('');
    const readyCards = structure.loadedMissiles.length
      ? structure.loadedMissiles.map((id, i) => {
        const m = MISSILE_TYPES.find((x) => x.id === id) || MISSILE_TYPES[0];
        return `<div class="factory-product"><strong>${esc(m.name)} · 第${i + 1}枚</strong><small>待发状态</small><br><button class="action-btn primary missile-fire" data-id="${m.id}">点火发射 → 出现瞄准线</button></div>`;
      }).join('')
      : '<p class="command-note">弹舱为空：请先在上方装填导弹。</p>';
    openModal(`<h2>${isSilo ? '导弹防御工事（发射井）' : '导弹发射台（露天）'}</h2><p class="modal-subtitle">耐久 ${Math.round(structure.hp)} / ${Math.round(structure.maxHp || 0)} · 弹舱 ${structure.loadedMissiles.length}/4</p><div class="modal-notice">${isSilo ? '厚重混凝土掩体提供55%减伤：工事未被摧毁前，内部导弹不会被直接引爆。' : '露天发射台护甲很低：被命中会立刻殉爆并连锁周围弹药（每次衰减28%，最多3层）。流程：先装填 → 再点火 → 地图上出现瞄准线 → 点哪打哪。'}</div><h3 class="modal-sub">① 装填弹药</h3><div class="spy-missions">${loadCards}</div><h3 class="modal-sub">② 弹舱 · 发射</h3><div class="spy-missions">${readyCards}</div>`);
    $$('.missile-load').forEach((btn) => btn.addEventListener('click', () => {
      const m = MISSILE_TYPES.find((x) => x.id === btn.dataset.id);
      if (!m) return;
      if (structure.loadedMissiles.length >= 4) { toast('弹舱已满（最多4枚）', 'error'); return; }
      if (!game.unlockedMissiles.has(m.id)) { toast(`${m.name} 尚未解锁`, 'error'); return; }
      if (player.gold < m.cost) { toast(`装填 ${m.name} 需要 ${format(m.cost)} 金币`, 'error'); return; }
      player.gold -= m.cost;
      structure.loadedMissiles.push(m.id);
      toast(`${m.name} 已装填（弹舱 ${structure.loadedMissiles.length}/4）`, 'success');
      closeModal(); openMissileStructure(structure); updateGameUI(true);
    }));
    $$('.missile-fire').forEach((btn) => btn.addEventListener('click', () => {
      const m = MISSILE_TYPES.find((x) => x.id === btn.dataset.id);
      if (!m) return;
      closeModal();
      game.weaponDomain = 'missile';
      setPlacement('missile', { ...m, missileId: m.id, domain: 'missile', launcher: structure });
      toast(`${m.name} 点火准备：点击地图选择打击目标，瞄准线将实时显示（右键取消）`);
    }));
  }

  // 卫星制造厂 / 卫星发射台：购买卫星、发射入轨
  function openSpaceStructure(structure) {
    const player = playerNation();
    if (structure.type === 'satellite_factory') {
      openModal(`<h2>卫星制造厂</h2><p class="modal-subtitle">研制、总装与测试卫星；库存卫星需在卫星发射台发射入轨。当前库存：${game.satStock || 0} 颗</p><div class="factory-product"><strong>气象卫星</strong><small>入轨后解锁天气预报中央局的未来7天预报能力（右侧天气篮筐）</small><br><button class="action-btn" id="buySat">生产气象卫星（450 金币）</button></div>`);
      const btn = $('buySat');
      if (btn) btn.addEventListener('click', () => {
        if (player.gold < 450) { toast('金币不足：生产气象卫星需要 450 金币', 'error'); return; }
        player.gold -= 450;
        game.satStock = (game.satStock || 0) + 1;
        toast(`气象卫星已总装下线（库存 ${game.satStock} 颗），请运往卫星发射台发射`, 'success');
        game.eventLog.push('气象卫星总装完成');
        closeModal(); updateGameUI(true);
      });
    } else {
      // 航天发射中心：气象卫星 + 火箭库 + 月球/火星深空任务
      game.rockets = game.rockets || [];
      const stock = game.satStock || 0;
      const orbitCard = `<div class="factory-product"><strong>近地轨道 · 气象卫星</strong><small>库存卫星 ${stock} 颗 · 入轨后解锁天气预报（顶部天气按钮）</small><br><button class="action-btn primary mission-go" data-target="orbit" ${stock ? '' : 'disabled'}>进入发射瞄准（气象卫星）</button></div>`;
      const rocketCards = ROCKET_TYPES.map((r) => {
        const n = game.rockets.filter((id) => id === r.id).length;
        return `<div class="factory-product"><strong>${esc(r.name)}</strong><small>载重 ${r.payload}kg · ${r.range === 'moon' ? '仅月球航程' : '月球/火星航程'} · ${esc(r.desc)}<br>造价 ${format(r.cost)} 金 · 库存 ${n}</small><br><button class="action-btn rocket-buy" data-id="${r.id}">购买入库（${format(r.cost)} 金）</button></div>`;
      }).join('');
      const missionCards = ['moon', 'mars'].map((t) => {
        const cmds = MISSION_CMDS[t];
        const options = game.rockets.map((id, i) => {
          const r = ROCKET_TYPES.find((x) => x.id === id);
          return r ? `<option value="${i}">${esc(r.name)}（载重${r.payload}kg）</option>` : '';
        }).join('');
        return `<div class="factory-product"><strong>${t === 'moon' ? '月球任务' : '火星任务'} · 需求载重 ${MISSION_REQ[t]}kg</strong><small>探测器命令：</small><br>
          <select id="cmd-${t}" class="mission-select">${cmds.map((c) => `<option>${c}</option>`).join('')}</select>
          <select id="rocket-${t}" class="mission-select">${options || '<option value="">无库存火箭，请先购买</option>'}</select>
          <br><button class="action-btn primary mission-go" data-target="${t}" ${options ? '' : 'disabled'}>进入发射瞄准</button></div>`;
      }).join('');
      openModal(`<h2>卫星发射台 · 航天发射中心</h2><p class="modal-subtitle">耐久 ${Math.round(structure.hp)} / ${Math.round(structure.maxHp || 0)} · 在轨卫星 ${game.satOrbit ? 1 : 0} · 火箭库存 ${game.rockets.length}</p><div class="modal-notice">流程：准备卫星/购买火箭 → 进入发射瞄准（出现引力弹道弧线与距离）→ 点击地图确认（太空视图可直接点击月球/火星）→ 火箭升空。弹道受引力牵制自动弯曲；载重不足任务需求时成功率大幅下降。</div>
      <h3 class="modal-sub">① 气象卫星（近地轨道）</h3><div class="spy-missions">${orbitCard}</div>
      <h3 class="modal-sub">② 火箭库（载重与航程不同）</h3><div class="spy-missions">${rocketCards}</div>
      <h3 class="modal-sub">③ 深空任务（月球 / 火星）</h3><div class="spy-missions">${missionCards}</div>`);
      $$('.rocket-buy').forEach((btn) => btn.addEventListener('click', () => {
        const r = ROCKET_TYPES.find((x) => x.id === btn.dataset.id);
        if (!r) return;
        if (player.gold < r.cost) { toast(`购买 ${r.name} 需要 ${format(r.cost)} 金币`, 'error'); return; }
        player.gold -= r.cost;
        game.rockets.push(r.id);
        toast(`${r.name} 已入库（火箭库存 ${game.rockets.length} 枚）`, 'success');
        game.eventLog.push(`${r.name}交付入库`);
        closeModal(); openSpaceStructure(structure); updateGameUI(true);
      }));
      $$('.mission-go').forEach((btn) => btn.addEventListener('click', () => {
        const target = btn.dataset.target;
        let rocketId = null;
        let cmd = MISSION_CMDS[target][0];
        if (target === 'orbit') {
          if (!game.satStock) { toast('没有库存气象卫星：请先在卫星制造厂生产', 'error'); return; }
        } else {
          const sel = $(`rocket-${target}`);
          const cmdSel = $(`cmd-${target}`);
          if (!sel || sel.value === '') { toast('没有可用火箭：请先在火箭库购买', 'error'); return; }
          rocketId = game.rockets[Number(sel.value)];
          if (cmdSel) cmd = cmdSel.value;
          if (!ROCKET_TYPES.find((r) => r.id === rocketId)) return;
        }
        closeModal();
        setPlacement('satlaunch', { launcher: structure, target, rocketId, cmd });
        toast('发射瞄准中：点击地图任意位置确认弹道（太空视图可点击月球/火星，右键取消）');
      }));
    }
  }

  // 右侧天气篮筐：拥有天气预报中央局后弹出，预报未来7天（需气象卫星在轨）
  function renderForecastBasket() {
    const basket = $('forecastBasket');
    if (!basket || !game) return;
    const player = playerNation();
    const hasStation = game.structures.some((s) => s.nationId === player.id && s.type === 'weather_station' && s.hp > 0);
    if (!hasStation || !game.weatherOpen) { basket.classList.add('hidden'); return; }
    basket.classList.remove('hidden');
    const w = game.weather;
    const cur = weatherDef(w.current);
    const seaName = w.sea >= 2.6 ? '狂浪' : w.sea >= 1.6 ? '中浪' : w.sea >= 1.2 ? '微浪' : '平静';
    $('fbStatus').textContent = `${game.satOrbit ? '卫星在轨' : '未发射卫星'}`;
    let html = `<div class="fb-current"><span class="fb-icon">${cur.icon}</span><div><strong>${cur.name}</strong><small>${dayPhaseName()} · 海况 ${seaName}</small></div></div>`;
    if (!game.satOrbit) {
      html += `<div class="fb-locked">预报能力未解锁<br><small>请在卫星制造厂购买卫星，<br>再到卫星发射台发射入轨</small></div>`;
    } else {
      const baseDay = Math.floor(game.time / (game.dayLen || 600));
      html += '<div class="fb-days">' + w.forecast.slice(0, 7).map((id, i) => {
        const d = weatherDef(id);
        const date = new Date(1939, 8, 2 + baseDay + i);
        return `<div class="fb-row"><span>${date.getMonth() + 1}.${date.getDate()}日</span><b>${d.icon}</b><span>${d.name}</span></div>`;
      }).join('') + '</div><div class="fb-note">仅能预报未来 7 天</div>';
    }
    $('fbContent').innerHTML = html;
  }

  function destroyStructure(structure, depth = 0) {    const idx = game.structures.indexOf(structure);
    if (idx >= 0) game.structures.splice(idx, 1);
    structure.dead = true;
    if (structure.type === 'capital') {
      const owner = getNation(structure.nationId);
      if (owner) {
        owner.capitalId = null;
        const city = game.cities.find((c) => c.id === structure.cityId);
        if (city) { city.isCapital = false; city.capitalOf = null; }
        if (owner.isPlayer) toast('首都已被摧毁！请重新建都', 'error');
      }
    }
    if (structure.type === 'missile_pad' || structure.type === 'missile_silo') {
      const m = MISSILE_TYPES.find((t) => t.id === structure.missileId) || MISSILE_TYPES[0];
      if (depth < 3) game.chainQueue.push({ x: structure.x, y: structure.y, missile: m, depth: depth + 1, nationId: structure.nationId });
      if (structure.nationId === playerNation().id) toast(`${m.name}殉爆！${structure.type === 'missile_silo' ? '发射井' : '露天发射台'}被摧毁`, 'error');
    }
  }

  function damageStructure(structure, damage, sourceNationId, depth = 0) {
    if (!structure || structure.dead) return;
    const armor = structure.type === 'missile_silo' ? .55 : structure.type === 'heavy_fort' ? .25 : structure.type === 'bunker' ? .2 : structure.type === 'capital' ? .1 : 0;
    structure.hp -= damage * (1 - armor);
    if (structure.hp > 0) return;
    destroyStructure(structure, depth);
  }

  function explodeMissileAt(x, y, missile, depth, nationId) {
    const decay = Math.pow(.72, depth);
    const radius = Math.max(38, missile.chainRadius * decay);
    const attack = missile.attack * (depth === 0 ? 1 : decay * .8);
    game.effects.push({ type: 'explosion', x, y, age: 0, duration: depth === 0 ? 2.2 : 1.4, color: '#dc9356', radius: radius * 1.15 });
    game.effects.push({ type: 'shockwave', x, y, age: 0, duration: 1.4, color: '#e3c690', radius: radius * 1.5 });
    // 各型导弹爆炸效果不同：火球/碎片/烟柱/蘑菇云/核闪
    const fx = missile.fx || 'fireball';
    if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx(fx === 'nuclear' ? 'nuke' : 'explosion', { big: depth === 0 && (fx === 'mushroom' || fx === 'nuclear' || radius > 160) });
    if (depth === 0) {
      if (fx === 'mushroom' || fx === 'nuclear') {
        game.effects.push({ type: 'mushroom', x, y, age: 0, duration: fx === 'nuclear' ? 4.4 : 3.4, radius: radius * 1.35, nuclear: fx === 'nuclear' });
        if (fx === 'nuclear') game.effects.push({ type: 'flash', x, y, age: 0, duration: .9, radius: radius * 2.6 });
        game.effects.push({ type: 'shockwave', x, y, age: 0, duration: 2.1, delay: .18, color: 'rgba(255,244,214,.95)', radius: radius * 2.7 });
      } else if (fx === 'shards') {
        for (let i = 0; i < 6; i++) {
          const a = i * 1.05 + x * .013;
          game.effects.push({ type: 'explosion', x: x + Math.cos(a) * radius * .55, y: y + Math.sin(a) * radius * .55, age: 0, duration: .9, delay: .1 + i * .09, radius: 34, color: '#e8a44f' });
        }
      } else if (fx === 'column') {
        game.effects.push({ type: 'smokecolumn', x, y, age: 0, duration: 3.2, radius: radius * .8 });
        game.effects.push({ type: 'explosion', x, y, age: 0, duration: 1.1, delay: .05, color: '#f2e2b8', radius: radius * .8 });
      } else {
        game.effects.push({ type: 'explosion', x, y, age: 0, duration: 1.6, delay: .1, color: '#ff9a4a', radius: radius * .95 });
      }
    }
    for (const unit of game.units) {
      const d = Math.hypot(unit.x - x, unit.y - y);
      if (d < radius && unit.nationId !== nationId) unit.manpower -= attack * (1 - d / radius) * 1.9;
    }
    for (const city of game.cities) {
      if (city.destroyed) continue;
      if (Math.hypot(city.x - x, city.y - y) < radius * .72) {
        city.destroyed = true;
        const capital = game.structures.find((s) => s.type === 'capital' && s.cityId === city.id);
        if (capital) destroyStructure(capital, depth);
        if (city.isCapital) { city.isCapital = false; }
        if (nationId === playerNation().id) toast(`${city.name}被炸成废墟：装甲部队难以进入，游击队机动自如`, 'success');
      }
    }
    for (const village of game.villages) {
      if (!village.destroyed && Math.hypot(village.x - x, village.y - y) < radius * .85) village.destroyed = true;
    }
    for (const town of game.towns || []) {
      if (!town.destroyed && Math.hypot(town.x - x, town.y - y) < radius * .8) town.destroyed = true;
    }
    for (const structure of game.structures.slice()) {
      if (structure.dead) continue;
      const d = Math.hypot(structure.x - x, structure.y - y);
      if (d < radius) damageStructure(structure, attack * (1 - d / radius * .55) * (depth === 0 ? 1.1 : .9), nationId, depth);
    }
    if (depth > 0 && nationId === playerNation().id) toast(`殉爆连锁第 ${depth} 层：${missile.name}被引爆`, 'success');
  }

  function processChainQueue() {
    let guard = 0;
    while (game.chainQueue.length && guard++ < 40) {
      const entry = game.chainQueue.shift();
      if (entry.depth > 3) continue;
      explodeMissileAt(entry.x, entry.y, entry.missile, entry.depth, entry.nationId);
    }
  }

  function renderSelectionPanel() {
    const units = selectedUnits();
    if (!units.length) { $('selectionPanel').classList.add('hidden'); return; }
    $('diplomacyPanel').classList.add('hidden');
    $('intelPanel').classList.add('hidden');
    $('researchPanel').classList.add('hidden');
    $('factoryPanel').classList.add('hidden');
    $('unPanel').classList.add('hidden');
    $('selectionPanel').classList.remove('hidden');
    const totalManpower = units.reduce((sum, u) => sum + u.manpower, 0);
    const warSupport = Math.round(playerNation().warSupport || 100);
    const attack = units.reduce((sum, u) => sum + unitCombatPower(u), 0);
    const defense = units.reduce((sum, u) => sum + u.defense * (u.manpower / u.maxManpower), 0);
    const fatigue = units.reduce((sum, u) => sum + u.fatigue, 0) / units.length;
    const supply = units.some((u) => u.supply);
    const fuelMax = units.reduce((sum, u) => sum + (u.maxFuel || 0), 0);
    const fuelNow = units.reduce((sum, u) => sum + (u.fuel || 0), 0);
    const visionMax = Math.max(...units.map((u) => u.vision || 140));
    const expandWidth = Math.max(...units.map((u) => u.expansionWidth || 0));
    const domainRangeFactor = units[0].domain === 'air' ? 2.6 : units[0].domain === 'sea' ? 3.2 : 1.4;
    const transport = units.length === 1 && units[0].transportCapacity > 0 ? units[0] : null;
    const cargoWeight = transport ? transport.cargo.reduce((sum, c) => sum + c.weight, 0) : 0;
    const title = units.length === 1 ? units[0].name : `联合战斗群 · ${units.length}支部队`;
    const garUnit = units.find((u) => u.garrisoned);
    const garFort = garUnit ? getStructure(garUnit.garrisoned) : null;
    const garMeta = garFort && GARRISON_TRAIN[garFort.type];
    const garDur = garUnit ? (garUnit.garrisonDur || (garMeta && garMeta.dur) || 1) : 1;
    const garProg = garUnit ? clamp((garUnit.garrisonProgress || 0) / garDur, 0, 1) : 0;
    const garNote = garUnit && garMeta ? `<div class="condition-row"><label><span>驻军训练 · ${esc(garMeta.name)}（完成后自动结束驻军，战斗力 +${Math.round(garMeta.bonus * 100)}%）</span><b id="garrisonProgText">${Math.round(garProg * 100)}% · 剩余 ${Math.max(0, Math.ceil(garDur - (garUnit.garrisonProgress || 0)))} 秒</b></label><div class="meter"><i id="garrisonProgFill" style="width:${Math.round(garProg * 100)}%"></i></div></div>` : '';
    $('selectionContent').innerHTML = `<div class="selection-summary"><div class="selection-title"><span class="unit-glyph">${esc(units[0].icon)}</span><div><h3>${esc(title)}</h3><p>${units.length === 1 ? esc(units[0].category) : '多兵种协同作战'}${supply ? ' · 后勤协同' : ''}${units[0].prototype ? ' · 科研原型' : ''}</p></div></div><div class="stat-grid"><div><small>总兵力</small><strong>${format(totalManpower)}</strong></div><div><small>综合战力</small><strong>${format(attack)}</strong></div><div><small>防御</small><strong>${format(defense)}</strong></div></div>${units[0].combatBonus > 0 ? `<div class="command-note">战斗力加成：+${Math.round(units[0].combatBonus * 100)}%（驻军训练 / 合并部队获得）</div>` : ''}${garNote}<div class="condition-row"><label><span>行军疲劳</span><b>${Math.round(fatigue)}%</b></label><div class="meter fatigue"><i style="width:${clamp(fatigue, 0, 100)}%"></i></div></div><div class="condition-row"><label><span>国家战意（士气加成）</span><b>${warSupport}%</b></label><div class="meter"><i style="width:${clamp(warSupport, 0, 100)}%"></i></div></div><div class="condition-row"><label><span>补给状态</span><b>${supply ? '协同补给 +25%速度' : '常规补给'}</b></label><div class="meter"><i style="width:${supply ? 100 : 58}%"></i></div></div>${fuelMax > 0 ? `<div class="condition-row"><label><span>燃油 / 航程</span><b>${Math.round(fuelNow)} / ${Math.round(fuelMax)} · 约 ${Math.round(fuelNow * domainRangeFactor)} 公里</b></label><div class="meter fuel"><i style="width:${clamp(fuelNow / fuelMax * 100, 0, 100)}%"></i></div></div>` : ''}<div class="condition-row"><label><span>侦察半径（自动交战）</span><b>${Math.round(visionMax * 10)} 米</b></label><div class="meter"><i style="width:${clamp(visionMax / 260 * 100, 0, 100)}%"></i></div></div><div class="condition-row"><label><span>领土扩张宽度</span><b>${expandWidth > 0 ? `约 ${Math.round(expandWidth * 10)} 米` : '该军种不扩张领土'}</b></label></div>${transport ? `<div class="command-note">运输机载重：${cargoWeight} / ${transport.transportCapacity}${transport.cargo.length ? `（已装载：${transport.cargo.map((c) => esc(c.unit.name)).join('、')}）` : ''}</div>` : ''}</div><div class="command-section"><h4>战场指令</h4><div class="command-grid"><button id="restUnits" class="action-btn">${units.every((u) => u.resting) ? '结束休整' : '原地休整'}</button><button id="routeUnits" class="action-btn ${game.routeMode ? 'primary' : ''}">${game.routeMode ? '正在规划路线' : '划线行军'}</button><button id="mergeUnits" class="action-btn" ${units.length < 2 ? 'disabled' : ''}>合并军队 · F</button><button id="stopUnits" class="action-btn">停止行军</button><button id="garrisonUnits" class="action-btn">${units.every((u) => u.garrisoned) ? '停止驻军' : '驻军工事'}</button>${units.some((u) => u.peacekeeper) && units.some((u) => !u.peacekeeper && u.domain === 'land') ? '<button id="escortUnits" class="action-btn">配属警卫</button>' : ''}<button id="armUnits" class="action-btn">武装部队</button>${transport ? `<button id="loadTransport" class="action-btn">装载附近陆军/坦克</button><button id="unloadTransport" class="action-btn" ${transport.cargo.length ? '' : 'disabled'}>卸载 / 空投部队</button>` : ''}</div>${game.routeMode ? `<p class="command-note route-status">已规划 ${game.routeDraft.length} 个路径点。连续右键绘制路线，完成后执行。</p><button id="commitRoute" class="action-btn primary" style="width:100%;margin-top:8px" ${game.routeDraft.length ? '' : 'disabled'}>执行划线行军</button>` : '<p class="command-note">右键可直接设置目的地；点击“划线行军”后，可连续右键添加多个路径点。</p>'}</div><div class="command-section"><h4>战场状态</h4><p class="command-note">${fatigue > 65 ? '部队已经疲惫，移动速度和战斗力下降。与后勤或物资部队合并，或原地休整可恢复。' : supply ? '后勤部队正在跟随战斗群，疲劳积累减慢，行军速度提高，并提供备用燃油。' : '长途行军会积累疲劳。将后勤部队与作战部队一同选中并按 F 合并，可获得持续补给与备用石油。机械部队燃油耗尽后将无法机动，可在基地休整、火车或后勤部队附近补给。'}</p></div>`;
    $('restUnits').addEventListener('click', () => {
      const rest = !units.every((u) => u.resting);
      units.forEach((u) => { u.resting = rest; if (rest) u.path = []; });
      renderSelectionPanel();
    });
    $('routeUnits').addEventListener('click', beginRoutePlanning);
    $('mergeUnits').addEventListener('click', mergeSelectedUnits);
    $('stopUnits').addEventListener('click', () => { units.forEach((u) => { u.path = []; u.resting = false; }); game.routeDraft = []; game.routeMode = false; renderSelectionPanel(); });
    $('garrisonUnits').addEventListener('click', () => {
      // 驻军切换：驻军期间不能移动（需先停止驻军），部队仍可作战
      const allGarrisoned = units.every((u) => u.garrisoned);
      if (allGarrisoned) {
        units.forEach((u) => leaveGarrison(u, true));
        toast(`${units.length} 支部队已撤出工事，可自由行军`, 'success');
        renderSelectionPanel();
      } else garrisonSelectedUnits();
    });
    if ($('escortUnits')) $('escortUnits').addEventListener('click', () => {
      // 配属警卫：武装部队随行——不主动攻击、不占领他国领土，遇袭才反击
      let n = 0;
      units.forEach((u) => { if (!u.peacekeeper && u.domain === 'land' && !u.escort) { u.escort = true; n++; } });
      toast(n ? `${n} 支武装部队已配属为警卫：不主动攻击、不占领他国领土，遇袭才反击` : '所选部队已是警卫状态', n ? 'success' : undefined);
      renderSelectionPanel();
    });
    $('armUnits').addEventListener('click', armSelectedUnits);
    if ($('commitRoute')) $('commitRoute').addEventListener('click', commitRoute);
    if ($('loadTransport')) $('loadTransport').addEventListener('click', loadTransport);
    if ($('unloadTransport')) $('unloadTransport').addEventListener('click', unloadTransport);
  }

  function beginRoutePlanning() {
    if (!selectedUnits().length) return;
    game.routeMode = true;
    game.routeDraft = [];
    game.routeDrawing = false;
    cancelPlacement();
    $('gameCanvas').classList.add('routing');
    renderSelectionPanel();
    toast('划线行军：按住鼠标左键在地图上自由画出路线（任意形状），画好后点击右键确认，部队会自动按路线行军');
  }

  function addRoutePoint(x, y) {
    const units = selectedUnits();
    if (!units.length) return;
    if (!game.routeMode) {
      // 点哪走哪：编队以点击点为中心，单支部队精确落点（无偏差）
      const ready = units.filter((u) => u.crewOk !== false);
      const noCrew = units.length - ready.length;
      if (noCrew) toast(`${noCrew} 支机械装备未配备乘员（坦克兵/飞行员/装甲兵/炮兵），无法机动`, 'error');
      const moving = ready.filter((u) => !u.garrisoned);
      const garrisonCount = ready.length - moving.length;
      if (garrisonCount) toast(`${garrisonCount} 支部队正在工事驻扎：行军前请先点“停止驻军”`, 'error');
      const cols = Math.min(3, moving.length), rows = Math.ceil(moving.length / 3);
      moving.forEach((u, index) => {
        const col = index % 3, row = Math.floor(index / 3);
        u.path = [{ x: x + (col - (cols - 1) / 2) * 24, y: y + (row - (rows - 1) / 2) * 24 }];
        u.resting = false;
      });
      return;
    }
    game.routeDraft.push({ x, y });
    renderSelectionPanel();
  }

  function commitRoute() {
    const allSelected = selectedUnits();
    const units = allSelected.filter((u) => !u.garrisoned && u.crewOk !== false);
    const noCrew = allSelected.length - allSelected.filter((u) => u.crewOk !== false).length;
    if (noCrew) toast(`${noCrew} 支机械装备未配备乘员，无法机动`, 'error');
    if (!units.length || !game.routeDraft.length) return;
    units.forEach((u, index) => {
      const offset = (index - (units.length - 1) / 2) * 18;
      u.path = game.routeDraft.map((p) => ({ x: p.x + offset, y: p.y + offset * .4 }));
      u.resting = false;
      u.autoTarget = null;
    });
    game.routeMode = false;
    game.routeDrawing = false;
    game.routeDraft = [];
    $('gameCanvas').classList.remove('routing');
    renderSelectionPanel();
    toast(`${units.length}支部队开始按规划路线自动行军`, 'success');
  }

  function mergeSelectedUnits() {
    const units = selectedUnits().filter((u) => u.nationId === playerNation().id);
    if (units.length < 2) { toast('至少选择两支本国军队才能合并', 'error'); return; }
    if (new Set(units.map((u) => u.domain)).size > 1) { toast('陆军、海军与空军不能跨军种合并', 'error'); return; }
    const base = units[0];
    const x = base.x, y = base.y;
    base.lastX = x; base.lastY = y;
    base.manpower = units.reduce((sum, u) => sum + u.manpower, 0);
    base.maxManpower = units.reduce((sum, u) => sum + u.maxManpower, 0);
    base.attack = units.reduce((sum, u) => sum + u.attack, 0);
    base.defense = units.reduce((sum, u) => sum + u.defense, 0);
    base.oilUse = units.reduce((sum, u) => sum + u.oilUse, 0) * .8;
    const mergeCount = units.length;
    base.combatBonus = Math.min(.72, units.reduce((sum, u) => sum + (u.combatBonus || 0), 0) + .12 * (mergeCount - 1));
    const hasInfantry = units.some((u) => u.domain === 'land' && !u.armor && !u.logisticsOnly);
    const hasArmorForce = units.some((u) => u.armor);
    const stepTank = hasInfantry && hasArmorForce;
    if (stepTank) base.combatBonus = Math.min(.85, base.combatBonus + .15);
    base.speed = units.reduce((sum, u) => sum + u.speed, 0) / mergeCount * (1 + .05 * (mergeCount - 1));
    base.morale = units.reduce((sum, u) => sum + (u.morale || 100), 0) / mergeCount;
    base.fatigue = units.reduce((sum, u) => sum + u.fatigue, 0) / units.length;
    base.supply = units.some((u) => u.supply);
    base.logisticsOnly = units.every((u) => u.logisticsOnly);
    base.guerrilla = units.some((u) => u.guerrilla);
    base.armor = units.some((u) => u.armor);
    base.crewRole = units.find((u) => u.crewRole)?.crewRole || '';
    base.crewOk = units.every((u) => u.crewOk !== false);
    const hasMechanical = units.some((u) => (u.maxFuel || 0) > 0);
    const reserve = (base.supply ? 450 : 0) + 120 * (mergeCount - 1);
    base.maxFuel = hasMechanical ? units.reduce((sum, u) => sum + (u.maxFuel || 0), 0) + reserve : 0;
    base.fuel = base.maxFuel ? Math.min(base.maxFuel, units.reduce((sum, u) => sum + (u.fuel || 0), 0) + reserve) : 0;
    base.mechanical = hasMechanical;
    base.vision = Math.max(...units.map((u) => u.vision || 140));
    base.expansionWidth = Math.max(...units.map((u) => u.expansionWidth || 0));
    base.expansionRate = Math.max(...units.map((u) => u.expansionRate || 0));
    base.runwayWidth = Math.max(...units.map((u) => u.runwayWidth || 0));
    base.transportCapacity = Math.max(...units.map((u) => u.transportCapacity || 0));
    base.name = `${base.supply ? '联合保障' : '联合'}战斗群`;
    base.category = '合成部队';
    base.path = [];
    game.units = game.units.filter((u) => u === base || !units.includes(u));
    game.selected = new Set([base.id]);
    game.effects.push({ type: 'deploy', x, y, age: 0, duration: 1, color: playerNation().color });
    renderSelectionPanel();
    updateGameUI(true);
    toast(`已合并为${format(base.manpower)}人的${base.name}：战斗力 +${Math.round(base.combatBonus * 100)}%${stepTank ? '（含步坦合成 +15%）' : ''}，行军更快、最大航程更远${base.supply ? '，后勤协同已生效' : ''}`, 'success');
  }

  // ============ 地雷（武器库·陆军）：埋设后敌军踏入即引爆 ============
  const MINES = [
    { id: 'mine_ap', type: 'mine', name: '人员杀伤地雷', icon: '◉', category: '地雷', cost: 45, damage: 260, trigger: 26, desc: '敌步兵踏入即引爆，对人员杀伤巨大' },
    { id: 'mine_at', type: 'mine', name: '反坦克地雷', icon: '◎', category: '地雷', cost: 90, damage: 560, trigger: 30, desc: '重型装药，专炸履带与底盘，装甲克星' },
    { id: 'mine_mix', type: 'mine', name: '智能混合地雷', icon: '◈', category: '地雷', cost: 140, damage: 420, trigger: 36, desc: '震动识别引信，人员与车辆通吃' }
  ];

  function placeMine(item, x, y) {
    const player = playerNation();
    if (!player.capitalId) { toast('请先建立首都', 'error'); return; }
    if (ownerAt(x, y) !== player.id || !isLand(x, y)) { toast('地雷只能埋设在己方陆地领土', 'error'); return; }
    if (player.gold < item.cost) { toast('国库金币不足', 'error'); return; }
    player.gold -= item.cost;
    game.mineSerial = (game.mineSerial || 0) + 1;
    (game.mines = game.mines || []).push({ id: `mine-${game.mineSerial}`, type: item.id, name: item.name, x, y, nationId: player.id, damage: item.damage, trigger: item.trigger });
    game.effects.push({ type: 'deploy', x, y, age: 0, duration: .8, color: player.color });
    toast(`${item.name} 已埋设（右键可继续埋设）`, 'success');
    updateGameUI(true);
  }

  function updateMines() {
    if (!game.mines || !game.mines.length) return;
    for (let i = game.mines.length - 1; i >= 0; i--) {
      const mine = game.mines[i];
      for (const unit of game.units) {
        if (unit.domain !== 'land' || unit.manpower <= 0 || unit.nationId === mine.nationId) continue;
        if (!canAttackNation({ nationId: mine.nationId }, unit.nationId)) continue;
        if (dist(mine, unit) > mine.trigger) continue;
        unit.manpower -= mine.damage * (.8 + game.rng() * .4);
        game.effects.push({ type: 'explosion', x: mine.x, y: mine.y, age: 0, duration: 1, color: '#e8a44f', radius: 42 });
        game.effects.push({ type: 'explosion', x: unit.x, y: unit.y, age: 0, duration: .8, color: '#d0764a', radius: 26 });
        const owner = getNation(mine.nationId);
        if (owner && owner.isPlayer) { toast(`我方${mine.name}炸中敌军${unit.name}！`, 'success'); provokeNation(unit.nationId, '地雷袭击'); }
        else if (unit.nationId === playerNation().id) toast(`${unit.name} 踩中敌军${mine.name}！伤亡惨重`, 'error');
        game.mines.splice(i, 1);
        break;
      }
    }
  }

  // ============ 天气与昼夜系统 ============
  const WEATHER_TYPES = [
    { id: 'clear', name: '晴', icon: '☀', speed: 1, combat: 1, sea: 1 },
    { id: 'cloudy', name: '多云', icon: '☁', speed: .98, combat: .99, sea: 1 },
    { id: 'overcast', name: '阴', icon: '☁', speed: .95, combat: .97, sea: 1.2 },
    { id: 'rain', name: '雨', icon: '🌧', speed: .85, combat: .93, sea: 1.6 },
    { id: 'snow', name: '雪', icon: '❄', speed: .75, combat: .9, sea: 1.4 },
    { id: 'hail', name: '冰雹', icon: '🌨', speed: .68, combat: .86, sea: 1.8 },
    { id: 'fog', name: '雾', icon: '🌫', speed: .8, combat: .9, sea: .9 },
    { id: 'sandstorm', name: '沙尘暴', icon: '🏜', speed: .66, combat: .84, sea: 1.4 },
    { id: 'thunder', name: '雷暴', icon: '⛈', speed: .72, combat: .83, sea: 2.2 },
    { id: 'typhoon', name: '台风', icon: '🌀', speed: .78, combat: .88, sea: 2.6 }
  ];

  function weatherDef(id) { return WEATHER_TYPES.find((w) => w.id === id) || WEATHER_TYPES[0]; }

  function rollWeather() {
    const r = game.rng();
    if (r < .22) return 'clear';
    if (r < .37) return 'cloudy';
    if (r < .48) return 'overcast';
    if (r < .60) return 'rain';
    if (r < .69) return 'snow';
    if (r < .76) return 'hail';
    if (r < .83) return 'fog';
    if (r < .89) return 'sandstorm';
    if (r < .95) return 'thunder';
    return 'typhoon';
  }

  function initWeather() {
    game.weather = { current: 'clear', day: Math.floor(game.time / (game.dayLen || 600)), daysLeft: 3, forecast: [] };
    for (let i = 0; i < 8; i++) game.weather.forecast.push(rollWeather());
    game.weather.current = game.weather.forecast.shift();
    game.weather.forecast.push(rollWeather());
    game.seaState = 1;
  }

  const WEATHER_TOASTS = {
    hail: '气象台预警：冰雹来袭——地面部队机动与战斗力大幅下降',
    thunder: '气象台预警：雷暴天气——伴随闪电强降雨，行军与作战受阻',
    fog: '气象台：大雾弥漫，能见度极低，部队机动放缓',
    sandstorm: '气象台预警：沙尘暴席卷战区——装备磨损加剧、行军严重受阻',
    typhoon: '气象台预警：台风正在影响战区——海面风浪剧增、行军与战斗力受阻',
    snow: '气象台：降雪天气，陆军机动与战斗力下降',
    rain: '气象台：降雨天气，道路泥泞、行军放缓'
  };

  function updateWeather(dt) {
    if (!game.weather) initWeather();
    const w = game.weather;
    const dayLen = game.dayLen || 600;
    const day = Math.floor(game.time / dayLen);
    if (day !== w.day) {
      w.day = day;
      w.daysLeft -= 1;
      if (w.daysLeft <= 0) {
        w.current = w.forecast.shift();
        w.forecast.push(rollWeather());
        w.daysLeft = 1 + Math.floor(game.rng() * 3); // 每种天气持续1~3个游戏日（小队局10~30分钟）
        if (WEATHER_TOASTS[w.current]) toast(WEATHER_TOASTS[w.current], w.current === 'clear' ? undefined : 'error');
      }
    }
    game.seaState = weatherDef(w.current).sea;
  }

  function nightFactor() {
    const dayLen = game.dayLen || 600;
    const p = (game.time % dayLen) / dayLen;
    if (p < .5) return 0;
    if (p < .62) return (p - .5) / .12 * .45;
    if (p < .86) return .45;
    return .45 * (1 - (p - .86) / .14);
  }

  function dayPhaseName() {
    const dayLen = game.dayLen || 600;
    const p = (game.time % dayLen) / dayLen;
    if (p < .5) return '白天';
    if (p < .62) return '黄昏';
    if (p < .86) return '黑夜';
    return '黎明';
  }

  function weatherSpeedFactor(unit) {
    const def = weatherDef(game.weather ? game.weather.current : 'clear');
    let f = def.speed;
    if (unit.domain === 'sea') f = def.sea;
    else if (unit.domain === 'air') f = Math.min(1, def.speed + .12);
    if (nightFactor() > .3) f *= .92;
    return f;
  }

  function weatherCombatFactor() {
    const def = weatherDef(game.weather ? game.weather.current : 'clear');
    let f = def.combat;
    if (nightFactor() > .3) f *= .95;
    return f;
  }

  // 动态海面：波纹流动 + 白沫，海况随天气（小浪→中浪→巨浪→台风）
  function drawSeaOverlay(ctx, z) {
    const sea = game.seaState || 1;
    const heights = game.terrain.heights;
    const stride = clamp(52 / z, 56, 240);
    const startX = Math.max(0, Math.floor(game.camera.x / stride) * stride);
    const startY = Math.max(0, Math.floor(game.camera.y / stride) * stride);
    const endX = Math.min(WORLD_W, game.camera.x + innerWidth / z + stride);
    const endY = Math.min(WORLD_H, game.camera.y + innerHeight / z + stride);
    const t = game.time;
    ctx.lineCap = 'round';
    for (let wy = startY; wy < endY; wy += stride) {
      for (let wx = startX; wx < endX; wx += stride) {
        const gx = clamp(Math.floor(wx / 40), 0, 160), gy = clamp(Math.floor(wy / 40), 0, 100);
        if (heights[gy * 161 + gx] > .025) continue; // 陆地跳过
        const phase = Math.sin(t * (1.2 + sea * .5) + wx * .021 + wy * .017) + Math.sin(t * .7 - wx * .013 + wy * .024) * .6;
        if (phase < (sea >= 2.6 ? -.45 : .05)) continue;
        const alpha = clamp(.13 + sea * .09 + phase * .1, .09, .6);
        const len = stride * (.36 + sea * .1) * (.72 + .28 * Math.sin(t * 1.7 + wx * .03));
        const off = Math.sin(t * 1.4 + wx * .05 + wy * .04) * stride * .18;
        ctx.strokeStyle = sea >= 2.6 ? `rgba(238,246,248,${alpha})` : `rgba(212,236,238,${alpha})`;
        ctx.lineWidth = (sea >= 2.6 ? 1.7 : 1.05) / z;
        ctx.beginPath();
        ctx.moveTo(wx - len / 2, wy + off);
        ctx.quadraticCurveTo(wx, wy + off - stride * .13, wx + len / 2, wy + off);
        ctx.stroke();
        if (sea >= 2.6 && phase > .75) {
          ctx.fillStyle = 'rgba(255,255,255,.55)';
          ctx.beginPath(); ctx.arc(wx + len * .3, wy + off, 1.7 / z, 0, TAU); ctx.fill();
        }
      }
    }
  }

  // 昼夜与天气大气层：白天提亮 / 夜幕 / 雨雪台风滤镜与降水粒子
  function drawAtmosphere(ctx) {
    if (!game.weather) return;
    const w = game.weather;
    const night = nightFactor();
    if (night < .05) { ctx.fillStyle = 'rgba(255,246,224,.05)'; ctx.fillRect(0, 0, innerWidth, innerHeight); }
    if (w.current === 'rain' || w.current === 'typhoon' || w.current === 'thunder') {
      ctx.fillStyle = w.current === 'typhoon' ? 'rgba(32,42,52,.26)' : w.current === 'thunder' ? 'rgba(34,38,52,.24)' : 'rgba(46,58,68,.16)';
      ctx.fillRect(0, 0, innerWidth, innerHeight);
    } else if (w.current === 'snow') {
      ctx.fillStyle = 'rgba(220,230,240,.13)'; ctx.fillRect(0, 0, innerWidth, innerHeight);
    } else if (w.current === 'hail') {
      ctx.fillStyle = 'rgba(196,210,226,.2)'; ctx.fillRect(0, 0, innerWidth, innerHeight);
    } else if (w.current === 'fog') {
      ctx.fillStyle = 'rgba(212,218,222,.34)'; ctx.fillRect(0, 0, innerWidth, innerHeight);
      // 缓慢漂移的雾带
      ctx.fillStyle = 'rgba(230,234,236,.2)';
      for (let i = 0; i < 5; i++) {
        const fx = ((i * 431 + game.time * 26) % (innerWidth + 500)) - 250;
        const fy = (i * .21 + .1) * innerHeight + Math.sin(game.time * .3 + i) * 20;
        ctx.beginPath();
        ctx.ellipse(fx, fy, 240, 34 + i * 8, 0, 0, TAU);
        ctx.fill();
      }
    } else if (w.current === 'sandstorm') {
      ctx.fillStyle = 'rgba(150,104,54,.3)'; ctx.fillRect(0, 0, innerWidth, innerHeight);
      // 横向沙尘条纹
      ctx.strokeStyle = 'rgba(214,176,116,.4)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 90; i++) {
        const seed = i * 211.7;
        const x = ((seed * 5.1 + game.time * (520 + (i % 6) * 90)) % (innerWidth + 120)) - 60;
        const y = (seed * 2.9) % (innerHeight + 40);
        ctx.moveTo(x, y); ctx.lineTo(x - 26, y + 3);
      }
      ctx.stroke();
    } else if (w.current === 'overcast' || w.current === 'cloudy') {
      ctx.fillStyle = 'rgba(70,76,84,.08)'; ctx.fillRect(0, 0, innerWidth, innerHeight);
    }
    // 雷暴闪电：周期性全屏电光
    if (w.current === 'thunder') {
      const flash = Math.sin(game.time * 2.1) + Math.sin(game.time * 5.7) + Math.sin(game.time * 13.3);
      if (flash > 2.55) {
        ctx.fillStyle = `rgba(240,246,255,${(flash - 2.55) * .9})`;
        ctx.fillRect(0, 0, innerWidth, innerHeight);
      }
    }
    if (night > 0) {
      ctx.fillStyle = `rgba(5,9,24,${night})`;
      ctx.fillRect(0, 0, innerWidth, innerHeight);
      const g = ctx.createRadialGradient(innerWidth / 2, innerHeight / 2, 0, innerWidth / 2, innerHeight / 2, Math.max(innerWidth, innerHeight) * .55);
      g.addColorStop(0, `rgba(92,112,162,${night * .17})`);
      g.addColorStop(1, 'rgba(92,112,162,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, innerWidth, innerHeight);
    }
    if (w.current === 'rain' || w.current === 'typhoon' || w.current === 'thunder') {
      const count = w.current === 'typhoon' ? 150 : 90;
      const wind = w.current === 'typhoon' ? 2.2 : 1.1;
      ctx.strokeStyle = `rgba(202,222,236,${w.current === 'typhoon' ? .34 : .26})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const seed = i * 137.5;
        const speed = 620 + (i % 7) * 60;
        const x = ((seed * 7.3 + game.time * speed * wind) % (innerWidth + 60)) - 30;
        const y = ((seed * 3.1 + game.time * speed) % (innerHeight + 60)) - 30;
        ctx.moveTo(x, y); ctx.lineTo(x - 9 * wind, y + 16);
      }
      ctx.stroke();
    } else if (w.current === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,.78)';
      for (let i = 0; i < 110; i++) {
        const seed = i * 91.7;
        const x = ((seed * 5.7 + Math.sin(game.time * .8 + i) * 30 + game.time * 40) % (innerWidth + 40)) - 20;
        const y = ((seed * 3.3 + game.time * (46 + (i % 5) * 14)) % (innerHeight + 40)) - 20;
        ctx.beginPath(); ctx.arc(x, y, 1.2 + (i % 3) * .7, 0, TAU); ctx.fill();
      }
    } else if (w.current === 'hail') {
      // 冰雹：更大更密的白色颗粒快速砸落
      for (let i = 0; i < 130; i++) {
        const seed = i * 149.3;
        const x = ((seed * 6.1 + game.time * 120 + (i % 4) * 18) % (innerWidth + 40)) - 20;
        const y = ((seed * 3.7 + game.time * (680 + (i % 5) * 90)) % (innerHeight + 40)) - 20;
        ctx.fillStyle = i % 3 ? 'rgba(238,246,252,.92)' : 'rgba(206,224,238,.9)';
        ctx.beginPath(); ctx.arc(x, y, 1.7 + (i % 3) * .6, 0, TAU); ctx.fill();
      }
    }
  }

  // ============ 驻军：军队进入防御工事（容量有限），按工事规模驻军训练，完成后战斗力提升并自动结束驻军 ============
  const GARRISON_CAPACITY = { light_fort: 2, bunker: 3, heavy_fort: 5, capital: 6 };
  const GARRISON_TRAIN = {
    light_fort: { name: '战壕阵地', dur: 20, bonus: 0.15 },
    bunker: { name: '宝塔碉堡', dur: 32, bonus: 0.22 },
    heavy_fort: { name: '重型堡垒', dur: 48, bonus: 0.30 },
    capital: { name: '首都防线', dur: 60, bonus: 0.35 }
  };

  function garrisonSelectedUnits() {
    const units = selectedUnits().filter((u) => u.nationId === playerNation().id && u.domain === 'land' && !u.garrisoned);
    if (!units.length) { toast('请选择要驻扎的陆军部队（已在工事中的无需重复驻扎）', 'error'); return; }
    let placed = 0, full = 0;
    for (const u of units) {
      const forts = game.structures.filter((s) => s.nationId === u.nationId && GARRISON_CAPACITY[s.type] && dist(s, u) < 62).sort((a, b) => dist(a, u) - dist(b, u));
      let done = false;
      for (const f of forts) {
        f.garrison = (f.garrison || []).filter((id) => { const gu = game.units.find((x) => x.id === id); return gu && gu.manpower > 0 && gu.garrisoned === f.id; });
        if (f.garrison.length < GARRISON_CAPACITY[f.type]) {
          f.garrison.push(u.id);
          u.garrisoned = f.id; u.path = []; u.resting = false;
          const info = GARRISON_TRAIN[f.type] || { dur: 20, bonus: 0.15 };
          u.garrisonDur = info.dur;
          u.garrisonProgress = 0;
          placed++; done = true; break;
        }
      }
      if (!done) full++;
    }
    if (placed) {
      game.effects.push({ type: 'deploy', x: units[0].x, y: units[0].y, age: 0, duration: .9, color: playerNation().color });
      toast(`${placed} 支部队开始驻军训练：完成后自动结束驻军并提高战斗力（工事越大，驻军周期越长、加成越高）${full ? `；${full} 支附近工事已满员` : ''}`, 'success');
      renderSelectionPanel();
    } else toast('附近没有己方防御工事，或工事驻扎已满员（战壕2 / 碉堡3 / 堡垒5 / 首都6）', 'error');
  }

  function leaveGarrison(unit, silent = false) {
    if (!unit || !unit.garrisoned) return;
    const f = getStructure(unit.garrisoned);
    if (f && f.garrison) f.garrison = f.garrison.filter((id) => id !== unit.id);
    unit.garrisoned = null;
    unit.garrisonDur = 0;
    unit.garrisonProgress = 0;
    if (!silent) toast(`${unit.name} 已撤出工事`, 'success');
  }

  function armSelectedUnits() {
    const player = playerNation();
    const units = selectedUnits().filter((u) => u.nationId === player.id && (u.armedLevel || 0) < 3);
    if (!units.length) { toast('所选部队均已满级武装（+45% 攻击力）', 'error'); return; }
    const cost = Math.round(units.reduce((s, u) => s + u.manpower, 0) * 1.2);
    if (player.gold < cost) { toast(`武装换装需要 ${format(cost)} 金币（当前 ${format(player.gold)}）`, 'error'); return; }
    player.gold -= cost;
    units.forEach((u) => { u.armedLevel = (u.armedLevel || 0) + 1; u.attack *= 1.15; });
    toast(`已为 ${units.length} 支部队换装先进武器：攻击力 +15%（花费 ${format(cost)} 金币，最高 3 级）`, 'success');
    updateGameUI(true);
    renderSelectionPanel();
  }

  function nationPower(nation) {
    return game.units.filter((u) => u.nationId === nation.id).reduce((sum, u) => sum + u.attack * (u.manpower / Math.max(1, u.maxManpower)), 0) + 1;
  }

  function openDiplomacy(nation) {
    if (!nation || nation.isPlayer) return;
    cancelPlacement();
    $('selectionPanel').classList.add('hidden');
    $('intelPanel').classList.add('hidden');
    $('researchPanel').classList.add('hidden');
    $('factoryPanel').classList.add('hidden');
    $('unPanel').classList.add('hidden');
    $('diplomacyPanel').classList.remove('hidden');
    game.diplomacyTarget = nation.id;
    const player = playerNation();
    const treatyUntil = player.treaties[nation.id] || 0;
    const atWar = isAtWar(player.id, nation.id);
    const allied = isAllied(player.id, nation.id);
    const tension = Math.round(clamp(nation.tension || 0, 0, 100));
    const pill = atWar ? '交战中' : nation.provokedByPlayer ? '敌对（被激怒）' : allied ? '同盟' : treatyUntil > game.time ? '条约生效中' : '和平共处';
    $('diplomacyContent').innerHTML = `<div class="diplomacy-nation" id="diplomacyNation"></div><div class="diplomacy-form"><div class="tension-row"><label><span>边境紧张度 / 战争导火索</span><b>${tension}%</b></label><div class="meter"><i style="width:${tension}%"></i></div></div><div class="diplomacy-section"><h4>宣战与停战</h4><div class="diplomacy-grid"><button id="declareWarBtn" class="action-btn danger">${atWar ? '已宣战' : '正式宣战'}</button><button id="proposePeaceBtn" class="action-btn">${atWar ? '提议停战' : '边境现状'}</button><button id="ultimatumBtn" class="action-btn">发出最后通牒 <small>200金</small></button><button id="breakTreatyBtn" class="action-btn">撕毁条约</button></div><p class="command-note">宣战后进攻可公开扩张领土并获得士气加成；不宣战也可秘密进攻，但外界基本不知道，扩张效率较低（隐蔽渗透）。</p></div><div class="diplomacy-section"><h4>开战导火索 / 灰色行动</h4><div class="diplomacy-grid"><button id="borderFrictionBtn" class="action-btn">边境摩擦 <small>30金</small></button><button id="falseFlagBtn" class="action-btn">假旗行动 <small>200金</small></button><button id="supportRebelBtn" class="action-btn">扶持反对派 <small>400金</small></button><button id="propagandaBtn" class="action-btn">舆论宣传 <small>200金</small></button></div><p class="command-note">边境摩擦与假旗行动会累积紧张度，达到100%时自动触发战争；扶持反对派与舆论宣传会削弱对方经济与战意。</p></div><div class="diplomacy-section"><h4>文化与声望</h4><div class="diplomacy-grid"><button id="sportsFestivalBtn" class="action-btn">开展国际运动会 <small>800金</small></button>${nation.vassalOf === player.id ? '<button id="appeaseVassalBtn" class="action-btn">安抚归属国 <small>300金</small></button>' : ''}</div><p class="command-note">运动会提升各国关系与我国声望、稳定度（3天冷却）；安抚可延缓归属国叛乱。</p></div><div class="diplomacy-section"><h4>同盟与经济打压</h4><div class="diplomacy-grid"><button id="allianceBtn" class="action-btn">缔结同盟 <small>300金</small></button><button id="embargoBtn" class="action-btn">经济封锁 <small>250金</small></button></div><div class="form-row" style="margin-top:8px"><label class="form-field">出售装备<select id="sellWeaponSelect"><option value="tank">主战坦克（520金/辆）</option><option value="jet">战斗机（700金/架）</option><option value="missile">导弹（400金/枚）</option></select></label><label class="form-field">数量<input id="sellWeaponQty" type="number" min="1" max="20" value="1"></label></div><button id="sellWeaponsBtn" class="action-btn">向他国出售武器（武器贸易）</button><div class="diplomacy-divider"></div><h4>资源交易</h4><div class="form-row"><label class="form-field">支付金币<input id="tradeOfferGold" type="number" min="0" value="200"></label><label class="form-field">要求金币<input id="tradeRequestGold" type="number" min="0" value="0"></label></div><div class="form-row"><label class="form-field">支付石油<input id="tradeOfferOil" type="number" min="0" value="0"></label><label class="form-field">要求石油<input id="tradeRequestOil" type="number" min="0" value="100"></label></div><button id="submitTrade" class="action-btn primary">提交交易方案</button><div class="diplomacy-divider"></div><h4>外交条约</h4><label class="form-field">条约内容<textarea id="treatyText" maxlength="240" placeholder="例如：双方互不侵犯，开放边境贸易，有效期120秒。"></textarea></label><button id="submitTreaty" class="action-btn">提交条约供对方审议</button><button id="demandSurrender" class="action-btn danger">要求对方投降并归属我国</button><div class="diplomacy-divider"></div><button id="offerSurrender" class="action-btn danger">我方投降，成为对方归属国</button><p class="command-note">对方会根据国力、资源收益和当前关系做出决定。战争不是唯一选择，但每一次妥协都有代价。</p></div><div class="event-log">${game.eventLog.slice(-4).reverse().map(esc).join('<br>') || '暂无外交记录'}</div>`;
    const head = $('diplomacyNation');
    head.appendChild(flagNode(nation.country, true));
    const armyN = game.units.filter((u) => u.nationId === nation.id).length;
    const structN = game.structures.filter((s) => s.nationId === nation.id).length;
    const vassalNation = nation.vassalOf ? getNation(nation.vassalOf) : null;
    const vassalPill = nation.vassalOf === player.id ? '我国归属国' : vassalNation ? `附属 ${vassalNation.country.name}` : null;
    head.insertAdjacentHTML('beforeend', `<div><h3>${esc(nation.country.name)}</h3><p>${nation.alive ? `综合战力 ${format(nationPower(nation))} · 军队 ${armyN}支 · 设施 ${structN}座 · 国库 ${format(nation.gold)}金` : '已消亡'} · ${esc(difficultyConfig[menu.difficulty].name)}AI · 稳定度 ${Math.round(nation.stability || 0)}%${nation.vassalOf === player.id ? ` · 叛乱倒计时 ${Math.max(0, Math.round(nation.rebelTimer || 0))}s` : ''}</p></div><span class="relation-pill${atWar ? ' war-pill' : ''}">${vassalPill || pill}</span>`);
    $('submitTrade').addEventListener('click', () => submitTrade(nation));
    $('submitTreaty').addEventListener('click', () => submitTreaty(nation));
    $('demandSurrender').addEventListener('click', () => demandSurrender(nation));
    $('offerSurrender').addEventListener('click', () => confirmPlayerSurrender(nation));
    $('declareWarBtn').addEventListener('click', () => declareWar(nation));
    $('proposePeaceBtn').addEventListener('click', () => proposePeace(nation));
    $('ultimatumBtn').addEventListener('click', () => sendUltimatum(nation));
    $('breakTreatyBtn').addEventListener('click', () => breakTreaty(nation));
    $('borderFrictionBtn').addEventListener('click', () => borderFriction(nation));
    $('falseFlagBtn').addEventListener('click', () => falseFlag(nation));
    $('supportRebelBtn').addEventListener('click', () => supportRebels(nation));
    $('propagandaBtn').addEventListener('click', () => runPropaganda(nation));
    $('allianceBtn').addEventListener('click', () => proposeAlliance(nation));
    $('sportsFestivalBtn').addEventListener('click', runSportsFestival);
    if ($('appeaseVassalBtn')) $('appeaseVassalBtn').addEventListener('click', () => appeaseVassal(nation));
    $('embargoBtn').addEventListener('click', () => imposeEmbargo(nation));
    $('sellWeaponsBtn').addEventListener('click', () => sellWeapons(nation));
  }

  function declareWar(nation, silent = false) {
    const player = playerNation();
    if (isAtWar(player.id, nation.id)) { if (!silent) toast('双方已处于交战状态'); return; }
    const allies = Object.keys(nation.alliances || {}).filter((id) => nation.alliances[id] && id !== player.id && getNation(id) && getNation(id).alive);
    player.wars[nation.id] = true; nation.wars[player.id] = true;
    delete player.alliances[nation.id]; delete nation.alliances[nation.id];
    delete player.treaties[nation.id]; delete nation.treaties[nation.id];
    nation.tension = 100; nation.relation -= 50;
    player.warSupport = Math.min(100, (player.warSupport || 100) + 8);
    game.eventLog.push(`我国向${nation.country.name}宣战`);
    toast(`已向${nation.country.name}宣战：进攻其领土可公开扩张版图，我军士气提升`, 'success');
    for (const allyId of allies) {
      const ally = getNation(allyId);
      if (!ally || ally.isPlayer) continue;
      player.wars[allyId] = true; ally.wars[player.id] = true;
      game.eventLog.push(`${ally.country.name}履行同盟条约，对我国宣战`);
      toast(`${ally.country.name}履行同盟条约，对我国宣战！`, 'error');
    }
    if (!$('diplomacyPanel').classList.contains('hidden') && game.diplomacyTarget === nation.id) openDiplomacy(nation);
    updateGameUI(true);
  }

  function proposePeace(nation) {
    const player = playerNation();
    if (!isAtWar(player.id, nation.id)) { toast('当前并未交战'); return; }
    const ratio = nationPower(player) / Math.max(1, nationPower(nation));
    const chance = clamp(.25 + ratio * .25 - nation.warSupport * .003, .08, .9);
    if (game.rng() < chance) {
      delete player.wars[nation.id]; delete nation.wars[player.id];
      nation.tension = 0; nation.relation += 12; player.warSupport = Math.min(100, player.warSupport + 6);
      game.eventLog.push(`我国与${nation.country.name}停战议和`);
      toast(`${nation.country.name}接受停战，双方恢复和平`, 'success');
    } else {
      game.eventLog.push(`${nation.country.name}拒绝停战`);
      toast(`${nation.country.name}拒绝停战：对方认为战局仍可继续`, 'error');
    }
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function sendUltimatum(nation) {
    const player = playerNation();
    if (player.gold < 200) { toast('发出最后通牒需要200金币', 'error'); return; }
    player.gold -= 200;
    nation.tension = Math.min(100, (nation.tension || 0) + 45);
    const ratio = nationPower(player) / Math.max(1, nationPower(nation));
    if (ratio > 1.4 && game.rng() < clamp((ratio - 1) * .35, .1, .85)) {
      const demand = Math.min(nation.gold, 400);
      nation.gold -= demand; player.gold += demand; nation.relation -= 25;
      game.eventLog.push(`${nation.country.name}接受最后通牒，赔偿${Math.round(demand)}金币`);
      toast(`${nation.country.name}屈服于最后通牒，支付${Math.round(demand)}金币赔款`, 'success');
    } else {
      game.eventLog.push(`${nation.country.name}拒绝最后通牒`);
      toast(`${nation.country.name}拒绝最后通牒`, 'error');
      if ((nation.tension || 0) >= 100) declareWar(nation, true);
    }
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function breakTreaty(nation) {
    const player = playerNation();
    const had = (player.treaties[nation.id] || 0) > game.time || isAllied(player.id, nation.id);
    if (!had) { toast('双方之间没有生效中的条约或同盟'); return; }
    delete player.treaties[nation.id]; delete nation.treaties[player.id];
    delete player.alliances[nation.id]; delete nation.alliances[nation.id];
    nation.tension = Math.min(100, (nation.tension || 0) + 25);
    nation.relation -= 18;
    game.eventLog.push(`我国单方面撕毁与${nation.country.name}的条约`);
    toast(`已撕毁与${nation.country.name}的条约，紧张度上升`, 'success');
    openDiplomacy(nation);
  }

  function borderFriction(nation) {
    const player = playerNation();
    if (player.gold < 30) { toast('边境摩擦行动需要30金币', 'error'); return; }
    player.gold -= 30;
    nation.tension = Math.min(100, (nation.tension || 0) + 16);
    nation.relation -= 4;
    game.eventLog.push(`我方巡逻队与${nation.country.name}在边境发生摩擦交火`);
    toast(`边境摩擦升级（紧张度 ${Math.round(nation.tension)}%）`, 'success');
    if (nation.tension >= 100) { declareWar(nation, true); return; }
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function falseFlag(nation) {
    const player = playerNation();
    if (player.gold < 200) { toast('假旗行动需要200金币', 'error'); return; }
    player.gold -= 200;
    nation.tension = Math.min(100, (nation.tension || 0) + 34);
    const exposed = game.rng() < .25;
    if (exposed) { nation.relation -= 20; toast('假旗行动被识破：对方谴责我方，但边境紧张度仍大幅上升', 'error'); }
    else toast('假旗行动成功：伪装成对方部队袭击边境，外界尚未察觉', 'success');
    game.eventLog.push(`边境发生不明武装袭击（${nation.country.name}方向）`);
    if (nation.tension >= 100) { declareWar(nation, true); return; }
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function supportRebels(nation) {
    const player = playerNation();
    if (player.gold < 400) { toast('扶持反对派需要400金币', 'error'); return; }
    player.gold -= 400;
    nation.gold = Math.max(0, nation.gold - 250);
    nation.unrest = Math.min(100, (nation.unrest || 0) + 22);
    nation.stability = Math.max(20, (nation.stability || 70) - 9);
    nation.relation -= 10;
    game.eventLog.push(`我国向${nation.country.name}反对派提供资金与武器`);
    toast(`${nation.country.name}境内动荡加剧：国库损失250金币，稳定度下降`, 'success');
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function runPropaganda(nation) {
    const player = playerNation();
    if (player.gold < 200) { toast('舆论宣传需要200金币', 'error'); return; }
    player.gold -= 200;
    nation.warSupport = Math.max(15, (nation.warSupport || 100) - 15);
    nation.morale = Math.max(40, (nation.morale || 100) - 10);
    player.warSupport = Math.min(100, (player.warSupport || 100) + 8);
    game.eventLog.push(`我国媒体对${nation.country.name}展开舆论宣传`);
    toast(`舆论宣传生效：${nation.country.name}战意下降，我国战意提升`, 'success');
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function proposeAlliance(nation) {
    const player = playerNation();
    if (isAllied(player.id, nation.id)) { toast('双方已是同盟关系'); return; }
    if (isAtWar(player.id, nation.id)) { toast('交战期间无法缔结同盟'); return; }
    if (player.gold < 300) { toast('缔结同盟需要300金币', 'error'); return; }
    player.gold -= 300;
    const ratio = nationPower(player) / Math.max(1, nationPower(nation));
    const chance = clamp(.32 + nation.relation * .02 + ratio * .18, .05, .9);
    if (game.rng() < chance) {
      player.alliances[nation.id] = true; nation.alliances[player.id] = true;
      nation.relation += 18;
      game.eventLog.push(`我国与${nation.country.name}缔结互助同盟`);
      toast(`已与${nation.country.name}缔结互助同盟：一方遭进攻另一方参战`, 'success');
    } else {
      game.eventLog.push(`${nation.country.name}拒绝缔结同盟`);
      toast(`${nation.country.name}拒绝缔结同盟`, 'error');
    }
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function imposeEmbargo(nation) {
    const player = playerNation();
    if (player.gold < 250) { toast('经济封锁需要250金币', 'error'); return; }
    player.gold -= 250;
    nation.embargoUntil = game.time + 90;
    nation.relation -= 15;
    game.eventLog.push(`我国对${nation.country.name}实施经济封锁与禁运`);
    toast(`已对${nation.country.name}实施经济封锁：90秒内其税收下降35%`, 'success');
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function sellWeapons(nation) {
    const player = playerNation();
    const kind = $('sellWeaponSelect').value;
    const qty = clamp(Number($('sellWeaponQty').value) || 1, 1, 20);
    const prices = { tank: 520, jet: 700, missile: 400 };
    const names = { tank: '主战坦克', jet: '战斗机', missile: '导弹' };
    const total = (prices[kind] || 400) * qty;
    if (nation.gold < total * .8) { toast(`${nation.country.name}资金不足，无法购买这批武器`, 'error'); return; }
    const paid = Math.min(nation.gold, total);
    nation.gold -= paid; player.gold += paid;
    nation.relation += 6;
    if (nation.warSupport) nation.warSupport = Math.min(100, nation.warSupport + 4);
    game.eventLog.push(`我国向${nation.country.name}出售 ${qty} 件${names[kind]}，收入${Math.round(paid)}金币`);
    toast(`武器贸易完成：向${nation.country.name}出售 ${qty} 件${names[kind]}，获得 ${Math.round(paid)} 金币`, 'success');
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function submitTrade(nation) {
    const player = playerNation();
    const offerGold = Math.max(0, Number($('tradeOfferGold').value) || 0), requestGold = Math.max(0, Number($('tradeRequestGold').value) || 0);
    const offerOil = Math.max(0, Number($('tradeOfferOil').value) || 0), requestOil = Math.max(0, Number($('tradeRequestOil').value) || 0);
    if (player.gold < offerGold || player.oil < offerOil) { toast('我方资源不足，无法提交此交易', 'error'); return; }
    const offerValue = offerGold + offerOil * 1.4, requestValue = requestGold + requestOil * 1.4;
    const accepted = nation.gold >= requestGold && nation.oil >= requestOil && offerValue >= requestValue * (.85 + game.rng() * .45);
    if (!accepted) { game.eventLog.push(`${nation.country.name}拒绝了交易方案`); toast(`${nation.country.name}拒绝了交易：对方认为利益不足`, 'error'); openDiplomacy(nation); return; }
    player.gold += requestGold - offerGold; player.oil += requestOil - offerOil;
    nation.gold += offerGold - requestGold; nation.oil += offerOil - requestOil;
    nation.relation += 8;
    game.eventLog.push(`我方与${nation.country.name}完成资源交易`);
    toast(`${nation.country.name}接受了交易，资源已交割`, 'success');
    updateGameUI(true);
    openDiplomacy(nation);
  }

  function submitTreaty(nation) {
    const text = $('treatyText').value.trim();
    if (!text) { toast('请输入条约内容', 'error'); return; }
    const player = playerNation();
    const chance = clamp(.58 + nation.relation * .01 + (nationPower(player) - nationPower(nation)) / Math.max(1, nationPower(nation)) * .12, .12, .94);
    if (game.rng() < chance) {
      player.treaties[nation.id] = game.time + 120;
      nation.treaties[player.id] = game.time + 120;
      nation.relation += 12;
      game.eventLog.push(`${nation.country.name}签署条约：${text}`);
      toast(`${nation.country.name}已接受条约，有效期120秒`, 'success');
    } else {
      game.eventLog.push(`${nation.country.name}拒绝签署条约：${text}`);
      toast(`${nation.country.name}拒绝签署该条约`, 'error');
    }
    openDiplomacy(nation);
  }

  function demandSurrender(nation) {
    const player = playerNation();
    const ratio = nationPower(player) / nationPower(nation);
    const accepted = ratio > 1.3 && game.rng() < clamp((ratio - 1) * .32, .08, .9);
    if (!accepted) {
      nation.relation -= 20;
      game.eventLog.push(`${nation.country.name}拒绝投降并谴责我方通牒`);
      toast(`${nation.country.name}拒绝投降，双方关系恶化`, 'error');
      openDiplomacy(nation);
      return;
    }
    // 投降 → 归属国：领土与军队仍归其本国（标注归属我国），定期进贡，可叛乱
    makeVassal(nation, player);
    game.eventLog.push(`头条：${nation.country.name}接受投降，成为我国归属国`);
    toast(`${nation.country.name}已投降，成为我国归属国：保留自有军队并定期进贡；对方随时可能发动叛乱`, 'success');
    $('diplomacyPanel').classList.add('hidden');
    updateGameUI(true);
  }

  // 建立归属国关系（对方保留军队与领土，仅名义归属；倒计时后可能叛乱）
  function makeVassal(from, to) {
    from.vassalOf = to.id;
    from.rebelTimer = 70 + game.rng() * 140;
    from.relation = Math.max(from.relation || 0, 35);
    from.provokedByPlayer = false;
    const tribute = Math.floor(from.gold * .4);
    from.gold -= tribute;
    to.gold += tribute;
    delete from.wars[to.id];
    delete to.wars[from.id];
    delete from.alliances[to.id];
    delete to.alliances[from.id];
    game.territoryDirty = true;
    game.globeDirty = true;
  }

  function runSportsFestival() {
    const player = playerNation();
    if (game.time - (game.sportsFestivalAt || -999) < 180) { toast('运动会筹备中：需间隔3天才能再次举办', 'error'); return; }
    if (player.gold < 800) { toast('举办国际运动会需要 800 金币', 'error'); return; }
    player.gold -= 800;
    game.sportsFestivalAt = game.time;
    for (const n of game.nations) {
      if (n.isPlayer || !n.alive) continue;
      n.relation = clamp((n.relation || 0) + 14, -100, 100);
      n.tension = clamp((n.tension || 0) - 18, 0, 100);
      if (n.provokedByPlayer && game.rng() < .4) n.provokedByPlayer = false;
    }
    player.stability = clamp(player.stability + 5, 0, 100);
    player.warSupport = clamp(player.warSupport + 4, 0, 100);
    player.prestige = (player.prestige || 0) + 8;
    game.eventLog.push('头条：我国成功举办国际运动会，各国关系大幅改善');
    toast('国际运动会成功举办！各国关系+14、边境紧张度-18、稳定度+5、声望+8', 'success');
    updateGameUI(true);
  }

  function appeaseVassal(nation) {
    const player = playerNation();
    if (player.gold < 300) { toast('安抚归属国需要 300 金币', 'error'); return; }
    player.gold -= 300;
    nation.rebelTimer = 90 + game.rng() * 130;
    nation.relation = clamp((nation.relation || 0) + 10, -100, 100);
    toast(`${nation.country.name}接受安抚：叛乱风险降低，关系+10`, 'success');
    openDiplomacy(nation);
    updateGameUI(true);
  }

  function confirmPlayerSurrender(nation) {
    openModal(`<h2>确认投降</h2><p class="modal-subtitle">这会将你的全部军队、领土和设施移交给${esc(nation.country.name)}</p><div class="modal-notice">投降后本局指挥结束。你可以继续观察战局，或返回主界面重新选择国家。</div><button id="confirmSurrender" class="action-btn danger" style="width:100%">确认投降并归属对方</button>`);
    $('confirmSurrender').addEventListener('click', () => {
      const player = playerNation();
      transferNationAssets(player, nation);
      closeModal();
      $('diplomacyPanel').classList.add('hidden');
      game.gameEnded = true; // 由大厅结算页接管（失败结算）
    });
  }

  function transferNationAssets(from, to) {
    from.alive = false;
    from.vassalOf = to.id;
    game.units.forEach((u) => { if (u.nationId === from.id) u.nationId = to.id; });
    transferTerritory(from.id, to.id);
    game.structures.forEach((s) => { if (s.nationId === from.id) s.nationId = to.id; });
    if (!from.isPlayer) to.gold += from.gold * .5;
    game.selected.clear();
  }

  function showSpyDeployment(item, target) {
    const level = item.level || Number((item.name.match(/[1-5]/) || [1])[0]);
    const baseDuration = 28 - level * 3;
    const cost = Number(item.cost) || (220 + level * 110);
    const missionOptions = SPY_MISSIONS.map((m, i) => `<label class="spy-mission"><input type="radio" name="spyMission" value="${m.id}" ${i === 0 ? 'checked' : ''}><span><strong>${esc(m.name)}</strong><small>${esc(m.desc)} · 预计 ${Math.max(6, baseDuration + m.timeMod)} 秒</small></span></label>`).join('');
    openModal(`<h2>安插渗透</h2><p class="modal-subtitle">目标国家：${esc(target.country.name)}</p><div class="general-demand"><h3>${esc(item.name)} · ${level}级间谍</h3><p>隐蔽等级：${level}级（等级越高越难被对方反间谍搜查发现）。请选择具体渗透任务：</p><div class="spy-missions">${missionOptions}</div></div><div class="modal-notice">行动费用 ${cost} 金币。任务完成后结果会送到右上角“情报”面板；被安插国家可能展开反间谍搜查。</div><button id="confirmSpy" class="action-btn primary" style="width:100%">确认安插并执行渗透任务</button>`);
    $('confirmSpy').addEventListener('click', () => {
      const player = playerNation();
      if (player.gold < cost) { toast('金币不足，无法安插间谍', 'error'); return; }
      const checked = document.querySelector('input[name="spyMission"]:checked');
      const mission = SPY_MISSIONS.find((m) => m.id === (checked ? checked.value : 'prod')) || SPY_MISSIONS[0];
      const duration = Math.max(6, baseDuration + mission.timeMod);
      player.gold -= cost;
      game.spies.push({ id: `spy-${game.effectSerial++}`, ownerId: player.id, targetId: target.id, level, mission: mission.id, missionName: mission.name, progress: 0, duration, status: `执行「${mission.name}」` });
      provokeNation(target.id, '安插间谍');
      closeModal();
      cancelPlacement(true);
      toast(`${level}级间谍已潜入${target.country.name}，任务：${mission.name}`, 'success');
      renderIntel();
      updateGameUI(true);
    });
  }

  function renderIntel() {
    if (!game) return;
    const player = playerNation();
    game.spies = game.spies.filter((s) => s.status !== '已抓获');
    $('activeSpyCount').textContent = game.spies.length;
    const maxEnemy = game.enemySpies.reduce((max, s) => Math.max(max, s.level), 0);
    $('spyThreat').textContent = maxEnemy >= 4 ? '极高' : maxEnemy >= 2 ? '中' : game.enemySpies.length ? '低' : '低';
    const cards = [];
    game.spies.forEach((spy) => {
      const target = getNation(spy.targetId);
      if (!target) return;
      cards.push(`<div class="intel-card"><h4>${esc(target.country.name)} · ${spy.level}级间谍</h4><p>${esc(spy.status || '渗透中')} · ${Math.min(100, Math.round(spy.progress / spy.duration * 100))}%</p><div class="meter"><i style="width:${clamp(spy.progress / spy.duration * 100, 0, 100)}%"></i></div></div>`);
    });
    game.intel.slice().reverse().forEach((intel) => {
      const target = getNation(intel.targetId);
      const name = target ? target.country.name : '未知国家';
      const time = new Date(intel.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      if (intel.type === 'production' || !intel.type) {
        cards.push(`<div class="intel-card classified"><h4>${esc(name)}军备机密</h4><p>截获文件：对方正在筹备 <strong>${esc(intel.production)}</strong>。</p><p>来源：${intel.level}级间谍 · ${time}</p>${intel.intercepted ? '<p style="color:#b8c99f">✓ 生产计划已被拦截</p>' : `<button class="action-btn" data-intercept="${intel.id}">支付150金币拦截计划</button>`}</div>`);
      } else if (intel.type === 'funds') {
        cards.push(`<div class="intel-card classified"><h4>${esc(name)}国库行动</h4><p>${esc(intel.text || '已成功转移对方国库资金回国。')}</p><p>来源：${intel.level}级间谍 · ${time}</p></div>`);
      } else if (intel.type === 'sabotage') {
        cards.push(`<div class="intel-card classified"><h4>${esc(name)}军工破坏</h4><p>${esc(intel.text || '军工设施遭到破坏，生产进度延误。')}</p><p>来源：${intel.level}级间谍 · ${time}</p></div>`);
      } else if (intel.type === 'recon') {
        cards.push(`<div class="intel-card classified"><h4>${esc(name)}兵力侦察</h4><p>${esc(intel.text || '')}</p><p>来源：${intel.level}级间谍 · ${time}</p></div>`);
      }
    });
    game.enemySpies.forEach((spy) => {
      const source = getNation(spy.nationId);
      cards.push(`<div class="intel-card"><h4>境内可疑活动</h4><p>反间谍部门发现疑似来自${esc(source ? source.country.name : '未知国家')}的渗透迹象，目标等级约为 ${spy.level} 级。</p><p>点击己方首都，可开展全民反间谍搜查。</p></div>`);
    });
    $('intelContent').innerHTML = cards.join('') || '<div class="intel-empty"><span>▤</span>暂无机密文件<br>在军队栏选择间谍，再点击他国领土安插</div>';
    $$('[data-intercept]', $('intelContent')).forEach((button) => button.addEventListener('click', () => interceptProduction(button.dataset.intercept)));
    $('intelBadge').textContent = game.intel.filter((i) => !i.intercepted && (!i.type || i.type === 'production')).length;
    $('intelBadge').classList.toggle('hidden', !game.intel.some((i) => !i.intercepted && (!i.type || i.type === 'production')));
    if (player) updateGameUI();
  }

  function interceptProduction(id) {
    const intel = game.intel.find((i) => i.id === id);
    const player = playerNation();
    if (!intel || intel.intercepted) return;
    if (player.gold < 150) { toast('拦截行动需要150金币', 'error'); return; }
    const target = getNation(intel.targetId);
    player.gold -= 150;
    intel.intercepted = true;
    if (target) { target.aiDelay += 35; target.gold = Math.max(0, target.gold - 220); target.nextProduction = randomProduction(target); }
    toast('拦截成功：对方生产延误35秒并损失军备资金', 'success');
    renderIntel();
    updateGameUI(true);
  }

  function showCapitalActions(capital, screenX, screenY) {
    const root = $('capitalQuickActions');
    root.classList.remove('hidden');
    root.style.left = `${clamp(screenX + 12, 10, innerWidth - 225)}px`;
    root.style.top = `${clamp(screenY + 12, 85, innerHeight - 300)}px`;
    const city = game.cities.find((c) => c.id === capital.cityId);
    root.innerHTML = `<div style="padding:8px 10px;color:#c7a968;font-size:11px">★ ${esc(city ? city.name : '首都')} · 国家首都</div><button id="counterSpyBtn">全民反间谍搜查 <small>120金币</small></button><button id="broadcastToggle">对全民发布通告</button><div id="broadcastBox" class="hidden"><textarea id="broadcastText" maxlength="160" placeholder="例如：全国立即搜查间谍，保护军工机密！"></textarea><button id="sendBroadcast">发送通告</button></div><button id="capitalIntelBtn">查看情报档案</button><button id="relocateCapitalBtn">迁移首都 <small>5金币</small></button>`;
    $('counterSpyBtn').addEventListener('click', () => counterSpySearch());
    $('broadcastToggle').addEventListener('click', () => $('broadcastBox').classList.toggle('hidden'));
    $('sendBroadcast').addEventListener('click', () => {
      const text = $('broadcastText').value.trim();
      if (!text) return;
      const message = { text: `【${menu.country.name}全民通告】${text}`, sender: '国家广播', senderId: chatSenderId, channel: 'world', room: menu.room };
      addChatMessage(message);
      if (chatBus) chatBus.postMessage(message);
      game.eventLog.push(`全民通告：${text}`);
      toast('全民通告已发送至世界频道', 'success');
      if (/间谍|搜查|渗透/.test(text)) counterSpySearch(true);
      $('capitalQuickActions').classList.add('hidden');
    });
    $('capitalIntelBtn').addEventListener('click', () => { $('capitalQuickActions').classList.add('hidden'); openIntelPanel(); });
    $('relocateCapitalBtn').addEventListener('click', () => {
      $('capitalQuickActions').classList.add('hidden');
      openCatalog('build');
      setPlacement('build', buildTypes[0]);
    });
  }

  function counterSpySearch(free = false) {
    const player = playerNation();
    if (!free && player.gold < 120) { toast('全民搜查需要120金币', 'error'); return; }
    if (!free) player.gold -= 120;
    if (!game.enemySpies.length) { toast('搜查完成：暂未发现境外间谍', 'success'); updateGameUI(true); return; }
    const security = game.structures.filter((s) => s.nationId === player.id && (s.type === 'intel' || s.type === 'radar')).length;
    let caught = 0;
    game.enemySpies.forEach((spy) => {
      const chance = clamp(.95 - spy.level * .15 + security * .09 + (free ? -.2 : 0), .06, .94);
      if (game.rng() < chance) { spy.caught = true; caught++; }
    });
    game.enemySpies = game.enemySpies.filter((s) => !s.caught);
    toast(caught ? `反间谍搜查成功，抓获${caught}名境外间谍` : '未发现确凿证据，高等级间谍可能仍在潜伏', caught ? 'success' : 'error');
    renderIntel();
    updateGameUI(true);
  }

  function openIntelPanel() {
    $('selectionPanel').classList.add('hidden');
    $('diplomacyPanel').classList.add('hidden');
    $('researchPanel').classList.add('hidden');
    $('factoryPanel').classList.add('hidden');
    $('unPanel').classList.add('hidden');
    $('intelPanel').classList.remove('hidden');
    renderIntel();
  }

  function showGeneralMission(general, target) {
    const demand = general.demand || { unit: '精英陆军', weapon: '主战坦克', count: 2 };
    const count = clamp(Number(demand.count) || 2, 1, 6);
    openModal(`<h2>${esc(general.name)}</h2><p class="modal-subtitle">${esc(general.country || '历史名将')} · ${esc(general.style || '联合作战')} · ${esc(general.branch || '陆军')}</p><div class="general-demand"><h3>将领的出兵要求</h3><p>需要 ${esc(demand.unit || '普通陆军')} × ${count}<br>需要 ${esc(demand.weapon || '主战坦克')} × 1</p><p>指挥风格：${esc(general.style || '稳步推进')}<br>专属能力：${esc(general.skill || '提升所部攻击与防御')}</p></div><div class="modal-notice">任命与拨付部队共需 ${150 + count * 90} 金币。满足要求后，将领会立即按自己的战术风格指挥部队进攻目标。</div><button id="confirmGeneral" class="action-btn primary" style="width:100%">满足需求并下令进攻</button>`);
    $('confirmGeneral').addEventListener('click', () => deployGeneralMission(general, target, demand, count));
  }

  function deployGeneralMission(general, target, demand, count) {
    const player = playerNation();
    const capital = getStructure(player.capitalId);
    const cost = 150 + count * 90;
    if (!capital) { toast('需要首都才能为将领拨付部队', 'error'); return; }
    if (player.gold < cost) { toast(`拨付所需部队需要${cost}金币`, 'error'); return; }
    player.gold -= cost;
    const units = [];
    const normal = D.unitTypes.find((u) => u.name.includes(demand.unit)) || D.unitTypes.find((u) => u.name.includes('精英陆军')) || D.unitTypes[0];
    for (let i = 0; i < count; i++) {
      const unit = createUnit(normal, player, capital.x + 60 + i * 24, capital.y + 65, false);
      if (unit) { unit.generalId = general.id; unit.veteran = .18; units.push(unit); }
    }
    const weaponList = D.weapons[general.branch === '空军' ? 'air' : general.branch === '海军' ? 'navy' : 'army'] || D.weapons.army;
    const weapon = weaponList.find((w) => demand.weapon && w.name.includes(demand.weapon)) || weaponList[0];
    const weaponUnit = createUnit(weapon, player, capital.x + 45, capital.y + 95, false);
    if (weaponUnit && (weaponUnit.domain !== 'sea' || !isLand(weaponUnit.x, weaponUnit.y))) {
      weaponUnit.generalId = general.id;
      units.push(weaponUnit);
    } else if (weaponUnit) {
      game.units.splice(game.units.indexOf(weaponUnit), 1);
    }
    const mission = { id: `mission-${game.effectSerial++}`, general, target, units: units.map((u) => u.id), created: game.time };
    game.missions.push(mission);
    applyGeneralTactic(mission, units);
    closeModal();
    cancelPlacement();
    game.effects.push({ type: 'general', x: target.x, y: target.y, age: 0, duration: 8, color: player.color });
    toast(`${general.name}已获得所需部队，正以“${general.style || '稳步推进'}”风格发起进攻`, 'success');
    updateGameUI(true);
  }

  function applyGeneralTactic(mission, units) {
    const origin = units.reduce((p, u) => ({ x: p.x + u.x / units.length, y: p.y + u.y / units.length }), { x: 0, y: 0 });
    const target = mission.target;
    const dx = target.x - origin.x, dy = target.y - origin.y, length = Math.max(1, Math.hypot(dx, dy));
    const px = -dy / length, py = dx / length;
    const style = mission.general.style || '';
    units.forEach((unit, index) => {
      const side = index % 2 ? 1 : -1;
      let path;
      if (/钳形|夹击|装甲突击|闪击/.test(style)) {
        path = [{ x: origin.x + dx * .52 + px * side * 260, y: origin.y + dy * .52 + py * side * 260 }, { x: target.x + px * side * 90, y: target.y + py * side * 90 }, target];
      } else if (/包围|纵深/.test(style)) {
        path = [{ x: origin.x + dx * .35 + px * side * 310, y: origin.y + dy * .35 + py * side * 310 }, { x: target.x - dx * .12 + px * side * 210, y: target.y - dy * .12 + py * side * 210 }, target];
      } else if (/游击|偷袭/.test(style)) {
        path = [{ x: lerp(origin.x, target.x, .3) + (game.rng() - .5) * 300, y: lerp(origin.y, target.y, .3) + (game.rng() - .5) * 300 }, { x: lerp(origin.x, target.x, .7) + (game.rng() - .5) * 220, y: lerp(origin.y, target.y, .7) + (game.rng() - .5) * 220 }, target];
      } else {
        path = [{ x: lerp(origin.x, target.x, .48), y: lerp(origin.y, target.y, .48) }, target];
      }
      unit.path = path.map((p) => ({ x: clamp(p.x + index * 10, 10, WORLD_W - 10), y: clamp(p.y + index * 8, 10, WORLD_H - 10) }));
      unit.resting = false;
    });
  }

  function exploitOilField(field) {
    const player = playerNation();
    if (field.exploitedBy === player.id) { toast(`${field.name || '油田'}正在生产：每秒 ${field.rate.toFixed(1)} 石油`); return; }
    const owner = ownerAt(field.x, field.y);
    if (owner && owner !== player.id) { toast('这处油田位于他国领土，请先扩张并控制该区域', 'error'); return; }
    if (player.gold < 160) { toast('购买石油开采设备（抽油机）需要160金币', 'error'); return; }
    openModal(`<h2>购买石油开采设备</h2><p class="modal-subtitle">${esc(field.name || '油田')} · 预计每秒产出 ${field.rate.toFixed(1)} 石油</p><div class="modal-notice">开采石油必须购买抽油机设备（160 金币）。购买后抽油机会立即安装在油田上并持续产油；敌军可以用导弹或部队摧毁抽油机，届时油田将停产。</div><button id="buyOilRig" class="action-btn primary" style="width:100%">购买抽油机并安装（160 金币）</button>`);
    $('buyOilRig').addEventListener('click', () => installOilRig(field));
  }

  function installOilRig(field) {
    const player = playerNation();
    if (field.exploitedBy === player.id) { closeModal(); return; }
    if (player.gold < 160) { toast('金币不足，无法购买抽油机', 'error'); return; }
    const owner = ownerAt(field.x, field.y);
    if (owner && owner !== player.id) { toast('这处油田位于他国领土', 'error'); return; }
    player.gold -= 160;
    const rig = { id: `structure-${game.structureSerial++}`, type: 'oil_rig', nationId: player.id, x: field.x, y: field.y, hp: 260, maxHp: 260, fieldId: field.id };
    game.structures.push(rig);
    field.exploitedBy = player.id;
    field.structureId = rig.id;
    claimTerritory(player.id, field.x, field.y, 112);
    closeModal();
    game.effects.push({ type: 'deploy', x: field.x, y: field.y, age: 0, duration: 1.2, color: player.color });
    toast(`抽油机安装完成，${field.name || '油田'}开始开采，每秒产出 ${field.rate.toFixed(1)} 石油`, 'success');
    updateGameUI(true);
  }

  function toast(message, type = '') {
    const stack = $('toastStack');
    while (stack.children.length >= 4) stack.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  // 科研中心
  function openResearchPanel() {
    if (!game) return;
    $('selectionPanel').classList.add('hidden');
    $('diplomacyPanel').classList.add('hidden');
    $('intelPanel').classList.add('hidden');
    $('catalogPanel').classList.add('hidden');
    $('factoryPanel').classList.add('hidden');
    $('unPanel').classList.add('hidden');
    $('researchPanel').classList.remove('hidden');
    renderResearchPanel();
  }

  function renderResearchPanel() {
    const root = $('researchContent');
    if (!root || !game) return;
    const player = playerNation();
    const factories = factoryCount(player);
    const economy = economyPower(player);
    const html = game.research.projects.map((p) => {
      const specs = p.specs.map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('');
      const reqFactory = p.reqFactories || 0, reqEconomy = p.reqEconomy || 0;
      const reqMet = factories >= reqFactory && economy >= reqEconomy;
      const reqText = (reqFactory || reqEconomy) ? `<p class="command-note" style="color:${reqMet ? '#9ab08d' : '#c98f7f'}">工业门槛：工厂 ${factories}/${reqFactory} 座 · 经济体量 ${format(economy)}/${format(reqEconomy)}${reqMet ? '（已满足）' : '（未满足）'}</p>` : '';
      let action = '';
      if (p.status === '未研发') action = `<button class="action-btn primary research-btn" data-action="research" data-id="${p.id}" ${reqMet ? '' : 'disabled'}>支付 ${format(p.cost)} 金币研发</button>`;
      else if (p.status === '研发中') action = `<div class="meter"><i style="width:${clamp(p.progress / (p.days * 6) * 100, 0, 100)}%"></i></div><p class="command-note">研发方回函：预计需要 ${p.days} 天完成，已进行 ${(p.progress / 6).toFixed(1)} 天</p>`;
      else if (p.status === '待试飞') action = `<button class="action-btn primary research-btn" data-action="test" data-id="${p.id}">${p.kind === 'missile' ? '开始试射 / 验收' : '开始试飞 / 验收'}</button>`;
      else if (p.status === '试飞中') action = `<div class="meter"><i style="width:${clamp(p.testProgress / 5 * 100, 0, 100)}%"></i></div><p class="command-note">${p.kind === 'missile' ? '试射' : '试飞'}进行中，请稍候…</p>`;
      else action = `<button class="action-btn primary research-btn" data-action="produce" data-id="${p.id}">${p.kind === 'missile' ? '量产列装' : '量产'} · ${format(p.prodCost)} 金币</button><p class="command-note">${p.kind === 'missile' ? `试射成功，已量产列装 ${p.built} 枚` : `试飞成功，已量产 ${p.built} 架/辆/艘`}</p>`;
      return `<div class="research-card"><div class="research-head"><span class="unit-glyph">${esc(p.icon)}</span><div><strong>${esc(p.name)}</strong><small>${esc(p.category)} · 状态：${esc(p.status)}</small></div></div><div class="research-specs">${specs}</div><p class="command-note">研发金额：${format(p.cost)} 金币 · 工期：${p.days} 天 · ${p.kind === 'missile' ? '量产列装' : '量产单价'}：${format(p.prodCost)} 金币</p>${reqText}${action}</div>`;
    }).join('');
    root.innerHTML = `<div class="modal-notice">任何装备与导弹都可在科研中心立项研发，但高级项目取决于工厂数量与经济体量，需要投入大额资金。当前国库：${format(player.gold)} 金币 · 工厂 ${factories} 座 · 经济体量 ${format(economy)}</div>${html}`;
    $$('.research-btn', root).forEach((btn) => btn.addEventListener('click', () => {
      const id = btn.dataset.id, action = btn.dataset.action;
      if (action === 'research') startResearch(id);
      else if (action === 'test') startTestFlight(id);
      else massProduce(id);
    }));
  }

  function startResearch(id) {
    const project = game.research.projects.find((p) => p.id === id);
    const player = playerNation();
    if (!project || project.status !== '未研发') return;
    const factories = factoryCount(player), economy = economyPower(player);
    if (factories < (project.reqFactories || 0)) { toast(`工业实力不足：研发 ${project.name} 需要至少 ${project.reqFactories} 座工厂（当前 ${factories} 座）`, 'error'); return; }
    if (economy < (project.reqEconomy || 0)) { toast(`经济体量不足：研发 ${project.name} 需要经济体量 ${format(project.reqEconomy)}（当前 ${format(economy)}）`, 'error'); return; }
    if (player.gold < project.cost) { toast(`研发 ${project.name} 需要 ${format(project.cost)} 金币`, 'error'); return; }
    player.gold -= project.cost;
    project.status = '研发中';
    project.progress = 0;
    game.eventLog.push(`支付${project.cost}金币研发${project.name}`);
    toast(`研发方回函：${project.name}预计需要 ${project.days} 天完成，已收到 ${format(project.cost)} 金币。`, 'success');
    renderResearchPanel();
    updateGameUI(true);
  }

  function submitCustomResearch() {
    if (!game) return;
    const player = playerNation();
    if (!player) return;
    const name = ($('crName').value || '').trim();
    const category = ($('crCategory').value || '').trim() || '自定义研发项目';
    const domain = $('crDomain').value;
    const tonnage = ($('crTonnage').value || '').trim() || '未填写';
    const perf = ($('crPerf').value || '').trim() || '按需求定制';
    const cost = Math.round(Number($('crCost').value));
    const days = Math.round(Number($('crDays').value));
    if (!name) { toast('请填写你要研发的装备名称', 'error'); return; }
    if (!Number.isFinite(cost) || cost < 100) { toast('交付金额至少 100 金币', 'error'); return; }
    if (!Number.isFinite(days) || days < 1 || days > 60) { toast('工期请填写 1 到 60 天', 'error'); return; }
    if (player.gold < cost) { toast(`国库金币不足：提交 ${name} 需要 ${format(cost)} 金币（当前 ${format(player.gold)}）`, 'error'); return; }
    player.gold -= cost;
    const serial = (game.customResearchSerial || 0) + 1;
    game.customResearchSerial = serial;
    const id = `custom-${serial}`;
    const icon = domain === 'air' ? '✈' : domain === 'navy' ? '⚓' : domain === 'missile' ? '⌁' : '⛨';
    const prodCost = Math.max(100, Math.round(cost * .5));
    const specs = [['性能与其他信息', perf], ['吨位', tonnage]];
    const project = {
      id, name, category, domainKey: domain, icon, specs, cost, days, prodCost,
      perf, tonnage, reqFactories: 0, reqEconomy: 0, status: '研发中', progress: 0, testProgress: 0, built: 0,
      kind: domain === 'missile' ? 'missile' : 'custom'
    };
    if (domain === 'missile') {
      const range = clamp(Math.round(Number($('crRange').value) || 2800), 800, 6000);
      const attack = clamp(Math.round(Number($('crDamage').value) || 520), 100, 3000);
      const chain = clamp(Math.round(Number($('crChain').value) || 150), 40, 400);
      const mid = `custom_missile_${serial}`;
      MISSILE_TYPES.push({
        id: mid, name, icon: '⌁', category, desc: perf, range, attack,
        chainRadius: chain, cost: prodCost, color: '#e8c98a'
      });
      project.missileId = mid;
      specs.push(['射程', `${range} 公里`], ['爆炸伤害', `${attack}`], ['殉爆范围', `${chain} 米`]);
    } else {
      const label = domain === 'air' ? '架' : domain === 'navy' ? '艘' : '辆';
      project.unitLabel = label;
    }
    game.research.projects.unshift(project);
    game.eventLog.push(`支付${cost}金币立项研发${name}`);
    toast(`研发方回函：已收到 ${format(cost)} 金币，${name}（${category} · ${tonnage}）预计需要 ${days} 天完成。`, 'success');
    renderResearchPanel();
    updateGameUI(true);
  }

  function startTestFlight(id) {
    const project = game.research.projects.find((p) => p.id === id);
    if (!project || project.status !== '待试飞') return;
    project.status = '试飞中';
    project.testProgress = 0;
    toast(`${project.name} 开始${project.kind === 'missile' ? '试射' : '试飞'}，请等待${project.kind === 'missile' ? '试射' : '试飞'}结果…`);
    renderResearchPanel();
  }

  function spawnResearchUnit(project) {
    if (project.kind === 'missile') return null;
    const player = playerNation();
    let weapon;
    if (project.kind === 'custom') {
      const list = D.weapons[project.domainKey] || [];
      const base = list.slice().sort((a, b) => (Number(b.attack) || 0) - (Number(a.attack) || 0))[0] || {};
      weapon = {
        ...base, name: project.name, category: project.category, domain: project.domainKey,
        icon: project.icon, cost: project.prodCost, desc: project.perf || base.desc,
        tonnage: project.tonnage || base.tonnage
      };
    } else {
      weapon = (D.weapons[project.domainKey] || []).find((w) => w.name.includes(project.weaponName)) || (D.weapons[project.domainKey] || [])[0];
    }
    const capital = getStructure(player.capitalId);
    const pos = capital || player.spawn;
    let x = pos.x + 90, y = pos.y + 90;
    if (project.domainKey === 'air') {
      const stats = normalizeUnitData(weapon, 'air');
      const runway = game.structures.find((s) => s.nationId === player.id && s.type.startsWith('runway') && (s.width || 0) >= stats.runwayWidth);
      if (runway) { x = runway.x; y = runway.y + 46; }
    } else if (project.domainKey === 'navy') {
      const port = game.structures.find((s) => s.nationId === player.id && s.type === 'port');
      if (port) { x = port.x + 100; y = port.y + 60; }
      else {
        for (let r = 120; r <= 700; r += 60) {
          let found = false;
          for (let a = 0; a < 14; a++) {
            const px = pos.x + Math.cos(a / 14 * TAU) * r, py = pos.y + Math.sin(a / 14 * TAU) * r;
            if (px > 10 && py > 10 && px < WORLD_W - 10 && py < WORLD_H - 10 && !isLand(px, py)) { x = px; y = py; found = true; break; }
          }
          if (found) break;
        }
      }
    }
    const unit = createUnit(weapon, player, x, y, false);
    if (unit) {
      unit.prototype = true;
      unit.veteran = Math.max(unit.veteran, .12);
      game.effects.push({ type: 'deploy', x: unit.x, y: unit.y, age: 0, duration: 1.2, color: player.color });
    }
    return unit;
  }

  function massProduce(id) {
    const project = game.research.projects.find((p) => p.id === id);
    const player = playerNation();
    if (!project || (project.status !== '可量产' && project.status !== '已量产')) return;
    if (player.gold < project.prodCost) { toast(`量产 ${project.name} 需要 ${format(project.prodCost)} 金币`, 'error'); return; }
    player.gold -= project.prodCost;
    project.built++;
    if (project.kind === 'missile') {
      game.unlockedMissiles.add(project.missileId);
      toast(`${project.name} 已量产列装（第 ${project.built} 枚）：可在导弹发射台/发射井装载发射`, 'success');
    } else {
      spawnResearchUnit(project);
      toast(`${project.name} 已量产（第 ${project.built} 架/辆/艘）`, 'success');
    }
    renderResearchPanel();
    updateGameUI(true);
  }

  function updateResearch(dt) {
    if (!game.research) return;
    let changed = false;
    for (const project of game.research.projects) {
      if (project.status === '研发中') {
        project.progress += dt;
        if (project.progress >= project.days * 6) {
          project.status = '待试飞';
          changed = true;
          toast(`${project.name} 研发完成，请到科研中心进行试飞。`, 'success');
          game.eventLog.push(`${project.name}研发完成`);
        }
      } else if (project.status === '试飞中') {
        project.testProgress += dt;
        if (project.testProgress >= 5) {
          project.status = '可量产';
          project.built = 0;
          if (project.kind !== 'missile') {
            spawnResearchUnit(project);
            // 试飞成功 → 本局限定加入武器库（武器面板可直接购买列装）
            if (!project.inArmory) {
              project.inArmory = true;
              const list = D.weapons[project.domainKey] || [];
              const base = list.slice().sort((a, b) => (Number(b.attack) || 0) - (Number(a.attack) || 0))[0] || {};
              (D.weapons[project.domainKey] = D.weapons[project.domainKey] || []).push({
                ...base, id: `session-${project.id}`, name: project.name, category: project.category,
                domain: project.domainKey, icon: project.icon, cost: project.prodCost,
                desc: project.perf || base.desc, tonnage: project.tonnage || base.tonnage, sessionUnlock: true
              });
              toast(`${project.name} 试飞成功，已加入武器库（本局限定）：可在武器面板购买列装`, 'success');
            }
          }
          changed = true;
          toast(project.kind === 'missile' ? `${project.name}试射成功，现已开放量产列装！` : `试飞成功一架 ${project.name}，现已开放量产！`, 'success');
          game.eventLog.push(`${project.name}${project.kind === 'missile' ? '试射' : '试飞'}成功`);
        }
      }
    }
    if (changed && !$('researchPanel').classList.contains('hidden')) renderResearchPanel();
  }

  // ============ 公民企业：城镇人民自发创业，玩家可预订生产（企业自定价） ============
  const ENTERPRISE_NAMES = ['星光重工', '远航科技', '铁狮机械', '蓝湾电子', '宏图动力', '天狼制造', '赤狐工坊', '海鸥精密', '北斗智造', '猛虎军工', '金穗机械', '青锋工具'];
  const ENTERPRISE_PRODUCTS = [
    { key: 'tank', label: '主战坦克', unit: () => ({ name: '民企定制坦克', category: '履带兵', domain: 'land', cost: 0, manpower: 820, attack: 128, defense: 116, speed: 58, icon: '▣', desc: '民营企业定制生产的主战坦克' }) },
    { key: 'jet', label: '战斗机', unit: () => ({ name: '民企定制战机', category: '精英陆军', domain: 'air', cost: 0, manpower: 320, attack: 150, defense: 60, speed: 240, range: 210, icon: '✈', runwayWidth: 30, desc: '民营航空企业组装的战斗机' }) },
    { key: 'artillery', label: '自行火炮', unit: () => ({ name: '民企定制火炮', category: '履带兵', domain: 'land', cost: 0, manpower: 640, attack: 142, defense: 70, speed: 52, range: 300, icon: '◉', desc: '民营企业生产的自行火炮' }) },
    { key: 'missile', label: '巡航导弹', missile: 'scud' }
  ];

  function updateEnterprises(dt) {
    if (!game) return;
    //人民不定时自发创业：在己方城镇开设新企业
    game.enterpriseTimer = (game.enterpriseTimer ?? 12) - dt;
    if (game.enterpriseTimer <= 0) {
      game.enterpriseTimer = 16 + game.rng() * 18;
      const player = playerNation();
      const ownedTowns = (game.towns || []).filter((t) => !t.destroyed && ownerAt(t.x, t.y) === player.id);
      const free = ownedTowns.filter((t) => !(game.enterprises || []).some((e) => e.townId === t.id));
      if (free.length) {
        const town = free[Math.floor(game.rng() * free.length)];
        const product = ENTERPRISE_PRODUCTS[Math.floor(game.rng() * ENTERPRISE_PRODUCTS.length)];
        const name = ENTERPRISE_NAMES[Math.floor(game.rng() * ENTERPRISE_NAMES.length)];
        game.enterprises = game.enterprises || [];
        game.enterprises.push({
          id: `ent-${game.effectSerial++}`, townId: town.id, x: town.x, y: town.y,
          name, product, price: Math.round((600 + game.rng() * 1000) / 50) * 50
        });
        toast(`人民创业潮：${town.name}成立了“${name}”，可预订生产${product.label}（企业自定价）`);
        game.eventLog.push(`${town.name}新开办民营企业“${name}”`);
      }
    }
    // 交付订单
    if (game.enterpriseOrders && game.enterpriseOrders.length) {
      for (let i = game.enterpriseOrders.length - 1; i >= 0; i--) {
        const order = game.enterpriseOrders[i];
        order.t += dt;
        if (order.t < order.dur) continue;
        game.enterpriseOrders.splice(i, 1);
        const town = (game.towns || []).find((t) => t.id === order.ent.townId);
        if (!town || ownerAt(town.x, town.y) !== playerNation().id) {
          toast(`“${order.ent.name}”交付失败：${town ? town.name : '所在城镇'}已不在我国控制之下`, 'error');
          continue;
        }
        if (order.ent.product.missile) {
          const pad = game.structures.find((s) => s.nationId === playerNation().id && (s.type === 'missile_pad' || s.type === 'missile_silo'));
          game.unlockedMissiles.add(order.ent.product.missile);
          if (pad) { pad.loadedMissiles = pad.loadedMissiles || []; if (pad.loadedMissiles.length < 4) pad.loadedMissiles.push(order.ent.product.missile); }
          toast(`“${order.ent.name}”交付：1枚${order.ent.product.label}已运抵${pad ? '发射台装填' : '仓库'}（已解锁该型导弹）`, 'success');
        } else {
          const u = createUnit(order.ent.product.unit(), playerNation(), town.x + 40, town.y + 40, false, true);
          if (u) {
            game.effects.push({ type: 'deploy', x: u.x, y: u.y, age: 0, duration: 1.2, color: playerNation().color });
            toast(`“${order.ent.name}”交付完成：${u.name} 已在${town.name}下线`, 'success');
          }
        }
        game.eventLog.push(`企业“${order.ent.name}”完成预订订单：${order.ent.product.label}`);
        updateGameUI(true);
      }
    }
  }

  function openEnterprisePanel(ent) {
    const player = playerNation();
    const town = (game.towns || []).find((t) => t.id === ent.townId);
    const delivering = (game.enterpriseOrders || []).some((o) => o.ent.id === ent.id);
    openModal(`<h2>${esc(ent.name)} · 民营企业</h2><p class="modal-subtitle">位于 ${esc(town ? town.name : '城镇')} · 人民自办 · 自主定价</p><div class="factory-product"><strong>${esc(ent.product.label)}</strong><small>企业自定价：${format(ent.price)} 金币 · 交付周期约 ${Math.round(14 + ent.price / 200)} 秒<br>产能与定价由企业自主决定（比国营工厂略贵，但无需工厂）</small><br><button class="action-btn primary" id="orderEnt" ${delivering || town && ownerAt(town.x, town.y) !== player.id ? 'disabled' : ''}>${delivering ? '生产中…' : '预订生产'}</button></div><div class="modal-notice">预订后企业开工生产，交付时装备直接开到城镇；若城镇在交付前失守，订单作废。</div>`);
    const btn = $('orderEnt');
    if (btn) btn.addEventListener('click', () => {
      if (player.gold < ent.price) { toast(`预订需要 ${format(ent.price)} 金币（企业自定价）`, 'error'); return; }
      player.gold -= ent.price;
      game.enterpriseOrders = game.enterpriseOrders || [];
      game.enterpriseOrders.push({ ent, t: 0, dur: 14 + ent.price / 200 });
      toast(`已向“${ent.name}”预订${ent.product.label}：${format(ent.price)} 金币，生产中…`, 'success');
      closeModal(); updateGameUI(true);
    });
  }

  // ============ 民用产业：金融越强，民用产业越发达（可开办产业越多、生产越快） ============
  const CIVIL_INDUSTRIES = [
    { id: 'food', name: '食品加工', icon: '🍞', finance: 20, goods: [
      { id: 'flour', name: '精制面粉', cost: 18, time: 1.2, sale: 26 },
      { id: 'canned', name: '罐头食品', cost: 28, time: 1.8, sale: 42 }
    ] },
    { id: 'textile', name: '纺织服装', icon: '🧵', finance: 26, goods: [
      { id: 'cloth', name: '棉布', cost: 24, time: 1.5, sale: 36 },
      { id: 'garment', name: '成衣', cost: 42, time: 2.4, sale: 64 }
    ] },
    { id: 'appliance', name: '家电制造', icon: '📺', finance: 34, goods: [
      { id: 'fan', name: '电风扇', cost: 55, time: 2.6, sale: 84 },
      { id: 'fridge', name: '电冰箱', cost: 96, time: 4.2, sale: 148 }
    ] },
    { id: 'build', name: '建材家居', icon: '🧱', finance: 40, goods: [
      { id: 'cement', name: '水泥', cost: 30, time: 1.6, sale: 44 },
      { id: 'furniture', name: '家具', cost: 70, time: 3.2, sale: 108 }
    ] },
    { id: 'auto', name: '汽车制造', icon: '🚗', finance: 48, goods: [
      { id: 'sedan', name: '家用轿车', cost: 180, time: 6, sale: 282 },
      { id: 'truck', name: '商用卡车', cost: 260, time: 8, sale: 410 }
    ] },
    { id: 'electronics', name: '电子信息', icon: '📱', finance: 56, goods: [
      { id: 'phone', name: '智能手机', cost: 140, time: 5, sale: 222 },
      { id: 'pc', name: '个人电脑', cost: 200, time: 6.5, sale: 318 }
    ] },
    { id: 'pharma', name: '医药生物', icon: '💊', finance: 64, goods: [
      { id: 'med', name: '常用药品', cost: 120, time: 4.5, sale: 196 },
      { id: 'vaccine', name: '疫苗制剂', cost: 240, time: 8, sale: 396 }
    ] },
    { id: 'aviation', name: '民用航空', icon: '✈', finance: 74, goods: [
      { id: 'drone', name: '民用无人机', cost: 320, time: 9, sale: 520 },
      { id: 'liner', name: '支线客机', cost: 1200, time: 22, sale: 1960 }
    ] },
    { id: 'semi', name: '半导体新能源', icon: '⚡', finance: 84, goods: [
      { id: 'chip', name: '芯片模组', cost: 420, time: 10, sale: 690 },
      { id: 'panel', name: '光伏组件', cost: 360, time: 9, sale: 590 }
    ] }
  ];
  let civilSelected = 'food';

  // 金融指数（0-100）：国库、民心、工业、领土与民用繁荣共同决定
  function nationFinance(nation) {
    if (!nation || !game) return 0;
    const land = (game.landCounts && game.landCounts[nation.id]) || 0;
    const structures = game.structures.filter((s) => s.nationId === nation.id && s.hp > 0).length;
    const score = 15 + Math.min(28, nation.gold / 35) + (nation.stability ?? 75) * .18 + Math.min(20, factoryCount(nation) * 5)
      + Math.min(8, land * .25) + Math.min(6, structures * .3) + (game.civilBoom || 0);
    return clamp(Math.round(score), 0, 100);
  }
  function civilSpeed(nation) { return Math.round((0.6 + nationFinance(nation) / 100 * 0.9) * 100) / 100; }
  function civilPanelVisible() { const p = $('civilPanel'); return !!(p && !p.classList.contains('hidden')); }

  function openCivilPanel() {
    if (!game || !playerNation()) return;
    $('civilPanel').classList.remove('hidden');
    renderCivilPanel();
  }

  function renderCivilPanel() {
    const root = $('civilContent');
    const player = playerNation();
    if (!root || !player || !game) return;
    const finance = nationFinance(player);
    const speed = civilSpeed(player);
    const unlocked = CIVIL_INDUSTRIES.filter((ind) => finance >= ind.finance);
    if (!CIVIL_INDUSTRIES.some((i) => i.id === civilSelected && finance >= i.finance)) civilSelected = (unlocked[0] || CIVIL_INDUSTRIES[0]).id;
    const ind = CIVIL_INDUSTRIES.find((i) => i.id === civilSelected) || CIVIL_INDUSTRIES[0];
    const orders = game.civilOrders || [];
    const ordersHtml = orders.length ? orders.map((o) => `<div class="factory-order"><strong>${esc(o.goodName)} × ${o.total}</strong><small>剩余 ${o.remaining} 件 · 单件进度 ${Math.min(100, Math.round(o.progress / o.time * 100))}% · 待回款 ${format(o.sale * o.remaining)} 金币</small><div class="meter"><i style="width:${clamp(o.progress / o.time * 100, 0, 100)}%"></i></div></div>`).join('') : '<p class="command-note">暂无民用订单：选择产业 → 选产品 → 填写订购数量并付款，交付后售出回款。</p>';
    root.innerHTML = `
      <div class="modal-notice"><strong>金融指数 ${finance} / 100</strong> · 民用生产速度 ×${speed.toFixed(2)} · 民用繁荣 +${game.civilBoom || 0} · 已开办 ${unlocked.length}/${CIVIL_INDUSTRIES.length} 个产业 · 国库 ${format(player.gold)} 金币<br>金融越强 → 民用产业发展越快、可开办的产业越多；每完成一笔订单金融指数 +1。</div>
      <div class="civil-industries">${CIVIL_INDUSTRIES.map((it) => {
        const ok = finance >= it.finance;
        return `<button class="civil-ind${ok ? '' : ' locked'}${it.id === ind.id ? ' active' : ''}" data-cind="${it.id}" type="button"><span>${it.icon}</span><strong>${esc(it.name)}</strong><small>${ok ? '可开办' : '需金融指数 ' + it.finance}</small></button>`;
      }).join('')}</div>
      <div class="research-card">
        <div class="research-head"><div><strong>${ind.icon} ${esc(ind.name)}</strong><small>${finance >= ind.finance ? '点产品右侧填写订购数量并付款，交付后自动售出回款' : '金融指数达到 ' + ind.finance + ' 后可开办（当前 ' + finance + '）'}</small></div></div>
        ${ind.goods.map((g, gi) => `
          <div class="civil-good">
            <div><strong>${esc(g.name)}</strong><small>采购价 ${format(g.cost)} 金币/件 · 生产 ${g.time} 秒/件 · 交付回款 ${format(g.sale)} 金币/件（利润 ${format(g.sale - g.cost)}）</small></div>
            <div class="factory-row"><input class="civil-qty" data-gi="${gi}" type="number" min="1" max="50" value="10"><button class="action-btn primary" data-corder="${gi}" type="button" ${finance >= ind.finance ? '' : 'disabled'}>订购并付款</button></div>
          </div>`).join('')}
      </div>
      <div class="research-card"><div class="research-head"><div><strong>民用订单</strong><small>产品下线后自动售出回款；每完成一笔订单金融指数 +1（民用繁荣）</small></div></div>${ordersHtml}</div>`;
    root.querySelectorAll('[data-cind]').forEach((b) => b.addEventListener('click', () => {
      const it = CIVIL_INDUSTRIES.find((x) => x.id === b.dataset.cind);
      if (!it) return;
      const cur = nationFinance(playerNation());
      if (cur < it.finance) { toast(`${it.name} 需要金融指数 ${it.finance}（当前 ${cur}），先发展经济吧`, 'error'); return; }
      civilSelected = it.id;
      renderCivilPanel();
    }));
    root.querySelectorAll('[data-corder]').forEach((b) => b.addEventListener('click', () => {
      const gi = Number(b.dataset.corder);
      const input = root.querySelector(`.civil-qty[data-gi="${gi}"]`);
      orderCivil(ind, gi, input ? Number(input.value) : 1);
    }));
  }

  function orderCivil(industry, goodIndex, quantity) {
    const player = playerNation();
    const good = industry && industry.goods && industry.goods[goodIndex];
    if (!player || !good) return;
    const finance = nationFinance(player);
    if (finance < industry.finance) { toast(`${industry.name} 需要金融指数 ${industry.finance}（当前 ${finance}）`, 'error'); return; }
    const qty = clamp(Math.floor(quantity || 1), 1, 50);
    const total = good.cost * qty;
    if (player.gold < total) { toast(`采购资金不足：${good.name} × ${qty} 需要 ${format(total)} 金币`, 'error'); return; }
    player.gold -= total;
    game.civilOrders = game.civilOrders || [];
    game.civilOrders.push({ id: `civil-${game.effectSerial++}`, goodName: good.name, cost: good.cost, sale: good.sale, time: good.time, progress: 0, remaining: qty, total: qty });
    toast(`已订购 ${good.name} × ${qty}：支付 ${format(total)} 金币，交付后回款 ${format(good.sale * qty)} 金币`, 'success');
    renderCivilPanel();
    updateGameUI(true);
  }

  function updateCivil(dt) {
    if (!game.civilOrders || !game.civilOrders.length) return;
    const player = playerNation();
    if (!player) return;
    const speed = civilSpeed(player);
    let changed = false;
    for (const order of game.civilOrders.slice()) {
      order.progress += dt * speed;
      if (order.progress < order.time) continue;
      order.progress -= order.time;
      order.remaining--;
      player.gold += order.sale;
      changed = true;
      if (order.remaining <= 0) {
        game.civilOrders.splice(game.civilOrders.indexOf(order), 1);
        game.civilBoom = Math.min(15, (game.civilBoom || 0) + 1);
        toast(`民用产业交付：${order.goodName} × ${order.total} 已售出，回款 ${format(order.sale * order.total)} 金币（金融指数 +1）`, 'success');
      }
    }
    if (changed && civilPanelVisible() && game.time - (game.civilUiAt || 0) > .4) {
      game.civilUiAt = game.time;
      renderCivilPanel();
    }
  }

  // 运输机装载
  function transportLoadWeight(unit) { return unit.armor ? 360 : Math.ceil(unit.manpower / 5); }

  // 火车运兵：选中陆军点击火车上车，抵达端点自动卸载
  function trainBoard(rail) {
    const train = rail.train;
    const units = selectedUnits().filter((u) => u.domain === 'land' && !u.garrisoned);
    if (!units.length) { toast('请先选中要乘坐火车的陆军部队', 'error'); return; }
    train.cargo = train.cargo || [];
    let n = 0;
    for (const u of units) {
      if (train.cargo.length >= 3) break;
      train.cargo.push(u);
      game.units = game.units.filter((x) => x !== u);
      game.selected.delete(u.id);
      n++;
    }
    if (!n) { toast('火车每列最多运载 3 支部队', 'error'); return; }
    toast(`${n} 支部队已上火车（${train.cargo.length}/3），抵达铁路端点后自动下车`, 'success');
    renderSelectionPanel();
    updateGameUI(true);
  }

  function trainUnload(train, rail) {
    if (!train.cargo || !train.cargo.length) return;
    const units = train.cargo;
    units.forEach((u, i) => {
      u.x = train.x + (i - (units.length - 1) / 2) * 32;
      u.y = train.y + 30;
      u.path = [];
      game.units.push(u);
    });
    if (rail.nationId === playerNation().id) toast(`火车抵达端点：${units.length} 支部队已下车`, 'success');
    train.cargo = [];
  }

  function loadTransport() {
    const units = selectedUnits();
    if (units.length !== 1) return;
    const plane = units[0];
    if (!plane.transportCapacity) { toast('只有运输机可以装载陆军与坦克', 'error'); return; }
    const used = plane.cargo.reduce((sum, c) => sum + c.weight, 0);
    const candidates = game.units.filter((u) => u.nationId === plane.nationId && u.domain === 'land' && u.id !== plane.id && u.manpower > 0 && !plane.cargo.some((c) => c.unit.id === u.id))
      .sort((a, b) => dist(a, plane) - dist(b, plane));
    const target = candidates.find((u) => dist(u, plane) < 220 && used + transportLoadWeight(u) <= plane.transportCapacity);
    if (!target) {
      const near = candidates[0];
      if (near && dist(near, plane) < 220) toast(`装载上限 ${plane.transportCapacity}，剩余载重不足以装载 ${near.name}`, 'error');
      else toast('附近没有可装载的己方陆军或坦克（需靠近运输机220米内）', 'error');
      return;
    }
    game.units = game.units.filter((u) => u !== target);
    plane.cargo.push({ unit: target, weight: transportLoadWeight(target) });
    toast(`已装载 ${target.name}（载重 ${used + transportLoadWeight(target)}/${plane.transportCapacity}）`, 'success');
    renderSelectionPanel();
  }

  function unloadTransport() {
    const units = selectedUnits();
    if (units.length !== 1) return;
    const plane = units[0];
    if (!plane.cargo || !plane.cargo.length) { toast('机上没有装载部队', 'error'); return; }
    const spawned = [];
    for (const item of plane.cargo.slice()) {
      const spawn = findSpawnPoint(plane.x + (spawned.length % 3 - 1) * 34, plane.y + 40 + Math.floor(spawned.length / 3) * 30, 'land');
      if (!spawn) continue;
      item.unit.x = spawn.x; item.unit.y = spawn.y; item.unit.path = []; item.unit.resting = false;
      game.units.push(item.unit);
      spawned.push(item.unit);
    }
    if (!spawned.length) { toast('当前位置没有适合陆军卸载的陆地', 'error'); return; }
    plane.cargo = plane.cargo.filter((c) => !spawned.includes(c.unit));
    toast(`已卸载 ${spawned.length} 支部队`, 'success');
    renderSelectionPanel();
  }

  // 铁路与火车
  function pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
    return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
  }

  function updateRailways(dt) {
    for (const rail of game.structures) {
      if (rail.type !== 'rail' || !rail.train) continue;
      const train = rail.train;
      const len = Math.max(1, Math.hypot(rail.x - rail.fromX, rail.y - rail.fromY));
      train.t += train.dir * 170 * dt / len;
      if (train.t >= 1) {
        train.t = 1; train.dir = -1;
        train.x = rail.x; train.y = rail.y;
        deliverTrainSupply(rail, rail.x, rail.y, '前线车站');
        trainUnload(train, rail);
      } else if (train.t <= 0) {
        train.t = 0; train.dir = 1;
        train.x = rail.fromX; train.y = rail.fromY;
        deliverTrainSupply(rail, rail.fromX, rail.fromY, '首都');
        trainUnload(train, rail);
      }
      train.x = lerp(rail.fromX, rail.x, train.t);
      train.y = lerp(rail.fromY, rail.y, train.t);
    }
  }

  function deliverTrainSupply(rail, x, y, label) {
    const nation = getNation(rail.nationId);
    if (!nation) return;
    nation.oil += 55;
    nation.gold += 30;
    for (const unit of game.units) {
      if (unit.nationId !== rail.nationId) continue;
      if (Math.hypot(unit.x - x, unit.y - y) < 130 || (unit.maxFuel && pointToSegmentDist(unit.x, unit.y, rail.fromX, rail.fromY, rail.x, rail.y) < 55 && unit.fuel < unit.maxFuel * .5)) {
        if (unit.maxFuel) unit.fuel = unit.maxFuel;
        unit.fatigue = Math.max(0, unit.fatigue - 15);
      }
    }
    if (nation.isPlayer) toast(`火车抵达${label}：补给 +55 石油、+30 金币，并为一线的机械部队加满燃油`, 'success');
  }

  // 工厂定制生产
  function openFactoryPanel(structure) {
    if (!game || !structure) return;
    $('selectionPanel').classList.add('hidden');
    $('diplomacyPanel').classList.add('hidden');
    $('intelPanel').classList.add('hidden');
    $('researchPanel').classList.add('hidden');
    $('catalogPanel').classList.add('hidden');
    $('unPanel').classList.add('hidden');
    $('factoryPanel').classList.remove('hidden');
    game.factoryTarget = structure.id;
    renderFactoryPanel();
  }

  function renderFactoryPanel() {
    const root = $('factoryContent');
    const structure = getStructure(game.factoryTarget);
    if (!root || !structure) { $('factoryPanel').classList.add('hidden'); return; }
    const def = buildTypes.find((b) => b.id === structure.type);
    if (!def || !def.products) { $('factoryPanel').classList.add('hidden'); return; }
    const player = playerNation();
    const orders = game.factoryOrders.filter((o) => o.structureId === structure.id);
    const productOptions = def.products.map((p, i) => `<option value="${i}">${esc(p.name)} · ${format(p.cost)}金 · ${p.time}秒/件</option>`).join('');
    const first = def.products[0];
    const ordersHtml = orders.length ? orders.map((o) => `<div class="factory-order"><strong>${esc(o.productName)} × ${o.total}</strong><small>剩余 ${o.remaining} 件 · 当前件进度 ${Math.min(100, Math.round(o.progress / o.time * 100))}%</small><div class="meter"><i style="width:${clamp(o.progress / o.time * 100, 0, 100)}%"></i></div></div>`).join('') : '<p class="command-note">暂无进行中的定制订单。</p>';
    root.innerHTML = `<div class="modal-notice"><strong>${esc(def.name)}</strong><br>${esc(def.desc)}<br>工厂耐久 ${Math.round(structure.hp)} / ${Math.round(structure.maxHp || 0)} · 当前国库 ${format(player.gold)} 金币 · 工业工厂 ${factoryCount(player)} 座</div><div class="factory-product"><strong>定制产品</strong><small>${esc(first.desc || '')}</small><div class="factory-row"><select id="factoryProductSelect">${productOptions}</select><input id="factoryQty" type="number" min="1" max="20" value="1"></div><p class="command-note" id="factoryCostHint"></p><button id="factoryOrderBtn" class="action-btn primary">支付定金并下单定制</button></div><div class="research-card"><div class="research-head"><div><strong>生产订单</strong><small>产品下线后自动交付部队或售入国库</small></div></div>${ordersHtml}</div>`;
    const updateHint = () => {
      const idx = Number($('factoryProductSelect').value) || 0;
      const qty = clamp(Number($('factoryQty').value) || 1, 1, 20);
      const p = def.products[idx] || def.products[0];
      $('factoryCostHint').textContent = `${p.name} × ${qty}：需支付 ${format(p.cost * qty)} 金币，预计 ${qty * p.time} 秒完成。${p.kind === 'unit' ? '交付：' + p.desc : '交付后售出获得 ' + format((p.gold || 0) * qty) + ' 金币。'}`;
    };
    $('factoryProductSelect').addEventListener('change', updateHint);
    $('factoryQty').addEventListener('input', updateHint);
    updateHint();
    $('factoryOrderBtn').addEventListener('click', () => {
      const idx = Number($('factoryProductSelect').value) || 0;
      const qty = clamp(Number($('factoryQty').value) || 1, 1, 20);
      orderFactory(structure, idx, qty);
    });
  }

  function orderFactory(structure, productIndex, quantity) {
    const def = buildTypes.find((b) => b.id === structure.type);
    const product = def && def.products && def.products[productIndex];
    const player = playerNation();
    if (!product) return;
    const qty = clamp(quantity, 1, 20);
    const totalCost = product.cost * qty;
    if (player.gold < totalCost) { toast(`定金不足：定制 ${product.name} × ${qty} 需要 ${format(totalCost)} 金币`, 'error'); return; }
    player.gold -= totalCost;
    game.factoryOrders.push({ id: `order-${game.effectSerial++}`, structureId: structure.id, productIndex, productName: product.name, kind: product.kind, domain: product.domain, match: product.match, gold: product.gold, time: product.time, progress: 0, remaining: qty, total: qty, nationId: structure.nationId });
    toast(`已向${def.name}支付 ${format(totalCost)} 金币，定制 ${qty} 件${product.name}，预计 ${qty * product.time} 秒后陆续交付`, 'success');
    renderFactoryPanel();
    updateGameUI(true);
  }

  function updateFactories(dt) {
    if (!game.factoryOrders || !game.factoryOrders.length) return;
    let changed = false;
    for (const order of game.factoryOrders.slice()) {
      order.progress += dt;
      if (order.progress < order.time) continue;
      order.progress -= order.time;
      order.remaining--;
      const nation = getNation(order.nationId);
      const structure = getStructure(order.structureId);
      const def = structure ? buildTypes.find((b) => b.id === structure.type) : null;
      if (nation && nation.alive) {
        if (order.kind === 'goods') {
          const gain = order.gold || 0;
          nation.gold += gain;
          if (nation.isPlayer) toast(`${order.productName}交付完成，售出获得 ${format(gain)} 金币`, 'success');
        } else if (order.kind === 'unit') {
          const list = D.weapons[order.domain] || [];
          const re = new RegExp(order.match || order.productName);
          const weapon = list.find((w) => re.test(w.name)) || list[0];
          if (weapon) {
            const capital = getStructure(nation.capitalId);
            const pos = structure || capital || nation.spawn;
            const unit = createUnit(weapon, nation, pos.x + 40 + (order.total - order.remaining) * 16, pos.y + 84, false);
            if (unit && nation.isPlayer) toast(`${def ? def.name : '工厂'}交付：${unit.name}已下线并编入部队`, 'success');
          }
        }
      }
      changed = true;
      if (order.remaining <= 0) game.factoryOrders.splice(game.factoryOrders.indexOf(order), 1);
    }
    if (changed && !$('factoryPanel').classList.contains('hidden') && game.time - (game.factoryUiAt || 0) > .35) {
      game.factoryUiAt = game.time;
      renderFactoryPanel();
    }
  }

  // 国际联盟 · 联合国
  function openUNPanel() {
    if (!game) return;
    $('selectionPanel').classList.add('hidden');
    $('diplomacyPanel').classList.add('hidden');
    $('intelPanel').classList.add('hidden');
    $('researchPanel').classList.add('hidden');
    $('catalogPanel').classList.add('hidden');
    $('factoryPanel').classList.add('hidden');
    $('unPanel').classList.remove('hidden');
    renderUNPanel();
  }

  function renderUNPanel() {
    const root = $('unContent');
    if (!root || !game) return;
    const player = playerNation();
    const un = game.un || { permanent: [], member: false };
    const power = Math.round(nationPower(player));
    const permanentNations = un.permanent.map((id) => getNation(id)).filter(Boolean);
    const membersHtml = permanentNations.map((n) => `<div class="un-member">${flagNode(n.country).outerHTML}<div><strong>${esc(n.country.name)}${n.id === player.id ? ' · 我国' : ''}</strong><small>综合战力 ${format(nationPower(n))} · 常任理事国</small></div><span class="veto">VETO 否决权</span></div>`).join('') || '<p class="command-note">本局参战国中没有联合国五常。</p>';
    const others = game.nations.filter((n) => n.alive && un.member && !un.permanent.includes(n.id) && n.id !== player.id);
    const status = un.member
      ? `<div class="un-banner"><h3>${un.permanentPlayer ? '我国是联合国常任理事国' : '我国已加入联合国'}</h3><p>享有成员国权益：国家经济收入 +15%，国际援助已到账；在外交中获得更高话语权。</p><p>当前综合战力：<strong>${format(power)}</strong></p></div>`
      : `<div class="un-banner"><h3>尚未加入联合国</h3><p>联合国由五个常任理事国主导。只有当我国综合战力达到 <strong>${format(UN_JOIN_POWER)}</strong> 时，国际社会才会接纳我国加入；战力不足将被拒之门外。</p><p>当前综合战力：<strong>${format(power)}</strong> · 距离门槛还差 <strong>${format(Math.max(0, UN_JOIN_POWER - power))}</strong></p><button id="applyUNBtn" class="action-btn primary">申请加入联合国</button></div>`;
    root.innerHTML = `${status}<div class="research-card"><div class="research-head"><div><strong>五个常任理事国（五常）</strong><small>拥有否决权与最高国际地位</small></div></div>${membersHtml}</div><div class="research-card"><div class="research-head"><div><strong>其他成员国</strong><small>${others.length ? others.map((n) => esc(n.country.name)).join('、') : '暂无其他成员国'}</small></div></div><p class="command-note">提升战力方式：研发先进装备并量产、建造工厂、合并部队（合成加成提升战斗力与行军能力）、扩张领土与战略要点。</p></div>`;
    if ($('applyUNBtn')) $('applyUNBtn').addEventListener('click', applyUN);
  }

  function applyUN() {
    const player = playerNation();
    if (!game.un) return;
    if (game.un.member) { toast('我国已是联合国成员'); return; }
    const power = nationPower(player);
    if (power >= UN_JOIN_POWER) {
      game.un.member = true;
      if (!game.un.aidGiven) { game.un.aidGiven = true; player.gold += 600; }
      game.eventLog.push('我国获准加入国际联盟·联合国');
      toast(`我国以综合战力 ${format(power)} 获准加入联合国！获得国际援助600金币，经济收入+15%`, 'success');
    } else {
      game.eventLog.push('我国申请加入联合国被拒');
      toast(`申请被拒：我国综合战力 ${format(power)}，未达到联合国加入门槛 ${format(UN_JOIN_POWER)}。请继续扩军、研发与合并部队提升战力`, 'error');
    }
    renderUNPanel();
    updateGameUI(true);
  }

  function claimResourcePoint(point) {
    const player = playerNation();
    const type = STRATEGIC_TYPES[point.type];
    if (point.ownerId === player.id) { toast(`${point.name}已在控制之下：${type.desc}`); return; }
    const owner = ownerAt(point.x, point.y);
    if (owner && owner !== player.id && !isAtWar(owner, player.id)) { toast('该战略要点位于他国领土：请先宣战，或秘密渗透控制该区域', 'error'); return; }
    if (player.gold < 100) { toast('控制战略要点需要投入100金币维稳', 'error'); return; }
    player.gold -= 100;
    point.ownerId = player.id;
    claimTerritory(player.id, point.x, point.y, 92);
    toast(`已控制${point.name}：${type.desc}`, 'success');
    updateGameUI(true);
  }

  // GAME_SIMULATION
  function gameLoop(now) {
    if (!game || $('gameScreen').classList.contains('hidden')) return;
    const realDt = clamp((now - game.lastFrame) / 1000, 0, .06);
    game.lastFrame = now;
    const dt = game.paused ? 0 : realDt * game.speed;
    if (dt > 0) {
      updateGame(dt);
      // 时长系统：只在战斗中按真实秒扣时长（切后台 rAF 停止 → 自动暂停计时）
      if (window.Lobby) window.Lobby.onBattleTick(realDt);
    }
    drawGame();
    game.uiAccumulator += realDt;
    game.minimapAccumulator += realDt;
    if (game.uiAccumulator > .3) {
      updateGameUI();
      game.uiAccumulator = 0;
    }
    if (game.minimapAccumulator > .8) {
      drawMinimap();
      game.minimapAccumulator = 0;
    }
    if (!game.__ended) {
      const outcome = detectBattleOutcome();
      if (outcome) {
        game.__ended = true;
        if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx(outcome === 'win' ? 'victory' : outcome === 'lose' ? 'defeat' : 'draw');
        if (window.Lobby) window.Lobby.onBattleEnd(outcome, battleStats());
      }
    }
    requestAnimationFrame(gameLoop);
  }

  // 对局结束判定：投降/首都陷落 = 失败；消灭所有敌国或占领 60% 区域 = 胜利；限时到按区域比胜负
  function detectBattleOutcome() {
    if (!game) return null;
    if (game.gameEnded) return 'lose';
    const others = game.nations.filter((n) => !n.isPlayer);
    if (!others.length) return null;
    if (others.every((n) => !n.alive)) return 'win';
    const player = playerNation();
    if (!player) return null;
    const alive = game.nations.filter((n) => n.alive);
    const total = alive.reduce((s, n) => s + (game.landCounts[n.id] || 0), 0);
    const mine = game.landCounts[player.id] || 0;
    if (game.victoryRule === 'timed' && game.time >= (game.timeLimit || 0)) {
      const enemy = total - mine;
      return mine > enemy ? 'win' : (mine < enemy ? 'lose' : 'draw');
    }
    if (game.victoryRule !== 'annihilate' && total > 0 && mine / total >= .6) return 'win';
    return null;
  }

  function battleStats() {
    const player = playerNation();
    const alive = game.nations.filter((n) => n.alive);
    const total = alive.reduce((s, n) => s + (game.landCounts[n.id] || 0), 0);
    const mine = player ? (game.landCounts[player.id] || 0) : 0;
    const units = game.units.filter((u) => player && u.nationId === player.id).reduce((s, u) => s + u.manpower, 0);
    return {
      duration: Math.round(game.time),
      share: total ? Math.round(mine / total * 1000) / 10 : 0,
      units: Math.round(units),
      nations: game.nations.length,
      nationName: player && player.country ? player.country.name : menu.country.name
    };
  }

  function updateGame(dt) {
    game.time += dt;
    updateEconomy(dt);
    updateWeather(dt);
    updateMissions(dt);
    updateEnterprises(dt);
    updateUnits(dt);
    updateCombat(dt);
    updateMines(dt);
    updateProjectiles(dt);
    updateSpies(dt);
    updateAI(dt);
    updateResearch(dt);
    updateFactories(dt);
    updateCivil(dt);
    updateRailways(dt);
    if (game.territoryDirty && game.time - game.territoryRebuiltAt > .35) rebuildTerritoryCanvas();
    game.effects.forEach((effect) => effect.age += dt);
    game.effects = game.effects.filter((effect) => effect.age < effect.duration + (effect.delay || 0));
    game.units = game.units.filter((unit) => {
      if (unit.manpower > 0) return true;
      if (game.selected.has(unit.id)) game.selected.delete(unit.id);
      return false;
    });
    if (game.selectionWas > 0 && !selectedUnits().length) renderSelectionPanel();
    game.selectionWas = selectedUnits().length;
  }

  function updateEconomy(dt) {
    const counts = game.landCounts || {};
    for (const nation of game.nations) {
      if (!nation.alive && !nation.isPlayer) continue;
      const landCount = counts[nation.id] || 0;
      const difficulty = nation.isPlayer ? 1 : difficultyConfig[menu.difficulty].income;
      let pointGold = 0, pointOil = 0, pointStable = 0;
      for (const point of game.resourcePoints || []) {
        if (point.ownerId !== nation.id) continue;
        if (point.type === 'farm') pointGold += .35;
        else if (point.type === 'water') { pointGold += .2; pointStable += 1; }
        else if (point.type === 'mine') { pointGold += .25; pointOil += .28; }
        else if (point.type === 'pass') pointStable += 1;
        else if (point.type === 'port') pointGold += .32;
      }
      const wars = Object.keys(nation.wars || {}).filter((id) => nation.wars[id] && getNation(id) && getNation(id).alive).length;
      const targetStability = clamp(76 + pointStable * 1.2 + factoryCount(nation) * 1.6 - wars * 8 - (nation.unrest || 0) * .6 - Math.min(20, (nation.occupation || 0) * .002), 25, 100);
      nation.stability = lerp(nation.stability ?? 78, targetStability, clamp(dt * .08, 0, 1));
      nation.unrest = Math.max(0, (nation.unrest || 0) - dt * .25);
      if (wars > 0) nation.warSupport = Math.max(25, (nation.warSupport ?? 100) - dt * .22);
      else nation.warSupport = Math.min(100, (nation.warSupport ?? 100) + dt * .18);
      nation.morale = clamp(45 + nation.warSupport * .55, 40, 100);
      let income = (1.1 + Math.sqrt(landCount) * .24 + pointGold) * difficulty;
      income *= clamp(nation.stability / 100, .5, 1.2) + .1;
      if (nation.embargoUntil > game.time) income *= .65;
      if (nation.isPlayer && game.un && game.un.member) income *= 1.15;
      const structures = game.structures.filter((s) => s.nationId === nation.id).length;
      const unitCount = game.units.filter((u) => u.nationId === nation.id).length;
      const upkeep = structures * .07 + unitCount * .015;
      nation.gold = Math.max(0, nation.gold + dt * (income - upkeep));
      nation.oil += pointOil * dt;
      if (nation.isPlayer) game.territoryCount = landCount;
      if (nation.aiDelay > 0) nation.aiDelay -= dt;
      if (nation.nextProduction && game.time >= nation.nextProduction.at) nation.nextProduction = randomProduction(nation);
    }
    for (const field of game.oilFields) {
      if (!field.exploitedBy) continue;
      const rig = field.structureId ? getStructure(field.structureId) : null;
      if (!rig || rig.hp <= 0) { field.exploitedBy = null; field.structureId = null; continue; }
      const nation = getNation(field.exploitedBy);
      if (nation) nation.oil += field.rate * dt;
    }
  }

  function updateUnits(dt) {
    for (const unit of game.units) {
      const nation = getNation(unit.nationId);
      if (!nation) continue;
      unit.cooldown = Math.max(0, unit.cooldown - dt);
      const nearRunway = unit.domain === 'air' ? game.structures.find((s) => s.nationId === unit.nationId && s.type.startsWith('runway') && (s.width || 0) >= (unit.runwayWidth || 0) && dist(s, unit) < 125) : null;
      const nearSupply = game.structures.some((s) => s.nationId === unit.nationId && (s.type === 'supply' || s.type === 'capital') && dist(s, unit) < 115);
      if (unit.resting) {
        const hospital = game.structures.some((s) => s.nationId === unit.nationId && s.type === 'hospital' && dist(s, unit) < 230);
        unit.fatigue = Math.max(0, unit.fatigue - dt * (unit.supply ? 8 : 5));
        if (hospital || unit.supply) unit.manpower = Math.min(unit.maxManpower, unit.manpower + dt * unit.maxManpower * .004);
        if (unit.maxFuel && (nearSupply || unit.supply)) unit.fuel = Math.min(unit.maxFuel, unit.fuel + dt * 65);
        if (unit.ammo !== null && nearRunway) unit.ammo = Math.min(100, unit.ammo + dt * 30);
        continue;
      }
      if (unit.garrisoned) {
        // 驻军训练：缓慢恢复疲劳并加固防守；按工事规模计时，训练完成后永久提高战斗力并自动结束驻军（不会一直驻军）
        unit.fatigue = Math.max(0, unit.fatigue - dt * 3.2);
        const fort = getStructure(unit.garrisoned);
        const gInfo = (fort && GARRISON_TRAIN[fort.type]) || { name: '工事', dur: 20, bonus: 0.15 };
        if (!unit.garrisonDur) unit.garrisonDur = gInfo.dur;
        unit.garrisonProgress = (unit.garrisonProgress || 0) + dt;
        if (unit.garrisonProgress >= unit.garrisonDur) {
          const before = unit.combatBonus || 0;
          unit.combatBonus = Math.min(0.85, before + gInfo.bonus);
          const add = unit.combatBonus - before;
          leaveGarrison(unit, true);
          if (unit.nationId === playerNation().id) {
            toast(`${unit.name} 驻军训练完成：战斗力 +${Math.round(add * 100)}%（累计 +${Math.round(unit.combatBonus * 100)}%），已自动结束驻军`, 'success');
            if (game.selected && game.selected.has(unit.id)) renderSelectionPanel();
          }
          continue;
        }
        unit.autoTimer = (unit.autoTimer || 0) - dt;
        if (unit.autoTimer <= 0 && unit.category !== '间谍' && !unit.logisticsOnly) {
          unit.autoTimer = .7;
          const vision = (unit.vision || 140) * .8;
          let nearest = null, bestD = vision;
          for (const other of game.units) {
            if (other.nationId === unit.nationId || other.manpower <= 0 || !canAttackNation(unit, other.nationId)) continue;
            if (!peaceCanTarget(unit, other) || peaceProtected(other, unit)) continue;
            if (unit.domain === 'land' && other.domain === 'air') continue;
            const d = dist(unit, other);
            if (d < bestD) { bestD = d; nearest = other; }
          }
          if (nearest) unit.autoTarget = nearest.id;
        }
        continue;
      }
      if (unit.ammo !== null && unit.ammo <= 0 && !unit.path.length) {
        if (nearRunway) { unit.ammo = 100; if (unit.maxFuel) unit.fuel = unit.maxFuel; continue; }
        const runway = game.structures.filter((s) => s.nationId === unit.nationId && s.type.startsWith('runway') && (s.width || 0) >= (unit.runwayWidth || 0)).sort((a, b) => dist(a, unit) - dist(b, unit))[0];
        if (runway) { unit.path = [{ x: runway.x, y: runway.y }]; continue; }
      }
      if (!unit.path.length) {
        unit.fatigue = Math.max(0, unit.fatigue - dt * .6);
        if (nearRunway) {
          unit.ammo = Math.min(100, unit.ammo === null ? 100 : unit.ammo + dt * 25);
          if (unit.maxFuel) unit.fuel = Math.min(unit.maxFuel, unit.fuel + dt * 50);
        }
        if (unit.maxFuel && nearSupply) unit.fuel = Math.min(unit.maxFuel, unit.fuel + dt * 60);
        unit.autoTimer = (unit.autoTimer || 0) - dt;
        if (unit.autoTimer <= 0 && unit.category !== '间谍' && !unit.logisticsOnly) {
          unit.autoTimer = .7;
          const vision = unit.vision || 140;
          let nearest = null, bestD = vision;
          for (const other of game.units) {
            if (other.nationId === unit.nationId || other.manpower <= 0 || !canAttackNation(unit, other.nationId)) continue;
            if (!peaceCanTarget(unit, other) || peaceProtected(other, unit)) continue;
            if (unit.domain === 'land' && other.domain === 'air') continue;
            const d = dist(unit, other);
            if (d < bestD) { bestD = d; nearest = other; }
          }
          if (nearest) {
            if (unit.garrisoned) {
              // 驻军固守：不离开工事追击，由 updateCombat 在射程内接敌
              unit.autoTarget = nearest.id;
            } else {
              unit.path = [{ x: nearest.x, y: nearest.y }];
              unit.autoTarget = nearest.id;
              if (unit.nationId === playerNation().id && selectedUnits().includes(unit)) toast(`${unit.name} 在侦察半径内发现敌军，主动出击！`);
            }
          }
        }
        continue;
      }
      const target = unit.path[0];
      const dx = target.x - unit.x, dy = target.y - unit.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 5) {
        unit.path.shift();
        continue;
      }
      if (unit.maxFuel && unit.fuel <= 0) {
        if (!unit.outOfFuel) {
          unit.outOfFuel = true;
          if (unit.nationId === playerNation().id) toast(`${unit.name} 燃油耗尽，无法继续机动！需原地休整、返回基地或等待火车/后勤补给`, 'error');
        }
        continue;
      }
      unit.outOfFuel = false;
      const terrain = terrainAt(unit.x, unit.y);
      const ruin = unit.domain === 'land' ? ruinAt(unit.x, unit.y) : null;
      let terrainFactor = 1;
      if (unit.domain === 'land') {
        const cavalry = /骑兵/.test(unit.name + unit.category);
        if (ruin) terrainFactor = unit.guerrilla ? 1.45 : unit.armor ? .22 : cavalry ? 1.28 : .6;
        else if (terrain.type === 'jungle') terrainFactor = unit.guerrilla ? 1.38 : unit.armor ? .34 : .7;
        else if (terrain.type === 'mountain') terrainFactor = unit.armor ? .28 : clamp(.72 - terrain.height * .35, .28, .62);
        else if (terrain.type === 'desert') terrainFactor = unit.armor ? .86 : cavalry ? .94 : .8;
        else if (terrain.type === 'hill') terrainFactor = unit.armor ? .65 : .82;
        else if (terrain.type === 'snow') terrainFactor = unit.armor ? .55 : .68;
        else if (terrain.type === 'plain' && unit.armor) terrainFactor = 1.16;
        if (unit.guerrilla && terrain.type === 'jungle') terrainFactor *= 1.12;
        const onRail = game.structures.some((s) => s.nationId === unit.nationId && s.type === 'rail' && pointToSegmentDist(unit.x, unit.y, s.fromX, s.fromY, s.x, s.y) < 58);
        if (onRail && !ruin) terrainFactor *= 1.35;
        const base = getStructure(nation.capitalId);
        if (base && dist(base, unit) > 1500 && !nearSupply && !onRail) terrainFactor *= .85;
      }
      if (unit.supply) terrainFactor *= 1.25;
      const fatigueFactor = clamp(1 - unit.fatigue * .009, .3, 1);
      let speed = unit.speed * .44 * terrainFactor * fatigueFactor * weatherSpeedFactor(unit);
      if (unit.oilUse > .05) {
        if (nation.oil <= 0) speed *= .22;
        else nation.oil = Math.max(0, nation.oil - unit.oilUse * dt);
      }
      const move = Math.min(distance, speed * dt);
      const nx = unit.x + dx / distance * move, ny = unit.y + dy / distance * move;
      if (unit.domain === 'land' && !isLand(nx, ny)) {
        unit.path.shift();
        if (unit.nationId === playerNation().id && selectedUnits().includes(unit)) toast('陆军已抵达海岸，无法继续进入水域');
        continue;
      }
      if (unit.domain === 'sea' && isLand(nx, ny)) {
        unit.path.shift();
        continue;
      }
      if (unit.domain === 'land' && unit.armor) {
        const nextRuin = ruinAt(nx, ny);
        if (nextRuin && !ruin) {
          unit.path.shift();
          if (unit.nationId === playerNation().id && selectedUnits().includes(unit)) toast(`${unit.name}无法进入${nextRuin.name}废墟：瓦砾阻断装甲车辆，请派游击队或轻骑兵进入`, 'error');
          continue;
        }
      }
      if (unit.domain === 'air') unit.heading = Math.atan2(ny - unit.y, nx - unit.x);
      unit.x = nx; unit.y = ny;
      if (unit.garrisoned) leaveGarrison(unit, true);
      if (unit.maxFuel) unit.fuel = Math.max(0, unit.fuel - move * (unit.domain === 'air' ? .16 : unit.domain === 'sea' ? .08 : .22));
      unit.morale = nation.morale ?? 100;
      const cellOwner = ownerAt(unit.x, unit.y);
      const hostileOwner = cellOwner && cellOwner !== unit.nationId;
      const warTarget = hostileOwner && isAtWar(unit.nationId, cellOwner);
      const covert = hostileOwner && !warTarget;
      // 和平部队/警卫：出国界不占领、不激怒他国；仅在反击窗口内可占领袭击国的领土
      const peaceRole = unit.peacekeeper || unit.escort;
      const counterActive = unit.counterNation && game.time < (unit.counterUntil || 0);
      const canOccupyHere = !peaceRole || (counterActive && cellOwner === unit.counterNation);
      if (hostileOwner && canOccupyHere && unit.nationId === playerNation().id && !warTarget) provokeNation(cellOwner, '越界侵入');
      const width = unit.expansionWidth || 0, rate = unit.expansionRate || 0;
      if (canOccupyHere && width > 0 && rate > 0) {
        const effWidth = covert ? width * .55 : width;
        const effRate = covert ? rate * .6 : rate;
        unit.expandDistance += move * effRate;
        if (unit.expandDistance > 24) {
          const claimed = claimCorridor(unit.nationId, unit.lastX, unit.lastY, unit.x, unit.y, effWidth);
          if (claimed && warTarget) nation.occupation = (nation.occupation || 0) + claimed * .02;
          unit.expandDistance = 0;
        }
      }
      unit.fatigue = clamp(unit.fatigue + move * .03 * (unit.supply ? .48 : 1), 0, 100);
      if (unit.ammo !== null && unit.ammo <= 0 && unit.path.length === 1) {
        const runway = game.structures.find((s) => s.nationId === unit.nationId && s.type.startsWith('runway') && (s.width || 0) >= (unit.runwayWidth || 0) && dist(s, unit) < 115);
        if (runway) { unit.path = []; unit.ammo = 100; if (unit.maxFuel) unit.fuel = unit.maxFuel; }
      }
      unit.lastX = unit.x; unit.lastY = unit.y;
    }
    for (const supplyUnit of game.units) {
      if (!supplyUnit.supply || supplyUnit.manpower <= 0) continue;
      for (const unit of game.units) {
        if (unit.nationId !== supplyUnit.nationId || !unit.maxFuel || unit.fuel >= unit.maxFuel) continue;
        if (dist(supplyUnit, unit) < 95) unit.fuel = Math.min(unit.maxFuel, unit.fuel + dt * 24);
      }
    }
  }

  function nationsAtPeace(a, b) {
    const na = getNation(a), nb = getNation(b);
    if (!na || !nb) return false;
    if (na.alliances[b] && nb.alliances[a]) return true;
    return (na.treaties[b] || 0) > game.time && (nb.treaties[a] || 0) > game.time;
  }

  function isHostileToPlayer(nation) {
    const player = playerNation();
    return !!(nation && player && (isAtWar(nation.id, player.id) || nation.provokedByPlayer));
  }

  function provokeNation(nationId, reason) {
    const nation = getNation(nationId), player = playerNation();
    if (!nation || nation.isPlayer || !player || !nation.alive) return;
    if (nation.provokedByPlayer) return;
    nation.provokedByPlayer = true;
    nation.relation -= 25;
    game.eventLog.push(`${nation.country.name}因我方${reason || '挑衅'}进入敌对状态`);
    toast(`${nation.country.name}被激怒（${reason || '挑衅'}）：对方将开始攻击我方部队与设施，并可能发射导弹`, 'error');
  }

  function canAttackNation(attacker, targetNationId) {
    if (!attacker || !targetNationId || attacker.nationId === targetNationId) return false;
    const attackerNation = getNation(attacker.nationId), targetNation = getNation(targetNationId);
    if (!attackerNation || !targetNation) return false;
    if (nationsAtPeace(attacker.nationId, targetNationId)) return false;
    // 归属国在叛乱前不攻击宗主国
    if (attackerNation.vassalOf === targetNationId) return false;
    // 未宣战、未攻击、未越界、未安插间谍时，AI 不会主动攻击玩家
    if (!attackerNation.isPlayer && targetNation.isPlayer) {
      // 8 小时护盾生效期间，敌方不会主动攻击玩家（商城 · 加速）
      if (window.Lobby && window.Lobby.isShieldActive()) return false;
      return isAtWar(attackerNation.id, targetNation.id) || !!attackerNation.provokedByPlayer;
    }
    return true;
  }

  // 和平部队/警卫：只有在反击窗口内才锁定袭击国，其余情况不主动接敌
  function peaceCanTarget(attacker, other) {
    if (!attacker.peacekeeper && !attacker.escort) return true;
    return attacker.counterNation === other.nationId && game.time < (attacker.counterUntil || 0);
  }
  // 和平部队/警卫作为目标：除非它正在反击该攻击者，否则各方不会打它
  function peaceProtected(candidate, attacker) {
    if (!candidate.peacekeeper && !candidate.escort) return false;
    return !(candidate.counterNation === attacker.nationId && game.time < (candidate.counterUntil || 0));
  }

  function updateCombat(dt) {
    game.combatAccumulator = (game.combatAccumulator || 0) + dt;
    if (game.combatAccumulator < .18) return;
    const step = game.combatAccumulator;
    game.combatAccumulator = 0;
    const units = game.units;
    for (let i = 0; i < units.length; i++) {
      const attacker = units[i];
      if (attacker.manpower <= 0 || attacker.cooldown > 0 || attacker.category === '间谍' || attacker.logisticsOnly) continue;
      let target = null, bestDistance = Infinity;
      const range = attacker.range + 18 + Math.sqrt(attacker.maxManpower) * .12;
      for (let j = 0; j < units.length; j++) {
        if (i === j) continue;
        const candidate = units[j];
        if (candidate.nationId === attacker.nationId || candidate.manpower <= 0 || !canAttackNation(attacker, candidate.nationId)) continue;
        if (!peaceCanTarget(attacker, candidate) || peaceProtected(candidate, attacker)) continue;
        if (attacker.domain === 'land' && candidate.domain === 'air') continue;
        if (attacker.domain === 'sea' && candidate.domain === 'air' && !/防空|巡洋|驱逐|航母/.test(attacker.name)) continue;
        const d = dist(attacker, candidate);
        if (d < range && d < bestDistance) { target = candidate; bestDistance = d; }
      }
      if (!target && attacker.domain === 'air' && attacker.ammo > 0) {
        const owner = ownerAt(attacker.x, attacker.y);
        if (owner && owner !== attacker.nationId && canAttackNation(attacker, owner)) {
          attacker.ammo = Math.max(0, attacker.ammo - 9);
          // 轰炸机凌空投弹：一串延迟炸弹沿航迹落下，连环爆炸
          for (let b = 0; b < 4; b++) {
            const bx = attacker.x + (game.rng() - .5) * 44;
            const by = attacker.y + 26 + b * 18 + (game.rng() - .5) * 26;
            game.effects.push({ type: 'explosion', x: bx, y: by, age: 0, duration: .8, delay: b * .15, color: '#e8a44f', radius: 30 + game.rng() * 14 });
          }
          if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx('explosion');
          attacker.cooldown = 1.4;
          continue;
        }
      }
      if (!target) continue;
      if (getNation(attacker.nationId).isPlayer && !getNation(target.nationId).isPlayer) provokeNation(target.nationId, '攻击');
      const fatigue = clamp(1 - attacker.fatigue * .007, .3, 1);
      const terrain = terrainAt(target.x, target.y);
      let bonus = 1 + attacker.veteran;
      bonus *= 1 + (attacker.combatBonus || 0);
      if (attacker.garrisoned) bonus *= 1.45;
      const attackerNation = getNation(attacker.nationId);
      if (attackerNation) bonus *= clamp(.86 + (attackerNation.warSupport ?? 100) / 600, .86, 1.12);
      if (!isAtWar(attacker.nationId, target.nationId)) bonus *= 1.1;
      if (attacker.guerrilla && terrain.type === 'jungle') bonus *= 1.65;
      if (attacker.supply) bonus *= 1.08;
      const mission = game.missions.find((m) => m.general && m.general.id === attacker.generalId);
      if (mission) bonus *= 1.18;
      let cover = 0;
      if (game.structures.some((s) => s.nationId === target.nationId && s.type === 'heavy_fort' && dist(s, target) < 108)) cover = Math.max(cover, .34);
      if (game.structures.some((s) => s.nationId === target.nationId && s.type === 'bunker' && dist(s, target) < 95)) cover = Math.max(cover, .24);
      if (game.structures.some((s) => s.nationId === target.nationId && s.type === 'light_fort' && dist(s, target) < 82)) cover = Math.max(cover, .18);
      if (target.domain === 'land' && ruinAt(target.x, target.y)) cover = Math.max(cover, .22);
      const garrisonArmor = target.garrisoned ? 1.9 : 1;
      // 和平部队/警卫遭到袭击 → 进入自卫反击（只反击袭击国，且仅能占领其领土）
      if (target.peacekeeper || target.escort) {
        const wasCountering = target.counterNation === attacker.nationId && game.time < (target.counterUntil || 0);
        target.counterNation = attacker.nationId;
        target.counterUntil = game.time + 70;
        if (!wasCountering && target.nationId === playerNation().id) {
          const attackerNation = getNation(attacker.nationId);
          toast(`${target.name} 遭到${attackerNation ? attackerNation.country.name : '敌军'}袭击：进入自卫反击状态（仅反击该国并可占领其领土）`, 'error');
        }
      }
      const damage = attacker.attack * .85 * fatigue * bonus * (1 - cover) * (100 / (100 + target.defense * .55 * garrisonArmor)) * (.75 + game.rng() * .5) * weatherCombatFactor();
      let finalDamage = damage;
      if (target.domain === 'air') {
        // 机库掩体保护：停放在己方机库内的飞机受到的伤害大幅降低
        const hangar = game.structures.some((s) => s.nationId === target.nationId && s.type === 'hangar' && s.hp > 0 && dist(s, target) < 95);
        if (hangar) finalDamage *= .45;
      }
      target.manpower -= finalDamage;
      attacker.cooldown = .85 + game.rng() * .55;
      if (attacker.ammo !== null) attacker.ammo = Math.max(0, attacker.ammo - 4);
      game.effects.push({ type: 'tracer', x: attacker.x, y: attacker.y, tx: target.x, ty: target.y, age: 0, duration: .22, color: getNation(attacker.nationId).color });
      if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx('gunfire');
      if (game.rng() < .22) game.effects.push({ type: 'explosion', x: target.x, y: target.y, age: 0, duration: .65, color: '#bd744b', radius: 18 });
      if (target.manpower <= 0) {
        game.effects.push({ type: 'explosion', x: target.x, y: target.y, age: 0, duration: 1.2, color: '#d08552', radius: 48 });
        if (target.nationId === playerNation().id) toast(`${target.name}已被敌军歼灭`, 'error');
      }
    }
    for (const attacker of units) {
      if (attacker.manpower <= 0 || attacker.cooldown > 0 || attacker.category === '间谍' || attacker.logisticsOnly || attacker.domain === 'air') continue;
      const range = attacker.range + 30;
      const targetStructure = game.structures.find((s) => s.nationId !== attacker.nationId && getNation(s.nationId) && getNation(s.nationId).alive && dist(s, attacker) < range && canAttackNation(attacker, s.nationId) && !(s.type === 'capital' && attacker.armor && ruinAt(s.x, s.y)));
      if (!targetStructure) continue;
      if (getNation(attacker.nationId).isPlayer && !getNation(targetStructure.nationId).isPlayer) provokeNation(targetStructure.nationId, '攻击设施');
      const fatigue = clamp(1 - attacker.fatigue * .007, .3, 1);
      damageStructure(targetStructure, attacker.attack * .5 * fatigue * (1 + (attacker.combatBonus || 0)) * (.8 + game.rng() * .4), attacker.nationId, 0);
      attacker.cooldown = 1.1 + game.rng() * .5;
      game.effects.push({ type: 'tracer', x: attacker.x, y: attacker.y, tx: targetStructure.x, ty: targetStructure.y, age: 0, duration: .22, color: getNation(attacker.nationId).color });
      if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx('gunfire');
    }
    processChainQueue();
    for (const capital of game.structures.filter((s) => s.type === 'capital')) {
      const owner = getNation(capital.nationId);
      if (!owner || !owner.alive) continue;
      const capitalRuined = !!ruinAt(capital.x, capital.y);
      const invader = game.units.find((u) => u.nationId !== capital.nationId && u.domain === 'land' && dist(u, capital) < 48 && canAttackNation(u, capital.nationId) && !(u.armor && capitalRuined));
      if (invader) {
        capital.hp -= step * Math.max(8, invader.attack * .07);
        if (capital.hp <= 0) {
          const conqueror = getNation(invader.nationId);
          transferNationAssets(owner, conqueror);
          toast(`${owner.country.name}首都陷落，其领土已归属${conqueror.country.name}`, owner.isPlayer ? 'error' : 'success');
          if (owner.isPlayer) game.gameEnded = true;
          break;
        }
      }
    }
  }

  function updateProjectiles(dt) {
    for (const missile of game.projectiles) {
      missile.age += dt;
      const t = clamp(missile.age / missile.duration, 0, 1);
      const px = missile.x, py = missile.y;
      missile.x = lerp(missile.sx, missile.tx, t);
      missile.y = lerp(missile.sy, missile.ty, t) - Math.sin(t * Math.PI) * 160;
      if (missile.x !== px || missile.y !== py) missile.ang = Math.atan2(missile.y - py, missile.x - px);
      if (t >= 1 && !missile.done) {
        missile.done = true;
        const missileType = MISSILE_TYPES.find((m) => m.id === missile.missileId) || MISSILE_TYPES[0];
        explodeMissileAt(missile.tx, missile.ty, missileType, 0, missile.nationId);
        processChainQueue();
        if (missile.nationId === playerNation().id) toast(`${missile.name}已命中目标区域`, 'success');
      }
    }
    game.projectiles = game.projectiles.filter((m) => !m.done);
  }

  function updateSpies(dt) {
    for (const spy of game.spies) {
      if (spy.status === '已抓获' || spy.status === '完成') continue;
      spy.progress += dt;
      if (spy.progress >= spy.duration) {
        const target = getNation(spy.targetId);
        if (!target || !target.alive) { spy.status = '完成'; continue; }
        const player = playerNation();
        const mission = spy.mission || 'prod';
        const production = target.nextProduction || randomProduction(target);
        let intelType = 'production', text = '';
        if (mission === 'funds') {
          const steal = Math.min(target.gold, 180 + spy.level * 110);
          target.gold -= steal;
          player.gold += steal;
          intelType = 'funds';
          text = `成功转移${target.country.name}国库 ${Math.round(steal)} 金币回国。`;
        } else if (mission === 'sabotage') {
          const damage = 180 + spy.level * 80;
          target.gold = Math.max(0, target.gold - damage);
          target.aiDelay += 25 + spy.level * 10;
          intelType = 'sabotage';
          text = `${target.country.name}军工厂发生爆炸，生产延误 ${25 + spy.level * 10} 秒，损失 ${damage} 金币。`;
        } else if (mission === 'recon') {
          const own = game.units.filter((u) => u.nationId === target.id);
          const totalMp = own.reduce((sum, u) => sum + Math.max(0, u.manpower), 0);
          const terr = (game.landCounts[target.id] || 0) * 1.28;
          intelType = 'recon';
          text = `${target.country.name}现有 ${own.length} 支部队，总兵力约 ${Math.round(totalMp)}，控制区域约 ${Math.round(terr)}k。`;
        }
        game.intel.push({ id: `intel-${game.effectSerial++}`, targetId: target.id, level: spy.level, type: intelType, production: production.name, text, at: Date.now(), intercepted: false });
        spy.status = '继续渗透';
        spy.progress = 0;
        spy.duration = 38 + game.rng() * 25;
        toast(mission === 'funds' ? `间谍行动成功：${text}` : mission === 'sabotage' ? `破坏行动成功：${text}` : mission === 'recon' ? `侦察完成：${text}` : `收到${target.country.name}机密军备文件，点击右上角“情报”查看`, 'success');
        $('intelBadge').textContent = game.intel.filter((i) => !i.intercepted && (!i.type || i.type === 'production')).length;
        if (game.intel.some((i) => !i.intercepted && (!i.type || i.type === 'production'))) $('intelBadge').classList.remove('hidden');
        if (!$('intelPanel').classList.contains('hidden')) renderIntel();
      }
    }
    for (const spy of game.enemySpies) {
      spy.progress += dt;
      if (spy.progress > spy.duration) {
        const source = getNation(spy.nationId), player = playerNation();
        const stolen = Math.min(player.gold * .04, 60 + spy.level * 45);
        player.gold -= stolen;
        if (source) source.gold += stolen;
        spy.progress = 0;
        spy.duration = 55 + game.rng() * 50;
        toast('境内发生机密泄露，国库遭受损失。点击首都组织反间谍搜查！', 'error');
      }
    }
  }

  // 人机寻找建设点：围绕中心扫描己方领土
  function findAiBuildSite(center, check) {
    for (let r = 70; r <= 560; r += 55) {
      for (let a = 0; a < TAU; a += Math.PI / 7) {
        const x = center.x + Math.cos(a) * r, y = center.y + Math.sin(a) * r;
        if (x < 70 || y < 70 || x > WORLD_W - 70 || y > WORLD_H - 70) continue;
        if (check(x, y)) return { x, y };
      }
    }
    return null;
  }

  function updateAI(dt) {
    const player = playerNation();
    const config = difficultyConfig[menu.difficulty];
    for (const nation of game.nations) {
      if (nation.isPlayer || !nation.alive) continue;
      // 归属国：定期进贡 + 叛乱倒计时（宗主越弱越容易叛乱）
      if (nation.vassalOf === player.id) {
        nation.rebelTimer -= dt;
        if (game.rng() < dt * .02) player.gold += 6;
        if (nation.rebelTimer <= 0) {
          const playerPower = nationPower(player), ownPower = nationPower(nation);
          const chance = clamp(.3 + (1 - playerPower / Math.max(1, ownPower)) * .4, .15, .8);
          if (game.rng() < chance && ownPower > 8) {
            nation.vassalOf = null;
            nation.wars[player.id] = true; player.wars[nation.id] = true;
            nation.provokedByPlayer = true;
            game.eventLog.push(`头条：${nation.country.name}发动叛乱，宣布独立并对我国开战！`);
            toast(`${nation.country.name}发动叛乱！归属关系破裂，对方军队正向我国边境集结`, 'error');
            if (!$('diplomacyPanel').classList.contains('hidden') && game.diplomacyTarget === nation.id) openDiplomacy(nation);
          } else {
            nation.rebelTimer = 50 + game.rng() * 110;
          }
        }
      }
      nation.aiTimer -= dt;
      nation.spyTimer -= dt;
      if (nation.spyTimer <= 0 && game.time > 40 && player.alive && isHostileToPlayer(nation)) {
        const level = 1 + Math.floor(game.rng() * (menu.difficulty === 'marshal' ? 5 : menu.difficulty === 'veteran' ? 4 : 3));
        game.enemySpies.push({ nationId: nation.id, level, progress: 0, duration: 60 + game.rng() * 45 });
        nation.spyTimer = 80 + game.rng() * 90;
        if (game.rng() < .55) toast('情报部门发现境内有可疑人员活动，建议点击首都展开搜查');
      }
      if (nation.aiTimer > 0 || nation.aiDelay > 0) continue;
      const capital = getStructure(nation.capitalId);
      if (!capital) continue;
      const ownUnits = game.units.filter((u) => u.nationId === nation.id);
      // 人机部队不设数量上限：数量越多出兵节奏自然放缓
      nation.aiTimer = config.interval * (.8 + game.rng() * .55) + ownUnits.length * .4;
      if (nation.gold > 450) {
        let list = D.weapons.army;
        if (menu.mode.id === 'air' || /制空/.test(menu.mode.name)) list = D.weapons.air;
        if (/钢铁|装甲/.test(menu.mode.name)) list = D.weapons.army.filter((w) => /坦克|装甲/.test(w.name)).concat(D.weapons.army);
        const item = list[Math.floor(game.rng() * list.length)];
        const unit = createUnit(item, nation, capital.x + (game.rng() - .5) * 90, capital.y + 70 + game.rng() * 50, true);
        if (unit) { unit.attack *= config.ai; unit.defense *= config.ai; }
      }
      // 人机与玩家同等：修跑道/港口，部署飞机与军舰（不只陆军）
      const ownStructures = game.structures.filter((s) => s.nationId === nation.id);
      const aiRunway = ownStructures.find((s) => s.type.startsWith('runway'));
      if (!aiRunway && nation.gold > 1600 && game.rng() < .35) {
        const site = findAiBuildSite(capital, (px, py) => ownerAt(px, py) === nation.id && isLand(px, py));
        if (site) {
          nation.gold -= 300;
          game.structures.push({ id: `structure-${game.structureSerial++}`, type: 'runway_light', nationId: nation.id, x: site.x, y: site.y, hp: 300, maxHp: 300, width: 30 });
        }
      }
      if (aiRunway && nation.gold > 900 && game.rng() < .5) {
        const airList = D.weapons.air.filter((w) => (w.runwayWidth || 0) <= (aiRunway.width || 30));
        const item = airList[Math.floor(game.rng() * airList.length)];
        if (item) {
          const unit = createUnit(item, nation, aiRunway.x + (game.rng() - .5) * 60, aiRunway.y + 45 + game.rng() * 35, true);
          if (unit) { unit.attack *= config.ai; unit.defense *= config.ai; }
        }
      }
      const aiPort = ownStructures.find((s) => s.type === 'port');
      const nearCoast = (px, py) => { for (let a = 0; a < TAU; a += Math.PI / 4) if (!isLand(px + Math.cos(a) * 100, py + Math.sin(a) * 100)) return true; return false; };
      if (!aiPort && nation.gold > 1200 && game.rng() < .3) {
        const site = findAiBuildSite(capital, (px, py) => ownerAt(px, py) === nation.id && isLand(px, py) && nearCoast(px, py));
        if (site) {
          nation.gold -= 340;
          game.structures.push({ id: `structure-${game.structureSerial++}`, type: 'port', nationId: nation.id, x: site.x, y: site.y, hp: 340, maxHp: 340 });
        }
      }
      if (aiPort && nation.gold > 800 && game.rng() < .4 && (D.weapons.navy || []).length) {
        const item = D.weapons.navy[Math.floor(game.rng() * D.weapons.navy.length)];
        const spawn = findSpawnPoint(aiPort.x + 90, aiPort.y + 80, 'sea');
        const unit = createUnit(item, nation, spawn.x, spawn.y, true);
        if (unit) { unit.attack *= config.ai; unit.defense *= config.ai; }
      }
      if (game.time > 45 && !game.structures.some((s) => s.nationId === nation.id && (s.type === 'missile_pad' || s.type === 'missile_silo')) && nation.gold > 900) {
        nation.gold -= 380;
        game.structures.push({ id: `structure-${game.structureSerial++}`, type: 'missile_pad', nationId: nation.id, x: capital.x + 80, y: capital.y - 50, hp: 260, maxHp: 260, missileId: 'scud' });
      }
      const idle = ownUnits.filter((u) => !u.path.length && !u.resting && u.manpower > 0);
      const aggression = clamp((menu.mode.botAggression || .35) * config.ai, .1, .95);
      const hostileToPlayer = isHostileToPlayer(nation);
      for (const unit of idle.slice(0, 3)) {
        if (game.rng() < aggression) {
          const enemies = game.units.filter((u) => u.nationId !== nation.id && u.manpower > 0 && canAttackNation(unit, u.nationId));
          if (enemies.length) {
            const target = enemies[Math.floor(game.rng() * enemies.length)];
            unit.path = [{ x: target.x + (game.rng() - .5) * 60, y: target.y + (game.rng() - .5) * 60 }];
            continue;
          }
        }
        for (let attempt = 0; attempt < 24; attempt++) {
          const a = game.rng() * TAU, r = 160 + game.rng() * 390;
          const point = { x: clamp(unit.x + Math.cos(a) * r, 30, WORLD_W - 30), y: clamp(unit.y + Math.sin(a) * r, 30, WORLD_H - 30) };
          const cellOwner = ownerAt(point.x, point.y);
          if (cellOwner === player.id && !hostileToPlayer) continue;
          if (unit.domain === 'land' && isLand(point.x, point.y)) { unit.path = [point]; break; }
          if (unit.domain === 'sea' && !isLand(point.x, point.y)) { unit.path = [point]; break; }
          if (unit.domain === 'air') { unit.path = [point]; break; }
        }
      }
      const launch = game.structures.find((s) => s.nationId === nation.id && (s.type === 'missile_pad' || s.type === 'missile_silo') && s.hp > 0);
      if (launch && game.time > 75 && game.rng() < .12 * config.ai) {
        const enemyIds = game.nations.filter((n) => n.id !== nation.id && n.alive && canAttackNation({ nationId: nation.id }, n.id)).map((n) => n.id);
        const targets = [
          ...game.units.filter((u) => enemyIds.includes(u.nationId) && u.manpower > 0 && !u.peacekeeper && !u.escort).map((u) => ({ x: u.x, y: u.y, label: u.name, nationId: u.nationId })),
          ...game.structures.filter((s) => enemyIds.includes(s.nationId)).map((s) => ({ x: s.x, y: s.y, label: (buildTypes.find((b) => b.id === s.type) || {}).name || '设施', nationId: s.nationId }))
        ];
        if (targets.length) {
          const target = targets[Math.floor(game.rng() * targets.length)];
          const missile = MISSILE_TYPES[Math.floor(game.rng() * Math.min(3, MISSILE_TYPES.length))];
          if (nation.gold >= missile.cost && dist(launch, target) < missile.range) {
            nation.gold -= missile.cost;
            game.projectiles.push({ id: `missile-${game.effectSerial++}`, nationId: nation.id, name: missile.name, missileId: missile.id, fx: missile.fx, x: launch.x, y: launch.y, sx: launch.x, sy: launch.y, tx: target.x, ty: target.y, age: 0, duration: clamp(dist(launch, target) / (missile.speed || 850), 1.2, 6), attack: missile.attack * config.ai, radius: 120 + missile.chainRadius * .55, chainRadius: missile.chainRadius, chainDepth: 0 });
            if (window.WYZF_AUDIO) window.WYZF_AUDIO.sfx('launch');
            if (target.nationId === player.id) toast(`预警：${nation.country.name}向我方${target.label}发射了${missile.name}！`, 'error');
          }
        }
      }
    }
  }

  function updateGameUI(force = false) {
    if (!game) return;
    const player = playerNation();
    if (!player) return;
    $('goldValue').textContent = format(player.gold);
    $('oilValue').textContent = format(player.oil);
    $('manpowerValue').textContent = format(game.units.filter((u) => u.nationId === player.id).reduce((sum, u) => sum + Math.max(0, u.manpower), 0));
    $('territoryValue').textContent = `${Math.round(game.territoryCount * 1.28)}k`;
    if ($('stabilityValue')) $('stabilityValue').textContent = `${Math.round(player.stability ?? 78)}%`;
    const totalSeconds = Math.floor(game.time);
    $('gameTime').textContent = `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
    const date = new Date(1939, 8, 1 + Math.floor(game.time / (game.dayLen || 600)));
    $('gameDate').textContent = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
    const wDef = weatherDef(game.weather ? game.weather.current : 'clear');
    $('weatherBtn').textContent = wDef.icon;
    $('weatherBtn').title = `天气：${wDef.name} · ${dayPhaseName()}（点击展开/收起天气预报篮筐）`;
    $('speedLabel').textContent = game.paused ? '暂停' : `${game.speed}×`;
    $('pauseBtn').textContent = game.paused ? '▶' : 'Ⅱ';
    if (!$('researchPanel').classList.contains('hidden') && game.time - (game.researchUiAt || 0) > .4) {
      game.researchUiAt = game.time;
      renderResearchPanel();
    }
    if (game.time - (game.forecastUiAt || 0) > .8) { game.forecastUiAt = game.time; renderForecastBasket(); }
    if (!$('factoryPanel').classList.contains('hidden') && game.time - (game.factoryUiAt || 0) > .5) {      game.factoryUiAt = game.time;
      renderFactoryPanel();
    }
    if (!$('unPanel').classList.contains('hidden') && game.time - (game.unUiAt || 0) > 1) {
      game.unUiAt = game.time;
      renderUNPanel();
    }
    if (!$('selectionPanel').classList.contains('hidden')) {
      const gu = selectedUnits().find((u) => u.garrisoned);
      if (gu) {
        const gf = getStructure(gu.garrisoned);
        const gm = gf && GARRISON_TRAIN[gf.type];
        const gd = gu.garrisonDur || (gm && gm.dur) || 1;
        const gp = clamp((gu.garrisonProgress || 0) / gd, 0, 1);
        const fill = $('garrisonProgFill'), txt = $('garrisonProgText');
        if (fill) fill.style.width = `${Math.round(gp * 100)}%`;
        if (txt) txt.textContent = `${Math.round(gp * 100)}% · 剩余 ${Math.max(0, Math.ceil(gd - (gu.garrisonProgress || 0)))} 秒`;
      }
    }
    if (force && game.selected.size) renderSelectionPanel();
  }

  // GAME_RENDER
  function resizeGameCanvas() {
    if (!game) return;
    const canvas = $('gameCanvas');
    const raw = devicePixelRatio || 1;
    // 画质提升一档：超采样渲染最低 2.5 倍、最高 3.5 倍设备像素，再按像素预算封顶，保证 4K 屏不爆显存
    const budget = Math.sqrt(48e6 / Math.max(1, innerWidth * innerHeight));
    game.dpr = Math.max(1, Math.min(Math.min(Math.max(raw, 2.5), 3.5), budget));
    canvas.width = Math.floor(innerWidth * game.dpr);
    canvas.height = Math.floor(innerHeight * game.dpr);
    canvas.style.width = `${innerWidth}px`;
    canvas.style.height = `${innerHeight}px`;
    clampCamera();
  }

  function clampCamera() {
    if (!game) return;
    const camera = game.camera;
    const visibleW = innerWidth / camera.zoom, visibleH = innerHeight / camera.zoom;
    camera.x = visibleW >= WORLD_W ? (WORLD_W - visibleW) / 2 : clamp(camera.x, 0, WORLD_W - visibleW);
    camera.y = visibleH >= WORLD_H ? (WORLD_H - visibleH) / 2 : clamp(camera.y, 0, WORLD_H - visibleH);
  }

  function screenToWorld(clientX, clientY) {
    return { x: game.camera.x + clientX / game.camera.zoom, y: game.camera.y + clientY / game.camera.zoom };
  }
  function worldToScreen(x, y) {
    return { x: (x - game.camera.x) * game.camera.zoom, y: (y - game.camera.y) * game.camera.zoom };
  }
  function inView(object, margin = 100) {
    const camera = game.camera;
    return object.x > camera.x - margin && object.y > camera.y - margin && object.x < camera.x + innerWidth / camera.zoom + margin && object.y < camera.y + innerHeight / camera.zoom + margin;
  }
  function unitRadius(unit) {
    // 单位图标：低缩放保持屏幕恒定，高缩放随地图放大以展示细节
    return clamp(11 + Math.sqrt(unit.maxManpower) / 9, 13, 32) * Math.max(1, game.camera.zoom * .62) / game.camera.zoom;
  }

  function drawGame() {
    if (!game || !game.mapTexture) return;
    const canvas = $('gameCanvas'), ctx = canvas.getContext('2d');
    const z = game.camera.zoom, dpr = game.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#081318';
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    if (z <= SPACE_ZOOM) { drawSpace(ctx, z); return; }
    if (z <= GLOBE_ZOOM) { drawGlobe(ctx); return; }
    ctx.save();
    ctx.scale(z, z);
    ctx.translate(-game.camera.x, -game.camera.y);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // 视口裁剪绘制：只采样可见区域，避免每帧对 6400×4000 全图做缩放（性能关键）
    const viewW = innerWidth / z, viewH = innerHeight / z;
    const drawWorldTex = (tex) => {
      ctx.drawImage(tex, game.camera.x / WORLD_W * tex.width, game.camera.y / WORLD_H * tex.height,
        viewW / WORLD_W * tex.width, viewH / WORLD_H * tex.height,
        game.camera.x, game.camera.y, viewW, viewH);
    };
    drawWorldTex(game.mapTexture);
    drawTerrainDetails(ctx, z);
    drawSeaOverlay(ctx, z);

    ctx.save();
    if (game.territoryDirty && !game.territoryCanvas) rebuildTerritoryCanvas();
    if (game.territoryCanvas) drawWorldTex(game.territoryCanvas);
    if (game.playerBorderPath && z >= .45) {
      // 玩家国界流动巡逻点线：极细、随时间流动，边界清晰且"活"起来
      ctx.strokeStyle = 'rgba(252,241,206,.95)';
      ctx.lineWidth = .5;
      ctx.setLineDash([1.4, 4.6]);
      ctx.lineDashOffset = -game.time * 5.5;
      ctx.stroke(game.playerBorderPath);
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }
    ctx.restore();

    drawMapDetails(ctx, z);
    drawRoutes(ctx, z);
    for (const structure of game.structures) if (inView(structure, 80)) drawStructure(ctx, structure, z);
    if (game.satOrbit) drawOrbitSatellite(ctx, z);
    const sortedUnits = game.units.slice().sort((a, b) => ({ sea: 0, land: 1, air: 2 }[a.domain] || 1) - ({ sea: 0, land: 1, air: 2 }[b.domain] || 1));
    for (const unit of sortedUnits) if (unit.manpower > 0 && inView(unit, 100)) drawUnit(ctx, unit, z);
    drawProjectiles(ctx, z);
    drawEffects(ctx, z);
    if (game.placement) drawPlacementGhost(ctx, z);
    ctx.restore();

    drawAtmosphere(ctx);
    drawVignette(ctx, dpr);

    if (game.dragSelection) {
      const drag = game.dragSelection;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = 'rgba(199,169,104,.09)';
      ctx.strokeStyle = '#c7a968';
      ctx.lineWidth = 1;
      const x = Math.min(drag.startX, drag.currentX), y = Math.min(drag.startY, drag.currentY);
      const w = Math.abs(drag.currentX - drag.startX), h = Math.abs(drag.currentY - drag.startY);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + .5, y + .5, w, h);
    }
  }

  // 画质增强：暗角 + 冷暖分级（屏幕空间，每帧一次，成本极低）
  function drawVignette(ctx, dpr) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = innerWidth, h = innerHeight;
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .34, w / 2, h / 2, Math.max(w, h) * .78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(4,8,10,.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const g2 = ctx.createLinearGradient(0, 0, 0, h);
    g2.addColorStop(0, 'rgba(126,164,192,.05)');
    g2.addColorStop(.5, 'rgba(255,242,214,.03)');
    g2.addColorStop(1, 'rgba(18,28,38,.07)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);
  }

  function placementValidAt(placement, x, y) {
    const player = playerNation();
    if (!player) return false;
    const { kind, item } = placement;
    if ((kind === 'build' || kind === 'units' || kind === 'weapons' || kind === 'mine') && player.gold < (item.cost || 0)) return false;
    if (kind === 'build') {
      if (item.id === 'capital') {
        const city = game.cities.reduce((best, c) => dist(c, { x, y }) < dist(best, { x, y }) ? c : best, game.cities[0]);
        return dist(city, { x, y }) <= 150 && !city.destroyed;
      }
      if (ownerAt(x, y) !== player.id || !isLand(x, y)) return false;
      if (item.id === 'oil_rig') {
        const field = game.oilFields.filter((f) => !f.exploitedBy).sort((a, b) => dist(a, { x, y }) - dist(b, { x, y }))[0];
        return !!field && dist(field, { x, y }) <= 130;
      }
      if (item.id === 'port') {
        for (let a = 0; a < TAU; a += Math.PI / 4) if (!isLand(x + Math.cos(a) * 100, y + Math.sin(a) * 100)) return true;
        return false;
      }
      return true;
    }
    if (kind === 'missile') {
      const launcher = placement.item && placement.item.launcher;
      if (launcher) return launcher.hp > 0 && dist(launcher, { x, y }) <= (placement.item.range || 999999);
      return game.structures.some((s) => s.nationId === player.id && (s.type === 'missile_pad' || s.type === 'missile_silo') && s.hp > 0);
    }
    if (kind === 'satlaunch') return true;
    if (kind === 'mine') {
      return ownerAt(x, y) === player.id && isLand(x, y);
    }
    if (kind === 'spy') {
      const owner = ownerAt(x, y);
      return !!owner && owner !== player.id;
    }
    if (kind === 'units' || kind === 'weapons') {
      const domain = placement.domain || item.domain || 'land';
      if (domain === 'sea') return !isLand(x, y);
      if (domain === 'land') return isLand(x, y) && ownerAt(x, y) === player.id;
      if (domain === 'air') return hasOwnTerritoryNear(player.id, x, y, 230) || ownerAt(x, y) === player.id;
      return true;
    }
    return true;
  }

  function drawPlacementGhost(ctx, z) {
    if (!game.placement || !game.pointer) return;
    const wx = game.pointer.worldX, wy = game.pointer.worldY;
    const player = playerNation();
    if (!player) return;
    const placement = game.placement, item = placement.item;
    const valid = placementValidAt(placement, wx, wy);
    const color = valid ? '#b9d39a' : '#d98a75';
    ctx.save();
    if (placement.kind === 'build') {
      const ghost = { id: 'ghost', type: item.id, nationId: player.id, x: wx, y: wy, hp: 1, maxHp: 1, width: item.width, missileId: 'scud' };
      ctx.fillStyle = valid ? 'rgba(150,200,130,.14)' : 'rgba(210,110,90,.14)';
      ctx.strokeStyle = color; ctx.lineWidth = 1.4 / z;
      ctx.beginPath(); ctx.arc(wx, wy, 34 / z, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = .78;
      drawStructure(ctx, ghost, z);
      ctx.globalAlpha = 1;
    } else if (placement.kind === 'missile') {
      // 瞄准：发射架→目标虚线 + 距离 + 双层瞄准圈与十字准星
      const launcher = (placement.item && placement.item.launcher && placement.item.launcher.hp > 0)
        ? placement.item.launcher
        : game.structures
          .filter((s) => s.nationId === player.id && (s.type === 'missile_pad' || s.type === 'missile_silo') && s.hp > 0)
          .sort((a, b) => dist(a, { x: wx, y: wy }) - dist(b, { x: wx, y: wy }))[0];
      if (launcher) {
        ctx.strokeStyle = 'rgba(240,140,100,.75)'; ctx.lineWidth = 1.5 / z;
        ctx.setLineDash([10 / z, 7 / z]);
        ctx.beginPath(); ctx.moveTo(launcher.x, launcher.y); ctx.lineTo(wx, wy); ctx.stroke();
        ctx.setLineDash([]);
        const range = Math.round(dist(launcher, { x: wx, y: wy }));
        const midX = (launcher.x + wx) / 2, midY = (launcher.y + wy) / 2;
        ctx.fillStyle = '#ffd9a0'; ctx.font = `600 ${9.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 1.6 / z;
        ctx.strokeText(`${range} km`, midX, midY - 6 / z);
        ctx.fillText(`${range} km`, midX, midY - 6 / z);
        // 发射架标记
        ctx.strokeStyle = 'rgba(240,140,100,.7)'; ctx.lineWidth = 1.2 / z;
        ctx.beginPath(); ctx.arc(launcher.x, launcher.y, 10 / z, 0, TAU); ctx.stroke();
      }
      const spin = game.time * 1.6;
      ctx.strokeStyle = 'rgba(240,120,86,.85)'; ctx.lineWidth = 1.6 / z;
      ctx.beginPath(); ctx.arc(wx, wy, 44 / z, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,120,86,.5)'; ctx.lineWidth = 1.1 / z;
      ctx.save(); ctx.translate(wx, wy); ctx.rotate(spin);
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(56 / z, 0); ctx.lineTo(74 / z, 0);
        ctx.rotate(Math.PI / 2);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,220,180,.9)'; ctx.lineWidth = 1.2 / z;
      ctx.beginPath();
      ctx.moveTo(wx - 30 / z, wy); ctx.lineTo(wx - 12 / z, wy);
      ctx.moveTo(wx + 12 / z, wy); ctx.lineTo(wx + 30 / z, wy);
      ctx.moveTo(wx, wy - 30 / z); ctx.lineTo(wx, wy - 12 / z);
      ctx.moveTo(wx, wy + 12 / z); ctx.lineTo(wx, wy + 30 / z);
      ctx.stroke();
      ctx.fillStyle = '#ffb98f'; ctx.font = `${24 / z}px "Noto Sans SC"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⌖', wx, wy);
      ctx.textBaseline = 'alphabetic';
    } else if (placement.kind === 'satlaunch') {
      // 卫星/探测器发射瞄准：引力弹道弧线 + 距离 + 目标圈
      const launcher = placement.item && placement.item.launcher;
      if (launcher) {
        const dx = wx - launcher.x, dy = wy - launcher.y;
        const dpx = Math.hypot(dx, dy) || 1;
        const mx = (launcher.x + wx) / 2, my = (launcher.y + wy) / 2;
        const nx = -dy / dpx, ny = dx / dpx;
        const bend = Math.min(260, dpx * .3);
        const ctrlX = mx + nx * bend * .45, ctrlY = my + ny * bend * .45 + dpx * .14;
        ctx.strokeStyle = valid ? 'rgba(150,224,196,.92)' : 'rgba(217,138,117,.92)';
        ctx.lineWidth = 2 / z;
        ctx.setLineDash([13 / z, 9 / z]);
        ctx.beginPath(); ctx.moveTo(launcher.x, launcher.y); ctx.quadraticCurveTo(ctrlX, ctrlY, wx, wy); ctx.stroke();
        ctx.setLineDash([]);
        // 弹道上的引力方向箭头
        const tA = .55;
        const ax = (1 - tA) * (1 - tA) * launcher.x + 2 * (1 - tA) * tA * ctrlX + tA * tA * wx;
        const ay = (1 - tA) * (1 - tA) * launcher.y + 2 * (1 - tA) * tA * ctrlY + tA * tA * wy;
        ctx.fillStyle = 'rgba(150,224,196,.95)';
        ctx.beginPath(); ctx.arc(ax, ay, 3.4 / z, 0, TAU); ctx.fill();
        const range = Math.round(dpx);
        const midX = (launcher.x + wx) / 2, midY = Math.min(launcher.y, wy) - 40 / z;
        ctx.fillStyle = '#c9f4e2'; ctx.font = `600 ${9.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 1.6 / z;
        ctx.strokeText(`引力弹道 · ${range} km`, midX, midY);
        ctx.fillText(`引力弹道 · ${range} km`, midX, midY);
        ctx.strokeStyle = 'rgba(240,140,100,.7)'; ctx.lineWidth = 1.2 / z;
        ctx.beginPath(); ctx.arc(launcher.x, launcher.y, 11 / z, 0, TAU); ctx.stroke();
      }
      // 目标圈（脉冲双环）
      const pulse = .78 + .22 * Math.sin(game.time * 5.5);
      ctx.strokeStyle = 'rgba(150,224,196,.95)'; ctx.lineWidth = 1.7 / z;
      ctx.beginPath(); ctx.arc(wx, wy, 17 / z * pulse, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(150,224,196,.5)'; ctx.lineWidth = 1.1 / z;
      ctx.beginPath(); ctx.arc(wx, wy, 27 / z * pulse, 0, TAU); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(wx - 36 / z, wy); ctx.lineTo(wx - 11 / z, wy);
      ctx.moveTo(wx + 11 / z, wy); ctx.lineTo(wx + 36 / z, wy);
      ctx.moveTo(wx, wy - 36 / z); ctx.lineTo(wx, wy - 11 / z);
      ctx.moveTo(wx, wy + 11 / z); ctx.lineTo(wx, wy + 36 / z);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(16,26,20,.62)'; ctx.strokeStyle = color; ctx.lineWidth = 1.6 / z;
      ctx.beginPath(); ctx.arc(wx, wy, 22 / z, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = color; ctx.font = `${20 / z}px "Noto Sans SC"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(placement.kind === 'spy' ? '◈' : placement.kind === 'units' ? '♟' : '✜', wx, wy);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.strokeStyle = color; ctx.lineWidth = 1.7 / z;
    ctx.setLineDash([4 / z, 4 / z]);
    ctx.beginPath(); ctx.arc(wx, wy, 27 / z, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color; ctx.font = `600 ${9 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
    ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 1.6 / z;
    ctx.strokeText(`${valid ? '' : '不可放置 · '}${item.name}`, wx, wy + 42 / z);
    ctx.fillText(`${valid ? '' : '不可放置 · '}${item.name}`, wx, wy + 42 / z);
    ctx.restore();
  }

  function drawLabelOn(ctx, z, text, x, y, color, bold = false, size = 9.2) {
    ctx.font = `${bold ? '700 ' : '600 '}${size / z}px "Noto Sans SC"`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width;
    const padX = 3.5 / z, h = (size + 3.6) / z, top = y - (size + 1.2) / z;
    ctx.fillStyle = 'rgba(7,12,10,.68)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - w / 2 - padX, top, w + padX * 2, h, 3 / z);
    else ctx.rect(x - w / 2 - padX, top, w + padX * 2, h);
    ctx.fill();
    // 描边文字替代 shadowBlur：软件光栅化下高斯阴影极贵，描边效果相当
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.72)'; ctx.lineWidth = 1.5 / z;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  // 手绘聚落建筑群：x,y 为地面基准（楼向上生长），w 总宽，h 最高楼高，seed 决定样式
  function drawSettlementBuildings(ctx, x, y, w, h, seedNum) {    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(8,12,10,.3)';
    ctx.beginPath(); ctx.ellipse(0, .6, w * .5, Math.max(1.2, h * .16), 0, 0, TAU); ctx.fill();
    const n = Math.max(3, Math.round(w / 3.6));
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1) - .5;
      const bx = t * w * .9;
      const bw = w / n * .78;
      const bh = h * (.42 + hash(i, seedNum, 77) * .58);
      const roof = hash(i, seedNum + 9, 78);
      ctx.fillStyle = ['#9aa08c', '#8d9280', '#a3a592', '#95927f'][i % 4];
      ctx.strokeStyle = 'rgba(22,26,22,.9)'; ctx.lineWidth = .65;
      ctx.beginPath(); ctx.rect(bx - bw / 2, -bh, bw, bh); ctx.fill(); ctx.stroke();
      if (roof > .55) {
        // 平顶楼 + 屋顶水箱
        ctx.fillStyle = '#6f7466';
        ctx.beginPath(); ctx.rect(bx - bw * .2, -bh - bw * .28, bw * .4, bw * .28); ctx.fill(); ctx.stroke();
      } else {
        // 坡屋顶
        ctx.fillStyle = roof > .25 ? '#7a6a56' : '#6d6f61';
        ctx.beginPath();
        ctx.moveTo(bx - bw * .62, -bh); ctx.lineTo(bx, -bh - bw * .72); ctx.lineTo(bx + bw * .62, -bh);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      // 高楼亮窗
      if (bh > h * .58) {
        ctx.fillStyle = 'rgba(255,238,178,.8)';
        for (let wy = -bh + 1.5; wy < -1.8; wy += 2.4)
          for (let wx = bx - bw / 2 + .7; wx < bx + bw / 2 - .8; wx += 1.6)
            ctx.fillRect(wx, wy, .75, .95);
      }
    }
    ctx.restore();
  }

  // 城镇街区：2-5层连排楼房 + 底商遮阳棚 + 主街（与乡村农舍明显区分）
  function drawTownBlocks(ctx, x, y, w, h, seedNum) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(8,12,10,.3)';
    ctx.beginPath(); ctx.ellipse(0, .8, w * .5, Math.max(1.4, h * .14), 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(64,60,52,.8)'; ctx.lineWidth = 2.4; // 主街
    ctx.beginPath(); ctx.moveTo(-w * .54, 1.8); ctx.lineTo(w * .54, 1.8); ctx.stroke();
    const n = 5;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) - .5;
      const bx = t * w * .92;
      const bw = w / n * .84;
      const bh = h * (.45 + hash(i, seedNum, 77) * .55);
      ctx.fillStyle = ['#a8a493', '#9ea290', '#b0aa96', '#97998a', '#a5a08c'][i % 5];
      ctx.strokeStyle = 'rgba(22,26,22,.9)'; ctx.lineWidth = .6;
      ctx.beginPath(); ctx.rect(bx - bw / 2, -bh, bw, bh); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7d8072'; // 平顶女墙
      ctx.beginPath(); ctx.rect(bx - bw / 2, -bh - .8, bw, .8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,190,.85)'; // 窗排
      for (let wy = -bh + 1.7; wy < -1.8; wy += 2.3)
        for (let wx = bx - bw / 2 + .8; wx < bx + bw / 2 - .9; wx += 1.7)
          ctx.fillRect(wx, wy, .8, 1.05);
      if (hash(i, seedNum + 5, 79) > .4) { // 底商遮阳棚
        ctx.fillStyle = ['#a45b48', '#5e7d6b', '#8a6d46'][i % 3];
        ctx.beginPath();
        ctx.moveTo(bx - bw * .44, -1.7); ctx.lineTo(bx + bw * .44, -1.7);
        ctx.lineTo(bx + bw * .34, -.5); ctx.lineTo(bx - bw * .34, -.5);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 城市高楼群：后排高塔 + 玻璃幕墙 + 顶灯天线（大都会天际线）
  function drawCityTowers(ctx, x, y, seedNum) {
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 4; i++) {
      const tx = (hash(i, seedNum, 91) - .5) * 32;
      const th = 13 + hash(i, seedNum, 92) * 10;
      const tw = 4.4 + hash(i, seedNum, 93) * 2.8;
      ctx.fillStyle = ['#8d95a0', '#9aa1a9', '#7f8894', '#969da6'][i % 4];
      ctx.strokeStyle = 'rgba(18,22,26,.92)'; ctx.lineWidth = .7;
      ctx.beginPath(); ctx.rect(tx - tw / 2, -th, tw, th); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(192,216,232,.45)'; // 玻璃幕墙
      for (let wx = tx - tw / 2 + .8; wx < tx + tw / 2 - .9; wx += 1.6) ctx.fillRect(wx, -th + 1.4, .7, th - 2.8);
      ctx.strokeStyle = 'rgba(46,50,56,.9)'; ctx.lineWidth = .6; // 天线
      ctx.beginPath(); ctx.moveTo(tx, -th); ctx.lineTo(tx, -th - 3.6); ctx.stroke();
      ctx.fillStyle = 'rgba(255,118,108,.92)'; // 顶灯
      ctx.beginPath(); ctx.arc(tx, -th - 3.8, .7, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // 乡村农舍：坡屋顶小屋 + 烟囱 + 草垛（与城市楼房图标明显不同）
  function drawVillageFarms(ctx, x, y, seedNum) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(8,12,10,.28)';
    ctx.beginPath(); ctx.ellipse(0, 3.6, 8, 2.1, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const hx = (i - 1) * 4.8 + (i % 2) * .7, hw = 3.7, hh = 2.7 + (i % 2) * .8;
      ctx.fillStyle = ['#b9a583', '#ac9a7c', '#bfa98a'][i % 3];
      ctx.strokeStyle = 'rgba(30,26,20,.9)'; ctx.lineWidth = .55;
      ctx.beginPath(); ctx.rect(hx - hw / 2, 3 - hh, hw, hh); ctx.fill(); ctx.stroke();
      ctx.fillStyle = ['#7a5b44', '#6e5540', '#836550'][i % 3]; // 坡屋顶
      ctx.beginPath();
      ctx.moveTo(hx - hw * .68, 3 - hh); ctx.lineTo(hx, 3 - hh - hw * .78); ctx.lineTo(hx + hw * .68, 3 - hh);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8d7a63'; // 烟囱
      ctx.fillRect(hx + hw * .16, 3 - hh - hw * .66, .75, 1.3);
      ctx.fillStyle = 'rgba(255,236,180,.75)'; // 小窗
      ctx.fillRect(hx - .55, 1.4, 1.1, 1.1);
    }
    ctx.fillStyle = '#c9b06a'; // 草垛
    ctx.strokeStyle = 'rgba(60,48,26,.85)'; ctx.lineWidth = .5;
    ctx.beginPath(); ctx.ellipse(8.4, 2.7, 1.8, 1.25, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-8.6, 3, 1.3, .95, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawMapDetails(ctx, z) {
    const drawLabel = (text, x, y, color, bold = false, size = 9.2) => drawLabelOn(ctx, z, text, x, y, color, bold, size);
    // 地理标注：河流与山脉名称（缩放后沿河道 / 山脊显示，不遮挡城市标签）
    if (z > .55 && game.rivers) {
      for (const river of game.rivers) {
        const idx = Math.floor(river.pts.length * .58);
        const p = river.pts[idx];
        if (!p || !inView(p, 40)) continue;
        const q = river.pts[Math.min(river.pts.length - 1, idx + 1)] || p;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
        ctx.font = `italic 600 ${9.5 / z}px "Noto Sans SC"`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(8,22,30,.85)'; ctx.lineWidth = 2.2 / z;
        ctx.strokeText(river.name, 0, 0);
        ctx.fillStyle = 'rgba(170,220,236,.92)';
        ctx.fillText(river.name, 0, 0);
        ctx.restore();
      }
    }
    if (z > .4 && game.mountainRanges) {
      for (const range of game.mountainRanges) {
        if (!inView(range, 80)) continue;
        drawLabel(`▲ ${range.name}`, range.x, range.y - 22 / z, 'rgba(226,220,196,.78)', true, 9.4);
      }
    }
    for (const peak of game.mountainPeaks) {
      if (!inView(peak, 50)) continue;
      const size = 9 / z;
      ctx.strokeStyle = 'rgba(222,220,194,.38)';
      ctx.lineWidth = .8 / z;
      ctx.beginPath();
      ctx.moveTo(peak.x - size, peak.y + size * .55);
      ctx.lineTo(peak.x, peak.y - size);
      ctx.lineTo(peak.x + size, peak.y + size * .55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(peak.x - size * .35, peak.y - size * .25);
      ctx.lineTo(peak.x, peak.y - size);
      ctx.lineTo(peak.x + size * .35, peak.y - size * .25);
      ctx.stroke();
      if (z > .38) {
        ctx.fillStyle = 'rgba(227,226,207,.7)';
        ctx.font = `${8 / z}px "Noto Sans SC"`;
        ctx.textAlign = 'center';
        ctx.fillText(`${peak.elevation}m`, peak.x, peak.y + 17 / z);
      }
    }
    for (const city of game.cities) {
      if (!inView(city, 50)) continue;
      const csize = 4.2 / z;
      if (city.destroyed) {
        ctx.save(); ctx.translate(city.x, city.y);
        // 焦土与瓦砾堆
        ctx.fillStyle = 'rgba(34,28,24,.85)'; ctx.beginPath(); ctx.ellipse(0, csize * .35, csize * 2.1, csize * 1.15, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(86,70,58,.95)';
        for (let i = 0; i < 7; i++) {
          const a = i * 1.9 + .4, rr = csize * (1.05 + (i % 3) * .28);
          ctx.beginPath(); ctx.ellipse(Math.cos(a) * rr, Math.sin(a) * rr * .6 + csize * .2, csize * (.42 + (i % 2) * .16), csize * .28, a, 0, TAU); ctx.fill();
        }
        // 残垣断壁
        ctx.strokeStyle = 'rgba(196,144,108,.95)'; ctx.lineWidth = 1.4 / z; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-csize * 1.7, csize * .6); ctx.lineTo(-csize * 1.7, -csize * .35); ctx.lineTo(-csize * 1.25, -csize * .55); ctx.lineTo(-csize * 1.25, csize * .05); ctx.lineTo(-csize * .85, csize * .05); ctx.lineTo(-csize * .85, csize * .6);
        ctx.moveTo(csize * .35, csize * .6); ctx.lineTo(csize * .35, -csize * .1); ctx.lineTo(csize * .72, -csize * .42); ctx.lineTo(csize * 1.05, -csize * .2); ctx.lineTo(csize * 1.05, csize * .6);
        ctx.moveTo(csize * 1.05, csize * .18); ctx.lineTo(csize * 1.65, csize * .18); ctx.lineTo(csize * 1.65, csize * .6);
        ctx.stroke();
        // 倒塌梁柱
        ctx.strokeStyle = 'rgba(120,92,68,.9)'; ctx.lineWidth = 1.1 / z;
        ctx.beginPath();
        ctx.moveTo(-csize * .6, -csize * .55); ctx.lineTo(csize * .15, csize * .35);
        ctx.moveTo(-csize * .2, -csize * .72); ctx.lineTo(-csize * .75, csize * .2);
        ctx.stroke();
        // 余烬与烟尘
        ctx.fillStyle = 'rgba(240,150,82,.75)';
        ctx.beginPath(); ctx.arc(-csize * .3, csize * .12, csize * .16, 0, TAU); ctx.arc(csize * .7, csize * .35, csize * .12, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(150,146,136,.28)';
        ctx.beginPath(); ctx.arc(-csize * .2, -csize * 1.15, csize * .7, 0, TAU); ctx.arc(csize * .3, -csize * 1.55, csize * .55, 0, TAU); ctx.fill();
        ctx.restore();
        if (z > .18) drawLabel(`${city.name}·废墟`, city.x, city.y - 12 / z, 'rgba(232,160,128,.98)', true, 8.8);
        continue;
      }
      const isCapital = !!city.isCapital, isVice = !!city.isVice;
      // 聚落建筑群：城市本体（世界尺寸，放大后可见楼体/屋顶/亮窗细节）
      if (isCapital) {
        drawSettlementBuildings(ctx, city.x, city.y + 9, 23, 13, city.name.length * 13 + 5);
        const sy = city.y - 10;
        ctx.fillStyle = '#f2d28a';
        ctx.strokeStyle = 'rgba(25,33,25,.9)';
        ctx.lineWidth = 1.4 / z;
        const sr = 5 / z;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? sr * .45 : sr;
          const px = city.x + Math.cos(a) * rr, py = sy + Math.sin(a) * rr;
          if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(242,210,138,.55)'; ctx.lineWidth = 1.1 / z;
        ctx.beginPath(); ctx.arc(city.x, sy, 8.5 / z, 0, TAU); ctx.stroke();
      } else if (isVice) {
        drawSettlementBuildings(ctx, city.x, city.y + 7.5, 18, 11, city.name.length * 11 + 7);
        const sy = city.y - 8;
        ctx.fillStyle = '#dccca6';
        ctx.strokeStyle = 'rgba(25,33,25,.9)';
        ctx.lineWidth = 1.3 / z;
        ctx.beginPath();
        ctx.moveTo(city.x, sy - 7 / z); ctx.lineTo(city.x + 7 / z, sy);
        ctx.lineTo(city.x, sy + 7 / z); ctx.lineTo(city.x - 7 / z, sy);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(220,204,166,.45)'; ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.arc(city.x, sy, 10 / z, 0, TAU); ctx.stroke();
      } else {
        // 城市：高层塔楼天际线 + 前排街区
        drawCityTowers(ctx, city.x, city.y + 7, city.name.length * 7 + 3);
        drawSettlementBuildings(ctx, city.x, city.y + 7, 17, 10.5, city.name.length * 7 + 3);
        // 中心广场标记
        ctx.fillStyle = 'rgba(235,231,204,.95)';
        ctx.strokeStyle = 'rgba(25,33,25,.9)';
        ctx.lineWidth = 1.1 / z;
        ctx.beginPath();
        ctx.arc(city.x, city.y, 3 / z, 0, TAU);
        ctx.fill(); ctx.stroke();
      }
      if (isCapital) {
        if (z > .15) drawLabel(`首都·${city.name}`, city.x, city.y - 14 - 8 / z, '#f8dfa4', true, 10.8);
        const capNation = getNation(city.capitalOf);
        if (capNation && z > .15) drawLabel(capNation.country.name + (capNation.vassalOf === playerNation().id ? '（我国归属国）' : ''), city.x, city.y + 24 / z, 'rgba(240,230,198,.88)', false, 8.2);
      } else if (isVice) {
        if (z > .19) drawLabel(`副首都·${city.name}`, city.x, city.y - 12 - 7 / z, '#e6dab8', true, 9.4);
      } else if (z > .2) {
        drawLabel(city.name, city.x, city.y - 11 - 6 / z, 'rgba(235,233,214,.92)', false, 9);
      }
    }
    for (const town of game.towns || []) {
      if (!inView(town, 30)) continue;
      const ts = 3.4 / z;
      if (town.destroyed) {
        ctx.strokeStyle = 'rgba(170,120,96,.8)';
        ctx.lineWidth = 1 / z;
        ctx.beginPath();
        ctx.moveTo(town.x - ts, town.y - ts); ctx.lineTo(town.x + ts, town.y + ts);
        ctx.moveTo(town.x + ts, town.y - ts); ctx.lineTo(town.x - ts, town.y + ts);
        ctx.stroke();
        ctx.fillStyle = 'rgba(86,70,58,.9)';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.ellipse(town.x + (i - 1) * ts * .9, town.y + ts * .7 + (i % 2), ts * .5, ts * .28, i, 0, TAU);
          ctx.fill();
        }
      } else {
        // 城镇：多层楼房街区（与乡村农舍、城市高楼三者分明）
        drawTownBlocks(ctx, town.x, town.y + 5.5, 13, 9, town.name.length * 7 + 3);
        const townEnt = (game.enterprises || []).find((e) => e.townId === town.id);
        if (townEnt && z > .34) {
          // 民营企业店铺：砖房 + 红雨棚
          ctx.save(); ctx.translate(town.x + 11.5, town.y + 2.4);
          ctx.fillStyle = '#6b5a44'; ctx.strokeStyle = 'rgba(28,24,18,.92)'; ctx.lineWidth = .7 / z;
          ctx.beginPath(); ctx.rect(-3.4, -3.6, 6.8, 4.6); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#b4553f';
          ctx.beginPath(); ctx.moveTo(-4.2, -3.6); ctx.lineTo(4.2, -3.6); ctx.lineTo(3.1, -1.9); ctx.lineTo(-3.1, -1.9); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = 'rgba(255,236,180,.85)'; ctx.fillRect(-1.4, -1.2, 2.4, 1.6);
          ctx.restore();
          drawLabel(`企业·${townEnt.name}`, town.x + 11.5, town.y - 8.5, 'rgba(246,214,140,.95)', false, 7.6);
        }
        ctx.fillStyle = 'rgba(214,208,178,.92)';
        ctx.strokeStyle = 'rgba(25,33,25,.8)';
        ctx.lineWidth = .9 / z;
        ctx.beginPath();
        ctx.arc(town.x, town.y, 2.4 / z, 0, TAU);
        ctx.fill(); ctx.stroke();
      }
      if (z > .3) drawLabel(town.destroyed ? `${town.name}·废墟` : `城镇·${town.name}`, town.x, town.y - 3 - 5 / z, town.destroyed ? 'rgba(220,152,124,.9)' : 'rgba(226,224,204,.9)', false, 8.4);
    }
    for (const village of game.villages) {
      if (!inView(village, 30)) continue;
      const vr = 2.2 / z;
      if (village.destroyed) {
        ctx.strokeStyle = 'rgba(170,120,96,.8)';
        ctx.lineWidth = 1 / z;
        ctx.beginPath();
        ctx.moveTo(village.x - vr, village.y - vr); ctx.lineTo(village.x + vr, village.y + vr);
        ctx.moveTo(village.x + vr, village.y - vr); ctx.lineTo(village.x - vr, village.y + vr);
        ctx.stroke();
        ctx.fillStyle = 'rgba(86,70,58,.85)';
        ctx.beginPath(); ctx.ellipse(village.x, village.y + vr, vr * .8, vr * .4, 0, 0, TAU); ctx.fill();
      } else {
        // 乡村：坡屋顶农舍 + 草垛 + 田垄（与城镇楼房区分）
        drawVillageFarms(ctx, village.x, village.y + 1.5, village.name.length * 5 + 11);
        ctx.strokeStyle = 'rgba(126,108,68,.55)';
        ctx.lineWidth = .8;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(village.x - 5.5, village.y + 4.6 + i * 1.5);
          ctx.lineTo(village.x + 5.5, village.y + 4.6 + i * 1.5);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(96,84,54,.5)';
        ctx.lineWidth = .7;
        ctx.strokeRect(village.x - 6, village.y + 3.9, 12, 6.4);
      }
      if (z > .4) drawLabel(village.destroyed ? `${village.name}·废墟` : `乡村·${village.name}`, village.x, village.y - 3 - 4 / z, village.destroyed ? 'rgba(214,150,124,.85)' : 'rgba(222,220,202,.88)', false, 8);
    }
    for (const point of game.resourcePoints || []) {
      if (!inView(point, 40)) continue;
      const type = STRATEGIC_TYPES[point.type];
      const owned = playerNation() && point.ownerId === playerNation().id;
      const pr = 7.5 / z;
      ctx.fillStyle = owned ? 'rgba(199,169,104,.3)' : 'rgba(12,20,16,.55)';
      ctx.strokeStyle = type.color;
      ctx.lineWidth = (owned ? 1.8 : 1.1) / z;
      ctx.beginPath(); ctx.arc(point.x, point.y, pr, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = type.color;
      ctx.font = `${9 / z}px "Noto Sans SC"`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(type.icon, point.x, point.y + .5 / z);
      ctx.textBaseline = 'alphabetic';
      if (z > .38) drawLabel(`${type.name}${owned ? '·我方' : ''}`, point.x, point.y + 19 / z, owned ? '#eed79c' : 'rgba(226,224,204,.88)', owned, 8.4);
    }
    for (const field of game.oilFields) {
      if (!inView(field, 40)) continue;
      const rig = field.exploitedBy && field.structureId ? getStructure(field.structureId) : null;
      if (rig) continue;
      const r = 8 / z;
      ctx.fillStyle = field.exploitedBy ? 'rgba(199,169,104,.3)' : 'rgba(20,28,24,.55)';
      ctx.strokeStyle = field.exploitedBy ? '#e1c276' : 'rgba(211,200,157,.72)';
      ctx.lineWidth = 1 / z;
      ctx.beginPath(); ctx.arc(field.x, field.y, r, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(field.x - r * .45, field.y + r * .5); ctx.lineTo(field.x, field.y - r * .65); ctx.lineTo(field.x + r * .45, field.y + r * .5);
      ctx.moveTo(field.x - r * .3, field.y); ctx.lineTo(field.x + r * .3, field.y);
      ctx.stroke();
      if (z > .34) drawLabel(`${field.name || '油田'} · 未开采`, field.x, field.y + 20 / z, '#e4d39c', false, 8.4);
    }
    // 埋设的地雷（写实：墨绿圆盘 + 引信触杆）
    if (game.mines && game.mines.length) {
      const mineOwner = playerNation();
      for (const mine of game.mines) {
        if (!inView(mine, 30)) continue;
        const mr = 6 / z;
        ctx.fillStyle = 'rgba(38,46,34,.95)';
        ctx.strokeStyle = 'rgba(14,18,12,.9)';
        ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.ellipse(mine.x, mine.y, mr, mr * .68, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(92,102,74,.9)';
        ctx.beginPath(); ctx.ellipse(mine.x - mr * .2, mine.y - mr * .18, mr * .48, mr * .28, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(196,202,176,.7)'; ctx.lineWidth = .9 / z;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(mine.x + k * mr * .5, mine.y - mr * .12);
          ctx.lineTo(mine.x + k * mr * .5, mine.y - mr * .78);
          ctx.stroke();
        }
        if (mineOwner && mine.nationId === mineOwner.id && z > .6) drawLabel(mine.name, mine.x, mine.y - 12 / z, '#b9c794', false, 7.6);
      }
    }
    const player = playerNation();
    if (player && player.spawn) {
      const cap = getStructure(player.capitalId);
      const labelAt = cap || player.spawn;
      if (inView(labelAt, 120)) {
        const pulse = (Math.sin(game.time * 2.4) + 1) / 2;
        ctx.strokeStyle = `rgba(242,214,150,${.35 + pulse * .35})`;
        ctx.lineWidth = 1.6 / z;
        ctx.setLineDash([6 / z, 5 / z]);
        ctx.beginPath(); ctx.arc(labelAt.x, labelAt.y, (30 + pulse * 6) / z, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        drawLabel(`◆ 我方领土 · ${menu.country.name}`, labelAt.x, labelAt.y - 38 / z, '#f8dfa4', true, 10.8);
      }
    }
  }

  function drawRoutes(ctx, z) {
    ctx.lineWidth = 1.5 / z;
    ctx.setLineDash([8 / z, 6 / z]);
    for (const unit of selectedUnits()) {
      if (!unit.path.length) continue;
      ctx.strokeStyle = 'rgba(229,205,142,.75)';
      ctx.beginPath(); ctx.moveTo(unit.x, unit.y);
      unit.path.forEach((point) => ctx.lineTo(point.x, point.y));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (game.routeMode && game.routeDraft.length) {
      const units = selectedUnits();
      const pts = game.routeDraft;
      const trace = () => {
        ctx.beginPath();
        if (units.length) ctx.moveTo(units[0].x, units[0].y);
        if (pts.length === 1) { ctx.lineTo(pts[0].x, pts[0].y); return; }
        for (let i = 1; i < pts.length - 1; i++) {
          const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
          if (i === 1 && units.length) ctx.lineTo(pts[i].x, pts[i].y);
          else if (i === 1) ctx.moveTo(pts[0].x, pts[0].y), ctx.lineTo(pts[i].x, pts[i].y);
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
      };
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.save();
      ctx.shadowColor = 'rgba(245,205,110,.85)'; ctx.shadowBlur = 9 / z;
      ctx.strokeStyle = 'rgba(244,214,140,.95)'; ctx.lineWidth = 2.4 / z;
      trace(); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,246,214,.92)'; ctx.lineWidth = 1.05 / z;
      ctx.setLineDash([10 / z, 9 / z]); ctx.lineDashOffset = -game.time * 28 / z;
      trace(); ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
      if (units.length && pts.length) {
        ctx.fillStyle = '#f6dfa4';
        ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, 3.2 / z, 0, TAU); ctx.fill();
      }
      if (pts.length >= 2) {
        const a = pts[pts.length - 2], b = pts[pts.length - 1];
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        ctx.fillStyle = '#f8e3a8';
        ctx.beginPath();
        ctx.moveTo(b.x + Math.cos(ang) * 11 / z, b.y + Math.sin(ang) * 11 / z);
        ctx.lineTo(b.x + Math.cos(ang + 2.5) * 7 / z, b.y + Math.sin(ang + 2.5) * 7 / z);
        ctx.lineTo(b.x + Math.cos(ang - 2.5) * 7 / z, b.y + Math.sin(ang - 2.5) * 7 / z);
        ctx.closePath(); ctx.fill();
      }
      if (pts.length <= 2) {
        pts.forEach((point) => { ctx.fillStyle = '#f6dfa4'; ctx.beginPath(); ctx.arc(point.x, point.y, 3 / z, 0, TAU); ctx.fill(); });
      }
      const tip = pts[pts.length - 1];
      drawLabelOn(ctx, z, pts.length >= 2 ? '右键确认自动行军' : '按住左键拖动画路线', tip.x, tip.y - 22 / z, '#f8e3a8', true, 9.5);
    }
  }

  function drawStructure(ctx, structure, z) {
    const nation = getNation(structure.nationId);
    if (!nation) return;
    const definition = buildTypes.find((b) => b.id === structure.type);
    if (structure.type === 'rail') {
      const fromX = structure.fromX, fromY = structure.fromY, toX = structure.x, toY = structure.y;
      const len = Math.max(1, Math.hypot(toX - fromX, toY - fromY));
      const ux = (toX - fromX) / len, uy = (toY - fromY) / len, nx = -uy, ny = ux;
      ctx.strokeStyle = 'rgba(28,30,26,.88)'; ctx.lineWidth = 8 / z; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(fromX, fromY); ctx.lineTo(toX, toY); ctx.stroke();
      ctx.strokeStyle = 'rgba(198,192,170,.9)'; ctx.lineWidth = 1.6 / z;
      for (const side of [-2.4, 2.4]) {
        ctx.beginPath(); ctx.moveTo(fromX + nx * side, fromY + ny * side); ctx.lineTo(toX + nx * side, toY + ny * side); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(124,114,92,.85)'; ctx.lineWidth = 2 / z;
      for (let d = 8; d < len; d += 16) {
        const sx = fromX + ux * d, sy = fromY + uy * d;
        ctx.beginPath(); ctx.moveTo(sx - nx * 5, sy - ny * 5); ctx.lineTo(sx + nx * 5, sy + ny * 5); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(12,18,15,.92)'; ctx.strokeStyle = nation.color; ctx.lineWidth = 1.6 / z;
      ctx.fillRect(toX - 8 / z, toY - 8 / z, 16 / z, 16 / z);
      ctx.strokeRect(toX - 8 / z, toY - 8 / z, 16 / z, 16 / z);
      ctx.fillStyle = '#d9d3b8'; ctx.font = `${9 / z}px "Noto Sans SC"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('▤', toX, toY);
      ctx.textBaseline = 'alphabetic';
      if (z > .34) {
        ctx.font = `600 ${8 / z}px "Noto Sans SC"`; ctx.fillStyle = 'rgba(225,220,196,.85)';
        ctx.fillText('火车站', toX, toY + 21 / z);
      }
      if (structure.train) {
        const tr = structure.train;
        ctx.save(); ctx.translate(tr.x, tr.y); ctx.rotate(Math.atan2(toY - fromY, toX - fromX));
        const tw = 24 / z, th = 11 / z;
        ctx.fillStyle = '#262e28'; ctx.strokeStyle = '#e2c37f'; ctx.lineWidth = 1.4 / z;
        ctx.fillRect(-tw / 2, -th / 2, tw, th); ctx.strokeRect(-tw / 2, -th / 2, tw, th);
        ctx.fillStyle = '#e2c37f';
        for (let i = -1; i <= 1; i++) ctx.fillRect(i * 6 / z - 2 / z, -th / 2 + 2 / z, 4 / z, 3 / z);
        ctx.restore();
        if (z > .4) {
          ctx.fillStyle = '#e6cd91'; ctx.font = `600 ${8 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
          ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
          ctx.strokeText('火车', tr.x, tr.y - 11 / z);
          ctx.fillText('火车', tr.x, tr.y - 11 / z);
        }
      }
      return;
    }
    if (structure.type.startsWith('runway')) {
      const width = structure.width || 30;
      const len = 100 + width * .9, th = width * .82;
      ctx.save(); ctx.translate(structure.x, structure.y); ctx.rotate(-.18);
      ctx.fillStyle = '#2a2e2b'; ctx.strokeStyle = nation.color; ctx.lineWidth = 2 / z;
      ctx.fillRect(-len / 2, -th / 2, len, th); ctx.strokeRect(-len / 2, -th / 2, len, th);
      ctx.strokeStyle = 'rgba(240,236,214,.9)'; ctx.lineWidth = 2 / z; ctx.setLineDash([10 / z, 8 / z]);
      ctx.beginPath(); ctx.moveTo(-len / 2 + 8 / z, 0); ctx.lineTo(len / 2 - 8 / z, 0); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(240,236,214,.55)'; ctx.lineWidth = 1.4 / z;
      ctx.beginPath();
      ctx.moveTo(-len / 2 + 6 / z, -th / 2 + 3 / z); ctx.lineTo(len / 2 - 6 / z, -th / 2 + 3 / z);
      ctx.moveTo(-len / 2 + 6 / z, th / 2 - 3 / z); ctx.lineTo(len / 2 - 6 / z, th / 2 - 3 / z);
      ctx.stroke();
      ctx.restore();
      if (z > .26) {
        ctx.fillStyle = '#dfe4cf'; ctx.font = `600 ${8.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText(`${definition ? definition.name : '跑道'} · ${width}m`, structure.x, structure.y + th / 2 + 14 / z);
        ctx.fillText(`${definition ? definition.name : '跑道'} · ${width}m`, structure.x, structure.y + th / 2 + 14 / z);
      }
      return;
    }
    if (structure.type === 'missile_pad' || structure.type === 'missile_silo') {
      const isSilo = structure.type === 'missile_silo';
      const missile = MISSILE_TYPES.find((t) => t.id === structure.missileId) || MISSILE_TYPES[0];
      const r = (isSilo ? 17 : 14) / z;
      if (isSilo) {
        ctx.fillStyle = '#3b403c'; ctx.strokeStyle = '#d0c7ad'; ctx.lineWidth = 2.2 / z;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = Math.PI / 8 + i * Math.PI / 4;
          const px = structure.x + Math.cos(a) * r, py = structure.y + Math.sin(a) * r;
          if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#20241f'; ctx.strokeStyle = nation.color; ctx.lineWidth = 1.6 / z;
        ctx.beginPath(); ctx.arc(structure.x, structure.y, r * .55, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(220,214,190,.5)'; ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.moveTo(structure.x - r * .55, structure.y); ctx.lineTo(structure.x + r * .55, structure.y); ctx.stroke();
        ctx.strokeStyle = missile.color; ctx.lineWidth = 2 / z;
        ctx.beginPath(); ctx.moveTo(structure.x, structure.y + r * .2); ctx.lineTo(structure.x, structure.y - r * .95); ctx.stroke();
        ctx.fillStyle = missile.color;
        ctx.beginPath(); ctx.moveTo(structure.x, structure.y - r * 1.25); ctx.lineTo(structure.x + r * .18, structure.y - r * .9); ctx.lineTo(structure.x - r * .18, structure.y - r * .9); ctx.closePath(); ctx.fill();
      } else {
        ctx.save(); ctx.translate(structure.x, structure.y);
        ctx.fillStyle = '#2f342f'; ctx.strokeStyle = nation.color; ctx.lineWidth = 1.8 / z;
        ctx.fillRect(-r, -r * .6, r * 2, r * 1.25); ctx.strokeRect(-r, -r * .6, r * 2, r * 1.25);
        ctx.strokeStyle = 'rgba(210,190,130,.75)'; ctx.lineWidth = 1.2 / z;
        ctx.beginPath(); ctx.moveTo(-r * .9, r * .35); ctx.lineTo(r * .9, r * .35); ctx.moveTo(-r * .9, r * .1); ctx.lineTo(r * .9, r * .1); ctx.stroke();
        ctx.strokeStyle = 'rgba(180,186,170,.7)';
        ctx.beginPath(); ctx.moveTo(-r * .25, -r * .6); ctx.lineTo(-r * .25, r * .55); ctx.moveTo(r * .25, -r * .6); ctx.lineTo(r * .25, r * .55); ctx.stroke();
        ctx.strokeStyle = missile.color; ctx.lineWidth = 2.4 / z;
        ctx.beginPath(); ctx.moveTo(0, r * .2); ctx.lineTo(0, -r * 1.3); ctx.stroke();
        ctx.fillStyle = missile.color;
        ctx.beginPath(); ctx.moveTo(0, -r * 1.65); ctx.lineTo(r * .22, -r * 1.25); ctx.lineTo(-r * .22, -r * 1.25); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-r * .3, -r * .9); ctx.lineTo(0, -r * 1.15); ctx.lineTo(r * .3, -r * .9); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      const hw = 30 / z, hpRatio = clamp(structure.hp / Math.max(1, structure.maxHp || 1), 0, 1);
      if (hpRatio < .999) {
        ctx.fillStyle = 'rgba(8,12,9,.75)'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw, 3 / z);
        ctx.fillStyle = isSilo ? '#8fb6c4' : '#d98a6a'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw * hpRatio, 3 / z);
      }
      if (z > .3) {
        ctx.fillStyle = isSilo ? '#bcd9e2' : '#e8b58f';
        ctx.font = `600 ${8 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText(`${isSilo ? '发射井' : '露天发射台'} · ${missile.name}`, structure.x, structure.y + r + 15 / z);
        ctx.fillText(`${isSilo ? '发射井' : '露天发射台'} · ${missile.name}`, structure.x, structure.y + r + 15 / z);
      }
      return;
    }
    if (FACTORY_IDS.has(structure.type)) {
      const r = (13 * Math.min(z, 3)) / z;
      ctx.save(); ctx.translate(structure.x, structure.y);
      // 写实厂房：烟囱冒烟 + 锯齿形屋顶车间 + 砖墙窗排 + 大门 + 储罐
      ctx.fillStyle = 'rgba(10,14,12,.42)';
      ctx.beginPath(); ctx.ellipse(0, r * .92, r * 1.45, r * .3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(214,218,212,.36)';
      ctx.beginPath(); ctx.arc(r * .95, -r * 2.45, r * .3, 0, TAU); ctx.arc(r * 1.28, -r * 2.85, r * .4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7d7468'; ctx.strokeStyle = '#332f29'; ctx.lineWidth = 1 / z;
      ctx.beginPath(); ctx.rect(r * .78, -r * 2.2, r * .34, r * 2.7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#a89e8e'; ctx.fillRect(r * .78, -r * 2.2, r * .34, r * .3);
      // 主车间砖墙
      ctx.fillStyle = '#8a7f6d'; ctx.strokeStyle = '#2b2924'; ctx.lineWidth = 1.2 / z;
      ctx.beginPath(); ctx.rect(-r * 1.2, -r * .5, r * 1.95, r * 1.45); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(50,46,38,.42)'; ctx.lineWidth = .55 / z;
      for (let i = 1; i < 4; i++) {
        const ly = -r * .5 + r * 1.45 * i / 4;
        ctx.beginPath(); ctx.moveTo(-r * 1.2, ly); ctx.lineTo(r * .75, ly); ctx.stroke();
      }
      // 锯齿形屋顶 + 玻璃天窗
      for (let i = 0; i < 3; i++) {
        const bx = -r * 1.2 + i * r * .65;
        ctx.fillStyle = '#6e695d'; ctx.strokeStyle = '#2b2924'; ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.moveTo(bx, -r * .5); ctx.lineTo(bx + r * .55, -r * .5); ctx.lineTo(bx + r * .55, -r * 1.0); ctx.lineTo(bx, -r * .64); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(166,198,212,.8)';
        ctx.beginPath(); ctx.moveTo(bx + r * .05, -r * .6); ctx.lineTo(bx + r * .5, -r * .93); ctx.lineTo(bx + r * .5, -r * .82); ctx.lineTo(bx + r * .05, -r * .52); ctx.closePath(); ctx.fill();
      }
      // 高窗排
      ctx.fillStyle = 'rgba(196,222,230,.88)';
      for (let i = 0; i < 5; i++) ctx.fillRect(-r * 1.04 + i * r * .35, -r * .3, r * .2, r * .32);
      ctx.strokeStyle = 'rgba(40,44,42,.7)'; ctx.lineWidth = .5 / z;
      for (let i = 0; i < 5; i++) ctx.strokeRect(-r * 1.04 + i * r * .35, -r * .3, r * .2, r * .32);
      // 车间大门
      ctx.fillStyle = '#48453d'; ctx.strokeStyle = '#26241f'; ctx.lineWidth = 1 / z;
      ctx.beginPath(); ctx.rect(r * .08, r * .18, r * .5, r * .77); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(180,176,160,.5)'; ctx.lineWidth = .55 / z;
      for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(r * .08, r * .18 + r * .77 * i / 3); ctx.lineTo(r * .58, r * .18 + r * .77 * i / 3); ctx.stroke(); }
      // 立式储罐 + 管道
      ctx.fillStyle = '#98a0a4'; ctx.strokeStyle = '#394044'; ctx.lineWidth = 1 / z;
      ctx.beginPath(); ctx.rect(-r * 1.62, -r * .1, r * .5, r * .9); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-r * 1.37, -r * .1, r * .25, r * .14, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#7d858a'; ctx.lineWidth = 1.2 / z;
      ctx.beginPath(); ctx.moveTo(-r * 1.12, r * .3); ctx.lineTo(-r * .78, r * .3); ctx.stroke();
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
      const hw = 28 / z, hpRatio = clamp(structure.hp / Math.max(1, structure.maxHp || 1), 0, 1);
      if (hpRatio < .999) {
        ctx.fillStyle = 'rgba(8,12,9,.75)'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw, 3 / z);
        ctx.fillStyle = '#b9c794'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw * hpRatio, 3 / z);
      }
      if (z > .28) {
        ctx.fillStyle = '#e4d6b0'; ctx.font = `600 ${8 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText(definition ? definition.name : '工厂', structure.x, structure.y + r + 14 / z);
        ctx.fillText(definition ? definition.name : '工厂', structure.x, structure.y + r + 14 / z);
      }
      return;
    }
    if (structure.type === 'oil_rig') {
      const r = (15 * Math.min(z, 3)) / z;
      const swing = Math.sin(game.time * 1.35) * .11;
      ctx.save(); ctx.translate(structure.x, structure.y);
      // 地面与管线
      ctx.fillStyle = 'rgba(12,16,13,.5)';
      ctx.beginPath(); ctx.ellipse(0, r * .78, r * 1.3, r * .3, 0, 0, TAU); ctx.fill();
      // 储油罐（带箍带与爬梯）
      ctx.fillStyle = '#8d9296'; ctx.strokeStyle = '#33383c'; ctx.lineWidth = 1.1 / z;
      ctx.beginPath(); ctx.rect(-r * 1.28, r * .02, r * .74, r * .78); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(48,54,58,.8)'; ctx.lineWidth = .7 / z;
      ctx.beginPath(); ctx.moveTo(-r * 1.28, r * .28); ctx.lineTo(-r * .54, r * .28); ctx.moveTo(-r * 1.28, r * .54); ctx.lineTo(-r * .54, r * .54); ctx.stroke();
      ctx.strokeStyle = '#6e747a'; ctx.lineWidth = .7 / z;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-r * .62, r * .1 + i * r * .2); ctx.lineTo(-r * .54, r * .1 + i * r * .2); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-r * .58, r * .08); ctx.lineTo(-r * .58, r * .74); ctx.stroke();
      // 井口装置 + 出油管
      ctx.fillStyle = '#5d6166'; ctx.strokeStyle = '#26292d'; ctx.lineWidth = .9 / z;
      ctx.beginPath(); ctx.rect(r * .8, r * .28, r * .3, r * .5); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#9aa0a4'; ctx.lineWidth = 1.6 / z;
      ctx.beginPath(); ctx.moveTo(r * .95, r * .34); ctx.lineTo(r * .4, r * .5); ctx.lineTo(-r * .5, r * .5); ctx.stroke();
      // 三角支架（Sampson post）
      ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 2.2 / z; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * .42, r * .55); ctx.lineTo(0, -r * .55); ctx.lineTo(r * .42, r * .55);
      ctx.moveTo(-r * .26, r * .08); ctx.lineTo(r * .26, r * .8);
      ctx.stroke();
      // 游梁（绕支点摆动）+ 弧形驴头
      ctx.save();
      ctx.rotate(swing);
      ctx.strokeStyle = '#e8cf94'; ctx.lineWidth = 2.6 / z; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-r * .95, -r * .48); ctx.lineTo(r * .85, -r * .6); ctx.stroke();
      ctx.fillStyle = '#e8cf94'; ctx.strokeStyle = '#6b5c3c'; ctx.lineWidth = .9 / z;
      ctx.beginPath();
      ctx.moveTo(r * .85, -r * .95);
      ctx.quadraticCurveTo(r * 1.2, -r * .7, r * 1.12, -r * .3);
      ctx.quadraticCurveTo(r * .98, -r * .48, r * .85, -r * .55);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // 光杆（随梁上下）
      ctx.strokeStyle = '#f4e6c0'; ctx.lineWidth = 1.3 / z;
      ctx.beginPath(); ctx.moveTo(r * 1.04, -r * .4); ctx.lineTo(r * 1.04, r * .3); ctx.stroke();
      // 尾端曲柄平衡块（旋转）
      ctx.save();
      ctx.translate(-r * .95, -r * .48);
      ctx.rotate(game.time * 1.35);
      ctx.fillStyle = '#b39056'; ctx.strokeStyle = '#4d4028'; ctx.lineWidth = .9 / z;
      ctx.beginPath(); ctx.arc(0, 0, r * .3, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(40,36,26,.7)';
      ctx.beginPath(); ctx.arc(r * .16, r * .1, r * .13, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.restore();
      ctx.restore();
      const hw = 30 / z, hpRatio = clamp(structure.hp / Math.max(1, structure.maxHp || 1), 0, 1);
      if (hpRatio < .999) {
        ctx.fillStyle = 'rgba(8,12,9,.75)'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw, 3 / z);
        ctx.fillStyle = '#e1c276'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw * hpRatio, 3 / z);
      }
      if (z > .28) {
        ctx.fillStyle = '#ecd28f'; ctx.font = `600 ${8 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText('抽油机 · 产油中', structure.x, structure.y + r + 16 / z);
        ctx.fillText('抽油机 · 产油中', structure.x, structure.y + r + 16 / z);
      }
      return;
    }
    if (structure.type === 'weather_station' || structure.type === 'satellite_factory' || structure.type === 'satellite_pad') {
      const r = (structure.type === 'satellite_pad' ? 14 : 12) * Math.min(z, 3) / z;
      ctx.save(); ctx.translate(structure.x, structure.y);
      if (structure.type === 'weather_station') {
        // 气象站：观测房 + 雷达穹顶（旋转扫描）+ 风向标
        ctx.fillStyle = '#8f97a0'; ctx.strokeStyle = 'rgba(22,26,30,.92)'; ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.rect(-r * .8, -r * .05, r * 1.6, r * .8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(212,232,242,.75)';
        for (let wx = -r * .58; wx < r * .6; wx += r * .42) ctx.fillRect(wx, r * .12, r * .2, r * .2);
        ctx.fillStyle = '#e3eaee'; ctx.strokeStyle = 'rgba(40,46,52,.92)';
        ctx.beginPath(); ctx.arc(0, -r * .3, r * .5, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.save(); ctx.translate(0, -r * .3); ctx.rotate(game.time * 2.1);
        ctx.strokeStyle = 'rgba(122,224,182,.95)'; ctx.lineWidth = 1.5 / z;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * .68, 0); ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = '#5d646b'; ctx.lineWidth = 1.1 / z;
        ctx.beginPath(); ctx.moveTo(r * .95, r * .75); ctx.lineTo(r * .95, -r * .5); ctx.stroke();
        ctx.fillStyle = '#e2c37f';
        ctx.beginPath(); ctx.moveTo(r * .95, -r * .5); ctx.lineTo(r * .95 + r * .32, -r * .36); ctx.lineTo(r * .95, -r * .22); ctx.closePath(); ctx.fill();
      } else if (structure.type === 'satellite_factory') {
        // 卫星制造厂：总装厂房 + 楼顶抛物面测控天线
        ctx.fillStyle = '#9aa2a8'; ctx.strokeStyle = 'rgba(24,28,32,.92)'; ctx.lineWidth = 1.1 / z;
        ctx.beginPath(); ctx.rect(-r * .95, -r * .15, r * 1.9, r * .9); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#7e868c';
        ctx.beginPath(); ctx.rect(-r * .95, -r * .15, r * 1.9, r * .22); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,240,190,.8)';
        for (let wx = -r * .7; wx < r * .72; wx += r * .46) ctx.fillRect(wx, r * .2, r * .24, r * .22);
        // 大门
        ctx.fillStyle = '#5f666b'; ctx.fillRect(-r * .28, r * .18, r * .56, r * .57); ctx.strokeRect(-r * .28, r * .18, r * .56, r * .57);
        // 抛物面天线
        ctx.save(); ctx.translate(r * .55, -r * .5); ctx.rotate(-.7 + Math.sin(game.time * .5) * .12);
        ctx.fillStyle = '#dfe6ea'; ctx.strokeStyle = 'rgba(46,52,58,.95)'; ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.arc(0, 0, r * .42, Math.PI * .1, Math.PI * .95, false); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#8d959b'; ctx.lineWidth = 1.2 / z;
        ctx.beginPath(); ctx.moveTo(0, r * .3); ctx.lineTo(0, r * .62); ctx.stroke();
        ctx.restore();
      } else {
        // 卫星发射台：桁架塔 + 竖立运载火箭 + 导流槽
        ctx.fillStyle = 'rgba(40,44,48,.85)';
        ctx.beginPath(); ctx.ellipse(0, r * .72, r * 1.1, r * .3, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#b7b09a'; ctx.lineWidth = 1.6 / z; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * .78, r * .7); ctx.lineTo(-r * .78, -r * .95);
        ctx.moveTo(-r * .98, r * .7); ctx.lineTo(-r * .98, -r * .95);
        for (let i = 0; i < 5; i++) {
          const ty = r * .7 - i * r * .38;
          ctx.moveTo(-r * .98, ty); ctx.lineTo(-r * .58, ty - r * .3);
          ctx.moveTo(-r * .58, ty); ctx.lineTo(-r * .98, ty - r * .3);
        }
        ctx.stroke();
        // 运载火箭（白色箭体 + 头锥 + 尾焰口）
        ctx.fillStyle = '#e8eaec'; ctx.strokeStyle = 'rgba(40,44,50,.95)'; ctx.lineWidth = 1.1 / z;
        ctx.beginPath();
        ctx.moveTo(r * .1, -r * 1.15);
        ctx.quadraticCurveTo(r * .38, -r * .7, r * .36, -r * .1);
        ctx.lineTo(r * .36, r * .62);
        ctx.lineTo(-r * .14, r * .62);
        ctx.lineTo(-r * .14, -r * .1);
        ctx.quadraticCurveTo(-r * .16, -r * .7, r * .1, -r * 1.15);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c94f3f'; // 头锥
        ctx.beginPath(); ctx.moveTo(r * .1, -r * 1.15); ctx.quadraticCurveTo(r * .3, -r * .82, r * .32, -r * .6); ctx.lineTo(-r * .1, -r * .6); ctx.quadraticCurveTo(-r * .08, -r * .85, r * .1, -r * 1.15); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#5f666b'; // 尾焰口
        ctx.beginPath(); ctx.rect(-r * .2, r * .62, r * .6, r * .16); ctx.fill(); ctx.stroke();
        if (game.satStock > 0) {
          ctx.fillStyle = '#9fd3df'; ctx.font = `${8.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
          ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 1.4 / z;
          ctx.strokeText(`库存卫星 ×${game.satStock}`, 0, -r * 1.4); ctx.fillText(`库存卫星 ×${game.satStock}`, 0, -r * 1.4);
        }
      }
      ctx.restore();
      const hw = 30 / z, hpRatio = clamp(structure.hp / Math.max(1, structure.maxHp || 1), 0, 1);
      if (hpRatio < .999) {
        ctx.fillStyle = 'rgba(8,12,9,.75)'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 12 / z, hw, 3 / z);
        ctx.fillStyle = '#e1c276'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 12 / z, hw * hpRatio, 3 / z);
      }
      if (z > .28) {
        const label = structure.type === 'weather_station' ? '天气预报中央局' : structure.type === 'satellite_factory' ? '卫星制造厂' : `卫星发射台 · 库存${game.satStock || 0}`;
        ctx.fillStyle = '#cfe4d6'; ctx.font = `600 ${8.4 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText(label, structure.x, structure.y + r + 16 / z);
        ctx.fillText(label, structure.x, structure.y + r + 16 / z);
      }
      return;
    }
    if (structure.type === 'light_fort' || structure.type === 'bunker' || structure.type === 'heavy_fort') {
      const zs = clamp(z, .7, 3.4);
      const r = (structure.type === 'heavy_fort' ? 17 : structure.type === 'bunker' ? 15 : 16) * (0.8 + 0.45 * zs) / z;
      ctx.save(); ctx.translate(structure.x, structure.y);
      if (structure.type === 'light_fort') {
        // 一排坑式战壕：笔直交通壕 + 等距散兵坑 + 前沿土垒 + 双层沙袋胸墙 + 铁丝网（写实风格，不带动画）
        const L = r * 1.12, th = r * .3;          // 壕沟半长 / 半宽
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        // ① 前沿挖出的土垒（被翻开的生土，带土块纹理）
        ctx.fillStyle = '#8b7851';
        ctx.strokeStyle = 'rgba(46,38,24,.9)'; ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.ellipse(0, th * 1.7, L * 1.05, th * .82, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(58,48,30,.55)'; ctx.lineWidth = .8 / z;
        for (let i = -4; i <= 4; i++) {
          const px = i * L * .24;
          ctx.beginPath(); ctx.moveTo(px - r * .07, th * 1.62); ctx.lineTo(px + r * .05, th * 1.4); ctx.stroke();
        }
        // ② 笔直的交通壕本体（深色壕沟）
        ctx.fillStyle = '#241d14';
        ctx.beginPath();
        if (ctx.roundRect) { ctx.roundRect(-L, -th, L * 2, th * 2, th * .95); ctx.fill(); }
        else { ctx.ellipse(0, 0, L, th, 0, 0, TAU); ctx.fill(); }
        // 壕沟受光内壁
        ctx.strokeStyle = '#6f5f42'; ctx.lineWidth = 2.6 / z;
        ctx.beginPath(); ctx.moveTo(-L * .95, -th * .68); ctx.lineTo(L * .95, -th * .68); ctx.stroke();
        // 壕底铺板
        ctx.strokeStyle = 'rgba(152,130,90,.5)'; ctx.lineWidth = 1 / z;
        for (let i = -5; i <= 5; i++) {
          const px = i * (L * 1.9 / 11);
          ctx.beginPath(); ctx.moveTo(px, -th * .3); ctx.lineTo(px, th * .55); ctx.stroke();
        }
        // ③ 一排等距散兵坑（坑口 / 内影 / 受光沿）
        for (const t of [-.76, -.38, 0, .38, .76]) {
          const px = t * L;
          ctx.fillStyle = '#100e0a';
          ctx.beginPath(); ctx.ellipse(px, 0, r * .19, r * .14, 0, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(228,210,168,.5)'; ctx.lineWidth = .9 / z;
          ctx.beginPath(); ctx.ellipse(px, 0, r * .19, r * .14, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
          ctx.strokeStyle = 'rgba(42,35,23,.9)'; ctx.lineWidth = 1 / z;
          ctx.beginPath(); ctx.ellipse(px, 0, r * .23, r * .17, 0, 0, TAU); ctx.stroke();
        }
        // ④ 胸墙沙袋：沿壕沟笔直两层排列
        for (let layer = 0; layer < 2; layer++) {
          const y = -th - r * .14 - layer * r * .15;
          for (let i = -3; i <= 3; i++) {
            const bx = i * L * .3 + (layer ? L * .15 : 0);
            ctx.save(); ctx.translate(bx, y); ctx.rotate((i % 2 ? .06 : -.06));
            ctx.fillStyle = layer ? '#bcab7d' : '#a8976c';
            ctx.strokeStyle = '#6e6042'; ctx.lineWidth = .9 / z;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(-r * .17, -r * .075, r * .34, r * .15, r * .07);
            else ctx.rect(-r * .17, -r * .075, r * .34, r * .15);
            ctx.fill(); ctx.stroke();
            ctx.restore();
          }
        }
        // ⑤ 前沿铁丝网（木桩 + 交叉刺线）
        ctx.strokeStyle = 'rgba(178,188,178,.5)'; ctx.lineWidth = .8 / z;
        ctx.beginPath(); ctx.moveTo(-L * 1.04, th * 2.6); ctx.lineTo(L * 1.04, th * 2.6); ctx.stroke();
        for (let i = -4; i <= 4; i++) {
          const px = i * L * .25;
          ctx.beginPath();
          ctx.moveTo(px - 3 / z, th * 2.6 - 2.5 / z); ctx.lineTo(px + 3 / z, th * 2.6 + 2.5 / z);
          ctx.moveTo(px + 3 / z, th * 2.6 - 2.5 / z); ctx.lineTo(px - 3 / z, th * 2.6 + 2.5 / z);
          ctx.stroke();
        }
        // ⑥ 坑内驻军（头盔与枪管剪影，静态）
        ctx.fillStyle = '#4d5546';
        for (const t of [-.38, .38]) {
          ctx.beginPath(); ctx.arc(t * L, -th * .1, r * .07, Math.PI, 0); ctx.fill();
          ctx.strokeStyle = '#2b3029'; ctx.lineWidth = 1.2 / z;
          ctx.beginPath(); ctx.moveTo(t * L + r * .06, -th * .16); ctx.lineTo(t * L + r * .2, -th * .42); ctx.stroke();
        }
      } else if (structure.type === 'bunker') {
        ctx.fillStyle = 'rgba(8,12,10,.6)'; ctx.beginPath(); ctx.ellipse(0, r * .55, r * 1.05, r * .42, 0, 0, TAU); ctx.fill();
        const tiers = [[1.0, .42, .38], [.78, .36, .04], [.56, .32, -.28]];
        tiers.forEach(([hw, h, yo], idx) => {
          const w = hw * r, yTop = yo * r - h * r, yBot = yo * r + h * r * .35;
          ctx.fillStyle = idx === 0 ? '#626b5d' : idx === 1 ? '#6d7767' : '#7a8473';
          ctx.strokeStyle = '#232922'; ctx.lineWidth = 1.1 / z;
          ctx.beginPath(); ctx.rect(-w, yTop, w * 2, yBot - yTop); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = 'rgba(20,24,20,.4)'; ctx.lineWidth = .7 / z;
          ctx.beginPath(); ctx.moveTo(-w * .55, yTop); ctx.lineTo(-w * .55, yBot); ctx.moveTo(w * .55, yTop); ctx.lineTo(w * .55, yBot); ctx.stroke();
          ctx.fillStyle = '#141814'; ctx.fillRect(-w * .28, (yTop + yBot) / 2 - 1.6 / z, w * .56, 3.2 / z);
          ctx.fillStyle = 'rgba(255,208,120,.8)'; ctx.fillRect(-w * .16, (yTop + yBot) / 2 - .7 / z, w * .32, 1.4 / z);
          ctx.fillStyle = '#374235'; ctx.strokeStyle = '#d9c48a'; ctx.lineWidth = 1.15 / z;
          ctx.beginPath();
          ctx.moveTo(-w * 1.32, yTop + 2.2 / z);
          ctx.quadraticCurveTo(-w * 1.05, yTop - 1.2 / z, -w * .72, yTop - 3.4 / z);
          ctx.lineTo(w * .72, yTop - 3.4 / z);
          ctx.quadraticCurveTo(w * 1.05, yTop - 1.2 / z, w * 1.32, yTop + 2.2 / z);
          ctx.quadraticCurveTo(w * .9, yTop - .4 / z, 0, yTop + .2 / z);
          ctx.quadraticCurveTo(-w * .9, yTop - .4 / z, -w * 1.32, yTop + 2.2 / z);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        });
        ctx.strokeStyle = '#d8c18a'; ctx.lineWidth = 1.4 / z;
        ctx.beginPath(); ctx.moveTo(0, -r * .6); ctx.lineTo(0, -r * .95); ctx.stroke();
        ctx.fillStyle = '#e6cf98'; ctx.beginPath(); ctx.arc(0, -r * .98, 2.2 / z, 0, TAU); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(8,12,10,.62)'; ctx.beginPath(); ctx.ellipse(0, r * .35, r * 1.08, r * .66, 0, 0, TAU); ctx.fill();
        const star = [];
        for (let i = 0; i < 16; i++) {
          const a = -Math.PI / 2 + i * Math.PI / 8;
          const rad = i % 2 === 0 ? r * 1.02 : r * .62;
          star.push([Math.cos(a) * rad, Math.sin(a) * rad]);
        }
        ctx.beginPath(); star.forEach(([sx, sy], i) => i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy)); ctx.closePath();
        ctx.fillStyle = '#575445'; ctx.fill();
        ctx.strokeStyle = '#d9b77e'; ctx.lineWidth = 1.9 / z; ctx.stroke();
        ctx.strokeStyle = 'rgba(30,30,24,.5)'; ctx.lineWidth = .8 / z;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4 + Math.PI / 8;
          ctx.moveTo(Math.cos(a) * r * .58, Math.sin(a) * r * .58); ctx.lineTo(Math.cos(a) * r * .86, Math.sin(a) * r * .86);
        }
        ctx.stroke();
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + i * Math.PI / 2;
          const tx = Math.cos(a) * r * .78, ty = Math.sin(a) * r * .78;
          ctx.fillStyle = '#6c6855'; ctx.strokeStyle = '#2a2a22'; ctx.lineWidth = 1 / z;
          ctx.beginPath(); ctx.arc(tx, ty, r * .2, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#d9b77e'; ctx.beginPath(); ctx.arc(tx, ty, r * .07, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = '#6f6b58'; ctx.strokeStyle = '#2a2a22'; ctx.lineWidth = 1.2 / z;
        ctx.beginPath(); ctx.rect(-r * .34, -r * .36, r * .68, r * .62); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#87826a';
        for (let i = -2; i <= 2; i++) ctx.fillRect(i * r * .14 - r * .045, -r * .46, r * .09, r * .12);
        ctx.fillStyle = '#1c1b16'; ctx.beginPath(); ctx.arc(0, r * .26, r * .11, Math.PI, 0); ctx.lineTo(r * .11, r * .26); ctx.lineTo(-r * .11, r * .26); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#e3d2a6'; ctx.lineWidth = 1.2 / z;
        ctx.beginPath(); ctx.moveTo(0, -r * .46); ctx.lineTo(0, -r * .98); ctx.stroke();
        ctx.fillStyle = nation.color;
        ctx.beginPath(); ctx.moveTo(0, -r * .96); ctx.lineTo(r * .42, -r * .85); ctx.lineTo(0, -r * .72); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(240,230,200,.6)'; ctx.lineWidth = .7 / z; ctx.stroke();
      }
      ctx.restore();
      const hw = 32 / z, hpRatio = clamp(structure.hp / Math.max(1, structure.maxHp || 1), 0, 1);
      if (hpRatio < .999) {
        ctx.fillStyle = 'rgba(8,12,9,.75)'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw, 3 / z);
        ctx.fillStyle = structure.type === 'heavy_fort' ? '#e0b57c' : structure.type === 'bunker' ? '#c8b98f' : '#b7c79d';
        ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw * hpRatio, 3 / z);
      }
      if (z > .3) {
        const names = { light_fort: '战壕阵地', bunker: '宝塔碉堡', heavy_fort: '重型堡垒' };
        const colors = { light_fort: '#cfdcb6', bunker: '#e8d9b0', heavy_fort: '#f0cf9a' };
        const gc = structure.garrison && structure.garrison.length ? ` · 驻军${structure.garrison.length}/${GARRISON_CAPACITY[structure.type] || 0}` : '';
        const label = names[structure.type] + gc;
        ctx.fillStyle = colors[structure.type]; ctx.font = `600 ${8.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText(label, structure.x, structure.y + r + 15 / z);
        ctx.fillText(label, structure.x, structure.y + r + 15 / z);
      }
      return;
    }
    if (structure.type === 'hangar') {
      const r = (15 * Math.min(z, 3)) / z;
      ctx.save(); ctx.translate(structure.x, structure.y);
      // 地面与滑行道标线
      ctx.fillStyle = 'rgba(10,14,12,.45)';
      ctx.beginPath(); ctx.ellipse(0, r * .8, r * 1.4, r * .32, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(214,210,190,.42)'; ctx.lineWidth = 1.4 / z; ctx.setLineDash([5 / z, 4 / z]);
      ctx.beginPath(); ctx.moveTo(-r * 1.55, r * 1.05); ctx.lineTo(r * 1.55, r * 1.05); ctx.stroke();
      ctx.setLineDash([]);
      // 拱形库体
      ctx.fillStyle = '#77808a'; ctx.strokeStyle = '#2b3138'; ctx.lineWidth = 1.3 / z;
      ctx.beginPath();
      ctx.moveTo(-r * 1.1, r * .7);
      ctx.quadraticCurveTo(-r * 1.1, -r * .78, 0, -r * .78);
      ctx.quadraticCurveTo(r * 1.1, -r * .78, r * 1.1, r * .7);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // 库体肋条
      ctx.strokeStyle = 'rgba(40,46,52,.55)'; ctx.lineWidth = .8 / z;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * r * .42, r * .68);
        ctx.quadraticCurveTo(i * r * .47, -r * .5, i * r * .4, -r * .74);
        ctx.stroke();
      }
      // 敞开库门（内部阴影）
      ctx.fillStyle = '#14181c'; ctx.strokeStyle = '#232830'; ctx.lineWidth = 1 / z;
      ctx.beginPath();
      ctx.moveTo(-r * .72, r * .68);
      ctx.quadraticCurveTo(-r * .72, -r * .32, 0, -r * .32);
      ctx.quadraticCurveTo(r * .72, -r * .32, r * .72, r * .68);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // 库内停放的飞机剪影（机头朝外）
      ctx.fillStyle = '#9fb0bd';
      ctx.beginPath();
      ctx.moveTo(0, r * .58);
      ctx.lineTo(-r * .1, r * .2); ctx.lineTo(-r * .5, r * .34); ctx.lineTo(-r * .48, r * .46); ctx.lineTo(-r * .1, r * .4);
      ctx.lineTo(-r * .07, r * .1); ctx.lineTo(r * .07, r * .1); ctx.lineTo(r * .1, r * .4);
      ctx.lineTo(r * .48, r * .46); ctx.lineTo(r * .5, r * .34); ctx.lineTo(r * .1, r * .2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(120,160,186,.9)';
      ctx.beginPath(); ctx.ellipse(0, r * .24, r * .06, r * .1, 0, 0, TAU); ctx.fill();
      ctx.restore();
      const hw = 30 / z, hpRatio = clamp(structure.hp / Math.max(1, structure.maxHp || 1), 0, 1);
      if (hpRatio < .999) {
        ctx.fillStyle = 'rgba(8,12,9,.75)'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw, 3 / z);
        ctx.fillStyle = '#b9c794'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 10 / z, hw * hpRatio, 3 / z);
      }
      if (z > .3) {
        ctx.fillStyle = '#cfe0ea'; ctx.font = `600 ${8.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText('飞机机库 · 掩体保护', structure.x, structure.y + r + 16 / z);
        ctx.fillText('飞机机库 · 掩体保护', structure.x, structure.y + r + 16 / z);
      }
      return;
    }
    if (structure.type === 'apron' || structure.type === 'helipad') {
      const r = (structure.type === 'helipad' ? 15 : 17) * Math.min(z, 3) / z;
      ctx.save(); ctx.translate(structure.x, structure.y);
      if (structure.type === 'apron') {
        // 水泥停机坪 + 黄色机位标志线
        ctx.fillStyle = '#4b5155'; ctx.strokeStyle = '#23282b'; ctx.lineWidth = 1.4 / z;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-r * 1.5, -r * .9, r * 3, r * 1.8, r * .16);
        else ctx.rect(-r * 1.5, -r * .9, r * 3, r * 1.8);
        ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(238,208,96,.85)'; ctx.lineWidth = 1.4 / z;
        ctx.strokeRect(-r * 1.36, -r * .76, r * 2.72, r * 1.52);
        ctx.setLineDash([r * .18, r * .14]);
        ctx.beginPath(); ctx.moveTo(-r * 1.5, 0); ctx.lineTo(r * 1.5, 0); ctx.stroke();
        ctx.setLineDash([]);
        // 两架露天停放的战斗机（机头朝外）
        for (const side of [-1, 1]) {
          ctx.save(); ctx.translate(side * r * .72, -r * .1); ctx.rotate(side * .12);
          ctx.fillStyle = '#9fb0bd'; ctx.strokeStyle = '#39424a'; ctx.lineWidth = .9 / z;
          ctx.beginPath();
          ctx.moveTo(0, -r * .6); ctx.lineTo(-r * .1, -r * .16); ctx.lineTo(-r * .46, r * .08);
          ctx.lineTo(-r * .44, r * .22); ctx.lineTo(-r * .1, r * .08); ctx.lineTo(-r * .07, r * .5);
          ctx.lineTo(r * .07, r * .5); ctx.lineTo(r * .1, r * .08); ctx.lineTo(r * .44, r * .22);
          ctx.lineTo(r * .46, r * .08); ctx.lineTo(r * .1, -r * .16);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = 'rgba(120,160,186,.9)';
          ctx.beginPath(); ctx.ellipse(0, -r * .22, r * .06, r * .1, 0, 0, TAU); ctx.fill();
          ctx.restore();
        }
        // 一架悬停中的无人机（旋翼转动 + 上下浮动）
        ctx.save();
        ctx.translate(r * .1, -r * 1.05 + Math.sin(game.time * 1.7) * r * .07);
        ctx.fillStyle = 'rgba(10,14,12,.4)';
        ctx.beginPath(); ctx.ellipse(0, r * .9, r * .3, r * .1, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#707a82'; ctx.strokeStyle = '#2c3238'; ctx.lineWidth = .9 / z;
        ctx.beginPath(); ctx.ellipse(0, 0, r * .26, r * .13, 0, 0, TAU); ctx.fill(); ctx.stroke();
        for (const s of [-1, 1]) {
          ctx.strokeStyle = '#2c3238'; ctx.lineWidth = .9 / z;
          ctx.beginPath(); ctx.moveTo(s * r * .1, 0); ctx.lineTo(s * r * .44, -r * .1); ctx.stroke();
          ctx.strokeStyle = 'rgba(226,232,236,.55)'; ctx.lineWidth = 1.6 / z;
          ctx.beginPath(); ctx.ellipse(s * r * .44, -r * .1, r * .24, r * .05, game.time * 24 + s, 0, TAU); ctx.stroke();
        }
        ctx.fillStyle = '#9fd3df'; ctx.beginPath(); ctx.arc(r * .18, r * .02, r * .05, 0, TAU); ctx.fill();
        ctx.restore();
      } else {
        // 圆形直升机停机坪 + H 标志 + 直升机（主旋翼旋转）
        ctx.fillStyle = 'rgba(8,12,10,.55)'; ctx.beginPath(); ctx.ellipse(0, r * .34, r * 1.18, r * .5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#4e5458'; ctx.strokeStyle = '#22272a'; ctx.lineWidth = 1.5 / z;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(238,208,96,.9)'; ctx.lineWidth = 1.6 / z;
        ctx.beginPath(); ctx.arc(0, 0, r * .8, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(244,240,224,.92)'; ctx.lineWidth = r * .16; ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(-r * .3, -r * .34); ctx.lineTo(-r * .3, r * .34);
        ctx.moveTo(r * .3, -r * .34); ctx.lineTo(r * .3, r * .34);
        ctx.moveTo(-r * .3, 0); ctx.lineTo(r * .3, 0);
        ctx.stroke();
        ctx.lineCap = 'round';
        ctx.save(); ctx.translate(0, -r * .04);
        ctx.fillStyle = '#5f6b5f'; ctx.strokeStyle = '#20261f'; ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.ellipse(0, 0, r * .4, r * .24, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#9fd3df'; ctx.beginPath(); ctx.ellipse(r * .2, -r * .04, r * .14, r * .12, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#5f6b5f'; ctx.lineWidth = r * .1;
        ctx.beginPath(); ctx.moveTo(-r * .3, 0); ctx.lineTo(-r * .8, r * .06); ctx.stroke();
        ctx.strokeStyle = '#20261f'; ctx.lineWidth = .9 / z;
        ctx.beginPath(); ctx.moveTo(-r * .8, -r * .12); ctx.lineTo(-r * .8, r * .2); ctx.stroke();
        ctx.strokeStyle = '#cfd6c9'; ctx.lineWidth = 1.4 / z;
        ctx.beginPath(); ctx.moveTo(-r * .26, r * .26); ctx.lineTo(r * .3, r * .26); ctx.stroke();
        ctx.strokeStyle = 'rgba(228,234,238,.5)'; ctx.lineWidth = 2 / z;
        ctx.beginPath(); ctx.ellipse(0, -r * .2, r * .8, r * .14, game.time * 9, 0, TAU); ctx.stroke();
        ctx.strokeStyle = '#39424a'; ctx.lineWidth = 1.4 / z;
        ctx.beginPath(); ctx.moveTo(-r * .05, -r * .16); ctx.lineTo(-r * .05, -r * .3); ctx.lineTo(r * .05, -r * .3); ctx.lineTo(r * .05, -r * .16); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      const hw = 30 / z, hpRatio = clamp(structure.hp / Math.max(1, structure.maxHp || 1), 0, 1);
      if (hpRatio < .999) {
        ctx.fillStyle = 'rgba(8,12,9,.75)'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 14 / z, hw, 3 / z);
        ctx.fillStyle = '#b9c794'; ctx.fillRect(structure.x - hw / 2, structure.y - r - 14 / z, hw * hpRatio, 3 / z);
      }
      if (z > .3) {
        const label = structure.type === 'apron' ? '飞机停机坪 · 露天' : '直升机停机坪 · H';
        ctx.fillStyle = '#cfe0ea'; ctx.font = `600 ${8.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText(label, structure.x, structure.y + r + 18 / z);
        ctx.fillText(label, structure.x, structure.y + r + 18 / z);
      }
      return;
    }
    const r = (structure.type === 'capital' ? 14 : structure.type === 'research' ? 12 : structure.type === 'heavy_fort' ? 12 : 10) * Math.min(z, 3) / z;
    const accent = structure.type === 'research' ? '#8fd0c4' : structure.type === 'heavy_fort' ? '#e0b57c' : structure.type === 'light_fort' ? '#b7c79d' : structure.type === 'capital' ? '#e2c37f' : '#c5ceba';
    ctx.fillStyle = 'rgba(10,16,13,.86)';
    ctx.strokeStyle = structure.type === 'research' ? accent : nation.color;
    ctx.lineWidth = (structure.type === 'heavy_fort' ? 2.2 : 1.5) / z;
    ctx.beginPath();
    if (structure.type === 'capital') {
      const cr = r * .6; // 五星徽章缩小，避免遮挡城市
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, radius = i % 2 ? cr * .45 : cr;
        const x = structure.x + Math.cos(a) * radius, y = structure.y + Math.sin(a) * radius;
        if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else if (structure.type === 'research') {
      ctx.moveTo(structure.x, structure.y - r); ctx.lineTo(structure.x + r, structure.y);
      ctx.lineTo(structure.x, structure.y + r); ctx.lineTo(structure.x - r, structure.y); ctx.closePath();
    } else if (structure.type === 'light_fort') {
      ctx.moveTo(structure.x, structure.y - r); ctx.lineTo(structure.x + r, structure.y + r * .7); ctx.lineTo(structure.x - r, structure.y + r * .7); ctx.closePath();
    } else if (structure.type === 'heavy_fort') {
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const x = structure.x + Math.cos(a) * r, y = structure.y + Math.sin(a) * r;
        if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else ctx.rect(structure.x - r, structure.y - r, r * 2, r * 2);
    ctx.fill(); ctx.stroke();
    if (structure.type === 'heavy_fort') {
      ctx.strokeStyle = 'rgba(224,181,124,.55)'; ctx.lineWidth = 1 / z;
      ctx.beginPath(); ctx.arc(structure.x, structure.y, r * .62, 0, TAU); ctx.stroke();
    }
    if (structure.type === 'research') {
      ctx.strokeStyle = 'rgba(143,208,196,.45)'; ctx.lineWidth = 1 / z;
      ctx.beginPath(); ctx.arc(structure.x, structure.y, r * 1.55, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = accent;
    ctx.font = `${(structure.type === 'capital' ? 12 : 10) / z}px "Noto Sans SC"`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(definition ? definition.icon : '■', structure.x, structure.y + .5 / z);
    ctx.textBaseline = 'alphabetic';
    if (z > .3 && structure.type !== 'capital') {
      ctx.fillStyle = structure.type === 'research' ? '#a9ddd2' : 'rgba(226,228,208,.85)';
      ctx.font = `600 ${8.5 / z}px "Noto Sans SC"`;
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
      ctx.strokeText(definition ? definition.name : structure.type, structure.x, structure.y + 23 / z);
      ctx.fillText(definition ? definition.name : structure.type, structure.x, structure.y + 23 / z);
    }
  }

  function drawUnit(ctx, unit, z) {
    const nation = getNation(unit.nationId);
    if (!nation) return;
    const r = unitRadius(unit), selected = game.selected.has(unit.id);
    if (selected) {
      ctx.save();
      ctx.strokeStyle = 'rgba(240,210,140,.24)';
      ctx.lineWidth = 1 / z;
      ctx.setLineDash([6 / z, 6 / z]);
      ctx.beginPath(); ctx.arc(unit.x, unit.y, unit.vision || 140, 0, TAU); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#f0d28c'; ctx.lineWidth = 1.8 / z;
      ctx.beginPath(); ctx.arc(unit.x, unit.y, r + 5 / z, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,210,140,.35)';
      ctx.beginPath(); ctx.arc(unit.x, unit.y, r + 9 / z, 0, TAU); ctx.stroke();
    }
    // 主界面自选军队徽记（盾/圆/菱，仅玩家部队）
    const mark = (unit.nationId === playerNation().id && !vehicleKind(unit)) ? (menu.unitMark || 'std') : 'std';
    if (mark !== 'std') {
      ctx.save();
      ctx.strokeStyle = 'rgba(245,236,208,.92)'; ctx.lineWidth = 1.3 / z;
      ctx.beginPath();
      if (mark === 'round') ctx.arc(unit.x, unit.y, r + 3.4 / z, 0, TAU);
      else if (mark === 'shield') {
        ctx.moveTo(unit.x - r - 2 / z, unit.y - r * .7);
        ctx.lineTo(unit.x + r + 2 / z, unit.y - r * .7);
        ctx.lineTo(unit.x + r * .8, unit.y + r * .75);
        ctx.quadraticCurveTo(unit.x, unit.y + r * 1.35, unit.x - r * .8, unit.y + r * .75);
        ctx.closePath();
      } else {
        ctx.moveTo(unit.x, unit.y - r - 3.4 / z);
        ctx.lineTo(unit.x + r + 3.4 / z, unit.y);
        ctx.lineTo(unit.x, unit.y + r + 3.4 / z);
        ctx.lineTo(unit.x - r - 3.4 / z, unit.y);
        ctx.closePath();
      }
      ctx.stroke();
      ctx.restore();
    }
    const baseColor = (unit.nationId === playerNation().id && menu.unitTint) ? menu.unitTint : nation.color;
    const vkind = vehicleKind(unit);
    if (vkind) {
      // 机械装备：不画圆形底球，按真实俯视外形绘制（坦克 / 火炮 / 装甲车 / 补给车 / 军舰 / 飞机 / 直升机 / 无人机）
      ctx.fillStyle = 'rgba(4,8,6,.5)';
      ctx.beginPath(); ctx.ellipse(unit.x + 2.5 / z, unit.y + 4.2 / z, r * 1.0, r * .8, 0, 0, TAU); ctx.fill();
      if (unit.resting) {
        ctx.strokeStyle = 'rgba(230,214,160,.85)'; ctx.lineWidth = 1.2 / z;
        ctx.setLineDash([3 / z, 3 / z]);
        ctx.beginPath(); ctx.arc(unit.x, unit.y, r + 3 / z, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.save();
      ctx.translate(unit.x, unit.y);
      drawVehicleSprite(ctx, unit, r, z, vkind, baseColor);
      ctx.restore();
    } else {
      // 军队（步兵 / 骑兵 / 游击队等）：保留圆形徽记
      ctx.fillStyle = 'rgba(4,8,6,.55)';
      ctx.beginPath(); ctx.ellipse(unit.x + 2.5 / z, unit.y + 4 / z, r * 1.02, r * .9, 0, 0, TAU); ctx.fill();
      const ring = unit.combatBonus > 0 ? '#f2d28a' : 'rgba(16,26,19,.95)';
      ctx.strokeStyle = ring; ctx.lineWidth = (unit.combatBonus > 0 ? 3 : 2.2) / z;
      ctx.beginPath(); ctx.arc(unit.x, unit.y, r + 1.2 / z, 0, TAU); ctx.stroke();
      const grad = ctx.createRadialGradient(unit.x - r * .35, unit.y - r * .4, r * .12, unit.x, unit.y, r * 1.05);
      grad.addColorStop(0, shadeColor(baseColor, 58));
      grad.addColorStop(.55, baseColor);
      grad.addColorStop(1, shadeColor(baseColor, -48));
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(unit.x, unit.y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(10,16,12,.55)'; ctx.lineWidth = 1.2 / z;
      ctx.beginPath(); ctx.arc(unit.x, unit.y, r * .82, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.32)'; ctx.lineWidth = 1.5 / z;
      ctx.beginPath(); ctx.arc(unit.x, unit.y, r * .68, Math.PI * 1.08, Math.PI * 1.62); ctx.stroke();
      if (unit.resting) {
        ctx.strokeStyle = 'rgba(230,214,160,.85)'; ctx.lineWidth = 1.2 / z;
        ctx.setLineDash([3 / z, 3 / z]);
        ctx.beginPath(); ctx.arc(unit.x, unit.y, r + 3 / z, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.save();
      ctx.translate(unit.x, unit.y);
      ctx.translate(1.2 / z, 1.6 / z);
      ctx.strokeStyle = 'rgba(5,9,6,.7)'; ctx.fillStyle = 'rgba(5,9,6,.7)';
      ctx.lineWidth = 2.4 / z; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      drawLandIcon(ctx, r, unit);
      ctx.translate(-1.2 / z, -1.6 / z);
      ctx.strokeStyle = '#fbf8ea'; ctx.fillStyle = '#fbf8ea';
      ctx.lineWidth = 2 / z; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      drawLandIcon(ctx, r, unit);
      ctx.restore();
    }
    if (z > .22) {
      ctx.font = `700 ${8.5 / z}px Rajdhani`;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0b100c'; ctx.lineWidth = 1.6 / z;
      ctx.strokeText(format(unit.manpower), unit.x, unit.y + r + 11 / z);
      ctx.fillStyle = 'rgba(244,241,219,.95)';
      ctx.fillText(format(unit.manpower), unit.x, unit.y + r + 11 / z);
    }
    if (z > .5) {
      ctx.font = `600 ${7 / z}px "Noto Sans SC"`;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0b100c'; ctx.lineWidth = 1.5 / z;
      ctx.strokeText(`战力 ${format(unitCombatPower(unit))}`, unit.x, unit.y + r + 20 / z);
      ctx.fillStyle = '#f0d28c';
      ctx.fillText(`战力 ${format(unitCombatPower(unit))}`, unit.x, unit.y + r + 20 / z);
    }
    if (unit.fatigue > 35 || unit.manpower < unit.maxManpower * .7) {
      const width = r * 1.6, y = unit.y - r - 7 / z;
      ctx.fillStyle = 'rgba(8,12,9,.7)'; ctx.fillRect(unit.x - width / 2, y, width, 3 / z);
      ctx.fillStyle = unit.fatigue > 65 ? '#cc7d65' : '#b9c794';
      ctx.fillRect(unit.x - width / 2, y, width * clamp(unit.manpower / unit.maxManpower, 0, 1), 3 / z);
    }
    if (unit.maxFuel) {
      const width = r * 1.6, y = unit.y - r - (unit.fatigue > 35 ? 11 : 7) / z;
      ctx.fillStyle = 'rgba(8,12,9,.7)'; ctx.fillRect(unit.x - width / 2, y, width, 2.4 / z);
      ctx.fillStyle = unit.fuel <= 0 ? '#d16858' : unit.fuel < unit.maxFuel * .25 ? '#d9a45c' : '#d8c583';
      ctx.fillRect(unit.x - width / 2, y, width * clamp(unit.fuel / unit.maxFuel, 0, 1), 2.4 / z);
      if (unit.fuel <= 0 && z > .3) {
        ctx.fillStyle = '#e69a8c'; ctx.font = `600 ${7.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
        ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5 / z;
        ctx.strokeText('缺油', unit.x, unit.y + r + 29 / z);
        ctx.fillText('缺油', unit.x, unit.y + r + 29 / z);
      }
    }
    if (unit.cargo && unit.cargo.length) {
      ctx.fillStyle = '#e2c37f';
      ctx.beginPath(); ctx.arc(unit.x - r * .85, unit.y - r * .85, 6 / z, 0, TAU); ctx.fill();
      ctx.fillStyle = '#182019'; ctx.font = `700 ${8 / z}px Rajdhani`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(unit.cargo.length), unit.x - r * .85, unit.y - r * .85 + .5 / z);
      ctx.textBaseline = 'alphabetic';
    }
    if (unit.combatBonus > 0) {
      ctx.fillStyle = '#f2d28a'; ctx.font = `${10 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.6 / z;
      ctx.strokeText('★', unit.x + r * .82, unit.y - r * .82);
      ctx.fillText('★', unit.x + r * .82, unit.y - r * .82);
    }
    if (unit.garrisoned) {
      ctx.font = `700 ${7.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(8,14,10,.9)'; ctx.lineWidth = 1.6 / z;
      ctx.strokeText('驻', unit.x, unit.y - r - 7 / z);
      ctx.fillStyle = '#a8d8b0';
      ctx.fillText('驻', unit.x, unit.y - r - 7 / z);
    } else if (unit.peacekeeper || unit.escort) {
      // 和平部队/警卫标记（含反击状态提示）
      const countering = unit.counterNation && game.time < (unit.counterUntil || 0);
      const mark = unit.peacekeeper ? '和' : '警';
      ctx.font = `700 ${7.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(8,14,10,.9)'; ctx.lineWidth = 1.6 / z;
      ctx.strokeText(mark, unit.x, unit.y - r - 7 / z);
      ctx.fillStyle = countering ? '#f2a57c' : '#9fd0e8';
      ctx.fillText(mark, unit.x, unit.y - r - 7 / z);
    }
    if (unit.generalId) {
      ctx.fillStyle = '#e2c37f'; ctx.font = `${10 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
      ctx.fillText('✦', unit.x - r * .82, unit.y - r * .82);
    }
  }

  // 机械装备识别：返回外形类型（空字符串 = 军队，保留圆形徽记）
  function vehicleKind(unit) {
    const label = `${unit.name || ''}${unit.category || ''}`;
    if (unit.domain === 'air') return /直升机/.test(label) ? 'heli' : /无人机/.test(label) ? 'drone' : 'plane';
    if (unit.domain === 'sea') return 'ship';
    if (unit.supply) return 'supply';
    if (/坦克/.test(label)) return 'tank';
    if (/火炮|榴弹|火箭炮|防空/.test(label)) return 'artillery';
    if (/装甲|战车|输送车/.test(label)) return 'apc';
    return '';
  }
  function pathRR(ctx, x, y, w, h, rad) {
    const rr = Math.min(rad, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }
  // 俯视机械装备造型（朝向：机头/炮口朝 -y）
  function drawVehicleSprite(ctx, unit, r, z, kind, baseColor) {
    const outline = 'rgba(9,13,10,.92)';
    const dark = shadeColor(baseColor, -78), mid = shadeColor(baseColor, -16), light = shadeColor(baseColor, 44);
    const hi = 'rgba(255,255,255,.3)';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (unit.domain === 'air') {
      if (unit.renderHeading === undefined) unit.renderHeading = unit.heading || 0;
      let dh = (unit.heading || 0) - unit.renderHeading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      unit.renderHeading += dh * .1;
      ctx.rotate(unit.renderHeading);
    }
    ctx.strokeStyle = outline; ctx.lineWidth = 1.6 / z;
    if (kind === 'tank') {
      // 履带（含履带板）
      ctx.fillStyle = '#20251f';
      for (const sx of [-1, 1]) {
        pathRR(ctx, sx * r * .58 - r * .24, -r * .98, r * .48, r * 1.96, r * .2);
        ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(126,131,116,.55)'; ctx.lineWidth = 1 / z;
        for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(sx * r * .58 - r * .19, i * r * .26); ctx.lineTo(sx * r * .58 + r * .19, i * r * .26); ctx.stroke(); }
        ctx.strokeStyle = outline; ctx.lineWidth = 1.6 / z;
      }
      // 车体（前部斜切）
      ctx.fillStyle = mid;
      ctx.beginPath();
      ctx.moveTo(-r * .48, -r * .84); ctx.lineTo(r * .48, -r * .84);
      ctx.lineTo(r * .56, r * .62); ctx.lineTo(r * .4, r * .96);
      ctx.lineTo(-r * .4, r * .96); ctx.lineTo(-r * .56, r * .62);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(-r * .44, r * .5, r * .88, r * .3);
      ctx.fillStyle = light;
      ctx.beginPath(); ctx.ellipse(-r * .22, -r * .52, r * .2, r * .11, 0, 0, TAU); ctx.fill();
      // 炮塔
      ctx.beginPath();
      ctx.moveTo(-r * .3, -r * .32); ctx.lineTo(-r * .16, -r * .5); ctx.lineTo(r * .16, -r * .5);
      ctx.lineTo(r * .3, -r * .32); ctx.lineTo(r * .28, r * .18); ctx.lineTo(r * .12, r * .32);
      ctx.lineTo(-r * .12, r * .32); ctx.lineTo(-r * .28, r * .18);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // 炮管 + 炮口制退器
      ctx.fillStyle = dark;
      ctx.fillRect(-r * .085, -r * 1.98, r * .17, r * 1.5); ctx.strokeRect(-r * .085, -r * 1.98, r * .17, r * 1.5);
      ctx.fillStyle = mid;
      ctx.fillRect(-r * .14, -r * 2.08, r * .28, r * .2); ctx.strokeRect(-r * .14, -r * 2.08, r * .28, r * .2);
      // 舱盖、天线、侧裙高光
      ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(r * .15, r * .06, r * .11, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(20,24,18,.9)'; ctx.lineWidth = 1.3 / z;
      ctx.beginPath(); ctx.moveTo(-r * .22, -r * .42); ctx.lineTo(-r * .34, -r * 1.34); ctx.stroke();
      ctx.strokeStyle = hi; ctx.lineWidth = 1.2 / z;
      ctx.beginPath(); ctx.moveTo(-r * .4, -r * .66); ctx.lineTo(-r * .4, r * .42); ctx.stroke();
    } else if (kind === 'artillery') {
      const towed = /牵引/.test(unit.category || '');
      if (towed) {
        ctx.fillStyle = dark;
        for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * r * .52, r * .1, r * .2, r * .28, 0, 0, TAU); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = mid;
        ctx.beginPath(); ctx.moveTo(-r * .3, -r * .2); ctx.lineTo(r * .3, -r * .2); ctx.lineTo(r * .46, r * .8); ctx.lineTo(-r * .46, r * .8); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = '#20251f';
        for (const sx of [-1, 1]) { pathRR(ctx, sx * r * .58 - r * .23, -r * .9, r * .46, r * 1.8, r * .2); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = mid;
        ctx.beginPath(); ctx.moveTo(-r * .5, -r * .78); ctx.lineTo(r * .5, -r * .78); ctx.lineTo(r * .56, r * .78); ctx.lineTo(-r * .56, r * .78); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = dark;
        ctx.beginPath(); ctx.arc(-r * .46, r * .42, r * .1, 0, TAU); ctx.arc(r * .46, r * .42, r * .1, 0, TAU); ctx.fill();
      }
      // 炮座 + 长身管（微仰角）
      ctx.save(); ctx.rotate(-.16);
      ctx.fillStyle = light; ctx.beginPath(); ctx.arc(0, r * .06, r * .34, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = dark; ctx.fillRect(-r * .075, -r * 2.42, r * .15, r * 2.3); ctx.strokeRect(-r * .075, -r * 2.42, r * .15, r * 2.3);
      ctx.fillStyle = mid; ctx.fillRect(-r * .13, -r * 2.62, r * .26, r * .26); ctx.strokeRect(-r * .13, -r * 2.62, r * .26, r * .26);
      ctx.fillRect(-r * .12, -r * .5, r * .24, r * .5); ctx.strokeRect(-r * .12, -r * .5, r * .24, r * .5);
      ctx.restore();
    } else if (kind === 'apc') {
      // 轮式装甲车：六轮 + 斜甲车体 + 小炮塔
      ctx.fillStyle = '#1e221d';
      for (const sx of [-1, 1]) for (const wy of [-.62, 0, .62]) {
        ctx.beginPath(); ctx.ellipse(sx * r * .66, wy * r, r * .18, r * .25, 0, 0, TAU); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = mid;
      ctx.beginPath();
      ctx.moveTo(-r * .38, -r * .98); ctx.lineTo(r * .38, -r * .98);
      ctx.lineTo(r * .6, -r * .46); ctx.lineTo(r * .6, r * .7); ctx.lineTo(r * .42, r * 1.0);
      ctx.lineTo(-r * .42, r * 1.0); ctx.lineTo(-r * .6, r * .7); ctx.lineTo(-r * .6, -r * .46);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(-r * .38, r * .52, r * .76, r * .34);
      ctx.fillStyle = light; ctx.beginPath(); ctx.arc(0, r * .04, r * .24, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = dark; ctx.fillRect(-r * .06, -r * 1.3, r * .12, r * .9); ctx.strokeRect(-r * .06, -r * 1.3, r * .12, r * .9);
      ctx.strokeStyle = hi; ctx.lineWidth = 1.1 / z;
      ctx.beginPath(); ctx.moveTo(-r * .44, -r * .4); ctx.lineTo(-r * .44, r * .5); ctx.stroke();
    } else if (kind === 'supply') {
      // 军用卡车：篷布货厢 + 驾驶室 + 车轮
      ctx.fillStyle = '#1e221d';
      for (const sx of [-1, 1]) for (const wy of [-.56, .5]) {
        ctx.beginPath(); ctx.ellipse(sx * r * .58, wy * r, r * .17, r * .23, 0, 0, TAU); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = mid; pathRR(ctx, -r * .48, -r * .96, r * .96, r * .78, r * .12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = light; pathRR(ctx, -r * .46, r * .02, r * .92, r * .78, r * .16); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(120,170,186,.75)'; ctx.fillRect(-r * .32, r * .12, r * .64, r * .22);
      ctx.strokeStyle = 'rgba(30,34,26,.6)'; ctx.lineWidth = 1.1 / z;
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-r * .44, -r * .96 + i * r * .19); ctx.lineTo(r * .44, -r * .96 + i * r * .19); ctx.stroke(); }
    } else if (kind === 'ship') {
      // 军舰：舰艏尖、舰艉平，舰桥 + 烟囱 + 主炮 + 桅杆
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.42);
      ctx.quadraticCurveTo(r * .34, -r * .72, r * .32, r * .1);
      ctx.lineTo(r * .28, r * 1.1); ctx.lineTo(-r * .28, r * 1.1);
      ctx.lineTo(-r * .34, r * .05); ctx.quadraticCurveTo(-r * .34, -r * .72, 0, -r * 1.42);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = mid;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.05); ctx.quadraticCurveTo(r * .22, -r * .58, r * .2, r * .5);
      ctx.lineTo(-r * .2, r * .5); ctx.quadraticCurveTo(-r * .22, -r * .58, 0, -r * 1.05);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(240,236,214,.35)'; ctx.lineWidth = 1.1 / z;
      ctx.beginPath(); ctx.moveTo(0, -r * 1.05); ctx.lineTo(0, r * 1.02); ctx.stroke();
      ctx.strokeStyle = outline; ctx.lineWidth = 1.5 / z;
      ctx.fillStyle = light; pathRR(ctx, -r * .18, r * .02, r * .36, r * .5, r * .08); ctx.fill(); ctx.stroke();
      ctx.fillStyle = dark; pathRR(ctx, -r * .1, r * .58, r * .2, r * .3, r * .07); ctx.fill(); ctx.stroke();
      ctx.fillStyle = light; ctx.beginPath(); ctx.arc(0, -r * .62, r * .15, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = dark; ctx.fillRect(-r * .045, -r * 1.18, r * .09, r * .46); ctx.strokeRect(-r * .045, -r * 1.18, r * .09, r * .46);
      ctx.beginPath(); ctx.moveTo(0, -r * .1); ctx.lineTo(0, r * .5); ctx.moveTo(-r * .14, r * .1); ctx.lineTo(r * .14, r * .1); ctx.stroke();
    } else if (kind === 'heli') {
      // 直升机：机身 + 尾梁 + 旋转主旋翼 + 起落橇
      ctx.fillStyle = mid; ctx.beginPath(); ctx.ellipse(0, -r * .1, r * .3, r * .62, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * .13, r * .44); ctx.lineTo(r * .13, r * .44); ctx.lineTo(r * .05, r * 1.18); ctx.lineTo(-r * .05, r * 1.18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-r * .32, r * 1.08); ctx.lineTo(r * .32, r * 1.08); ctx.lineTo(0, r * 1.26); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(120,170,190,.85)'; ctx.beginPath(); ctx.ellipse(0, -r * .52, r * .19, r * .22, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.rotate(game.time * 22);
      ctx.strokeStyle = 'rgba(232,236,222,.68)'; ctx.lineWidth = 2 / z;
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -r * .2); ctx.lineTo(0, -r * 1.55); ctx.stroke(); }
      ctx.restore();
      ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(0, 0, r * .12, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(232,236,222,.6)'; ctx.lineWidth = 1.4 / z;
      ctx.beginPath(); ctx.arc(r * .18, r * 1.16, r * .16, 0, TAU); ctx.stroke();
      ctx.strokeStyle = outline; ctx.lineWidth = 1.4 / z;
      ctx.beginPath(); ctx.moveTo(-r * .32, r * .1); ctx.lineTo(-r * .32, r * .62); ctx.lineTo(r * .32, r * .62); ctx.lineTo(r * .32, r * .1); ctx.stroke();
    } else if (kind === 'drone') {
      // 察打一体无人机：长直翼 + 细机身 + V 尾 + 光电球
      ctx.fillStyle = mid;
      ctx.beginPath(); ctx.moveTo(0, -r * 1.3); ctx.lineTo(r * .1, -r * .4); ctx.lineTo(r * .1, r * .8); ctx.lineTo(-r * .1, r * .8); ctx.lineTo(-r * .1, -r * .4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = light;
      ctx.beginPath(); ctx.moveTo(-r * 1.5, -r * .05); ctx.lineTo(-r * 1.42, r * .2); ctx.lineTo(r * 1.42, r * .2); ctx.lineTo(r * 1.5, -r * .05); ctx.lineTo(r * .12, -r * .28); ctx.lineTo(-r * .12, -r * .28); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = mid;
      ctx.beginPath(); ctx.moveTo(-r * .1, r * .74); ctx.lineTo(-r * .54, r * 1.14); ctx.lineTo(-r * .46, r * 1.3); ctx.lineTo(0, r * 1.0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r * .1, r * .74); ctx.lineTo(r * .54, r * 1.14); ctx.lineTo(r * .46, r * 1.3); ctx.lineTo(0, r * 1.0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1c2224'; ctx.beginPath(); ctx.arc(0, -r * .62, r * .16, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(140,200,220,.8)'; ctx.beginPath(); ctx.arc(0, -r * .62, r * .07, 0, TAU); ctx.fill();
    } else if (kind === 'plane') {
      // 战机：队伍色涂装，深色放大剪影描边 + 实体机身
      ctx.save(); ctx.scale(1.13, 1.13); ctx.fillStyle = '#0c120e'; drawAirIcon(ctx, r, unit); ctx.restore();
      ctx.fillStyle = baseColor; drawAirIcon(ctx, r, unit);
      ctx.strokeStyle = 'rgba(255,255,255,.32)'; ctx.lineWidth = 1.1 / z;
      ctx.beginPath(); ctx.moveTo(0, -r * 1.0); ctx.lineTo(0, r * .55); ctx.stroke();
    }
  }

  function drawLandIcon(ctx, r, unit) {
    if (unit.supply) {
      ctx.strokeRect(-r * .52, -r * .35, r * 1.04, r * .75);
      ctx.beginPath(); ctx.moveTo(-r * .52, -r * .05); ctx.lineTo(r * .52, -r * .05); ctx.moveTo(0, -r * .35); ctx.lineTo(0, r * .4); ctx.stroke();
      return;
    }
    if (unit.armor) {
      ctx.strokeRect(-r * .5, -r * .24, r * .82, r * .52);
      ctx.beginPath(); ctx.moveTo(-r * .62, r * .39); ctx.lineTo(r * .48, r * .39); ctx.moveTo(r * .05, -r * .25); ctx.lineTo(r * .72, -r * .48); ctx.moveTo(-r * .15, -r * .24); ctx.lineTo(-r * .15, -r * .5); ctx.lineTo(r * .22, -r * .5); ctx.lineTo(r * .22, -r * .24); ctx.stroke();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(-r * .55, r * .38); ctx.lineTo(0, -r * .5); ctx.lineTo(r * .55, r * .38);
    ctx.moveTo(-r * .34, r * .4); ctx.lineTo(0, -r * .08); ctx.lineTo(r * .34, r * .4);
    ctx.stroke();
    if (unit.guerrilla) { ctx.beginPath(); ctx.moveTo(-r * .5, -r * .5); ctx.lineTo(r * .5, r * .5); ctx.stroke(); }
  }
  function drawSeaIcon(ctx, r) {
    ctx.beginPath();
    ctx.moveTo(-r * .68, r * .12); ctx.lineTo(r * .7, r * .12); ctx.lineTo(r * .4, r * .52); ctx.lineTo(-r * .45, r * .52); ctx.closePath(); ctx.stroke();
    ctx.strokeRect(-r * .25, -r * .28, r * .5, r * .38);
    ctx.beginPath(); ctx.moveTo(0, -r * .28); ctx.lineTo(0, -r * .65); ctx.lineTo(r * .36, -r * .42); ctx.stroke();
  }
  function drawAirIcon(ctx, r, unit) {
    // 写实俯视战机：尖头机身 + 后掠主翼 + 平尾；轰炸机宽体四发
    const bomber = unit && /轰炸/.test(unit.category || '');
    ctx.beginPath();
    if (bomber) {
      ctx.moveTo(0, -r * 1.05);
      ctx.quadraticCurveTo(r * .17, -r * .5, r * .17, r * .5);
      ctx.lineTo(r * .11, r * .98); ctx.lineTo(-r * .11, r * .98); ctx.lineTo(-r * .17, r * .5);
      ctx.quadraticCurveTo(-r * .17, -r * .5, 0, -r * 1.05);
      ctx.moveTo(-r * .15, -r * .1); ctx.lineTo(-r * 1.2, r * .44); ctx.lineTo(-r * 1.12, r * .66); ctx.lineTo(-r * .13, r * .32);
      ctx.moveTo(r * .15, -r * .1); ctx.lineTo(r * 1.2, r * .44); ctx.lineTo(r * 1.12, r * .66); ctx.lineTo(r * .13, r * .32);
      ctx.moveTo(-r * .1, r * .74); ctx.lineTo(-r * .52, r * 1.06); ctx.lineTo(-r * .46, r * 1.2); ctx.lineTo(-r * .06, r * .96);
      ctx.moveTo(r * .1, r * .74); ctx.lineTo(r * .52, r * 1.06); ctx.lineTo(r * .46, r * 1.2); ctx.lineTo(r * .06, r * .96);
    } else {
      ctx.moveTo(0, -r * 1.38);
      ctx.quadraticCurveTo(r * .13, -r * .45, r * .12, r * .5);
      ctx.lineTo(r * .08, r * .94); ctx.lineTo(-r * .08, r * .94); ctx.lineTo(-r * .12, r * .5);
      ctx.quadraticCurveTo(-r * .13, -r * .45, 0, -r * 1.38);
      ctx.moveTo(-r * .1, r * .04); ctx.lineTo(-r * 1.16, r * .74); ctx.lineTo(-r * 1.04, r * .92); ctx.lineTo(-r * .08, r * .4);
      ctx.moveTo(r * .1, r * .04); ctx.lineTo(r * 1.16, r * .74); ctx.lineTo(r * 1.04, r * .92); ctx.lineTo(r * .08, r * .4);
      ctx.moveTo(-r * .07, r * .7); ctx.lineTo(-r * .4, r * 1.04); ctx.lineTo(-r * .33, r * 1.16); ctx.lineTo(-r * .04, r * .9);
      ctx.moveTo(r * .07, r * .7); ctx.lineTo(r * .4, r * 1.04); ctx.lineTo(r * .33, r * 1.16); ctx.lineTo(r * .04, r * .9);
    }
    ctx.fill('evenodd');
    // 发动机舱（轰炸机四发）
    if (bomber) {
      for (const ex of [-.74, -.4, .4, .74]) {
        ctx.beginPath();
        ctx.ellipse(ex * r, r * .3, r * .085, r * .3, 0, 0, TAU);
        ctx.fill();
      }
    }
    // 座舱盖与机身中线（固定配色，两遍绘制均可见）
    ctx.fillStyle = 'rgba(104,140,166,.95)';
    ctx.beginPath(); ctx.ellipse(0, -r * .42, r * .08, r * .26, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(62,70,78,.7)'; ctx.lineWidth = Math.max(.6, r * .05);
    ctx.beginPath(); ctx.moveTo(0, -r * .82); ctx.lineTo(0, r * .82); ctx.stroke();
  }

  // 在轨气象卫星：掠过战区上空（太阳能板 + 闪烁航行灯）
  function drawOrbitSatellite(ctx, z) {
    const viewW = innerWidth / z, viewH = innerHeight / z;
    const sx = game.camera.x + ((game.time * 210) % (viewW + 520)) - 260;
    const sy = game.camera.y + viewH * .16 + Math.sin(game.time * .5) * 42;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(.32);
    ctx.fillStyle = '#cfd6da'; ctx.strokeStyle = 'rgba(30,34,40,.92)'; ctx.lineWidth = 1 / z;
    ctx.beginPath(); ctx.rect(-5 / z, -3.6 / z, 10 / z, 7.2 / z); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3f6fa8';
    ctx.beginPath(); ctx.rect(-16.5 / z, -2.5 / z, 10 / z, 5 / z); ctx.rect(6.5 / z, -2.5 / z, 10 / z, 5 / z); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,220,240,.6)'; ctx.lineWidth = .6 / z;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo((-16.5 + i * 2.5) / z, -2.5 / z); ctx.lineTo((-16.5 + i * 2.5) / z, 2.5 / z); ctx.stroke();
      ctx.beginPath(); ctx.moveTo((6.5 + i * 2.5) / z, -2.5 / z); ctx.lineTo((6.5 + i * 2.5) / z, 2.5 / z); ctx.stroke();
    }
    ctx.fillStyle = Math.sin(game.time * 4) > 0 ? '#ff6f60' : 'rgba(120,60,56,.55)';
    ctx.beginPath(); ctx.arc(0, -5 / z, 1.3 / z, 0, TAU); ctx.fill();
    ctx.restore();
    if (z > .45) {
      ctx.fillStyle = 'rgba(214,232,240,.9)'; ctx.font = `600 ${8.5 / z}px "Noto Sans SC"`; ctx.textAlign = 'center';
      ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.4 / z;
      ctx.strokeText('气象卫星 · 在轨', sx, sy - 11 / z); ctx.fillText('气象卫星 · 在轨', sx, sy - 11 / z);
    }
  }

  function drawProjectiles(ctx, z) {    for (const missile of game.projectiles) {
      const type = MISSILE_TYPES.find((m) => m.id === missile.missileId) || {};
      const bodyColor = type.color || '#f1d399';
      const ang = missile.ang || 0;
      // 短尾焰烟迹（只画尾部一小段弧，不画整条轨迹直线）
      ctx.strokeStyle = 'rgba(231,184,105,.5)'; ctx.lineWidth = 2.6 / z;
      ctx.beginPath();
      ctx.moveTo(missile.x - Math.cos(ang) * 46, missile.y - Math.sin(ang) * 46 - 5);
      ctx.quadraticCurveTo(missile.x - Math.cos(ang) * 22, missile.y - Math.sin(ang) * 22 - 3, missile.x, missile.y);
      ctx.stroke();
      ctx.save();
      ctx.translate(missile.x, missile.y);
      ctx.rotate(ang);
      // 各型导弹弹体不同：巡航细长带弹翼 / 洲际粗壮带红弹头 / 战术短粗
      const isCruise = /巡航/.test(type.category || '');
      const isIcbm = /洲际/.test(type.category || '');
      const L = (isCruise ? 13 : isIcbm ? 11 : 9.5) / z;
      const W = (isCruise ? 2.1 : isIcbm ? 3 : 2.6) / z;
      ctx.strokeStyle = 'rgba(40,34,26,.9)'; ctx.lineWidth = .8 / z;
      if (isCruise) {
        ctx.fillStyle = bodyColor;
        ctx.beginPath(); // 弹翼
        ctx.moveTo(-L * .12, 0); ctx.lineTo(-L * .5, -W * 2.7); ctx.lineTo(-L * .3, -W * .5); ctx.closePath();
        ctx.moveTo(-L * .12, 0); ctx.lineTo(-L * .5, W * 2.7); ctx.lineTo(-L * .3, W * .5); ctx.closePath();
        ctx.moveTo(L * .2, 0); ctx.lineTo(-L * .05, -W * 3.4); ctx.lineTo(-L * .2, -W * .6); ctx.closePath();
        ctx.moveTo(L * .2, 0); ctx.lineTo(-L * .05, W * 3.4); ctx.lineTo(-L * .2, W * .6); ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(L, 0);
      ctx.lineTo(L * .3, -W); ctx.lineTo(-L * .6, -W * .85);
      ctx.lineTo(-L * .6, W * .85); ctx.lineTo(L * .3, W);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = isIcbm ? '#c94f3f' : 'rgba(74,64,52,.85)'; // 弹头
      ctx.beginPath(); ctx.moveTo(L, 0); ctx.lineTo(L * .6, -W * .72); ctx.lineTo(L * .6, W * .72); ctx.closePath(); ctx.fill();
      const flame = 5.5 / z * (.7 + .3 * Math.sin(game.time * 34 + (missile.id ? missile.id.length : 0)));
      ctx.fillStyle = 'rgba(255,166,84,.92)';
      ctx.beginPath(); ctx.moveTo(-L * .6, -W * .8); ctx.lineTo(-L * .6 - flame, 0); ctx.lineTo(-L * .6, W * .8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,190,.95)';
      ctx.beginPath(); ctx.moveTo(-L * .6, -W * .45); ctx.lineTo(-L * .6 - flame * .55, 0); ctx.lineTo(-L * .6, W * .45); ctx.closePath(); ctx.fill();
      ctx.restore();
      // 目标瞄准圈：脉冲双环 + 十字准星
      const pulse = .75 + .25 * Math.sin(game.time * 6);
      ctx.strokeStyle = 'rgba(240,96,72,.9)'; ctx.lineWidth = 1.6 / z;
      ctx.beginPath(); ctx.arc(missile.tx, missile.ty, 15 / z * pulse, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,96,72,.55)'; ctx.lineWidth = 1 / z;
      ctx.beginPath(); ctx.arc(missile.tx, missile.ty, 24 / z * pulse, 0, TAU); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(missile.tx - 32 / z, missile.ty); ctx.lineTo(missile.tx - 9 / z, missile.ty);
      ctx.moveTo(missile.tx + 9 / z, missile.ty); ctx.lineTo(missile.tx + 32 / z, missile.ty);
      ctx.moveTo(missile.tx, missile.ty - 32 / z); ctx.lineTo(missile.tx, missile.ty - 9 / z);
      ctx.moveTo(missile.tx, missile.ty + 9 / z); ctx.lineTo(missile.tx, missile.ty + 32 / z);
      ctx.stroke();
    }
  }

  function drawEffects(ctx, z) {
    for (const effect of game.effects) {
      if (effect.age < (effect.delay || 0)) continue;
      const t = clamp((effect.age - (effect.delay || 0)) / effect.duration, 0, 1);
      if (effect.type === 'tracer') {
        ctx.globalAlpha = 1 - t; ctx.strokeStyle = '#f4d08b'; ctx.lineWidth = 1.3 / z;
        ctx.beginPath(); ctx.moveTo(effect.x, effect.y); ctx.lineTo(lerp(effect.x, effect.tx, t * 2), lerp(effect.y, effect.ty, t * 2)); ctx.stroke();
      } else if (effect.type === 'explosion') {
        const radius = (effect.radius || 35) * (.25 + t * .75);
        const gradient = ctx.createRadialGradient(effect.x, effect.y, 0, effect.x, effect.y, Math.max(1, radius));
        gradient.addColorStop(0, `rgba(255,242,196,${(1 - t) * .95})`);
        gradient.addColorStop(.3, `rgba(246,182,92,${(1 - t) * .82})`);
        gradient.addColorStop(.62, `rgba(206,110,60,${(1 - t) * .6})`);
        gradient.addColorStop(1, 'rgba(48,50,42,0)');
        ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(effect.x, effect.y, radius, 0, TAU); ctx.fill();
        // 冲击波环（进攻/炮击的扩散感）
        ctx.strokeStyle = `rgba(255,234,186,${(1 - t) * .72})`;
        ctx.lineWidth = 2.6 / z * (1 - t) + .5;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, radius * (1 + t * .8), 0, TAU); ctx.stroke();
        // 火星碎屑
        if (t < .62) {
          ctx.fillStyle = `rgba(255,216,142,${(1 - t) * .92})`;
          const seedAng = (effect.x | 0) * .7 + (effect.y | 0) * .3;
          for (let i = 0; i < 6; i++) {
            const a = i * 1.047 + seedAng;
            const d = radius * (.45 + ((i * 37) % 10) / 10 * .85) * (t * 1.7);
            ctx.beginPath(); ctx.arc(effect.x + Math.cos(a) * d, effect.y + Math.sin(a) * d, Math.max(.8, 1.7 / z), 0, TAU); ctx.fill();
          }
        }
      } else if (effect.type === 'shockwave') {
        ctx.globalAlpha = 1 - t; ctx.strokeStyle = effect.color; ctx.lineWidth = 3 / z * (1 - t);
        ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.radius * t, 0, TAU); ctx.stroke();
      } else if (effect.type === 'mushroom') {
        // 蘑菇云：火光立柱 + 升腾伞头（洲际导弹专属）
        const grow = .3 + t * .7;
        const h = effect.radius * 1.7 * grow;
        const stemW = effect.radius * .34 * (1 - t * .35);
        const grad = ctx.createLinearGradient(0, effect.y, 0, effect.y - h);
        grad.addColorStop(0, `rgba(255,168,78,${(1 - t) * .95})`);
        grad.addColorStop(.55, `rgba(196,142,96,${(1 - t) * .7})`);
        grad.addColorStop(1, `rgba(128,120,110,${(1 - t) * .45})`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(effect.x - stemW, effect.y);
        ctx.quadraticCurveTo(effect.x - stemW * .55, effect.y - h * .6, effect.x - stemW * 1.7, effect.y - h);
        ctx.lineTo(effect.x + stemW * 1.7, effect.y - h);
        ctx.quadraticCurveTo(effect.x + stemW * .55, effect.y - h * .6, effect.x + stemW, effect.y);
        ctx.closePath(); ctx.fill();
        const capR = effect.radius * (.55 + t * .8);
        const capY = effect.y - h;
        const capGrad = ctx.createRadialGradient(effect.x, capY, 0, effect.x, capY, capR);
        capGrad.addColorStop(0, `rgba(255,238,196,${(1 - t) * .96})`);
        capGrad.addColorStop(.4, `rgba(236,164,86,${(1 - t) * .82})`);
        capGrad.addColorStop(.75, `rgba(150,132,116,${(1 - t) * .55})`);
        capGrad.addColorStop(1, 'rgba(96,92,86,0)');
        ctx.fillStyle = capGrad;
        ctx.beginPath(); ctx.ellipse(effect.x, capY, capR, capR * .7, 0, 0, TAU); ctx.fill();
        if (effect.nuclear) {
          ctx.strokeStyle = `rgba(255,244,214,${(1 - t) * .8})`; ctx.lineWidth = 2.4 / z * (1 - t) + .5;
          ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.radius * (0.6 + t * 2.4), 0, TAU); ctx.stroke();
        }
      } else if (effect.type === 'flash') {
        // 核爆强闪
        ctx.globalAlpha = (1 - t) * (1 - t);
        const fr = effect.radius * (.35 + t * 1.7);
        const fg = ctx.createRadialGradient(effect.x, effect.y, 0, effect.x, effect.y, Math.max(1, fr));
        fg.addColorStop(0, 'rgba(255,255,246,1)');
        fg.addColorStop(.35, 'rgba(255,242,186,.92)');
        fg.addColorStop(1, 'rgba(255,176,88,0)');
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, fr, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (effect.type === 'smokecolumn') {
        // 巡航导弹定点爆烟柱
        ctx.globalAlpha = (1 - t) * .8;
        const ch = effect.radius * 2.4 * (.3 + t * .7);
        const cg = ctx.createLinearGradient(0, effect.y, 0, effect.y - ch);
        cg.addColorStop(0, 'rgba(244,244,240,.9)');
        cg.addColorStop(.6, 'rgba(214,216,210,.5)');
        cg.addColorStop(1, 'rgba(200,204,200,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.moveTo(effect.x - effect.radius * .3, effect.y);
        ctx.quadraticCurveTo(effect.x - effect.radius * .55, effect.y - ch * .6, effect.x - effect.radius * .36, effect.y - ch);
        ctx.lineTo(effect.x + effect.radius * .36, effect.y - ch);
        ctx.quadraticCurveTo(effect.x + effect.radius * .55, effect.y - ch * .6, effect.x + effect.radius * .3, effect.y);
        ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (effect.type === 'deploy') {
        ctx.globalAlpha = 1 - t; ctx.strokeStyle = effect.color; ctx.lineWidth = 2 / z;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, (15 + t * 35) / z, 0, TAU); ctx.stroke();
      } else if (effect.type === 'expand') {
        // 扩张波纹：占领领土时从中心扩散的国色双环
        ctx.strokeStyle = effect.color;
        ctx.lineWidth = 2.4 / z * (1 - t) + .6 / z;
        ctx.globalAlpha = (1 - t) * .85;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.radius * t, 0, TAU); ctx.stroke();
        ctx.globalAlpha = (1 - t) * .45;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.radius * t * .62, 0, TAU); ctx.stroke();
        ctx.globalAlpha = (1 - t) * .3;
        ctx.fillStyle = effect.color;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.radius * .18 * (1 - t), 0, TAU); ctx.fill();
      } else if (effect.type === 'general') {
        ctx.globalAlpha = clamp(1 - t, 0, 1); ctx.strokeStyle = '#e2c37f'; ctx.lineWidth = 2 / z;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, (22 + Math.sin(game.time * 3) * 4) / z, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#e2c37f'; ctx.font = `${18 / z}px "Noto Sans SC"`; ctx.textAlign = 'center'; ctx.fillText('★', effect.x, effect.y + 6 / z);
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawMinimap() {
    if (!game || !game.mapTexture) return;
    const canvas = $('minimap'), ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(game.mapTextureMini || game.mapTexture, 0, 0, w, h);
    if (game.territoryCanvas) ctx.drawImage(game.territoryCanvas, 0, 0, w, h);
    ctx.globalAlpha = 1;
    const dot = Math.max(2, Math.round(w / 114));
    for (const unit of game.units) {
      const nation = getNation(unit.nationId);
      if (!nation) continue;
      ctx.fillStyle = nation.color; ctx.fillRect(unit.x / WORLD_W * w - dot / 2, unit.y / WORLD_H * h - dot / 2, dot, dot);
    }
    ctx.strokeStyle = '#eee2b8'; ctx.lineWidth = Math.max(1, Math.round(w / 240));
    ctx.strokeRect(game.camera.x / WORLD_W * w, game.camera.y / WORLD_H * h, innerWidth / game.camera.zoom / WORLD_W * w, innerHeight / game.camera.zoom / WORLD_H * h);
  }

  function buildGlobeCanvas() {
    const rot = game.globeRot || 0;
    const size = 1200, R = size * .43, cx = size / 2, cy = size / 2;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const g = canvas.getContext('2d');
    const ocean = g.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R * 1.05);
    ocean.addColorStop(0, '#3d7f93');
    ocean.addColorStop(.45, '#1f5468');
    ocean.addColorStop(.82, '#0f3244');
    ocean.addColorStop(1, '#081b26');
    g.fillStyle = ocean;
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
    // 经纬网
    g.strokeStyle = 'rgba(205,225,225,.1)';
    g.lineWidth = 1;
    for (let latDeg = -60; latDeg <= 60; latDeg += 30) {
      const lat = latDeg * Math.PI / 180;
      g.beginPath();
      for (let lonDeg = -90; lonDeg <= 90; lonDeg += 4) {
        const lon = lonDeg * Math.PI / 180;
        const px = cx + R * Math.cos(lat) * Math.sin(lon), py = cy - R * Math.sin(lat);
        if (lonDeg === -90) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
    }
    for (let lonDeg = -165; lonDeg <= 165; lonDeg += 30) {
      const lon = lonDeg * Math.PI / 180 + rot;
      g.beginPath();
      for (let latDeg = -90; latDeg <= 90; latDeg += 4) {
        const lat = latDeg * Math.PI / 180;
        const px = cx + R * Math.cos(lat) * Math.sin(lon), py = cy - R * Math.sin(lat);
        if (latDeg === -90) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
    }
    const terrainColors = { plain: '#71805c', hill: '#8a8360', mountain: '#a39f8d', jungle: '#3f6645', snow: '#c6cec1' };
    const cellPx = R * Math.PI * 2 / GRID_W * .62;
    for (let gy = 0; gy < GRID_H; gy++) {
      for (let gx = 0; gx < GRID_W; gx++) {
        const wx = (gx + .5) * CELL_W, wy = (gy + .5) * CELL_H;
        if (sampleHeight(wx, wy) <= .02) continue;
        const lat = (.5 - (gy + .5) / GRID_H) * Math.PI * .92;
        const lon = ((gx + .5) / GRID_W - .5) * Math.PI * 2 + rot; // 经度360°：地球另一面也有大陆
        const zz = Math.cos(lat) * Math.cos(lon);
        if (zz <= .03) continue;
        const px = cx + R * Math.cos(lat) * Math.sin(lon), py = cy - R * Math.sin(lat);
        const owner = getNation(ownerAt(wx, wy));
        const terrain = terrainAt(wx, wy);
        g.globalAlpha = .55 + zz * .45;
        // 无卫星探测器时看不到别国政治版图（仅显示地形），己方始终可见
        const showNation = owner && (owner.isPlayer || game.satOrbit);
        g.fillStyle = showNation ? owner.color : (terrainColors[terrain.type] || terrainColors.plain);
        const rad = Math.max(2, cellPx * (.65 + zz * .55));
        g.beginPath(); g.arc(px, py, rad, 0, TAU); g.fill();
      }
    }
    g.globalAlpha = 1;
    // 高光与边缘
    const shine = g.createRadialGradient(cx - R * .4, cy - R * .45, 0, cx - R * .4, cy - R * .45, R * .95);
    shine.addColorStop(0, 'rgba(255,255,255,.2)');
    shine.addColorStop(.5, 'rgba(255,255,255,.03)');
    shine.addColorStop(1, 'rgba(0,0,0,.3)');
    g.fillStyle = shine;
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(190,225,235,.4)'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
    game.globeCanvas = canvas;
    game.globeDirty = false;
  }

  // ============ 天体与深空任务 ============
  function celestialPos(kind, z) {
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const size = Math.min(innerWidth, innerHeight) * .52;
    const R = size * .43;
    const grow = Math.pow((z || SPACE_ZOOM) / SPACE_ZOOM, .7);
    if (kind === 'moon') {
      const a = game.time * .05;
      return { x: cx + Math.cos(a) * R * 2.15, y: cy + Math.sin(a) * R * .82, r: Math.max(30, 44 * grow) };
    }
    if (kind === 'jupiter') return { x: cx - R * 2.75, y: cy - R * 1.3, r: Math.max(56, 104 * grow) };
    if (kind === 'saturn') return { x: cx + R * 2.5, y: cy + R * 1.45, r: Math.max(48, 88 * grow) };
    return { x: cx + R * 2.95, y: cy - R * 1.0, r: Math.max(40, 64 * grow) }; // 火星
  }

  function celestialHit(clientX, clientY) {
    if (game.camera.zoom > SPACE_ZOOM) return null;
    for (const kind of ['moon', 'mars', 'jupiter', 'saturn']) {
      const p = celestialPos(kind, game.camera.zoom);
      if (Math.hypot(clientX - p.x, clientY - p.y) <= p.r + 24) return kind;
    }
    return null;
  }

  function drawMoon(ctx, x, y, r) {
    const g = ctx.createRadialGradient(x - r * .35, y - r * .35, r * .1, x, y, r);
    g.addColorStop(0, '#e4e2da'); g.addColorStop(.7, '#a8a69e'); g.addColorStop(1, '#6b6a64');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(180,192,204,.35)'; ctx.lineWidth = Math.max(1.5, r * .04);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    const craters = [[-.3, -.2, .22], [.25, .15, .17], [.05, -.42, .12], [-.16, .4, .14], [.46, -.28, .1], [-.5, .1, .12]];
    for (const c of craters) {
      const cxp = x + c[0] * r, cyp = y + c[1] * r, rr = c[2] * r;
      ctx.fillStyle = 'rgba(88,88,84,.55)';
      ctx.beginPath(); ctx.arc(cxp, cyp, rr, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(232,230,222,.42)';
      ctx.beginPath(); ctx.arc(cxp - rr * .25, cyp - rr * .25, rr * .68, 0, TAU); ctx.fill();
    }
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 3.4;
    ctx.fillStyle = '#eef2fa'; ctx.font = `700 ${Math.max(14, r * .3)}px "Noto Sans SC"`;
    ctx.strokeText('月球', x, y + r + 22); ctx.fillText('月球', x, y + r + 22);
    ctx.font = `${Math.max(10.5, r * .19)}px "Noto Sans SC"`; ctx.fillStyle = 'rgba(214,222,208,.85)';
    const hint = '点击 → 发射探测器（采集土壤 / 拍照）';
    ctx.strokeText(hint, x, y + r + 42); ctx.fillText(hint, x, y + r + 42);
  }

  function drawMars(ctx, x, y, r) {
    const g = ctx.createRadialGradient(x - r * .35, y - r * .35, r * .1, x, y, r);
    g.addColorStop(0, '#e08a56'); g.addColorStop(.6, '#b25c33'); g.addColorStop(1, '#6e351d');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    // 暗bedo斑块
    ctx.fillStyle = 'rgba(96,44,26,.5)';
    ctx.beginPath(); ctx.ellipse(x - r * .2, y + r * .15, r * .38, r * .2, .4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + r * .3, y - r * .2, r * .26, r * .16, -.5, 0, TAU); ctx.fill();
    // 极冠
    ctx.fillStyle = 'rgba(240,244,244,.85)';
    ctx.beginPath(); ctx.ellipse(x, y - r * .88, r * .4, r * .16, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + r * .1, y + r * .9, r * .3, r * .12, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,150,.3)'; ctx.lineWidth = Math.max(1.5, r * .035);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 3.4;
    ctx.fillStyle = '#ffd9b8'; ctx.font = `700 ${Math.max(14, r * .26)}px "Noto Sans SC"`;
    ctx.strokeText('火星', x, y + r + 24); ctx.fillText('火星', x, y + r + 24);
    ctx.font = `${Math.max(10.5, r * .16)}px "Noto Sans SC"`; ctx.fillStyle = 'rgba(240,214,196,.85)';
    const hint = '点击 → 发射火星探测器';
    ctx.strokeText(hint, x, y + r + 44); ctx.fillText(hint, x, y + r + 44);
  }

  function drawJupiter(ctx, x, y, r) {
    const g = ctx.createRadialGradient(x - r * .35, y - r * .35, r * .1, x, y, r);
    g.addColorStop(0, '#e8d3ab'); g.addColorStop(.6, '#cfa877'); g.addColorStop(1, '#8f6b46');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    // 云带
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
    const bands = [['#b98d5f', -.62, .12], ['#e2c79c', -.34, .1], ['#a87c50', -.06, .14], ['#dcc39a', .22, .1], ['#9c7248', .5, .12], ['#d9bd92', .72, .1]];
    for (const [color, off, h] of bands) {
      ctx.fillStyle = color;
      ctx.fillRect(x - r, y + off * r - h * r, r * 2, h * r * 2);
    }
    // 大红斑
    ctx.fillStyle = 'rgba(186,86,52,.85)';
    ctx.beginPath(); ctx.ellipse(x + r * .28, y + r * .3, r * .19, r * .11, .1, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(224,150,110,.5)';
    ctx.beginPath(); ctx.ellipse(x + r * .26, y + r * .28, r * .1, r * .055, .1, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,240,214,.25)'; ctx.lineWidth = Math.max(1.5, r * .03);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 3.4;
    ctx.fillStyle = '#f2e2c2'; ctx.font = `700 ${Math.max(14, r * .24)}px "Noto Sans SC"`;
    ctx.strokeText('木星', x, y + r + 24); ctx.fillText('木星', x, y + r + 24);
    ctx.font = `${Math.max(10.5, r * .15)}px "Noto Sans SC"`; ctx.fillStyle = 'rgba(236,220,196,.85)';
    const hint = '太阳系最大行星 · 点击观测';
    ctx.strokeText(hint, x, y + r + 44); ctx.fillText(hint, x, y + r + 44);
  }

  function drawSaturn(ctx, x, y, r) {
    // 后半环
    ctx.save();
    ctx.strokeStyle = 'rgba(216,196,150,.75)';
    ctx.lineWidth = Math.max(3, r * .1);
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.72, r * .5, -.32, Math.PI, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(178,158,116,.6)';
    ctx.lineWidth = Math.max(1.5, r * .05);
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.95, r * .56, -.32, Math.PI, TAU); ctx.stroke();
    ctx.restore();
    // 星体
    const g = ctx.createRadialGradient(x - r * .35, y - r * .35, r * .1, x, y, r);
    g.addColorStop(0, '#e6d5a8'); g.addColorStop(.6, '#c9b078'); g.addColorStop(1, '#8d774e');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
    ctx.fillStyle = 'rgba(170,146,100,.55)';
    ctx.fillRect(x - r, y - r * .34, r * 2, r * .16);
    ctx.fillRect(x - r, y + r * .06, r * 2, r * .14);
    ctx.fillStyle = 'rgba(232,216,176,.5)';
    ctx.fillRect(x - r, y - r * .06, r * 2, r * .1);
    ctx.restore();
    // 前半环
    ctx.save();
    ctx.strokeStyle = 'rgba(232,214,168,.9)';
    ctx.lineWidth = Math.max(3, r * .1);
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.72, r * .5, -.32, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(190,170,126,.75)';
    ctx.lineWidth = Math.max(1.5, r * .05);
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.95, r * .56, -.32, 0, Math.PI); ctx.stroke();
    ctx.restore();
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 3.4;
    ctx.fillStyle = '#f0e4c6'; ctx.font = `700 ${Math.max(14, r * .24)}px "Noto Sans SC"`;
    ctx.strokeText('土星', x, y + r + 40); ctx.fillText('土星', x, y + r + 40);
    ctx.font = `${Math.max(10.5, r * .15)}px "Noto Sans SC"`; ctx.fillStyle = 'rgba(234,222,198,.85)';
    const hint = '光环巨行星 · 点击观测';
    ctx.strokeText(hint, x, y + r + 60); ctx.fillText(hint, x, y + r + 60);
  }

  // 深空任务飞行器（太空视图中沿引力弧线飞向目标天体）
  function drawMissionCraft(ctx, mission, z) {
    const t = clamp(mission.t / mission.dur, 0, 1);
    let x, y;
    if (mission.target === 'orbit') {
      const cx = innerWidth / 2, cy = innerHeight / 2;
      const R = Math.min(innerWidth, innerHeight) * .52 * .43;
      const a = -Math.PI * .4 + t * Math.PI * 1.2;
      x = cx + Math.cos(a) * R * (1.35 - t * .35);
      y = cy + Math.sin(a) * R * (1.35 - t * .35) * .6;
    } else {
      const dest = celestialPos(mission.target, z);
      const cx = innerWidth / 2, cy = innerHeight / 2;
      const sx = cx - Math.min(innerWidth, innerHeight) * .52 * .43 * .9, sy = cy + 40;
      const bend = mission.target === 'moon' ? 90 : 210;
      const mx = (sx + dest.x) / 2, my = (sy + dest.y) / 2 - bend;
      const it = 1 - t;
      x = it * it * sx + 2 * it * t * mx + t * t * dest.x;
      y = it * it * sy + 2 * it * t * my + t * t * dest.y;
    }
    ctx.save(); ctx.translate(x, y);
    const ang = mission.target === 'orbit' ? Math.PI * .6 + t * Math.PI : Math.atan2((mission._ly || y) - y, (mission._lx || x) - x) + Math.PI;
    ctx.rotate(mission._prev ? ang : 0);
    ctx.fillStyle = '#e8eaec'; ctx.strokeStyle = 'rgba(40,44,50,.9)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-6, -4); ctx.lineTo(-6, 4); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,170,90,.95)';
    ctx.beginPath(); ctx.moveTo(-6, -2.6); ctx.lineTo(-14 - 4 * Math.sin(game.time * 30), 0); ctx.lineTo(-6, 2.6); ctx.closePath(); ctx.fill();
    ctx.restore();
    mission._prev = true;
    if (z > .3) {
      ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 2.6;
      ctx.fillStyle = '#ffe6c4'; ctx.font = '600 11px "Noto Sans SC"';
      const label = `${mission.rocketName || '运载器'} · ${mission.cmd || '入轨'}`;
      ctx.strokeText(label, x, y - 14); ctx.fillText(label, x, y - 14);
    }
  }

  function openCelestialPanel(kind) {
    if (kind === 'jupiter' || kind === 'saturn') {
      const info = kind === 'jupiter'
        ? { name: '木星', sub: '太阳系最大行星 · 气态巨行星', note: '引力深井极深，逃逸速度极高。当前运载火箭推力不足以执行木星探测任务——未来版本将开放“木星引力弹道”与深空探测器。' }
        : { name: '土星', sub: '光环巨行星 · 气态巨行星', note: '拥有太阳系最壮丽的行星环。当前探测能力尚无法抵达土星轨道——未来版本将开放“土星环探测”任务。' };
      openModal(`<h2>${info.name}</h2><p class="modal-subtitle">${info.sub}</p><p class="command-note">${info.note}</p><button class="action-btn primary" data-close="true" style="width:100%">知道了</button>`);
      return;
    }
    const pad = game.structures.find((s) => s.nationId === playerNation().id && s.type === 'satellite_pad' && s.hp > 0);
    if (!pad) { toast('需要先建设“卫星发射台”才能执行深空任务', 'error'); return; }
    openSpaceStructure(pad);
    toast(kind === 'moon' ? '已打开航天发射中心：请选择月球任务' : '已打开航天发射中心：请选择火星任务');
  }

  // 发射瞄准确认：装填→瞄准线（引力弧线）→点击发射
  function fireSatLaunch(clientX, clientY) {
    const p = game.placement;
    if (!p || p.kind !== 'satlaunch') return;
    const cfg = p.item || p;
    cancelPlacement(true);
    const launcher = cfg.launcher;
    if (!launcher || launcher.hp <= 0) { toast('发射工事已被摧毁', 'error'); return; }
    game.missions = game.missions || [];
    game.effects.push({ type: 'smokecolumn', x: launcher.x, y: launcher.y, age: 0, duration: 3.4, radius: 52 });
    game.effects.push({ type: 'deploy', x: launcher.x, y: launcher.y, age: 0, duration: 1.6, color: '#e8c07a' });
    if (cfg.target === 'orbit') {
      if (!game.satStock) { toast('没有库存气象卫星：请先在卫星制造厂生产', 'error'); return; }
      game.satStock -= 1;
      game.missions.push({ target: 'orbit', t: 0, dur: 3.4, cmd: '气象卫星入轨', rocketName: '运载火箭' });
      toast('气象卫星点火升空，沿引力弹道进入预定轨道…');
    } else {
      const idx = (game.rockets || []).indexOf(cfg.rocketId);
      if (idx < 0) { toast('库存中没有该型火箭', 'error'); return; }
      game.rockets.splice(idx, 1);
      const rocket = ROCKET_TYPES.find((r) => r.id === cfg.rocketId);
      game.missions.push({ target: cfg.target, cmd: cfg.cmd, rocketName: rocket.name, payload: rocket.payload, t: 0, dur: cfg.target === 'moon' ? 7.5 : 11.5 });
      toast(`${rocket.name}点火升空！目标：${cfg.target === 'moon' ? '月球' : '火星'} · ${cfg.cmd}（引力弹道飞行中…）`, 'success');
      game.eventLog.push(`${rocket.name}发射升空，目标${cfg.target === 'moon' ? '月球' : '火星'}`);
    }
    updateGameUI(true);
  }

  function updateMissions(dt) {
    if (!game.missions || !game.missions.length) return;
    for (let i = game.missions.length - 1; i >= 0; i--) {
      const m = game.missions[i];
      if (!m.dur) continue; // 将军任务无时长，由各自逻辑推进
      m.t += dt;
      if (m.t >= m.dur) { game.missions.splice(i, 1); resolveMission(m); }
    }
  }

  function resolveMission(m) {
    const player = playerNation();
    if (m.target === 'orbit') {
      game.satOrbit = true;
      toast('气象卫星已入轨：天气预报能力解锁（点击顶部天气按钮查看）', 'success');
      game.eventLog.push('气象卫星成功进入预定轨道');
      return;
    }
    const targetName = m.target === 'moon' ? '月球' : '火星';
    const req = MISSION_REQ[m.target];
    const success = game.rng() < (m.payload >= req ? .85 : .45);
    if (success) {
      const reward = m.target === 'moon' ? 500 : 1100;
      const prestige = m.target === 'moon' ? 12 : 22;
      player.gold += reward;
      player.prestige = (player.prestige || 0) + prestige;
      player.stability = clamp(player.stability + 2, 0, 100);
      player.morale = clamp(player.morale + 6, 0, 100);
      game.eventLog.push(`头条新闻：${m.rocketName}${targetName}任务成功——${m.cmd}完成！`);
      const photo = makeSpacePhoto(m.target);
      openModal(`<h2>任务成功 · ${targetName}</h2><p class="modal-subtitle">${esc(m.rocketName)} · ${esc(m.cmd)}</p><div class="space-photo"><img src="${photo}" alt="${targetName}照片"></div><p class="command-note">探测器已${m.cmd === '采集月球土壤' || m.cmd === '采集火星土壤' ? '完成采样封装并传回数据' : '传回高清影像'}：声望 +${prestige}，国民士气高涨，奖励 ${format(reward)} 金币！</p><button class="action-btn primary" data-close="true">存入国家档案馆</button>`);
      toast(`新闻头条：${m.rocketName}${targetName}任务成功！声望+${prestige}，奖励 ${reward} 金币`, 'success');
    } else {
      game.eventLog.push(`${m.rocketName}${targetName}任务失败：载荷失联`);
      toast(`${targetName}任务失败：${m.rocketName}载荷在进入轨道前失联，火箭与探测器损失`, 'error');
    }
  }

  // 生成"真实照片"风格的天体地表图像（程序化渲染 + 胶片颗粒）
  function makeSpacePhoto(target) {
    const c = document.createElement('canvas');
    c.width = 520; c.height = 340;
    const g = c.getContext('2d');
    if (target === 'moon') {
      const sky = g.createLinearGradient(0, 0, 0, 340);
      sky.addColorStop(0, '#050506'); sky.addColorStop(.4, '#0a0a0b'); sky.addColorStop(.41, '#8e8d87'); sky.addColorStop(1, '#b9b7ae');
      g.fillStyle = sky; g.fillRect(0, 0, 520, 340);
      g.fillStyle = '#77766f';
      g.beginPath(); g.moveTo(0, 172);
      for (let x = 0; x <= 520; x += 34) g.lineTo(x, 150 + Math.sin(x * .05) * 13 + Math.random() * 9);
      g.lineTo(520, 196); g.lineTo(0, 196); g.closePath(); g.fill();
      for (let i = 0; i < 48; i++) {
        const x = Math.random() * 520, y = 175 + Math.random() * 165, r = 4 + Math.random() * 32;
        const grad = g.createRadialGradient(x - r * .3, y - r * .3, r * .1, x, y, r);
        grad.addColorStop(0, `rgba(152,151,144,${.5 + Math.random() * .3})`);
        grad.addColorStop(.7, 'rgba(112,111,105,.78)');
        grad.addColorStop(1, 'rgba(72,72,68,.88)');
        g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
        g.fillStyle = 'rgba(22,22,22,.45)';
        g.beginPath(); g.ellipse(x + r * .35, y + r * .4, r * .5, r * .28, 0, 0, TAU); g.fill();
      }
    } else {
      const sky = g.createLinearGradient(0, 0, 0, 340);
      sky.addColorStop(0, '#241109'); sky.addColorStop(.28, '#6e3722'); sky.addColorStop(.38, '#bd774b'); sky.addColorStop(.43, '#a25b36'); sky.addColorStop(1, '#84472a');
      g.fillStyle = sky; g.fillRect(0, 0, 520, 340);
      g.fillStyle = '#6d3a24';
      g.beginPath(); g.moveTo(0, 168);
      for (let x = 0; x <= 520; x += 28) g.lineTo(x, 142 + Math.sin(x * .03 + 2) * 17 + Math.random() * 8);
      g.lineTo(520, 196); g.lineTo(0, 196); g.closePath(); g.fill();
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * 520, y = 172 + Math.random() * 168, r = 3 + Math.random() * 24;
        g.fillStyle = `rgba(${118 + Math.random() * 60 | 0},${58 + Math.random() * 40 | 0},${34 + Math.random() * 24 | 0},.82)`;
        g.beginPath(); g.ellipse(x, y, r, r * .55, 0, 0, TAU); g.fill();
      }
      g.strokeStyle = 'rgba(224,168,120,.35)'; g.lineWidth = 8; // 尘卷风
      g.beginPath(); g.moveTo(420, 320); g.quadraticCurveTo(436, 250, 424, 196); g.stroke();
    }
    const img = g.getImageData(0, 0, 520, 340);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - .5) * 24;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(240,240,240,.65)'; g.lineWidth = 2; g.strokeRect(4, 4, 512, 332);
    g.fillStyle = 'rgba(255,255,255,.92)'; g.font = '11px monospace';
    g.fillText(target === 'moon' ? 'LUNAR SURFACE // RAW DATA' : 'MARS SURFACE // RAW DATA', 14, 330);
    return c.toDataURL('image/png');
  }

  // 外太空：无限视差星空 + 地球 + 月球与火星（继续缩小进入，右键拖拽旋转地球）
  function drawSpace(ctx, z) {
    ctx.fillStyle = '#04070d';
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    const ox = game.camera.x * .5 + (game.globeRot || 0) * 700, oy = game.camera.y * .5;
    for (let layer = 0; layer < 2; layer++) {
      const par = layer ? .5 : .22;
      const count = layer ? 130 : 70;
      const cell = layer ? 150 : 230;
      const offX = ox * par, offY = oy * par;
      const gx0 = Math.floor(offX / cell), gy0 = Math.floor(offY / cell);
      const cols = Math.ceil(innerWidth / cell) + 2, rows = Math.ceil(innerHeight / cell) + 2;
      if (cols * rows > 4000) continue;
      for (let gy = gy0; gy < gy0 + rows; gy++) {
        for (let gx = gx0; gx < gx0 + cols; gx++) {
          const h1 = Math.abs(Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453) % 1;
          const h2 = Math.abs(Math.sin(gx * 39.3468 + gy * 11.135) * 24634.6345) % 1;
          const px = gx * cell + h1 * cell - offX;
          const py = gy * cell + h2 * cell - offY;
          const tw = .5 + .5 * Math.sin(game.time * (1 + h1 * 2) + h2 * 9);
          ctx.fillStyle = layer ? `rgba(228,238,255,${.35 + tw * .5})` : `rgba(190,208,235,${.2 + tw * .3})`;
          const r = (layer ? 1.3 : .9) * (.6 + h1);
          ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
        }
      }
    }
    if (!game.globeCanvas || game.globeDirty) buildGlobeCanvas();
    const size = Math.min(innerWidth, innerHeight) * .52;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const R = size * .43;
    const halo = ctx.createRadialGradient(cx, cy, R * .9, cx, cy, R * 1.6);
    halo.addColorStop(0, 'rgba(96,160,190,.32)');
    halo.addColorStop(1, 'rgba(8,19,24,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.6, 0, TAU); ctx.fill();
    ctx.drawImage(game.globeCanvas, cx - size / 2, cy - size / 2, size, size);
    // 月球与火星（随缩放放大，可点击执行任务）
    const moon = celestialPos('moon', z);
    drawMoon(ctx, moon.x, moon.y, moon.r);
    const mars = celestialPos('mars', z);
    drawMars(ctx, mars.x, mars.y, mars.r);
    const jupiter = celestialPos('jupiter', z);
    drawJupiter(ctx, jupiter.x, jupiter.y, jupiter.r);
    const saturn = celestialPos('saturn', z);
    drawSaturn(ctx, saturn.x, saturn.y, saturn.r);
    // 环绕卫星（近地）
    for (let i = 0; i < 3; i++) {
      const a = game.time * (.3 + i * .1) + i * 2.1;
      const sx = cx + Math.cos(a) * (R * (1.4 + i * .2)), sy = cy + Math.sin(a) * (R * (.58 + i * .12));
      ctx.fillStyle = '#cfd6da'; ctx.strokeStyle = 'rgba(30,34,40,.9)'; ctx.lineWidth = 1;
      ctx.fillRect(sx - 3, sy - 2, 6, 4); ctx.strokeRect(sx - 3, sy - 2, 6, 4);
      ctx.fillStyle = '#3f6fa8';
      ctx.fillRect(sx - 8.5, sy - 1.2, 5, 2.4); ctx.fillRect(sx + 3.5, sy - 1.2, 5, 2.4);
    }
    // 深空任务飞行器
    if (game.missions) for (const m of game.missions) if (m.dur) drawMissionCraft(ctx, m, z);
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 4;
    ctx.fillStyle = '#e6d8ae'; ctx.font = '700 20px "Noto Sans SC", sans-serif';
    ctx.strokeText('外太空 · 无限延伸', cx, 46); ctx.fillText('外太空 · 无限延伸', cx, 46);
    ctx.font = '11px "Noto Sans SC", sans-serif'; ctx.fillStyle = 'rgba(205,214,198,.85)';
    ctx.strokeText('右键拖拽旋转地球 · 滚轮无限缩放 · 点击月球/火星发射探测器 · 木星/土星观测', cx, 70);
    ctx.fillText('右键拖拽旋转地球 · 滚轮无限缩放 · 点击月球/火星发射探测器 · 木星/土星观测', cx, 70);
    ctx.lineWidth = 1;
  }

  function drawGlobe(ctx) {
    if (!game.globeCanvas || game.globeDirty) buildGlobeCanvas();
    const size = Math.min(innerWidth, innerHeight) * .74;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const R = size * .43;
    const halo = ctx.createRadialGradient(cx, cy, R * .86, cx, cy, R * 1.35);
    halo.addColorStop(0, 'rgba(116,176,194,.28)');
    halo.addColorStop(.55, 'rgba(70,120,140,.1)');
    halo.addColorStop(1, 'rgba(8,19,24,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.35, 0, TAU); ctx.fill();
    ctx.drawImage(game.globeCanvas, cx - size / 2, cy - size / 2, size, size);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e6d8ae';
    ctx.font = '700 20px "Noto Sans SC", sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 12;
    ctx.fillText('万域争锋 · 地球视图', cx, 46);
    ctx.font = '11px "Noto Sans SC", sans-serif';
    ctx.fillStyle = 'rgba(205,214,198,.8)';
    ctx.fillText('类地球大陆与岛屿 · 右键拖拽旋转 · 滚轮或点击放大进入战区（可一直放大到极细致）', cx, 70);
    ctx.shadowBlur = 0;
  }

  // GAME_EVENTS
  function bindGameEvents() {
    $('commandMenuBtn').addEventListener('click', () => {
      const show = $('commandDock').classList.contains('hidden');
      $('commandDock').classList.toggle('hidden', !show);
      $('commandMenuBtn').classList.toggle('active', show);
    });
    $$('#commandDock button').forEach((button) => button.addEventListener('click', () => openCatalog(button.dataset.panel)));
    $$('[data-close]').forEach((button) => button.addEventListener('click', () => {
      $(button.dataset.close).classList.add('hidden');
      if (button.dataset.close === 'catalogPanel') cancelPlacement();
    }));
    $('catalogSearch').addEventListener('input', renderCatalog);
    $('cancelPlacement').addEventListener('click', cancelPlacement);
    $('intelBtn').addEventListener('click', openIntelPanel);
    $('civilBtn').addEventListener('click', openCivilPanel);
    $('unBtn').addEventListener('click', openUNPanel);
    $('crDomain').addEventListener('change', () => $('crMissileFields').classList.toggle('hidden', $('crDomain').value !== 'missile'));
    $('submitCustomResearch').addEventListener('click', submitCustomResearch);
    // 建设/军队面板：按住左键拖动左边缘可加宽（内容超出时列表可滚动）
    (() => {
      const handle = $('panelDragHandle'), panel = $('catalogPanel');
      if (!handle || !panel) return;
      let dragging = false;
      handle.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); dragging = true; document.body.classList.add('resizing'); });
      window.addEventListener('mousemove', (e) => { if (!dragging) return; panel.style.width = `${clamp(innerWidth - e.clientX, 320, 760)}px`; });
      window.addEventListener('mouseup', () => { if (dragging) { dragging = false; document.body.classList.remove('resizing'); } });
    })();
    $('pauseBtn').addEventListener('click', togglePause);
    $('speedBtn').addEventListener('click', () => {
      if (!game) return;
      game.speed = game.speed === 1 ? 2 : game.speed === 2 ? 4 : 1;
      game.paused = false;
      updateGameUI();
    });
    $('weatherBtn').addEventListener('click', () => {
      if (!game) return;
      const player = playerNation();
      const hasStation = game.structures.some((s) => s.nationId === player.id && s.type === 'weather_station' && s.hp > 0);
      if (!hasStation) { toast('需要先建设“天气预报中央局”才能查看天气预报', 'error'); return; }
      game.weatherOpen = !game.weatherOpen;
      renderForecastBasket();
    });
    $('exitGameBtn').addEventListener('click', () => {
      openModal(`<h2>退出战役</h2><p class="modal-subtitle">保存后可在主界面“游戏存档”中随时继续这一局。</p><button id="saveExitBtn" class="action-btn primary" style="width:100%">保存并退出</button><button id="noSaveExitBtn" class="action-btn danger" style="width:100%">不保存，直接退出</button><button id="cancelExitBtn" class="action-btn" style="width:100%">继续指挥</button>`);
      $('saveExitBtn').addEventListener('click', () => {
        try {
          const entry = saveGame();
          toast(`已保存存档：${entry.nationName} · 主界面“游戏存档”可继续`, 'success');
          returnToMenu();
        } catch (err) {
          toast(`保存失败（存储空间不足或数据过大）：${err && err.message}`, 'error');
        }
      });
      $('noSaveExitBtn').addEventListener('click', returnToMenu);
      $('cancelExitBtn').addEventListener('click', closeModal);
    });
    $('zoomIn').addEventListener('click', () => zoomCamera(game.camera.zoom * 1.25));
    $('zoomOut').addEventListener('click', () => zoomCamera(game.camera.zoom / 1.25));
    $('centerCapital').addEventListener('click', centerOnCapital);
    $('minimap').addEventListener('click', (event) => {
      if (!game) return;
      const rect = $('minimap').getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width * WORLD_W;
      const y = (event.clientY - rect.top) / rect.height * WORLD_H;
      game.camera.x = x - innerWidth / game.camera.zoom / 2;
      game.camera.y = y - innerHeight / game.camera.zoom / 2;
      clampCamera();
    });

    const canvas = $('gameCanvas');
    canvas.addEventListener('mousedown', (event) => {
      if (!game) return;
      $('capitalQuickActions').classList.add('hidden');
      const point = screenToWorld(event.clientX, event.clientY);
      if (event.button === 2 && game.camera.zoom <= GLOBE_ZOOM) {
        // 地球/太空视图：右键切换拖拽模式（第一次右键开启，移动鼠标旋转，再次右键退出）
        game.globeDragMode = !game.globeDragMode;
        if (game.globeDragMode) {
          game.globeDrag = { x: event.clientX, rot: game.globeRot || 0 };
          canvas.style.cursor = 'grabbing';
          toast('地球拖拽模式已开启：移动鼠标旋转地球，再次点击右键退出');
        } else {
          game.globeDrag = null;
          canvas.style.cursor = '';
          toast('已退出地球拖拽模式');
        }
        return;
      }
      if (event.button === 1) {
        event.preventDefault();
        game.panning = { x: event.clientX, y: event.clientY };
        canvas.style.cursor = 'grabbing';
        return;
      }
      if (event.button === 0 && game.routeMode) {
        event.preventDefault();
        game.routeDrawing = true;
        game.routeDraft = [{ x: point.x, y: point.y }];
        game.mouseDown = null;
        $('mapTooltip').classList.add('hidden');
        return;
      }
      if (event.button === 0) {
        game.mouseDown = { startX: event.clientX, startY: event.clientY, currentX: event.clientX, currentY: event.clientY, worldX: point.x, worldY: point.y, shift: event.shiftKey };
      }
    });
    canvas.addEventListener('mousemove', (event) => {
      if (!game) return;
      const point = screenToWorld(event.clientX, event.clientY);
      game.pointer = { x: event.clientX, y: event.clientY, worldX: point.x, worldY: point.y };
      if (game.panning) {
        game.camera.x -= (event.clientX - game.panning.x) / game.camera.zoom;
        game.camera.y -= (event.clientY - game.panning.y) / game.camera.zoom;
        game.panning = { x: event.clientX, y: event.clientY };
        clampCamera();
        $('mapTooltip').classList.add('hidden');
        return;
      }
      if (game.globeDrag) {
        game.globeRot = game.globeDrag.rot + (event.clientX - game.globeDrag.x) * .007;
        game.globeDirty = true;
        $('mapTooltip').classList.add('hidden');
        return;
      }
      if (game.routeDrawing) {
        const last = game.routeDraft[game.routeDraft.length - 1];
        if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 9 / game.camera.zoom) {
          game.routeDraft.push({ x: point.x, y: point.y });
        }
        $('mapTooltip').classList.add('hidden');
        return;
      }
      if (game.mouseDown) {
        game.mouseDown.currentX = event.clientX; game.mouseDown.currentY = event.clientY;
        if (Math.hypot(event.clientX - game.mouseDown.startX, event.clientY - game.mouseDown.startY) > 7 && !game.placement && !game.routeMode) game.dragSelection = game.mouseDown;
      }
      if (!game.dragSelection && !game.placement && !game.routeMode) updateMapTooltip(event.clientX, event.clientY, point);
      else $('mapTooltip').classList.add('hidden');
    });
    canvas.addEventListener('mouseup', (event) => {
      if (!game) return;
      if (event.button === 1) { game.panning = null; canvas.style.cursor = ''; return; }
      if (event.button === 0 && game.routeDrawing) {
        game.routeDrawing = false;
        if (game.routeDraft.length < 2) {
          game.routeDraft = [];
          toast('按住鼠标左键拖动即可自由绘制行军路线，画好后点击右键确认出发');
        } else {
          renderSelectionPanel();
          toast('路线已绘制：点击右键确认，部队会自动沿路线行军（Esc 取消）');
        }
        return;
      }
      if (event.button !== 0 || !game.mouseDown) return;
      const down = game.mouseDown;
      game.mouseDown = null;
      if (game.dragSelection) {
        const a = screenToWorld(Math.min(down.startX, down.currentX), Math.min(down.startY, down.currentY));
        const b = screenToWorld(Math.max(down.startX, down.currentX), Math.max(down.startY, down.currentY));
        const units = game.units.filter((u) => u.nationId === playerNation().id && u.x >= a.x && u.x <= b.x && u.y >= a.y && u.y <= b.y);
        if (!down.shift) game.selected.clear();
        units.forEach((u) => game.selected.add(u.id));
        game.dragSelection = null;
        renderSelectionPanel();
        return;
      }
      handleMapClick(event.clientX, event.clientY, down.shift);
    });
    canvas.addEventListener('mouseleave', () => {
      if (!game) return;
      game.mouseDown = null; game.dragSelection = null; game.panning = null; game.routeDrawing = false;
      if (!game.globeDragMode) game.globeDrag = null;
      game.pointer = null;
      if (!game.globeDragMode) canvas.style.cursor = '';
      $('mapTooltip').classList.add('hidden');
    });
    canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (!game) return;
      if (game.placement) { cancelPlacement(); return; }
      if (game.routeMode) {
        if (game.routeDraft.length >= 2) commitRoute();
        else toast('请先按住鼠标左键在地图上自由画出路线，再点击右键确认出发');
        return;
      }
      if (game.camera.zoom <= GLOBE_ZOOM) return; // 地球/太空视图右键仅用于拖拽旋转
      const point = screenToWorld(event.clientX, event.clientY);
      addRoutePoint(point.x, point.y);
    });
    canvas.addEventListener('dblclick', (event) => {
      if (game && game.routeMode && game.routeDraft.length) { event.preventDefault(); commitRoute(); }
    });
    canvas.addEventListener('wheel', (event) => {
      if (!game) return;
      event.preventDefault();
      zoomCamera(game.camera.zoom * (event.deltaY < 0 ? 1.12 : .89), event.clientX, event.clientY);
    }, { passive: false });
    addEventListener('resize', resizeGameCanvas);
    addEventListener('keydown', (event) => {
      if (!game || $('gameScreen').classList.contains('hidden')) return;
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      if (event.code === 'KeyF') { event.preventDefault(); mergeSelectedUnits(); }
      else if (event.code === 'Space') { event.preventDefault(); togglePause(); }
      else if (event.code === 'Enter' && game.routeMode) commitRoute();
      else if (event.code === 'Escape') {
        if (!$('modalBackdrop').classList.contains('hidden')) closeModal();
        else if (game.placement) cancelPlacement();
        else if (game.globeDragMode) {
          game.globeDragMode = false; game.globeDrag = null;
          $('gameCanvas').style.cursor = '';
          toast('已退出地球拖拽模式');
        } else {
          game.routeMode = false; game.routeDraft = []; game.selected.clear();
          $('gameCanvas').classList.remove('routing');
          $$('.side-panel').forEach((p) => p.classList.add('hidden'));
          $('capitalQuickActions').classList.add('hidden');
        }
      } else if (event.code === 'KeyS' && !event.shiftKey) {
        // 在外（太空/地球视图或别国领土）按 S → 返回我方领土；在己方领土内则正常向下平移
        const zoomedOut = game.camera.zoom <= GLOBE_ZOOM;
        const cxw = game.camera.x + innerWidth / game.camera.zoom / 2;
        const cyw = game.camera.y + innerHeight / game.camera.zoom / 2;
        const ownHere = !zoomedOut && ownerAt(cxw, cyw) === playerNation().id;
        if (!ownHere) { returnToOwnTerritory(); return; }
        game.camera.y += 110 / game.camera.zoom;
        clampCamera();
      } else {
        const pan = 110 / game.camera.zoom;
        if (event.code === 'KeyW' || event.code === 'ArrowUp') game.camera.y -= pan;
        if (event.code === 'KeyS' || event.code === 'ArrowDown') game.camera.y += pan;
        if (event.code === 'KeyA' || event.code === 'ArrowLeft') game.camera.x -= pan;
        if (event.code === 'KeyD' || event.code === 'ArrowRight') game.camera.x += pan;
        clampCamera();
      }
    });
  }

  function handleMapClick(clientX, clientY, shift) {
    if (game.camera.zoom <= GLOBE_ZOOM) {
      // 太空/地球视图：发射瞄准优先 → 天体点击 → 否则逐级放大
      if (game.placement && game.placement.kind === 'satlaunch') { fireSatLaunch(clientX, clientY); return; }
      if (game.camera.zoom <= SPACE_ZOOM) {
        const cel = celestialHit(clientX, clientY);
        if (cel) { openCelestialPanel(cel); return; }
        zoomCamera(.16, clientX, clientY); return;
      }
      // 地球视图点击：反投影出世界坐标，放大定位到该领土（需卫星在轨才能识别归属）
      const hit = globeClickToWorld(clientX, clientY);
      zoomCamera(.6, clientX, clientY); // 默认先聚焦首都，下方再定位到点击点
      if (hit) {
        game.camera.x = hit.x - innerWidth / game.camera.zoom / 2;
        game.camera.y = hit.y - innerHeight / game.camera.zoom / 2;
        clampCamera();
        if (hit.owner) {
          toast(hit.owner.isPlayer ? '已回到我方领土' : `已定位：${hit.owner.country ? hit.owner.country.name : '未知'} 领土`, 'success');
        } else if (!hit.water && !game.satOrbit) {
          toast('无卫星侦察：该区域归属未知（气象卫星入轨后可识别别国领土）');
        }
      }
      return;
    }
    const point = screenToWorld(clientX, clientY);
    if (game.placement) { handlePlacement(point.x, point.y); return; }
    const pickRadius = 18 / game.camera.zoom;
    let picked = null, best = Infinity;
    for (const unit of game.units) {
      const d = dist(unit, point);
      if (d < unitRadius(unit) + 7 / game.camera.zoom && d < best) { picked = unit; best = d; }
    }
    if (picked) {
      const nation = getNation(picked.nationId);
      if (!nation.isPlayer) { openDiplomacy(nation); return; }
      const prev = selectedUnits();
      // 军队上船：选中陆军后点击己方舰船 → 装船（载重限量）
      if (picked.domain === 'sea' && picked.transportCapacity && !shift && prev.some((u) => u.domain === 'land' && u.id !== picked.id)) {
        const landUnits = prev.filter((u) => u.domain === 'land');
        picked.cargo = picked.cargo || [];
        let used = picked.cargo.reduce((s, c) => s + c.weight, 0);
        let loaded = 0;
        for (const u of landUnits) {
          const w = transportLoadWeight(u);
          if (used + w > picked.transportCapacity) break;
          picked.cargo.push({ unit: u, weight: w });
          used += w;
          game.units = game.units.filter((x) => x !== u);
          game.selected.delete(u.id);
          loaded++;
        }
        if (loaded) {
          toast(`${loaded} 支部队已登船（载重 ${used}/${picked.transportCapacity}）`, 'success');
          game.selected.clear(); game.selected.add(picked.id);
          renderSelectionPanel();
        } else toast(`船舱载重已满（上限 ${picked.transportCapacity}），无法装载更多部队`, 'error');
        return;
      }
      if (!shift) game.selected.clear();
      if (shift && game.selected.has(picked.id)) game.selected.delete(picked.id); else game.selected.add(picked.id);
      $('catalogPanel').classList.add('hidden');
      renderSelectionPanel();
      return;
    }
    const ownResearch = game.structures.find((s) => s.nationId === playerNation().id && s.type === 'research' && dist(s, point) < pickRadius + 8 / game.camera.zoom);
    if (ownResearch) { openResearchPanel(); return; }
    const ownFactory = game.structures.find((s) => s.nationId === playerNation().id && FACTORY_IDS.has(s.type) && dist(s, point) < pickRadius + 8 / game.camera.zoom);
    if (ownFactory) { openFactoryPanel(ownFactory); return; }
    const ownMissile = game.structures.find((s) => s.nationId === playerNation().id && (s.type === 'missile_pad' || s.type === 'missile_silo') && dist(s, point) < pickRadius + 8 / game.camera.zoom);
    if (ownMissile) { openMissileStructure(ownMissile); return; }
    const ownSpace = game.structures.find((s) => s.nationId === playerNation().id && (s.type === 'satellite_factory' || s.type === 'satellite_pad') && dist(s, point) < pickRadius + 8 / game.camera.zoom);
    if (ownSpace) { openSpaceStructure(ownSpace); return; }
    const ownCapital = game.structures.find((s) => s.nationId === playerNation().id && s.type === 'capital' && dist(s, point) < pickRadius);
    if (ownCapital) { showCapitalActions(ownCapital, clientX, clientY); return; }
    // 火车运兵：选中陆军后点击火车 → 上车，抵达铁路端点自动下车
    const ownRail = game.structures.find((s) => s.nationId === playerNation().id && s.type === 'rail' && s.train && dist(s.train, point) < 30 / game.camera.zoom);
    if (ownRail) { trainBoard(ownRail); return; }
    // 点击城镇企业 → 预订生产面板
    const ent = (game.enterprises || []).find((e) => dist(e, point) < pickRadius + 10 / game.camera.zoom);
    if (ent) { openEnterprisePanel(ent); return; }
    const resourcePoint = (game.resourcePoints || []).find((p) => dist(p, point) < pickRadius);
    if (resourcePoint) { claimResourcePoint(resourcePoint); return; }
    const oil = game.oilFields.find((field) => dist(field, point) < pickRadius);
    if (oil) { exploitOilField(oil); return; }
    const owner = getNation(ownerAt(point.x, point.y));
    if (owner && !owner.isPlayer) { openDiplomacy(owner); return; }
    if (!shift) {
      game.selected.clear();
      $('selectionPanel').classList.add('hidden');
      $('diplomacyPanel').classList.add('hidden');
      $('researchPanel').classList.add('hidden');
      $('factoryPanel').classList.add('hidden');
      $('unPanel').classList.add('hidden');
    }
  }

  function updateMapTooltip(clientX, clientY, point) {
    // 按需求删除：鼠标悬停地形/海洋平原介绍提示不再显示
    $('mapTooltip').classList.add('hidden');
  }

  // 地球视图点击 → 正交投影反解出世界坐标与领土归属
  function globeClickToWorld(clientX, clientY) {
    const size = Math.min(innerWidth, innerHeight) * .74; // 与 drawGlobe 的尺寸一致
    const R = size * .43, cx = innerWidth / 2, cy = innerHeight / 2;
    const nx = (clientX - cx) / R, ny = (cy - clientY) / R;
    if (nx * nx + ny * ny > 1) return null; // 点在地球外
    const lat = Math.asin(clamp(ny, -1, 1));
    const lonRel = Math.asin(clamp(nx / Math.max(.0001, Math.cos(lat)), -1, 1)); // 前半球
    const lon = lonRel - (game.globeRot || 0);
    const gx = clamp(((lon / (Math.PI * 2)) + .5) * GRID_W - .5, 0, GRID_W - .001);
    const gy = clamp(((.5 - lat / (Math.PI * .92)) * GRID_H) - .5, 0, GRID_H - .001);
    const wx = gx * CELL_W, wy = gy * CELL_H;
    const water = sampleHeight(wx, wy) <= .02;
    return { x: wx, y: wy, water, owner: water ? null : getNation(ownerAt(wx, wy)) };
  }

  // S 键：返回我方领土（太空/地球视图先回到世界视图）
  function returnToOwnTerritory() {
    if (!game) return;
    const player = playerNation();
    const target = getStructure(player.capitalId) || player.spawn;
    if (game.camera.zoom <= GLOBE_ZOOM) game.camera.zoom = .5;
    game.camera.x = target.x - innerWidth / game.camera.zoom / 2;
    game.camera.y = target.y - innerHeight / game.camera.zoom / 2;
    clampCamera();
    toast('已返回我方领土');
  }

  function zoomCamera(newZoom, screenX = innerWidth / 2, screenY = innerHeight / 2) {
    if (!game) return;
    if (game.camera.zoom <= GLOBE_ZOOM && newZoom > GLOBE_ZOOM) {
      game.camera.zoom = newZoom;
      const player = playerNation();
      const focus = getStructure(player.capitalId) || player.spawn;
      if (focus) { game.camera.x = focus.x - innerWidth / newZoom / 2; game.camera.y = focus.y - innerHeight / newZoom / 2; }
      clampCamera();
      return;
    }
    const before = screenToWorld(screenX, screenY);
    game.camera.zoom = clamp(newZoom, .03, 14); // 无限缩放：缩小进深空看行星，放大看战场细节
    game.camera.x = before.x - screenX / game.camera.zoom;
    game.camera.y = before.y - screenY / game.camera.zoom;
    clampCamera();
  }

  function centerOnCapital() {
    if (!game) return;
    const player = playerNation();
    const capital = getStructure(player.capitalId);
    const target = capital || player.spawn;
    game.camera.x = target.x - innerWidth / game.camera.zoom / 2;
    game.camera.y = target.y - innerHeight / game.camera.zoom / 2;
    clampCamera();
    if (!capital) toast('尚未建立首都，已定位到初始领地');
  }

  function togglePause() {
    if (!game) return;
    game.paused = !game.paused;
    updateGameUI();
  }

  // ============ 存档系统：退出时保存，主界面“游戏存档”可继续未完成的对局 ============
  const SAVE_KEY = 'wanYuZhengFeng-saves';

  function clearSessionWeapons() {
    for (const key of Object.keys(D.weapons || {})) {
      D.weapons[key] = D.weapons[key].filter((w) => !w.sessionUnlock);
    }
    for (let i = MISSILE_TYPES.length - 1; i >= 0; i--) {
      if (MISSILE_TYPES[i].id.startsWith('custom_missile_')) MISSILE_TYPES.splice(i, 1);
    }
  }

  // 深打包：函数/画布丢弃，Set/Int16Array 特殊标记，共享引用与循环用 __ref 处理
  function packValue(value, seen, seq) {
    if (value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return value;
    if (value === undefined || typeof value === 'function') return undefined;
    if (value instanceof Int16Array) return { t: 'i16', a: Array.from(value) };
    if (value instanceof Set) return { t: 'set', a: Array.from(value, (v) => packValue(v, seen, seq)) };
    if (value instanceof Map) return { t: 'map', a: Array.from(value, ([k, v]) => [packValue(k, seen, seq), packValue(v, seen, seq)]) };
    if (typeof HTMLCanvasElement !== 'undefined' && value instanceof HTMLCanvasElement) return undefined;
    if (typeof HTMLImageElement !== 'undefined' && value instanceof HTMLImageElement) return undefined;
    if (seen.has(value)) return { t: 'ref', id: seen.get(value) };
    const id = seq.n++;
    seen.set(value, id);
    if (Array.isArray(value)) return { t: 'arr', id, a: value.map((v) => packValue(v, seen, seq)) };
    const out = { t: 'obj', id, v: {} };
    for (const key of Object.keys(value)) {
      const packed = packValue(value[key], seen, seq);
      if (packed !== undefined) out.v[key] = packed;
    }
    return out;
  }

  function unpackValue(node, refs) {
    if (node === null || typeof node !== 'object') return node;
    if (node.t === 'i16') return Int16Array.from(node.a);
    if (node.t === 'set') return new Set(node.a.map((v) => unpackValue(v, refs)));
    if (node.t === 'map') return new Map(node.a.map(([k, v]) => [unpackValue(k, refs), unpackValue(v, refs)]));
    if (node.t === 'arr') { const arr = node.a.map((v) => unpackValue(v, refs)); refs.set(node.id, arr); return arr; }
    if (node.t === 'obj') { const obj = {}; refs.set(node.id, obj); for (const key of Object.keys(node.v)) obj[key] = unpackValue(node.v[key], refs); return obj; }
    if (node.t === 'ref') return refs.get(node.id);
    return node;
  }

  function getSaves() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || []; } catch (e) { return []; }
  }

  function saveGame() {
    if (!game) throw new Error('没有进行中的对局');
    const player = playerNation();
    const sessionWeapons = {};
    for (const key of Object.keys(D.weapons || {})) {
      const list = (D.weapons[key] || []).filter((w) => w.sessionUnlock);
      if (list.length) sessionWeapons[key] = list;
    }
    const entry = {
      v: 1,
      savedAt: Date.now(),
      nationName: (player && player.country && player.country.name) || menu.country.name,
      countryId: (player && player.country && player.country.id) || menu.country.id,
      time: Math.round(game.time),
      dayLen: game.dayLen || 600,
      size: menu.size,
      sessionWeapons,
      customMissiles: MISSILE_TYPES.filter((m) => m.id.startsWith('custom_missile_')),
      data: packValue(game, new Map(), { n: 1 })
    };
    const saves = getSaves();
    saves.unshift(entry);
    while (saves.length > 6) saves.pop();
    localStorage.setItem(SAVE_KEY, JSON.stringify(saves));
    return entry;
  }

  function saveListRow(s, i) {
    const d = new Date(s.savedAt);
    const stamp = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const gdate = new Date(1939, 8, 1 + Math.floor((s.time || 0) / (s.dayLen || 600)));
    const gstr = `${gdate.getFullYear()}.${String(gdate.getMonth() + 1).padStart(2, '0')}.${String(gdate.getDate()).padStart(2, '0')}`;
    return `<div class="save-row"><div class="save-info"><strong>${esc(s.nationName || '未知国家')}</strong><small>${s.size === 'large' ? '大队局 · 一天20分钟' : '小队局 · 一天10分钟'} · 战局日期 ${gstr} · 保存于 ${stamp}</small></div><div class="save-actions"><button class="action-btn primary save-load" data-idx="${i}">继续</button><button class="action-btn danger save-del" data-idx="${i}">删除</button></div></div>`;
  }

  function showSaveGames() {
    const saves = getSaves();
    if (!saves.length) {
      openModal(`<h2>游戏存档</h2><p class="modal-subtitle">暂无未完成的对局存档。</p><p class="command-note">在游戏中点击右上角 × 退出，选择“保存并退出”后，对局会保存在这里，下次进入游戏即可从当时的位置继续。</p><button class="action-btn primary" data-close="true" style="width:100%">知道了</button>`);
      return;
    }
    openModal(`<h2>游戏存档</h2><p class="modal-subtitle">选择一个未完成的对局，恢复到当时的样子继续玩</p><div class="save-list">${saves.map(saveListRow).join('')}</div>`);
    $$('.save-load').forEach((button) => button.addEventListener('click', () => {
      const entry = getSaves()[Number(button.dataset.idx)];
      closeModal();
      loadGame(entry);
    }));
    $$('.save-del').forEach((button) => button.addEventListener('click', () => {
      const arr = getSaves();
      arr.splice(Number(button.dataset.idx), 1);
      localStorage.setItem(SAVE_KEY, JSON.stringify(arr));
      showSaveGames();
    }));
  }

  async function loadGame(entry) {
    if (!entry || startGame.running) return;
    if (window.Lobby && !window.Lobby.ensureTimeAllowed()) return;
    startGame.running = true;
    if (window.Lobby) { window.Lobby.hideForBattle(); window.Lobby.resetBattleFlags(); }
    // 应用账号的军队外观（续玩读档同样按当前装备渲染）
    if (window.Lobby && window.Lobby.getEquip) {
      const eq = window.Lobby.getEquip();
      if (eq) { menu.unitMark = eq.mark; menu.unitTint = eq.tint; }
    }
    $('startGameBtn').disabled = true;
    closeModal();
    $('chatDrawer').classList.add('hidden');
    clearSessionWeapons();
    game = unpackValue(entry.data, new Map());
    if (!game || !game.nations) { game = null; startGame.running = false; $('startGameBtn').disabled = false; toast('存档数据损坏，无法读取', 'error'); return; }
    if (!game.victoryRule) game.victoryRule = 'territory60';
    if (window.Lobby) window.Lobby.onGameStart({ practice: !!game.practice, difficulty: menu.difficulty, mode: 'save' });
    game.rng = mulberry32(game.seed || (Date.now() % 2147483647));
    game.lastFrame = performance.now();
    game.mapTexture = null;
    game.territoryCanvas = null;
    game.globeCanvas = null;
    game.globeDirty = true;
    game.territoryDirty = true;
    game.territoryRebuiltAt = -10;
    game.globeDragMode = false; game.globeDrag = null;
    game.placement = null; game.mouseDown = null; game.dragSelection = null; game.panning = null;
    game.routeDrawing = false;
    if (!(game.selected instanceof Set)) game.selected = new Set(game.selected || []);
    if (!(game.unlockedMissiles instanceof Set)) game.unlockedMissiles = new Set(game.unlockedMissiles || ['scud']);
    if (!game.dayLen) game.dayLen = entry.dayLen || 600;
    if (!game.crew) game.crew = { tank: 0, pilot: 0, armor: 0, gunner: 0 };
    if (!game.civilOrders) game.civilOrders = [];
    if (!game.civilBoom) game.civilBoom = 0;
    if (!game.rivers && game.terrain) generateRivers(game.terrain.seed || game.seed);
    if (!game.mountainRanges) game.mountainRanges = [];
    if (entry.size) menu.size = entry.size;
    if (entry.sessionWeapons) for (const key of Object.keys(entry.sessionWeapons)) (D.weapons[key] = D.weapons[key] || []).push(...entry.sessionWeapons[key]);
    if (entry.customMissiles) MISSILE_TYPES.push(...entry.customMissiles);
    $('loadBar').classList.remove('hidden');
    $('menuScreen').style.pointerEvents = 'none';
    await renderTerrainTexture((p) => { $('loadFill').style.width = `${Math.round(p * 100)}%`; });
    $('loadBar').classList.add('hidden');
    $('menuScreen').style.pointerEvents = '';
    $('menuScreen').classList.add('hidden');
    $('lobbyScreen').classList.add('hidden');
    $('gameScreen').classList.remove('hidden');
    rebuildTerritoryCanvas();
    const player = playerNation();
    if (player && !player.country) player.country = D.countries.find((c) => c.id === entry.countryId) || D.countries[0];
    const country = (player && player.country) || D.countries[0];
    $('gameNationName').textContent = (player && player.country && player.country.name) || entry.nationName || '';
    const gameFlag = flagNode(country);
    gameFlag.id = 'gameFlag';
    $('gameFlag').replaceWith(gameFlag);
    $$('.side-panel').forEach((p) => p.classList.add('hidden'));
    $('commandDock').classList.add('hidden');
    $('commandMenuBtn').classList.remove('active');
    resizeGameCanvas();
    updateGameUI(true);
    drawMinimap();
    toast(`已读取存档：${entry.nationName || '未知国家'} · 战局恢复到保存时的状态，继续指挥！`, 'success');
    game.lastFrame = performance.now();
    requestAnimationFrame(gameLoop);
  }

  function returnToMenu() {
    closeModal();
    game = null;
    startGame.running = false;
    $('startGameBtn').disabled = false;
    $('gameScreen').classList.add('hidden');
    $('chatDrawer').classList.add('hidden');
    $('toastStack').innerHTML = '';
    if (window.Lobby && window.Lobby.isActive()) {
      window.Lobby.enterLobby(); // 结算/退出后回到大厅
    } else {
      $('menuScreen').classList.remove('hidden');
      renderCountries();
      renderSelectedNation();
    }
  }

  initMenu();
  bindGameEvents();
  setBotCount(menu.bots);
  window.__warSmoke = () => game;
  // 大厅系统调用的对局接口
  window.__gameAPI = {
    startGame: () => startGame(),
    showSaves: () => showSaveGames(),
    returnToMenu: () => returnToMenu(),
    rerenderMenu: () => { renderCountries(); renderSelectedNation(); renderModes(); renderMaps(); },
    pause: (v = true) => { if (game) { game.paused = v; updateGameUI(); } },
    resume: () => { if (game) { game.paused = false; game.lastFrame = performance.now(); updateGameUI(); } },
    isPaused: () => !!game && game.paused,
    isBattleActive: () => !!game,
    getBattleInfo: () => game ? { practice: !!game.practice, victoryRule: game.victoryRule, time: game.time } : null,
    configure: (o = {}) => {
      if (o.bots != null) setBotCount(o.bots);
      if (o.difficulty) {
        menu.difficulty = o.difficulty;
        $$('#difficultyPicker button').forEach((b) => b.classList.toggle('active', b.dataset.value === o.difficulty));
      }
      if (o.mapId) {
        const map = D.maps.find((m) => m.id === o.mapId);
        if (map) { menu.map = map; $('mapDescription').textContent = map.desc; renderMaps(); }
      }
      menu.victoryRule = o.victoryRule || 'territory60';
      menu.timeLimit = o.timeLimit || 0;
      menu.practice = !!o.practice;
    },
    toast: (m, t) => toast(m, t),
    // 对局内辅助：导弹存入 / 打开发射设施（供验收测试与调试使用）
    storeMissile: (structureId, missileId) => {
      if (!game) return null;
      const s = game.structures.find((x) => x.id === structureId);
      if (!s) return null;
      storeMissileInto(s, { id: missileId, missileId });
      return { loaded: (s.loadedMissiles || []).length, gold: playerNation().gold, msg: s.loadedMissiles.length ? 'stored' : 'failed' };
    },
    openLauncher: (structureId) => {
      if (!game) return false;
      const s = game.structures.find((x) => x.id === structureId);
      if (!s) return false;
      openMissileStructure(s);
      return true;
    },
    mapClick: (x, y) => { if (!game) return false; handleMapClick(x, y, false); return true; },
    // 验收辅助：单位外形 / 人员编制 / 产业链 / 面板
    vehKind: (u) => vehicleKind(u || {}),
    openCivil: () => { openCivilPanel(); return true; },
    finance: () => nationFinance(playerNation()),
    orderCivil: (indId, gi, qty) => {
      const ind = CIVIL_INDUSTRIES.find((i) => i.id === indId);
      if (!ind) return false;
      orderCivil(ind, Number(gi) || 0, Number(qty) || 1);
      return true;
    },
    debugRivers: () => {
      if (!game || !game.terrain) return null;
      const t = game.terrain, stride = GRID_W + 1;
      let water = 0, mountain = 0, mHigh = 0;
      for (let gy = 0; gy <= GRID_H; gy++) for (let gx = 0; gx <= GRID_W; gx++) {
        const i = gy * stride + gx;
        if (t.types[i] === 'water') water++;
        if (t.types[i] === 'mountain') { mountain++; if (t.heights[i] > .42) mHigh++; }
      }
      return { water, mountain, mHigh, rivers: (game.rivers || []).length };
    },
    openCatalog: (panel) => { if (!game) return false; openCatalog(panel); return true; },
    trainCrew: (role) => { if (!game) return null; trainCrew(role); return (game.crew || {})[role] || 0; },
    tryProduce: (item) => {
      if (!game) return null;
      const p = playerNation();
      const u = createUnit(item, p, p.spawn.x + 40, p.spawn.y + 40, true, true);
      return u ? { id: u.id, crewOk: u.crewOk, crewRole: u.crewRole, kind: vehicleKind(u) } : null;
    },
    addBuilding: (type) => {
      if (!game) return false;
      const p = playerNation();
      game.structures.push({ id: `structure-${game.structureSerial++}`, type, nationId: p.id, x: p.spawn.x - 70, y: p.spawn.y - 70, hp: 600, maxHp: 600 });
      return true;
    },
    selectUnits: (ids) => { if (!game) return false; game.selected = new Set(ids); return true; },
    orderSelected: (x, y) => { if (!game) return false; addRoutePoint(x, y); return true; }
  };
  // 切回前台时重置计时基准，避免后台时间被计入战斗
  document.addEventListener('visibilitychange', () => { if (game) game.lastFrame = performance.now(); });
})();
