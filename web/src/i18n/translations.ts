/**
 * Spark Duel — i18n source of truth.
 *
 * Structure ported from PULSAR (PUL_SKILL): same SupportedLanguage /
 * SUPPORTED_LANGUAGES / translations shape, same `t(key, params)` contract.
 * Content is NEW: only keys the Spark core actually uses. Old reaction-game
 * strings were deliberately not carried over.
 *
 * Adding a key: add it to `en` FIRST, then mirror it in fa/ar/tr/zh.
 * `fa` is the primary product language — it must never fall back to `en`
 * for a user-facing string that ships.
 */

export type SupportedLanguage = 'en' | 'fa' | 'ar' | 'tr' | 'zh';

export interface LanguageInfo {
  code: SupportedLanguage;
  name: string;
  nativeName: string;
  flag: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES: Record<SupportedLanguage, LanguageInfo> = {
  en: {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    flag: '🇬🇧',
    dir: 'ltr',
  },
  fa: {
    code: 'fa',
    name: 'Persian',
    nativeName: 'فارسی',
    flag: '🇮🇷',
    dir: 'rtl',
  },
  ar: {
    code: 'ar',
    name: 'Arabic',
    nativeName: 'العربية',
    flag: '🇸🇦',
    dir: 'rtl',
  },
  tr: {
    code: 'tr',
    name: 'Turkish',
    nativeName: 'Türkçe',
    flag: '🇹🇷',
    dir: 'ltr',
  },
  zh: {
    code: 'zh',
    name: 'Chinese',
    nativeName: '简体中文',
    flag: '🇨🇳',
    dir: 'ltr',
  },
};

const en = {
  // Brand & chrome
  titleSparkArena: 'Spark Duel Arena',
  selectLanguageLabel: 'Language',
  navHome: 'Home',
  navArena: 'Arena',
  navStats: 'Stats',
  navProfile: 'Profile',

  // Home / hero
  heroBadge: 'Decision duels — not reaction duels',
  heroTitleLine1: 'Who decides better?',
  heroTitleLine2: 'Not who clicks faster.',
  heroSubtitle:
    'Three sprints of quick decisions. Correct answers score, mistakes cost. The server deals the same items to both players.',
  ctaEnterArena: 'Enter the arena',
  ctaHowItWorks: 'How it works',

  // Wallet (skeleton)
  walletConnect: 'Connect',
  walletConnecting: 'Connecting…',
  walletConnected: 'Connected',
  walletDisconnect: 'Disconnect',
  walletWrongNetwork: 'Wrong network',
  walletNoProvider: 'No wallet found in this browser',
  walletPickTitle: 'Choose a wallet',
  walletClose: 'Close',

  // Product pillars
  pillarServer: 'The server owns the game: items, answers and timing are all generated server-side.',
  pillarScore: 'The winner is the player with more correct decisions — never a few milliseconds.',
  pillarFresh: 'Every match generates its items on the spot; seen items never come back for you.',

  // Match format (provisional — see RD-001)
  formatSprints: '{count} sprints',
  formatWinMargin: 'Win by 2',
  formatGoldenRound: 'Golden round on tie',

  // Footer / honesty
  footerBeta: 'Testnet preview — no real money yet.',
};

export type TranslationKey = keyof typeof en;

export const translations: Record<SupportedLanguage, Record<TranslationKey, string>> = {
  en,
  fa: {
    titleSparkArena: 'میدان دوئل جرقه',
    selectLanguageLabel: 'زبان',
    navHome: 'خانه',
    navArena: 'میدان',
    navStats: 'آمار',
    navProfile: 'پروفایل',

    heroBadge: 'دوئل تصمیم — نه دوئل واکنش',
    heroTitleLine1: 'چه کسی بهتر تصمیم می‌گیرد؟',
    heroTitleLine2: 'نه چه کسی زودتر کلیک می‌کند.',
    heroSubtitle:
      'سه اسپرینت تصمیم سریع. پاسخ درست امتیاز دارد، غلط جریمه. سرور همان آیتم‌ها را به هر دو بازیکن می‌دهد.',
    ctaEnterArena: 'ورود به میدان',
    ctaHowItWorks: 'چطور کار می‌کند؟',

    walletConnect: 'اتصال کیف پول',
    walletConnecting: 'در حال اتصال…',
    walletConnected: 'متصل',
    walletDisconnect: 'قطع اتصال',
    walletWrongNetwork: 'شبکه‌ی نادرست',
    walletNoProvider: 'کیف پولی در این مرورگر پیدا نشد',
    walletPickTitle: 'یک کیف پول انتخاب کنید',
    walletClose: 'بستن',

    pillarServer: 'سرور صاحب بازی است: آیتم‌ها، پاسخ‌ها و زمان‌بندی همه سمت سرور ساخته می‌شوند.',
    pillarScore: 'برنده تصمیم‌های درستِ بیشتر است؛ هیچ‌وقت با اختلاف چند میلی‌ثانیه تصمیم گرفته نمی‌شود.',
    pillarFresh: 'هر مسابقه لحظه‌ی خودش آیتم تولید می‌کند؛ چیزی که دیده‌ای دوباره برایت ساخته نمی‌شود.',

    formatSprints: '{count} اسپرینت',
    formatWinMargin: 'برد با اختلاف ۲',
    formatGoldenRound: 'راند طلایی در مساوی',

    footerBeta: 'پیش‌نمایش تست‌نت — هنوز پول واقعی در کار نیست.',
  },
  ar: {
    titleSparkArena: 'ساحة مبارزة الشرارة',
    selectLanguageLabel: 'اللغة',
    navHome: 'الرئيسية',
    navArena: 'الساحة',
    navStats: 'الإحصاءات',
    navProfile: 'الملف',

    heroBadge: 'مبارزات قرار — لا مبارزات رد الفعل',
    heroTitleLine1: 'من يتّخذ قرارًا أفضل؟',
    heroTitleLine2: 'ليس من ينقر أسرع.',
    heroSubtitle:
      'ثلاث جولات من القرارات السريعة. الإجابة الصحيحة تُنقط، والخطأ يُخصم. الخادم يمنح اللاعبين نفس العناصر.',
    ctaEnterArena: 'ادخل الساحة',
    ctaHowItWorks: 'كيف يعمل؟',

    walletConnect: 'ربط المحفظة',
    walletConnecting: 'جارٍ الربط…',
    walletConnected: 'متصل',
    walletDisconnect: 'قطع الاتصال',
    walletWrongNetwork: 'شبكة خاطئة',
    walletNoProvider: 'لا توجد محفظة في هذا المتصفح',
    walletPickTitle: 'اختر محفظة',
    walletClose: 'إغلاق',

    pillarServer: 'الخادم يملك اللعبة: العناصر والإجابات والتوقيت كلها تُولَّد في الخادم.',
    pillarScore: 'الفائز هو من اتخذ قرارات صحيحة أكثر — لا بفارق بضعة ملي ثوانٍ.',
    pillarFresh: 'كل مباراة تولّد عناصرها فورًا؛ ما رأيته لن يعود لك.',

    formatSprints: '{count} جولات',
    formatWinMargin: 'الفوز بفارق ٢',
    formatGoldenRound: 'جولة ذهبية عند التعادل',

    footerBeta: 'معاينة شبكة اختبار — لا أموال حقيقية بعد.',
  },
  tr: {
    titleSparkArena: 'Spark Duel Arenası',
    selectLanguageLabel: 'Dil',
    navHome: 'Ana Sayfa',
    navArena: 'Arena',
    navStats: 'İstatistik',
    navProfile: 'Profil',

    heroBadge: 'Karar düelloları — tepki düelloları değil',
    heroTitleLine1: 'Kim daha iyi karar verir?',
    heroTitleLine2: 'Kim daha hızlı tıklarsa değil.',
    heroSubtitle:
      'Üç tur hızlı karar. Doğru cevap puan, yanlış cezalandırır. Sunucu her iki oyuncuya aynı öğeleri verir.',
    ctaEnterArena: 'Arenaya gir',
    ctaHowItWorks: 'Nasıl çalışır?',

    walletConnect: 'Cüzdan bağla',
    walletConnecting: 'Bağlanıyor…',
    walletConnected: 'Bağlı',
    walletDisconnect: 'Bağlantıyı kes',
    walletWrongNetwork: 'Yanlış ağ',
    walletNoProvider: 'Bu tarayıcıda cüzdan bulunamadı',
    walletPickTitle: 'Bir cüzdan seç',
    walletClose: 'Kapat',

    pillarServer: 'Sunucu oyunun sahibidir: öğeler, cevaplar ve zamanlama sunucuda üretilir.',
    pillarScore: 'Kazanan daha çok doğru karar veren oyuncudur — birkaç milisaniye değil.',
    pillarFresh: 'Her maç öğelerini anında üretir; gördüğün bir öğe sana bir daha gelmez.',

    formatSprints: '{count} sprint',
    formatWinMargin: '2 farkla kazan',
    formatGoldenRound: 'Beraberlikte altın tur',

    footerBeta: 'Test ağı önizlemesi — henüz gerçek para yok.',
  },
  zh: {
    titleSparkArena: '火花对决竞技场',
    selectLanguageLabel: '语言',
    navHome: '首页',
    navArena: '竞技场',
    navStats: '统计',
    navProfile: '个人资料',

    heroBadge: '决策对决 — 不是反应对决',
    heroTitleLine1: '谁的决策更胜一筹？',
    heroTitleLine2: '而不是谁点得更快。',
    heroSubtitle:
      '三轮快速决策。答对得分，答错扣分。服务器向双方发同样的题目。',
    ctaEnterArena: '进入竞技场',
    ctaHowItWorks: '怎么玩',

    walletConnect: '连接钱包',
    walletConnecting: '连接中…',
    walletConnected: '已连接',
    walletDisconnect: '断开连接',
    walletWrongNetwork: '网络错误',
    walletNoProvider: '此浏览器未找到钱包',
    walletPickTitle: '选择一个钱包',
    walletClose: '关闭',

    pillarServer: '服务器掌控游戏：题目、答案与时机全部在服务端生成。',
    pillarScore: '胜者是做出更多正确决策的人，而不是快几毫秒的人。',
    pillarFresh: '每场比赛即时生成题目；你见过的不会再出现。',

    formatSprints: '{count} 轮冲刺',
    formatWinMargin: '净胜 2 分',
    formatGoldenRound: '平局金轮',

    footerBeta: '测试网预览 — 尚无真钱。',
  },
};
