// 万域争锋 · 多语言模块：260 个国家/地区语言选择 + 界面实时翻译
(() => {
  'use strict';
  const DICTS = window.WYZF_LANG_DICTS || {};
  const STORE_KEY = 'wyzf-lang';
  const RTL = ['ar', 'he', 'fa', 'ur'];
  // 各语言的「选择语言」原文（显示在每个国家国旗上）
  const LANG_LABEL = {
    zh: '选择语言', 'zh-TW': '選擇語言', en: 'Select Language', ja: '言語を選択', ko: '언어 선택',
    mn: 'Хэл сонгох', hi: 'भाषा चुनें', ur: 'زبان منتخب کریں', bn: 'ভাষা নির্বাচন করুন', si: 'භාෂාව තෝරන්න',
    ne: 'भाषा छान्नुहोस्', dz: 'སྐད་ཡིག་འདེམས་རོགས།', dv: 'ބަސް ނަގާ', fa: 'انتخاب زبان', ar: 'اختر اللغة',
    he: 'בחר שפה', tr: 'Dil seçin', el: 'Επιλογή γλώσσας', ka: 'აირჩიეთ ენა', hy: 'Ընտրել լեզուն',
    az: 'Dil seçin', kk: 'Тілді таңдаңыз', uz: 'Tilni tanlang', tk: 'Dili saýlaň', ky: 'Тилди тандаңыз',
    tg: 'Забонро интихоб кунед', th: 'เลือกภาษา', vi: 'Chọn ngôn ngữ', lo: 'ເລືອກພາສາ', km: 'ជ្រើសរើសភាសា',
    my: 'ဘာသာစကားရွေးပါ', ms: 'Pilih Bahasa', id: 'Pilih Bahasa', tl: 'Pumili ng Wika', pt: 'Selecionar idioma',
    fr: 'Choisir la langue', de: 'Sprache auswählen', it: 'Seleziona lingua', es: 'Seleccionar idioma', nl: 'Taal kiezen',
    da: 'Vælg sprog', no: 'Velg språk', sv: 'Välj språk', fi: 'Valitse kieli', is: 'Veldu tungumál',
    pl: 'Wybierz język', cs: 'Vyberte jazyk', sk: 'Vyberte jazyk', hu: 'Nyelv kiválasztása', ro: 'Alege limba',
    bg: 'Изберете език', hr: 'Odaberite jezik', sl: 'Izberite jezik', sr: 'Изаберите језик', bs: 'Odaberite jezik',
    mk: 'Изберете јазик', sq: 'Zgjidh gjuhën', et: 'Valige keel', lv: 'Izvēlieties valodu', lt: 'Pasirinkite kalbą',
    be: 'Выбраць мову', uk: 'Вибрати мову', ru: 'Выбрать язык', mt: 'Agħżel il-lingwa', ca: "Selecciona l'idioma",
    fo: 'Vel eitt mál', am: 'ቋንቋ ይምረጡ', so: 'Dooro luuqadda', sw: 'Chagua lugha', rw: 'Hitamo ururimi', mg: 'Safidio ny fiteny'
  };
  const LANG_NAME = {
    zh: '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語', ko: '한국어', mn: 'Монгол', hi: 'हिन्दी',
    ur: 'اردو', bn: 'বাংলা', si: 'සිංහල', ne: 'नेपाली', dz: 'རྫོང་ཁ', dv: 'ދިވެހި', fa: 'فارسی', ar: 'العربية',
    he: 'עברית', tr: 'Türkçe', el: 'Ελληνικά', ka: 'ქართული', hy: 'Հայերեն', az: 'Azərbaycanca', kk: 'Қазақша',
    uz: "Oʻzbekcha", tk: 'Türkmençe', ky: 'Кыргызча', tg: 'Тоҷикӣ', th: 'ไทย', vi: 'Tiếng Việt', lo: 'ລາວ',
    km: 'ខ្មែរ', my: 'မြန်မာ', ms: 'Bahasa Melayu', id: 'Bahasa Indonesia', tl: 'Filipino', pt: 'Português',
    fr: 'Français', de: 'Deutsch', it: 'Italiano', es: 'Español', nl: 'Nederlands', da: 'Dansk', no: 'Norsk',
    sv: 'Svenska', fi: 'Suomi', is: 'Íslenska', pl: 'Polski', cs: 'Čeština', sk: 'Slovenčina', hu: 'Magyar',
    ro: 'Română', bg: 'Български', hr: 'Hrvatski', sl: 'Slovenščina', sr: 'Српски', bs: 'Bosanski', mk: 'Македонски',
    sq: 'Shqip', et: 'Eesti', lv: 'Latviešu', lt: 'Lietuvių', be: 'Беларуская', uk: 'Українська', ru: 'Русский',
    mt: 'Malti', ca: 'Català', fo: 'Føroyskt', am: 'አማርኛ', so: 'Soomaali', sw: 'Kiswahili', rw: 'Kinyarwanda', mg: 'Malagasy'
  };
  // 260 个国家与地区：[国旗代码, 语言代码, 英文名]
  const COUNTRIES = [
    ['cn', 'zh', 'China'], ['jp', 'ja', 'Japan'], ['kr', 'ko', 'South Korea'], ['kp', 'ko', 'North Korea'], ['mn', 'mn', 'Mongolia'], ['in', 'hi', 'India'],
    ['pk', 'ur', 'Pakistan'], ['bd', 'bn', 'Bangladesh'], ['lk', 'si', 'Sri Lanka'], ['np', 'ne', 'Nepal'], ['bt', 'dz', 'Bhutan'], ['mv', 'dv', 'Maldives'],
    ['af', 'fa', 'Afghanistan'], ['ir', 'fa', 'Iran'], ['iq', 'ar', 'Iraq'], ['sa', 'ar', 'Saudi Arabia'], ['ae', 'ar', 'United Arab Emirates'], ['qa', 'ar', 'Qatar'],
    ['kw', 'ar', 'Kuwait'], ['bh', 'ar', 'Bahrain'], ['om', 'ar', 'Oman'], ['ye', 'ar', 'Yemen'], ['jo', 'ar', 'Jordan'], ['lb', 'ar', 'Lebanon'],
    ['sy', 'ar', 'Syria'], ['il', 'he', 'Israel'], ['ps', 'ar', 'Palestine'], ['tr', 'tr', 'Turkey'], ['cy', 'el', 'Cyprus'], ['ge', 'ka', 'Georgia'],
    ['am', 'hy', 'Armenia'], ['az', 'az', 'Azerbaijan'], ['kz', 'kk', 'Kazakhstan'], ['uz', 'uz', 'Uzbekistan'], ['tm', 'tk', 'Turkmenistan'], ['kg', 'ky', 'Kyrgyzstan'],
    ['tj', 'tg', 'Tajikistan'], ['th', 'th', 'Thailand'], ['vn', 'vi', 'Vietnam'], ['la', 'lo', 'Laos'], ['kh', 'km', 'Cambodia'], ['mm', 'my', 'Myanmar'],
    ['my', 'ms', 'Malaysia'], ['sg', 'en', 'Singapore'], ['id', 'id', 'Indonesia'], ['ph', 'tl', 'Philippines'], ['bn', 'ms', 'Brunei'], ['tl', 'pt', 'Timor-Leste'],
    ['gb', 'en', 'United Kingdom'], ['fr', 'fr', 'France'], ['de', 'de', 'Germany'], ['it', 'it', 'Italy'], ['es', 'es', 'Spain'], ['pt', 'pt', 'Portugal'],
    ['nl', 'nl', 'Netherlands'], ['be', 'nl', 'Belgium'], ['lu', 'fr', 'Luxembourg'], ['ch', 'de', 'Switzerland'], ['at', 'de', 'Austria'], ['ie', 'en', 'Ireland'],
    ['dk', 'da', 'Denmark'], ['no', 'no', 'Norway'], ['se', 'sv', 'Sweden'], ['fi', 'fi', 'Finland'], ['is', 'is', 'Iceland'], ['pl', 'pl', 'Poland'],
    ['cz', 'cs', 'Czechia'], ['sk', 'sk', 'Slovakia'], ['hu', 'hu', 'Hungary'], ['ro', 'ro', 'Romania'], ['bg', 'bg', 'Bulgaria'], ['gr', 'el', 'Greece'],
    ['hr', 'hr', 'Croatia'], ['si', 'sl', 'Slovenia'], ['rs', 'sr', 'Serbia'], ['ba', 'bs', 'Bosnia and Herzegovina'], ['me', 'sr', 'Montenegro'], ['mk', 'mk', 'North Macedonia'],
    ['al', 'sq', 'Albania'], ['ee', 'et', 'Estonia'], ['lv', 'lv', 'Latvia'], ['lt', 'lt', 'Lithuania'], ['by', 'be', 'Belarus'], ['ua', 'uk', 'Ukraine'],
    ['md', 'ro', 'Moldova'], ['ru', 'ru', 'Russia'], ['mt', 'mt', 'Malta'], ['mc', 'fr', 'Monaco'], ['ad', 'ca', 'Andorra'], ['sm', 'it', 'San Marino'],
    ['li', 'de', 'Liechtenstein'], ['va', 'it', 'Vatican City'], ['xk', 'sq', 'Kosovo'], ['fo', 'fo', 'Faroe Islands'], ['gi', 'en', 'Gibraltar'], ['gg', 'en', 'Guernsey'],
    ['je', 'en', 'Jersey'], ['im', 'en', 'Isle of Man'], ['ax', 'sv', 'Åland Islands'], ['sj', 'no', 'Svalbard'], ['cw', 'nl', 'Curaçao'], ['sx', 'nl', 'Sint Maarten'],
    ['bq', 'nl', 'Bonaire'], ['bl', 'fr', 'Saint Barthélemy'], ['mf', 'fr', 'Saint Martin'], ['gp', 'fr', 'Guadeloupe'], ['mq', 'fr', 'Martinique'], ['gf', 'fr', 'French Guiana'],
    ['re', 'fr', 'Réunion'], ['yt', 'fr', 'Mayotte'], ['pm', 'fr', 'Saint Pierre and Miquelon'], ['wf', 'fr', 'Wallis and Futuna'], ['pf', 'fr', 'French Polynesia'], ['nc', 'fr', 'New Caledonia'],
    ['tf', 'fr', 'French Southern Territories'], ['cp', 'fr', 'Clipperton Island'], ['ck', 'en', 'Cook Islands'], ['nu', 'en', 'Niue'], ['tk', 'en', 'Tokelau'], ['as', 'en', 'American Samoa'],
    ['gu', 'en', 'Guam'], ['mp', 'en', 'Northern Mariana Islands'], ['cx', 'en', 'Christmas Island'], ['cc', 'en', 'Cocos Islands'], ['nf', 'en', 'Norfolk Island'], ['io', 'en', 'British Indian Ocean Territory'],
    ['sh', 'en', 'Saint Helena'], ['fk', 'en', 'Falkland Islands'], ['gs', 'en', 'South Georgia'], ['pn', 'en', 'Pitcairn Islands'], ['um', 'en', 'U.S. Minor Outlying Islands'], ['dg', 'en', 'Diego Garcia'],
    ['ac', 'en', 'Ascension'], ['ta', 'en', 'Tristan da Cunha'], ['ic', 'es', 'Canary Islands'], ['ea', 'es', 'Ceuta and Melilla'], ['vi', 'en', 'U.S. Virgin Islands'], ['vg', 'en', 'British Virgin Islands'],
    ['ai', 'en', 'Anguilla'], ['ms', 'en', 'Montserrat'], ['tc', 'en', 'Turks and Caicos'], ['bm', 'en', 'Bermuda'], ['tw', 'zh-TW', 'Taiwan'], ['hk', 'zh-TW', 'Hong Kong'],
    ['mo', 'zh-TW', 'Macau'], ['aq', 'en', 'Antarctica'], ['gb-eng', 'en', 'England'], ['gb-sct', 'en', 'Scotland'], ['gb-wls', 'en', 'Wales'], ['gb-nir', 'en', 'Northern Ireland'],
    ['hm', 'en', 'Heard and McDonald Islands'], ['bv', 'en', 'Bouvet Island'], ['eu', 'en', 'European Union'],
    ['eg', 'ar', 'Egypt'], ['ly', 'ar', 'Libya'], ['tn', 'ar', 'Tunisia'], ['dz', 'ar', 'Algeria'], ['ma', 'ar', 'Morocco'], ['eh', 'ar', 'Western Sahara'],
    ['sd', 'ar', 'Sudan'], ['ss', 'en', 'South Sudan'], ['et', 'am', 'Ethiopia'], ['er', 'ar', 'Eritrea'], ['dj', 'ar', 'Djibouti'], ['so', 'so', 'Somalia'],
    ['ke', 'sw', 'Kenya'], ['ug', 'en', 'Uganda'], ['tz', 'sw', 'Tanzania'], ['rw', 'rw', 'Rwanda'], ['bi', 'fr', 'Burundi'], ['cd', 'fr', 'DR Congo'],
    ['cg', 'fr', 'Republic of the Congo'], ['cf', 'fr', 'Central African Republic'], ['cm', 'fr', 'Cameroon'], ['ng', 'en', 'Nigeria'], ['ne', 'fr', 'Niger'], ['td', 'fr', 'Chad'],
    ['sn', 'fr', 'Senegal'], ['gm', 'en', 'Gambia'], ['gw', 'pt', 'Guinea-Bissau'], ['gn', 'fr', 'Guinea'], ['sl', 'en', 'Sierra Leone'], ['lr', 'en', 'Liberia'],
    ['gh', 'en', 'Ghana'], ['tg', 'fr', 'Togo'], ['bj', 'fr', 'Benin'], ['bf', 'fr', 'Burkina Faso'], ['ml', 'fr', 'Mali'], ['mr', 'ar', 'Mauritania'],
    ['cv', 'pt', 'Cape Verde'], ['st', 'pt', 'São Tomé and Príncipe'], ['gq', 'es', 'Equatorial Guinea'], ['ga', 'fr', 'Gabon'], ['ao', 'pt', 'Angola'], ['zm', 'en', 'Zambia'],
    ['mw', 'en', 'Malawi'], ['mz', 'pt', 'Mozambique'], ['zw', 'en', 'Zimbabwe'], ['bw', 'en', 'Botswana'], ['na', 'en', 'Namibia'], ['za', 'en', 'South Africa'],
    ['ls', 'en', 'Lesotho'], ['sz', 'en', 'Eswatini'], ['mg', 'mg', 'Madagascar'], ['mu', 'en', 'Mauritius'], ['sc', 'fr', 'Seychelles'], ['km', 'ar', 'Comoros'],
    ['us', 'en', 'United States'], ['ca', 'en', 'Canada'], ['mx', 'es', 'Mexico'], ['gt', 'es', 'Guatemala'], ['bz', 'en', 'Belize'], ['sv', 'es', 'El Salvador'],
    ['hn', 'es', 'Honduras'], ['ni', 'es', 'Nicaragua'], ['cr', 'es', 'Costa Rica'], ['pa', 'es', 'Panama'], ['cu', 'es', 'Cuba'], ['jm', 'en', 'Jamaica'],
    ['ht', 'fr', 'Haiti'], ['do', 'es', 'Dominican Republic'], ['bs', 'en', 'Bahamas'], ['bb', 'en', 'Barbados'], ['tt', 'en', 'Trinidad and Tobago'], ['dm', 'en', 'Dominica'],
    ['lc', 'en', 'Saint Lucia'], ['vc', 'en', 'Saint Vincent'], ['gd', 'en', 'Grenada'], ['ag', 'en', 'Antigua and Barbuda'], ['kn', 'en', 'Saint Kitts and Nevis'], ['co', 'es', 'Colombia'],
    ['ve', 'es', 'Venezuela'], ['gy', 'en', 'Guyana'], ['sr', 'nl', 'Suriname'], ['br', 'pt', 'Brazil'], ['ec', 'es', 'Ecuador'], ['pe', 'es', 'Peru'],
    ['bo', 'es', 'Bolivia'], ['py', 'es', 'Paraguay'], ['uy', 'es', 'Uruguay'], ['ar', 'es', 'Argentina'], ['cl', 'es', 'Chile'], ['gl', 'da', 'Greenland'],
    ['pr', 'es', 'Puerto Rico'], ['aw', 'nl', 'Aruba'], ['ky', 'en', 'Cayman Islands'], ['au', 'en', 'Australia'], ['nz', 'en', 'New Zealand'], ['pg', 'en', 'Papua New Guinea'],
    ['fj', 'en', 'Fiji'], ['sb', 'en', 'Solomon Islands'], ['vu', 'en', 'Vanuatu'], ['ws', 'en', 'Samoa'], ['to', 'en', 'Tonga'], ['tv', 'en', 'Tuvalu'],
    ['ki', 'en', 'Kiribati'], ['nr', 'en', 'Nauru'], ['pw', 'en', 'Palau'], ['fm', 'en', 'Micronesia'], ['mh', 'en', 'Marshall Islands']
  ];

  const state = { lang: 'zh', country: 'cn', dict: null, rules: [] };
  const hasCJK = (s) => /[\u4e00-\u9fff]/.test(s);
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function loadSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (raw && typeof raw.lang === 'string' && (raw.lang === 'zh' || DICTS[raw.lang] || raw.lang === 'zh-TW')) {
        state.lang = raw.lang; state.country = raw.country || 'cn';
      }
    } catch (e) { /* ignore */ }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ lang: state.lang, country: state.country })); } catch (e) { /* ignore */ }
  }
  function dictFor(lang) {
    if (lang === 'zh') return null;
    return DICTS[lang] || DICTS.en || {};
  }
  function setDict(lang) {
    state.dict = dictFor(lang);
    state.rules = [];
    if (!state.dict) return;
    for (const k of Object.keys(state.dict)) {
      if (k.indexOf('{n}') === -1) continue;
      const re = new RegExp('^' + escRe(k).replace(/\\\{n\\\}/g, '(\\d[\\d,]*)') + '$');
      state.rules.push([re, state.dict[k]]);
    }
  }
  function t(zh) {
    if (state.lang === 'zh' || !state.dict) return zh;
    if (Object.prototype.hasOwnProperty.call(state.dict, zh)) return state.dict[zh];
    for (const [re, val] of state.rules) {
      const m = zh.match(re);
      if (m) {
        let out = val;
        for (let i = 1; i < m.length; i++) out = out.replace('{n}', m[i]);
        return out;
      }
    }
    return zh;
  }

  // ---------- DOM 实时翻译（含动态插入内容） ----------
  const TEXT_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const origText = new WeakMap();
  const setText = new WeakMap();
  const origAttr = new WeakMap();
  const setAttr = new WeakMap();

  function translateTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    const cur = node.nodeValue;
    if (cur == null) return;
    let orig = origText.get(node);
    const last = setText.get(node);
    if (orig === undefined || (cur !== last && cur !== orig)) {
      if (!hasCJK(cur)) { origText.delete(node); setText.delete(node); return; }
      orig = cur;
      origText.set(node, orig);
    }
    const trimmed = orig.trim();
    if (!trimmed) return;
    const idx = orig.indexOf(trimmed);
    const lead = orig.slice(0, idx);
    const tail = orig.slice(idx + trimmed.length);
    const out = state.lang === 'zh' ? trimmed : t(trimmed);
    const next = lead + out + tail;
    if (next !== cur) { node.nodeValue = next; setText.set(node, next); }
    else if (last === undefined) setText.set(node, next);
  }
  function translateElAttrs(el) {
    if (!el || el.nodeType !== 1) return;
    let om = origAttr.get(el);
    let sm = setAttr.get(el);
    for (const attr of TEXT_ATTRS) {
      const cur = el.getAttribute(attr);
      if (cur == null) continue;
      if (!om) { om = {}; origAttr.set(el, om); }
      if (!sm) { sm = {}; setAttr.set(el, sm); }
      let orig = om[attr];
      const last = sm[attr];
      if (orig === undefined || (cur !== last && cur !== orig)) {
        if (!hasCJK(cur)) continue;
        orig = cur;
        om[attr] = orig;
      }
      const out = state.lang === 'zh' ? orig : t(orig);
      if (out !== cur) { el.setAttribute(attr, out); sm[attr] = out; }
      else if (last === undefined) sm[attr] = out;
    }
  }
  function skipEl(el) {
    return el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.id === 'langGrid' || el.hasAttribute('data-no-i18n');
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { translateTextNode(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    const start = root.nodeType === 9 ? root.body : root;
    if (!start) return;
    if (start.nodeType === 1) {
      if (skipEl(start)) return;
      translateElAttrs(start);
    }
    const w = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 1) return skipEl(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n = w.nextNode();
    while (n) {
      if (n.nodeType === 3) translateTextNode(n); else translateElAttrs(n);
      n = w.nextNode();
    }
  }
  let pendingNodes = [];
  let scheduled = false;
  function flush() {
    scheduled = false;
    if (state.lang === 'zh') { pendingNodes = []; return; }
    const items = pendingNodes.splice(0);
    for (const it of items) {
      try {
        if (it.nodeType === 3) { if (it.parentElement) translateTextNode(it); }
        else if (it.nodeType === 1 && it.isConnected) walk(it);
      } catch (e) { /* ignore */ }
    }
  }
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach((n) => { if (n.nodeType === 1 || n.nodeType === 3) pendingNodes.push(n); });
      else pendingNodes.push(r.target);
    }
    if (!scheduled) { scheduled = true; requestAnimationFrame(flush); }
  });

  // ---------- 应用语言 ----------
  function apply(lang, country, silent) {
    if (lang !== 'zh' && !DICTS[lang]) lang = 'en';
    state.lang = lang;
    if (country) state.country = country;
    setDict(lang);
    try { document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang; document.documentElement.dir = RTL.indexOf(lang) !== -1 ? 'rtl' : 'ltr'; } catch (e) { /* ignore */ }
    // 游戏内国家名称：非中文界面使用英文名，中文界面恢复中文名
    try {
      const D = window.GAME_DATA;
      if (D && D.countries) {
        D.countries.forEach((c) => {
          if (c.zh === undefined) c.zh = c.name;
          c.name = (lang === 'zh' || lang === 'zh-TW') ? c.zh : c.en;
        });
      }
    } catch (e) { /* ignore */ }
    try { walk(document.body); } catch (e) { /* ignore */ }
    try {
      document.title = lang === 'zh' ? '万域争锋 · 全球战略指挥' : (t('万域争锋') + ' · ' + t('全球战略指挥系统'));
    } catch (e) { /* ignore */ }
    try { if (window.__gameAPI && window.__gameAPI.rerenderMenu) window.__gameAPI.rerenderMenu(); } catch (e) { /* ignore */ }
    if (!silent) save();
    updatePickerTexts();
  }

  // ---------- 语言选择界面 ----------
  const $ = (id) => document.getElementById(id);
  let gridBuilt = false;
  let pickerOpen = false;

  function buildGrid() {
    if (gridBuilt) return;
    gridBuilt = true;
    const grid = $('langGrid');
    if (!grid) return;
    const frag = document.createDocumentFragment();
    COUNTRIES.forEach(([code, lang, en]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lang-card';
      btn.dataset.code = code;
      btn.dataset.lang = lang;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', 'false');
      btn.title = `${en} · ${LANG_NAME[lang] || lang}`;
      const label = LANG_LABEL[lang] || 'Select Language';
      const flag = document.createElement('span');
      flag.className = 'lang-flag';
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = code.toUpperCase();
      img.src = `https://flagcdn.com/w80/${code}.png`;
      img.onerror = () => { img.remove(); };
      flag.appendChild(img);
      const txt = document.createElement('span');
      txt.className = 'lang-phrase';
      txt.dir = RTL.indexOf(lang) !== -1 ? 'rtl' : 'ltr';
      txt.textContent = label;
      const nm = document.createElement('small');
      nm.className = 'lang-native';
      nm.textContent = LANG_NAME[lang] || lang;
      btn.append(flag, txt, nm);
      btn.addEventListener('click', () => selectCountry(code, lang));
      frag.appendChild(btn);
    });
    grid.appendChild(frag);
  }
  function selectCountry(code, lang) {
    state.country = code;
    apply(lang, code, false);
    markSelected();
  }
  function markSelected() {
    const grid = $('langGrid');
    if (!grid) return;
    grid.querySelectorAll('.lang-card').forEach((b) => {
      const on = b.dataset.code === state.country;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
  function updatePickerTexts() {
    const confirm = $('langConfirm');
    if (confirm) confirm.textContent = t('进入游戏');
    const current = $('langCurrent');
    if (current) {
      const c = COUNTRIES.find((x) => x[0] === state.country) || COUNTRIES[0];
      current.textContent = `${c[2]} · ${LANG_NAME[c[1]] || c[1]}`;
    }
  }
  function filterGrid() {
    const input = $('langSearch');
    const q = input ? input.value.trim().toLowerCase() : '';
    const grid = $('langGrid');
    if (!grid) return;
    grid.querySelectorAll('.lang-card').forEach((b) => {
      if (!q) { b.classList.remove('hidden'); return; }
      const lang = b.dataset.lang;
      const hay = `${b.dataset.code} ${b.title} ${b.querySelector('.lang-phrase').textContent} ${b.querySelector('.lang-native').textContent}`.toLowerCase();
      b.classList.toggle('hidden', hay.indexOf(q) === -1);
    });
  }
  function openPicker(onDone) {
    buildGrid();
    const screen = $('langScreen');
    if (!screen) return;
    pickerOpen = true;
    screen.classList.remove('hidden');
    markSelected();
    updatePickerTexts();
    const search = $('langSearch');
    if (search) { search.value = ''; filterGrid(); }
    const confirm = $('langConfirm');
    if (confirm) {
      confirm.onclick = () => {
        pickerOpen = false;
        screen.classList.add('hidden');
        if (typeof onDone === 'function') onDone();
      };
    }
    const sel = $('langGrid').querySelector('.lang-card.selected');
    if (sel && sel.scrollIntoView) { try { sel.scrollIntoView({ block: 'center' }); } catch (e) { /* ignore */ } }
  }
  function bindPicker() {
    const search = $('langSearch');
    if (search) search.addEventListener('input', filterGrid);
    // 语言选择页自身也参与翻译（网格除外）
    const screen = $('langScreen');
    if (screen) { try { walk(screen); } catch (e) { /* ignore */ } }
  }

  // ---------- 启动 ----------
  loadSaved();
  bindPicker();
  if (state.lang !== 'zh') apply(state.lang, state.country, true);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: TEXT_ATTRS });
  // 进入游戏后首先显示语言选择页（每次进入都可重新选择）
  openPicker();

  window.WYZF_LANG = {
    apply, open: openPicker, t,
    current: () => ({ lang: state.lang, country: state.country }),
    isChinese: () => state.lang === 'zh' || state.lang === 'zh-TW',
    countries: COUNTRIES,
    labels: LANG_LABEL,
    names: LANG_NAME,
    dicts: DICTS,
    retranslate: () => { walk(document.body); },
    close: () => { const s = $('langScreen'); if (s) s.classList.add('hidden'); pickerOpen = false; }
  };
})();
