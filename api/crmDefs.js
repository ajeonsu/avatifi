/**
 * Shared CRM definitions — parity with GAS 営業.gs & 依頼台帳.gs.
 */

const CRM_ROLES = ['管理', 'マーケ', 'IS', 'FS', 'CS', '制作'];
const CRM_STAGES = ['リード', 'アポ', '着座', '見込み', '受注', '失注', '対象外'];
const CRM_CATS = ['受注', '見込み', '協業', '引き継ぎ', 'リスケ', '未着座', '失注', '無効', '取消'];
const CRM_WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const CRM_MANUAL_PAY_METHODS = ['現金・振込'];

const CRM_RULE_HEADERS = [
  '支払い方法',
  '決済日（から）',
  '決済日（まで）',
  '入金の月（何か月後）',
  '入金日',
  '週の締め（曜日）',
  '締めから何日後',
  '休みの日の入金',
  '最低振込額',
  '出典・メモ',
];

const CRM_DEFAULT_SERVICES = [
  { name: 'Avatifi', production: true },
  { name: 'URIBOH・Avatifi', production: true },
  { name: 'URIBOH', production: false },
  { name: 'YouTubeコンサル', production: false },
  { name: 'SNS総研', production: false },
  { name: 'URIBOH取次店', production: false },
  { name: 'セルトーク', production: false },
  { name: 'コミュニティ', production: false },
];

const CRM_DEFAULT_SOURCES = [
  'セミナー',
  '協賛セミナー',
  '交流会',
  '代理店の紹介',
  '紹介',
  'BNI',
  'SNS',
  'アプリ',
  '広告',
  'テレアポ',
  '展示会',
  'メルマガ',
  '既存のお客様',
  'その他',
];

const CRM_DEFAULT_RESULTS = [
  { name: '申込書送付(受注)', cat: '受注' },
  { name: '口頭合意', cat: '見込み' },
  { name: '見込みA', cat: '見込み' },
  { name: '見込みB', cat: '見込み' },
  { name: '見込みC', cat: '見込み' },
  { name: '協業', cat: '協業' },
  { name: '協業見込み', cat: '協業' },
  { name: '谷さんへ繋ぎ', cat: '引き継ぎ' },
  { name: 'リスケ打診(こちら都合)', cat: 'リスケ' },
  { name: 'リスケ打診(先方都合)', cat: 'リスケ' },
  { name: '未着座', cat: '未着座' },
  { name: '失注', cat: '失注' },
  { name: '商談対象外（無効商談）', cat: '無効' },
  { name: 'クーリングオフ', cat: '取消' },
];

const DEFAULT_COSTS = [
  ['$→円のレート', 155],
  ['HeyGen 月額（$）', 29],
  ['依頼なしの注意（日）', 7],
  ['依頼なしの警告（日）', 14],
];

const DEFAULT_PRICES = [
  ['5', 29800],
  ['7', ''],
  ['10', 39800],
  ['20', 69800],
  ['30', 99800],
];

const PLAN_CHOICES = ['5', '7', '10', '15', '20', '30', '無制限'];
const CONTRACT_STATES = ['契約中', 'トライアル', '解約予定', '終了'];
const VOICE_OPTIONS = ['A：お客様が録音', 'B：ElevenLabsで作る'];
const PLAN_KINDS = ['アバター', '自動編集', 'トライアル'];
const CONTACT_CHOICES = ['LINE', 'メール'];
const AUTO_CHOICES = ['5', '10', '15', '無制限'];
const AGENCY_STATES = ['契約中', '終了'];
const REQ_STATUSES = [
  '受付',
  '聞き返し中',
  '台本づくり',
  '社内確認待ち',
  '台本確認待ち',
  '録音待ち',
  '撮影待ち',
  '制作中',
  '納品済み',
  '上限超過',
  '保留',
  '取消',
];

