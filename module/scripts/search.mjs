// @ts-check

/**
 * Pure domain search, built-in lightweight Chinese pinyin matching,
 * hit-source attribution, highlight ranges, combinable filter chips, and
 * key-combo reverse lookup for Config Lens.
 *
 * Zero external npm dependencies and zero Foundry globals required at import time.
 */

import {
  compareKeybindingExecutionOrder,
  formatComboDisplay,
  formatKeyCode,
  getComboKey,
  normalizeKeybindingCombo,
  normalizeKeybindingList,
  normalizeModifiers
} from "./catalog.mjs";

/**
 * @typedef {import('../../types/config-lens.d.ts').WorkbenchMode} WorkbenchMode
 * @typedef {import('../../types/config-lens.d.ts').SettingScope} SettingScope
 * @typedef {import('../../types/config-lens.d.ts').ModifierKey} ModifierKey
 * @typedef {import('../../types/config-lens.d.ts').RawKeybindingCombo} RawKeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').KeybindingCombo} KeybindingCombo
 * @typedef {import('../../types/config-lens.d.ts').SettingRecord} SettingRecord
 * @typedef {import('../../types/config-lens.d.ts').MenuRecord} MenuRecord
 * @typedef {import('../../types/config-lens.d.ts').KeybindingRecord} KeybindingRecord
 * @typedef {import('../../types/config-lens.d.ts').KeybindingConflictParticipant} KeybindingConflictParticipant
 * @typedef {import('../../types/config-lens.d.ts').ConfigCatalog} ConfigCatalog
 * @typedef {import('../../types/config-lens.d.ts').SettingsFilterState} SettingsFilterState
 * @typedef {import('../../types/config-lens.d.ts').KeybindingsFilterState} KeybindingsFilterState
 * @typedef {import('../../types/config-lens.d.ts').HighlightRange} HighlightRange
 * @typedef {import('../../types/config-lens.d.ts').SearchHitSource} SearchHitSource
 * @typedef {import('../../types/config-lens.d.ts').SearchHitAttribution} SearchHitAttribution
 * @typedef {import('../../types/config-lens.d.ts').SearchResultItem} SearchResultItem
 * @typedef {import('../../types/config-lens.d.ts').SearchMatchTier} SearchMatchTier
 * @typedef {import('../../types/config-lens.d.ts').SearchGroupDistribution} SearchGroupDistribution
 * @typedef {import('../../types/config-lens.d.ts').SearchQueryOptions} SearchQueryOptions
 * @typedef {import('../../types/config-lens.d.ts').SearchResult} SearchResult
 * @typedef {import('../../types/config-lens.d.ts').KeyComboLookupResult} KeyComboLookupResult
 */

const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

/**
 * Compact syllable-to-characters map covering common Chinese UI, gaming,
 * Foundry VTT, configuration, and everyday vocabulary, including polyphones.
 * Characters appearing under multiple syllables retain all common readings.
 * @type {Readonly<Record<string, string>>}
 */
