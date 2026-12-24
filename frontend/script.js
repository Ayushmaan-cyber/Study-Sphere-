/* ==========================================================================
   StudySphere Main Application Controller (Vanilla JS, Zero External Dependencies)
   ========================================================================== */

(function () {
  'use strict';

  const Storage = window.StudySphereStorage;
  const AudioMod = window.StudySphereAudio;
  const Algo = window.StudySphereAlgorithms;
  const Charts = window.StudySphereCharts;

  const QUOTES = [
    { text: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
    { text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
    { text: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
    { text: 'Focus on being productive instead of busy.', author: 'Tim Ferriss' },
    { text: 'Discipline is choosing between what you want now and what you want most.', author: 'Abraham Lincoln' },
    { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
    { text: 'Learning is not attained by chance; it must be sought for with ardor.', author: 'Abigail Adams' },
    { text: 'Don’t watch the clock; do what it does. Keep going.', author: 'Sam Levenson' },
    { text: 'An investment in knowledge pays the best interest.', author: 'Benjamin Franklin' },
    { text: 'Consistency beats intensity when building mastery.', author: 'StudySphere' }
  ];

  // Central in-memory state synced with IndexedDB & LocalStorage
  const state = {
    currentPage: 'dashboard',
    prefs: Storage.getPrefs(),
    timer: Storage.getTimerState(),
    subjects: [],
    notes: [],
    timetable: [],
    sessions: [],
    quizResults: [],
    tasks: [],
    // UI sub-states
    timetableFilter: 'upcoming',
    notesView: 'active',
    activeNoteId: null,
    noteSaveTimeout: null,
    lastSummaryResult: null,
    currentQuiz: null,
    quizSubmitted: false,
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(),
    selectedDate: Storage.localDateStr(new Date()),
    taskFilter: 'pending',
    activeReminder: null
  };

  let timerIntervalId = null;
  let reminderIntervalId = null;
  let confirmResolver = null;

  // ========================================================================
  // Utility Helpers
  // ========================================================================
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayStr() {
    return Storage.localDateStr(new Date());
  }

  function formatDurationShort(totalSeconds) {
    const secs = Math.max(0, Math.floor(totalSeconds || 0));
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    if (hrs === 0 && mins === 0 && secs > 0) return `${secs}s`;
    if (hrs === 0) return `${mins}m`;
    return `${hrs}h ${mins}m`;
  }

  function formatHMS(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
    const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }

  function startOfWeekStr(refDate) {
    const d = new Date(refDate);
    const day = d.getDay(); // 0 = Sun
    d.setDate(d.getDate() - day);
    return Storage.localDateStr(d);
  }

  function startOfMonthStr(refDate) {
    const d = new Date(refDate.getFullYear(), refDate.getMonth(), 1);
    return Storage.localDateStr(d);
  }

  function getSubject(subjectId) {
    return state.subjects.find((s) => s.id === subjectId) || null;
  }

  function showToast(message, type = 'info') {
    const container = $('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3400);
  }

  function askConfirm(title, message, okLabel = 'Confirm') {
    return new Promise((resolve) => {
      confirmResolver = resolve;
      $('confirmModalTitle').textContent = title;
      $('confirmModalMessage').textContent = message;
      $('confirmOkBtn').textContent = okLabel;
      $('confirmModal').classList.remove('hidden');
    });
  }

  function closeConfirm(result) {
    $('confirmModal').classList.add('hidden');
    if (confirmResolver) {
      confirmResolver(result);
      confirmResolver = null;
    }
  }

  // ========================================================================
  // Theme & Navigation
  // ========================================================================
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    state.prefs = Storage.savePrefs({ theme: t });
    if ($('settingThemeSelect')) $('settingThemeSelect').value = t;
    renderChartsForCurrentPage();
  }

  function applySidebarCollapsed(collapsed) {
    const shell = $('appShell');
    if (collapsed) shell.classList.add('sidebar-collapsed');
    else shell.classList.remove('sidebar-collapsed');
    state.prefs = Storage.savePrefs({ sidebarCollapsed: !!collapsed });
    setTimeout(renderChartsForCurrentPage, 220);
  }

  function navigateTo(pageName) {
    const validPages = [
      'dashboard', 'timer', 'timetable', 'subjects',
      'notes', 'summarizer', 'quiz', 'progress', 'calendar', 'settings'
    ];
    const target = validPages.includes(pageName) ? pageName : 'dashboard';
    state.currentPage = target;

    document.querySelectorAll('.page-view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `page-${target}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.page === target);
    });

    const activeSection = $(`page-${target}`);
    if (activeSection) {
      $('topbarTitle').innerHTML = activeSection.dataset.title || 'StudySphere';
    }

    // Close mobile menu
    $('appShell').classList.remove('mobile-open');

    if (window.location.hash !== '#' + target) {
      history.replaceState(null, '', '#' + target);
    }

    if (target === 'dashboard') {
      pickRandomQuote();
      renderDashboard();
    } else if (target === 'timer') {
      renderTimerStats();
    } else if (target === 'timetable') {
      renderTimetable();
    } else if (target === 'subjects') {
      renderSubjects();
    } else if (target === 'notes') {
      renderNotesPage();
    } else if (target === 'summarizer') {
      populateNoteSelectors();
    } else if (target === 'quiz') {
      populateNoteSelectors();
      renderQuizHistory();
    } else if (target === 'progress') {
      renderProgressPage();
    } else if (target === 'calendar') {
      renderCalendarAndTasks();
    } else if (target === 'settings') {
      renderSettingsPage();
    }
  }

  function renderChartsForCurrentPage() {
    if (state.currentPage === 'dashboard') drawDashboardWeeklyChart();
    if (state.currentPage === 'progress') drawProgressCharts();
  }

  // ========================================================================
  // Subject Selectors Sync
  // ========================================================================
  function populateAllSubjectDropdowns() {
    const selects = [
      { id: 'timerSubjectSelect', includeAll: false, emptyLabel: 'Create a subject first...' },
      { id: 'manualSubject', includeAll: false, emptyLabel: 'Create a subject first...' },
      { id: 'sessionFilterSubject', includeAll: true, allLabel: 'All Subjects' },
      { id: 'schedSubject', includeAll: false, emptyLabel: 'Create a subject first...' },
      { id: 'notesSubjectFilter', includeAll: true, allLabel: 'All Subjects' },
      { id: 'noteSubjectSelect', includeAll: false, emptyLabel: 'Create a subject first...' },
      { id: 'summarySaveSubject', includeAll: false, emptyLabel: 'Create a subject first...' },
      { id: 'quizSubjectSelect', includeAll: false, emptyLabel: 'Create a subject first...' },
      { id: 'taskSubjectInput', includeAll: true, allLabel: 'General / No Subject' }
    ];

    selects.forEach((cfg) => {
      const el = $(cfg.id);
      if (!el) return;
      const prev = el.value;
      el.innerHTML = '';

      if (cfg.includeAll) {
        const opt = document.createElement('option');
        opt.value = 'all';
        opt.textContent = cfg.allLabel;
        el.appendChild(opt);
      } else if (state.subjects.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = cfg.emptyLabel;
        el.appendChild(opt);
      }

      state.subjects.forEach((sub) => {
        const opt = document.createElement('option');
        opt.value = sub.id;
        opt.textContent = sub.name;
        el.appendChild(opt);
      });

      if (prev && Array.from(el.options).some((o) => o.value === prev)) {
        el.value = prev;
      } else if (cfg.id === 'timerSubjectSelect' && state.timer.subjectId) {
        el.value = state.timer.subjectId;
      }
    });
  }

  function populateNoteSelectors() {
    const activeNotes = state.notes.filter((n) => !n.deleted);
    const sumSel = $('summarizerLoadNote');
    const quizSel = $('quizSavedNoteSelect');

    if (sumSel) {
      const prev = sumSel.value;
      sumSel.innerHTML = '<option value="">Load from saved note...</option>';
      activeNotes.forEach((n) => {
        const sub = getSubject(n.subjectId);
        const opt = document.createElement('option');
        opt.value = n.id;
        opt.textContent = `${n.title || 'Untitled'} (${sub ? sub.name : 'No Subject'})`;
        sumSel.appendChild(opt);
      });
      if (prev) sumSel.value = prev;
    }

    if (quizSel) {
      const prev = quizSel.value;
      const subjFilter = $('quizSubjectSelect').value;
      quizSel.innerHTML = '<option value="">-- Paste custom study material below --</option>';
      activeNotes
        .filter((n) => !subjFilter || n.subjectId === subjFilter)
        .forEach((n) => {
          const opt = document.createElement('option');
          opt.value = n.id;
          opt.textContent = `${n.title || 'Untitled'}${n.topic ? ' — ' + n.topic : ''}`;
          quizSel.appendChild(opt);
        });
      if (prev) quizSel.value = prev;
    }
  }

  // ========================================================================
  // 1. DASHBOARD
  // ========================================================================
  function pickRandomQuote() {
    const q = QUOTES[Math.floor(Math.random() * QUOTES.length)];
    $('dashboardQuoteText').textContent = `"${q.text}"`;
    $('dashboardQuoteAuthor').textContent = `— ${q.author}`;
  }

  function computeStudyTotals() {
    const now = new Date();
    const today = todayStr();
    const weekStart = startOfWeekStr(now);
    const monthStart = startOfMonthStr(now);

    let todaySec = 0;
    let weekSec = 0;
    let monthSec = 0;
    const bySubject = Object.create(null);

    state.sessions.forEach((s) => {
      const dur = Number(s.durationSeconds) || 0;
      if (s.date === today) todaySec += dur;
      if (s.date >= weekStart && s.date <= today) weekSec += dur;
      if (s.date >= monthStart && s.date <= today) monthSec += dur;
      bySubject[s.subjectId] = (bySubject[s.subjectId] || 0) + dur;
    });

    return { todaySec, weekSec, monthSec, bySubject };
  }

  function computeStudyStreak() {
    const studiedDates = new Set(
      state.sessions
        .filter((session) => Number(session.durationSeconds) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(session.date || ''))
        .map((session) => session.date)
    );
    const cursor = new Date();
    if (!studiedDates.has(Storage.localDateStr(cursor))) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (studiedDates.has(Storage.localDateStr(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function renderDashboard() {
    const totals = computeStudyTotals();
    const pendingTasks = state.tasks.filter((t) => !t.completed).length;

    $('dashTodayHours').textContent = formatDurationShort(totals.todaySec);
    $('dashWeekHours').textContent = formatDurationShort(totals.weekSec);
    $('dashMonthHours').textContent = formatDurationShort(totals.monthSec);
    $('dashCompletedSessions').textContent = String(state.sessions.length);
    $('dashPendingTasks').textContent = String(pendingTasks);
    const streak = computeStudyStreak();
    $('dashStudyStreak').textContent = `${streak} ${streak === 1 ? 'day' : 'days'}`;

    const goalHours = Number(state.prefs.dailyGoalHours) || 3;
    const goalSec = goalHours * 3600;
    const pct = Math.min(100, Math.round((totals.todaySec / goalSec) * 100));
    $('dashGoalSubtitle').textContent = `${formatDurationShort(totals.todaySec)} of ${goalHours}h daily target completed`;
    $('dashGoalPercent').textContent = `${pct}%`;
    $('dashGoalBar').style.width = `${pct}%`;

    const weeklyGoalHours = Number(state.prefs.weeklyGoalHours) || 20;
    const weeklyPct = Math.min(100, Math.round((totals.weekSec / (weeklyGoalHours * 3600)) * 100));
    $('dashWeekGoalSubtitle').textContent = `${formatDurationShort(totals.weekSec)} of ${weeklyGoalHours}h weekly target completed`;
    $('dashWeekGoalPercent').textContent = `${weeklyPct}%`;
    $('dashWeekGoalBar').style.width = `${weeklyPct}%`;

    // Today's schedule
    const today = todayStr();
    const todaysSchedules = getSchedulesForDate(today);
    const schedBox = $('dashTodayScheduleList');
    if (!todaysSchedules.length) {
      schedBox.innerHTML = '<div class="empty-state"><p>No study sessions scheduled for today.</p></div>';
    } else {
      schedBox.innerHTML = todaysSchedules
        .map((item) => {
          const sub = getSubject(item.subjectId);
          const done = isScheduleCompletedOnDate(item, today);
          const overdue = !done && isScheduleOverdue(item, today);
          return `
            <div class="list-item ${done ? 'completed' : overdue ? 'overdue' : ''}">
              <div class="list-item-main">
                <div class="list-item-title">
                  <span class="subject-dot" style="background:${escapeHtml(sub ? sub.color : '#2563eb')}"></span>
                  <span>${escapeHtml(item.topic)}</span>
                </div>
                <div class="muted">${escapeHtml(sub ? sub.name : 'Subject')} • ${escapeHtml(item.startTime)} – ${escapeHtml(item.endTime)}</div>
              </div>
              <span class="badge ${done ? 'badge-success' : overdue ? 'badge-error' : 'badge-primary'}">
                ${done ? 'Completed' : overdue ? 'Overdue' : 'Scheduled'}
              </span>
            </div>`;
        })
        .join('');
    }

    // Subject progress summary
    const subBox = $('dashSubjectProgressList');
    if (!state.subjects.length) {
      subBox.innerHTML = '<div class="empty-state"><p>Add subjects in <strong>My Subjects</strong> to track progress.</p></div>';
    } else {
      subBox.innerHTML = state.subjects
        .slice(0, 5)
        .map((sub) => {
          const loggedSec = totals.bySubject[sub.id] || 0;
          const loggedHrs = loggedSec / 3600;
          const goal = Number(sub.goalHours) || 10;
          const p = Math.min(100, Math.round((loggedHrs / goal) * 100));
          return `
            <div>
              <div class="card-header" style="margin-bottom:0.3rem;">
                <span class="list-item-title">
                  <span class="subject-dot" style="background:${escapeHtml(sub.color)}"></span>
                  ${escapeHtml(sub.name)}
                </span>
                <span class="muted">${loggedHrs.toFixed(1)}h / ${goal}h (${p}%)</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${p}%; background:${escapeHtml(sub.color)};"></div>
              </div>
            </div>`;
        })
        .join('');
    }

    // Recent notes & activities
    const actBox = $('dashRecentActivityList');
    const activities = [];
    state.notes
      .filter((n) => !n.deleted)
      .forEach((n) => {
        const sub = getSubject(n.subjectId);
        activities.push({
          ts: n.updatedAt || n.createdAt || 0,
          label: `Note: ${n.title || 'Untitled'}`,
          meta: sub ? sub.name : 'Notes',
          badge: 'Note',
          color: sub ? sub.color : '#7c3aed'
        });
      });
    state.sessions.forEach((s) => {
      const sub = getSubject(s.subjectId);
      activities.push({
        ts: s.createdAt || 0,
        label: `Studied ${sub ? sub.name : 'Subject'} (${formatDurationShort(s.durationSeconds)})`,
        meta: s.topic || s.date,
        badge: 'Session',
        color: sub ? sub.color : '#2563eb'
      });
    });
    state.quizResults.forEach((q) => {
      const sub = getSubject(q.subjectId);
      activities.push({
        ts: q.createdAt || 0,
        label: `Quiz: ${q.topic || 'Practice'} (${q.percentage}%)`,
        meta: sub ? sub.name : 'Quiz',
        badge: 'Quiz',
        color: '#10b981'
      });
    });

    activities.sort((a, b) => b.ts - a.ts);
    const topActs = activities.slice(0, 5);
    if (!topActs.length) {
      actBox.innerHTML = '<div class="empty-state"><p>Your recent notes, study sessions, and quizzes will appear here.</p></div>';
    } else {
      actBox.innerHTML = topActs
        .map(
          (a) => `
          <div class="list-item">
            <div class="list-item-main">
              <div class="list-item-title">
                <span class="subject-dot" style="background:${escapeHtml(a.color)}"></span>
                <span>${escapeHtml(a.label)}</span>
              </div>
              <div class="muted">${escapeHtml(a.meta)}</div>
            </div>
            <span class="badge">${escapeHtml(a.badge)}</span>
          </div>`
        )
        .join('');
    }

    drawDashboardWeeklyChart();
  }

  function drawDashboardWeeklyChart() {
    const canvas = $('dashWeeklyChart');
    if (!canvas) return;
    const labels = [];
    const values = [];
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const dStr = Storage.localDateStr(d);
      const dayLabel = d.toLocaleDateString(undefined, { weekday: 'short' });
      const totalSec = state.sessions
        .filter((s) => s.date === dStr)
        .reduce((acc, s) => acc + (Number(s.durationSeconds) || 0), 0);
      labels.push(dayLabel);
      values.push(Number((totalSec / 3600).toFixed(2)));
    }

    Charts.drawBarChart(canvas, labels, values, { unit: 'h' });
  }

  // ========================================================================
  // 2. STUDY HOUR TRACKER (Timestamp-based persistent timer)
  // ========================================================================
  function getCurrentElapsedMs() {
    const t = state.timer;
    if (t.status === 'running' && t.startTimestamp) {
      return (t.accumulatedMs || 0) + Math.max(0, Date.now() - t.startTimestamp);
    }
    return t.accumulatedMs || 0;
  }

  function updateTimerUI() {
    const elapsed = getCurrentElapsedMs();
    const formatted = formatHMS(elapsed);
    $('timerDisplay').textContent = formatted;
    $('miniTimerText').textContent = formatted;

    const t = state.timer;
    const isRunning = t.status === 'running';
    const isPaused = t.status === 'paused';
    const isIdle = t.status === 'idle';

    $('timerStartBtn').classList.toggle('hidden', !isIdle);
    $('timerPauseBtn').classList.toggle('hidden', !isRunning);
    $('timerResumeBtn').classList.toggle('hidden', !isPaused);
    $('timerFinishBtn').classList.toggle('hidden', isIdle);

    $('timerSubjectSelect').disabled = !isIdle;
    $('miniTimerPill').classList.toggle('hidden', isIdle);
    $('navTimerBadge').classList.toggle('hidden', !isRunning);

    const badge = $('timerStatusBadge');
    if (isRunning) {
      badge.textContent = 'Running';
      badge.className = 'badge badge-success';
    } else if (isPaused) {
      badge.textContent = 'Paused';
      badge.className = 'badge badge-warning';
    } else {
      badge.textContent = 'Ready';
      badge.className = 'badge';
    }

    const sub = getSubject(t.subjectId || $('timerSubjectSelect').value);
    if (isIdle) {
      $('timerSubLabel').textContent = sub ? `Ready: ${sub.name}` : 'Select a subject & press Start';
    } else {
      $('timerSubLabel').textContent = `${sub ? sub.name : 'Study'}${t.topic ? ' — ' + t.topic : ''}`;
    }
  }

  function ensureTimerTicker() {
    if (timerIntervalId) clearInterval(timerIntervalId);
    if (state.timer.status === 'running') {
      timerIntervalId = setInterval(updateTimerUI, 250);
    }
    updateTimerUI();
  }

  function startTimer() {
    const subjectId = $('timerSubjectSelect').value;
    if (!subjectId) {
      showToast('Please select or create a subject before starting the timer.', 'warning');
      return;
    }
    const topic = $('timerTopicInput').value.trim();
    state.timer = Storage.saveTimerState({
      status: 'running',
      subjectId,
      topic,
      startTimestamp: Date.now(),
      accumulatedMs: 0
    });
    ensureTimerTicker();
    showToast('Study timer started!', 'success');
  }

  function pauseTimer() {
    if (state.timer.status !== 'running') return;
    const elapsed = getCurrentElapsedMs();
    state.timer = Storage.saveTimerState({
      ...state.timer,
      status: 'paused',
      startTimestamp: null,
      accumulatedMs: elapsed
    });
    ensureTimerTicker();
  }

  function resumeTimer() {
    if (state.timer.status !== 'paused') return;
    state.timer = Storage.saveTimerState({
      ...state.timer,
      status: 'running',
      startTimestamp: Date.now()
    });
    ensureTimerTicker();
  }

  async function finishAndSaveTimer() {
    const elapsedMs = getCurrentElapsedMs();
    const durationSeconds = Math.floor(elapsedMs / 1000);
    if (durationSeconds < 10) {
      const confirmShort = await askConfirm(
        'Short Session',
        'Less than 10 seconds have elapsed. Save this session anyway?',
        'Save Session'
      );
      if (!confirmShort) return;
    }

    const now = new Date();
    const startDate = new Date(now.getTime() - elapsedMs);
    const startTimeStr =
      String(startDate.getHours()).padStart(2, '0') + ':' + String(startDate.getMinutes()).padStart(2, '0');

    const session = {
      id: Storage.uid('sess'),
      subjectId: state.timer.subjectId || $('timerSubjectSelect').value,
      topic: state.timer.topic || $('timerTopicInput').value.trim() || 'Focused Study',
      date: Storage.localDateStr(now),
      startTime: startTimeStr,
      durationSeconds: Math.max(1, durationSeconds),
      createdAt: Date.now()
    };

    await Storage.putItem('sessions', session);
    state.sessions.push(session);

    state.timer = Storage.saveTimerState({
      status: 'idle',
      subjectId: session.subjectId,
      topic: '',
      startTimestamp: null,
      accumulatedMs: 0
    });
    $('timerTopicInput').value = '';
    ensureTimerTicker();
    renderTimerStats();

    if (state.prefs.soundEnabled) AudioMod.playChime('success');
    showToast(`Saved ${formatDurationShort(session.durationSeconds)} study session!`, 'success');
  }

  async function resetTimer() {
    const elapsed = getCurrentElapsedMs();
    if (state.timer.status !== 'idle' && elapsed > 5000) {
      const ok = await askConfirm(
        'Reset Timer?',
        'Resetting will discard the current unsaved timer session. Continue?',
        'Discard & Reset'
      );
      if (!ok) return;
    }
    state.timer = Storage.saveTimerState({
      status: 'idle',
      subjectId: $('timerSubjectSelect').value || '',
      topic: '',
      startTimestamp: null,
      accumulatedMs: 0
    });
    ensureTimerTicker();
  }

  function renderTimerStats() {
    const totals = computeStudyTotals();
    $('timerStatDay').textContent = formatDurationShort(totals.todaySec);
    $('timerStatWeek').textContent = formatDurationShort(totals.weekSec);
    $('timerStatMonth').textContent = formatDurationShort(totals.monthSec);

    const goalHours = Number(state.prefs.dailyGoalHours) || 3;
    $('timerDailyTargetInput').value = goalHours;
    const pct = Math.min(100, Math.round((totals.todaySec / (goalHours * 3600)) * 100));
    $('timerTargetLabel').textContent = `${formatDurationShort(totals.todaySec)} / ${goalHours}h`;
    $('timerTargetBar').style.width = `${pct}%`;

    // Subject totals
    const subTotalsEl = $('timerSubjectTotals');
    if (!state.subjects.length) {
      subTotalsEl.innerHTML = '<div class="empty-state"><p>No subjects created yet.</p></div>';
    } else {
      subTotalsEl.innerHTML = state.subjects
        .map((sub) => {
          const sec = totals.bySubject[sub.id] || 0;
          return `
            <div class="list-item">
              <div class="list-item-title">
                <span class="subject-dot" style="background:${escapeHtml(sub.color)}"></span>
                <span>${escapeHtml(sub.name)}</span>
              </div>
              <strong>${formatDurationShort(sec)}</strong>
            </div>`;
        })
        .join('');
    }

    // Study history table
    const filterSub = $('sessionFilterSubject').value || 'all';
    const filtered = state.sessions
      .filter((s) => filterSub === 'all' || s.subjectId === filterSub)
      .slice()
      .sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime) || b.createdAt - a.createdAt);

    const histEl = $('sessionHistoryList');
    if (!filtered.length) {
      histEl.innerHTML = '<div class="empty-state"><p>No study sessions recorded yet. Start the timer or add a session manually.</p></div>';
      return;
    }

    histEl.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Time</th>
            <th>Subject</th>
            <th>Topic</th>
            <th>Duration</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((s) => {
              const sub = getSubject(s.subjectId);
              return `
                <tr>
                  <td>${escapeHtml(s.date)}</td>
                  <td>${escapeHtml(s.startTime || '—')}</td>
                  <td>
                    <span class="subject-dot" style="background:${escapeHtml(sub ? sub.color : '#2563eb')}"></span>
                    ${escapeHtml(sub ? sub.name : 'Deleted Subject')}
                  </td>
                  <td>${escapeHtml(s.topic || '—')}</td>
                  <td><strong>${formatDurationShort(s.durationSeconds)}</strong></td>
                  <td>
                    <button type="button" class="btn btn-sm btn-ghost delete-session-btn" data-id="${escapeHtml(s.id)}">Delete</button>
                  </td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>`;

    histEl.querySelectorAll('.delete-session-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await askConfirm('Delete Session', 'Remove this study session from history?', 'Delete');
        if (!ok) return;
        await Storage.deleteItem('sessions', btn.dataset.id);
        state.sessions = state.sessions.filter((x) => x.id !== btn.dataset.id);
        renderTimerStats();
        showToast('Session deleted.', 'info');
      });
    });
  }

  // ========================================================================
  // 3. TIMETABLE & REMINDERS
  // ========================================================================
  function getSchedulesForDate(dateStr) {
    const targetDate = new Date(dateStr + 'T00:00:00');
    const targetDow = targetDate.getDay();

    return state.timetable
      .filter((item) => {
        if (item.date === dateStr) return true;
        if (item.date > dateStr) return false;
        if (item.repeat === 'daily') return true;
        if (item.repeat === 'weekly') {
          const baseDow = new Date(item.date + 'T00:00:00').getDay();
          return baseDow === targetDow;
        }
        return false;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  function isScheduleCompletedOnDate(item, dateStr) {
    if (item.repeat === 'none') return !!item.completed;
    return Array.isArray(item.completedDates) && item.completedDates.includes(dateStr);
  }

  function isScheduleOverdue(item, dateStr) {
    if (isScheduleCompletedOnDate(item, dateStr)) return false;
    const now = new Date();
    const endDt = new Date(`${dateStr}T${item.endTime}:00`);
    return endDt.getTime() < now.getTime();
  }

  function getNextOccurrenceDate(item) {
    const today = todayStr();
    if (item.repeat === 'none') return item.date;
    if (item.date >= today) return item.date;
    if (item.repeat === 'daily') return today;
    if (item.repeat === 'weekly') {
      const baseDow = new Date(item.date + 'T00:00:00').getDay();
      const now = new Date();
      const diff = (baseDow - now.getDay() + 7) % 7;
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
      return Storage.localDateStr(next);
    }
    return item.date;
  }

  function renderTimetable() {
    const listEl = $('timetableList');
    const filter = state.timetableFilter;
    const today = todayStr();

    const mapped = state.timetable.map((item) => {
      const occDate = getNextOccurrenceDate(item);
      const completed = isScheduleCompletedOnDate(item, occDate);
      const overdue = isScheduleOverdue(item, occDate);
      return { item, occDate, completed, overdue };
    });

    const filtered = mapped
      .filter((entry) => {
        if (filter === 'upcoming') return !entry.completed && !entry.overdue;
        if (filter === 'overdue') return entry.overdue;
        if (filter === 'completed') return entry.completed;
        return true;
      })
      .sort((a, b) => (a.occDate + a.item.startTime).localeCompare(b.occDate + b.item.startTime));

    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-state"><p>No ${escapeHtml(filter)} study schedules found.</p></div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map(({ item, occDate, completed, overdue }) => {
        const sub = getSubject(item.subjectId);
        const repeatTag = item.repeat !== 'none' ? `<span class="badge badge-purple">${escapeHtml(item.repeat)}</span>` : '';
        const remTag =
          Number(item.reminderMinutes) > 0
            ? `<span class="badge">${escapeHtml(item.reminderMinutes)}m alert</span>`
            : '';
        return `
          <div class="list-item ${completed ? 'completed' : overdue ? 'overdue' : ''}">
            <div class="list-item-main">
              <div class="list-item-title">
                <span class="subject-dot" style="background:${escapeHtml(sub ? sub.color : '#2563eb')}"></span>
                <span>${escapeHtml(item.topic)}</span>
                ${repeatTag}
                ${remTag}
                ${overdue ? '<span class="badge badge-error">Overdue</span>' : ''}
                ${completed ? '<span class="badge badge-success">Completed</span>' : ''}
              </div>
              <div class="muted">
                ${escapeHtml(sub ? sub.name : 'Subject')} • ${escapeHtml(occDate === today ? 'Today (' + occDate + ')' : occDate)} • ${escapeHtml(item.startTime)} – ${escapeHtml(item.endTime)}
              </div>
            </div>
            <div class="btn-group">
              <button type="button" class="btn btn-sm ${completed ? 'btn-outline' : 'btn-success'} tt-complete-btn" data-id="${escapeHtml(item.id)}" data-date="${escapeHtml(occDate)}">
                ${completed ? 'Undo' : 'Complete'}
              </button>
              <button type="button" class="btn btn-sm btn-outline tt-edit-btn" data-id="${escapeHtml(item.id)}">Edit</button>
              <button type="button" class="btn btn-sm btn-ghost tt-delete-btn" data-id="${escapeHtml(item.id)}">Delete</button>
            </div>
          </div>`;
      })
      .join('');

    listEl.querySelectorAll('.tt-complete-btn').forEach((btn) => {
      btn.addEventListener('click', () => toggleScheduleComplete(btn.dataset.id, btn.dataset.date));
    });
    listEl.querySelectorAll('.tt-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadScheduleForEdit(btn.dataset.id));
    });
    listEl.querySelectorAll('.tt-delete-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await askConfirm('Delete Schedule', 'Are you sure you want to remove this study schedule?', 'Delete');
        if (!ok) return;
        await Storage.deleteItem('timetable', btn.dataset.id);
        state.timetable = state.timetable.filter((t) => t.id !== btn.dataset.id);
        renderTimetable();
        showToast('Schedule deleted.', 'info');
      });
    });
  }

  async function toggleScheduleComplete(id, dateStr) {
    const item = state.timetable.find((t) => t.id === id);
    if (!item) return;
    if (item.repeat === 'none') {
      item.completed = !item.completed;
    } else {
      item.completedDates = Array.isArray(item.completedDates) ? item.completedDates : [];
      const idx = item.completedDates.indexOf(dateStr);
      if (idx >= 0) item.completedDates.splice(idx, 1);
      else item.completedDates.push(dateStr);
    }
    await Storage.putItem('timetable', item);
    renderTimetable();
    if (state.currentPage === 'dashboard') renderDashboard();
  }

  function loadScheduleForEdit(id) {
    const item = state.timetable.find((t) => t.id === id);
    if (!item) return;
    $('scheduleEditId').value = item.id;
    $('schedSubject').value = item.subjectId;
    $('schedTopic').value = item.topic;
    $('schedDate').value = item.date;
    $('schedStart').value = item.startTime;
    $('schedEnd').value = item.endTime;
    $('schedRepeat').value = item.repeat || 'none';
    $('schedReminder').value = String(item.reminderMinutes ?? 10);
    $('scheduleFormTitle').textContent = 'Edit Study Schedule';
    $('scheduleSubmitBtn').textContent = 'Update Schedule';
    $('cancelScheduleEditBtn').classList.remove('hidden');
  }

  function resetScheduleForm() {
    $('scheduleEditId').value = '';
    $('scheduleForm').reset();
    $('schedDate').value = todayStr();
    $('schedReminder').value = String(state.prefs.defaultReminderMinutes || 10);
    $('scheduleFormTitle').textContent = 'Add Study Schedule';
    $('scheduleSubmitBtn').textContent = 'Save Schedule';
    $('cancelScheduleEditBtn').classList.add('hidden');
  }

  // Reminder Checker Engine
  function checkReminders() {
    const nowMs = Date.now();
    const today = todayStr();
    const todays = getSchedulesForDate(today);

    for (const item of todays) {
      if (isScheduleCompletedOnDate(item, today)) continue;
      const leadMin = Number(item.reminderMinutes) || 0;
      if (leadMin <= 0) continue;

      const startMs = new Date(`${today}T${item.startTime}:00`).getTime();
      const triggerMs = startMs - leadMin * 60000;

      // Check snooze first
      if (item.snoozedUntil && nowMs >= item.snoozedUntil && nowMs <= startMs + 30 * 60000) {
        item.snoozedUntil = null;
        Storage.putItem('timetable', item);
        fireReminder(item, today, true);
        return;
      }

      const key = `${today}_${leadMin}`;
      item.notifiedKeys = item.notifiedKeys || {};
      if (!item.notifiedKeys[key] && nowMs >= triggerMs && nowMs <= startMs + 5 * 60000) {
        item.notifiedKeys[key] = true;
        Storage.putItem('timetable', item);
        fireReminder(item, today, false);
        return;
      }
    }
  }

  function fireReminder(item, dateStr, isSnooze) {
    const sub = getSubject(item.subjectId);
    const title = isSnooze ? `Snoozed Reminder: ${sub ? sub.name : 'Study'}` : `Upcoming Study: ${sub ? sub.name : 'Study'}`;
    const body = `${item.topic} starts at ${item.startTime} (${item.startTime} – ${item.endTime})`;

    state.activeReminder = { id: item.id, dateStr };
    $('reminderBannerTitle').textContent = title;
    $('reminderBannerBody').textContent = body;
    $('activeReminderBanner').classList.remove('hidden');

    if (state.prefs.soundEnabled) AudioMod.playChime('alert');
    AudioMod.showBrowserNotification(title, body);
  }

  // ========================================================================
  // 4. MY SUBJECTS
  // ========================================================================
  function renderSubjects() {
    $('subjectCountBadge').textContent = `${state.subjects.length} Subject${state.subjects.length === 1 ? '' : 's'}`;
    const grid = $('subjectsGrid');

    if (!state.subjects.length) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><p>No subjects yet. Create your first subject to organize notes, sessions, and quizzes.</p></div>';
      return;
    }

    grid.innerHTML = state.subjects
      .map((sub) => {
        const noteCount = state.notes.filter((n) => !n.deleted && n.subjectId === sub.id).length;
        const topicCount = Array.isArray(sub.topics) ? sub.topics.length : 0;
        const doneTopics = Array.isArray(sub.topics) ? sub.topics.filter((t) => t.completed).length : 0;
        return `
          <div class="subject-card" style="border-top-color:${escapeHtml(sub.color)}">
            <div class="subject-card-head">
              <h4>${escapeHtml(sub.name)}</h4>
              <span class="badge">${Number(sub.goalHours) || 10}h goal</span>
            </div>
            <div class="muted">${noteCount} notes • ${doneTopics}/${topicCount} syllabus topics</div>
            <div class="btn-group" style="margin-top:0.35rem;">
              <button type="button" class="btn btn-sm btn-outline subj-edit-btn" data-id="${escapeHtml(sub.id)}">Edit</button>
              <button type="button" class="btn btn-sm btn-ghost subj-del-btn" data-id="${escapeHtml(sub.id)}">Delete</button>
            </div>
          </div>`;
      })
      .join('');

    grid.querySelectorAll('.subj-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadSubjectForEdit(btn.dataset.id));
    });
    grid.querySelectorAll('.subj-del-btn').forEach((btn) => {
      btn.addEventListener('click', () => deleteSubject(btn.dataset.id));
    });
  }

  function loadSubjectForEdit(id) {
    const sub = getSubject(id);
    if (!sub) return;
    $('subjectEditId').value = sub.id;
    $('subjectNameInput').value = sub.name;
    $('subjectColorInput').value = sub.color || '#2563eb';
    $('subjectGoalInput').value = sub.goalHours || 20;
    $('subjectTopicsInput').value = (sub.topics || []).map((t) => t.title).join(', ');
    $('subjectFormTitle').textContent = 'Edit Subject';
    $('subjectSubmitBtn').textContent = 'Update Subject';
    $('cancelSubjectEditBtn').classList.remove('hidden');
  }

  function resetSubjectForm() {
    $('subjectEditId').value = '';
    $('subjectForm').reset();
    $('subjectColorInput').value = '#2563eb';
    $('subjectGoalInput').value = '20';
    $('subjectFormTitle').textContent = 'Create New Subject';
    $('subjectSubmitBtn').textContent = 'Add Subject';
    $('cancelSubjectEditBtn').classList.add('hidden');
  }

  async function deleteSubject(id) {
    const sub = getSubject(id);
    if (!sub) return;
    const ok = await askConfirm(
      `Delete "${sub.name}"?`,
      'Deleting this subject will keep historical logs intact, though notes linked to it will need reassignment if edited.',
      'Delete Subject'
    );
    if (!ok) return;
    await Storage.deleteItem('subjects', id);
    state.subjects = state.subjects.filter((s) => s.id !== id);
    populateAllSubjectDropdowns();
    renderSubjects();
    showToast(`Subject "${sub.name}" deleted.`, 'info');
  }

  // ========================================================================
  // 5. NOTES MANAGER
  // ========================================================================
  function renderNotesPage() {
    const search = ($('notesSearchInput').value || '').trim().toLowerCase();
    const subjectFilter = $('notesSubjectFilter').value || 'all';
    const view = state.notesView;

    $('emptyTrashBtn').classList.toggle('hidden', view !== 'trash');
    $('notesListHeading').textContent =
      view === 'trash' ? 'Recently Deleted' : view === 'pinned' ? 'Pinned Notes' : view === 'favorites' ? 'Favorite Notes' : 'Notes';

    let list = state.notes.filter((n) => {
      if (view === 'trash') return !!n.deleted;
      if (n.deleted) return false;
      if (view === 'pinned' && !n.pinned) return false;
      if (view === 'favorites' && !n.favorite) return false;
      return true;
    });

    if (subjectFilter !== 'all') {
      list = list.filter((n) => n.subjectId === subjectFilter);
    }

    if (search) {
      list = list.filter(
        (n) =>
          (n.title || '').toLowerCase().includes(search) ||
          (n.topic || '').toLowerCase().includes(search) ||
          (n.content || '').toLowerCase().includes(search)
      );
    }

    list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));

    const container = $('notesListContainer');
    if (!list.length) {
      container.innerHTML = `<div class="empty-state"><p>${view === 'trash' ? 'Trash is empty.' : 'No notes match your filter. Click + New Note to create one.'}</p></div>`;
    } else {
      container.innerHTML = list
        .map((n) => {
          const sub = getSubject(n.subjectId);
          const activeClass = n.id === state.activeNoteId ? 'active' : '';
          return `
            <div class="note-list-item ${activeClass}" data-id="${escapeHtml(n.id)}">
              <div class="note-list-item-head">
                <strong style="font-size:0.92rem;">${escapeHtml(n.title || 'Untitled Note')}</strong>
                <span>${n.pinned ? '📌 ' : ''}${n.favorite ? '⭐' : ''}</span>
              </div>
              <div class="muted" style="font-size:0.76rem; margin-bottom:0.25rem;">
                <span class="subject-dot" style="background:${escapeHtml(sub ? sub.color : '#64748b')}"></span>
                ${escapeHtml(sub ? sub.name : 'No Subject')}${n.topic ? ' • ' + escapeHtml(n.topic) : ''}
              </div>
              <div class="note-list-snippet">${escapeHtml(n.content || 'Empty note...')}</div>
              ${
                view === 'trash'
                  ? `<div class="btn-group" style="margin-top:0.45rem;">
                      <button type="button" class="btn btn-sm btn-success note-restore-btn" data-id="${escapeHtml(n.id)}">Restore</button>
                      <button type="button" class="btn btn-sm btn-danger note-perm-del-btn" data-id="${escapeHtml(n.id)}">Delete Forever</button>
                    </div>`
                  : ''
              }
            </div>`;
        })
        .join('');

      container.querySelectorAll('.note-list-item').forEach((el) => {
        el.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          openNoteInEditor(el.dataset.id);
        });
      });
      container.querySelectorAll('.note-restore-btn').forEach((btn) => {
        btn.addEventListener('click', () => restoreNote(btn.dataset.id));
      });
      container.querySelectorAll('.note-perm-del-btn').forEach((btn) => {
        btn.addEventListener('click', () => permanentlyDeleteNote(btn.dataset.id));
      });
    }

    syncActiveNoteEditor();
  }

  function openNoteInEditor(id) {
    state.activeNoteId = id;
    renderNotesPage();
  }

  function syncActiveNoteEditor() {
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    const form = $('noteEditorForm');
    const empty = $('noteEditorEmpty');

    if (!note || note.deleted) {
      form.classList.add('hidden');
      empty.classList.remove('hidden');
      return;
    }

    empty.classList.add('hidden');
    form.classList.remove('hidden');

    if (state.subjects.some((s) => s.id === note.subjectId)) {
      if (document.activeElement !== $('noteSubjectSelect')) $('noteSubjectSelect').value = note.subjectId;
    }
    if (document.activeElement !== $('noteTopicInput')) $('noteTopicInput').value = note.topic || '';
    if (document.activeElement !== $('noteTitleInput')) $('noteTitleInput').value = note.title || '';
    if (document.activeElement !== $('noteContentInput')) $('noteContentInput').value = note.content || '';
    $('notePinBtn').classList.toggle('active', !!note.pinned);
    $('noteFavBtn').classList.toggle('active', !!note.favorite);
    updateNoteWordCount(note.content || '');
  }

  function updateNoteWordCount(text) {
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    $('noteWordCount').textContent = `${words} word${words === 1 ? '' : 's'}`;
  }

  async function createNewNote() {
    if (!state.subjects.length) {
      showToast('Please create a subject first before adding a note.', 'warning');
      $('quickSubjectModal').classList.remove('hidden');
      return;
    }
    const filterSub = $('notesSubjectFilter').value;
    const defaultSub = filterSub && filterSub !== 'all' ? filterSub : state.subjects[0].id;
    const note = {
      id: Storage.uid('note'),
      subjectId: defaultSub,
      title: 'Untitled Note',
      topic: '',
      content: '',
      pinned: false,
      favorite: false,
      deleted: false,
      deletedAt: null,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await Storage.putItem('notes', note);
    state.notes.push(note);
    state.notesView = 'active';
    document.querySelectorAll('#notesViewTabs .pill-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === 'active');
    });
    state.activeNoteId = note.id;
    renderNotesPage();
    $('noteTitleInput').focus();
    $('noteTitleInput').select();
  }

  function scheduleNoteAutoSave() {
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note) return;
    $('noteSaveStatus').textContent = 'Saving...';
    updateNoteWordCount($('noteContentInput').value);

    if (state.noteSaveTimeout) clearTimeout(state.noteSaveTimeout);
    state.noteSaveTimeout = setTimeout(async () => {
      note.subjectId = $('noteSubjectSelect').value || note.subjectId;
      note.topic = $('noteTopicInput').value.trim();
      note.title = $('noteTitleInput').value.trim() || 'Untitled Note';
      note.content = $('noteContentInput').value;
      note.updatedAt = Date.now();
      await Storage.putItem('notes', note);
      $('noteSaveStatus').textContent = 'Saved automatically';
      renderNotesPage();
    }, 350);
  }

  async function restoreNote(id) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    note.deleted = false;
    note.deletedAt = null;
    note.updatedAt = Date.now();
    await Storage.putItem('notes', note);
    renderNotesPage();
    showToast('Note restored!', 'success');
  }

  async function permanentlyDeleteNote(id) {
    const ok = await askConfirm('Delete Permanently', 'This note cannot be recovered once deleted forever.', 'Delete Forever');
    if (!ok) return;
    await Storage.deleteItem('notes', id);
    state.notes = state.notes.filter((n) => n.id !== id);
    if (state.activeNoteId === id) state.activeNoteId = null;
    renderNotesPage();
    showToast('Note permanently removed.', 'info');
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ========================================================================
  // 6. TOPIC SUMMARIZER
  // ========================================================================
  function runSummarizer() {
    const text = $('summarizerInput').value.trim();
    const level = $('summarizerLevel').value;
    if (!text) {
      showToast('Please paste or type study material to summarize.', 'warning');
      return;
    }

    const res = Algo.summarizeText(text, level);
    if (!res.ok) {
      state.lastSummaryResult = null;
      $('summaryStatsRow').classList.add('hidden');
      $('summaryKeywordsBox').classList.add('hidden');
      $('copySummaryBtn').disabled = true;
      $('saveSummaryBtn').disabled = true;
      $('summaryOutputBox').innerHTML = `<div class="empty-state"><p>${escapeHtml(res.reason)}</p></div>`;
      showToast(res.reason, 'warning');
      return;
    }

    state.lastSummaryResult = res;
    $('summaryStatsRow').classList.remove('hidden');
    $('summaryReductionBadge').textContent = `${res.reductionPct}% shorter`;
    $('summarySentenceCount').textContent = `${res.summarySentenceCount} of ${res.originalSentenceCount} key sentences (${res.summaryWords} words)`;

    $('summaryKeywordsBox').classList.remove('hidden');
    $('summaryKeywordsBox').innerHTML =
      '<span class="muted" style="align-self:center;">Keywords:</span> ' +
      res.keywords.map((kw) => `<span class="badge badge-purple">${escapeHtml(kw)}</span>`).join('');

    $('summaryOutputBox').textContent = res.summary;
    $('copySummaryBtn').disabled = false;
    $('saveSummaryBtn').disabled = state.subjects.length === 0;
  }

  // ========================================================================
  // 7. QUIZ GENERATOR
  // ========================================================================
  function handleGenerateQuiz(e) {
    e.preventDefault();
    const subjectId = $('quizSubjectSelect').value;
    if (!subjectId) {
      showToast('Please create or select a subject first.', 'warning');
      return;
    }
    const sourceText = $('quizSourceText').value.trim();
    const count = Number($('quizNumQuestions').value) || 5;
    const difficulty = $('quizDifficulty').value;
    const topicTitle = $('quizTopicTitle').value.trim() || 'Study Material Quiz';

    const result = Algo.generateQuiz(sourceText, { count, difficulty });
    if (!result.ok) {
      state.currentQuiz = null;
      $('quizMetaBadge').classList.add('hidden');
      $('quizContainer').innerHTML = `<div class="empty-state"><p><strong>Insufficient Material:</strong> ${escapeHtml(result.reason)}</p></div>`;
      showToast('Unable to generate reliable quiz from short/unclear text.', 'warning');
      return;
    }

    state.currentQuiz = {
      subjectId,
      topic: topicTitle,
      difficulty,
      questions: result.questions
    };
    state.quizSubmitted = false;
    renderInteractiveQuiz();
  }

  function renderInteractiveQuiz(userAnswers = null) {
    const qz = state.currentQuiz;
    if (!qz) return;

    const sub = getSubject(qz.subjectId);
    $('quizArenaTitle').textContent = qz.topic;
    $('quizMetaBadge').textContent = `${qz.questions.length} Qs • ${qz.difficulty}`;
    $('quizMetaBadge').classList.remove('hidden');

    let html = '';
    if (state.quizSubmitted && userAnswers) {
      const score = qz.questions.reduce((acc, q, idx) => acc + (userAnswers[idx] === q.correctIndex ? 1 : 0), 0);
      const pct = Math.round((score / qz.questions.length) * 100);
      html += `
        <div class="quiz-score-banner">
          <div>
            <strong>Final Score: ${score} / ${qz.questions.length} (${pct}%)</strong>
            <div class="muted">${escapeHtml(sub ? sub.name : '')} • ${pct >= 70 ? 'Great mastery!' : 'Review the explanations below and try again.'}</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="retakeQuizBtn">Retake Quiz</button>
        </div>`;
    }

    html += `<form id="activeQuizForm">`;
    qz.questions.forEach((q, idx) => {
      let stateClass = '';
      if (state.quizSubmitted && userAnswers) {
        stateClass = userAnswers[idx] === q.correctIndex ? 'correct' : 'incorrect';
      }
      html += `
        <div class="quiz-question-card ${stateClass}">
          <div><strong>Q${idx + 1}.</strong> ${escapeHtml(q.prompt)}</div>
          <div class="quiz-options">
            ${q.options
              .map((opt, optIdx) => {
                const checked = userAnswers && userAnswers[idx] === optIdx ? 'checked' : '';
                const disabled = state.quizSubmitted ? 'disabled' : '';
                const mark =
                  state.quizSubmitted && optIdx === q.correctIndex
                    ? ' <span class="badge badge-success">Correct</span>'
                    : state.quizSubmitted && userAnswers && userAnswers[idx] === optIdx && optIdx !== q.correctIndex
                    ? ' <span class="badge badge-error">Your Answer</span>'
                    : '';
                return `
                  <label class="quiz-option">
                    <input type="radio" name="quiz_q_${idx}" value="${optIdx}" ${checked} ${disabled} />
                    <span>${escapeHtml(opt)}</span>
                    ${mark}
                  </label>`;
              })
              .join('')}
          </div>
          ${
            state.quizSubmitted
              ? `<div class="quiz-explanation"><strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>`
              : ''
          }
        </div>`;
    });

    if (!state.quizSubmitted) {
      html += `<button type="submit" class="btn btn-success">Submit Quiz</button>`;
    }
    html += `</form>`;

    $('quizContainer').innerHTML = html;

    if (!state.quizSubmitted) {
      $('activeQuizForm').addEventListener('submit', submitInteractiveQuiz);
    } else {
      const retakeBtn = $('retakeQuizBtn');
      if (retakeBtn) {
        retakeBtn.addEventListener('click', () => {
          state.quizSubmitted = false;
          // Re-shuffle options & questions for retake
          state.currentQuiz.questions = state.currentQuiz.questions.slice().sort(() => Math.random() - 0.5);
          renderInteractiveQuiz();
        });
      }
    }
  }

  async function submitInteractiveQuiz(e) {
    e.preventDefault();
    const qz = state.currentQuiz;
    if (!qz) return;

    const answers = [];
    for (let i = 0; i < qz.questions.length; i++) {
      const checked = document.querySelector(`input[name="quiz_q_${i}"]:checked`);
      if (!checked) {
        showToast(`Please answer Question ${i + 1} before submitting.`, 'warning');
        return;
      }
      answers.push(Number(checked.value));
    }

    const score = qz.questions.reduce((acc, q, idx) => acc + (answers[idx] === q.correctIndex ? 1 : 0), 0);
    const total = qz.questions.length;
    const percentage = Math.round((score / total) * 100);

    const record = {
      id: Storage.uid('qr'),
      subjectId: qz.subjectId,
      topic: qz.topic,
      difficulty: qz.difficulty,
      score,
      total,
      percentage,
      date: todayStr(),
      createdAt: Date.now()
    };

    await Storage.putItem('quizResults', record);
    state.quizResults.push(record);
    state.quizSubmitted = true;

    renderInteractiveQuiz(answers);
    renderQuizHistory();
    if (state.prefs.soundEnabled) AudioMod.playChime('success');
    showToast(`Quiz submitted! Score: ${score}/${total} (${percentage}%)`, 'success');
  }

  function renderQuizHistory() {
    const container = $('quizHistoryContainer');
    if (!state.quizResults.length) {
      container.innerHTML = '<div class="empty-state"><p>No quizzes completed yet.</p></div>';
      return;
    }

    const sorted = state.quizResults.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    container.innerHTML = `
      <table>
        <thead>
          <tr><th>Date</th><th>Subject</th><th>Topic</th><th>Difficulty</th><th>Score</th></tr>
        </thead>
        <tbody>
          ${sorted
            .map((r) => {
              const sub = getSubject(r.subjectId);
              return `
                <tr>
                  <td>${escapeHtml(r.date)}</td>
                  <td><span class="subject-dot" style="background:${escapeHtml(sub ? sub.color : '#2563eb')}"></span> ${escapeHtml(sub ? sub.name : 'Subject')}</td>
                  <td>${escapeHtml(r.topic)}</td>
                  <td><span class="badge">${escapeHtml(r.difficulty)}</span></td>
                  <td><strong>${r.score}/${r.total} (${r.percentage}%)</strong></td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>`;
  }

  // ========================================================================
  // 8. STUDY PROGRESS
  // ========================================================================
  function renderProgressPage() {
    const container = $('progressSubjectsList');
    if (!state.subjects.length) {
      container.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><p>Create subjects in <strong>My Subjects</strong> to view detailed progress.</p></div>';
      drawProgressCharts();
      return;
    }

    container.innerHTML = state.subjects
      .map((sub) => {
        const subSessions = state.sessions.filter((s) => s.subjectId === sub.id);
        const totalSec = subSessions.reduce((acc, s) => acc + (Number(s.durationSeconds) || 0), 0);
        const totalHrs = totalSec / 3600;
        const notesCount = state.notes.filter((n) => !n.deleted && n.subjectId === sub.id).length;
        const quizzes = state.quizResults.filter((q) => q.subjectId === sub.id);
        const avgQuiz = quizzes.length
          ? Math.round(quizzes.reduce((acc, q) => acc + q.percentage, 0) / quizzes.length)
          : null;

        const topics = Array.isArray(sub.topics) ? sub.topics : [];
        const completedTopics = topics.filter((t) => t.completed).length;
        const topicPct = topics.length ? Math.round((completedTopics / topics.length) * 100) : 0;

        const goal = Number(sub.goalHours) || 10;
        const goalPct = Math.min(100, Math.round((totalHrs / goal) * 100));

        return `
          <div class="progress-subject-card" style="border-top:4px solid ${escapeHtml(sub.color)}">
            <div class="card-header" style="margin-bottom:0;">
              <h4>${escapeHtml(sub.name)}</h4>
              <span class="badge">${goalPct}% of ${goal}h goal</span>
            </div>

            <div class="progress-track">
              <div class="progress-fill" style="width:${goalPct}%; background:${escapeHtml(sub.color)};"></div>
            </div>

            <div class="progress-metrics">
              <div><span class="muted">Study Time:</span> <strong>${formatDurationShort(totalSec)}</strong></div>
              <div><span class="muted">Sessions:</span> <strong>${subSessions.length}</strong></div>
              <div><span class="muted">Notes Created:</span> <strong>${notesCount}</strong></div>
              <div><span class="muted">Quizzes:</span> <strong>${quizzes.length}</strong></div>
              <div><span class="muted">Avg Quiz Score:</span> <strong>${avgQuiz !== null ? avgQuiz + '%' : 'N/A'}</strong></div>
              <div><span class="muted">Topic Completion:</span> <strong>${topicPct}%</strong></div>
            </div>

            <div class="inline-target-edit" style="margin-top:0;">
              <label class="muted" for="goal_input_${escapeHtml(sub.id)}">Goal (h):</label>
              <input type="number" id="goal_input_${escapeHtml(sub.id)}" class="form-control input-sm subj-goal-input" data-id="${escapeHtml(sub.id)}" min="1" max="500" step="0.5" value="${goal}" style="width:78px;" />
              <button type="button" class="btn btn-sm btn-outline save-subj-goal-btn" data-id="${escapeHtml(sub.id)}">Save Goal</button>
            </div>

            <div class="topic-checklist">
              ${
                topics.length
                  ? topics
                      .map(
                        (t) => `
                      <label class="topic-check-item">
                        <input type="checkbox" class="topic-toggle-cb" data-sub="${escapeHtml(sub.id)}" data-topic="${escapeHtml(t.id)}" ${t.completed ? 'checked' : ''} />
                        <span style="${t.completed ? 'text-decoration:line-through;opacity:0.65;' : ''}">${escapeHtml(t.title)}</span>
                      </label>`
                      )
                      .join('')
                  : '<span class="muted">No syllabus topics added for this subject.</span>'
              }
            </div>
          </div>`;
      })
      .join('');

    container.querySelectorAll('.save-subj-goal-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sub = getSubject(btn.dataset.id);
        const input = container.querySelector(`.subj-goal-input[data-id="${btn.dataset.id}"]`);
        const val = Number(input.value);
        if (!sub || !val || val <= 0) {
          showToast('Please enter a valid positive hour goal.', 'warning');
          return;
        }
        sub.goalHours = val;
        await Storage.putItem('subjects', sub);
        renderProgressPage();
        showToast(`Updated ${sub.name} study goal to ${val}h.`, 'success');
      });
    });

    container.querySelectorAll('.topic-toggle-cb').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const sub = getSubject(cb.dataset.sub);
        if (!sub || !Array.isArray(sub.topics)) return;
        const topic = sub.topics.find((t) => t.id === cb.dataset.topic);
        if (topic) {
          topic.completed = cb.checked;
          await Storage.putItem('subjects', sub);
          renderProgressPage();
        }
      });
    });

    drawProgressCharts();
  }

  function drawProgressCharts() {
    const subCanvas = $('progressSubjectChart');
    if (subCanvas) {
      const labels = state.subjects.map((s) => s.name);
      const colors = state.subjects.map((s) => s.color);
      const values = state.subjects.map((s) => {
        const sec = state.sessions
          .filter((sess) => sess.subjectId === s.id)
          .reduce((acc, sess) => acc + (Number(sess.durationSeconds) || 0), 0);
        return Number((sec / 3600).toFixed(2));
      });
      Charts.drawBarChart(subCanvas, labels, values, { colors, unit: 'h', emptyText: 'Log study sessions to compare subjects' });
    }

    const quizCanvas = $('progressQuizChart');
    if (quizCanvas) {
      const recent = state.quizResults.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).slice(-8);
      const labels = recent.map((q) => q.topic || q.date);
      const values = recent.map((q) => q.percentage);
      Charts.drawLineChart(quizCanvas, labels, values);
    }
  }

  // ========================================================================
  // 9. CALENDAR & TASKS
  // ========================================================================
  function renderCalendarAndTasks() {
    renderMonthlyCalendar();
    renderSelectedDayDetails();
    renderTasksList();
  }

  function renderMonthlyCalendar() {
    const y = state.calYear;
    const m = state.calMonth;
    const first = new Date(y, m, 1);
    const monthLabel = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    $('calMonthLabel').textContent = monthLabel;

    const startOffset = first.getDay();
    const gridStart = new Date(y, m, 1 - startOffset);
    const today = todayStr();

    const grid = $('calendarGrid');
    grid.innerHTML = '';

    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const dStr = Storage.localDateStr(cellDate);
      const isOther = cellDate.getMonth() !== m;
      const isToday = dStr === today;
      const isSelected = dStr === state.selectedDate;

      const dayScheds = getSchedulesForDate(dStr);
      const dayTasks = state.tasks.filter((t) => t.dueDate === dStr && t.category !== 'exam');
      const dayExams = state.tasks.filter((t) => t.dueDate === dStr && t.category === 'exam');

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `cal-day ${isOther ? 'other-month' : ''} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
      cell.innerHTML = `
        <span class="cal-day-num">${cellDate.getDate()}</span>
        <span class="cal-dots">
          ${dayScheds.length ? '<i class="dot dot-schedule" title="Study Schedule"></i>' : ''}
          ${dayTasks.length ? '<i class="dot dot-task" title="Task/Assignment"></i>' : ''}
          ${dayExams.length ? '<i class="dot dot-exam" title="Exam"></i>' : ''}
        </span>`;
      cell.addEventListener('click', () => {
        state.selectedDate = dStr;
        renderMonthlyCalendar();
        renderSelectedDayDetails();
      });
      grid.appendChild(cell);
    }
  }

  function renderSelectedDayDetails() {
    const dStr = state.selectedDate;
    $('selectedDayTitle').textContent = `Schedule & Deadlines — ${dStr}`;
    const box = $('selectedDayDetails');

    const scheds = getSchedulesForDate(dStr);
    const dayTasks = state.tasks.filter((t) => t.dueDate === dStr);

    if (!scheds.length && !dayTasks.length) {
      box.innerHTML = '<div class="empty-state"><p>Nothing scheduled or due on this date.</p></div>';
      return;
    }

    const itemsHtml = [];
    scheds.forEach((s) => {
      const sub = getSubject(s.subjectId);
      itemsHtml.push(`
        <div class="list-item">
          <div class="list-item-main">
            <div class="list-item-title">
              <span class="badge badge-primary">Study</span>
              <span>${escapeHtml(s.topic)}</span>
            </div>
            <div class="muted">${escapeHtml(sub ? sub.name : 'Subject')} • ${escapeHtml(s.startTime)} – ${escapeHtml(s.endTime)}</div>
          </div>
        </div>`);
    });
    dayTasks.forEach((t) => {
      const sub = getSubject(t.subjectId);
      const catBadge = t.category === 'exam' ? 'badge-error' : t.category === 'assignment' ? 'badge-purple' : 'badge-success';
      itemsHtml.push(`
        <div class="list-item ${t.completed ? 'completed' : ''}">
          <div class="list-item-main">
            <div class="list-item-title">
              <span class="badge ${catBadge}">${escapeHtml(t.category)}</span>
              <span>${escapeHtml(t.title)}</span>
            </div>
            <div class="muted">${escapeHtml(sub ? sub.name : 'General')} • Priority: ${escapeHtml(t.priority)}</div>
          </div>
        </div>`);
    });
    box.innerHTML = itemsHtml.join('');
  }

  function renderTasksList() {
    const today = todayStr();
    const filter = state.taskFilter;
    const list = state.tasks
      .filter((t) => {
        const isOverdue = !t.completed && t.dueDate < today;
        if (filter === 'pending') return !t.completed;
        if (filter === 'overdue') return isOverdue;
        if (filter === 'exams') return t.category === 'exam';
        if (filter === 'completed') return !!t.completed;
        return true;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const container = $('tasksListContainer');
    if (!list.length) {
      container.innerHTML = `<div class="empty-state"><p>No ${escapeHtml(filter)} items.</p></div>`;
      return;
    }

    container.innerHTML = list
      .map((t) => {
        const sub = getSubject(t.subjectId);
        const isOverdue = !t.completed && t.dueDate < today;
        const prioBadge =
          t.priority === 'high' ? 'badge-error' : t.priority === 'medium' ? 'badge-warning' : 'badge-success';
        const catBadge = t.category === 'exam' ? 'badge-error' : t.category === 'assignment' ? 'badge-purple' : 'badge';
        return `
          <div class="list-item ${t.completed ? 'completed' : isOverdue ? 'overdue' : ''}">
            <input type="checkbox" class="task-check" data-id="${escapeHtml(t.id)}" ${t.completed ? 'checked' : ''} aria-label="Complete task" />
            <div class="list-item-main">
              <div class="list-item-title">
                <span style="${t.completed ? 'text-decoration:line-through;' : ''}">${escapeHtml(t.title)}</span>
                <span class="badge ${catBadge}">${escapeHtml(t.category)}</span>
                <span class="badge ${prioBadge}">${escapeHtml(t.priority)}</span>
                ${isOverdue ? '<span class="badge badge-error">Overdue</span>' : ''}
              </div>
              <div class="muted">${escapeHtml(sub ? sub.name : 'General')} • Due ${escapeHtml(t.dueDate)}</div>
            </div>
            <div class="btn-group">
              <button type="button" class="btn btn-sm btn-outline task-edit-btn" data-id="${escapeHtml(t.id)}">Edit</button>
              <button type="button" class="btn btn-sm btn-ghost task-del-btn" data-id="${escapeHtml(t.id)}">Delete</button>
            </div>
          </div>`;
      })
      .join('');

    container.querySelectorAll('.task-check').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const t = state.tasks.find((x) => x.id === cb.dataset.id);
        if (!t) return;
        t.completed = cb.checked;
        await Storage.putItem('tasks', t);
        renderCalendarAndTasks();
      });
    });

    container.querySelectorAll('.task-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = state.tasks.find((x) => x.id === btn.dataset.id);
        if (!t) return;
        $('taskEditId').value = t.id;
        $('taskTitleInput').value = t.title;
        $('taskCategoryInput').value = t.category;
        $('taskSubjectInput').value = t.subjectId || 'all';
        $('taskDueDateInput').value = t.dueDate;
        $('taskPriorityInput').value = t.priority;
        $('taskFormTitle').textContent = 'Edit Item';
        $('taskSubmitBtn').textContent = 'Update Item';
        $('cancelTaskEditBtn').classList.remove('hidden');
      });
    });

    container.querySelectorAll('.task-del-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await askConfirm('Delete Item', 'Remove this task/exam from your planner?', 'Delete');
        if (!ok) return;
        await Storage.deleteItem('tasks', btn.dataset.id);
        state.tasks = state.tasks.filter((x) => x.id !== btn.dataset.id);
        renderCalendarAndTasks();
        showToast('Item deleted.', 'info');
      });
    });
  }

  function resetTaskForm() {
    $('taskEditId').value = '';
    $('taskForm').reset();
    $('taskDueDateInput').value = todayStr();
    $('taskFormTitle').textContent = 'Add Task / Assignment / Exam';
    $('taskSubmitBtn').textContent = 'Save Item';
    $('cancelTaskEditBtn').classList.add('hidden');
  }

  // ========================================================================
  // 10. SETTINGS
  // ========================================================================
  function renderSettingsPage() {
    $('settingThemeSelect').value = state.prefs.theme || 'light';
    $('settingDailyGoal').value = state.prefs.dailyGoalHours || 3;
    $('settingWeeklyGoal').value = state.prefs.weeklyGoalHours || 20;
    $('settingSoundToggle').checked = !!state.prefs.soundEnabled;
    $('settingDefaultLead').value = String(state.prefs.defaultReminderMinutes ?? 10);

    const perm = AudioMod.getNotificationPermission();
    $('settingNotifStatus').textContent =
      perm === 'unsupported'
        ? 'Browser Notifications API is not supported in this environment.'
        : `Permission status: ${perm}`;
  }

  // ========================================================================
  // Event Wiring & Initialization
  // ========================================================================
  function bindEvents() {
    // Navigation buttons
    document.querySelectorAll('[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.page));
    });
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo(el.dataset.nav);
      });
    });

    // Sidebar collapse & mobile drawer
    $('sidebarCollapseBtn').addEventListener('click', () => {
      applySidebarCollapsed(!$('appShell').classList.contains('sidebar-collapsed'));
    });
    $('mobileMenuBtn').addEventListener('click', () => {
      $('appShell').classList.toggle('mobile-open');
    });
    $('sidebarBackdrop').addEventListener('click', () => {
      $('appShell').classList.remove('mobile-open');
    });

    // Topbar theme toggle
    $('themeToggleBtn').addEventListener('click', () => {
      applyTheme(state.prefs.theme === 'dark' ? 'light' : 'dark');
    });

    // Confirm Modal
    $('confirmCancelBtn').addEventListener('click', () => closeConfirm(false));
    $('confirmOkBtn').addEventListener('click', () => closeConfirm(true));

    // Quick Subject Modal
    $('notesQuickSubjectBtn').addEventListener('click', () => {
      $('quickSubjectModal').classList.remove('hidden');
      $('quickSubjectName').focus();
    });
    $('quickSubjectCancelBtn').addEventListener('click', () => {
      $('quickSubjectModal').classList.add('hidden');
      $('quickSubjectForm').reset();
    });
    $('quickSubjectForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('quickSubjectName').value.trim();
      if (!name) return showToast('Subject name is required.', 'warning');
      if (state.subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
        return showToast('A subject with this name already exists.', 'warning');
      }
      const sub = {
        id: Storage.uid('subj'),
        name,
        color: $('quickSubjectColor').value || '#7c3aed',
        goalHours: Number($('quickSubjectGoal').value) || 15,
        topics: [],
        createdAt: Date.now()
      };
      await Storage.putItem('subjects', sub);
      state.subjects.push(sub);
      populateAllSubjectDropdowns();
      $('quickSubjectModal').classList.add('hidden');
      $('quickSubjectForm').reset();
      if (state.currentPage === 'notes') renderNotesPage();
      showToast(`Created subject "${name}"!`, 'success');
    });

    // Dashboard Quote
    $('refreshQuoteBtn').addEventListener('click', pickRandomQuote);

    // Timer Events
    $('timerStartBtn').addEventListener('click', startTimer);
    $('timerPauseBtn').addEventListener('click', pauseTimer);
    $('timerResumeBtn').addEventListener('click', resumeTimer);
    $('timerFinishBtn').addEventListener('click', finishAndSaveTimer);
    $('timerResetBtn').addEventListener('click', resetTimer);
    $('timerSubjectSelect').addEventListener('change', updateTimerUI);
    $('sessionFilterSubject').addEventListener('change', renderTimerStats);

    $('saveTimerTargetBtn').addEventListener('click', () => {
      const val = Number($('timerDailyTargetInput').value);
      if (!val || val < 0.5 || val > 16) {
        return showToast('Please enter a daily target between 0.5 and 16 hours.', 'warning');
      }
      state.prefs = Storage.savePrefs({ dailyGoalHours: val });
      renderTimerStats();
      showToast(`Daily study target updated to ${val}h.`, 'success');
    });

    $('manualSessionForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const subjectId = $('manualSubject').value;
      const date = $('manualDate').value;
      const startTime = $('manualTime').value;
      const hrs = Number($('manualHours').value) || 0;
      const mins = Number($('manualMinutes').value) || 0;
      const totalSec = hrs * 3600 + mins * 60;

      if (!subjectId) return showToast('Please create/select a subject first.', 'warning');
      if (!date || !startTime) return showToast('Date and start time are required.', 'warning');
      if (totalSec <= 0) return showToast('Duration must be greater than 0 minutes.', 'warning');

      const session = {
        id: Storage.uid('sess'),
        subjectId,
        topic: $('manualTopic').value.trim() || 'Manual Study Log',
        date,
        startTime,
        durationSeconds: totalSec,
        createdAt: Date.now()
      };
      await Storage.putItem('sessions', session);
      state.sessions.push(session);
      $('manualTopic').value = '';
      renderTimerStats();
      showToast('Manual study session added!', 'success');
    });

    // Timetable Events
    $('enableNotifBtn').addEventListener('click', async () => {
      const perm = await AudioMod.requestNotificationPermission();
      showToast(`Notification permission: ${perm}`, perm === 'granted' ? 'success' : 'warning');
    });
    $('testSoundBtn').addEventListener('click', () => AudioMod.playChime('alert'));

    $('timetableFilterTabs').querySelectorAll('.pill-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.timetableFilter = tab.dataset.filter;
        $('timetableFilterTabs').querySelectorAll('.pill-tab').forEach((t) => t.classList.toggle('active', t === tab));
        renderTimetable();
      });
    });

    $('cancelScheduleEditBtn').addEventListener('click', resetScheduleForm);

    $('scheduleForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = $('scheduleEditId').value;
      const subjectId = $('schedSubject').value;
      const topic = $('schedTopic').value.trim();
      const date = $('schedDate').value;
      const startTime = $('schedStart').value;
      const endTime = $('schedEnd').value;
      const repeat = $('schedRepeat').value;
      const reminderMinutes = Number($('schedReminder').value);

      if (!subjectId) return showToast('Please create/select a subject first.', 'warning');
      if (!topic || !date || !startTime || !endTime) {
        return showToast('Please complete all required schedule fields.', 'warning');
      }
      if (endTime <= startTime) {
        return showToast('End time must be later than start time.', 'warning');
      }

      // Prevent duplicate / overlapping schedules on same date
      const overlap = state.timetable.find((t) => {
        if (t.id === editId) return false;
        if (t.date !== date && t.repeat === 'none' && repeat === 'none') return false;
        if (t.date === date || t.repeat === 'daily' || repeat === 'daily') {
          return startTime < t.endTime && endTime > t.startTime;
        }
        return false;
      });
      if (overlap) {
        return showToast(`Conflicts with "${overlap.topic}" (${overlap.startTime}–${overlap.endTime}).`, 'warning');
      }

      const existing = editId ? state.timetable.find((t) => t.id === editId) : null;
      const item = {
        id: editId || Storage.uid('tt'),
        subjectId,
        topic,
        date,
        startTime,
        endTime,
        repeat,
        reminderMinutes,
        completed: existing ? existing.completed : false,
        completedDates: existing ? existing.completedDates || [] : [],
        snoozedUntil: null,
        notifiedKeys: {}
      };

      await Storage.putItem('timetable', item);
      if (existing) {
        const idx = state.timetable.findIndex((t) => t.id === editId);
        state.timetable[idx] = item;
      } else {
        state.timetable.push(item);
      }

      resetScheduleForm();
      renderTimetable();
      showToast(editId ? 'Schedule updated!' : 'Schedule saved!', 'success');
    });

    // Reminder Banner Actions
    $('reminderDismissBtn').addEventListener('click', () => {
      $('activeReminderBanner').classList.add('hidden');
      state.activeReminder = null;
    });

    const handleSnooze = async (mins) => {
      if (!state.activeReminder) return;
      const item = state.timetable.find((t) => t.id === state.activeReminder.id);
      if (item) {
        item.snoozedUntil = Date.now() + mins * 60000;
        await Storage.putItem('timetable', item);
      }
      $('activeReminderBanner').classList.add('hidden');
      showToast(`Reminder snoozed for ${mins} minutes.`, 'info');
    };
    $('reminderSnooze5Btn').addEventListener('click', () => handleSnooze(5));
    $('reminderSnooze10Btn').addEventListener('click', () => handleSnooze(10));
    $('reminderDoneBtn').addEventListener('click', async () => {
      if (!state.activeReminder) return;
      await toggleScheduleComplete(state.activeReminder.id, state.activeReminder.dateStr);
      $('activeReminderBanner').classList.add('hidden');
      state.activeReminder = null;
      showToast('Scheduled session marked complete!', 'success');
    });

    // Subjects Form
    $('cancelSubjectEditBtn').addEventListener('click', resetSubjectForm);
    $('subjectForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = $('subjectEditId').value;
      const name = $('subjectNameInput').value.trim();
      const color = $('subjectColorInput').value || '#2563eb';
      const goalHours = Number($('subjectGoalInput').value) || 20;
      const topicsRaw = $('subjectTopicsInput').value;

      if (!name) return showToast('Subject name is required.', 'warning');
      const dup = state.subjects.find((s) => s.id !== editId && s.name.toLowerCase() === name.toLowerCase());
      if (dup) return showToast('Subject names must be unique.', 'warning');

      const existing = editId ? getSubject(editId) : null;
      const existingTopicsMap = new Map((existing?.topics || []).map((t) => [t.title.toLowerCase(), t]));
      const topics = topicsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((title) => {
          const prev = existingTopicsMap.get(title.toLowerCase());
          return prev ? prev : { id: Storage.uid('top'), title, completed: false };
        });

      const subject = {
        id: editId || Storage.uid('subj'),
        name,
        color,
        goalHours,
        topics,
        createdAt: existing ? existing.createdAt : Date.now()
      };

      await Storage.putItem('subjects', subject);
      if (existing) {
        const idx = state.subjects.findIndex((s) => s.id === editId);
        state.subjects[idx] = subject;
      } else {
        state.subjects.push(subject);
      }

      resetSubjectForm();
      populateAllSubjectDropdowns();
      renderSubjects();
      showToast(editId ? 'Subject updated!' : 'Subject added!', 'success');
    });

    // Notes Events
    $('newNoteBtn').addEventListener('click', createNewNote);
    $('notesSearchInput').addEventListener('input', renderNotesPage);
    $('notesSubjectFilter').addEventListener('change', renderNotesPage);
    $('notesViewTabs').querySelectorAll('.pill-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.notesView = tab.dataset.view;
        $('notesViewTabs').querySelectorAll('.pill-tab').forEach((t) => t.classList.toggle('active', t === tab));
        renderNotesPage();
      });
    });

    ['noteSubjectSelect', 'noteTopicInput', 'noteTitleInput', 'noteContentInput'].forEach((id) => {
      $(id).addEventListener('input', scheduleNoteAutoSave);
      $(id).addEventListener('change', scheduleNoteAutoSave);
    });

    $('notePinBtn').addEventListener('click', async () => {
      const note = state.notes.find((n) => n.id === state.activeNoteId);
      if (!note) return;
      note.pinned = !note.pinned;
      await Storage.putItem('notes', note);
      renderNotesPage();
    });

    $('noteFavBtn').addEventListener('click', async () => {
      const note = state.notes.find((n) => n.id === state.activeNoteId);
      if (!note) return;
      note.favorite = !note.favorite;
      await Storage.putItem('notes', note);
      renderNotesPage();
    });

    $('noteDeleteBtn').addEventListener('click', async () => {
      const note = state.notes.find((n) => n.id === state.activeNoteId);
      if (!note) return;
      note.deleted = true;
      note.deletedAt = Date.now();
      await Storage.putItem('notes', note);
      state.activeNoteId = null;
      renderNotesPage();
      showToast('Note moved to Trash.', 'info');
    });

    $('emptyTrashBtn').addEventListener('click', async () => {
      const trashed = state.notes.filter((n) => n.deleted);
      if (!trashed.length) return;
      const ok = await askConfirm('Empty Trash?', `Permanently delete ${trashed.length} trashed note(s)?`, 'Empty Trash');
      if (!ok) return;
      for (const n of trashed) await Storage.deleteItem('notes', n.id);
      state.notes = state.notes.filter((n) => !n.deleted);
      renderNotesPage();
      showToast('Trash emptied.', 'info');
    });

    $('exportNotesJsonBtn').addEventListener('click', () => {
      const active = state.notes.filter((n) => !n.deleted);
      if (!active.length) return showToast('No notes to export.', 'warning');
      const payload = { app: 'StudySphereNotes', exportedAt: new Date().toISOString(), subjects: state.subjects, notes: active };
      downloadFile(`studysphere-notes-${todayStr()}.json`, JSON.stringify(payload, null, 2), 'application/json');
      showToast('Notes exported as JSON.', 'success');
    });

    $('exportNotesTxtBtn').addEventListener('click', () => {
      const active = state.notes.filter((n) => !n.deleted);
      if (!active.length) return showToast('No notes to export.', 'warning');
      const txt = active
        .map((n) => {
          const sub = getSubject(n.subjectId);
          return `=== ${n.title || 'Untitled'} ===\nSubject: ${sub ? sub.name : 'General'}\nTopic: ${n.topic || '-'}\n\n${n.content}\n`;
        })
        .join('\n----------------------------------------\n\n');
      downloadFile(`studysphere-notes-${todayStr()}.txt`, txt, 'text/plain');
      showToast('Notes exported as TXT.', 'success');
    });

    $('importNotesInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        if (file.name.toLowerCase().endsWith('.json')) {
          const parsed = JSON.parse(text);
          const importedNotes = Array.isArray(parsed.notes) ? parsed.notes : Array.isArray(parsed) ? parsed : [];
          if (!importedNotes.length) throw new Error('No notes found in JSON file.');

          if (Array.isArray(parsed.subjects)) {
            for (const s of parsed.subjects) {
              if (s && s.id && !getSubject(s.id)) {
                await Storage.putItem('subjects', s);
                state.subjects.push(s);
              }
            }
          }
          let fallbackSub = state.subjects[0]?.id;
          if (!fallbackSub) {
            const defSub = { id: Storage.uid('subj'), name: 'Imported Notes', color: '#2563eb', goalHours: 10, topics: [], createdAt: Date.now() };
            await Storage.putItem('subjects', defSub);
            state.subjects.push(defSub);
            fallbackSub = defSub.id;
          }

          for (const n of importedNotes) {
            const note = {
              id: Storage.uid('note'),
              subjectId: getSubject(n.subjectId) ? n.subjectId : fallbackSub,
              title: n.title || 'Imported Note',
              topic: n.topic || '',
              content: n.content || '',
              pinned: !!n.pinned,
              favorite: !!n.favorite,
              deleted: false,
              deletedAt: null,
              createdAt: Date.now(),
              updatedAt: Date.now()
            };
            await Storage.putItem('notes', note);
            state.notes.push(note);
          }
          populateAllSubjectDropdowns();
          renderNotesPage();
          showToast(`Imported ${importedNotes.length} note(s)!`, 'success');
        } else {
          // TXT import as single note
          let fallbackSub = state.subjects[0]?.id;
          if (!fallbackSub) {
            const defSub = { id: Storage.uid('subj'), name: 'Imported Notes', color: '#2563eb', goalHours: 10, topics: [], createdAt: Date.now() };
            await Storage.putItem('subjects', defSub);
            state.subjects.push(defSub);
            fallbackSub = defSub.id;
          }
          const note = {
            id: Storage.uid('note'),
            subjectId: fallbackSub,
            title: file.name.replace(/\.txt$/i, ''),
            topic: 'Imported TXT',
            content: text,
            pinned: false,
            favorite: false,
            deleted: false,
            deletedAt: null,
            createdAt: Date.now(),
            updatedAt: Date.now()
          };
          await Storage.putItem('notes', note);
          state.notes.push(note);
          populateAllSubjectDropdowns();
          renderNotesPage();
          showToast('Imported TXT file as a new note!', 'success');
        }
      } catch (err) {
        showToast('Import failed: ' + err.message, 'error');
      } finally {
        e.target.value = '';
      }
    });

    // Summarizer Events
    $('summarizerLoadNote').addEventListener('change', (e) => {
      const note = state.notes.find((n) => n.id === e.target.value);
      if (note) {
        $('summarizerInput').value = note.content || '';
        $('summarySaveTitle').value = (note.title || 'Topic') + ' — Summary';
        if (note.subjectId) $('summarySaveSubject').value = note.subjectId;
      }
    });
    $('generateSummaryBtn').addEventListener('click', runSummarizer);
    $('clearSummarizerBtn').addEventListener('click', () => {
      $('summarizerInput').value = '';
      $('summarizerLoadNote').value = '';
      state.lastSummaryResult = null;
      $('summaryStatsRow').classList.add('hidden');
      $('summaryKeywordsBox').classList.add('hidden');
      $('copySummaryBtn').disabled = true;
      $('saveSummaryBtn').disabled = true;
      $('summaryOutputBox').innerHTML = '<div class="empty-state"><p>Your extractive summary and top keywords will appear here.</p></div>';
    });

    $('copySummaryBtn').addEventListener('click', async () => {
      if (!state.lastSummaryResult) return;
      try {
        await navigator.clipboard.writeText(state.lastSummaryResult.summary);
        showToast('Summary copied to clipboard!', 'success');
      } catch {
        const ta = document.createElement('textarea');
        ta.value = state.lastSummaryResult.summary;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast('Summary copied!', 'success');
      }
    });

    $('saveSummaryBtn').addEventListener('click', async () => {
      if (!state.lastSummaryResult) return;
      const subjectId = $('summarySaveSubject').value;
      if (!subjectId) return showToast('Please create/select a subject first.', 'warning');
      const title = $('summarySaveTitle').value.trim() || 'Extractive Topic Summary';
      const note = {
        id: Storage.uid('note'),
        subjectId,
        title,
        topic: 'Extractive Summary',
        content:
          state.lastSummaryResult.summary +
          '\n\nKeywords: ' +
          state.lastSummaryResult.keywords.join(', '),
        pinned: false,
        favorite: false,
        deleted: false,
        deletedAt: null,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await Storage.putItem('notes', note);
      state.notes.push(note);
      showToast('Summary saved to Notes Manager!', 'success');
    });

    // Quiz Generator Events
    $('quizSubjectSelect').addEventListener('change', populateNoteSelectors);
    $('quizSavedNoteSelect').addEventListener('change', (e) => {
      const note = state.notes.find((n) => n.id === e.target.value);
      if (note) {
        $('quizSourceText').value = note.content || '';
        $('quizTopicTitle').value = note.topic || note.title || '';
      }
    });
    $('quizSetupForm').addEventListener('submit', handleGenerateQuiz);

    // Calendar & Tasks Events
    $('calPrevMonthBtn').addEventListener('click', () => {
      state.calMonth -= 1;
      if (state.calMonth < 0) {
        state.calMonth = 11;
        state.calYear -= 1;
      }
      renderMonthlyCalendar();
    });
    $('calNextMonthBtn').addEventListener('click', () => {
      state.calMonth += 1;
      if (state.calMonth > 11) {
        state.calMonth = 0;
        state.calYear += 1;
      }
      renderMonthlyCalendar();
    });
    $('calTodayBtn').addEventListener('click', () => {
      const now = new Date();
      state.calYear = now.getFullYear();
      state.calMonth = now.getMonth();
      state.selectedDate = todayStr();
      renderCalendarAndTasks();
    });

    $('taskFilterTabs').querySelectorAll('.pill-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.taskFilter = tab.dataset.filter;
        $('taskFilterTabs').querySelectorAll('.pill-tab').forEach((t) => t.classList.toggle('active', t === tab));
        renderTasksList();
      });
    });

    $('cancelTaskEditBtn').addEventListener('click', resetTaskForm);
    $('taskForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = $('taskEditId').value;
      const title = $('taskTitleInput').value.trim();
      const category = $('taskCategoryInput').value;
      const subjectId = $('taskSubjectInput').value === 'all' ? '' : $('taskSubjectInput').value;
      const dueDate = $('taskDueDateInput').value;
      const priority = $('taskPriorityInput').value;

      if (!title || !dueDate) return showToast('Title and due date are required.', 'warning');

      const existing = editId ? state.tasks.find((t) => t.id === editId) : null;
      const item = {
        id: editId || Storage.uid('task'),
        title,
        category,
        subjectId,
        dueDate,
        priority,
        completed: existing ? existing.completed : false,
        createdAt: existing ? existing.createdAt : Date.now()
      };
      await Storage.putItem('tasks', item);
      if (existing) {
        const idx = state.tasks.findIndex((t) => t.id === editId);
        state.tasks[idx] = item;
      } else {
        state.tasks.push(item);
      }
      resetTaskForm();
      renderCalendarAndTasks();
      showToast(editId ? 'Item updated!' : 'Task saved!', 'success');
    });

    // Settings Events
    $('settingsPrefsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const theme = $('settingThemeSelect').value;
      const dailyGoalHours = Number($('settingDailyGoal').value) || 3;
      const weeklyGoalHours = Number($('settingWeeklyGoal').value) || 20;
      state.prefs = Storage.savePrefs({ theme, dailyGoalHours, weeklyGoalHours });
      applyTheme(theme);
      showToast('Preferences saved!', 'success');
    });

    $('settingThemeSelect').addEventListener('change', (e) => applyTheme(e.target.value));
    $('settingSoundToggle').addEventListener('change', (e) => {
      state.prefs = Storage.savePrefs({ soundEnabled: e.target.checked });
      showToast(e.target.checked ? 'Notification sound enabled.' : 'Notification sound muted.', 'info');
    });
    $('settingDefaultLead').addEventListener('change', (e) => {
      state.prefs = Storage.savePrefs({ defaultReminderMinutes: Number(e.target.value) });
      $('schedReminder').value = e.target.value;
    });
    $('settingRequestNotifBtn').addEventListener('click', async () => {
      const perm = await AudioMod.requestNotificationPermission();
      renderSettingsPage();
      showToast(`Notification permission: ${perm}`, perm === 'granted' ? 'success' : 'warning');
    });
    $('settingTestSoundBtn').addEventListener('click', () => AudioMod.playChime('success'));

    $('exportAllDataBtn').addEventListener('click', async () => {
      const backup = await Storage.exportAllData();
      downloadFile(`studysphere-backup-${todayStr()}.json`, JSON.stringify(backup, null, 2), 'application/json');
      showToast('Full backup exported!', 'success');
    });

    $('importAllDataInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const ok = await askConfirm(
          'Restore Backup?',
          'Importing a full backup will replace your current StudySphere data. Continue?',
          'Restore Backup'
        );
        if (!ok) return;
        await Storage.importAllData(parsed);
        await hydrateAppState();
        showToast('Backup restored successfully!', 'success');
      } catch (err) {
        showToast('Backup import failed: ' + err.message, 'error');
      } finally {
        e.target.value = '';
      }
    });

    $('loadSampleDataBtn').addEventListener('click', async () => {
      const ok = await askConfirm(
        'Load Sample Student Data?',
        'This replaces current data with sample subjects, notes, sessions, schedules, tasks, and quizzes for exploration.',
        'Load Sample Data'
      );
      if (!ok) return;
      await Storage.seedSampleData();
      await hydrateAppState();
      navigateTo('dashboard');
      showToast('Sample student data loaded!', 'success');
    });

    $('clearAllDataBtn').addEventListener('click', async () => {
      const ok = await askConfirm(
        'Erase All StudySphere Data?',
        'This will permanently delete all subjects, notes, schedules, sessions, quiz results, and tasks from this browser.',
        'Erase Everything'
      );
      if (!ok) return;
      await Storage.clearAllData();
      await hydrateAppState();
      navigateTo('dashboard');
      showToast('All StudySphere data cleared.', 'info');
    });

    window.addEventListener('resize', () => {
      renderChartsForCurrentPage();
    });
  }

  async function hydrateAppState() {
    state.prefs = Storage.getPrefs();
    state.timer = Storage.getTimerState();
    const loaded = await Storage.loadAllData();
    state.subjects = loaded.subjects || [];
    state.notes = loaded.notes || [];
    state.timetable = loaded.timetable || [];
    state.sessions = loaded.sessions || [];
    state.quizResults = loaded.quizResults || [];
    state.tasks = loaded.tasks || [];
    state.activeNoteId = null;
    state.currentQuiz = null;
    state.quizSubmitted = false;
    state.lastSummaryResult = null;

    applyTheme(state.prefs.theme);
    applySidebarCollapsed(state.prefs.sidebarCollapsed);
    populateAllSubjectDropdowns();
    populateNoteSelectors();

    // Set default dates on forms
    const today = todayStr();
    $('manualDate').value = today;
    $('manualTime').value = new Date().toTimeString().slice(0, 5);
    $('schedDate').value = today;
    $('schedReminder').value = String(state.prefs.defaultReminderMinutes ?? 10);
    $('taskDueDateInput').value = today;
    $('timerTopicInput').value = state.timer.topic || '';

    ensureTimerTicker();
    renderDashboard();
  }

  async function init() {
    if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    $('topbarDate').textContent = new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    bindEvents();

    try {
      await Storage.openDB();
      await hydrateAppState();
    } catch (err) {
      showToast('Storage initialization issue: ' + err.message, 'error');
    }

    const hashPage = window.location.hash.replace('#', '');
    navigateTo(hashPage || 'dashboard');

    // Start reminder check loop (every 10 seconds while tab is open)
    checkReminders();
    reminderIntervalId = setInterval(checkReminders, 10000);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