const CRM_FIXED_LISTS = {
  連絡手段: ['LINE', 'メール', '電話', 'Threads', 'Instagram', 'X', 'Messenger', 'アプリ', 'その他'],
  施策の種類: ['セミナー', '協賛セミナー', '交流会', 'ランチ会', '展示会', '定例MTG', 'その他'],
  形式: ['オンライン', 'オフライン'],
  開催の状態: ['予定', '開催済', '中止', '延期'],
  代理店の区分: ['代理店'],
  関係: ['顧客', 'その他'],
  フィーの決め方: ['通常', '初期費用の50%'],
  定期決済の登録: ['登録済', '未登録', '登録不要（解約予定）', '登録不要'],
  Googleフォーム: ['未共有', '共有済', '回収済', '不要'],
  参加の結果: ['参加', '不参加'],
};

const CRM_DEAL_FIELDS = [
  ['id', '商談ID', 'id', '自動'],
  ['leadDate', 'リード獲得日', 'date', 'マーケ'],
  ['name', 'お名前', 'text', 'マーケ'],
  ['company', '会社名', 'text', 'マーケ'],
  ['industry', '業種', 'text', 'マーケ'],
  ['channel', '連絡手段', 'choice:連絡手段', 'マーケ'],
  ['email', 'メールアドレス', 'text', 'マーケ'],
  ['sns', 'SNSのURL', 'url', 'マーケ'],
  ['followers', 'フォロワー数', 'number', 'マーケ'],
  ['source', '経路', 'choice:経路', 'マーケ'],
  ['sourceDetail', '経路の詳細', 'text', 'マーケ'],
  ['leadOwner', 'リード獲得者', 'person', 'マーケ'],
  ['apoOwner', 'アポ獲得者', 'person', 'IS'],
  ['apoDate', 'アポ獲得日', 'date', 'IS'],
  ['sentText', '送った文面', 'longtext', 'IS'],
  ['replyText', '返ってきた文面', 'longtext', 'IS'],
  ['proposal', '提案する商材', 'choice:サービス', 'IS'],
  ['closer', '商談者', 'person', 'FS'],
  ['meetPlan', '商談予定日', 'date', 'FS'],
  ['meetDate', '商談実施日', 'date', 'FS'],
  ['result', '商談結果', 'choice:商談結果', 'FS'],
  ['reason', '結果の理由', 'text', 'FS'],
  ['nextDate', '次の連絡日', 'date', 'FS'],
  ['hearing', 'ヒアリングメモ', 'longtext', 'FS'],
  ['memo', 'メモ', 'longtext', 'FS'],
  ['wonService', '受注した商材', 'choice:サービス', '受注'],
  ['wonInit', '受注：初期費用（税込）', 'yen', '受注'],
  ['wonFee', '受注：月額（税込）', 'yen', '受注'],
  ['wonDate', '受注日', 'date', '受注'],
  ['customer', '顧客名（台帳）', 'ro', '自動'],
  ['resultDate', '結果を変えた日', 'ro', '自動'],
  ['updatedAt', '最終更新', 'ro-dt', '自動'],
  ['updatedBy', '更新した人', 'ro', '自動'],
  ['title', '役職', 'text', 'マーケ'],
  ['business', '事業内容', 'text', 'マーケ'],
  ['background', '事前課題（参加背景）', 'longtext', 'マーケ'],
];

const CRM_CAMP_FIELDS = [
  ['id', '施策ID', 'id', '自動'],
  ['name', '施策名', 'text', '基本'],
  ['kind', '種類', 'choice:施策の種類', '基本'],
  ['theme', 'テーマ', 'text', 'テーマ・資料'],
  ['date', '開催日', 'date', '基本'],
  ['time', '時間', 'text', '基本'],
  ['format', '形式', 'choice:形式', '基本'],
  ['state', '開催の状態', 'choice:開催の状態', '基本'],
  ['partner', '協業者', 'text', '中身'],
  ['speaker', '講演者', 'text', '中身'],
  ['pm', 'PM', 'person', '中身'],
  ['place', '場所', 'longtext', '中身'],
  ['fee', '参加費用', 'text', '中身'],
  ['entry', '参加者の管理', 'url', '中身'],
  ['planned', '参加予定人数', 'text', '中身'],
  ['schedule', 'タイムスケジュール', 'longtext', '中身'],
  ['image', '集客用画像', 'text', '中身'],
  ['memo', '備考', 'longtext', '中身'],
  ['imported', '参加者（取り込み）', 'longtext', '取り込み'],
  ['updatedAt', '最終更新', 'ro-dt', '自動'],
  ['updatedBy', '更新した人', 'ro', '自動'],
  ['goalPeople', '目標の参加者数', 'number', '目標'],
  ['goalApo', '目標のアポ', 'number', '目標'],
  ['goalWon', '目標の契約', 'number', '目標'],
  ['goalAmount', '目標の金額', 'yen', '目標'],
  ['material', '資料（URL）', 'url', 'テーマ・資料'],
  ['banner', '募集バナー（URL）', 'url', 'テーマ・資料'],
];