const PINYIN_SYLLABLE_CHARS = Object.freeze({
  a: "阿啊",
  ai: "爱矮艾埃",
  an: "按暗安案岸",
  ao: "奥凹傲",
  ba: "八把巴拔吧霸",
  bai: "白百摆败拜",
  ban: "版半办班板搬般伴",
  bang: "绑帮榜棒旁",
  bao: "保包暴报爆宝薄",
  bei: "备背北倍被碑",
  ben: "本奔笨",
  bi: "壁比笔必闭蔽避",
  bian: "变边编便辨扁遍",
  biao: "标表飙",
  bie: "别憋",
  bin: "频宾",
  bing: "并冰兵病柄",
  bo: "播波博拨剥薄",
  bu: "布步补不部捕簿",
  ca: "擦",
  cai: "菜彩裁采才材",
  can: "残参惨餐",
  cang: "藏仓舱苍",
  cao: "操槽草",
  ce: "侧测策册",
  ceng: "层曾",
  cha: "查差插察茶叉",
  chai: "拆柴",
  chan: "产颤单",
  chang: "场常长厂畅尝唱",
  chao: "超朝潮抄",
  che: "撤彻车",
  chen: "沉陈晨衬尘",
  cheng: "称成程城承呈撑",
  chi: "尺齿持迟池吃斥",
  chong: "重冲充宠虫",
  chou: "抽仇筹愁",
  chu: "出初除处触储础",
  chuan: "传穿串船川",
  chuang: "窗创床闯",
  chui: "垂吹锤",
  chun: "纯春唇",
  ci: "次词此刺磁辞",
  cong: "从聪丛",
  cou: "凑",
  cu: "粗促簇",
  cuan: "窜篡",
  cui: "催脆翠摧",
  cun: "存村寸",
  cuo: "错措搓",
  da: "大打达答搭",
  dai: "代带待袋戴呆",
  dan: "单弹淡担但蛋胆",
  dang: "当档挡党荡",
  dao: "导到道倒刀岛盗",
  de: "的得德",
  deng: "等灯登凳",
  di: "低地底第递抵敌滴",
  dian: "点电典垫巅店",
  diao: "调掉雕吊钓",
  die: "叠跌迭碟",
  ding: "定顶丁订钉",
  diu: "丢",
  dong: "动东冬懂洞冻",
  dou: "斗都豆抖",
  du: "度独读堵督毒肚",
  duan: "端段短断锻",
  dui: "对队堆兑",
  dun: "盾顿蹲钝",
  duo: "多躲夺朵度",
  e: "额恶俄扼",
  en: "恩",
  er: "二而耳尔",
  fa: "法发罚乏阀",
  fan: "反范翻繁返泛凡",
  fang: "放方防访仿房",
  fei: "非飞费废肥",
  fen: "分份粉纷奋",
  feng: "风封峰丰缝锋",
  fo: "佛",
  fou: "否",
  fu: "浮复副服附符幅负辅付父",
  ga: "旮",
  gai: "改概盖该钙",
  gan: "感干甘赶敢杆",
  gang: "刚纲港钢杠",
  gao: "高告稿搞膏",
  ge: "格个各隔歌割哥",
  gei: "给",
  gen: "根跟",
  geng: "更耕梗",
  gong: "攻公功共工供弓宫",
  gou: "勾构够购沟狗",
  gu: "孤固估古骨股故鼓顾",
  gua: "挂刮瓜寡",
  guai: "怪拐乖",
  guan: "关管观官惯贯灌馆",
  guang: "光广逛",
  gui: "归规轨贵鬼柜",
  gun: "滚棍",
  guo: "过国果锅裹",
  ha: "哈",
  hai: "害还海孩骇",
  han: "含汉寒喊汗旱",
  hang: "行航巷",
  hao: "号好耗毫豪",
  he: "合核和盒河喝贺何",
  hei: "黑嘿",
  hen: "很狠恨痕",
  heng: "横恒衡",
  hong: "宏红轰洪虹",
  hou: "后厚候喉猴",
  hu: "户护互呼湖虎糊忽",
  hua: "画化滑花话华划",
  huai: "坏怀徊",
  huan: "环还缓换唤欢幻患",
  huang: "黄晃荒慌皇",
  hui: "回灰徽恢会汇绘毁挥",
  hun: "混魂昏婚",
  huo: "豁火活或获货伙",
  ji: "级击记集技基即极机及计激既迹寄济继挤季",
  jia: "家甲加架假夹价驾",
  jian: "键检简件兼间建减见监箭剑尖健渐",
  jiang: "降将讲奖江疆强",
  jiao: "角脚交校焦教较叫缴",
  jie: "界捷解接介节阶截借结",
  jin: "禁进近金紧仅尽劲浸",
  jing: "景径静精警经镜净境竞",
  jiong: "窘",
  jiu: "旧就九久救纠究酒",
  ju: "局距具聚句举巨拒锯剧居",
  juan: "卷捐倦",
  jue: "角决绝觉掘",
  jun: "均军君菌",
  ka: "卡咔",
  kai: "开凯楷",
  kan: "看砍刊勘",
  kang: "抗康扛",
  kao: "靠考烤",
  ke: "客克科可刻颗壳课",
  ken: "肯恳啃",
  keng: "坑",
  kong: "控空孔恐",
  kou: "口扣",
  ku: "库苦酷哭枯",
  kua: "跨夸",
  kuai: "快块会",
  kuan: "宽款",
  kuang: "框矿狂况",
  kui: "亏溃愧盔",
  kun: "困捆昆",
  kuo: "扩括阔",
  la: "拉垃辣腊",
  lai: "赖来莱",
  lan: "栏览蓝懒拦烂",
  lang: "浪朗狼廊",
  lao: "老劳牢捞",
  le: "乐了勒",
  lei: "类雷累泪垒",
  leng: "冷棱",
  li: "理立离历力里例粒利礼丽励",
  lian: "连联链脸练",
  liang: "量亮两良凉粮",
  liao: "聊疗料了辽",
  lie: "列裂猎劣烈",
  lin: "临邻林淋磷",
  ling: "铃灵零令另领凌",
  liu: "留浏流六柳",
  long: "龙隆笼拢",
  lou: "楼漏露",
  lu: "路录陆露绿率炉鹿",
  lv: "率绿滤旅履律",
  luan: "乱卵",
  lue: "略掠",
  lun: "轮论伦",
  luo: "落逻络裸罗螺",
  ma: "码马妈骂麻",
  mai: "麦买卖迈脉埋",
  man: "满慢漫蛮",
  mang: "忙盲茫",
  mao: "锚冒毛矛猫帽",
  me: "么",
  mei: "每媒没美梅眉枚",
  men: "门们闷",
  meng: "猛梦蒙盟萌",
  mi: "迷密秘米眯",
  mian: "面免棉眠绵",
  miao: "描秒妙苗瞄",
  mie: "灭蔑",
  min: "敏民悯",
  ming: "明名命鸣铭",
  miu: "谬",
  mo: "模默魔末磨抹墨莫",
  mou: "某谋",
  mu: "目木幕母牧墓",
  na: "拿那纳哪",
  nai: "耐乃奶",
  nan: "难南男",
  nang: "囊",
  nao: "脑闹恼",
  ne: "呢",
  nei: "内",
  nen: "嫩",
  neng: "能",
  ni: "拟逆你泥匿",
  nian: "年粘念碾",
  niang: "娘酿",
  niao: "鸟尿",
  nie: "捏",
  nin: "您",
  ning: "宁凝拧",
  niu: "扭牛纽",
  nong: "农浓弄",
  nu: "怒努奴",
  nv: "女",
  nuan: "暖",
  nue: "虐",
  nuo: "挪诺",
  o: "噢哦",
  ou: "偶欧",
  pa: "怕爬啪趴",
  pai: "排派拍牌",
  pan: "盘判攀叛",
  pang: "旁胖庞",
  pao: "泡跑抛炮袍",
  pei: "配陪赔佩",
  pen: "喷盆",
  peng: "碰朋膨捧棚",
  pi: "批匹皮疲脾劈",
  pian: "偏片篇骗",
  piao: "票飘漂",
  pie: "撇",
  pin: "品频拼贫",
  ping: "平屏评凭瓶",
  po: "破迫坡泼颇",
  pou: "剖",
  pu: "普铺谱扑朴瀑",
  qi: "启气起器期其奇齐棋弃骑旗",
  qia: "恰卡掐",
  qian: "浅签前千潜迁嵌牵欠",
  qiang: "墙强抢枪腔",
  qiao: "敲桥巧悄壳",
  qie: "切且怯窃",
  qin: "侵亲勤琴",
  qing: "清情轻青请庆倾",
  qiong: "穷穹",
  qiu: "球求秋丘",
  qu: "区取去曲驱趋屈",
  quan: "权全圈劝泉拳",
  que: "确缺却雀",
  qun: "群裙",
  ran: "染然燃",
  rang: "让嚷",
  rao: "绕扰",
  re: "热惹",
  ren: "认人任忍刃",
  reng: "仍扔",
  ri: "日",
  rong: "容融荣熔",
  rou: "柔肉揉",
  ru: "入如乳辱",
  ruan: "软",
  rui: "锐瑞",
  run: "润",
  ruo: "弱若",
  sa: "撒洒萨",
  sai: "赛塞",
  san: "三散伞",
  sang: "丧桑",
  sao: "扫骚",
  se: "色涩塞",
  sen: "森",
  seng: "僧",
  sha: "杀沙傻刹",
  shai: "筛骰晒",
  shan: "删闪山善扇衫",
  shang: "伤上商赏尚",
  shao: "少稍烧哨绍",
  she: "设射摄涉舍社蛇",
  shen: "深身神审伸慎申甚",
  sheng: "生声升胜省圣剩",
  shi: "示世史适事时实式视使施识市石十始失试是",
  shou: "收手首受守售瘦兽",
  shu: "术数属鼠输书树熟述舒束疏",
  shua: "刷耍",
  shuai: "率衰甩帅",
  shuan: "栓",
  shuang: "双爽霜",
  shui: "水谁睡税",
  shun: "顺瞬",
  shuo: "说硕烁",
  si: "私思四死丝司似斯",
  song: "送松宋耸",
  sou: "搜艘",
  su: "素速宿俗诉塑肃",
  suan: "算酸蒜",
  sui: "随碎岁虽遂",
  sun: "损孙笋",
  suo: "索缩锁所",
  ta: "它他她踏塔塌",
  tai: "态台太抬泰",
  tan: "弹探谈叹坛炭摊",
  tang: "躺堂唐糖汤",
  tao: "套逃讨陶掏",
  te: "特",
  teng: "腾疼藤",
  ti: "体题提替梯踢剔",
  tian: "天添填田甜",
  tiao: "条调跳挑",
  tie: "贴铁",
  ting: "停听厅挺庭",
  tong: "统同通痛筒铜",
  tou: "头透投骰偷",
  tu: "图突涂土途吐徒",
  tuan: "团",
  tui: "推退腿",
  tun: "吞囤",
  tuo: "拖脱托妥拓",
  wa: "挖瓦娃蛙",
  wai: "外歪",
  wan: "玩完万弯晚碗丸",
  wang: "网往忘望王亡旺",
  wei: "位围微维为未尾危伪伟唯味",
  wen: "文稳问温纹闻",
  weng: "翁",
  wo: "我握窝卧",
  wu: "物雾误无五武舞屋污午",
  xi: "系细希息吸西洗袭喜戏习席稀",
  xia: "下夏峡狭瞎吓",
  xian: "显限先线现险鲜献闲",
  xiang: "项像详响向相想箱享香降",
  xiao: "效销小消校笑晓肖削",
  xie: "写血协斜鞋谢泄卸携",
  xin: "心新信辛薪",
  xing: "性星行型形醒兴幸",
  xiong: "凶胸雄兄",
  xiu: "修休袖秀锈",
  xu: "序需续虚许叙蓄须",
  xuan: "选渲旋悬宣玄",
  xue: "血雪学削穴",
  xun: "寻询循训迅讯巡",
  ya: "压亚雅牙押呀",
  yan: "颜言演延严验眼烟沿掩研盐",
  yang: "样养扬阳氧央洋",
  yao: "遥要摇药咬腰邀",
  ye: "野页夜也业叶液",
  yi: "移译异依一以已易意议益艺义遗亿仪宜",
  yin: "音隐阴引印因银饮",
  ying: "应影硬映营赢迎英",
  yong: "用永拥勇泳",
  you: "右优由有游友油又幼幽",
  yu: "域语预雨与于余遇育愈御宇",
  yuan: "原圆远源元员院愿援",
  yue: "乐月越约阅跃",
  yun: "运允云晕韵",
  za: "杂砸匝",
  zai: "载在再灾栽",
  zan: "暂赞攒",
  zang: "藏脏葬",
  zao: "造早噪遭槽燥",
  ze: "则责择泽",
  zei: "贼",
  zen: "怎",
  zeng: "增赠曾",
  zha: "炸扎闸渣眨",
  zhai: "窄摘债宅",
  zhan: "战展占站粘斩",
  zhang: "章长张障涨掌账",
  zhao: "照找召招着朝罩",
  zhe: "折这者遮哲",
  zhen: "帧诊真针震镇阵",
  zheng: "整正证争征政症",
  zhi: "置指值掷制知治直止只之志支质纸至职",
  zhong: "中重种终忠钟众",
  zhou: "昼周轴洲骤",
  zhu: "主注助住柱筑逐驻",
  zhua: "抓",
  zhuai: "拽",
  zhuan: "转专传砖赚",
  zhuang: "装状撞桩壮",
  zhui: "锥追坠缀",
  zhun: "准",
  zhuo: "桌捉卓着",
  zi: "字自资紫子姿仔",
  zong: "总纵宗综棕",
  zou: "走奏",
  zu: "组阻足族祖租",
  zuan: "钻",
  zui: "最嘴罪醉",
  zun: "尊遵",
  zuo: "作左做座坐昨"
});

