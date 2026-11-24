(() => {
 const dictionaries={
 en:{
  strategyView:"Strategy",manualMode:"☷ Manual",manualModeDesc:"1–5 simultaneous strategies",autoMode:"✧ Auto",autoModeDesc:"Market-aware selection",startPortfolio:"Start demo portfolio",stopPortfolio:"Stop simulation",saveChartNote:"Save note",chartNotes:"Chart notes",strategyEvidence:"Strategy evidence",saveScreenshot:"Save screenshot & review suggestions",
 param_timeframe:"Candle timeframe (min)",param_fastPeriod:"Fast average (candles)",param_slowPeriod:"Slow average (candles)",param_riskPct:"Risk per trade (%)",param_maxDrawdownPct:"Max drawdown (%)",param_stopUsd:"Stop distance (USD/oz)",param_targetUsd:"Target distance (USD/oz)",param_maxSpreadUsd:"Max spread (USD)",param_maxSlippageUsd:"Max slippage (USD)",param_maxLots:"Max lots",param_cooldownMinutes:"Cooldown (min)",param_macroPauseMinutes:"Macro pause (min)",
  overview:"Overview",liveDisabled:"Live · Disabled",noQuoteHistory:"No quote history available",chartSoon:"The chart will populate when MT5 sends real ticks to the Treasury database.",simulationOnly:"Simulated trading only. No real orders are submitted.",disconnected:"Disconnected",walletSoon:"Connect an MT5 wallet for read-only synchronization. Broker orders are disabled.",noActive:"No active session",selectStrategy:"Select a saved strategy to begin paper trading.",chart:"Chart",newStrategy:"+ New strategy",strategies:"Strategies",journal:"Data journal",logout:"Log out",
  controlPanel:"Control panel",edit:"Edit & save",revisions:"Revisions",bestStrategy:"BEST VALIDATED STRATEGY",
  strategyLab:"Strategy Lab",demoOnly:"Experimental software · demo only",startDemo:"Start demo",stopDemo:"Stop demo",
  recordArchive:"STRUCTURED DATA / RESEARCH",journalDesc:"Save observations, datasets, signals and research notes in your private Treasury workspace.",
  recordTitle:"Title",category:"Category",notes:"Notes / data",observation:"Observation",dataset:"Dataset",signal:"Signal",research:"Research",
  saveRecord:"Save record",savedRecords:"SAVED RECORDS",noRecords:"No records saved yet.",
  title:"Strategy name",thesis:"Hypothesis & observations",entry:"Entry & invalidation",exit:"Exit & position management",
  tuning:"Tuning notes & results",advanced:"Advanced parameters",configuration:"Configuration and source",
  importConfiguration:"Import configuration",importSource:"Import source",configurationJson:"JSON configuration",sourceScript:"Source script",
  saveRevision:"Save strategy revision",newStrategyLabel:"Create new strategy",history:"Revision history"
 },
 aeb:{
  strategyView:"الاستراتيجيات",manualMode:"☷ يدوي",manualModeDesc:"من 1 إلى 5 استراتيجيات مع بعضهم",autoMode:"✧ آلي",autoModeDesc:"اختيار حسب وضع السوق",startPortfolio:"ابدا التجربة",stopPortfolio:"وقّف التجربة",saveChartNote:"سجّل الملاحظة",chartNotes:"ملاحظات الرسم",strategyEvidence:"وثائق الاستراتيجية",saveScreenshot:"سجّل الصورة وراجع الاقتراحات",
 param_timeframe:"مدة الشمعة (دقيقة)",param_fastPeriod:"المتوسط السريع (شموع)",param_slowPeriod:"المتوسط البطيء (شموع)",param_riskPct:"نسبة المخاطرة في الصفقة",param_maxDrawdownPct:"أقصى خسارة (%)",param_stopUsd:"مسافة وقف الخسارة (دولار)",param_targetUsd:"هدف الربح (دولار)",param_maxSpreadUsd:"أقصى سبريد (دولار)",param_maxSlippageUsd:"أقصى انزلاق (دولار)",param_maxLots:"أقصى حجم لوت",param_cooldownMinutes:"وقت الراحة بين الإشارات",param_macroPauseMinutes:"توقّف وقت الأخبار الاقتصادية",
  overview:"نظرة عامة",liveDisabled:"تداول حقيقي · مسكّر",noQuoteHistory:"ما فماش أسعار مسجّلة توّة",chartSoon:"الرسم البياني يبان كي توصل الأسعار الحقيقية من MT5.",simulationOnly:"تداول تجريبي برك. ما يتبعث حتى أمر حقيقي.",disconnected:"موش مربوط",walletSoon:"اربط محفظة MT5 للمزامنة والقراءة فقط. الأوامر الحقيقية مسكّرة.",noActive:"ما فماش تجربة محلولة",selectStrategy:"اختار استراتيجية مسجّلة باش تبدا التجربة.",chart:"الرسم البياني",newStrategy:"+ استراتيجية جديدة",strategies:"الاستراتيجيات",journal:"دفتر المعطيات",logout:"خروج",
  controlPanel:"لوحة التحكم",edit:"بدّل وسجّل",revisions:"النسخ",bestStrategy:"أحسن استراتيجية مجرّبة",
  strategyLab:"ورشة الاستراتيجيات",demoOnly:"برنامج تجريبي · من غير تداول حقيقي",startDemo:"ابدا التجربة",stopDemo:"وقّف التجربة",
  recordArchive:"معطيات / بحث",journalDesc:"سجّل ملاحظاتك، مصادر المعطيات، الإشارات وأفكار البحث في فضاء Treasury الخاصّ بيك.",
  recordTitle:"العنوان",category:"النوع",notes:"ملاحظات / معطيات",observation:"ملاحظة",dataset:"مجموعة معطيات",signal:"إشارة",research:"بحث",
  saveRecord:"سجّل المعطيات",savedRecords:"المعطيات المسجّلة",noRecords:"مازال ما تسجّل حتى شي.",
  title:"اسم الاستراتيجية",thesis:"الفكرة والملاحظات",entry:"شروط الدخول وإلغاؤها",exit:"الخروج والتصرّف في الصفقة",
  tuning:"ملاحظات التعديل والنتائج",advanced:"الإعدادات المتقدّمة",configuration:"الإعدادات والكود",
  importConfiguration:"حمّل الإعدادات",importSource:"حمّل الكود",configurationJson:"إعدادات JSON",sourceScript:"الكود",
  saveRevision:"سجّل نسخة الاستراتيجية",newStrategyLabel:"اعمل استراتيجية جديدة",history:"تاريخ النسخ"
 }
 };
 let activeLanguage='en';
 window.TreasuryText=(text)=>activeLanguage==='aeb'?(window.TreasuryTranslations?.[text]||text):text;
 function apply(lang){
  const code=lang==='aeb'?'aeb':'en';activeLanguage=code;const dict=dictionaries[code];
  document.documentElement.lang=code;
  document.body.classList.toggle('tunisian-arabic',code==='aeb');
  for(const el of document.querySelectorAll('[data-i18n]')){
   const key=el.dataset.i18n;
   if(dict[key])el.textContent=dict[key];
  }
  document.querySelectorAll('[data-text]').forEach(el=>{if(el.dataset.text==='')el.dataset.text=el.textContent.trim();el.textContent=window.TreasuryText(el.dataset.text);});
  document.querySelectorAll('[data-language-section]').forEach(el=>el.hidden=el.dataset.languageSection!==code);
  document.querySelectorAll('[data-lang]').forEach(b=>{
   const active=b.dataset.lang===code;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
  });
  try{localStorage.setItem('treasury-language',code);}catch{}
  window.dispatchEvent(new CustomEvent('treasury:language',{detail:code}));
 }
 document.querySelectorAll('[data-lang]').forEach(button=>button.addEventListener('click',()=>apply(button.dataset.lang)));
 let preferred='en';try{preferred=localStorage.getItem('treasury-language')||'en';}catch{}
 apply(preferred);
})();