const CRM_PEOPLE_FIELDS = [
  ['id', '参加者ID', 'id', '自動'],
  ['camp', '施策ID', 'text', '自動'],
  ['campName', '施策名', 'text', '自動'],
  ['company', '会社名', 'text', '基本'],
  ['name', 'お名前', 'text', '基本'],
  ['title', '役職', 'text', '基本'],
  ['background', '事前課題（参加背景）', 'longtext', '基本'],
  ['business', '事業内容', 'text', '基本'],
  ['state', '参加', 'choice:参加の結果', '基本'],
  ['staff', '担当（社内）', 'person', '基本'],
  ['deal', '商談ID', 'ro', '自動'],
  ['memo', 'メモ', 'longtext', '基本'],
  ['updatedAt', '最終更新', 'ro-dt', '自動'],
  ['updatedBy', '更新した人', 'ro', '自動'],
];

const CRM_CARD_FIELDS = [
  ['id', '名刺ID', 'id', '自動'],
  ['date', '交換日', 'date', '基本'],
  ['company', '会社名', 'text', '基本'],
  ['name', 'お名前', 'text', '基本'],
  ['title', '役職', 'text', '基本'],
  ['email', 'メールアドレス', 'text', '連絡先'],
  ['phone', '電話', 'text', '連絡先'],
  ['address', '住所', 'text', '連絡先'],
  ['url', 'ホームページ', 'url', '連絡先'],
  ['place', '交換した場所', 'text', '基本'],
  ['owner', '交換した人', 'person', '基本'],
  ['memo', 'メモ', 'longtext', '基本'],
  ['photo', '名刺の写真', 'url', '読み取り'],
  ['ocr', '読み取った文字', 'longtext', '読み取り'],
  ['deal', '商談ID', 'ro', '自動'],
  ['updatedAt', '最終更新', 'ro-dt', '自動'],
  ['updatedBy', '更新した人', 'ro', '自動'],
];

const CRM_AGENCY_FIELDS = [
  ['name', '代理店名', 'text', '基本'],
  ['start', '代理店契約日', 'date', '基本'],
  ['state', '状態', 'choice:代理店の状態', '基本'],
  ['end', '終了日', 'date', '基本'],
  ['owner', '担当者', 'text', '基本'],
  ['contact', '連絡先', 'text', '基本'],
  ['memo', 'メモ', 'longtext', '基本'],
  ['feeRule', 'フィーの決め方', 'choice:フィーの決め方', '基本'],
  ['kind', '区分', 'choice:代理店の区分', '進捗'],
  ['relation', '関係', 'choice:関係', '進捗'],
  ['mtg', '定例MTG日', 'date', '進捗'],
  ['imported', '取次先（取り込み）', 'longtext', '取り込み'],
  ['updatedAt', '最終更新', 'ro-dt', '自動'],
  ['updatedBy', '更新した人', 'ro', '自動'],
];