/** @type {Map<string, string[]>} */
const CHAR_PINYIN_MAP = new Map();
for (const [syllable, chars] of Object.entries(PINYIN_SYLLABLE_CHARS)) {
  for (const ch of chars) {
    const existing = CHAR_PINYIN_MAP.get(ch);
    if (existing) {
      if (!existing.includes(syllable)) existing.push(syllable);
    } else {
      CHAR_PINYIN_MAP.set(ch, [syllable]);
    }
  }
}

/** @type {ReadonlyArray<readonly [string, string]>} */
const PINYIN_INITIAL_BOUNDS = Object.freeze([
  ["a", "阿"], ["b", "八"], ["c", "嚓"], ["d", "咑"], ["e", "妸"],
  ["f", "发"], ["g", "旮"], ["h", "铪"], ["j", "丌"], ["k", "咔"],
  ["l", "垃"], ["m", "妈"], ["n", "拿"], ["o", "噢"], ["p", "啪"],
  ["q", "期"], ["r", "然"], ["s", "撒"], ["t", "塌"], ["w", "挖"],
  ["x", "昔"], ["y", "压"], ["z", "匝"]
]);

/** @type {Intl.Collator | null} */
let pinyinCollator = null;
try {
  const col = new Intl.Collator("zh-Hans-CN-u-co-pinyin");
  if (col.compare("阿", "巴") < 0 && col.compare("八", "匝") < 0) {
    pinyinCollator = col;
  }
} catch {
  pinyinCollator = null;
}

/** @type {Map<string, string[]>} */
const fallbackInitialCache = new Map();

/**
 * Resolve pinyin readings (full syllables when known, or collator-derived
 * initial letter for any other CJK ideograph) for a single character.
 * @param {string} ch
 * @returns {string[]}
 */
