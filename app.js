/**
 * 光言 · 前端状态与流程
 */
(function () {
  'use strict';

  /** @typedef {'joy'|'calm'|'sad'|'miss'|'tired'} MoodId */
  /** @typedef {'cover'|'login'|'home'|'diary'|'crystal'} ScreenId */

  /**
   * @typedef {Object} DiaryEntry
   * @property {string} id
   * @property {string} date
   * @property {MoodId} mood
   * @property {string} text
   * @property {string} quote
   */

  const STORAGE_KEY = 'guangyan_v2';
  const DRAFT_KEY = 'lightword_draft';
  const EVENING_HOUR = 18;
  const SESSION_QUOTE_KEY = 'gy_session_quote';
  const OPENED_ENVELOPE_KEY = 'gy_envelope_opened';
  const THEME_KEY = 'gy_theme';
  const DIARY_GRACE_HOUR = 2;

  /** 情绪词频（扫描日记正文） */
  const EMOTION_WORDS = [
    { word: '开心', group: '喜悦' },
    { word: '快乐', group: '喜悦' },
    { word: '高兴', group: '喜悦' },
    { word: '喜悦', group: '喜悦' },
    { word: '幸福', group: '喜悦' },
    { word: '烦', group: '烦躁' },
    { word: '烦躁', group: '烦躁' },
    { word: '恼火', group: '烦躁' },
    { word: '焦虑', group: '烦躁' },
    { word: '累', group: '疲惫' },
    { word: '疲惫', group: '疲惫' },
    { word: '困', group: '疲惫' },
    { word: '倦', group: '疲惫' },
    { word: '难过', group: '低落' },
    { word: '伤心', group: '低落' },
    { word: '失落', group: '低落' },
    { word: '孤独', group: '低落' },
    { word: '思念', group: '思念' },
    { word: '想念', group: '思念' },
    { word: '平静', group: '宁静' },
    { word: '安宁', group: '宁静' },
  ];

  const QUOTES = [
    '万物皆有裂痕，那是光照进来的地方。',
    '你也是悬在人间的一颗小太阳，今天辛苦了。',
    '不要着急，最好的总会在最不经意的时候出现。',
    '允许自己偶尔停下来，光会替你守住这一刻。',
    '你不必完美，也值得被温柔对待。',
    '把今天轻轻放下，明天会来接你。',
    '有些情绪不必解释，写下来就已足够。',
    '你已经在很努力生活了，我看见你了。',
    '风会停，雨会住，你的心也会慢慢晴朗。',
    '今天的小确幸，也值得被认真记住。',
    '你来的路上，已经带着光。',
    '把柔软留给自己，把夜晚交给星星。',
  ];

  /** @type {Record<MoodId, { color: string, label: string, emoji: string, punct: string, score: number }>} */
  const MOODS = {
    joy: { color: '#FFD1B8', label: '喜悦', emoji: '😊', punct: '，', score: 5 },
    calm: { color: '#E1D5F0', label: '宁静', emoji: '😌', punct: '；', score: 4 },
    sad: { color: '#C5D3E8', label: '感伤', emoji: '😢', punct: '。', score: 2 },
    miss: { color: '#F2F4F8', label: '思念', emoji: '🥺', punct: '＇', score: 3 },
    tired: { color: '#D1D0CF', label: '疲惫', emoji: '😴', punct: '．', score: 1 },
  };

  const MOOD_ENCOURAGE_LOW = [
    '这一周有些沉重，但你每一天都在认真度过。低谷不会永远停留，光已经在路上了。',
    '情绪有阴有晴，正如天空本就有云。允许自己慢下来，你已经做得很好了。',
    '那些不太开心的日子，也被你一笔一画地记录了下来——这本身就是一种勇气。',
    '不必急着好起来。先休息，先呼吸，明天会来接你。',
  ];

  const MOOD_ENCOURAGE_HIGH = [
    '这一周有不少明亮的时刻，愿你把它们留在心里，当作前行的小小火种。',
    '你的心情曲线正在向上，继续保持对自己的温柔与耐心。',
    '喜悦与宁静交织的一周，说明你在认真生活，也在好好照顾自己。',
  ];

  const MOOD_ENCOURAGE_NEUTRAL = [
    '情绪像潮汐，有起有落。记录本身，就是与自己对话的方式。',
    '无论本周如何，你愿意停下来感受，就已经很值得被肯定。',
  ];

  /** @type {DiaryEntry[]} */
  let diaries = [];
  let loggedIn = false;
  let username = '';
  /** @type {string} */
  let todayQuote = '';
  let selectedMood = /** @type {MoodId|null} */ (null);
  let sentToday = false;
  let currentMonth = new Date().getMonth();
  let crystalView = 'crystal';
  let envelopeVisible = false;
  let toastTimer = null;
  let searchHapticLock = false;
  /** @type {'week'|'month'} */
  let statsChartRange = 'week';
  /** @type {'week'|'month'} */
  let statsCountRange = 'month';
  let demoTourRunning = false;
  /** @type {AudioContext|null} */
  let letterAudioCtx = null;
  /** @type {ReturnType<typeof setTimeout>|null} */
  let sendAnimTimer = null;

  const $ = (id) => document.getElementById(id);

  const WEEKDAY_CN = ['日', '一', '二', '三', '四', '五', '六'];

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** 日记归属日：当日 0:00 至次日 2:00 仍算「昨天」的那一页 */
  function getDiaryDayKey() {
    const d = new Date();
    if (d.getHours() < DIARY_GRACE_HOUR) {
      d.setDate(d.getDate() - 1);
    }
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getDiaryEntryForDay(dateKey = getDiaryDayKey()) {
    return diaries.find((d) => d.date === dateKey) || null;
  }

  function canEditDiaryDay(dateKey = getDiaryDayKey()) {
    const [y, m, day] = dateKey.split('-').map(Number);
    const start = new Date(y, m - 1, day, 0, 0, 0, 0);
    const end = new Date(y, m - 1, day + 1, DIARY_GRACE_HOUR, 0, 0, 0);
    const now = Date.now();
    return now >= start.getTime() && now < end.getTime();
  }

  function syncSentTodayFlag() {
    sentToday = !!getDiaryEntryForDay();
  }

  function formatDiaryWindowTip() {
    const key = getDiaryDayKey();
    const [, mm, dd] = key.split('-');
    return `${parseInt(mm, 10)}月${parseInt(dd, 10)}日信笺 · 当日 0:00 — 次日 ${DIARY_GRACE_HOUR}:00 可随时修改`;
  }

  function formatDateCN() {
    const d = new Date();
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }

  function isEvening() {
    if (window.__evening) return true;
    return new Date().getHours() >= EVENING_HOUR;
  }

  function haptic(kind) {
    if (!navigator.vibrate) return;
    const map = { light: 8, medium: 24, selection: 12 };
    navigator.vibrate(map[kind] || 8);
  }

  function showToast(msg, ms = 2400) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  /** 每次打开网页生成新的每日一句 */
  function pickFreshQuote() {
    const last = sessionStorage.getItem(SESSION_QUOTE_KEY) || '';
    let q = QUOTES[0];
    for (let i = 0; i < 12; i++) {
      const candidate = QUOTES[Math.floor(Math.random() * QUOTES.length)];
      if (candidate !== last) {
        q = candidate;
        break;
      }
      q = candidate;
    }
    todayQuote = q;
    sessionStorage.setItem(SESSION_QUOTE_KEY, q);
    return q;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      loggedIn = !!data.loggedIn;
      username = data.username || '';
      diaries = Array.isArray(data.diaries) ? data.diaries : [];
      syncSentTodayFlag();
    } catch {
      /* ignore */
    }
  }

  function saveState() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        loggedIn,
        username,
        diaries,
        sentTodayDate: getDiaryEntryForDay() ? getDiaryDayKey() : '',
      })
    );
    if (globalThis.GuangyanAPI?.syncDiaries) {
      globalThis.GuangyanAPI.syncDiaries(diaries).catch(() => {});
    }
  }

  function forceCloseLetter() {
    const overlay = $('letter-overlay');
    overlay?.classList.remove('active', 'show', 'swipe-out', 'hide');
    const paper = $('letter-paper');
    if (paper) {
      paper.style.transform = '';
      paper.style.opacity = '';
      paper.classList.remove('dragging');
    }
  }

  function forceCloseDiaryRead() {
    $('diary-read-overlay')?.classList.remove('active');
    const paper = $('read-paper');
    if (paper) {
      paper.style.transform = '';
      paper.style.opacity = '';
      paper.classList.remove('dragging');
    }
  }

  function dismissBlockingLayers(forScreen) {
    forceCloseLetter();
    forceCloseDiaryRead();
    $('pack-preview')?.classList.remove('active');
    $('slot-closeup')?.classList.remove('active');
    stopSendAnimation();
    if (forScreen !== 'crystal') {
      closeCrystalSearch();
      renderRing(false);
    }
  }

  /** @param {ScreenId} id */
  function showScreen(id) {
    dismissBlockingLayers(id);
    document.querySelectorAll('.screen').forEach((s) => {
      s.classList.toggle('active', s.id === `screen-${id}`);
    });
    updateFabs(id);
  }

  function playLetterOpenSound() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!letterAudioCtx) letterAudioCtx = new Ctx();
      if (letterAudioCtx.state === 'suspended') letterAudioCtx.resume();
      const ctx = letterAudioCtx;
      const t = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, t);
      master.gain.linearRampToValueAtTime(0.07, t + 0.03);
      master.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      master.connect(ctx.destination);

      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + i * 0.07);
        g.gain.setValueAtTime(0, t + i * 0.07);
        g.gain.linearRampToValueAtTime(0.35, t + i * 0.07 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.35);
        osc.connect(g);
        g.connect(master);
        osc.start(t + i * 0.07);
        osc.stop(t + i * 0.07 + 0.4);
      });
    } catch {
      /* ignore */
    }
  }

  /** @param {string} text @param {number} max */
  function previewLine(text, max = 42) {
    const s = (text || '').replace(/\s+/g, ' ').trim();
    if (!s) return '（无正文）';
    return s.length > max ? `${s.slice(0, max)}…` : s;
  }

  /** @param {string} q @param {DiaryEntry} entry */
  function entryMatchesQuery(entry, q) {
    if (!q) return true;
    const mood = MOODS[entry.mood];
    const hay = [entry.text, entry.quote, mood.label].join(' ').toLowerCase();
    if (hay.includes(q)) return true;
    return EMOTION_WORDS.some(
      (w) => entry.text.includes(w.word) && (w.word.includes(q) || q.includes(w.word))
    );
  }

  /** @param {DiaryEntry} entry */
  function formatEntryDateLong(entry) {
    const [y, m, d] = entry.date.split('-');
    const dt = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10));
    return `${y}年${parseInt(m, 10)}月${parseInt(d, 10)}日 周${WEEKDAY_CN[dt.getDay()]}`;
  }

  /** @param {ScreenId} id */
  function updateFabs(id) {
    const onHome = id === 'home' && loggedIn;
    $('fab-dock')?.classList.toggle('hidden', !onHome);
  }

  function goToLoginFromCover() {
    const page = $('cover-page');
    page?.classList.add('swipe-out');
    setTimeout(() => {
      page?.classList.remove('swipe-out');
      showScreen('login');
    }, 360);
  }

  function setupCoverSwipe() {
    const page = $('cover-page');
    if (!page) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;

    const onStart = (x, y) => {
      startX = x;
      startY = y;
      tracking = true;
    };

    const onEnd = (x, y) => {
      if (!tracking) return;
      tracking = false;
      const dx = x - startX;
      const dy = y - startY;
      if (dx < -56 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        goToLoginFromCover();
      }
    };

    page.addEventListener(
      'touchstart',
      (e) => onStart(e.touches[0].clientX, e.touches[0].clientY),
      { passive: true }
    );
    page.addEventListener(
      'touchend',
      (e) => onEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY),
      { passive: true }
    );
    page.addEventListener('mousedown', (e) => onStart(e.clientX, e.clientY));
    page.addEventListener('mouseup', (e) => onEnd(e.clientX, e.clientY));

    document.addEventListener('keydown', (e) => {
      const coverActive = $('screen-cover')?.classList.contains('active');
      if (!coverActive) return;
      if (e.key === 'ArrowLeft' || e.key === 'Enter') goToLoginFromCover();
    });
  }

  /** @returns {DiaryEntry|null} */
  function pickRandomMonthEntry() {
    const entries = getMonthEntries();
    if (!entries.length) return null;
    return entries[Math.floor(Math.random() * entries.length)];
  }

  function stopSendAnimation() {
    if (sendAnimTimer) {
      clearTimeout(sendAnimTimer);
      sendAnimTimer = null;
    }
    const overlay = $('send-overlay');
    const stage = $('send-orbit-stage');
    const ring = $('send-orbit-ring');
    overlay?.classList.remove('active');
    overlay?.setAttribute('aria-hidden', 'true');
    stage?.classList.remove('visible');
    $('app')?.classList.remove('send-dark');
    $('mailbox-pulse')?.classList.remove('play');
    $('crystal-pulse-ring')?.classList.remove('play');
    if (ring) {
      ring.innerHTML = '';
      ring.classList.remove('spinning');
    }
  }

  function getThemePreference() {
    return localStorage.getItem(THEME_KEY) || 'auto';
  }

  function resolveTheme() {
    const pref = getThemePreference();
    if (pref === 'day') return 'day';
    if (pref === 'night') return 'night';
    return isEvening() ? 'night' : 'day';
  }

  function applyTheme(theme) {
    const app = $('app');
    app?.setAttribute('data-theme', theme);
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', theme === 'night' ? '#0d0818' : '#f9f7fd');
    const btn = $('btn-theme-toggle');
    if (btn) {
      btn.setAttribute('data-active-theme', getThemePreference());
      btn.setAttribute('title', getThemePreference() === 'auto' ? '自动昼夜' : theme === 'day' ? '仙境白昼' : '星空夜幕');
    }
  }

  function cycleTheme() {
    const pref = getThemePreference();
    const next = pref === 'auto' ? 'day' : pref === 'day' ? 'night' : 'auto';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(resolveTheme());
    const msg =
      next === 'auto' ? '已跟随时间自动切换昼夜' : next === 'day' ? '仙境白昼' : '星空夜幕';
    showToast(msg);
  }

  function initTheme() {
    applyTheme(resolveTheme());
    setInterval(() => {
      if (getThemePreference() === 'auto') applyTheme(resolveTheme());
    }, 60000);
  }

  function openAuthDrawer() {
    $('login-sheet')?.classList.add('active');
  }

  function closeAuthDrawer() {
    $('login-sheet')?.classList.remove('active');
  }

  function completeLogin(name) {
    username = name || '旅人';
    loggedIn = true;
    saveState();
    closeAuthDrawer();
    const flash = $('login-flash');
    flash?.classList.add('active');
    setTimeout(() => {
      flash?.classList.remove('active');
      showScreen('home');
      startReceiveFlow();
      updateFabs('home');
    }, 700);
  }

  function isEnvelopeOpenedToday() {
    return sessionStorage.getItem(OPENED_ENVELOPE_KEY) === getDiaryDayKey();
  }

  function markEnvelopeOpenedToday() {
    sessionStorage.setItem(OPENED_ENVELOPE_KEY, getDiaryDayKey());
  }

  function playEnvelopeEmerge() {
    const stage = $('envelope-stage');
    const pile = $('envelope-pile');
    const slip = $('pile-slip-letter');
    if (!stage) return;
    stage.classList.remove('emerged');
    stage.classList.add('emerging');
    pile?.classList.add('visible');
    slip?.classList.add('pulling');
    setTimeout(() => {
      stage.classList.remove('emerging');
      stage.classList.add('emerged');
      slip?.classList.remove('pulling');
    }, 3600);
  }

  function initHomeMoodLines() {
    const layer = $('home-mood-lines');
    if (!layer || layer.dataset.ready) return;
    layer.dataset.ready = '1';
  }

  function updateHomeHint() {
    const hint = $('home-hint');
    if (!hint) return;
    hint.textContent = isEnvelopeOpenedToday()
      ? '今日信封已拆开 · 轻触重温 · 下滑关闭信纸'
      : '轻触信封开信 · 拆开后今日保持展开';
  }

  function applyEnvelopeOpenedState() {
    const wrap = $('envelope');
    const body = $('envelope-body');
    if (!wrap || !body) return;
    wrap.classList.remove('closing', 'waking', 'opening');
    wrap.classList.add('opened', 'paper-visible');
    body.classList.remove('breathing');
    envelopeVisible = true;
    updateHomeHint();
  }

  function startReceiveFlow() {
    const wrap = $('envelope');
    const body = $('envelope-body');
    const stage = $('envelope-stage');
    if (!wrap || !body) return;

    wrap.style.display = '';
    wrap.classList.remove('waking', 'opening', 'closing');
    envelopeVisible = true;
    initHomeMoodLines();

    if (isEnvelopeOpenedToday()) {
      stage?.classList.add('emerged');
      $('envelope-pile')?.classList.add('visible');
      applyEnvelopeOpenedState();
      envelopeVisible = true;
      return;
    }

    envelopeVisible = false;
    stage?.classList.remove('emerged');
    wrap.classList.remove('opened', 'paper-visible');
    body.classList.add('breathing');
    updateHomeHint();
    playEnvelopeEmerge();
    requestAnimationFrame(() => {
      setTimeout(() => {
        wrap.classList.add('paper-visible');
        envelopeVisible = true;
      }, 3600);
    });
  }

  function onEnvelopeTap() {
    if (!loggedIn || !envelopeVisible) return;
    const stage = $('envelope-stage');
    if (stage?.classList.contains('emerging') && !stage.classList.contains('emerged')) return;

    haptic('light');
    const wrap = $('envelope');
    const ripple = $('envelope-ripple');

    if (isEnvelopeOpenedToday()) {
      openLetter();
      return;
    }

    wrap?.classList.add('waking');
    ripple?.classList.remove('play');
    void ripple?.offsetWidth;
    ripple?.classList.add('play');
    wrap?.classList.add('opening');
    $('envelope-body')?.classList.remove('breathing');

    const rect = wrap?.getBoundingClientRect();
    const cx = rect ? rect.left + rect.width / 2 : 0;
    const cy = rect ? rect.top + rect.height / 2 : 0;
    spawnSparks(cx, cy);

    setTimeout(() => {
      markEnvelopeOpenedToday();
      wrap?.classList.remove('opening', 'waking');
      wrap?.classList.add('opened');
      updateHomeHint();
      openLetter();
    }, 750);
  }

  function openLetter() {
    forceCloseDiaryRead();
    $('letter-date').textContent = formatDateCN();
    $('letter-quote').textContent = `「${todayQuote}」`;

    const overlay = $('letter-overlay');
    overlay?.classList.remove('hide', 'swipe-out');
    overlay?.classList.add('active');
    const paper = $('letter-paper');
    if (paper) {
      paper.style.transform = '';
      paper.classList.remove('dragging');
    }
    requestAnimationFrame(() => {
      overlay?.classList.add('show');
      playLetterOpenSound();
    });
  }

  function closeLetter() {
    const overlay = $('letter-overlay');
    overlay?.classList.add('swipe-out');
    overlay?.classList.remove('show');
    setTimeout(() => {
      overlay?.classList.remove('active', 'swipe-out', 'hide');
    }, 380);
  }

  function spawnSparks(originX, originY) {
    const layer = $('spark-layer');
    const shell = $('app');
    if (!layer || !shell) return;
    const rect = shell.getBoundingClientRect();
    const ox = originX ? originX - rect.left : rect.width / 2;
    const oy = originY ? originY - rect.top : rect.height * 0.4;

    for (let i = 0; i < 14; i++) {
      const s = document.createElement('div');
      s.className = 'spark';
      s.style.left = `${ox}px`;
      s.style.top = `${oy}px`;
      const angle = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 60;
      s.style.setProperty('--sx', `${Math.cos(angle) * dist}px`);
      s.style.setProperty('--sy', `${Math.sin(angle) * dist}px`);
      s.style.animationDelay = `${i * 0.04}s`;
      layer.appendChild(s);
      setTimeout(() => s.remove(), 900);
    }
  }

  /**
   * @param {HTMLElement} el
   * @param {() => void} onDismiss
   */
  function setupSwipeDismiss(el, onDismiss) {
    if (!el) return;
    let startY = 0;
    let dragging = false;

    const onStart = (y) => {
      startY = y;
      dragging = true;
      el.classList.add('dragging');
    };

    const onMove = (y) => {
      if (!dragging) return;
      const dy = Math.max(0, y - startY);
      el.style.transform = `translateY(${dy}px)`;
      el.style.opacity = String(Math.max(0.35, 1 - dy / 280));
    };

    const onEnd = (y) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('dragging');
      const dy = y - startY;
      if (dy > 72) {
        el.style.transform = '';
        el.style.opacity = '';
        onDismiss();
      } else {
        el.style.transform = 'translateY(0)';
        el.style.opacity = '1';
        setTimeout(() => {
          el.style.transform = '';
          el.style.opacity = '';
        }, 220);
      }
    };

    el.addEventListener(
      'touchstart',
      (e) => onStart(e.touches[0].clientY),
      { passive: true }
    );
    el.addEventListener(
      'touchmove',
      (e) => {
        const dy = e.touches[0].clientY - startY;
        if (dy > 8) e.preventDefault();
        onMove(e.touches[0].clientY);
      },
      { passive: false }
    );
    el.addEventListener(
      'touchend',
      (e) => onEnd(e.changedTouches[0].clientY),
      { passive: true }
    );

    let mouseDown = false;
    el.addEventListener('mousedown', (e) => {
      mouseDown = true;
      onStart(e.clientY);
    });
    window.addEventListener('mousemove', (e) => {
      if (mouseDown) onMove(e.clientY);
    });
    window.addEventListener('mouseup', (e) => {
      if (!mouseDown) return;
      mouseDown = false;
      onEnd(e.clientY);
    });
  }

  function fillDiaryQuote() {
    const el = $('diary-mini-quote');
    if (el) el.textContent = `「${todayQuote}」`;
  }

  function openDiaryScreen() {
    if (!loggedIn) {
      showScreen('login');
      return;
    }
    if (!canEditDiaryDay()) {
      showToast('当前不在今日信笺时段（当日 0:00 至次日 2:00）');
      return;
    }
    fillDiaryQuote();
    const dayKey = getDiaryDayKey();
    const existing = getDiaryEntryForDay(dayKey);
    const draft = localStorage.getItem(DRAFT_KEY) || '';
    $('diary-text').value = existing?.text || draft;
    selectedMood = existing?.mood || null;
    document.querySelectorAll('.mood-item').forEach((b) => {
      b.classList.toggle('selected', b.dataset.mood === selectedMood);
    });
    const comma = $('mood-comma');
    if (selectedMood && comma) {
      comma.textContent = MOODS[selectedMood].punct;
      comma.style.color = MOODS[selectedMood].color;
      comma.classList.add('visible');
    } else {
      comma?.classList.remove('visible');
    }
    const tip = $('diary-window-tip');
    if (tip) tip.textContent = formatDiaryWindowTip();
    const btn = $('btn-seal');
    if (btn) btn.textContent = existing ? '保存修改' : '封上，寄出';
    validateDiaryForm();
    showScreen('diary');
  }

  /** @param {MoodId} mood */
  function selectMood(mood) {
    selectedMood = mood;
    haptic('light');
    const meta = MOODS[mood];
    document.querySelectorAll('.mood-item').forEach((b) => {
      const on = b.dataset.mood === mood;
      b.classList.toggle('selected', on);
      if (on) {
        b.classList.add('pop');
        setTimeout(() => b.classList.remove('pop'), 500);
      }
    });
    const comma = $('mood-comma');
    if (comma) {
      comma.textContent = meta.punct;
      comma.style.color = meta.color;
      comma.classList.add('visible');
    }
    validateDiaryForm();
  }

  function saveDiaryDraft() {
    const txt = $('diary-text')?.value || '';
    if (txt) localStorage.setItem(DRAFT_KEY, txt);
    else localStorage.removeItem(DRAFT_KEY);
  }

  function validateDiaryForm() {
    const text = ($('diary-text')?.value || '').trim();
    const btn = $('btn-seal');
    if (btn) btn.disabled = !(selectedMood && text.length > 0);
  }

  /**
   * @param {string} quote
   * @param {string} bodyPreview
   * @param {() => void} done
   */
  function showPackAnimation(quote, bodyPreview, done) {
    const pack = $('pack-preview');
    const paper = $('pack-paper');
    const quoteEl = $('pack-paper-quote');
    const bodyEl = $('pack-paper-body');
    const textEl = $('pack-text');
    if (!pack) {
      done();
      return;
    }
    if (quoteEl) quoteEl.textContent = `「${quote}」`;
    if (bodyEl) bodyEl.textContent = bodyPreview.length > 48 ? `${bodyPreview.slice(0, 48)}…` : bodyPreview;
    if (textEl) textEl.textContent = '信笺缓缓落入信封…';
    pack.classList.add('active');
    pack.setAttribute('aria-hidden', 'false');
    if (paper) {
      paper.style.animation = 'none';
      void paper.offsetWidth;
      paper.style.animation = '';
    }
    setTimeout(() => {
      if (textEl) textEl.textContent = '封口轻轻合上…';
      pack.classList.add('sealing');
    }, 1400);
    setTimeout(() => {
      pack.classList.remove('active', 'sealing');
      pack.setAttribute('aria-hidden', 'true');
      done();
    }, 2800);
  }

  /** @param {() => void} done */
  function showSlotCloseup(done) {
    const slot = $('slot-closeup');
    const chip = $('slot-envelope-chip');
    if (!slot) {
      done();
      return;
    }
    slot.classList.add('active');
    slot.setAttribute('aria-hidden', 'false');
    if (chip) {
      chip.style.animation = 'none';
      void chip.offsetWidth;
      chip.style.animation = '';
    }
    setTimeout(() => {
      slot.classList.remove('active');
      slot.setAttribute('aria-hidden', 'true');
      done();
    }, 2200);
  }

  function buildOrbitChips(container, entries, radius) {
    if (!container) return;
    container.innerHTML = '';
    const n = entries.length || 1;
    entries.forEach((entry, i) => {
      const angle = (360 / n) * i - 90;
      const rad = (angle * Math.PI) / 180;
      const el = document.createElement('span');
      el.className = 'orbit-letter-chip';
      el.style.background = moodToPurpleGradient(entry.mood);
      el.style.boxShadow = `0 4px 14px rgba(${hexToRgb(MOODS[entry.mood].color)}, 0.4)`;
      el.style.transform = `translate(${Math.cos(rad) * radius}px, ${Math.sin(rad) * radius}px) rotate(${angle * 0.08}deg)`;
      container.appendChild(el);
    });
  }

  function moodToPurpleGradient(moodId) {
    const m = MOODS[moodId];
    const rgb = hexToRgb(m.color);
    return `linear-gradient(160deg, rgba(${rgb},0.92) 0%, rgba(103,58,183,0.45) 55%, rgba(179,157,219,0.35) 100%)`;
  }

  function sealAndSend() {
    if (!loggedIn) {
      showScreen('login');
      return;
    }
    const text = ($('diary-text')?.value || '').trim();
    if (!selectedMood || !text) {
      showToast('请先选择心情并写下今天的故事');
      return;
    }

    if (!canEditDiaryDay()) {
      showToast('当前不在今日信笺时段');
      return;
    }

    const dayKey = getDiaryDayKey();
    const hadEntry = !!getDiaryEntryForDay(dayKey);
    const isUpdate = hadEntry;

    /** @type {DiaryEntry} */
    const entry = {
      id: hadEntry ? getDiaryEntryForDay(dayKey).id : `${dayKey}_${Date.now()}`,
      date: dayKey,
      mood: selectedMood,
      text,
      quote: todayQuote,
    };

    const idx = diaries.findIndex((d) => d.date === entry.date);
    if (idx >= 0) diaries[idx] = entry;
    else diaries.push(entry);

    syncSentTodayFlag();
    localStorage.removeItem(DRAFT_KEY);
    saveState();

    const finishSave = () => {
      haptic('medium');
      showToast(isUpdate ? '信笺已保存' : '信笺已送入记忆信箱');
      showScreen('home');
    };

    if (isUpdate) {
      finishSave();
      return;
    }

    showScreen('home');
    showPackAnimation(todayQuote, text, () => {
      showSlotCloseup(() => {
        runSendAnimation(entry, finishSave);
      });
    });
  }

  /** @param {DiaryEntry} entry @param {() => void} done */
  function runSendAnimation(entry, done) {
    stopSendAnimation();
    const overlay = $('send-overlay');
    const stage = $('send-orbit-stage');
    const ring = $('send-orbit-ring');
    const shell = $('app');

    overlay?.classList.add('active');
    overlay?.setAttribute('aria-hidden', 'false');
    shell?.classList.add('send-dark');

    const monthEntries = getMonthEntries();
    const list = monthEntries.length ? monthEntries : [entry];
    buildOrbitChips(ring, list, 105);
    ring?.classList.add('spinning');

    setTimeout(() => {
      stage?.classList.add('visible');
      $('mailbox-pulse')?.classList.add('play');
    }, 200);

    sendAnimTimer = setTimeout(() => {
      stopSendAnimation();
      done();
    }, 2800);
  }

  function getMonthEntries() {
    const y = new Date().getFullYear();
    return diaries.filter((d) => {
      const [yy, mm] = d.date.split('-').map(Number);
      return yy === y && mm - 1 === currentMonth;
    });
  }

  function getWeekEntries() {
    const days = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const entry = diaries.find((x) => x.date === key) || null;
      days.push({ key, d, entry, label: `${d.getMonth() + 1}/${d.getDate()}` });
    }
    return days;
  }

  function pickEncouragement(avgScore, lowCount, highCount, total) {
    if (!total) return { icon: '📝', text: '还没有足够的心情记录，写完第一篇日记后，这里会为你绘制情绪曲线。', tone: 'neutral' };
    if (avgScore <= 2.4 || lowCount >= 3) {
      const text = MOOD_ENCOURAGE_LOW[Math.floor(Math.random() * MOOD_ENCOURAGE_LOW.length)];
      return { icon: '🌙', text, tone: 'low', cite: '—— 光言想对你说' };
    }
    if (avgScore >= 3.8 || highCount >= 4) {
      const text = MOOD_ENCOURAGE_HIGH[Math.floor(Math.random() * MOOD_ENCOURAGE_HIGH.length)];
      return { icon: '✨', text, tone: 'high', cite: '—— 继续闪耀吧' };
    }
    const text = MOOD_ENCOURAGE_NEUTRAL[Math.floor(Math.random() * MOOD_ENCOURAGE_NEUTRAL.length)];
    return { icon: '🌿', text, tone: 'neutral', cite: '—— 光言陪伴你' };
  }

  function buildMoodCurveSvg(chartDays) {
    const w = 300;
    const h = 120;
    const padX = 20;
    const padY = 16;
    const chartW = w - padX * 2;
    const chartH = h - padY * 2;
    const n = chartDays.length;
    const divisor = Math.max(n - 1, 1);
    const points = chartDays.map((day, i) => {
      const score = day.entry ? MOODS[day.entry.mood].score : null;
      const x = padX + (i / divisor) * chartW;
      const y = score != null ? padY + chartH - ((score - 1) / 4) * chartH : null;
      return { x, y, score, mood: day.entry?.mood, label: day.label };
    });
    const valid = points.filter((p) => p.y != null);
    let lineD = '';
    let areaD = '';
    if (valid.length) {
      lineD = valid.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const first = valid[0];
      const last = valid[valid.length - 1];
      areaD = `${lineD} L${last.x.toFixed(1)},${padY + chartH} L${first.x.toFixed(1)},${padY + chartH} Z`;
    }
    const dots = points
      .filter((p) => p.y != null)
      .map((p) => {
        const color = p.mood ? MOODS[p.mood].color : varAccent();
        return `<circle class="curve-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="${color}"/>`;
      })
      .join('');
    const gridLines = [1, 2, 3, 4, 5]
      .map((lv) => {
        const y = padY + chartH - ((lv - 1) / 4) * chartH;
        return `<line class="grid-line" x1="${padX}" y1="${y}" x2="${w - padX}" y2="${y}"/>`;
      })
      .join('');
    return `<svg class="mood-curve-chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="moodGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#B39DDB" stop-opacity="0.5"/>
          <stop offset="100%" stop-color="#B39DDB" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${gridLines}
      ${areaD ? `<path class="curve-area" d="${areaD}"/>` : ''}
      ${lineD ? `<path class="curve-line" d="${lineD}"/>` : ''}
      ${dots}
    </svg>`;
  }

  function getMonthChartDays() {
    const y = new Date().getFullYear();
    const daysInMonth = new Date(y, currentMonth + 1, 0).getDate();
    const days = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${y}-${String(currentMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const entry = diaries.find((x) => x.date === key) || null;
      days.push({ key, entry, label: String(d) });
    }
    return days;
  }

  function getStatsRangeEntries() {
    if (statsChartRange === 'month') return getMonthEntries();
    const keys = new Set(getWeekEntries().map((d) => d.key));
    return diaries.filter((d) => keys.has(d.date));
  }

  function analyzeWordFrequency(entries) {
    const counts = /** @type {Record<string, number>} */ ({});
    EMOTION_WORDS.forEach(({ word }) => {
      counts[word] = 0;
    });
    entries.forEach((e) => {
      const t = e.text || '';
      EMOTION_WORDS.forEach(({ word }) => {
        if (t.includes(word)) counts[word] += 1;
      });
    });
    return Object.entries(counts)
      .filter(([, c]) => c > 0)
      .sort((a, b) => b[1] - a[1]);
  }

  function renderWordFrequencyHtml(entries) {
    const ranked = analyzeWordFrequency(entries);
    const rangeLabel = statsChartRange === 'week' ? '本周' : '本月';
    if (!ranked.length) {
      return `<p class="word-freq-empty">${rangeLabel}日记中暂未匹配到常用情绪词（如开心、烦、累等）</p>`;
    }
    const [topWord, topCount] = ranked[0];
    const topMeta = EMOTION_WORDS.find((w) => w.word === topWord);
    let html = `<div class="word-freq-highlight">
      <span class="word-freq-badge">${rangeLabel}</span>
      <p>「<strong>${topWord}</strong>」出现最多，共 <strong>${topCount}</strong> 次${topMeta ? ` · ${topMeta.group}` : ''}</p>
    </div><ul class="word-freq-list">`;
    ranked.slice(0, 10).forEach(([word, count]) => {
      const meta = EMOTION_WORDS.find((w) => w.word === word);
      html += `<li><span class="wf-word">${word}</span><span class="wf-tag">${meta?.group || '情绪'}</span><span class="wf-count">${count} 次</span></li>`;
    });
    html += '</ul>';
    return html;
  }

  function renderMailboxLetters() {
    const el = $('mailbox-letters');
    if (!el) return;
    el.innerHTML = '';
    const entries = getMonthEntries();
    if (!entries.length) return;
    const show = Math.min(entries.length, 16);
    for (let i = 0; i < show; i++) {
      const dot = document.createElement('span');
      dot.className = 'bundle-dot';
      dot.style.background = MOODS[entries[i].mood].color;
      el.appendChild(dot);
    }
  }

  /** @param {() => void} after */
  function animateMonthSwitch(after) {
    const stage = $('mailbox-main-stage');
    if (!stage) {
      after();
      return;
    }
    stage.classList.add('month-switch');
    setTimeout(() => {
      stage.classList.remove('month-switch');
      after();
      stage.classList.add('month-switch-in');
      setTimeout(() => stage.classList.remove('month-switch-in'), 420);
    }, 320);
  }

  /** @param {boolean} [fromSend] */
  function openCrystalScreen(fromSend = false) {
    if (!loggedIn) {
      showScreen('login');
      return;
    }
    crystalView = 'crystal';
    showScreen('crystal');
    currentMonth = new Date().getMonth();
    renderMonthDots();
    renderCrystalView();
    const entries = getMonthEntries();
    if (entries.length) renderRing(true);
    if (fromSend) {
      $('main-mailbox')?.classList.add('hit-pulse');
      $('crystal-pulse-ring')?.classList.add('play');
      setTimeout(() => {
        $('main-mailbox')?.classList.remove('hit-pulse');
        $('crystal-pulse-ring')?.classList.remove('play');
      }, 800);
    }
  }

  function renderMonthDots() {
    const nav = $('month-dots');
    if (!nav) return;
    nav.innerHTML = '';
    const year = new Date().getFullYear();
    for (let m = 0; m < 12; m++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `month-dot${m === currentMonth ? ' active' : ''}`;
      btn.setAttribute('aria-label', `${m + 1}月`);
      btn.addEventListener('click', () => {
        if (m === currentMonth) return;
        animateMonthSwitch(() => {
          currentMonth = m;
          renderMonthDots();
          renderCrystalView();
          haptic('selection');
        });
      });
      nav.appendChild(btn);
    }
    const label = $('crystal-month-label');
    if (label) label.textContent = `${year}年 ${currentMonth + 1}月`;
  }

  function renderCrystalView() {
    const ring = $('crystal-ring');
    const stage = $('mailbox-main-stage');
    const stats = $('mood-stats');
    const grid = $('day-grid');
    const crystalScreen = $('screen-crystal');

    ring?.classList.remove('active');
    stats?.classList.remove('visible');
    grid?.classList.remove('visible');
    crystalScreen?.classList.toggle('stats-mode', crystalView === 'stats');
    if (stage) stage.style.display = crystalView === 'stats' ? 'none' : '';

    document.querySelectorAll('.view-tab').forEach((t) => {
      t.classList.toggle('active', (t.dataset.view || 'crystal') === crystalView);
    });

    if (crystalView === 'stats') {
      renderRing(false);
      renderMoodStats();
      stats?.classList.add('visible');
      requestAnimationFrame(() => {
        const scroll = $('stats-scroll');
        scroll?.scrollTo(0, 0);
        updateStatsScrollHint();
      });
      return;
    }

    if (crystalView === 'month') {
      if (stage) stage.style.display = 'none';
      renderDayGrid();
      grid?.classList.add('visible');
      return;
    }

    renderMailboxLetters();
    renderSearchResults();
    const searchOpen = $('crystal-header')?.classList.contains('search-open');
    const expanded = ring?.classList.contains('active') || searchOpen;
    renderRing(!!expanded);
  }

  function buildRangeToggleHtml(activeRange, dataAttr) {
    return `<div class="stats-module-toggle" role="tablist">
      <button type="button" data-${dataAttr}="week"${activeRange === 'week' ? ' class="active"' : ''}>本周</button>
      <button type="button" data-${dataAttr}="month"${activeRange === 'month' ? ' class="active"' : ''}>本月</button>
    </div>`;
  }

  function getCountRangeEntries() {
    if (statsCountRange === 'month') return getMonthEntries();
    return getWeekEntries().filter((d) => d.entry).map((d) => d.entry);
  }

  function updateStatsScrollHint() {
    const scroll = $('stats-scroll');
    const hint = $('stats-scroll-hint');
    if (!scroll || !hint) return;
    const canScroll = scroll.scrollHeight > scroll.clientHeight + 24;
    const nearBottom = scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 40;
    hint.classList.toggle('visible', canScroll && !nearBottom && crystalView === 'stats');
  }

  function renderMoodStats() {
    const scroll = $('stats-scroll');
    if (!scroll) return;

    const monthEntries = getMonthEntries();
    const weekDays = getWeekEntries();
    const weekEntries = weekDays.filter((d) => d.entry).map((d) => d.entry);
    const chartDays = statsChartRange === 'month' ? getMonthChartDays() : weekDays;
    const countEntries = getCountRangeEntries();

    const counts = /** @type {Record<string, number>} */ ({});
    Object.keys(MOODS).forEach((k) => (counts[k] = 0));
    countEntries.forEach((e) => {
      counts[e.mood] = (counts[e.mood] || 0) + 1;
    });

    let lowCount = 0;
    let highCount = 0;
    let scoreSum = 0;
    weekEntries.forEach((e) => {
      const s = MOODS[e.mood].score;
      scoreSum += s;
      if (s <= 2) lowCount += 1;
      if (s >= 4) highCount += 1;
    });
    const weekAvg = weekEntries.length ? scoreSum / weekEntries.length : 0;
    const encourage = pickEncouragement(weekAvg, lowCount, highCount, weekEntries.length);
    const max = Math.max(1, ...Object.values(counts));
    const countLabel = statsCountRange === 'week' ? '本周' : '本月';

    const labelsHtml =
      statsChartRange === 'month' && chartDays.length > 14
        ? `<div class="chart-labels chart-labels-dense">${chartDays
            .filter((_, i) => i % Math.ceil(chartDays.length / 7) === 0 || i === chartDays.length - 1)
            .map((d) => `<span>${d.label}</span>`)
            .join('')}</div>`
        : `<div class="chart-labels">${chartDays.map((d) => `<span>${d.label}</span>`).join('')}</div>`;

    let countsHtml = '';
    if (!countEntries.length) {
      countsHtml = '<p class="stats-module-empty">暂无记录</p>';
    } else {
      Object.entries(MOODS).forEach(([id, m]) => {
        const n = counts[id] || 0;
        const pct = Math.round((n / max) * 100);
        countsHtml += `<div class="mood-stat-row">
          <span style="width:56px">${m.emoji} ${m.label}</span>
          <div class="mood-stat-bar"><div class="mood-stat-fill" style="width:${pct}%;background:${m.color}"></div></div>
          <span class="mood-stat-count">${n} 次</span>
        </div>`;
      });
    }

    scroll.innerHTML = `
      <div class="stats-header">
        <h2>心情分析</h2>
        <p>${new Date().getFullYear()}年 ${currentMonth + 1}月 · 本月 ${monthEntries.length} 篇</p>
      </div>
      <section class="stats-module stats-module-curve" aria-label="情绪曲线">
        <div class="stats-module-head">
          <h3 class="stats-module-title">本月 / 本周曲线</h3>
          ${buildRangeToggleHtml(statsChartRange, 'chart-range')}
        </div>
        <div class="stats-chart-block">
          ${buildMoodCurveSvg(chartDays)}
          ${labelsHtml}
        </div>
      </section>
      <section class="stats-module stats-module-words" aria-label="情绪词频">
        <div class="stats-module-head">
          <h3 class="stats-module-title">情绪词频 · 本周</h3>
        </div>
        ${renderWordFrequencyHtml(weekEntries)}
      </section>
      <section class="stats-module stats-module-counts" aria-label="心情次数">
        <div class="stats-module-head">
          <h3 class="stats-module-title">本月 / 本周心情次数</h3>
          ${buildRangeToggleHtml(statsCountRange, 'count-range')}
        </div>
        ${countsHtml}
      </section>
      <section class="stats-module stats-module-encourage" aria-label="本周话术">
        <div class="stats-module-head">
          <h3 class="stats-module-title">根据这周心情的话术</h3>
        </div>
        <div class="stats-encourage${encourage.tone === 'high' ? ' positive' : ''}">
          <div class="stats-encourage-icon">${encourage.icon}</div>
          <p>${encourage.text}</p>
          ${encourage.cite ? `<cite>${encourage.cite}</cite>` : ''}
        </div>
      </section>
    `;

    scroll.querySelectorAll('[data-chart-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        statsChartRange = /** @type {'week'|'month'} */ (btn.getAttribute('data-chart-range') || 'week');
        renderMoodStats();
        haptic('selection');
      });
    });

    scroll.querySelectorAll('[data-count-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        statsCountRange = /** @type {'week'|'month'} */ (btn.getAttribute('data-count-range') || 'month');
        renderMoodStats();
        haptic('selection');
      });
    });

    if (!scroll.dataset.hintBound) {
      scroll.dataset.hintBound = '1';
      scroll.addEventListener('scroll', updateStatsScrollHint, { passive: true });
    }
    requestAnimationFrame(updateStatsScrollHint);
  }

  function varAccent() {
    return '#B39DDB';
  }

  function renderDayGrid() {
    const grid = $('day-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const y = new Date().getFullYear();
    const daysInMonth = new Date(y, currentMonth + 1, 0).getDate();
    const entries = getMonthEntries();
    const byDay = new Map(entries.map((e) => [parseInt(e.date.split('-')[2], 10), e]));

    ['日', '一', '二', '三', '四', '五', '六'].forEach((w) => {
      const h = document.createElement('div');
      h.className = 'day-cell empty';
      h.style.fontSize = '10px';
      h.textContent = w;
      h.style.pointerEvents = 'none';
      grid.appendChild(h);
    });

    const firstDow = new Date(y, currentMonth, 1).getDay();
    for (let i = 0; i < firstDow; i++) {
      const pad = document.createElement('div');
      pad.className = 'day-cell empty';
      pad.style.visibility = 'hidden';
      grid.appendChild(pad);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-cell';
      btn.textContent = String(d);
      const entry = byDay.get(d);
      if (entry) {
        btn.classList.add('has-entry');
        btn.style.background = MOODS[entry.mood].color;
        btn.addEventListener('click', () => openDiaryRead(entry));
      } else {
        btn.classList.add('empty');
      }
      grid.appendChild(btn);
    }
  }

  function closeCrystalSearch() {
    $('crystal-header')?.classList.remove('search-open');
    const q = $('crystal-search');
    if (q) q.value = '';
    $('crystal-search-results')?.classList.add('hidden');
    const results = $('crystal-search-results');
    if (results) results.innerHTML = '';
    renderRing(false);
  }

  function renderSearchResults() {
    const box = $('crystal-search-results');
    const header = $('crystal-header');
    if (!box || !header?.classList.contains('search-open')) {
      box?.classList.add('hidden');
      return;
    }

    const q = ($('crystal-search')?.value || '').trim().toLowerCase();
    if (!q) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }

    const matches = getMonthEntries().filter((e) => entryMatchesQuery(e, q));
    box.classList.remove('hidden');

    if (!matches.length) {
      box.innerHTML = '<p class="search-results-empty">未找到含该关键词的信笺</p>';
      return;
    }

    box.innerHTML = '';
    matches.forEach((entry) => {
      const mood = MOODS[entry.mood];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-result-item';
      const meta = document.createElement('span');
      meta.className = 'sr-meta';
      meta.textContent = `${formatEntryDateLong(entry)} · ${mood.emoji} ${mood.label}`;
      const preview = document.createElement('span');
      preview.className = 'sr-preview';
      preview.textContent = previewLine(entry.text);
      btn.appendChild(meta);
      btn.appendChild(preview);
      btn.addEventListener('click', () => openDiaryRead(entry));
      box.appendChild(btn);
    });
  }

  /** @param {boolean} expanded */
  function renderRing(expanded) {
    const orbit = $('ring-orbit');
    const ring = $('crystal-ring');
    if (!orbit || !ring) return;

    const entries = getMonthEntries();
    const q = ($('crystal-search')?.value || '').trim().toLowerCase();

    if (expanded && entries.length) {
      ring.classList.add('active');
      orbit.innerHTML = '';

      let sorted = [...entries];
      if (q) {
        sorted = sorted.filter((e) => entryMatchesQuery(e, q));
        sorted.sort((a, b) => {
          const am = a.text.toLowerCase().includes(q) ? 2 : a.quote.toLowerCase().includes(q) ? 1 : 0;
          const bm = b.text.toLowerCase().includes(q) ? 2 : b.quote.toLowerCase().includes(q) ? 1 : 0;
          return bm - am;
        });
      }

      const n = Math.max(sorted.length, 1);
      let matched = false;
      const orbitRadius = 118;
      sorted.forEach((entry, i) => {
        const angle = (360 / n) * i - 90;
        const slot = document.createElement('div');
        slot.className = 'ring-letter-slot';
        slot.style.transform = `rotate(${angle}deg) translateY(-${orbitRadius}px) rotate(${-angle}deg)`;

        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'ring-letter-chip';
        el.style.background = moodToPurpleGradient(entry.mood);
        el.style.boxShadow = `0 4px 12px rgba(${hexToRgb(MOODS[entry.mood].color)}, 0.35)`;
        const mood = MOODS[entry.mood];
        el.dataset.entryId = entry.id;
        el.setAttribute(
          'aria-label',
          `${formatEntryDateLong(entry)} ${mood.label} ${previewLine(entry.text, 24)}`
        );
        el.title = previewLine(entry.text, 36);
        if (q) {
          el.classList.add('match');
          matched = true;
        }
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          openDiaryRead(entry);
        });
        slot.appendChild(el);
        orbit.appendChild(slot);
      });

      if (q && matched && !searchHapticLock) {
        searchHapticLock = true;
        haptic('selection');
        setTimeout(() => {
          searchHapticLock = false;
        }, 400);
      }
    } else {
      ring.classList.remove('active');
    }
  }

  /** @param {DiaryEntry} entry */
  function openDiaryRead(entry) {
    forceCloseLetter();
    const mood = MOODS[entry.mood];
    const paper = $('read-paper');
    $('read-date').textContent = `${formatEntryDateLong(entry)} · ${mood.label}`;
    $('read-mood').textContent = `${mood.emoji} ${mood.label}`;
    $('read-quote').textContent = entry.quote ? `「${entry.quote}」` : '（当日未记录每日一句）';
    $('read-body').textContent = entry.text;
    const editBtn = $('btn-read-edit');
    if (editBtn) {
      const canEdit = canEditDiaryDay(entry.date) && entry.date === getDiaryDayKey();
      editBtn.classList.toggle('hidden', !canEdit);
    }
    if (paper) {
      paper.style.background = `linear-gradient(180deg, #fff 0%, ${mood.color}33 100%)`;
    }
    $('diary-read-overlay')?.classList.add('active');
    playLetterOpenSound();
  }

  function hexToRgb(hex) {
    if (/^#([A-Fa-f0-9]{3}){1,2}$/.test(hex)) {
      let c = hex.substring(1).split('');
      if (c.length === 3) c = [c[0], c[0], c[1], c[1], c[2], c[2]];
      const n = parseInt(c.join(''), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(',');
    }
    return '179,157,219';
  }

  function closeDiaryRead() {
    $('diary-read-overlay')?.classList.remove('active');
  }

  function simulateSmsCountdown(btn) {
    let count = 60;
    btn.disabled = true;
    const orig = btn.textContent;
    const timer = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        clearInterval(timer);
        btn.textContent = orig;
        btn.disabled = false;
      } else {
        btn.textContent = `${count}s 后重发`;
      }
    }, 1000);
  }

  function handleDrawerLogin() {
    const phone = ($('drawer-phone')?.value || '').trim();
    const user = ($('drawer-user')?.value || '').trim();
    const pass = ($('drawer-pass')?.value || '').trim();
    if (phone || (user && pass)) {
      completeLogin(user || phone.slice(-4) || '旅人');
      showToast('专属信箱已开启');
      if (isEvening() && !sentToday) openDiaryScreen();
      return;
    }
    showToast('请输入手机号或账号密码');
  }

  function bindEvents() {
    $('login-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const user = ($('login-user')?.value || '').trim();
      const pass = ($('login-pass')?.value || '').trim();
      if (!user || !pass) {
        showToast('请输入用户名和密码');
        return;
      }
      pickFreshQuote();
      completeLogin(user);
    });
    $('login-sheet-close')?.addEventListener('click', closeAuthDrawer);
    $('login-sheet-close')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') closeAuthDrawer();
    });
    $('login-sheet')?.addEventListener('click', (e) => {
      if (e.target === $('login-sheet')) closeAuthDrawer();
    });
    $('btn-drawer-confirm')?.addEventListener('click', handleDrawerLogin);
    $('btn-oauth-apple')?.addEventListener('click', () => {
      completeLogin('Apple 用户');
      showToast('专属信箱已开启');
      if (isEvening() && !sentToday) openDiaryScreen();
    });
    $('btn-oauth-wechat')?.addEventListener('click', () => {
      completeLogin('微信用户');
      showToast('专属信箱已开启');
      if (isEvening() && !sentToday) openDiaryScreen();
    });
    $('btn-sms-code')?.addEventListener('click', (e) => {
      simulateSmsCountdown(/** @type {HTMLButtonElement} */ (e.currentTarget));
    });
    $('btn-go-full-login')?.addEventListener('click', () => {
      closeAuthDrawer();
      showScreen('cover');
      goToLoginFromCover();
    });

    setupCoverSwipe();

    $('envelope')?.addEventListener('click', onEnvelopeTap);
    $('envelope')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onEnvelopeTap();
      }
    });

    setupSwipeDismiss($('letter-paper'), closeLetter);
    setupSwipeDismiss($('read-paper'), closeDiaryRead);

    document.querySelectorAll('.mood-item').forEach((b) => {
      b.addEventListener('click', () => selectMood(/** @type {MoodId} */ (b.dataset.mood)));
    });

    $('diary-text')?.addEventListener('input', () => {
      saveDiaryDraft();
      validateDiaryForm();
    });
    $('btn-seal')?.addEventListener('click', sealAndSend);

    $('fab-write')?.addEventListener('click', openDiaryScreen);
    $('fab-crystal')?.addEventListener('click', () => openCrystalScreen());

    $('btn-theme-toggle')?.addEventListener('click', cycleTheme);

    $('btn-back-home')?.addEventListener('click', () => {
      closeCrystalSearch();
      showScreen('home');
      startReceiveFlow();
    });

    $('main-mailbox')?.addEventListener('click', () => {
      if (crystalView !== 'crystal') return;
      const ring = $('crystal-ring');
      if (ring?.classList.contains('active')) {
        renderRing(false);
        return;
      }
      const entries = getMonthEntries();
      if (!entries.length) {
        showToast('这个月还没有寄出的信');
        return;
      }
      renderRing(true);
    });

    let touchX = 0;
    let touchY = 0;
    $('screen-crystal')?.addEventListener(
      'touchstart',
      (e) => {
        touchX = e.touches[0].clientX;
        touchY = e.touches[0].clientY;
      },
      { passive: true }
    );

    $('screen-crystal')?.addEventListener(
      'touchend',
      (e) => {
        const dx = e.changedTouches[0].clientX - touchX;
        const dy = e.changedTouches[0].clientY - touchY;

        if (dy > 70 && Math.abs(dy) > Math.abs(dx) && touchY < 120) {
          $('crystal-header')?.classList.add('search-open');
          $('crystal-search')?.focus();
          if (getMonthEntries().length) renderRing(true);
          return;
        }

        if (Math.abs(dx) < 50) return;
        animateMonthSwitch(() => {
          currentMonth = dx < 0 ? (currentMonth + 1) % 12 : (currentMonth + 11) % 12;
          renderMonthDots();
          renderCrystalView();
          haptic('selection');
        });
      },
      { passive: true }
    );

    document.querySelectorAll('.view-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        crystalView = tab.dataset.view || 'crystal';
        closeCrystalSearch();
        renderCrystalView();
      });
    });

    $('btn-search-toggle')?.addEventListener('click', () => {
      const header = $('crystal-header');
      const open = header?.classList.toggle('search-open');
      if (open) {
        $('crystal-search')?.focus();
        crystalView = 'crystal';
        if (getMonthEntries().length) renderRing(true);
        renderSearchResults();
        renderCrystalView();
      } else {
        closeCrystalSearch();
      }
    });

    $('crystal-search')?.addEventListener('input', () => {
      crystalView = 'crystal';
      const entries = getMonthEntries();
      if (entries.length) renderRing(true);
      renderSearchResults();
      renderCrystalView();
    });

    $('crystal-ring')?.addEventListener('click', (e) => {
      const t = /** @type {HTMLElement} */ (e.target);
      if (t.closest('.ring-letter-chip')) return;
      if (t === $('crystal-ring') || t === $('ring-orbit')) {
        const entry = pickRandomMonthEntry();
        if (entry) {
          openDiaryRead(entry);
          haptic('light');
        } else {
          renderRing(false);
        }
      }
    });

    $('diary-read-overlay')?.addEventListener('click', (e) => {
      if (e.target === $('diary-read-overlay')) closeDiaryRead();
    });

    $('btn-read-edit')?.addEventListener('click', () => {
      closeDiaryRead();
      openDiaryScreen();
    });
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function getDemoUrl() {
    const u = new URL(location.href);
    u.searchParams.set('demo', '1');
    u.hash = '';
    return u.toString();
  }

  function showDemoUrlBar() {
    const bar = $('demo-url-bar');
    if (!bar) return;
    const url = getDemoUrl();
    bar.classList.remove('hidden');
    bar.innerHTML = `<strong>全流程演示</strong> <a href="${url}">打开演示</a><br />${url}`;
  }

  function seedDemoDiaries() {
    const moods = /** @type {MoodId[]} */ (['joy', 'calm', 'sad', 'miss', 'tired', 'joy', 'calm']);
    const today = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (diaries.some((x) => x.date === key)) continue;
      diaries.push({
        id: `demo_${key}`,
        date: key,
        mood: moods[i],
        text: `演示第 ${i + 1} 天：把情绪轻轻写下，光言会替你收好。`,
        quote: QUOTES[i % QUOTES.length],
      });
    }
    saveState();
  }

  async function runDemoTour() {
    if (demoTourRunning) return;
    demoTourRunning = true;
    showToast('全流程演示已开始');

    localStorage.removeItem(STORAGE_KEY);
    loggedIn = false;
    username = '';
    diaries = [];
    seedDemoDiaries();
    loggedIn = false;
    username = '';

    showScreen('cover');
    await delay(2200);
    goToLoginFromCover();
    await delay(900);
    const userEl = $('login-user');
    const passEl = $('login-pass');
    if (userEl) userEl.value = '演示用户';
    if (passEl) passEl.value = '123456';
    await delay(1200);
    pickFreshQuote();
    completeLogin('演示用户');
    await delay(1400);
    openDiaryScreen();
    await delay(900);
    selectMood('joy');
    const textEl = $('diary-text');
    if (textEl) textEl.value = '演示寄信：从封面走到心情分析。';
    validateDiaryForm();
    await delay(900);
    $('btn-seal')?.click();
    await delay(9500);
    openCrystalScreen();
    await delay(2500);
    crystalView = 'stats';
    closeCrystalSearch();
    renderCrystalView();
    await delay(800);
    const scroll = $('stats-scroll');
    const hint = $('stats-scroll-hint');
    if (scroll) {
      updateStatsScrollHint();
      hint?.classList.add('visible');
      await delay(800);
      scroll.scrollTo({ top: 200, behavior: 'smooth' });
      await delay(1400);
      scroll.scrollTo({ top: scroll.scrollHeight * 0.55, behavior: 'smooth' });
      await delay(1400);
      scroll.scrollTo({ top: scroll.scrollHeight, behavior: 'smooth' });
      await delay(1000);
      updateStatsScrollHint();
    }
    showToast('演示完成：封面→登录→首页→寄信→信箱→心情分析');
    console.info('[光言] 全流程演示地址：', getDemoUrl());
    demoTourRunning = false;
  }

  function init() {
    const params = new URLSearchParams(location.search);
    if (params.get('evening') === '1') window.__evening = true;
    const isDemo = params.get('demo') === '1';

    loadState();
    pickFreshQuote();
    initTheme();

    bindEvents();

    if (loggedIn && !isDemo) {
      showScreen('home');
      startReceiveFlow();
      updateFabs('home');
    } else if (isDemo) {
      showScreen('cover');
      updateFabs('cover');
      $('demo-url-bar')?.classList.add('hidden');
      setTimeout(() => runDemoTour(), 600);
    } else {
      showScreen('cover');
      updateFabs('cover');
      showDemoUrlBar();
    }

    renderMonthDots();

    window.Guangyan = {
      pickFreshQuote,
      startReceiveFlow,
      openDiaryScreen,
      openCrystalScreen,
      getDemoUrl,
      runDemoTour,
      setEveningTest: (on) => {
        window.__evening = !!on;
      },
      get isEvening() {
        return isEvening();
      },
      resetAll: () => {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(DRAFT_KEY);
        sessionStorage.removeItem(SESSION_QUOTE_KEY);
        sessionStorage.removeItem(OPENED_ENVELOPE_KEY);
        location.reload();
      },
      openAuthDrawer,
      closeAuthDrawer,
    };
  }

  init();
})();