const CRM_CUST_FIELDS = [
  ['name', '顧客名', 'ro', '基本'],
  ['company', '会社名', 'text', '基本'],
  ['kana', '読み', 'text', '基本'],
  ['industry', '業種', 'text', '基本'],
  ['service', '契約サービス', 'choice:サービス', '契約'],
  ['kind', 'プランの種類', 'choice:プランの種類', '契約'],
  ['plan', 'プランの本数', 'choice:プランの本数', '契約'],
  ['auto', '自動編集の本数', 'choice:自動編集の本数', '契約'],
  ['planName', 'プラン名（自動）', 'ro', '契約'],
  ['state', '契約状態', 'choice:契約状態', '契約'],
  ['contract', '契約日', 'date', '契約'],
  ['end', '契約の終わり', 'date', '契約'],
  ['notice', '解約の申し出日', 'date', '契約'],
  ['start', '開始日', 'date', '契約'],
  ['sales', '担当営業', 'person', '契約'],
  ['cs', 'CS担当', 'person', 'CS'],
  ['materials', '提供した素材（リンク）', 'links', 'CS'],
  ['agency', '紹介した代理店', 'choice:代理店', '契約'],
  ['source', '流入経路', 'text', '契約'],
  ['deal', '商談ID', 'ro', '契約'],
  ['init', '初期費用（税込）', 'yen', 'お金'],
  ['initPay', '初期費用の支払い方法', 'choice:支払い方法', 'お金'],
  ['paid', '初期費用の入金日', 'date', 'お金'],
  ['fee', '月額（税込）', 'yen', 'お金'],
  ['feePay', '月額の支払い方法', 'choice:支払い方法', 'お金'],
  ['firstCharge', '月額の初回の決済日', 'date', 'お金'],
  ['autopay', '定期決済の登録', 'choice:定期決済の登録', '始めの手続き'],
  ['gform', 'Googleフォーム', 'choice:Googleフォーム', '始めの手続き'],
  ['csheet', '顧客シート', 'url', '始めの手続き'],
  ['csite', '顧客サイト', 'url', '始めの手続き'],
  ['email', 'メールアドレス', 'text', '始めの手続き'],
  ['contact', '連絡の手段', 'choice:連絡の手段', '始めの手続き'],
  ['avatar', 'avatar_id', 'text', '制作の設定'],
  ['voiceId', 'voice_id', 'text', '制作の設定'],
  ['voice', '声の作り方', 'choice:声の作り方', '制作の設定'],
  ['menu', 'メニューと料金表', 'longtext', '制作の設定'],
  ['howto', '予約・購入の方法', 'longtext', '制作の設定'],
  ['target', '見てほしいお客様', 'longtext', '制作の設定'],
  ['ng', '使えない表現', 'longtext', '制作の設定'],
  ['yomi', '読みの注意', 'longtext', '制作の設定'],
  ['post', '投稿先と頻度', 'text', '制作の設定'],
  ['folder', '顧客フォルダ', 'ro', '制作の設定'],
  ['lastReq', '最終依頼日（自動）', 'ro', '制作の設定'],
  ['idle', '依頼なし（日・自動）', 'ro', '制作の設定'],
  ['salesMemo', '備考（営業）', 'longtext', '始めの手続き'],
];

const CRM_REQ_FIELDS = [
  ['id', '依頼ID', 'ro'],
  ['received', '受付日時', 'dt'],
  ['cust', '顧客名', 'ro'],
  ['type', '型', 'ro'],
  ['theme', '何の動画か', 'ro'],
  ['sales', '担当営業', 'ro'],
  ['folder', 'フォルダ', 'ro'],
  ['status', '状態', 'ro'],
  ['waiting', '誰待ち', 'ro'],
  ['statusDate', '状態を変えた日', 'ro'],
  ['ready', 'そろった日', 'ro'],
  ['ok', '台本OK日', 'ro'],
  ['due', '納品予定', 'ro'],
  ['waitDays', 'お客様待ち（営業日）', 'ro'],
  ['revisions', '修正回数', 'ro'],
  ['count', '期間の何本目', 'ro'],
  ['delivered', '納品日', 'ro'],
  ['memo', 'メモ', 'ro'],
  ['voice', '声', 'ro'],
  ['make', '作り方', 'ro'],
  ['estUsd', '見込み HeyGen（$）', 'ro'],
  ['estCr', '見込み ElevenLabs（cr）', 'ro'],
  ['actUsd', '実績 HeyGen（$）', 'ro'],
  ['actEl', '実績 ElevenLabs（$）', 'ro'],
];

const FEE = {
  TAX: 0.1,
  INIT_EX: 100000,
  INIT_TIERS: [
    [5, 0.15],
    [10, 0.25],
    [Infinity, 0.4],
  ],
  SUB_TIERS: [
    [3, 0.138],
    [12, 0.092],
    [Infinity, 0.046],
  ],
};