export function getCharPinyin(ch) {
  if (!ch) return [];
  const direct = CHAR_PINYIN_MAP.get(ch);
  if (direct) return direct;
  if (!CJK_CHAR_RE.test(ch)) return [ch.toLowerCase()];

  const cached = fallbackInitialCache.get(ch);
  if (cached) return cached;

  if (pinyinCollator) {
    let lo = 0;
    let hi = PINYIN_INITIAL_BOUNDS.length - 1;
    let letter = "";
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (pinyinCollator.compare(ch, PINYIN_INITIAL_BOUNDS[mid][1]) >= 0) {
        letter = PINYIN_INITIAL_BOUNDS[mid][0];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const result = letter ? [letter] : [];
    fallbackInitialCache.set(ch, result);
    return result;
  }
  return [];
}

/**
 * Convert text into a primary full-pinyin string and an initials string.
 * @param {string} text
 * @returns {{ full: string; initials: string }}
 */
export function toPinyinStrings(text) {
  const fullParts = [];
  const initialParts = [];
  for (const ch of String(text || "")) {
    if (CJK_CHAR_RE.test(ch)) {
      const readings = getCharPinyin(ch);
      if (readings.length > 0) {
        fullParts.push(readings[0]);
        initialParts.push(readings[0][0]);
      }
    } else if (/[a-zA-Z0-9]/.test(ch)) {
      const lower = ch.toLowerCase();
      fullParts.push(lower);
      initialParts.push(lower);
    }
  }
  return { full: fullParts.join(""), initials: initialParts.join("") };
}

/**
 * Merge overlapping or adjacent highlight ranges and clamp them to `[0, maxLen]`.
 * @param {readonly HighlightRange[]} ranges
 * @param {number} maxLen
 * @returns {HighlightRange[]}
 */
export function mergeHighlightRanges(ranges, maxLen) {
  if (!ranges.length || maxLen <= 0) return [];
  const clamped = ranges
    .map(r => ({
      start: Math.max(0, Math.min(maxLen, r.start)),
      end: Math.max(0, Math.min(maxLen, r.end))
    }))
    .filter(r => r.end > r.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (clamped.length === 0) return [];
  /** @type {HighlightRange[]} */
  const merged = [{ ...clamped[0] }];
  for (let i = 1; i < clamped.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = clamped[i];
    if (curr.start <= prev.end) {
      if (curr.end > prev.end) prev.end = curr.end;
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

/**
 * Attempt pinyin (full syllable, partial syllable prefix, or initial-letter)
 * matching of an ASCII query against text containing CJK characters, returning
 * highlight ranges mapped back to the original character indices.
 *
 * @param {string} text
 * @param {string} rawQuery
 * @returns {{ score: number; ranges: HighlightRange[]; matchType: "full" | "initials" } | null}
 */
export function matchPinyin(text, rawQuery) {
  if (!text || !rawQuery || !CJK_CHAR_RE.test(text)) return null;
  const query = rawQuery.toLowerCase().replace(/\s+/g, "");
  if (!query || !/^[a-z0-9]+$/.test(query) || !/[a-z]/.test(query)) return null;

  /** @type {Array<{ charIndex: number; isCjk: boolean; isSep: boolean; readings: string[] }>} */
  const tokens = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const isCjk = CJK_CHAR_RE.test(ch);
    const isAlnum = !isCjk && /[a-zA-Z0-9]/.test(ch);
    tokens.push({
      charIndex: i,
      isCjk,
      isSep: !isCjk && !isAlnum,
      readings: isCjk ? getCharPinyin(ch) : (isAlnum ? [ch.toLowerCase()] : [])
    });
  }

  /**
   * @typedef {{ endToken: number; fullSteps: number; initialSteps: number; matchedIndices: number[] }} PinyinSearchState
   */

  /** @type {{ score: number; ranges: HighlightRange[]; matchType: "full" | "initials" } | null} */
  let best = null;

  for (let start = 0; start < tokens.length; start++) {
    if (tokens[start].readings.length === 0) continue;

    /** @type {Map<number, PinyinSearchState | null>} */
    const memo = new Map();

    /**
     * @param {number} tIdx
     * @param {number} qIdx
     * @returns {PinyinSearchState | null}
     */
    const dfs = (tIdx, qIdx) => {
      if (qIdx >= query.length) {
        return { endToken: tIdx, fullSteps: 0, initialSteps: 0, matchedIndices: [] };
      }
      if (tIdx >= tokens.length) return null;

      const key = tIdx * 1024 + qIdx;
      if (memo.has(key)) return memo.get(key) ?? null;

      const tok = tokens[tIdx];
      /** @type {PinyinSearchState | null} */
      let localBest = null;
      /**
       * @param {PinyinSearchState | null} candidate
       */
      const consider = candidate => {
        if (!candidate) return;
        if (!localBest) {
          localBest = candidate;
          return;
        }
        if (candidate.fullSteps > localBest.fullSteps) {
          localBest = candidate;
        } else if (
          candidate.fullSteps === localBest.fullSteps
          && candidate.matchedIndices.length < localBest.matchedIndices.length
        ) {
          localBest = candidate;
        }
      };

      if (tok.isSep) {
        if (qIdx > 0) {
          consider(dfs(tIdx + 1, qIdx));
        }
      } else {
        const remaining = query.slice(qIdx);
        for (const reading of tok.readings) {
          if (!reading) continue;
          // 1. Complete syllable match (or single ASCII character match).
          if (query.startsWith(reading, qIdx)) {
            const sub = dfs(tIdx + 1, qIdx + reading.length);
            if (sub) {
              consider({
                endToken: sub.endToken,
                fullSteps: sub.fullSteps + (tok.isCjk && reading.length > 1 ? 2 : 1),
                initialSteps: sub.initialSteps,
                matchedIndices: [tok.charIndex, ...sub.matchedIndices]
              });
            }
          }
          // 2. Final syllable prefix match (e.g. "liaoti" matching "聊天").
          if (reading.length > remaining.length && reading.startsWith(remaining)) {
            consider({
              endToken: tIdx + 1,
              fullSteps: remaining.length >= 2 ? 2 : 0,
              initialSteps: remaining.length === 1 ? 1 : 0,
              matchedIndices: [tok.charIndex]
            });
          }
          // 3. Initial letter match for CJK character (e.g. "lt" matching "聊天").
          if (tok.isCjk && reading.length > 1 && reading[0] === query[qIdx]) {
            const sub = dfs(tIdx + 1, qIdx + 1);
            if (sub) {
              consider({
                endToken: sub.endToken,
                fullSteps: sub.fullSteps,
                initialSteps: sub.initialSteps + 1,
                matchedIndices: [tok.charIndex, ...sub.matchedIndices]
              });
            }
          }
        }
      }

      memo.set(key, localBest);
      return localBest;
    };

    const found = dfs(start, 0);
    if (!found || found.matchedIndices.length === 0) continue;

    // Require at least one CJK char in the match so plain ASCII substrings are
    // handled by the direct substring matcher instead of pinyin.
    const touchedCjk = found.matchedIndices.some(idx => CJK_CHAR_RE.test(text[idx]));
    if (!touchedCjk) continue;

    const isFull = found.fullSteps >= found.initialSteps && found.fullSteps > 0;
    const baseScore = isFull ? 76 : 64;
    const startBonus = start === 0 ? 8 : 0;
    const coverageBonus = Math.min(10, Math.round((found.matchedIndices.length / text.length) * 10));
    const score = baseScore + startBonus + coverageBonus;

    if (!best || score > best.score) {
      const ranges = mergeHighlightRanges(
        found.matchedIndices.map(idx => ({ start: idx, end: idx + 1 })),
        text.length
      );
      best = {
        score,
        ranges,
        matchType: isFull ? "full" : "initials"
      };
    }
  }

  return best;
}

/**
 * Split text into words for fuzzy matching: runs of Latin letters and digits
 * (split again at camelCase boundaries) and runs of CJK characters.
 * @param {string} text
 * @returns {Array<{ start: number; end: number }>}
 */
function splitFuzzyWords(text) {
  /** @type {Array<{ start: number; end: number }>} */
  const words = [];
  let start = -1;
  /** @type {"latin" | "cjk" | null} */
  let kind = null;
  for (let i = 0; i <= text.length; i++) {
    const ch = i < text.length ? text[i] : "";
    const charKind = /[A-Za-z0-9]/.test(ch) ? "latin" : (ch && CJK_CHAR_RE.test(ch) ? "cjk" : null);
    const camelBreak = charKind === "latin" && kind === "latin" && /[A-Z]/.test(ch) && /[a-z]/.test(text[i - 1]);
    if (start >= 0 && (charKind !== kind || camelBreak)) {
      words.push({start, end: i});
      start = -1;
    }
    if (charKind && start < 0) start = i;
    kind = charKind;
  }
  return words;
}

/**
 * Fuzzy ordered subsequence match confined to a single word, so letters are
 * never stitched together across separate words. Returns a quality-gated score
 * and highlight ranges.
 *
 * @param {string} text
 * @param {string} queryLower
 * @param {boolean} allowLongProse
 * @returns {{ score: number; ranges: HighlightRange[] } | null}
 */
function matchFuzzy(text, queryLower, allowLongProse) {
  if (!text || queryLower.length < 2 || /\s/.test(queryLower)) return null;
  if (!allowLongProse && text.length > 120) return null;

  const textLower = text.toLowerCase();
  /** @type {{ score: number; ranges: HighlightRange[] } | null} */
  let best = null;

  for (const word of splitFuzzyWords(text)) {
    if (word.end - word.start < queryLower.length) continue;
    /** @type {number[]} */
    const indices = [];
    let cursor = word.start;
    for (let qi = 0; qi < queryLower.length; qi++) {
      const found = textLower.indexOf(queryLower[qi], cursor);
      if (found < 0 || found >= word.end) break;
      indices.push(found);
      cursor = found + 1;
    }
    if (indices.length !== queryLower.length) continue;

    const span = indices[indices.length - 1] - indices[0] + 1;
    const density = queryLower.length / span;
    if (density < 0.4) continue;

    let consecutive = 0;
    for (let i = 1; i < indices.length; i++) {
      if (indices[i] === indices[i - 1] + 1) consecutive++;
    }
    const startsWord = indices[0] === word.start;
    const score = Math.round(
      30
      + density * 14
      + (consecutive / Math.max(1, queryLower.length - 1)) * 8
      + (startsWord ? 6 : 0)
    );
    if (!best || score > best.score) {
      best = {
        score,
        ranges: mergeHighlightRanges(indices.map(idx => ({start: idx, end: idx + 1})), text.length)
      };
    }
  }
  return best;
}

/**
 * Match a single query string against a single field text using exact, prefix,
 * substring, pinyin, or fuzzy matching.
 *
 * @param {string} text
 * @param {string} query
 * @param {{ allowFuzzy?: boolean; allowLongProseFuzzy?: boolean }} [options]
 * @returns {{ score: number; ranges: HighlightRange[]; fuzzy: boolean } | null}
 */
export function matchFieldText(text, query, options = {}) {
  const cleanText = String(text || "");
  const cleanQuery = String(query || "").trim();
  if (!cleanText || !cleanQuery) return null;

  const textLower = cleanText.toLowerCase();
  const queryLower = cleanQuery.toLowerCase();

  // 1. Exact equality.
  if (textLower === queryLower) {
    return {
      score: 100,
      ranges: [{ start: 0, end: cleanText.length }],
      fuzzy: false
    };
  }

  // 2. Prefix / substring match (case-insensitive).
  const idx = textLower.indexOf(queryLower);
  if (idx >= 0) {
    const isPrefix = idx === 0;
    const isWordBoundary = !isPrefix && !/[a-z0-9]/.test(textLower[idx - 1]);
    const score = isPrefix ? 92 : (isWordBoundary ? 86 : 80);
    return {
      score,
      ranges: [{ start: idx, end: idx + cleanQuery.length }],
      fuzzy: false
    };
  }

  // 3. Space-normalized match for combos like "ctrl+shift+p" vs "Ctrl + Shift + P".
  const compactQuery = queryLower.replace(/\s+/g, "");
  if (compactQuery.length >= 2 && (compactQuery !== queryLower || /\s/.test(textLower))) {
    // Map compact indices back to original positions.
    /** @type {number[]} */
    const posMap = [];
    let compactText = "";
    for (let i = 0; i < textLower.length; i++) {
      if (!/\s/.test(textLower[i])) {
        posMap.push(i);
        compactText += textLower[i];
      }
    }
    const compactIdx = compactText.indexOf(compactQuery);
    if (compactIdx >= 0) {
      const start = posMap[compactIdx];
      const end = posMap[compactIdx + compactQuery.length - 1] + 1;
      return {
        score: 84,
        ranges: [{ start, end }],
        fuzzy: false
      };
    }
  }

  // 4. Built-in Chinese pinyin match.
  const pinyin = matchPinyin(cleanText, cleanQuery);
  if (pinyin) {
    return { score: pinyin.score, ranges: pinyin.ranges, fuzzy: false };
  }

  // 5. Fuzzy ordered subsequence match.
  if (options.allowFuzzy !== false) {
    const fuzzy = matchFuzzy(cleanText, queryLower, options.allowLongProseFuzzy === true);
    return fuzzy ? { ...fuzzy, fuzzy: true } : null;
  }

  return null;
}

/**
 * Create a default empty SettingsFilterState.
 * @returns {SettingsFilterState}
 */
export function createDefaultSettingsFilter() {
  return {
    scopes: [],
    modifiedOnly: false,
    starredOnly: false,
    recentOnly: false,
    reloadOnly: false,
    menusOnly: false,
    playerVisibleOnly: false
  };
}

/**
 * Normalize a partial SettingsFilterState into a complete filter state.
 * @param {Partial<SettingsFilterState> | null | undefined} partial
 * @returns {SettingsFilterState}
 */
export function normalizeSettingsFilter(partial) {
  const validScopes = (partial?.scopes ?? []).filter(
    /** @returns {s is SettingScope} */ s => s === "world" || s === "user" || s === "client"
  );
  return {
    scopes: [...new Set(validScopes)],
    modifiedOnly: partial?.modifiedOnly === true,
    starredOnly: partial?.starredOnly === true,
    recentOnly: partial?.recentOnly === true,
    reloadOnly: partial?.reloadOnly === true,
    menusOnly: partial?.menusOnly === true,
    playerVisibleOnly: partial?.playerVisibleOnly === true
  };
}

/**
 * Check whether any Settings filter chip is active.
 * @param {Partial<SettingsFilterState> | null | undefined} filter
 * @returns {boolean}
 */
export function hasActiveSettingsFilter(filter) {
  if (!filter) return false;
  return (filter.scopes?.length ?? 0) > 0
    || filter.modifiedOnly === true
    || filter.starredOnly === true
    || filter.recentOnly === true
    || filter.reloadOnly === true
    || filter.menusOnly === true
    || filter.playerVisibleOnly === true;
}

/**
 * Test whether a SettingRecord or MenuRecord passes the active SettingsFilterState.
 * @param {SettingRecord | MenuRecord} record
 * @param {SettingsFilterState} filter
 * @returns {boolean}
 */
export function matchesSettingsFilter(record, filter) {
  if (filter.playerVisibleOnly && !record.playerVisible) return false;
  if (filter.starredOnly && !record.starred) return false;

  if (record.kind === "menu") {
    if (filter.scopes.length > 0) return false;
    if (filter.modifiedOnly) return false;
    if (filter.recentOnly) return false;
    if (filter.reloadOnly) return false;
    return true;
  }

  if (filter.menusOnly) return false;
  if (filter.scopes.length > 0 && !filter.scopes.includes(record.scope)) return false;
  if (filter.modifiedOnly && !record.isModified) return false;
  if (filter.recentOnly && !record.recentlyChanged) return false;
  if (filter.reloadOnly && !record.requiresReload) return false;
  return true;
}

/**
 * Create a default empty KeybindingsFilterState.
 * @returns {KeybindingsFilterState}
 */
export function createDefaultKeybindingsFilter() {
  return {
    conflictsOnly: false,
    modifiedOnly: false,
    unboundOnly: false,
    hasUneditableOnly: false,
    starredOnly: false
  };
}

/**
 * Normalize a partial KeybindingsFilterState into a complete filter state.
 * @param {Partial<KeybindingsFilterState> | null | undefined} partial
 * @returns {KeybindingsFilterState}
 */
export function normalizeKeybindingsFilter(partial) {
  return {
    conflictsOnly: partial?.conflictsOnly === true,
    modifiedOnly: partial?.modifiedOnly === true,
    unboundOnly: partial?.unboundOnly === true,
    hasUneditableOnly: partial?.hasUneditableOnly === true,
    starredOnly: partial?.starredOnly === true
  };
}

/**
 * Check whether any Keybindings filter chip is active.
 * @param {Partial<KeybindingsFilterState> | null | undefined} filter
 * @returns {boolean}
 */
export function hasActiveKeybindingsFilter(filter) {
  if (!filter) return false;
  return filter.conflictsOnly === true
    || filter.modifiedOnly === true
    || filter.unboundOnly === true
    || filter.hasUneditableOnly === true
    || filter.starredOnly === true;
}

/**
 * Test whether a KeybindingRecord passes the active KeybindingsFilterState.
 * @param {KeybindingRecord} record
 * @param {KeybindingsFilterState} filter
 * @returns {boolean}
 */
export function matchesKeybindingsFilter(record, filter) {
  if (filter.conflictsOnly && !record.hasConflict) return false;
  if (filter.modifiedOnly && !record.isModified) return false;
  if (filter.unboundOnly && !record.isUnbound) return false;
  if (filter.hasUneditableOnly && !record.hasUneditable) return false;
  if (filter.starredOnly && !record.starred) return false;
  return true;
}

/** @type {Readonly<Record<SearchHitSource, number>>} */
const SOURCE_WEIGHTS = Object.freeze({
  title: 1.35,
  menu: 1.3,
  key: 1.25,
  binding: 1.25,
  english: 1.15,
  module: 1.0,
  choice: 0.95,
  hint: 0.8
});

/**
 * @typedef {{
 *   source: SearchHitSource;
 *   text: string;
 *   allowFuzzy?: boolean;
 * }} SearchableField
 */

/**
 * Build searchable field descriptors for a SettingRecord.
 * @param {SettingRecord} record
 * @returns {SearchableField[]}
 */
function fieldsForSetting(record) {
  /** @type {SearchableField[]} */
  const fields = [
    { source: "title", text: record.name },
    { source: "key", text: record.id },
    { source: "module", text: record.sourceTitle }
  ];
  if (record.namespace !== record.sourceTitle) {
    fields.push({ source: "module", text: record.namespace });
  }
  if (record.englishName && record.englishName.toLowerCase() !== record.name.toLowerCase()) {
    fields.push({ source: "english", text: record.englishName });
  }
  if (record.choices) {
    for (const choice of record.choices) {
      fields.push({ source: "choice", text: choice.label });
      if (choice.englishLabel && choice.englishLabel.toLowerCase() !== choice.label.toLowerCase()) {
        fields.push({ source: "english", text: choice.englishLabel });
      }
      if (choice.value && choice.value.toLowerCase() !== choice.label.toLowerCase()) {
        fields.push({ source: "choice", text: choice.value, allowFuzzy: false });
      }
    }
  }
  if (record.hint) {
    fields.push({ source: "hint", text: record.hint, allowFuzzy: false });
  }
  if (record.englishHint && record.englishHint.toLowerCase() !== record.hint.toLowerCase()) {
    fields.push({ source: "english", text: record.englishHint, allowFuzzy: false });
  }
  return fields;
}

/**
 * Build searchable field descriptors for a MenuRecord.
 * @param {MenuRecord} record
 * @returns {SearchableField[]}
 */
function fieldsForMenu(record) {
  /** @type {SearchableField[]} */
  const fields = [
    { source: "menu", text: record.name }
  ];
  if (record.label && record.label.toLowerCase() !== record.name.toLowerCase()) {
    fields.push({ source: "menu", text: record.label });
  }
  fields.push({ source: "key", text: record.id });
  fields.push({ source: "module", text: record.sourceTitle });
  if (record.namespace !== record.sourceTitle) {
    fields.push({ source: "module", text: record.namespace });
  }
  if (record.englishName && record.englishName.toLowerCase() !== record.name.toLowerCase()) {
    fields.push({ source: "english", text: record.englishName });
  }
  if (record.englishLabel && record.englishLabel.toLowerCase() !== record.label.toLowerCase()) {
    fields.push({ source: "english", text: record.englishLabel });
  }
  if (record.hint) {
    fields.push({ source: "menu", text: record.hint, allowFuzzy: false });
  }
  if (record.englishHint && record.englishHint.toLowerCase() !== record.hint.toLowerCase()) {
    fields.push({ source: "english", text: record.englishHint, allowFuzzy: false });
  }
  return fields;
}

/**
 * Build searchable field descriptors for a KeybindingRecord.
 * @param {KeybindingRecord} record
 * @returns {SearchableField[]}
 */
function fieldsForKeybinding(record) {
  /** @type {SearchableField[]} */
  const fields = [
    { source: "title", text: record.name },
    { source: "key", text: record.id },
    { source: "module", text: record.sourceTitle }
  ];
  if (record.namespace !== record.sourceTitle) {
    fields.push({ source: "module", text: record.namespace });
  }
  for (const combo of record.effectiveBindings) {
    const display = formatComboDisplay(combo);
    if (display) fields.push({ source: "binding", text: display });
    const rawKey = getComboKey(combo);
    if (rawKey && rawKey.toLowerCase() !== display.toLowerCase()) {
      fields.push({ source: "binding", text: rawKey, allowFuzzy: false });
    }
  }
  if (record.englishName && record.englishName.toLowerCase() !== record.name.toLowerCase()) {
    fields.push({ source: "english", text: record.englishName });
  }
  if (record.hint) {
    fields.push({ source: "hint", text: record.hint, allowFuzzy: false });
  }
  if (record.englishHint && record.englishHint.toLowerCase() !== record.hint.toLowerCase()) {
    fields.push({ source: "english", text: record.englishHint, allowFuzzy: false });
  }
  return fields;
}

/**
 * Evaluate a query (single or multi-token) against a list of searchable fields,
 * returning sorted hit attributions with merged highlight ranges.
 *
 * @param {readonly SearchableField[]} fields
 * @param {string} trimmedQuery
 * @param {readonly string[]} tokens
 * @returns {{ score: number; primarySource: SearchHitSource; hits: SearchHitAttribution[]; tier: SearchMatchTier } | null}
 */
function evaluateRecordFields(fields, trimmedQuery, tokens) {
  let strong = false;
  /** @type {Map<string, SearchHitAttribution>} */
  const hitByFieldKey = new Map();

  /**
   * @param {SearchableField} field
   * @param {number} rawScore
   * @param {HighlightRange[]} ranges
   */
  const recordHit = (field, rawScore, ranges) => {
    const weighted = Math.round(rawScore * SOURCE_WEIGHTS[field.source]);
    const fieldKey = `${field.source}:${field.text}`;
    const existing = hitByFieldKey.get(fieldKey);
    if (existing) {
      existing.ranges = mergeHighlightRanges([...existing.ranges, ...ranges], field.text.length);
      if (weighted > existing.score) existing.score = weighted;
    } else {
      hitByFieldKey.set(fieldKey, {
        source: field.source,
        text: field.text,
        ranges: mergeHighlightRanges(ranges, field.text.length),
        score: weighted
      });
    }
  };

  // First try matching the full query phrase directly across all fields.
  let fullPhraseMatched = false;
  for (const field of fields) {
    const m = matchFieldText(field.text, trimmedQuery, { allowFuzzy: field.allowFuzzy });
    if (m) {
      fullPhraseMatched = true;
      if (!m.fuzzy) strong = true;
      recordHit(field, m.score + (tokens.length > 1 ? 8 : 0), m.ranges);
    }
  }

  // For multi-token queries where the full phrase didn't match directly,
  // require every token to match at least one field (AND semantics).
  if (!fullPhraseMatched && tokens.length > 1) {
    let everyTokenStrong = true;
    for (const token of tokens) {
      let tokenMatched = false;
      let tokenStrong = false;
      for (const field of fields) {
        const m = matchFieldText(field.text, token, { allowFuzzy: field.allowFuzzy });
        if (m) {
          tokenMatched = true;
          if (!m.fuzzy) tokenStrong = true;
          recordHit(field, m.score, m.ranges);
        }
      }
      if (!tokenMatched) return null;
      if (!tokenStrong) everyTokenStrong = false;
    }
    strong = everyTokenStrong;
  } else if (!fullPhraseMatched) {
    return null;
  }

  const hits = [...hitByFieldKey.values()].sort((a, b) => b.score - a.score);
  if (hits.length === 0) return null;

  // Boost slightly when multiple distinct hit sources corroborate a match.
  const distinctSources = new Set(hits.map(h => h.source)).size;
  const totalScore = hits[0].score + Math.min(12, (distinctSources - 1) * 4);

  return {
    score: totalScore,
    primarySource: hits[0].source,
    hits,
    tier: strong ? "strong" : "weak"
  };
}

/**
 * Search the ConfigCatalog with bilingual, pinyin, fuzzy, and exact matching,
 * combinable mode-specific filter chips, hit-source attribution, highlight
 * ranges, and per-group match distribution.
 *
 * @param {ConfigCatalog} catalog
 * @param {SearchQueryOptions} options
 * @returns {SearchResult}
 */
export function searchCatalog(catalog, options) {
  const mode = options.mode === "keybindings" ? "keybindings" : "settings";
  const rawQuery = String(options.query ?? "");
  const trimmedQuery = rawQuery.trim();
  const tokens = trimmedQuery ? trimmedQuery.split(/\s+/).filter(Boolean) : [];
  const settingsFilter = normalizeSettingsFilter(options.settingsFilter);
  const keybindingsFilter = normalizeKeybindingsFilter(options.keybindingsFilter);

  /** @type {SearchResultItem[]} */
  const matched = [];

  if (mode === "settings") {
    /** @type {Array<SettingRecord | MenuRecord>} */
    const pool = [...catalog.settingsList, ...catalog.menusList];
    for (const record of pool) {
      if (!matchesSettingsFilter(record, settingsFilter)) continue;

      if (trimmedQuery === "") {
        matched.push({
          kind: record.kind,
          id: record.id,
          namespace: record.namespace,
          sourceTitle: record.sourceTitle,
          domainId: record.domainId,
          score: 0,
          tier: "strong",
          primarySource: record.kind === "menu" ? "menu" : "title",
          hits: [],
          record
        });
        continue;
      }

      const fields = record.kind === "menu" ? fieldsForMenu(record) : fieldsForSetting(record);
      const evaluation = evaluateRecordFields(fields, trimmedQuery, tokens);
      if (!evaluation) continue;

      matched.push({
        kind: record.kind,
        id: record.id,
        namespace: record.namespace,
        sourceTitle: record.sourceTitle,
        domainId: record.domainId,
        score: evaluation.score,
        tier: evaluation.tier,
        primarySource: evaluation.primarySource,
        hits: evaluation.hits,
        record
      });
    }
  } else {
    for (const record of catalog.keybindingsList) {
      if (!matchesKeybindingsFilter(record, keybindingsFilter)) continue;

      if (trimmedQuery === "") {
        matched.push({
          kind: "keybinding",
          id: record.id,
          namespace: record.namespace,
          sourceTitle: record.sourceTitle,
          domainId: record.domainId,
          score: 0,
          tier: "strong",
          primarySource: "title",
          hits: [],
          record
        });
        continue;
      }

      const fields = fieldsForKeybinding(record);
      const evaluation = evaluateRecordFields(fields, trimmedQuery, tokens);
      if (!evaluation) continue;

      matched.push({
        kind: "keybinding",
        id: record.id,
        namespace: record.namespace,
        sourceTitle: record.sourceTitle,
        domainId: record.domainId,
        score: evaluation.score,
        tier: evaluation.tier,
        primarySource: evaluation.primarySource,
        hits: evaluation.hits,
        record
      });
    }
  }

  if (trimmedQuery !== "") {
    matched.sort((a, b) =>
      ((a.tier === b.tier ? 0 : (a.tier === "strong" ? -1 : 1)))
      || (b.score - a.score)
      || a.sourceTitle.localeCompare(b.sourceTitle, catalog.locale)
      || a.id.localeCompare(b.id)
    );
  }

  // Compute per-group distribution across ALL matched items (before optional limit).
  /** @type {Map<string, SearchGroupDistribution>} */
  const distMap = new Map();
  for (const item of matched) {
    const groupId = item.namespace;
    const label = item.sourceTitle;
    const existing = distMap.get(groupId);
    if (existing) {
      existing.count++;
    } else {
      distMap.set(groupId, { groupId, label, count: 1 });
    }
  }

  const distribution = [...distMap.values()].sort((a, b) =>
    (b.count - a.count)
    || a.label.localeCompare(b.label, catalog.locale)
    || a.groupId.localeCompare(b.groupId)
  );

  const total = matched.length;
  const limit = typeof options.limit === "number" && options.limit > 0
    ? Math.floor(options.limit)
    : undefined;
  const items = limit !== undefined ? matched.slice(0, limit) : matched;

  return {
    mode,
    query: rawQuery,
    total,
    items,
    distribution
  };
}

/** @type {ReadonlySet<string>} */
const STANDALONE_MODIFIER_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "ShiftLeft",
  "ShiftRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
  "OSLeft",
  "OSRight",
  "Control",
  "Shift",
  "Alt",
  "Meta"
]);

/**
 * Normalize either a RawKeybindingCombo or a browser KeyboardEvent-like object
 * into a clean KeybindingCombo suitable for reverse lookup or recording.
 * Returns `null` for empty inputs or standalone modifier key presses.
 *
 * @param {RawKeybindingCombo | {
 *   code?: string;
 *   key?: string;
 *   ctrlKey?: boolean;
 *   altKey?: boolean;
 *   shiftKey?: boolean;
 *   metaKey?: boolean;
 *   modifiers?: readonly string[];
 * } | null | undefined} input
 * @param {{ treatMetaAsControl?: boolean }} [options]
 * @returns {KeybindingCombo | null}
 */
export function normalizeRecordedCombo(input, options = {}) {
  if (!input || typeof input !== "object") return null;

  const isEventLike = "code" in input || "ctrlKey" in input || "altKey" in input || "shiftKey" in input || "metaKey" in input;
  const rawKey = isEventLike
    ? String(/** @type {{ code?: string; key?: string }} */ (input).code || input.key || "").trim()
    : String(input.key || "").trim();

  if (!rawKey || STANDALONE_MODIFIER_CODES.has(rawKey)) return null;

  /** @type {string[]} */
  const rawMods = [];
  if (Array.isArray(input.modifiers)) {
    rawMods.push(...input.modifiers);
  }
  if (isEventLike) {
    const ev = /** @type {{ ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; metaKey?: boolean }} */ (input);
    if (ev.ctrlKey) rawMods.push("Control");
    if (ev.altKey) rawMods.push("Alt");
    if (ev.shiftKey) rawMods.push("Shift");
    if (ev.metaKey) rawMods.push(options.treatMetaAsControl ? "Control" : "Meta");
  }

  return normalizeKeybindingCombo({
    key: rawKey,
    modifiers: normalizeModifiers(rawMods)
  });
}

/**
 * Reverse-lookup all visible keybinding actions triggered by a recorded key
 * combo (exact combo matches plus optional Foundry `reservedModifiers` matches),
 * ordered by Foundry execution precedence & registration order.
 *
 * @param {ConfigCatalog} catalog
 * @param {RawKeybindingCombo | {
 *   code?: string;
 *   key?: string;
 *   ctrlKey?: boolean;
 *   altKey?: boolean;
 *   shiftKey?: boolean;
 *   metaKey?: boolean;
 *   modifiers?: readonly string[];
 * } | null | undefined} comboInput
 * @param {{
 *   draftBindings?: ReadonlyMap<string, readonly RawKeybindingCombo[]> | Record<string, readonly RawKeybindingCombo[]>;
 *   includeReservedModifiers?: boolean;
 *   treatMetaAsControl?: boolean;
 *   mac?: boolean;
 * }} [options]
 * @returns {KeyComboLookupResult}
 */
export function lookupKeybindingByCombo(catalog, comboInput, options = {}) {
  const combo = normalizeRecordedCombo(comboInput, {
    treatMetaAsControl: options.treatMetaAsControl
  });
  if (!combo) {
    return {
      combo: { key: "", modifiers: [] },
      comboKey: "",
      displayCombo: "",
      matches: [],
      hasConflict: false
    };
  }

  const comboKey = getComboKey(combo);
  const displayCombo = formatComboDisplay(combo, { mac: options.mac });
  const includeReserved = options.includeReservedModifiers !== false;
  const targetModSet = new Set(combo.modifiers);
  const draftBindings = options.draftBindings;

  /**
   * @param {string} actionId
   * @returns {readonly RawKeybindingCombo[] | undefined}
   */
  const getDraft = actionId => {
    if (!draftBindings) return undefined;
    if (draftBindings instanceof Map) return draftBindings.get(actionId);
    const obj = /** @type {Record<string, readonly RawKeybindingCombo[]>} */ (draftBindings);
    return Object.hasOwn(obj, actionId) ? obj[actionId] : undefined;
  };

  /** @type {KeybindingConflictParticipant[]} */
  const matches = [];

  for (const record of catalog.keybindingsList) {
    const uneditableSet = new Set(record.uneditable.map(getComboKey));
    const draftEditable = getDraft(record.id);
    const effective = draftEditable !== undefined
      ? normalizeKeybindingList([...record.uneditable, ...normalizeKeybindingList(draftEditable)])
      : record.effectiveBindings;

    /** @type {{ combo: KeybindingCombo; uneditable: boolean; exact: boolean } | null} */
    let bestBindingMatch = null;
    const reservedSet = new Set(record.reservedModifiers);

    for (const binding of effective) {
      if (binding.key !== combo.key) continue;
      const bindingComboKey = getComboKey(binding);
      const isUneditable = uneditableSet.has(bindingComboKey);

      if (bindingComboKey === comboKey) {
        bestBindingMatch = { combo: binding, uneditable: isUneditable, exact: true };
        break;
      }

      if (includeReserved && reservedSet.size > 0) {
        const allRequiredPresent = binding.modifiers.every(mod => targetModSet.has(mod));
        if (!allRequiredPresent) continue;
        const bindingModSet = new Set(binding.modifiers);
        const extrasAreReserved = combo.modifiers.every(mod => bindingModSet.has(mod) || reservedSet.has(mod));
        if (extrasAreReserved && !bestBindingMatch) {
          bestBindingMatch = { combo: binding, uneditable: isUneditable, exact: false };
        }
      }
    }

    if (!bestBindingMatch) continue;

    matches.push({
      actionId: record.id,
      namespace: record.namespace,
      sourceTitle: record.sourceTitle,
      name: record.name,
      precedence: record.precedence,
      precedenceLabel: record.precedenceLabel,
      order: record.order,
      uneditable: bestBindingMatch.uneditable,
      restricted: record.restricted,
      rank: 1,
      combo: bestBindingMatch.combo
    });
  }

  matches.sort(compareKeybindingExecutionOrder);
  for (let i = 0; i < matches.length; i++) {
    matches[i].rank = i + 1;
  }

  return {
    combo,
    comboKey,
    displayCombo,
    matches,
    hasConflict: matches.length >= 2
  };
}

/**
 * Helper to format a key label for UI search summaries.
 * @param {string} keyCode
 * @returns {string}
 */
export function formatSearchKeyLabel(keyCode) {
  return formatKeyCode(keyCode);
}
