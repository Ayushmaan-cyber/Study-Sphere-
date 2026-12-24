/* ==========================================================================
   StudySphere Storage Module (IndexedDB + LocalStorage)
   ========================================================================== */

(function (global) {
  'use strict';

  const DB_NAME = 'StudySphereDB';
  const DB_VERSION = 1;
  const STORES = ['subjects', 'notes', 'timetable', 'sessions', 'quizResults', 'tasks'];

  const PREFS_KEY = 'studysphere_prefs_v1';
  const TIMER_KEY = 'studysphere_timer_v1';

  const DEFAULT_PREFS = {
    theme: 'light',
    dailyGoalHours: 3,
    weeklyGoalHours: 20,
    soundEnabled: true,
    defaultReminderMinutes: 10,
    sidebarCollapsed: false
  };

  const DEFAULT_TIMER = {
    status: 'idle', // 'idle' | 'running' | 'paused'
    subjectId: '',
    topic: '',
    startTimestamp: null,
    accumulatedMs: 0
  };

  let dbInstance = null;

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function openDB() {
    if (dbInstance) return Promise.resolve(dbInstance);
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        // Fall back to one localStorage record per store when IndexedDB is
        // unavailable (for example, in a restricted browser profile).
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        STORES.forEach((storeName) => {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: 'id' });
          }
        });
      };
      req.onsuccess = (e) => {
        dbInstance = e.target.result;
        resolve(dbInstance);
      };
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
    });
  }

  function withStore(storeName, mode, callback) {
    return openDB().then((db) => {
      if (!db) {
        try {
          const key = `studysphere_store_${storeName}_v1`;
          const readRows = () => {
            const raw = localStorage.getItem(key);
            const rows = raw ? JSON.parse(raw) : [];
            return Array.isArray(rows) ? rows : [];
          };
          const writeRows = (rows) => localStorage.setItem(key, JSON.stringify(rows));
          const fallbackStore = {
            getAll: () => ({ result: readRows() }),
            put: (item) => {
              const rows = readRows();
              const index = rows.findIndex((row) => row.id === item.id);
              if (index < 0) rows.push(item);
              else rows[index] = item;
              writeRows(rows);
              return { result: item.id };
            },
            delete: (id) => {
              writeRows(readRows().filter((row) => row.id !== id));
              return { result: undefined };
            },
            clear: () => {
              localStorage.removeItem(key);
              return { result: undefined };
            }
          };
          const request = callback(fallbackStore);
          return request ? request.result : undefined;
        } catch (err) {
          throw new Error(`Local browser storage is unavailable: ${err.message}`);
        }
      }
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const request = callback(store);
        tx.oncomplete = () => resolve(request ? request.result : undefined);
        tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
      });
    });
  }

  function getAll(storeName) {
    return withStore(storeName, 'readonly', (store) => store.getAll());
  }

  function putItem(storeName, item) {
    return withStore(storeName, 'readwrite', (store) => store.put(item)).then(() => item);
  }

  function deleteItem(storeName, id) {
    return withStore(storeName, 'readwrite', (store) => store.delete(id));
  }

  function clearStore(storeName) {
    return withStore(storeName, 'readwrite', (store) => store.clear());
  }

  // LocalStorage Preferences
  function getPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(partial) {
    const next = { ...getPrefs(), ...partial };
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    return next;
  }

  // LocalStorage Timestamp Timer State
  function getTimerState() {
    try {
      const raw = localStorage.getItem(TIMER_KEY);
      if (!raw) return { ...DEFAULT_TIMER };
      return { ...DEFAULT_TIMER, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_TIMER };
    }
  }

  function saveTimerState(state) {
    const next = { ...DEFAULT_TIMER, ...state };
    localStorage.setItem(TIMER_KEY, JSON.stringify(next));
    return next;
  }

  async function loadAllData() {
    const [subjects, notes, timetable, sessions, quizResults, tasks] = await Promise.all(
      STORES.map((s) => getAll(s))
    );
    return { subjects, notes, timetable, sessions, quizResults, tasks };
  }

  async function exportAllData() {
    const data = await loadAllData();
    return {
      app: 'StudySphere',
      version: 1,
      exportedAt: new Date().toISOString(),
      prefs: getPrefs(),
      data
    };
  }

  async function importAllData(payload) {
    if (!payload || payload.app !== 'StudySphere' || !payload.data) {
      throw new Error('Invalid StudySphere backup file.');
    }
    for (const storeName of STORES) {
      await clearStore(storeName);
      const items = Array.isArray(payload.data[storeName]) ? payload.data[storeName] : [];
      for (const item of items) {
        if (item && item.id) {
          await putItem(storeName, item);
        }
      }
    }
    if (payload.prefs && typeof payload.prefs === 'object') {
      savePrefs(payload.prefs);
    }
  }

  async function clearAllData() {
    for (const storeName of STORES) {
      await clearStore(storeName);
    }
    localStorage.removeItem(TIMER_KEY);
  }

  function localDateStr(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function addDaysStr(dateStr, delta) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d + delta);
    return localDateStr(dt);
  }

  async function seedSampleData() {
    const today = localDateStr(new Date());
    const yesterday = addDaysStr(today, -1);
    const twoDaysAgo = addDaysStr(today, -2);
    const tomorrow = addDaysStr(today, 1);
    const inThreeDays = addDaysStr(today, 3);

    const subjects = [
      {
        id: 'subj_bio',
        name: 'Cellular Biology',
        color: '#10b981',
        goalHours: 18,
        topics: [
          { id: 't1', title: 'Cell Membrane & Transport', completed: true },
          { id: 't2', title: 'Cellular Respiration', completed: true },
          { id: 't3', title: 'Photosynthesis', completed: false },
          { id: 't4', title: 'Mitosis & Meiosis', completed: false }
        ],
        createdAt: Date.now()
      },
      {
        id: 'subj_math',
        name: 'Calculus II',
        color: '#2563eb',
        goalHours: 24,
        topics: [
          { id: 't5', title: 'Integration by Parts', completed: true },
          { id: 't6', title: 'Taylor Series', completed: false },
          { id: 't7', title: 'Differential Equations', completed: false }
        ],
        createdAt: Date.now()
      },
      {
        id: 'subj_hist',
        name: 'Modern History',
        color: '#7c3aed',
        goalHours: 12,
        topics: [
          { id: 't8', title: 'Industrial Revolution', completed: true },
          { id: 't9', title: 'Treaty of Versailles', completed: false }
        ],
        createdAt: Date.now()
      }
    ];

    const notes = [
      {
        id: 'note_bio_1',
        subjectId: 'subj_bio',
        title: 'Cellular Respiration & ATP Synthesis',
        topic: 'Chapter 4: Energy Metabolism',
        content:
          'Cellular respiration is the metabolic pathway that converts biochemical energy from nutrients into adenosine triphosphate (ATP). Glycolysis occurs in the cytoplasm and breaks glucose into two molecules of pyruvate while producing a net gain of two ATP molecules. The citric acid cycle takes place inside the mitochondrial matrix and generates electron carriers NADH and FADH2. Oxidative phosphorylation uses the electron transport chain along the inner mitochondrial membrane to drive ATP synthase. Oxygen acts as the final electron acceptor in aerobic respiration, forming water as a byproduct. Without sufficient oxygen, cells switch to anaerobic fermentation, which produces lactic acid or ethanol and yields far less ATP.',
        pinned: true,
        favorite: true,
        deleted: false,
        deletedAt: null,
        createdAt: Date.now() - 86400000 * 2,
        updatedAt: Date.now() - 3600000 * 5
      },
      {
        id: 'note_math_1',
        subjectId: 'subj_math',
        title: 'Integration by Parts Formula',
        topic: 'Unit 2: Integration Techniques',
        content:
          'Integration by parts reverses the product rule of differentiation. The standard formula states that the integral of u dv equals u v minus the integral of v du. Choosing u using the LIATE priority rule (Logarithmic, Inverse trigonometric, Algebraic, Trigonometric, Exponential) simplifies most integrals quickly.',
        pinned: false,
        favorite: true,
        deleted: false,
        deletedAt: null,
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 3600000 * 2
      }
    ];

    const sessions = [
      { id: 'sess_1', subjectId: 'subj_bio', topic: 'ATP Cycle Review', date: today, startTime: '09:00', durationSeconds: 3600, createdAt: Date.now() - 100000 },
      { id: 'sess_2', subjectId: 'subj_math', topic: 'Integration Practice', date: today, startTime: '11:30', durationSeconds: 2700, createdAt: Date.now() - 50000 },
      { id: 'sess_3', subjectId: 'subj_hist', topic: 'Industrialization Notes', date: yesterday, startTime: '16:00', durationSeconds: 4500, createdAt: Date.now() - 86400000 },
      { id: 'sess_4', subjectId: 'subj_math', topic: 'Series Convergence', date: twoDaysAgo, startTime: '14:00', durationSeconds: 5400, createdAt: Date.now() - 86400000 * 2 }
    ];

    const timetable = [
      {
        id: 'tt_1',
        subjectId: 'subj_bio',
        topic: 'Photosynthesis Light Reactions',
        date: today,
        startTime: '20:00',
        endTime: '21:00',
        repeat: 'none',
        reminderMinutes: 10,
        completed: false,
        completedDates: [],
        snoozedUntil: null,
        notifiedKeys: {}
      },
      {
        id: 'tt_2',
        subjectId: 'subj_math',
        topic: 'Daily Problem Set Practice',
        date: tomorrow,
        startTime: '17:00',
        endTime: '18:00',
        repeat: 'daily',
        reminderMinutes: 15,
        completed: false,
        completedDates: [],
        snoozedUntil: null,
        notifiedKeys: {}
      }
    ];

    const tasks = [
      { id: 'task_1', title: 'Complete Calculus Worksheet #5', category: 'assignment', subjectId: 'subj_math', dueDate: tomorrow, priority: 'high', completed: false, createdAt: Date.now() },
      { id: 'task_2', title: 'Biology Midterm Exam', category: 'exam', subjectId: 'subj_bio', dueDate: inThreeDays, priority: 'high', completed: false, createdAt: Date.now() },
      { id: 'task_3', title: 'Outline Industrial Revolution Essay', category: 'task', subjectId: 'subj_hist', dueDate: today, priority: 'medium', completed: false, createdAt: Date.now() }
    ];

    const quizResults = [
      { id: 'qr_1', subjectId: 'subj_bio', topic: 'Cellular Respiration', difficulty: 'medium', score: 4, total: 5, percentage: 80, date: yesterday, createdAt: Date.now() - 86400000 },
      { id: 'qr_2', subjectId: 'subj_math', topic: 'Integration Basics', difficulty: 'easy', score: 5, total: 5, percentage: 100, date: today, createdAt: Date.now() - 3600000 }
    ];

    await clearAllData();
    for (const s of subjects) await putItem('subjects', s);
    for (const n of notes) await putItem('notes', n);
    for (const se of sessions) await putItem('sessions', se);
    for (const tt of timetable) await putItem('timetable', tt);
    for (const tk of tasks) await putItem('tasks', tk);
    for (const qr of quizResults) await putItem('quizResults', qr);
  }

  global.StudySphereStorage = {
    STORES,
    uid,
    openDB,
    getAll,
    putItem,
    deleteItem,
    clearStore,
    getPrefs,
    savePrefs,
    getTimerState,
    saveTimerState,
    loadAllData,
    exportAllData,
    importAllData,
    clearAllData,
    seedSampleData,
    localDateStr
  };
})(window);