function ruleRowToArray(r) {
  if (Array.isArray(r)) {
    return CRM_RULE_HEADERS.map((_, i) => (r[i] == null ? '' : String(r[i])));
  }
  const s = (v) => (v == null ? '' : String(v));
  return [
    s(r.method),
    s(r.settle_from),
    s(r.settle_to),
    s(r.deposit_months_later),
    s(r.deposit_day),
    s(r.week_close),
    s(r.days_after_close),
    s(r.holiday_policy),
    s(r.min_transfer),
    s(r.note),
  ];
}

function ruleArrayToDb(r) {
  const strOrNull = (v) => {
    const s = String(v == null ? '' : v).trim();
    return s === '' ? null : s;
  };
  const intOrNull = (v) => {
    const s = String(v == null ? '' : v).trim();
    if (s === '') return null;
    const n = Number(s);
    return Number.isNaN(n) ? null : Math.trunc(n);
  };
  const numOrNull = (v) => {
    const s = String(v == null ? '' : v).replace(/[,円\s]/g, '').trim();
    if (s === '') return null;
    const n = Number(s);
    return Number.isNaN(n) ? null : n;
  };
  return {
    method: String(r[0] == null ? '' : r[0]).trim(),
    settle_from: strOrNull(r[1]),
    settle_to: strOrNull(r[2]),
    deposit_months_later: intOrNull(r[3]),
    deposit_day: strOrNull(r[4]),
    week_close: strOrNull(r[5]),
    days_after_close: intOrNull(r[6]),
    holiday_policy: strOrNull(r[7]),
    min_transfer: numOrNull(r[8]),
    note: strOrNull(r[9]),
  };
}

function normalizeServices(list) {
  if (!Array.isArray(list) || !list.length) return CRM_DEFAULT_SERVICES.map((x) => Object.assign({}, x));
  return list
    .map((s) => {
      if (Array.isArray(s)) {
        const name = String(s[0] == null ? '' : s[0]).trim();
        const prod = s[1] === true || String(s[1] || '').trim() === '○';
        return { name, production: prod };
      }
      if (s && typeof s === 'object') {
        return { name: String(s.name || '').trim(), production: !!s.production };
      }
      return { name: String(s || '').trim(), production: false };
    })
    .filter((s) => s.name);
}

function planPriceOf(prices, cust) {
  const fee = Number(cust && cust.fee);
  if (fee > 0) return fee;
  const plan = String((cust && cust.plan) || '').trim();
  const kind = String((cust && cust.kind) || '').trim();
  if (!plan || !Array.isArray(prices)) return 0;
  const key = kind === '自動編集' ? '自動編集' + plan : plan;
  const hit = prices.find((p) => String(p[0]).trim() === key) || prices.find((p) => String(p[0]).trim() === plan);
  if (!hit || hit[1] === '' || hit[1] == null) return 0;
  const n = Number(String(hit[1]).replace(/[,円]/g, ''));
  return Number.isNaN(n) ? 0 : n;
}

module.exports = {
  CRM_ROLES,
  CRM_STAGES,
  CRM_CATS,
  CRM_WEEKDAYS,
  CRM_MANUAL_PAY_METHODS,
  CRM_RULE_HEADERS,
  CRM_DEFAULT_SERVICES,
  CRM_DEFAULT_SOURCES,
  CRM_DEFAULT_RESULTS,
  DEFAULT_COSTS,
  DEFAULT_PRICES,
  PLAN_CHOICES,
  CONTRACT_STATES,
  VOICE_OPTIONS,
  PLAN_KINDS,
  CONTACT_CHOICES,
  AUTO_CHOICES,
  AGENCY_STATES,
  REQ_STATUSES,
  CRM_FIXED_LISTS,
  CRM_DEAL_FIELDS,
  CRM_CAMP_FIELDS,
  CRM_PEOPLE_FIELDS,
  CRM_CARD_FIELDS,
  CRM_AGENCY_FIELDS,
  CRM_CUST_FIELDS,
  CRM_REQ_FIELDS,
  FEE,
  ruleRowToArray,
  ruleArrayToDb,
  normalizeServices,
  planPriceOf,
};
