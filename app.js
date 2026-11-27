/* ==========================================================================
   FocusFlow - Pomodoro Focus Timer & Task Manager
   ========================================================================== */

(() => {
  'use strict';

  // --------------------------------------------------------------------------
  // Constants & Defaults
  // --------------------------------------------------------------------------
  const STORAGE_KEYS = {
    SETTINGS: 'focusflow_settings_v1',
    TASKS: 'focusflow_tasks_v1',
    ACTIVE_TASK: 'focusflow_active_task_v1',
    STATS: 'focusflow_stats_v1',
    THEME: 'focusflow_theme_v1',
  };

  const DEFAULT_SETTINGS = {
    pomodoro: 25,
    shortBreak: 5,
    longBreak: 15,
    soundEnabled: true,
    autoStartBreaks: false,
    autoStartPomodoros: false,
  };

  const MODE_META = {
    pomodoro: {
      label: '집중',
      readyText: '집중 준비 완료',
      runningText: '깊이 집중하는 중...',
      pausedText: '일시정지됨',
      gradient: 'url(#pomodoroGradient)',
      accentVar: 'var(--pomo-primary)',
      lightVar: 'var(--pomo-light)',
      glowVar: 'var(--pomo-glow)',
    },
    shortBreak: {
      label: '짧은 휴식',
      readyText: '짧은 휴식 준비',
      runningText: '잠시 숨을 고르세요',
      pausedText: '일시정지됨',
      gradient: 'url(#shortBreakGradient)',
      accentVar: 'var(--short-primary)',
      lightVar: 'var(--short-light)',
      glowVar: 'var(--short-glow)',
    },
    longBreak: {
      label: '긴 휴식',
      readyText: '긴 휴식 준비',
      runningText: '충분히 재충전하세요',
      pausedText: '일시정지됨',
      gradient: 'url(#longBreakGradient)',
      accentVar: 'var(--long-primary)',
      lightVar: 'var(--long-light)',
      glowVar: 'var(--long-glow)',
    },
  };

  const RING_RADIUS = 140;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const LONG_BREAK_INTERVAL = 4;
  const DEFAULT_DOC_TITLE = 'FocusFlow | 포모도로 집중 타이머 & 할 일 관리';

  // --------------------------------------------------------------------------
  // DOM References
  // --------------------------------------------------------------------------
  const dom = {
    html: document.documentElement,
    themeColorMeta: document.querySelector('meta[name="theme-color"]'),

    // Header
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),

    // Timer
    modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
    activeTaskBanner: document.getElementById('activeTaskBanner'),
    activeTaskTitle: document.getElementById('activeTaskTitle'),
    clearActiveTaskBtn: document.getElementById('clearActiveTaskBtn'),
    timerProgressRing: document.getElementById('timerProgressRing'),
    timeDisplay: document.getElementById('timeDisplay'),
    timerStatusLabel: document.getElementById('timerStatusLabel'),
    startPauseBtn: document.getElementById('startPauseBtn'),
    playIcon: document.getElementById('playIcon'),
    pauseIcon: document.getElementById('pauseIcon'),
    startPauseText: document.getElementById('startPauseText'),
    resetBtn: document.getElementById('resetBtn'),
    skipBtn: document.getElementById('skipBtn'),

    // Stats
    statsDateLabel: document.getElementById('statsDateLabel'),
    resetStatsBtn: document.getElementById('resetStatsBtn'),
    statCompletedPomodoros: document.getElementById('statCompletedPomodoros'),
    statTotalFocusMinutes: document.getElementById('statTotalFocusMinutes'),
    statCompletedTasks: document.getElementById('statCompletedTasks'),

    // Tasks
    addTaskForm: document.getElementById('addTaskForm'),
    taskInput: document.getElementById('taskInput'),
    taskEstInput: document.getElementById('taskEstInput'),
    filterBtns: Array.from(document.querySelectorAll('.filter-btn')),
    countAll: document.getElementById('countAll'),
    countActive: document.getElementById('countActive'),
    countCompleted: document.getElementById('countCompleted'),
    clearCompletedBtn: document.getElementById('clearCompletedBtn'),
    taskList: document.getElementById('taskList'),
    emptyState: document.getElementById('emptyState'),

    // Settings Modal
    settingsModal: document.getElementById('settingsModal'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    settingsForm: document.getElementById('settingsForm'),
    durPomodoro: document.getElementById('durPomodoro'),
    durShortBreak: document.getElementById('durShortBreak'),
    durLongBreak: document.getElementById('durLongBreak'),
    soundEnabled: document.getElementById('soundEnabled'),
    testSoundBtn: document.getElementById('testSoundBtn'),
    autoStartBreaks: document.getElementById('autoStartBreaks'),
    autoStartPomodoros: document.getElementById('autoStartPomodoros'),
    resetDefaultsBtn: document.getElementById('resetDefaultsBtn'),
  };

  // --------------------------------------------------------------------------
  // Application State
  // --------------------------------------------------------------------------
  let settings = loadSettings();
  let tasks = loadTasks();
  let activeTaskId = loadActiveTaskId();
  let stats = loadStats();
  let currentFilter = 'all';

  let currentMode = 'pomodoro';
  let totalSeconds = settings.pomodoro * 60;
  let remainingSeconds = totalSeconds;
  let isRunning = false;
  let timerIntervalId = null;
  let endTimestamp = null;
  let sessionCycleCount = 0;

  let audioCtx = null;

  // --------------------------------------------------------------------------
  // Utilities
  // --------------------------------------------------------------------------
  function getTodayKey() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatKoreanDate(date = new Date()) {
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const weekday = days[date.getDay()];
    return `${month}월 ${day}일 (${weekday}) 집중 기록`;
  }

  function formatTime(seconds) {
    const clamped = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function clampInt(value, min, max, fallback) {
    const parsed = parseInt(value, 10);
    if (Number.isNaN(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  }

  function safeStorageGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota or private mode errors
    }
  }

  // --------------------------------------------------------------------------
  // Persistence Load / Save
  // --------------------------------------------------------------------------
  function loadSettings() {
    const saved = safeStorageGet(STORAGE_KEYS.SETTINGS, {});
    return {
      pomodoro: clampInt(saved.pomodoro, 1, 120, DEFAULT_SETTINGS.pomodoro),
      shortBreak: clampInt(saved.shortBreak, 1, 60, DEFAULT_SETTINGS.shortBreak),
      longBreak: clampInt(saved.longBreak, 1, 90, DEFAULT_SETTINGS.longBreak),
      soundEnabled: typeof saved.soundEnabled === 'boolean' ? saved.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
      autoStartBreaks: Boolean(saved.autoStartBreaks),
      autoStartPomodoros: Boolean(saved.autoStartPomodoros),
    };
  }

  function saveSettings() {
    safeStorageSet(STORAGE_KEYS.SETTINGS, settings);
  }

  function loadTasks() {
    const saved = safeStorageGet(STORAGE_KEYS.TASKS, []);
    if (!Array.isArray(saved)) return [];
    return saved
      .filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string')
      .map((t) => ({
        id: t.id,
        title: t.title,
        estPomodoros: clampInt(t.estPomodoros, 1, 20, 1),
        completedPomodoros: Math.max(0, parseInt(t.completedPomodoros, 10) || 0),
        completed: Boolean(t.completed),
        createdAt: t.createdAt || Date.now(),
      }));
  }

  function saveTasks() {
    safeStorageSet(STORAGE_KEYS.TASKS, tasks);
  }

  function loadActiveTaskId() {
    const saved = safeStorageGet(STORAGE_KEYS.ACTIVE_TASK, null);
    if (typeof saved !== 'string') return null;
    return tasks.some((t) => t.id === saved) ? saved : null;
  }

  function saveActiveTaskId() {
    safeStorageSet(STORAGE_KEYS.ACTIVE_TASK, activeTaskId);
  }

  function createEmptyStats() {
    return {
      date: getTodayKey(),
      completedPomodoros: 0,
      totalFocusMinutes: 0,
      completedTasks: 0,
    };
  }

  function loadStats() {
    const saved = safeStorageGet(STORAGE_KEYS.STATS, null);
    const today = getTodayKey();
    if (!saved || saved.date !== today) {
      const fresh = createEmptyStats();
      safeStorageSet(STORAGE_KEYS.STATS, fresh);
      return fresh;
    }
    return {
      date: today,
      completedPomodoros: Math.max(0, parseInt(saved.completedPomodoros, 10) || 0),
      totalFocusMinutes: Math.max(0, parseInt(saved.totalFocusMinutes, 10) || 0),
      completedTasks: Math.max(0, parseInt(saved.completedTasks, 10) || 0),
    };
  }

  function saveStats() {
    ensureTodayStats();
    safeStorageSet(STORAGE_KEYS.STATS, stats);
  }

  function ensureTodayStats() {
    const today = getTodayKey();
    if (stats.date !== today) {
      stats = createEmptyStats();
      dom.statsDateLabel.textContent = formatKoreanDate();
    }
  }

  // --------------------------------------------------------------------------
  // Theme Management
  // --------------------------------------------------------------------------
  function initTheme() {
    const savedTheme = safeStorageGet(STORAGE_KEYS.THEME, null);
    const preferred = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'dark';
    applyTheme(preferred);
  }

  function applyTheme(theme) {
    dom.html.setAttribute('data-theme', theme);
    if (dom.themeColorMeta) {
      dom.themeColorMeta.setAttribute('content', theme === 'dark' ? '#0b0f19' : '#f8fafc');
    }
    safeStorageSet(STORAGE_KEYS.THEME, theme);
  }

  function toggleTheme() {
    const current = dom.html.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // --------------------------------------------------------------------------
  // Web Audio Gentle Chime
  // --------------------------------------------------------------------------
  function getAudioContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playCompletionChime(force = false) {
    if (!force && !settings.soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Soft major-9th ascending chime (C5 -> E5 -> G5 -> D6)
    const notes = [523.25, 659.25, 783.99, 1174.66];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = now + idx * 0.14;
      const duration = idx === notes.length - 1 ? 1.15 : 0.65;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.14, startTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
    });
  }

  // --------------------------------------------------------------------------
  // Timer Logic & Rendering
  // --------------------------------------------------------------------------
  function getModeDurationMinutes(mode) {
    if (mode === 'shortBreak') return settings.shortBreak;
    if (mode === 'longBreak') return settings.longBreak;
    return settings.pomodoro;
  }

  function updateModeTabLabels() {
    dom.modeTabs.forEach((tab) => {
      const mode = tab.dataset.mode;
      const meta = MODE_META[mode];
      if (!meta) return;
      const mins = getModeDurationMinutes(mode);
      tab.innerHTML = `<span class="mode-indicator"></span>${meta.label} (${mins}분)`;
    });
  }

  function applyModeAccent(mode) {
    const meta = MODE_META[mode] || MODE_META.pomodoro;
    dom.html.style.setProperty('--active-accent', meta.accentVar);
    dom.html.style.setProperty('--active-accent-light', meta.lightVar);
    dom.html.style.setProperty('--active-accent-glow', meta.glowVar);
    dom.timerProgressRing.style.stroke = meta.gradient;
  }

  function switchMode(mode, { autoStart = false } = {}) {
    if (!MODE_META[mode]) return;
    stopTimerInterval();
    isRunning = false;
    currentMode = mode;

    totalSeconds = getModeDurationMinutes(mode) * 60;
    remainingSeconds = totalSeconds;

    dom.modeTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.mode === mode);
    });

    applyModeAccent(mode);
    renderTimerDisplay();
    renderControls();
    updateDocumentTitle();

    if (autoStart) {
      startTimer();
    }
  }

  function renderTimerDisplay() {
    dom.timeDisplay.textContent = formatTime(remainingSeconds);

    const progress = totalSeconds > 0 ? remainingSeconds / totalSeconds : 0;
    const offset = RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, progress)));
    dom.timerProgressRing.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
    dom.timerProgressRing.style.strokeDashoffset = `${offset}`;

    const meta = MODE_META[currentMode];
    if (isRunning) {
      dom.timerStatusLabel.textContent = meta.runningText;
    } else if (remainingSeconds < totalSeconds && remainingSeconds > 0) {
      dom.timerStatusLabel.textContent = meta.pausedText;
    } else {
      dom.timerStatusLabel.textContent = meta.readyText;
    }
  }

  function renderControls() {
    if (isRunning) {
      dom.playIcon.style.display = 'none';
      dom.pauseIcon.style.display = 'block';
      dom.startPauseText.textContent = '일시정지';
    } else {
      dom.playIcon.style.display = 'block';
      dom.pauseIcon.style.display = 'none';
      dom.startPauseText.textContent = remainingSeconds < totalSeconds ? '계속하기' : '시작';
    }
  }

  function updateDocumentTitle() {
    if (isRunning) {
      const meta = MODE_META[currentMode];
      document.title = `${formatTime(remainingSeconds)} · ${meta.label} | FocusFlow`;
    } else {
      document.title = DEFAULT_DOC_TITLE;
    }
  }

  function stopTimerInterval() {
    if (timerIntervalId !== null) {
      clearInterval(timerIntervalId);
      timerIntervalId = null;
    }
    endTimestamp = null;
  }

  function startTimer() {
    if (isRunning) return;
    // Unlock audio context on user gesture
    getAudioContext();

    if (remainingSeconds <= 0) {
      remainingSeconds = totalSeconds;
    }

    isRunning = true;
    endTimestamp = Date.now() + remainingSeconds * 1000;

    renderTimerDisplay();
    renderControls();
    updateDocumentTitle();

    timerIntervalId = setInterval(() => {
      const diffMs = endTimestamp - Date.now();
      if (diffMs <= 0) {
        remainingSeconds = 0;
        renderTimerDisplay();
        handleTimerComplete();
        return;
      }
      const nextSeconds = Math.ceil(diffMs / 1000);
      if (nextSeconds !== remainingSeconds) {
        remainingSeconds = nextSeconds;
        renderTimerDisplay();
        updateDocumentTitle();
      }
    }, 250);
  }

  function pauseTimer() {
    if (!isRunning) return;
    if (endTimestamp !== null) {
      remainingSeconds = Math.max(0, Math.ceil((endTimestamp - Date.now()) / 1000));
    }
    stopTimerInterval();
    isRunning = false;
    renderTimerDisplay();
    renderControls();
    updateDocumentTitle();
  }

  function toggleStartPause() {
    if (isRunning) {
      pauseTimer();
    } else {
      startTimer();
    }
  }

  function resetTimer() {
    stopTimerInterval();
    isRunning = false;
    totalSeconds = getModeDurationMinutes(currentMode) * 60;
    remainingSeconds = totalSeconds;
    renderTimerDisplay();
    renderControls();
    updateDocumentTitle();
  }

  function handleTimerComplete() {
    stopTimerInterval();
    isRunning = false;
    playCompletionChime();

    if (currentMode === 'pomodoro') {
      ensureTodayStats();
      stats.completedPomodoros += 1;
      stats.totalFocusMinutes += settings.pomodoro;
      saveStats();
      renderStats();

      // Increment active task's completed pomodoro count
      if (activeTaskId) {
        const target = tasks.find((t) => t.id === activeTaskId);
        if (target) {
          target.completedPomodoros += 1;
          saveTasks();
          renderTasks();
        }
      }

      sessionCycleCount += 1;
      const nextMode = sessionCycleCount % LONG_BREAK_INTERVAL === 0 ? 'longBreak' : 'shortBreak';
      switchMode(nextMode, { autoStart: settings.autoStartBreaks });
    } else {
      switchMode('pomodoro', { autoStart: settings.autoStartPomodoros });
    }
  }

  function skipMode() {
    stopTimerInterval();
    isRunning = false;
    if (currentMode === 'pomodoro') {
      const nextMode = (sessionCycleCount + 1) % LONG_BREAK_INTERVAL === 0 ? 'longBreak' : 'shortBreak';
      switchMode(nextMode);
    } else {
      switchMode('pomodoro');
    }
  }

  // --------------------------------------------------------------------------
  // Stats Rendering & Actions
  // --------------------------------------------------------------------------
  function renderStats() {
    ensureTodayStats();
    dom.statsDateLabel.textContent = formatKoreanDate();
    dom.statCompletedPomodoros.textContent = String(stats.completedPomodoros);
    dom.statTotalFocusMinutes.textContent = String(stats.totalFocusMinutes);
    dom.statCompletedTasks.textContent = String(stats.completedTasks);
  }

  function resetStats() {
    if (!window.confirm('오늘의 집중 통계를 초기화할까요?')) return;
    stats = createEmptyStats();
    saveStats();
    renderStats();
  }

  // --------------------------------------------------------------------------
  // Active Task Banner
  // --------------------------------------------------------------------------
  function renderActiveTaskBanner() {
    const activeTask = tasks.find((t) => t.id === activeTaskId);
    if (activeTask) {
      dom.activeTaskTitle.textContent = activeTask.title;
      dom.clearActiveTaskBtn.style.display = 'inline-flex';
    } else {
      activeTaskId = null;
      saveActiveTaskId();
      dom.activeTaskTitle.textContent = '할 일을 클릭해 집중 목표로 지정하세요';
      dom.clearActiveTaskBtn.style.display = 'none';
    }
  }

  function setActiveTask(taskId) {
    activeTaskId = activeTaskId === taskId ? null : taskId;
    saveActiveTaskId();
    renderActiveTaskBanner();
    renderTasks();
  }

  function clearActiveTask() {
    activeTaskId = null;
    saveActiveTaskId();
    renderActiveTaskBanner();
    renderTasks();
  }

  // --------------------------------------------------------------------------
  // Task Manager Logic & Rendering
  // --------------------------------------------------------------------------
  function addTask(title, estPomodoros) {
    const trimmed = title.trim();
    if (!trimmed) return;

    const newTask = {
      id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: trimmed,
      estPomodoros: clampInt(estPomodoros, 1, 20, 1),
      completedPomodoros: 0,
      completed: false,
      createdAt: Date.now(),
    };

    tasks.unshift(newTask);

    // Automatically select the first active task if none is selected
    if (!activeTaskId) {
      activeTaskId = newTask.id;
      saveActiveTaskId();
    }

    saveTasks();
    renderActiveTaskBanner();
    renderTasks();
  }

  function toggleTaskComplete(taskId) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    const wasCompleted = task.completed;
    task.completed = !wasCompleted;

    ensureTodayStats();
    if (task.completed) {
      stats.completedTasks += 1;
      if (activeTaskId === taskId) {
        const nextActive = tasks.find((t) => !t.completed && t.id !== taskId);
        activeTaskId = nextActive ? nextActive.id : null;
        saveActiveTaskId();
      }
    } else {
      stats.completedTasks = Math.max(0, stats.completedTasks - 1);
    }

    saveStats();
    saveTasks();
    renderStats();
    renderActiveTaskBanner();
    renderTasks();
  }

  function deleteTask(taskId) {
    tasks = tasks.filter((t) => t.id !== taskId);
    if (activeTaskId === taskId) {
      activeTaskId = null;
      saveActiveTaskId();
    }
    saveTasks();
    renderActiveTaskBanner();
    renderTasks();
  }

  function clearCompletedTasks() {
    const hasCompleted = tasks.some((t) => t.completed);
    if (!hasCompleted) return;
    tasks = tasks.filter((t) => !t.completed);
    if (activeTaskId && !tasks.some((t) => t.id === activeTaskId)) {
      activeTaskId = null;
      saveActiveTaskId();
    }
    saveTasks();
    renderActiveTaskBanner();
    renderTasks();
  }

  function getFilteredTasks() {
    if (currentFilter === 'active') return tasks.filter((t) => !t.completed);
    if (currentFilter === 'completed') return tasks.filter((t) => t.completed);
    return tasks;
  }

  function renderTasks() {
    const totalCount = tasks.length;
    const completedCount = tasks.filter((t) => t.completed).length;
    const activeCount = totalCount - completedCount;

    dom.countAll.textContent = String(totalCount);
    dom.countActive.textContent = String(activeCount);
    dom.countCompleted.textContent = String(completedCount);

    dom.clearCompletedBtn.style.visibility = completedCount > 0 ? 'visible' : 'hidden';

    const filtered = getFilteredTasks();
    dom.taskList.innerHTML = '';

    if (filtered.length === 0) {
      dom.emptyState.style.display = 'block';
      return;
    }

    dom.emptyState.style.display = 'none';

    const fragment = document.createDocumentFragment();

    filtered.forEach((task) => {
      const li = document.createElement('li');
      li.className = 'task-item';
      if (task.completed) li.classList.add('completed');
      if (task.id === activeTaskId && !task.completed) li.classList.add('is-focus-target');
      li.dataset.id = task.id;
      li.title = task.completed ? '완료된 할 일' : '클릭하여 현재 집중 목표로 설정';

      // Left group: checkbox + title
      const leftDiv = document.createElement('div');
      leftDiv.className = 'task-left';

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'task-checkbox-btn';
      checkBtn.setAttribute('aria-label', task.completed ? '완료 취소' : '할 일 완료');
      checkBtn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
      checkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleTaskComplete(task.id);
      });

      const textSpan = document.createElement('span');
      textSpan.className = 'task-text';
      textSpan.textContent = task.title;

      leftDiv.appendChild(checkBtn);
      leftDiv.appendChild(textSpan);

      // Right group: pomodoro progress + delete button
      const rightDiv = document.createElement('div');
      rightDiv.className = 'task-right';

      const pomoCounter = document.createElement('span');
      pomoCounter.className = 'pomo-counter';
      pomoCounter.textContent = `🍅 ${task.completedPomodoros}/${task.estPomodoros}`;

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'delete-task-btn';
      deleteBtn.setAttribute('aria-label', '할 일 삭제');
      deleteBtn.title = '삭제';
      deleteBtn.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>';
      deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteTask(task.id);
      });

      rightDiv.appendChild(pomoCounter);
      rightDiv.appendChild(deleteBtn);

      li.appendChild(leftDiv);
      li.appendChild(rightDiv);

      li.addEventListener('click', () => {
        if (!task.completed) {
          setActiveTask(task.id);
        }
      });

      fragment.appendChild(li);
    });

    dom.taskList.appendChild(fragment);
  }

  // --------------------------------------------------------------------------
  // Settings Modal
  // --------------------------------------------------------------------------
  function populateSettingsForm() {
    dom.durPomodoro.value = String(settings.pomodoro);
    dom.durShortBreak.value = String(settings.shortBreak);
    dom.durLongBreak.value = String(settings.longBreak);
    dom.soundEnabled.checked = settings.soundEnabled;
    dom.autoStartBreaks.checked = settings.autoStartBreaks;
    dom.autoStartPomodoros.checked = settings.autoStartPomodoros;
  }

  function openSettingsModal() {
    populateSettingsForm();
    dom.settingsModal.classList.add('open');
    dom.settingsModal.setAttribute('aria-hidden', 'false');
    dom.durPomodoro.focus();
  }

  function closeSettingsModal() {
    dom.settingsModal.classList.remove('open');
    dom.settingsModal.setAttribute('aria-hidden', 'true');
  }

  function handleSettingsSubmit(e) {
    e.preventDefault();

    const prevDuration = getModeDurationMinutes(currentMode);

    settings = {
      pomodoro: clampInt(dom.durPomodoro.value, 1, 120, DEFAULT_SETTINGS.pomodoro),
      shortBreak: clampInt(dom.durShortBreak.value, 1, 60, DEFAULT_SETTINGS.shortBreak),
      longBreak: clampInt(dom.durLongBreak.value, 1, 90, DEFAULT_SETTINGS.longBreak),
      soundEnabled: dom.soundEnabled.checked,
      autoStartBreaks: dom.autoStartBreaks.checked,
      autoStartPomodoros: dom.autoStartPomodoros.checked,
    };

    saveSettings();
    updateModeTabLabels();

    const nextDuration = getModeDurationMinutes(currentMode);
    if (!isRunning && prevDuration !== nextDuration) {
      totalSeconds = nextDuration * 60;
      remainingSeconds = totalSeconds;
      renderTimerDisplay();
      renderControls();
    }

    closeSettingsModal();
  }

  function handleResetDefaults() {
    dom.durPomodoro.value = String(DEFAULT_SETTINGS.pomodoro);
    dom.durShortBreak.value = String(DEFAULT_SETTINGS.shortBreak);
    dom.durLongBreak.value = String(DEFAULT_SETTINGS.longBreak);
    dom.soundEnabled.checked = DEFAULT_SETTINGS.soundEnabled;
    dom.autoStartBreaks.checked = DEFAULT_SETTINGS.autoStartBreaks;
    dom.autoStartPomodoros.checked = DEFAULT_SETTINGS.autoStartPomodoros;
  }

  // --------------------------------------------------------------------------
  // Event Binding
  // --------------------------------------------------------------------------
  function bindEvents() {
    // Theme & Settings
    dom.themeToggleBtn.addEventListener('click', toggleTheme);
    dom.openSettingsBtn.addEventListener('click', openSettingsModal);
    dom.closeSettingsBtn.addEventListener('click', closeSettingsModal);
    dom.settingsModal.addEventListener('click', (e) => {
      if (e.target === dom.settingsModal) closeSettingsModal();
    });
    dom.settingsForm.addEventListener('submit', handleSettingsSubmit);
    dom.resetDefaultsBtn.addEventListener('click', handleResetDefaults);
    dom.testSoundBtn.addEventListener('click', () => playCompletionChime(true));

    // Timer Modes & Controls
    dom.modeTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const mode = tab.dataset.mode;
        if (mode && mode !== currentMode) {
          switchMode(mode);
        }
      });
    });

    dom.startPauseBtn.addEventListener('click', toggleStartPause);
    dom.resetBtn.addEventListener('click', resetTimer);
    dom.skipBtn.addEventListener('click', skipMode);
    dom.clearActiveTaskBtn.addEventListener('click', clearActiveTask);

    // Stats
    dom.resetStatsBtn.addEventListener('click', resetStats);

    // Tasks
    dom.addTaskForm.addEventListener('submit', (e) => {
      e.preventDefault();
      addTask(dom.taskInput.value, dom.taskEstInput.value);
      dom.taskInput.value = '';
      dom.taskEstInput.value = '1';
      dom.taskInput.focus();
    });

    dom.filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        currentFilter = btn.dataset.filter || 'all';
        dom.filterBtns.forEach((b) => b.classList.toggle('active', b === btn));
        renderTasks();
      });
    });

    dom.clearCompletedBtn.addEventListener('click', clearCompletedTasks);

    // Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      const isModalOpen = dom.settingsModal.classList.contains('open');
      if (e.key === 'Escape' && isModalOpen) {
        closeSettingsModal();
        return;
      }

      if (isModalOpen) return;

      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        toggleStartPause();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        resetTimer();
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        skipMode();
      }
    });
  }

  // --------------------------------------------------------------------------
  // Initialize
  // --------------------------------------------------------------------------
  function init() {
    initTheme();
    updateModeTabLabels();
    applyModeAccent(currentMode);
    renderTimerDisplay();
    renderControls();
    renderStats();
    renderActiveTaskBanner();
    renderTasks();
    bindEvents();
  }

  init();
})();
