(function () {
  'use strict';

  // 206 个国家与地区（id, 中文名, 英文名, 大区）
  const countryRows = [
    ['cn', '中国', 'China', '亚洲'], ['jp', '日本', 'Japan', '亚洲'], ['kr', '韩国', 'South Korea', '亚洲'],
    ['kp', '朝鲜', 'North Korea', '亚洲'], ['mn', '蒙古', 'Mongolia', '亚洲'], ['in', '印度', 'India', '亚洲'],
    ['pk', '巴基斯坦', 'Pakistan', '亚洲'], ['bd', '孟加拉国', 'Bangladesh', '亚洲'], ['lk', '斯里兰卡', 'Sri Lanka', '亚洲'],
    ['np', '尼泊尔', 'Nepal', '亚洲'], ['bt', '不丹', 'Bhutan', '亚洲'], ['mv', '马尔代夫', 'Maldives', '亚洲'],
    ['af', '阿富汗', 'Afghanistan', '亚洲'], ['ir', '伊朗', 'Iran', '亚洲'], ['iq', '伊拉克', 'Iraq', '亚洲'],
    ['sa', '沙特阿拉伯', 'Saudi Arabia', '亚洲'], ['ae', '阿联酋', 'United Arab Emirates', '亚洲'], ['qa', '卡塔尔', 'Qatar', '亚洲'],
    ['kw', '科威特', 'Kuwait', '亚洲'], ['bh', '巴林', 'Bahrain', '亚洲'], ['om', '阿曼', 'Oman', '亚洲'],
    ['ye', '也门', 'Yemen', '亚洲'], ['jo', '约旦', 'Jordan', '亚洲'], ['lb', '黎巴嫩', 'Lebanon', '亚洲'],
    ['sy', '叙利亚', 'Syria', '亚洲'], ['il', '以色列', 'Israel', '亚洲'], ['ps', '巴勒斯坦', 'Palestine', '亚洲'],
    ['tr', '土耳其', 'Turkey', '亚洲'], ['cy', '塞浦路斯', 'Cyprus', '亚洲'], ['ge', '格鲁吉亚', 'Georgia', '亚洲'],
    ['am', '亚美尼亚', 'Armenia', '亚洲'], ['az', '阿塞拜疆', 'Azerbaijan', '亚洲'], ['kz', '哈萨克斯坦', 'Kazakhstan', '亚洲'],
    ['uz', '乌兹别克斯坦', 'Uzbekistan', '亚洲'], ['tm', '土库曼斯坦', 'Turkmenistan', '亚洲'], ['kg', '吉尔吉斯斯坦', 'Kyrgyzstan', '亚洲'],
    ['tj', '塔吉克斯坦', 'Tajikistan', '亚洲'], ['th', '泰国', 'Thailand', '亚洲'], ['vn', '越南', 'Vietnam', '亚洲'],
    ['la', '老挝', 'Laos', '亚洲'], ['kh', '柬埔寨', 'Cambodia', '亚洲'], ['mm', '缅甸', 'Myanmar', '亚洲'],
    ['my', '马来西亚', 'Malaysia', '亚洲'], ['sg', '新加坡', 'Singapore', '亚洲'], ['id', '印度尼西亚', 'Indonesia', '亚洲'],
    ['ph', '菲律宾', 'Philippines', '亚洲'], ['bn', '文莱', 'Brunei', '亚洲'], ['tl', '东帝汶', 'Timor-Leste', '亚洲'],

    ['gb', '英国', 'United Kingdom', '欧洲'], ['fr', '法国', 'France', '欧洲'], ['de', '德国', 'Germany', '欧洲'],
    ['it', '意大利', 'Italy', '欧洲'], ['es', '西班牙', 'Spain', '欧洲'], ['pt', '葡萄牙', 'Portugal', '欧洲'],
    ['nl', '荷兰', 'Netherlands', '欧洲'], ['be', '比利时', 'Belgium', '欧洲'], ['lu', '卢森堡', 'Luxembourg', '欧洲'],
    ['ch', '瑞士', 'Switzerland', '欧洲'], ['at', '奥地利', 'Austria', '欧洲'], ['ie', '爱尔兰', 'Ireland', '欧洲'],
    ['dk', '丹麦', 'Denmark', '欧洲'], ['no', '挪威', 'Norway', '欧洲'], ['se', '瑞典', 'Sweden', '欧洲'],
    ['fi', '芬兰', 'Finland', '欧洲'], ['is', '冰岛', 'Iceland', '欧洲'], ['pl', '波兰', 'Poland', '欧洲'],
    ['cz', '捷克', 'Czechia', '欧洲'], ['sk', '斯洛伐克', 'Slovakia', '欧洲'], ['hu', '匈牙利', 'Hungary', '欧洲'],
    ['ro', '罗马尼亚', 'Romania', '欧洲'], ['bg', '保加利亚', 'Bulgaria', '欧洲'], ['gr', '希腊', 'Greece', '欧洲'],
    ['hr', '克罗地亚', 'Croatia', '欧洲'], ['si', '斯洛文尼亚', 'Slovenia', '欧洲'], ['rs', '塞尔维亚', 'Serbia', '欧洲'],
    ['ba', '波黑', 'Bosnia and Herzegovina', '欧洲'], ['me', '黑山', 'Montenegro', '欧洲'], ['mk', '北马其顿', 'North Macedonia', '欧洲'],
    ['al', '阿尔巴尼亚', 'Albania', '欧洲'], ['ee', '爱沙尼亚', 'Estonia', '欧洲'], ['lv', '拉脱维亚', 'Latvia', '欧洲'],
    ['lt', '立陶宛', 'Lithuania', '欧洲'], ['by', '白俄罗斯', 'Belarus', '欧洲'], ['ua', '乌克兰', 'Ukraine', '欧洲'],
    ['md', '摩尔多瓦', 'Moldova', '欧洲'], ['ru', '俄罗斯', 'Russia', '欧洲'], ['mt', '马耳他', 'Malta', '欧洲'],
    ['mc', '摩纳哥', 'Monaco', '欧洲'], ['ad', '安道尔', 'Andorra', '欧洲'], ['sm', '圣马力诺', 'San Marino', '欧洲'],
    ['li', '列支敦士登', 'Liechtenstein', '欧洲'], ['va', '梵蒂冈', 'Vatican City', '欧洲'], ['xk', '科索沃', 'Kosovo', '欧洲'],
    ['fo', '法罗群岛', 'Faroe Islands', '欧洲'], ['gi', '直布罗陀', 'Gibraltar', '欧洲'],

    ['eg', '埃及', 'Egypt', '非洲'], ['ly', '利比亚', 'Libya', '非洲'], ['tn', '突尼斯', 'Tunisia', '非洲'],
    ['dz', '阿尔及利亚', 'Algeria', '非洲'], ['ma', '摩洛哥', 'Morocco', '非洲'], ['eh', '西撒哈拉', 'Western Sahara', '非洲'],
    ['sd', '苏丹', 'Sudan', '非洲'], ['ss', '南苏丹', 'South Sudan', '非洲'], ['et', '埃塞俄比亚', 'Ethiopia', '非洲'],
    ['er', '厄立特里亚', 'Eritrea', '非洲'], ['dj', '吉布提', 'Djibouti', '非洲'], ['so', '索马里', 'Somalia', '非洲'],
    ['ke', '肯尼亚', 'Kenya', '非洲'], ['ug', '乌干达', 'Uganda', '非洲'], ['tz', '坦桑尼亚', 'Tanzania', '非洲'],
    ['rw', '卢旺达', 'Rwanda', '非洲'], ['bi', '布隆迪', 'Burundi', '非洲'], ['cd', '刚果（金）', 'DR Congo', '非洲'],
    ['cg', '刚果（布）', 'Republic of the Congo', '非洲'], ['cf', '中非', 'Central African Republic', '非洲'], ['cm', '喀麦隆', 'Cameroon', '非洲'],
    ['ng', '尼日利亚', 'Nigeria', '非洲'], ['ne', '尼日尔', 'Niger', '非洲'], ['td', '乍得', 'Chad', '非洲'],
    ['sn', '塞内加尔', 'Senegal', '非洲'], ['gm', '冈比亚', 'Gambia', '非洲'], ['gw', '几内亚比绍', 'Guinea-Bissau', '非洲'],
    ['gn', '几内亚', 'Guinea', '非洲'], ['sl', '塞拉利昂', 'Sierra Leone', '非洲'], ['lr', '利比里亚', 'Liberia', '非洲'],
    ['ci', '科特迪瓦', "Côte d'Ivoire", '非洲'], ['gh', '加纳', 'Ghana', '非洲'], ['tg', '多哥', 'Togo', '非洲'],
    ['bj', '贝宁', 'Benin', '非洲'], ['bf', '布基纳法索', 'Burkina Faso', '非洲'], ['ml', '马里', 'Mali', '非洲'],
    ['mr', '毛里塔尼亚', 'Mauritania', '非洲'], ['cv', '佛得角', 'Cape Verde', '非洲'], ['st', '圣多美和普林西比', 'São Tomé and Príncipe', '非洲'],
    ['gq', '赤道几内亚', 'Equatorial Guinea', '非洲'], ['ga', '加蓬', 'Gabon', '非洲'], ['ao', '安哥拉', 'Angola', '非洲'],
    ['zm', '赞比亚', 'Zambia', '非洲'], ['mw', '马拉维', 'Malawi', '非洲'], ['mz', '莫桑比克', 'Mozambique', '非洲'],
    ['zw', '津巴布韦', 'Zimbabwe', '非洲'], ['bw', '博茨瓦纳', 'Botswana', '非洲'], ['na', '纳米比亚', 'Namibia', '非洲'],
    ['za', '南非', 'South Africa', '非洲'], ['ls', '莱索托', 'Lesotho', '非洲'], ['sz', '斯威士兰', 'Eswatini', '非洲'],
    ['mg', '马达加斯加', 'Madagascar', '非洲'], ['mu', '毛里求斯', 'Mauritius', '非洲'], ['sc', '塞舌尔', 'Seychelles', '非洲'],
    ['km', '科摩罗', 'Comoros', '非洲'],

    ['us', '美国', 'United States', '北美洲'], ['ca', '加拿大', 'Canada', '北美洲'], ['mx', '墨西哥', 'Mexico', '北美洲'],
    ['gt', '危地马拉', 'Guatemala', '北美洲'], ['bz', '伯利兹', 'Belize', '北美洲'], ['sv', '萨尔瓦多', 'El Salvador', '北美洲'],
    ['hn', '洪都拉斯', 'Honduras', '北美洲'], ['ni', '尼加拉瓜', 'Nicaragua', '北美洲'], ['cr', '哥斯达黎加', 'Costa Rica', '北美洲'],
    ['pa', '巴拿马', 'Panama', '北美洲'], ['cu', '古巴', 'Cuba', '北美洲'], ['jm', '牙买加', 'Jamaica', '北美洲'],
    ['ht', '海地', 'Haiti', '北美洲'], ['do', '多米尼加', 'Dominican Republic', '北美洲'], ['bs', '巴哈马', 'Bahamas', '北美洲'],
    ['bb', '巴巴多斯', 'Barbados', '北美洲'], ['tt', '特立尼达和多巴哥', 'Trinidad and Tobago', '北美洲'], ['dm', '多米尼克', 'Dominica', '北美洲'],
    ['lc', '圣卢西亚', 'Saint Lucia', '北美洲'], ['vc', '圣文森特和格林纳丁斯', 'Saint Vincent and the Grenadines', '北美洲'],
    ['gd', '格林纳达', 'Grenada', '北美洲'], ['ag', '安提瓜和巴布达', 'Antigua and Barbuda', '北美洲'],
    ['kn', '圣基茨和尼维斯', 'Saint Kitts and Nevis', '北美洲'], ['co', '哥伦比亚', 'Colombia', '南美洲'],
    ['ve', '委内瑞拉', 'Venezuela', '南美洲'], ['gy', '圭亚那', 'Guyana', '南美洲'], ['sr', '苏里南', 'Suriname', '南美洲'],
    ['br', '巴西', 'Brazil', '南美洲'], ['ec', '厄瓜多尔', 'Ecuador', '南美洲'], ['pe', '秘鲁', 'Peru', '南美洲'],
    ['bo', '玻利维亚', 'Bolivia', '南美洲'], ['py', '巴拉圭', 'Paraguay', '南美洲'], ['uy', '乌拉圭', 'Uruguay', '南美洲'],
    ['ar', '阿根廷', 'Argentina', '南美洲'], ['cl', '智利', 'Chile', '南美洲'],
    ['gl', '格陵兰', 'Greenland', '北美洲'], ['pr', '波多黎各', 'Puerto Rico', '北美洲'],
    ['aw', '阿鲁巴', 'Aruba', '北美洲'], ['ky', '开曼群岛', 'Cayman Islands', '北美洲'],

    ['au', '澳大利亚', 'Australia', '大洋洲'], ['nz', '新西兰', 'New Zealand', '大洋洲'],
    ['pg', '巴布亚新几内亚', 'Papua New Guinea', '大洋洲'], ['fj', '斐济', 'Fiji', '大洋洲'],
    ['sb', '所罗门群岛', 'Solomon Islands', '大洋洲'], ['vu', '瓦努阿图', 'Vanuatu', '大洋洲'],
    ['ws', '萨摩亚', 'Samoa', '大洋洲'], ['to', '汤加', 'Tonga', '大洋洲'],
    ['tv', '图瓦卢', 'Tuvalu', '大洋洲'], ['ki', '基里巴斯', 'Kiribati', '大洋洲'],
    ['nr', '瑙鲁', 'Nauru', '大洋洲'], ['pw', '帕劳', 'Palau', '大洋洲'],
    ['fm', '密克罗尼西亚联邦', 'Micronesia', '大洋洲'], ['mh', '马绍尔群岛', 'Marshall Islands', '大洋洲']
  ];
  const countries = countryRows.map(function (row) {
    return { id: row[0], name: row[1], en: row[2], region: row[3] };
  });

  const maps = [
    { id: 'mountain', name: '多山地', desc: '连绵山脉与高原占据大陆腹地，海拔越高行军越慢，适合山地猎兵与游击部队。', land: 0.62, mountain: 0.78, jungle: 0.1, islands: 0.08, snow: 0.16 },
    { id: 'plains', name: '广袤平原', desc: '一望无际的平原与缓坡，装甲集群与机械化部队可发挥最大机动优势。', land: 0.68, mountain: 0.08, jungle: 0.08, islands: 0.05, snow: 0.04 },
    { id: 'islands', name: '多岛屿', desc: '破碎的群岛与狭窄水道，海军和两栖部队是争夺制海权的关键。', land: 0.42, mountain: 0.2, jungle: 0.25, islands: 0.82, snow: 0.04 },
    { id: 'jungle', name: '热带丛林', desc: '茂密雨林覆盖大地，游击队如鱼得水，装甲部队寸步难行。', land: 0.64, mountain: 0.2, jungle: 0.78, islands: 0.22, snow: 0 },
    { id: 'snow', name: '极地雪原', desc: '冰雪覆盖的寒冷大陆，雪线与高山并存，对后勤补给要求极高。', land: 0.62, mountain: 0.42, jungle: 0.02, islands: 0.12, snow: 0.72 },
    { id: 'hills', name: '丘陵起伏', desc: '波状起伏的丘陵与谷地交错，攻防转换频繁，适合多兵种协同。', land: 0.66, mountain: 0.38, jungle: 0.22, islands: 0.1, snow: 0.08 },
    { id: 'strait', name: '海峡两岸', desc: '宽阔海峡将大陆一分为二，登陆作战与远程导弹将决定战局。', land: 0.52, mountain: 0.28, jungle: 0.18, islands: 0.46, snow: 0.08 },
    { id: 'continent', name: '大陆争霸', desc: '完整而辽阔的巨型大陆，多种地形混杂，适合全面战争与长期经营。', land: 0.7, mountain: 0.34, jungle: 0.26, islands: 0.14, snow: 0.14 },
    { id: 'delta', name: '大河三角洲', desc: '河网与冲积平原密布，沿海港口众多，经济与海军价值突出。', land: 0.6, mountain: 0.14, jungle: 0.34, islands: 0.38, snow: 0.02 },
    { id: 'frontier', name: '边疆荒原', desc: '辽阔而崎岖的边疆，山地、丘陵与丛林交错，资源点分散。', land: 0.66, mountain: 0.5, jungle: 0.3, islands: 0.12, snow: 0.18 }
  ];

  const modes = [
    { id: 'normal', name: '普通模式', desc: '标准资源与均衡发展，适合熟悉全部战争系统。', icon: '⚔', gold: 5000, oil: 1400, botAggression: 0.32 },
    { id: 'air', name: '制空权', desc: '空军造价降低，掌握天空者掌握战场。', icon: '✈', gold: 5600, oil: 2200, botAggression: 0.4 },
    { id: 'armor', name: '钢铁洪流', desc: '装甲与履带部队获得强化，平原决战一触即发。', icon: '⛨', gold: 6000, oil: 2600, botAggression: 0.55 },
    { id: 'blitz', name: '闪电战', desc: '行军速度与扩张节奏加快，先发制人尤为重要。', icon: '⚡', gold: 4800, oil: 1800, botAggression: 0.68 },
    { id: 'beacon', name: '烽火四起', desc: '各地叛乱与冲突频发，AI 进攻欲望大幅提高。', icon: '火', gold: 5200, oil: 1500, botAggression: 0.82 },
    { id: 'navy', name: '海权争霸', desc: '海洋与岛屿众多，海军和潜艇主导战区。', icon: '⚓', gold: 6000, oil: 2000, botAggression: 0.42 },
    { id: 'resource', name: '资源战争', desc: '石油消耗加剧，油田争夺决定机械化部队的生死。', icon: '◆', gold: 4400, oil: 700, botAggression: 0.5 },
    { id: 'guerrilla', name: '丛林游击', desc: '游击队与轻步兵如鱼得水，重装部队举步维艰。', icon: '✦', gold: 4800, oil: 1100, botAggression: 0.45 },
    { id: 'missile', name: '末日导弹', desc: '导弹威胁笼罩全球，先建发射台者占据威慑优势。', icon: '⌁', gold: 6800, oil: 1900, botAggression: 0.58 },
    { id: 'legion', name: '军团远征', desc: '开局兵力雄厚，名将与多兵种协同决定远征成败。', icon: '★', gold: 7200, oil: 2100, botAggression: 0.5 }
  ];

  const terrainInfo = {
    plain: { name: '平原', desc: '平坦开阔，装甲与机械化部队行军最快。' },
    hill: { name: '丘陵', desc: '起伏地形，装甲部队与步兵轻微减速。' },
    mountain: { name: '山地', desc: '海拔越高行军越慢，装甲部队受到严重影响。' },
    jungle: { name: '丛林', desc: '游击队行动最快，装甲部队严重减速。' },
    snow: { name: '雪原', desc: '寒冷冰雪地形，所有地面部队减速。' },
    water: { name: '海洋', desc: '海军与空军可通行，陆军无法进入。' }
  };

  // 军队编制：基础编制 + 6 级营级变体，另含 5 级间谍
  const unitSeeds = [
    { name: '游击队', category: '游击队', icon: '⚔', cost: 70, manpower: 520, attack: 40, defense: 26, speed: 88, oilUse: 0.008, desc: '在丛林中作战灵活，可牵制普通陆军，丛林地形获得大幅加成。', terrain: 'jungle' },
    { name: '丛林游击队', category: '游击队', icon: '⚔', cost: 85, manpower: 580, attack: 46, defense: 28, speed: 94, oilUse: 0.006, desc: '专精热带雨林伏击，隐蔽接近并快速脱离。', terrain: 'jungle' },
    { name: '山地游击队', category: '游击队', icon: '⚔', cost: 88, manpower: 560, attack: 44, defense: 32, speed: 86, oilUse: 0.006, desc: '熟悉高山小径，在高海拔地区保持机动。', terrain: 'mountain' },
    { name: '城市游击队', category: '游击队', icon: '⚔', cost: 90, manpower: 620, attack: 48, defense: 34, speed: 80, oilUse: 0.008, desc: '依托城市废墟与街巷进行袭扰作战。', terrain: null },
    { name: '普通陆军', category: '步兵', icon: '♟', cost: 110, manpower: 1000, attack: 42, defense: 38, speed: 62, oilUse: 0.012, desc: '标准步兵部队，攻防均衡，适合占领与防守。', terrain: null },
    { name: '预备役步兵', category: '步兵', icon: '♟', cost: 80, manpower: 900, attack: 30, defense: 34, speed: 58, oilUse: 0.008, desc: '动员成本低廉，适合二线与守备任务。', terrain: null },
    { name: '摩托化步兵', category: '步兵', icon: '♟', cost: 150, manpower: 950, attack: 48, defense: 40, speed: 82, oilUse: 0.04, desc: '搭乘卡车机动，行军速度显著提升。', terrain: null },
    { name: '机械化步兵', category: '步兵', icon: '⛨', cost: 220, manpower: 980, attack: 58, defense: 50, speed: 84, oilUse: 0.06, desc: '步兵战车伴随突击，兼具火力与机动。', terrain: null },
    { name: '精英陆军', category: '精英陆军', icon: '✦', cost: 260, manpower: 1200, attack: 78, defense: 64, speed: 72, oilUse: 0.03, desc: '训练有素的主力精锐，攻防与士气俱佳。', terrain: null },
    { name: '近卫步兵', category: '精英陆军', icon: '✦', cost: 300, manpower: 1300, attack: 84, defense: 72, speed: 70, oilUse: 0.03, desc: '统帅部直属近卫部队，擅长硬仗与反击。', terrain: null },
    { name: '海军陆战队', category: '精英陆军', icon: '✦', cost: 290, manpower: 1100, attack: 76, defense: 66, speed: 76, oilUse: 0.03, desc: '两栖登陆尖兵，可随舰队实施海岸突击。', terrain: null },
    { name: '山地猎兵', category: '精英陆军', icon: '✦', cost: 280, manpower: 1150, attack: 80, defense: 70, speed: 78, oilUse: 0.02, desc: '高山作战专家，在雪线与山地中行动自如。', terrain: 'mountain' },
    { name: '德克萨斯骑兵', category: '骑兵', icon: '♞', cost: 170, manpower: 760, attack: 58, defense: 36, speed: 98, oilUse: 0.02, desc: '骁勇的骑兵部队，侧翼奔袭与追击能力出众。', terrain: null },
    { name: '哥萨克骑兵', category: '骑兵', icon: '♞', cost: 165, manpower: 740, attack: 56, defense: 34, speed: 102, oilUse: 0.02, desc: '草原轻骑兵，擅长长途奔袭与侦察。', terrain: null },
    { name: '骠骑兵', category: '骑兵', icon: '♞', cost: 160, manpower: 700, attack: 52, defense: 32, speed: 104, oilUse: 0.018, desc: '轻装快速骑兵，穿插与袭扰见长。', terrain: null },
    { name: '龙骑兵', category: '骑兵', icon: '♞', cost: 175, manpower: 820, attack: 54, defense: 40, speed: 92, oilUse: 0.02, desc: '骑步两用部队，兼顾机动与正面作战。', terrain: null },
    { name: '履带兵', category: '履带兵', icon: '⛨', cost: 230, manpower: 880, attack: 66, defense: 56, speed: 64, oilUse: 0.07, desc: '全履带机动部队，越野能力强，适合复杂地形突击。', terrain: null },
    { name: '全履带突击队', category: '履带兵', icon: '⛨', cost: 260, manpower: 920, attack: 74, defense: 60, speed: 66, oilUse: 0.08, desc: '伴随坦克突击的履带化步兵，冲击力强。', terrain: null },
    { name: '半履带步兵', category: '履带兵', icon: '⛨', cost: 205, manpower: 860, attack: 58, defense: 50, speed: 72, oilUse: 0.055, desc: '半履带车输送步兵，兼顾公路与越野。', terrain: null },
    { name: '空降兵', category: '空降兵', icon: '✧', cost: 300, manpower: 900, attack: 74, defense: 52, speed: 78, oilUse: 0.05, desc: '可快速投送至敌后，夺占要点与机场。', terrain: null },
    { name: '伞兵突击队', category: '空降兵', icon: '✧', cost: 330, manpower: 940, attack: 80, defense: 56, speed: 80, oilUse: 0.05, desc: '精锐伞兵分队，适合纵深突袭。', terrain: null },
    { name: '特种部队', category: '特种部队', icon: '◈', cost: 340, manpower: 620, attack: 88, defense: 58, speed: 92, oilUse: 0.04, desc: '小规模高战力部队，擅长破袭、斩首与侦察。', terrain: null },
    { name: '侦察兵', category: '侦察兵', icon: '◎', cost: 130, manpower: 420, attack: 36, defense: 26, speed: 108, oilUse: 0.015, desc: '视野开阔、机动迅速，为后续部队引导目标。', terrain: null },
    { name: '后勤部队', category: '后勤', icon: '▣', cost: 150, manpower: 480, attack: 12, defense: 28, speed: 72, oilUse: 0.03, desc: '与作战部队合并后提供补给，提高行军速度并降低疲劳积累。', terrain: null },
    { name: '物资部队', category: '后勤', icon: '▣', cost: 170, manpower: 520, attack: 10, defense: 30, speed: 76, oilUse: 0.035, desc: '运送弹药、燃料与口粮，显著改善远征部队的持续作战能力。', terrain: null },
    { name: '野战补给队', category: '后勤', icon: '▣', cost: 140, manpower: 440, attack: 8, defense: 24, speed: 74, oilUse: 0.025, desc: '前线野战补给分队，可快速恢复部队状态。', terrain: null },
    { name: '运输纵队', category: '后勤', icon: '▣', cost: 160, manpower: 500, attack: 8, defense: 26, speed: 82, oilUse: 0.04, desc: '卡车运输纵队，为机械化部队输送油料。', terrain: null },
    { name: '医疗后勤队', category: '后勤', icon: '▣', cost: 180, manpower: 460, attack: 6, defense: 28, speed: 70, oilUse: 0.02, desc: '战地医疗与后送力量，帮助恢复受损兵力。', terrain: null }
  ];
  const unitSuffixes = ['', '·一营', '·二营', '·三营', '·四营', '·五营'];
  const unitTypes = [];
  unitSeeds.forEach(function (seed, si) {
    unitSuffixes.forEach(function (suffix, i) {
      unitTypes.push({
        id: 'u-' + si + '-' + i,
        name: seed.name + suffix,
        category: seed.category,
        icon: seed.icon,
        domain: 'land',
        cost: Math.round(seed.cost * (1 + i * 0.12)),
        manpower: Math.round(seed.manpower * (1 + i * 0.1)),
        attack: Math.round(seed.attack * (1 + i * 0.11)),
        defense: Math.round(seed.defense * (1 + i * 0.09)),
        speed: Math.round(seed.speed * (1 + i * 0.02)),
        oilUse: seed.oilUse,
        desc: seed.desc,
        terrain: seed.terrain || null
      });
    });
  });
  for (let level = 1; level <= 5; level++) {
    unitTypes.push({
      id: 'spy-' + level,
      name: '间谍' + level + '级',
      category: '间谍',
      icon: '◈',
      domain: 'land',
      cost: 220 + level * 110,
      manpower: 10,
      attack: 0,
      defense: 5,
      speed: 72,
      oilUse: 0,
      level: level,
      desc: level + '级间谍，隐蔽性等级' + level + '，可安插到他国执行窃取军备机密、窃取国库、破坏军工或侦察兵力等任务；等级越高越难被搜捕。',
      terrain: null
    });
  }

  // 外交和平部队（维和）：不主动攻击、不占领他国领土；被袭才反击且只占攻击国领土
  unitTypes.push({
    id: 'u-peacekeeper',
    name: '外交和平部队',
    category: '特种部队',
    icon: '☮',
    domain: 'land',
    cost: 480,
    manpower: 600,
    attack: 22,
    defense: 70,
    speed: 64,
    oilUse: 2,
    desc: '维和部队：进入他国不触发占领、各国不会主动攻击它；仅在遭到攻击时反击，且只能占领袭击国的领土。与武装部队一起选中可“配属警卫”。',
    terrain: null,
    peacekeeper: true
  });

  // 武器装备：每个军种 15 个基础型号 × 8 个改进型 = 120 种
  const weaponVariantSuffixes = ['', '·A1', '·A2', '·A3', '·A4', '·A5', '·A6', '·A7'];
  function buildWeapons(seeds, domain) {
    const result = [];
    seeds.forEach(function (seed, si) {
      weaponVariantSuffixes.forEach(function (suffix, i) {
        const item = {
          id: domain + '-' + si + '-' + i,
          name: seed[0] + suffix,
          domain: domain,
          category: seed[1],
          icon: seed[2],
          cost: Math.round(seed[3] * (1 + i * 0.09)),
          attack: Math.round(seed[4] * (1 + i * 0.07)),
          defense: Math.round(seed[5] * (1 + i * 0.05)),
          speed: Math.round(seed[6] * (1 + i * 0.02)),
          manpower: Math.round(seed[7] * (1 + i * 0.06)),
          range: Math.round(seed[8] * (1 + i * 0.03)),
          desc: seed[9]
        };
        if (domain === 'missile') {
          item.launchRequired = true;
          item.range = Math.round(seed[8] * (1 + i * 0.03));
        }
        if (domain === 'navy' && seed[1] === '潜艇') item.subcategory = '潜艇';
        result.push(item);
      });
    });
    return result;
  }

  const armySeeds = [
    ['99式主战坦克', '主战坦克', '⛨', 560, 96, 82, 58, 420, 64, '信息化主战坦克，火力与复合装甲兼备。'],
    ['M1A2艾布拉姆斯', '主战坦克', '⛨', 580, 98, 84, 56, 400, 66, '重装甲主战坦克，适合正面突破。'],
    ['豹2A7', '主战坦克', '⛨', 570, 95, 80, 60, 380, 64, '高机动主战坦克，火控精准。'],
    ['T-90M突破', '主战坦克', '⛨', 520, 92, 78, 57, 390, 62, '防护全面的现代化主战坦克。'],
    ['挑战者2', '主战坦克', '⛨', 540, 90, 86, 52, 380, 62, '装甲厚重，防御表现突出。'],
    ['M2布雷德利', '步兵战车', '⛨', 320, 58, 46, 66, 340, 52, '机械化步兵的主力步战车。'],
    ['BMP-3', '步兵战车', '⛨', 290, 55, 42, 68, 320, 50, '火力强大的两栖步战车。'],
    ['04A式步战车', '步兵战车', '⛨', 300, 56, 44, 67, 330, 50, '信息化步兵战车，伴随主战坦克作战。'],
    ['斯特赖克', '装甲输送车', '⛨', 240, 42, 40, 72, 300, 46, '模块化轮式装甲车，部署迅速。'],
    ['M777榴弹炮', '牵引火炮', '◎', 260, 72, 24, 34, 160, 82, '轻量化榴弹炮，可快速转移阵地。'],
    ['PzH2000自行火炮', '自行火炮', '◎', 420, 80, 34, 46, 220, 86, '高射速自行榴弹炮，火力覆盖范围大。'],
    ['2S19姆斯塔', '自行火炮', '◎', 380, 78, 34, 45, 210, 84, '履带式自行榴弹炮，越野性能良好。'],
    ['HIMARS火箭炮', '火箭炮', '◎', 360, 88, 26, 52, 180, 92, '高机动火箭炮，实施远程精确齐射。'],
    ['爱国者防空系统', '防空系统', '⌖', 480, 64, 70, 40, 180, 110, '区域防空系统，拦截飞机与导弹。'],
    ['S-400凯旋', '防空系统', '⌖', 500, 68, 74, 42, 190, 120, '远程防空系统，覆盖广阔空域。']
  ];
  const navySeeds = [
    ['福特级航母', '航空母舰', '⚓', 1500, 120, 96, 40, 3200, 180, '电磁弹射核动力航母，海上浮动机场。'],
    ['尼米兹级航母', '航空母舰', '⚓', 1400, 112, 92, 40, 3000, 175, '重型核动力航母，远洋投送核心。'],
    ['福建舰航母', '航空母舰', '⚓', 1300, 108, 90, 42, 2800, 170, '大型常规动力航母，具备强大舰载机群。'],
    ['阿利·伯克级驱逐舰', '驱逐舰', '⚓', 620, 86, 72, 56, 320, 120, '多用途宙斯盾驱逐舰，防空反舰兼备。'],
    ['055型驱逐舰', '驱逐舰', '⚓', 680, 92, 76, 55, 340, 130, '万吨级大型驱逐舰，综合战力突出。'],
    ['052D型驱逐舰', '驱逐舰', '⚓', 560, 82, 68, 56, 300, 118, '区域防空驱逐舰，垂发单元众多。'],
    ['054A型护卫舰', '护卫舰', '⚓', 360, 62, 54, 58, 200, 96, '多用途导弹护卫舰，性价比高。'],
    ['26型护卫舰', '护卫舰', '⚓', 400, 66, 58, 57, 220, 100, '反潜护卫舰，静音性能良好。'],
    ['弗吉尼亚级潜艇', '潜艇', '⚓', 900, 104, 58, 44, 140, 140, '攻击型核潜艇，隐蔽打击能力强。'],
    ['北风之神级潜艇', '潜艇', '⚓', 960, 110, 60, 42, 150, 150, '战略导弹核潜艇，威慑力极强。'],
    ['苍龙级潜艇', '潜艇', '⚓', 720, 88, 50, 46, 120, 126, '大型常规潜艇，静音性能优异。'],
    ['093型潜艇', '潜艇', '⚓', 680, 84, 48, 46, 120, 124, '攻击型核潜艇，可发射潜射导弹。'],
    ['黄蜂级两栖舰', '两栖舰', '⚓', 880, 68, 72, 44, 1600, 130, '两栖攻击舰，可投送陆战队与直升机。'],
    ['075型两栖攻击舰', '两栖舰', '⚓', 840, 66, 70, 45, 1500, 128, '大型两栖攻击舰，支持立体登陆。'],
    ['903型补给舰', '补给舰', '▣', 420, 18, 40, 48, 300, 40, '远洋综合补给舰，为舰队提供油料弹药。']
  ];
  const airSeeds = [
    ['F-22猛禽', '战斗机', '✈', 680, 108, 62, 180, 120, 150, '第五代隐身战斗机，夺取制空权。'],
    ['F-35闪电II', '战斗机', '✈', 620, 96, 58, 170, 110, 145, '多用途隐身战斗机，战场感知能力突出。'],
    ['歼-20威龙', '战斗机', '✈', 640, 102, 60, 175, 115, 150, '重型隐身战斗机，远程截击与制空。'],
    ['苏-57', '战斗机', '✈', 600, 98, 56, 172, 110, 146, '超机动隐身战斗机，火力凶猛。'],
    ['阵风', '战斗机', '✈', 560, 88, 54, 165, 100, 135, '多用途战斗机，对空对地全能。'],
    ['B-2幽灵', '轰炸机', '✈', 1200, 130, 44, 130, 160, 220, '隐身战略轰炸机，纵深精确打击。'],
    ['B-52H同温层堡垒', '轰炸机', '✈', 980, 118, 42, 118, 180, 230, '远程重型轰炸机，载弹量巨大。'],
    ['轰-6K战神', '轰炸机', '✈', 780, 98, 38, 120, 150, 210, '远程巡航导弹轰炸机，防区外打击。'],
    ['图-160白天鹅', '轰炸机', '✈', 1050, 124, 42, 145, 170, 225, '超音速战略轰炸机，航程遥远。'],
    ['A-10雷电II', '攻击机', '✈', 420, 84, 52, 120, 100, 110, '近距离空中支援攻击机，装甲坚固。'],
    ['C-17环球霸王III', '运输机', '▣', 520, 22, 40, 132, 180, 120, '重型运输机，可快速投送兵力与物资。'],
    ['运-20鲲鹏', '运输机', '▣', 480, 20, 38, 128, 170, 118, '大型运输机，执行战略空运任务。'],
    ['AH-64E阿帕奇', '武装直升机', '✈', 380, 78, 44, 108, 90, 100, '专用武装直升机，反装甲能力出色。'],
    ['米-28NM浩劫', '武装直升机', '✈', 360, 74, 46, 104, 90, 98, '重装武装直升机，昼夜作战能力强。'],
    ['MQ-9死神', '无人机', '✧', 260, 54, 18, 112, 40, 130, '察打一体无人机，持久滞空监视打击。']
  ];
  const missileSeeds = [
    ['东风-41', '弹道导弹', '⌁', 1100, 520, 10, 320, 30, 3200, '洲际弹道导弹，具备强大战略威慑。'],
    ['东风-31AG', '弹道导弹', '⌁', 920, 460, 10, 300, 30, 2800, '公路机动洲际弹道导弹，生存能力强。'],
    ['民兵III', '弹道导弹', '⌁', 880, 440, 10, 300, 30, 3000, '井基洲际弹道导弹，射程覆盖全球。'],
    ['三叉戟II D5', '弹道导弹', '⌁', 980, 480, 10, 310, 30, 3100, '潜射洲际弹道导弹，精度与威力兼备。'],
    ['白杨-M', '弹道导弹', '⌁', 900, 450, 10, 300, 30, 2900, '机动式洲际弹道导弹，突防能力强。'],
    ['战斧', '巡航导弹', '⌁', 420, 220, 6, 240, 20, 1600, '远程巡航导弹，低空突防精确打击。'],
    ['口径', '巡航导弹', '⌁', 400, 210, 6, 235, 20, 1500, '多用途巡航导弹，可由舰艇与潜艇发射。'],
    ['东风-10A', '巡航导弹', '⌁', 430, 225, 6, 238, 20, 1700, '远程对地巡航导弹，命中精度高。'],
    ['鹰击-21', '反舰导弹', '⌁', 560, 300, 8, 340, 20, 1400, '高超音速反舰导弹，难以拦截。'],
    ['鹰击-12', '反舰导弹', '⌁', 480, 260, 8, 320, 20, 1200, '超音速反舰导弹，末端突防迅猛。'],
    ['布拉莫斯', '反舰导弹', '⌁', 500, 270, 8, 310, 20, 1250, '超音速巡航反舰导弹，多平台发射。'],
    ['鱼叉', '反舰导弹', '⌁', 360, 200, 8, 260, 20, 900, '亚音速反舰导弹，广泛装备各国海军。'],
    ['匕首', '高超音速导弹', '⌁', 760, 380, 8, 420, 20, 1800, '空射高超音速导弹，高速突防。'],
    ['锆石', '高超音速导弹', '⌁', 780, 390, 8, 430, 20, 1850, '海基高超音速导弹，打击海上与陆地目标。'],
    ['东风-17', '高超音速导弹', '⌁', 800, 400, 8, 440, 20, 1900, '乘波体高超音速导弹，弹道难以预测。']
  ];

  const weapons = {
    army: buildWeapons(armySeeds, 'land'),
    navy: buildWeapons(navySeeds, 'sea'),
    air: buildWeapons(airSeeds, 'air'),
    missile: buildWeapons(missileSeeds, 'missile')
  };

  // 历史将领：一战、二战及近代名将
  const generalRows = [
    ['朱可夫', '苏联'], ['罗科索夫斯基', '苏联'], ['科涅夫', '苏联'], ['华西列夫斯基', '苏联'], ['崔可夫', '苏联'],
    ['铁木辛哥', '苏联'], ['布琼尼', '苏联'], ['伏罗希洛夫', '苏联'], ['马利诺夫斯基', '苏联'], ['托尔布欣', '苏联'],
    ['戈沃罗夫', '苏联'], ['叶廖缅科', '苏联'], ['巴格拉米扬', '苏联'], ['瓦图京', '苏联'], ['切尔尼亚霍夫斯基', '苏联'],
    ['库兹涅佐夫', '苏联'], ['诺维科夫', '苏联'], ['沙波什尼科夫', '苏联'], ['布鲁西洛夫', '沙俄'], ['邓尼金', '沙俄'],
    ['高尔察克', '沙俄'], ['阿列克谢耶夫', '沙俄'], ['尤登尼奇', '沙俄'],
    ['隆美尔', '德国'], ['古德里安', '德国'], ['曼施坦因', '德国'], ['莫德尔', '德国'], ['克莱斯特', '德国'],
    ['霍特', '德国'], ['保卢斯', '德国'], ['龙德施泰特', '德国'], ['博克', '德国'], ['李斯特', '德国'],
    ['魏克斯', '德国'], ['哈尔德', '德国'], ['约德尔', '德国'], ['凯特尔', '德国'], ['邓尼茨', '德国'],
    ['雷德尔', '德国'], ['凯塞林', '德国'], ['里希特霍芬', '德国'], ['迪特里希', '德国'], ['豪塞尔', '德国'],
    ['曼陀菲尔', '德国'], ['舍尔纳', '德国'], ['布施', '德国'], ['兴登堡', '德国'], ['鲁登道夫', '德国'],
    ['法金汉', '德国'], ['马肯森', '德国'], ['施里芬', '德国'],
    ['艾森豪威尔', '美国'], ['麦克阿瑟', '美国'], ['巴顿', '美国'], ['布莱德雷', '美国'], ['马歇尔', '美国'],
    ['尼米兹', '美国'], ['哈尔西', '美国'], ['斯普鲁恩斯', '美国'], ['艾布拉姆斯', '美国'], ['克拉克', '美国'],
    ['霍奇斯', '美国'], ['辛普森', '美国'], ['阿诺德', '美国'], ['杜利特尔', '美国'], ['李梅', '美国'],
    ['柯林斯', '美国'], ['特拉斯科特', '美国'], ['欧内斯特·金', '美国'], ['弗莱彻', '美国'], ['米切尔', '美国'],
    ['潘兴', '美国'], ['西姆斯', '美国'],
    ['蒙哥马利', '英国'], ['亚历山大', '英国'], ['蒙巴顿', '英国'], ['布鲁克', '英国'], ['奥金莱克', '英国'],
    ['韦维尔', '英国'], ['斯利姆', '英国'], ['坎宁安', '英国'], ['哈里斯', '英国'], ['道丁', '英国'],
    ['特德', '英国'], ['登普西', '英国'], ['霍巴特', '英国'], ['黑格', '英国'], ['弗伦奇', '英国'],
    ['普卢默', '英国'], ['艾伦比', '英国'], ['杰利科', '英国'], ['贝蒂', '英国'],
    ['戴高乐', '法国'], ['贝当', '法国'], ['福煦', '法国'], ['霞飞', '法国'], ['甘末林', '法国'],
    ['魏刚', '法国'], ['朱安', '法国'], ['勒克莱尔', '法国'], ['塔西尼', '法国'], ['柯尼希', '法国'],
    ['尼韦勒', '法国'], ['加利埃尼', '法国'],
    ['巴多格里奥', '意大利'], ['格拉齐亚尼', '意大利'], ['梅塞', '意大利'], ['卡瓦莱罗', '意大利'], ['卡多尔纳', '意大利'], ['迪亚兹', '意大利'],
    ['山本五十六', '日本'], ['东乡平八郎', '日本'], ['南云忠一', '日本'], ['山下奉文', '日本'], ['冈村宁次', '日本'],
    ['板垣征四郎', '日本'], ['石原莞尔', '日本'], ['寺内寿一', '日本'], ['今村均', '日本'], ['牟田口廉也', '日本'],
    ['小泽治三郎', '日本'], ['栗田健男', '日本'], ['丰田副武', '日本'], ['阿南惟几', '日本'], ['土肥原贤二', '日本'],
    ['畑俊六', '日本'], ['乃木希典', '日本'], ['秋山真之', '日本'], ['大山岩', '日本'],
    ['孙立人', '中国'], ['薛岳', '中国'], ['李宗仁', '中国'], ['白崇禧', '中国'], ['杜聿明', '中国'],
    ['卫立煌', '中国'], ['傅作义', '中国'], ['张自忠', '中国'], ['戴安澜', '中国'], ['彭德怀', '中国'],
    ['林彪', '中国'], ['刘伯承', '中国'], ['粟裕', '中国'], ['陈赓', '中国'], ['徐向前', '中国'],
    ['聂荣臻', '中国'], ['贺龙', '中国'], ['罗荣桓', '中国'], ['叶剑英', '中国'], ['朱德', '中国'],
    ['陈诚', '中国'], ['王耀武', '中国'], ['廖耀湘', '中国'], ['蔡锷', '中国'], ['吴佩孚', '中国'],
    ['铁托', '南斯拉夫'], ['曼纳海姆', '芬兰'], ['安东内斯库', '罗马尼亚'], ['霍尔蒂', '匈牙利'], ['史末资', '南非'],
    ['布莱梅', '澳大利亚'], ['弗赖伯格', '新西兰'], ['克里勒', '加拿大'], ['帕帕戈斯', '希腊'], ['恰克马克', '土耳其'],
    ['佛朗哥', '西班牙'], ['安德斯', '波兰'], ['西科尔斯基', '波兰'], ['博罗耶维奇', '奥匈帝国'], ['康拉德', '奥匈帝国'],
    ['恩维尔帕夏', '奥斯曼'], ['凯末尔', '土耳其']
  ];
  const generalStyles = ['闪击战', '钳形攻势', '纵深突破', '防御反击', '丛林游击', '海岛登陆', '空地协同', '装甲突击', '稳步推进'];
  const generalBranches = ['陆军', '装甲', '空军', '海军', '陆军', '陆军', '装甲', '陆军', '空军', '海军'];
  const branchUnits = {
    '陆军': ['普通陆军', '精英陆军', '游击队', '履带兵', '德克萨斯骑兵', '空降兵'],
    '装甲': ['履带兵', '精英陆军', '普通陆军'],
    '空军': ['空降兵', '精英陆军', '普通陆军'],
    '海军': ['海军陆战队', '精英陆军', '普通陆军']
  };
  const branchWeapons = {
    '陆军': ['99式主战坦克', 'M2布雷德利', 'PzH2000自行火炮', 'HIMARS火箭炮', '爱国者防空系统'],
    '装甲': ['99式主战坦克', '豹2A7', 'T-90M突破'],
    '空军': ['F-22猛禽', 'B-2幽灵', 'AH-64E阿帕奇', 'C-17环球霸王III'],
    '海军': ['阿利·伯克级驱逐舰', '弗吉尼亚级潜艇', '福特级航母', '054A型护卫舰', '黄蜂级两栖舰']
  };
  const skillTemplates = [
    '铁壁突击：所部攻击与防御提升18%',
    '钳形大师：两翼夹击时攻击提升22%',
    '纵深先锋：长途奔袭时保持士气与速度',
    '弹性防御：防守反击时大幅降低战损',
    '丛林之狐：游击与丛林作战获得额外加成',
    '两栖利刃：登陆与海岛作战能力突出',
    '空地一体：航空与地面部队协同攻击提升',
    '钢铁锋芒：装甲部队突击速度与火力提升',
    '稳健统帅：所部补给消耗降低，恢复加快'
  ];
  const generals = generalRows.map(function (row, index) {
    const branch = generalBranches[index % generalBranches.length];
    const style = generalStyles[index % generalStyles.length];
    const unitList = branchUnits[branch];
    const weaponList = branchWeapons[branch];
    return {
      id: 'g-' + index,
      name: row[0],
      country: row[1],
      style: style,
      branch: branch,
      skill: skillTemplates[index % skillTemplates.length],
      demand: {
        unit: unitList[index % unitList.length],
        weapon: weaponList[index % weaponList.length],
        count: 1 + (index % 4)
      }
    };
  });

  window.GAME_DATA = {
    countries: countries,
    maps: maps,
    modes: modes,
    unitTypes: unitTypes,
    weapons: weapons,
    generals: generals,
    terrainInfo: terrainInfo
  };
})();
