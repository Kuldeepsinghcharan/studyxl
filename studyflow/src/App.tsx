import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { createClient, type Session as AuthSession } from '@supabase/supabase-js';
import { Activity, ArrowUpRight, Bell, BookOpen, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Download, Flame, GraduationCap, LayoutDashboard, ListTodo, Moon, Pencil, Play, Plus, Search, Settings, Sun, Target, Timer, Trash2, TrendingUp, Trophy, X } from 'lucide-react';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
// Read before createClient(), which consumes the URL hash of a password-reset link.
const openedFromRecoveryLink = window.location.hash.includes('type=recovery');
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

type UserProfile = { id: string; display_name: string; role: string; email?: string };
type Priority = 'Low' | 'Medium' | 'High' | 'Critical';
type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';
// Fields marked "?" are new. Tasks saved by the old version stay valid without them.
type Task = {
  id: string; title: string; subject: string; due: string; priority: Priority; minutes: number; done: boolean;
  description?: string; category?: string; time?: string; repeat?: Repeat;
  started?: boolean; completedAt?: string; spawned?: boolean;
};
type Exam = { id: string; name: string; date: string; subject: string; progress: number };
type Session = { id: string; date: string; minutes: number; subject: string };
type Payload = { tasks: Task[]; exams: Exam[]; sessions: Session[]; subjects: string[]; name: string; goal: number; dark: boolean; updated_at: string };
type AdminStats = { students?: number; workspaces?: number; tasks?: number };
type AdminStudent = { id: string; display_name: string | null; email: string; role: string; created_at: string };

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Critical'];
const PRIORITY_ORDER: Priority[] = ['Critical', 'High', 'Medium', 'Low'];
const DEFAULT_SUBJECTS = ['General', 'Accountancy', 'Economics', 'Mathematics', 'Business Studies', 'English'];
const CATEGORIES = ['Study', 'Assignment', 'Revision', 'Practice', 'Other'];

const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => toISO(new Date());
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return toISO(d); };
const uid = () => Math.random().toString(36).slice(2, 10);
const isRealDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00')) && toISO(new Date(v + 'T00:00:00')) === v;
const mergeSubjects = (...lists: string[][]) => {
  const seen = new Map<string, string>();
  lists.flat().forEach(n => { const key = n.trim().toLowerCase(); if (key && !seen.has(key)) seen.set(key, n); });
  return [...seen.values()];
};

// Cloud rows and backup files are untyped JSON, so fill in anything missing instead of crashing on it.
type Json = Record<string, unknown>;
const records = (v: unknown): Json[] => Array.isArray(v) ? v.filter((x): x is Json => !!x && typeof x === 'object') : [];
const str = (v: unknown, fallback: string) => typeof v === 'string' ? v : fallback;
const num = (v: unknown, fallback: number) => typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const toNames = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const toTasks = (v: unknown): Task[] => records(v).map(t => ({ ...t, id: str(t.id, uid()), title: str(t.title, 'Untitled task'), subject: str(t.subject, 'General'), due: str(t.due, today()), priority: PRIORITIES.find(p => p === t.priority) ?? 'Medium', minutes: num(t.minutes, 45), done: t.done === true }));
const toExams = (v: unknown): Exam[] => records(v).map(e => ({ ...e, id: str(e.id, uid()), name: str(e.name, 'Examination'), date: str(e.date, today()), subject: str(e.subject, 'Examination'), progress: num(e.progress, 0) }));
const toSessions = (v: unknown): Session[] => records(v).map(x => ({ ...x, id: str(x.id, uid()), date: str(x.date, today()), minutes: num(x.minutes, 0), subject: str(x.subject, 'General') }));

function read<T>(key: string, fallback: T): T {
  try { const x = localStorage.getItem(key); return x ? (JSON.parse(x) as T) : fallback; } catch { return fallback; }
}
function askForNotifications() {
  if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
}
function notify(body: string) {
  // Some mobile browsers throw on `new Notification`.
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification('StudyXL.in', { body }); }
  catch (error) { console.warn('Notification failed', error); }
}

const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return toISO(d); };
// Clamps to the end of the month, so 31 January + 1 month is the last day of February.
const addMonths = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00');
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return toISO(d);
};
const nextDue = (iso: string, repeat: Repeat) => repeat === 'daily' ? addDays(iso, 1) : repeat === 'weekly' ? addDays(iso, 7) : addMonths(iso, 1);
const niceDate = (iso: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', options);
const hoursText = (m: number) => `${Math.floor(m / 60)}h ${m % 60}m`;
const streaks = (dates: Set<string>) => {
  let longest = 0, run = 0, previous = '';
  [...dates].sort().forEach(d => {
    run = previous && addDays(previous, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = d;
  });
  // Today may not be finished yet, so the current streak can end yesterday.
  let cursor = dates.has(today()) ? today() : daysAgo(1);
  let current = 0;
  while (dates.has(cursor)) { current++; cursor = addDays(cursor, -1); }
  return { current, longest };
};

// Extra styles for the new screens. They reuse the colour variables in style.css.
const EXTRA_CSS = `
.stats-grid.four{grid-template-columns:repeat(4,minmax(0,1fr))}
.two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px;margin-bottom:18px}
.stack{display:grid;gap:15px;align-content:start}
.quick{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px}
.bar-chart{display:flex;align-items:flex-end;gap:8px;height:140px}
.bar-chart div{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:5px;font-size:9px;color:var(--muted)}
.bar-chart i{display:block;width:100%;max-width:34px;border-radius:5px 5px 0 0;background:var(--purple)}
.meter{margin-bottom:12px}
.meter p{display:flex;justify-content:space-between;gap:8px;font-size:11px;margin:0 0 5px}
.meter p span{color:var(--muted)}
.field{background:var(--panel2);border:1px solid var(--line);border-radius:7px;color:var(--text);padding:8px 10px;font:11px 'DM Sans';outline:0;min-width:0}
.modal{max-height:92vh;overflow:auto}
.modal textarea{background:var(--panel2);border:1px solid var(--line);border-radius:7px;color:var(--text);padding:10px;font:11px 'DM Sans';resize:vertical;outline:0}
.task-note{font-size:10px;color:var(--muted);margin:4px 0 0;overflow-wrap:anywhere}
.row-btn{border:0;background:none;color:var(--muted);cursor:pointer;padding:4px;display:grid;place-items:center}
.row-btn.on{color:var(--purple)}
.toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
.toolbar h2{font:700 15px Manrope;margin:0 auto 0 0}
.cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;margin-bottom:6px}
.cal>b{font-size:10px;color:var(--muted);text-align:center}
.day{min-height:66px;border:1px solid var(--line);border-radius:8px;background:transparent;color:var(--muted);cursor:pointer;display:flex;flex-direction:column;gap:3px;padding:5px;font:11px 'DM Sans';text-align:left;overflow:hidden}
.day.week{min-height:150px}
.day.now{color:var(--purple);font-weight:700}
.day.picked{border-color:var(--purple);background:#9b8cff1c}
.chip{font-size:9px;font-weight:500;color:var(--text);background:var(--panel2);border-radius:4px;padding:2px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chip.exam{color:var(--orange)}
.badge{opacity:.45}
.badge.earned{opacity:1;border-color:var(--purple)}
@media(max-width:1000px){.stats-grid.four{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:800px){.two-col{grid-template-columns:1fr}.sidebar-bottom .nav-item span{display:none}}
@media(max-width:580px){
  .sidebar nav{overflow-x:auto;justify-content:flex-start}
  .sidebar .nav-item{flex:0 0 auto;min-width:62px}
  .stats-grid.four .stat-card:last-child{grid-column:auto}
  .day{min-height:46px;padding:3px}
  .chip{font-size:0;height:4px;padding:0;background:var(--purple)}
  .chip.exam{background:var(--orange)}
  .day.week{min-height:80px}
}
`;

function StudentApp({ user, profile, onSignOut }: { user: AuthSession['user']; profile: UserProfile; onSignOut: () => void }) {
  const storeKey = `studyxl-${user.id}-`;
  const [hydrated, setHydrated] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [tasks, setTasks] = useState<Task[]>(() => toTasks(read(storeKey + 'tasks', [])));
  const [exams, setExams] = useState<Exam[]>(() => toExams(read(storeKey + 'exams', [])));
  const [sessions, setSessions] = useState<Session[]>(() => toSessions(read(storeKey + 'sessions', [])));
  const [dark, setDark] = useState(() => read(storeKey + 'dark', true));
  const [name, setName] = useState(() => profile.display_name || user.email?.split('@')[0] || 'Student');
  const [goal, setGoal] = useState(() => read(storeKey + 'goal', 4));
  const [page, setPage] = useState('Dashboard');

  // Subjects. New custom subjects are saved inside the workspace, so no extra table is needed.
  const [baseSubjects, setBaseSubjects] = useState<string[]>(DEFAULT_SUBJECTS);
  const [tableSubjects, setTableSubjects] = useState<string[]>([]);
  const [ownSubjects, setOwnSubjects] = useState<string[]>([]);
  const [subjectName, setSubjectName] = useState('');
  const [subjectError, setSubjectError] = useState('');

  // Forms. `editing` and `examForm` are null while their window is closed.
  const [editing, setEditing] = useState<Task | null>(null);
  const [examForm, setExamForm] = useState<Exam | null>(null);

  // Task list controls
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sort, setSort] = useState('deadline');
  const searchRef = useRef<HTMLInputElement>(null);

  // Calendar
  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const [picked, setPicked] = useState(today);

  // Focus timer
  const [mode, setMode] = useState('Focus');
  const [lengths, setLengths] = useState<Record<string, number>>({ Focus: 25, 'Short break': 5, 'Long break': 15 });
  const [seconds, setSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [timerSubject, setTimerSubject] = useState('General');
  const endRef = useRef(0);
  const duration = lengths[mode];

  // ----- Cloud load and sync -----
  useEffect(() => {
    let live = true;
    (async () => {
      if (!supabase) { setHydrated(true); return; }
      const { data, error } = await supabase.from('student_data').select('data').eq('user_id', user.id).maybeSingle();
      if (!live) return;
      if (error) { setLoadError(error.message); setHydrated(true); return; }
      if (data?.data) {
        const d = data.data as Json;
        setTasks(toTasks(d.tasks));
        setExams(toExams(d.exams));
        setSessions(toSessions(d.sessions));
        setOwnSubjects(toNames(d.subjects));
        if (typeof d.name === 'string') setName(d.name);
        if (typeof d.goal === 'number') setGoal(d.goal);
        if (typeof d.dark === 'boolean') setDark(d.dark);
      }
      setHydrated(true);
    })();
    return () => { live = false; };
  }, [user.id]);

  const pendingRef = useRef<Payload | null>(null);
  const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  // Saves run one at a time, so an older save can never land after a newer one.
  const flush = useCallback(() => {
    saveChainRef.current = saveChainRef.current.then(async () => {
      const payload = pendingRef.current;
      if (!payload || !supabase) return true;
      const { error } = await supabase.from('student_data').upsert({ user_id: user.id, data: payload, updated_at: payload.updated_at }, { onConflict: 'user_id' });
      if (error) { console.error('StudyXL cloud sync failed', error); setSyncError(error.message); return false; }
      if (pendingRef.current === payload) pendingRef.current = null;
      setSyncError('');
      return true;
    }).catch((error: unknown) => { console.error('StudyXL cloud sync failed', error); setSyncError('Network error'); return false; });
    return saveChainRef.current;
  }, [user.id]);

  useEffect(() => {
    if (!hydrated || !supabase || loadError) return;
    const payload: Payload = { tasks, exams, sessions, subjects: ownSubjects, name, goal, dark, updated_at: new Date().toISOString() };
    pendingRef.current = payload;
    try { localStorage.setItem(storeKey + 'backup', JSON.stringify(payload)); } catch (error) { console.warn('Local backup failed', error); }
    const timer = window.setTimeout(() => void flush(), 700);
    return () => clearTimeout(timer);
  }, [hydrated, loadError, tasks, exams, sessions, ownSubjects, name, goal, dark, storeKey, flush]);

  // Save straight away if the tab is hidden or closed inside the 700 ms delay.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [flush]);

  const signOut = async () => {
    if (!(await flush()) && !confirm('Your latest changes have not synced. Sign out anyway?')) return;
    onSignOut();
  };

  // ----- Subjects -----
  // Reads the subject tables if your database has them. If it does not, the app still works.
  useEffect(() => {
    let live = true;
    (async () => {
      if (!supabase) return;
      const [globalResult, customResult] = await Promise.all([
        supabase.from('subjects').select('name').eq('is_active', true).order('sort_order'),
        supabase.from('custom_subjects').select('name').eq('user_id', user.id).order('created_at'),
      ]);
      if (!live) return;
      if (globalResult.data?.length) setBaseSubjects(globalResult.data.map(x => String(x.name)));
      if (customResult.data) setTableSubjects(customResult.data.map(x => String(x.name)));
    })();
    return () => { live = false; };
  }, [user.id]);

  const customSubjects = useMemo(() => mergeSubjects(tableSubjects, ownSubjects), [tableSubjects, ownSubjects]);
  const subjects = useMemo(() => mergeSubjects(baseSubjects, customSubjects), [baseSubjects, customSubjects]);
  const allSubjects = useMemo(() => mergeSubjects(subjects, tasks.map(t => t.subject), sessions.map(s => s.subject)), [subjects, tasks, sessions]);

  const addSubject = () => {
    const clean = subjectName.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (subjects.some(s => s.toLowerCase() === clean.toLowerCase())) { setSubjectError('This subject already exists.'); return; }
    setOwnSubjects(list => [...list, clean]);
    setEditing(t => t && { ...t, subject: clean });
    setSubjectName('');
    setSubjectError('');
  };
  const removeSubject = async (subject: string) => {
    if (!confirm(`Remove the subject "${subject}"? Your tasks and study time are kept.`)) return;
    if (supabase && tableSubjects.includes(subject)) {
      const { data, error } = await supabase.from('custom_subjects').delete().eq('user_id', user.id).eq('name', subject).select('name');
      if (error || !data?.length) { alert('The database did not allow this subject to be removed.'); return; }
      setTableSubjects(list => list.filter(s => s !== subject));
    }
    setOwnSubjects(list => list.filter(s => s !== subject));
  };

  // ----- Tasks -----
  const newTask = (due = today()): Task => ({ id: '', title: '', description: '', subject: 'General', category: 'Study', due, time: '', priority: 'Medium', minutes: 45, repeat: 'none', done: false });
  const saveTask = (e: FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim() || !isRealDate(editing.due)) return;
    const task = { ...editing, title: editing.title.trim(), minutes: Math.min(600, Math.max(5, editing.minutes || 45)) };
    setTasks(list => task.id ? list.map(x => x.id === task.id ? task : x) : [{ ...task, id: uid() }, ...list]);
    setEditing(null);
  };
  const toggleTask = (id: string) => setTasks(list => {
    const task = list.find(t => t.id === id);
    if (!task) return list;
    const done = !task.done;
    // A repeating task creates its next copy only the first time it is completed.
    const repeats = done && !task.spawned && !!task.repeat && task.repeat !== 'none';
    const updated = list.map(t => t.id === id ? { ...t, done, started: false, completedAt: done ? today() : undefined, spawned: t.spawned || repeats } : t);
    if (!repeats) return updated;
    let due = nextDue(task.due, task.repeat!);
    while (due <= today()) due = nextDue(due, task.repeat!);
    return [{ ...task, id: uid(), due, done: false, started: false, completedAt: undefined, spawned: false }, ...updated];
  });
  const startTask = (id: string) => setTasks(list => list.map(t => t.id === id ? { ...t, started: !t.started } : t));
  const removeTask = (id: string) => { if (confirm('Delete this task?')) setTasks(list => list.filter(t => t.id !== id)); };
  const moveTask = (id: string, due: string) => setTasks(list => list.map(t => t.id === id ? { ...t, due } : t));

  // ----- Exams -----
  const saveExam = (e: FormEvent) => {
    e.preventDefault();
    if (!examForm || !examForm.name.trim() || !isRealDate(examForm.date)) return;
    const exam = { ...examForm, name: examForm.name.trim() };
    setExams(list => exam.id ? list.map(x => x.id === exam.id ? exam : x) : [...list, { ...exam, id: uid() }]);
    setExamForm(null);
  };

  // ----- Focus timer -----
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endRef.current - Date.now()) / 1000));
      setSeconds(left);
      if (left > 0) return;
      window.clearInterval(id);
      setRunning(false);
      if (mode === 'Focus') setSessions(list => [...list, { id: uid(), date: today(), minutes: duration, subject: timerSubject }]);
      notify(mode === 'Focus' ? 'Focus session complete. Take a well-earned break.' : 'Break finished. Ready to focus?');
    }, 250);
    return () => window.clearInterval(id);
  }, [running, mode, duration, timerSubject]);

  const startTimer = () => {
    const remaining = seconds > 0 ? seconds : duration * 60;
    endRef.current = Date.now() + remaining * 1000;
    setSeconds(remaining);
    setRunning(true);
    askForNotifications();
  };
  const chooseMode = (next: string) => { setRunning(false); setMode(next); setSeconds(lengths[next] * 60); };
  const changeLength = (value: number) => {
    const minutes = Math.min(180, Math.max(1, Math.round(value) || 1));
    setLengths(l => ({ ...l, [mode]: minutes }));
    setSeconds(minutes * 60);
  };
  const focusOn = (subject?: string) => {
    setPage('Focus Room');
    if (!running) { setMode('Focus'); setSeconds(lengths.Focus * 60); if (subject) setTimerSubject(subject); }
  };
  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  // ----- Derived values -----
  const minutesOn = (date: string) => sessions.filter(s => s.date === date).reduce((a, s) => a + s.minutes, 0);
  const todayTasks = tasks.filter(t => t.due === today());
  const todayDone = todayTasks.filter(t => t.done).length;
  const openToday = todayTasks.filter(t => !t.done).sort((a, b) => PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority));
  const overdue = tasks.filter(t => !t.done && t.due < today());
  const pending = tasks.filter(t => !t.done);
  const minutesToday = minutesOn(today());
  const totalMinutes = sessions.reduce((a, s) => a + s.minutes, 0);
  const percent = todayTasks.length ? Math.round(todayDone / todayTasks.length * 100) : 0;
  const goalPercent = Math.min(100, Math.round(minutesToday / (goal * 60) * 100));
  // Score: 60% today's tasks + 40% daily goal. With no tasks today it is the goal alone.
  const score = todayTasks.length ? Math.round(percent * 0.6 + goalPercent * 0.4) : goalPercent;
  const activeDates = new Set([
    ...sessions.filter(s => s.minutes > 0).map(s => s.date),
    ...tasks.filter(t => t.done && t.completedAt).map(t => t.completedAt as string),
  ]);
  const streak = streaks(activeDates);
  const last7 = Array.from({ length: 7 }, (_, i) => daysAgo(6 - i));
  const activeThisWeek = last7.filter(d => activeDates.has(d)).length;
  const maxWeek = Math.max(...last7.map(minutesOn), 1);
  const upcoming = exams.filter(e => e.date >= today()).sort((a, b) => a.date.localeCompare(b.date));
  const daysLeft = (d: string) => Math.round((new Date(d + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 86400000);
  const deadlines = [
    ...pending.filter(t => t.due >= today()).map(t => ({ id: t.id, title: t.title, date: t.due, kind: t.subject })),
    ...upcoming.map(e => ({ id: e.id, title: e.name, date: e.date, kind: 'Examination' })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  const subjectStats = allSubjects.map(subject => {
    const own = tasks.filter(t => t.subject === subject);
    const done = own.filter(t => t.done).length;
    return {
      subject, done, total: own.length,
      percent: own.length ? Math.round(done / own.length * 100) : 0,
      minutes: sessions.filter(s => s.subject === subject).reduce((a, s) => a + s.minutes, 0),
    };
  });
  const usedSubjects = subjectStats.filter(s => s.total || s.minutes);
  const doneCount = tasks.filter(t => t.done).length;
  const achievements = [
    { title: 'First step', text: 'Complete 1 task', now: doneCount, need: 1 },
    { title: 'Task master', text: 'Complete 50 tasks', now: doneCount, need: 50 },
    { title: 'First focus', text: 'Finish 1 focus session', now: sessions.length, need: 1 },
    { title: '10 focus hours', text: 'Study 600 minutes with the timer', now: totalMinutes, need: 600 },
    { title: '3 day streak', text: 'Study 3 days in a row', now: streak.longest, need: 3 },
    { title: '7 day streak', text: 'Study 7 days in a row', now: streak.longest, need: 7 },
    { title: '30 day streak', text: 'Study 30 days in a row', now: streak.longest, need: 30 },
  ];

  const filtered = tasks.filter(t =>
    (filter === 'All' || (filter === 'Completed' ? t.done : filter === 'Pending' ? !t.done : filter === 'In progress' ? !t.done && !!t.started : filter === 'Overdue' ? !t.done && t.due < today() : t.priority === filter)) &&
    (!subjectFilter || t.subject === subjectFilter) &&
    (!categoryFilter || (t.category || 'Study') === categoryFilter) &&
    `${t.title} ${t.subject} ${t.description ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()),
  ).sort((a, b) => filter === 'Completed' ? (b.completedAt ?? '').localeCompare(a.completedAt ?? '')
    : sort === 'priority' ? PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority) || a.due.localeCompare(b.due)
    : Number(a.done) - Number(b.done) || a.due.localeCompare(b.due));

  // ----- Calendar helpers -----
  const pickedDate = new Date(picked + 'T00:00:00');
  const weekStart = addDays(picked, -pickedDate.getDay());
  const monthStart = picked.slice(0, 8) + '01';
  const calendarDays = view === 'month'
    ? Array.from({ length: new Date(pickedDate.getFullYear(), pickedDate.getMonth() + 1, 0).getDate() }, (_, i) => addDays(monthStart, i))
    : view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)) : [];
  const step = (direction: number) => setPicked(view === 'month' ? addMonths(picked, direction) : addDays(picked, direction * (view === 'week' ? 7 : 1)));
  const agenda = tasks.filter(t => t.due === picked).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  const agendaExams = exams.filter(e => e.date === picked);

  // ----- Shortcuts, reminders and backup -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Escape') { setEditing(null); setExamForm(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const remind = async () => {
    if (!('Notification' in window)) { alert('This browser does not support notifications.'); return; }
    if (Notification.permission === 'default') await Notification.requestPermission();
    const message = `${openToday.length} task(s) due today, ${overdue.length} overdue.${upcoming[0] ? ` ${upcoming[0].name} in ${daysLeft(upcoming[0].date)} day(s).` : ''}`;
    if (Notification.permission === 'granted') notify(message); else alert(message);
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify({ tasks, exams, sessions, subjects: ownSubjects, name, goal }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'studyxl-backup.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importData = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(String(reader.result)) as Json;
        if (!Array.isArray(d.tasks) && !Array.isArray(d.exams) && !Array.isArray(d.sessions)) throw new Error('Not a StudyXL backup');
        if (!confirm('Importing replaces your current data with the backup. Continue?')) return;
        if (Array.isArray(d.tasks)) setTasks(toTasks(d.tasks));
        if (Array.isArray(d.exams)) setExams(toExams(d.exams));
        if (Array.isArray(d.sessions)) setSessions(toSessions(d.sessions));
        if (Array.isArray(d.subjects)) setOwnSubjects(toNames(d.subjects));
        if (typeof d.name === 'string') setName(d.name);
        if (typeof d.goal === 'number') setGoal(d.goal);
      } catch { alert('That backup file could not be read.'); }
    };
    reader.onerror = () => alert('That backup file could not be read.');
    reader.readAsText(file);
  };

  if (loadError) return <div className="auth-shell"><div className="auth-card"><h1>We couldn't load your workspace.</h1><p>{loadError}</p><p>Please check your connection and refresh. Your saved cloud data has not been overwritten.</p><button className="add-btn" onClick={() => window.location.reload()}>Try again</button></div></div>;
  if (!hydrated) return <div className="auth-shell"><div className="auth-card"><div className="brand-mark"><GraduationCap /></div><h1>Loading your StudyXL workspace…</h1><p>Your personal study data is syncing securely.</p></div></div>;

  const nav = [
    { name: 'Dashboard', icon: LayoutDashboard }, { name: 'My Planner', icon: CalendarDays }, { name: 'My Tasks', icon: ListTodo },
    { name: 'Focus Room', icon: Timer }, { name: 'My Subjects', icon: BookOpen }, { name: 'Examinations', icon: GraduationCap },
    { name: 'My Analytics', icon: TrendingUp }, { name: 'Achievements', icon: Trophy }, { name: 'Settings', icon: Settings },
    ...(profile.role === 'admin' ? [{ name: 'Admin', icon: Activity }] : []),
  ];
  const rows = (list: Task[]) => list.map(t => <TaskRow key={t.id} task={t} toggle={() => toggleTask(t.id)} start={() => startTask(t.id)} edit={() => setEditing({ ...newTask(), ...t })} remove={() => removeTask(t.id)} />);
  const weekChart = <div className="panel"><div className="panel-heading"><div><h2>Last 7 days</h2><p>Focus minutes per day</p></div><Activity size={18} /></div><div className="bar-chart">{last7.map(d => <div key={d}><span>{minutesOn(d)}</span><i style={{ height: `${Math.max(2, minutesOn(d) / maxWeek * 75)}%` }} /><span>{niceDate(d, { weekday: 'short' })}</span></div>)}</div></div>;
  const subjectProgress = <div className="panel"><div className="panel-heading"><div><h2>Subject progress</h2><p>Completed tasks and focus time</p></div><BookOpen size={18} /></div>{usedSubjects.length ? usedSubjects.map(s => <div className="meter" key={s.subject}><p><b>{s.subject}</b><span>{s.done}/{s.total} tasks · {hoursText(s.minutes)}</span></p><div className="progress-track"><div className="progress-fill purple-fill" style={{ width: s.percent + '%' }} /></div></div>) : <div className="muted">Add a task or finish a focus session to see progress.</div>}</div>;

  return <div className={dark ? 'app dark' : 'app light'}>
    <style>{EXTRA_CSS}</style>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><GraduationCap size={22} /></div><span>StudyXL.in</span><span className="beta">STUDENT</span></div>
      <div className="workspace"><div className="avatar">{name.slice(0, 1).toUpperCase()}</div><div><b>{name}</b><small>{profile.role === 'admin' ? 'Administrator' : 'Student workspace'}</small></div></div>
      <nav>{nav.map(n => <button key={n.name} title={n.name} className={page === n.name ? 'nav-item active' : 'nav-item'} onClick={() => setPage(n.name)}><n.icon size={18} /><span>{n.name}</span></button>)}
        <button className="nav-item" title="Sign out" onClick={signOut}><X size={18} /><span>Sign out</span></button>
      </nav>
      <div className="sidebar-bottom"><div className="streak-card"><div className="streak-top"><Flame size={16} /><span>Study streak</span><b>{streak.current} day(s)</b></div><div className="streak-dots">{last7.map(d => <span key={d} className={activeDates.has(d) ? 'filled' : ''}>{niceDate(d, { weekday: 'narrow' })}</span>)}</div><small>Longest: {streak.longest} day(s)</small></div></div>
    </aside>

    <main className="main">
      <header className="topbar">
        <div className="breadcrumb">Workspace <span>/</span> <b>{page}</b></div>
        <div className="top-actions">
          <div className="searchbox"><Search size={16} /><input ref={searchRef} aria-label="Search tasks" placeholder="Search tasks..." value={search} onChange={e => { setSearch(e.target.value); if (e.target.value) setPage('My Tasks'); }} /><kbd>⌘ K</kbd></div>
          <button className="icon-btn" title="Toggle theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          <button className="icon-btn" title="Reminders" onClick={() => void remind()}><Bell size={18} /></button>
          <button className="add-btn" onClick={() => setEditing(newTask())}><Plus size={17} /> New task</button>
        </div>
      </header>
      {syncError && <p className="auth-message" role="alert" style={{ margin: '12px 24px' }}>Changes not synced: {syncError} <button className="text-btn" onClick={() => void flush()}>Retry</button></p>}

      {page === 'Dashboard' && <section className="content">
        <PageTitle eyebrow={niceDate(today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()} title={`Welcome, ${name}.`} sub="A little progress each day adds up." />
        <div className="quick">
          <button className="outline-btn" onClick={() => setEditing(newTask())}><Plus size={15} /> Add task</button>
          <button className="outline-btn" onClick={() => focusOn()}><Timer size={15} /> Start focus</button>
          <button className="outline-btn" onClick={() => setExamForm({ id: '', name: '', date: today(), subject: 'General', progress: 0 })}><GraduationCap size={15} /> Add exam</button>
          <button className="outline-btn" onClick={() => setPage('My Planner')}><CalendarDays size={15} /> Open planner</button>
        </div>
        <div className="stats-grid four">
          <Stat label="Today's tasks" value={`${todayDone}/${todayTasks.length}`} foot={`${pending.length} pending in total · ${overdue.length} overdue`} />
          <Stat label="Studied today" value={hoursText(minutesToday)} foot={`${goalPercent}% of your ${goal} hour goal`} />
          <Stat label="Productivity score" value={`${score}`} foot="Today's tasks and study goal" />
          <Stat label="Current streak" value={`${streak.current}`} foot={`${activeThisWeek} of the last 7 days active`} />
        </div>
        <div className="two-col">{weekChart}{subjectProgress}</div>
        <div className="two-col">
          <div className="panel"><div className="panel-heading"><div><h2>Today and overdue</h2><p>Highest priority first</p></div><button className="text-btn" onClick={() => setPage('My Tasks')}>View all <ArrowUpRight size={14} /></button></div>{rows([...overdue, ...openToday])}{!overdue.length && !openToday.length && <div className="empty-state"><CheckCircle2 size={26} /><b>Nothing pending for today.</b></div>}</div>
          <div className="panel"><div className="panel-heading"><div><h2>Upcoming deadlines</h2><p>Tasks and examinations</p></div><Target size={18} /></div>{deadlines.map(d => <div className="session-row" key={d.id}><div className="stat-icon orange"><Clock3 size={16} /></div><div><b>{d.title}</b><small>{d.kind} · {niceDate(d.date)}</small></div><strong>{daysLeft(d.date) === 0 ? 'Today' : `${daysLeft(d.date)}d`}</strong></div>)}{!deadlines.length && <div className="muted">No upcoming deadlines.</div>}</div>
        </div>
      </section>}

      {page === 'My Planner' && <section className="content">
        <PageTitle eyebrow="STUDY TIMETABLE" title="My planner" sub="Pick a day. On a computer you can drag a task to another date." action={<button className="add-btn" onClick={() => setEditing(newTask(picked))}><Plus size={16} /> Schedule</button>} />
        <div className="panel" style={{ marginBottom: 15 }}>
          <div className="toolbar">
            <h2>{niceDate(picked, view === 'day' ? { day: 'numeric', month: 'long', year: 'numeric' } : { month: 'long', year: 'numeric' })}</h2>
            {(['month', 'week', 'day'] as const).map(v => <button key={v} className={view === v ? 'filter active-filter' : 'filter'} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}
            <button className="filter" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft size={13} /></button>
            <button className="filter" onClick={() => setPicked(today())}>Today</button>
            <button className="filter" aria-label="Next" onClick={() => step(1)}><ChevronRight size={13} /></button>
          </div>
          {view !== 'day' && <div className="cal">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <b key={d}>{d}</b>)}
            {view === 'month' && Array.from({ length: new Date(monthStart + 'T00:00:00').getDay() }, (_, i) => <span key={i} />)}
            {calendarDays.map(d => <button key={d} className={`day ${view === 'week' ? 'week' : ''} ${d === today() ? 'now' : ''} ${d === picked ? 'picked' : ''}`} onClick={() => setPicked(d)} onDragOver={e => e.preventDefault()} onDrop={e => { const id = e.dataTransfer.getData('text/plain'); if (tasks.some(t => t.id === id)) moveTask(id, d); }}>
              {Number(d.slice(8))}
              {exams.filter(x => x.date === d).map(x => <span className="chip exam" key={x.id}>{x.name}</span>)}
              {tasks.filter(t => t.due === d && !t.done).slice(0, view === 'week' ? 6 : 2).map(t => <span className="chip" key={t.id} draggable onDragStart={e => e.dataTransfer.setData('text/plain', t.id)}>{t.time} {t.title}</span>)}
            </button>)}
          </div>}
        </div>
        <div className="two-col">
          <div className="panel"><div className="panel-heading"><div><h2>{niceDate(picked, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><p>{hoursText(agenda.reduce((a, t) => a + t.minutes, 0))} planned</p></div></div>{agendaExams.map(e => <div className="session-row" key={e.id}><div className="stat-icon orange"><GraduationCap size={16} /></div><div><b>{e.name}</b><small>Examination · {e.subject}</small></div></div>)}{rows(agenda)}{!agenda.length && !agendaExams.length && <div className="empty-state"><CalendarDays size={26} /><b>Nothing scheduled.</b><button className="text-btn" onClick={() => setEditing(newTask(picked))}>Add a study session</button></div>}</div>
          <div className="panel planner-goal"><h2>Daily study goal</h2><p>Choose a target you can keep.</p><div className="goal-number">{goal}<small> hours / day</small></div><input type="range" min="1" max="12" value={goal} onChange={e => setGoal(Number(e.target.value))} /><div className="goal-range"><span>1 hour</span><span>12 hours</span></div></div>
        </div>
      </section>}

      {page === 'My Tasks' && <section className="content">
        <PageTitle eyebrow="YOUR WORKSPACE" title="My tasks" sub={`${pending.length} pending · ${doneCount} completed`} action={<button className="add-btn" onClick={() => setEditing(newTask())}><Plus size={16} /> New task</button>} />
        <div className="panel full-panel">
          <div className="toolbar">
            <input className="field" aria-label="Search tasks" placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} />
            <select className="field" aria-label="Subject" value={subjectFilter} onChange={e => setSubjectFilter(e.target.value)}><option value="">All subjects</option>{allSubjects.map(x => <option key={x}>{x}</option>)}</select>
            <select className="field" aria-label="Category" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="">All categories</option>{CATEGORIES.map(x => <option key={x}>{x}</option>)}</select>
            <select className="field" aria-label="Sort" value={sort} onChange={e => setSort(e.target.value)}><option value="deadline">Sort by deadline</option><option value="priority">Sort by priority</option></select>
          </div>
          <div className="filter-row">{['All', 'Pending', 'In progress', 'Overdue', 'Completed', ...PRIORITY_ORDER].map(f => <button key={f} className={filter === f ? 'filter active-filter' : 'filter'} onClick={() => setFilter(f)}>{f}</button>)}</div>
          {rows(filtered)}
          {!filtered.length && <div className="empty-state"><ListTodo size={28} /><b>No tasks found</b><span>Try another filter or create a new task.</span></div>}
        </div>
      </section>}

      {page === 'Focus Room' && <section className="content focus-page">
        <PageTitle eyebrow="DEEP WORK" title="Focus Room" sub={`Today: ${hoursText(minutesToday)} in ${sessions.filter(s => s.date === today()).length} session(s). Keep this tab open while the timer runs.`} />
        <div className="timer-panel panel">
          <div className="timer-tabs">{Object.keys(lengths).map(m => <button key={m} className={mode === m ? 'timer-tab selected' : 'timer-tab'} onClick={() => chooseMode(m)}>{m}</button>)}</div>
          <div className="timer-ring" style={{ '--progress': `${100 - seconds / (duration * 60) * 100}%` } as CSSProperties}><div className="timer-inner"><span>{mode === 'Focus' ? 'TIME TO FOCUS' : 'TAKE A BREATHER'}</span><strong>{mmss}</strong><small>{running ? 'Session in progress' : 'Ready when you are'}</small></div></div>
          <div className="timer-controls"><button className="add-btn timer-start" onClick={running ? () => setRunning(false) : startTimer}>{running ? 'Pause' : seconds > 0 && seconds < duration * 60 ? 'Resume' : 'Start'}</button><button className="outline-btn" onClick={() => { setRunning(false); setSeconds(duration * 60); }}>Reset</button></div>
          <div className="timer-settings"><label>Minutes (1–180)<input className="field" type="number" min="1" max="180" key={mode} defaultValue={duration} disabled={running} onBlur={e => { const v = Number(e.target.value); if (v !== duration) changeLength(v); e.target.value = String(Math.min(180, Math.max(1, Math.round(v) || 1))); }} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} /></label><label>Studying<select value={timerSubject} disabled={running} onChange={e => setTimerSubject(e.target.value)}>{mergeSubjects(subjects, [timerSubject]).map(x => <option key={x}>{x}</option>)}</select></label></div>
        </div>
        <div className="panel full-panel" style={{ marginTop: 15 }}><div className="panel-heading"><div><h2>Session history</h2><p>Latest 20 completed focus sessions</p></div></div>{sessions.slice(-20).reverse().map(s => <div className="session-row" key={s.id}><div className="stat-icon blue"><Timer size={16} /></div><div><b>{s.subject}</b><small>{niceDate(s.date)}</small></div><strong>{s.minutes} min</strong></div>)}{!sessions.length && <div className="muted">Complete a focus session to see it here.</div>}</div>
      </section>}

      {page === 'My Subjects' && <section className="content">
        <PageTitle eyebrow="LEARNING SPACE" title="My subjects" sub="Add your own subjects and track each one." />
        <div className="toolbar"><input className="field" maxLength={60} placeholder="New subject name" value={subjectName} onChange={e => { setSubjectName(e.target.value); setSubjectError(''); }} onKeyDown={e => e.key === 'Enter' && addSubject()} /><button className="add-btn" onClick={addSubject} disabled={!subjectName.trim()}><Plus size={15} /> Add subject</button>{subjectError && <span role="alert" style={{ color: '#ef8585', fontSize: 11 }}>{subjectError}</span>}</div>
        <div className="subject-grid">{subjectStats.map((s, i) => <div className="panel subject-card" key={s.subject}>
          <div className={'subject-symbol s' + (i % 6)}><BookOpen size={19} /></div><h3>{s.subject}</h3><p>{s.done}/{s.total} tasks · {hoursText(s.minutes)}</p>
          <div className="progress-track" style={{ marginBottom: 12 }}><div className="progress-fill purple-fill" style={{ width: s.percent + '%' }} /></div>
          <button className="text-btn" onClick={() => { setPage('My Tasks'); setFilter('All'); setSearch(''); setCategoryFilter(''); setSubjectFilter(s.subject); }}>Tasks <ArrowUpRight size={13} /></button>
          <button className="text-btn" onClick={() => focusOn(s.subject)}>Focus <Play size={12} /></button>
          {customSubjects.includes(s.subject) && <button className="row-btn" title="Remove subject" onClick={() => void removeSubject(s.subject)}><Trash2 size={14} /></button>}
        </div>)}</div>
      </section>}

      {page === 'Examinations' && <section className="content">
        <PageTitle eyebrow="STAY AHEAD" title="Examinations" sub="Keep every important date in sight." action={<button className="add-btn" onClick={() => setExamForm({ id: '', name: '', date: today(), subject: 'General', progress: 0 })}><Plus size={16} /> Add exam</button>} />
        <div className="exam-cards">{[...exams].sort((a, b) => a.date.localeCompare(b.date)).map(e => <div className="panel exam-big" key={e.id}>
          <div className="exam-big-top"><div className="stat-icon orange"><GraduationCap size={18} /></div><div style={{ display: 'flex' }}><button className="row-btn" title="Edit exam" onClick={() => setExamForm(e)}><Pencil size={15} /></button><button className="row-btn" title="Delete exam" onClick={() => { if (confirm('Delete this examination?')) setExams(list => list.filter(x => x.id !== e.id)); }}><Trash2 size={15} /></button></div></div>
          <span className="eyebrow">{e.subject}</span><h2>{e.name}</h2><div className="exam-count"><b>{Math.abs(daysLeft(e.date))}</b><span>{daysLeft(e.date) < 0 ? 'days ago' : 'days remaining'}</span></div>
          <label>Preparation progress <b>{e.progress}%</b></label><input type="range" min="0" max="100" value={e.progress} onChange={ev => setExams(list => list.map(x => x.id === e.id ? { ...x, progress: Number(ev.target.value) } : x))} />
          <div className="exam-date-label"><CalendarDays size={14} />{niceDate(e.date, { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        </div>)}{!exams.length && <div className="panel empty-state"><GraduationCap size={28} /><b>No examinations yet</b><span>Add your first exam to start the countdown.</span></div>}</div>
      </section>}

      {page === 'My Analytics' && <section className="content">
        <PageTitle eyebrow="YOUR JOURNEY" title="My analytics" sub="Look back at how far you've come." />
        <div className="stats-grid four">
          <Stat label="Total focus time" value={hoursText(totalMinutes)} foot={`${sessions.length} sessions`} />
          <Stat label="Tasks completed" value={`${doneCount}`} foot={`Of ${tasks.length} tasks`} />
          <Stat label="Longest streak" value={`${streak.longest}`} foot="Days in a row" />
          <Stat label="This week" value={hoursText(last7.reduce((a, d) => a + minutesOn(d), 0))} foot={`${activeThisWeek} active days`} />
        </div>
        <div className="two-col">{weekChart}{subjectProgress}</div>
      </section>}

      {page === 'Achievements' && <section className="content">
        <PageTitle eyebrow="MILESTONES" title="Achievements" sub={`${achievements.filter(a => a.now >= a.need).length} of ${achievements.length} earned`} />
        <div className="subject-grid">{achievements.map(a => <div key={a.title} className={a.now >= a.need ? 'panel subject-card badge earned' : 'panel subject-card badge'}><div className="subject-symbol"><Trophy size={19} /></div><h3>{a.title}</h3><p>{a.text}</p><div className="progress-track"><div className="progress-fill purple-fill" style={{ width: Math.min(100, a.now / a.need * 100) + '%' }} /></div></div>)}</div>
      </section>}

      {page === 'Admin' && profile.role === 'admin' && <AdminPanel />}

      {page === 'Settings' && <section className="content">
        <PageTitle eyebrow="MAKE IT YOURS" title="Settings" sub="A workspace that works the way you do." />
        <div className="panel settings-panel">
          <h2>Profile</h2>
          <label>Your name<input value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Daily study goal<select value={goal} onChange={e => setGoal(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option value={i + 1} key={i}>{i + 1} hours</option>)}</select></label>
          <div className="settings-divider" /><h2>Appearance</h2>
          <button className="outline-btn" onClick={() => setDark(!dark)}>{dark ? <Sun size={16} /> : <Moon size={16} />} Switch to {dark ? 'light' : 'dark'} mode</button>
          <div className="settings-divider" /><h2>Your data</h2>
          <p className="subtext">Your data syncs to your StudyXL account. Export a backup regularly.</p>
          <div className="settings-actions">
            <button className="outline-btn" onClick={exportData}><Download size={16} /> Export backup</button>
            <label className="outline-btn upload-btn">Import backup<input type="file" accept="application/json" onChange={e => { const file = e.target.files?.[0]; if (file) importData(file); e.target.value = ''; }} /></label>
            <button className="danger-btn" onClick={() => { if (confirm('Delete all tasks, exams and focus sessions from your StudyXL account? This cannot be undone.')) { setTasks([]); setExams([]); setSessions([]); } }}><Trash2 size={15} /> Delete activity data</button>
          </div>
        </div>
        <div className="about-line">StudyXL.in · Version 1.2.0 · Built for your next chapter.</div>
      </section>}

      <footer className="site-footer">
        <span>Developed by <strong>Kuldeep Singh Charan</strong></span>
        <a href="https://www.instagram.com/kuldeepsinghh69/" target="_blank" rel="noopener noreferrer">Instagram @kuldeepsinghh69 ↗</a>
      </footer>
    </main>

    {editing && <div className="modal-backdrop" onClick={() => setEditing(null)}>
      <form className="modal" role="dialog" aria-modal="true" aria-label="Task" onClick={e => e.stopPropagation()} onSubmit={saveTask}>
        <div className="modal-head"><h2>{editing.id ? 'Edit task' : 'Create a task'}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={() => setEditing(null)}><X size={18} /></button></div>
        <label>Task name<input autoFocus required value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} /></label>
        <label>Description<textarea rows={3} maxLength={1000} value={editing.description ?? ''} onChange={e => setEditing({ ...editing, description: e.target.value })} /></label>
        <div className="form-two">
          <label>Subject<select value={editing.subject} onChange={e => setEditing({ ...editing, subject: e.target.value })}>{mergeSubjects(subjects, [editing.subject]).map(s => <option key={s}>{s}</option>)}</select></label>
          <label>Category<select value={editing.category || 'Study'} onChange={e => setEditing({ ...editing, category: e.target.value })}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Due date<input type="date" required value={editing.due} onChange={e => setEditing({ ...editing, due: e.target.value })} /></label>
          <label>Start time (optional)<input type="time" value={editing.time ?? ''} onChange={e => setEditing({ ...editing, time: e.target.value })} /></label>
          <label>Priority<select value={editing.priority} onChange={e => setEditing({ ...editing, priority: e.target.value as Priority })}>{PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></label>
          <label>Minutes<input type="number" min="5" max="600" value={editing.minutes || ''} onChange={e => setEditing({ ...editing, minutes: Number(e.target.value) })} /></label>
          <label>Repeat<select value={editing.repeat ?? 'none'} onChange={e => setEditing({ ...editing, repeat: e.target.value as Repeat })}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
          <label>Or add a subject<input maxLength={60} placeholder="Type and press Enter" value={subjectName} onChange={e => { setSubjectName(e.target.value); setSubjectError(''); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSubject(); } }} /></label>
        </div>
        {subjectError && <span role="alert" style={{ color: '#ef8585', fontSize: 11 }}>{subjectError}</span>}
        <div className="modal-actions"><button type="button" className="outline-btn" onClick={() => setEditing(null)}>Cancel</button><button className="add-btn">{editing.id ? 'Save changes' : 'Create task'}</button></div>
      </form>
    </div>}

    {examForm && <div className="modal-backdrop" onClick={() => setExamForm(null)}>
      <form className="modal" role="dialog" aria-modal="true" aria-label="Examination" onClick={e => e.stopPropagation()} onSubmit={saveExam}>
        <div className="modal-head"><h2>{examForm.id ? 'Edit examination' : 'Add examination'}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={() => setExamForm(null)}><X size={18} /></button></div>
        <label>Examination name<input autoFocus required value={examForm.name} onChange={e => setExamForm({ ...examForm, name: e.target.value })} /></label>
        <div className="form-two">
          <label>Date<input type="date" required value={examForm.date} onChange={e => setExamForm({ ...examForm, date: e.target.value })} /></label>
          <label>Subject<select value={examForm.subject} onChange={e => setExamForm({ ...examForm, subject: e.target.value })}>{mergeSubjects(subjects, [examForm.subject]).map(s => <option key={s}>{s}</option>)}</select></label>
        </div>
        <div className="modal-actions"><button type="button" className="outline-btn" onClick={() => setExamForm(null)}>Cancel</button><button className="add-btn">Save exam</button></div>
      </form>
    </div>}
  </div>;
}

function Stat({ label, value, foot }: { label: string; value: string; foot: string }) {
  return <div className="stat-card"><div className="stat-head">{label}</div><div className="stat-value">{value}</div><div className="stat-foot">{foot}</div></div>;
}

function TaskRow({ task, toggle, start, edit, remove }: { task: Task; toggle: () => void; start: () => void; edit: () => void; remove: () => void }) {
  const late = !task.done && task.due < today();
  return <div className={'task-row ' + (task.done ? 'task-done' : '')}>
    <button className={'check-circle ' + (task.done ? 'checked' : '')} aria-label={task.done ? 'Mark as not done' : 'Mark as done'} onClick={toggle}>{task.done && <Check size={13} />}</button>
    <div className="task-main">
      <b>{task.title}</b>
      <div className="task-meta">
        <span>{task.subject}</span><i />
        <span style={late ? { color: '#ef8585' } : undefined}>{task.due === today() ? 'Today' : niceDate(task.due)} {task.time}</span><i />
        <span>{task.minutes}m{task.repeat && task.repeat !== 'none' ? ` · ${task.repeat}` : ''}{task.started && !task.done ? ' · in progress' : ''}</span>
      </div>
      {task.description && <p className="task-note">{task.description}</p>}
    </div>
    <span className={'priority-tag ' + task.priority.toLowerCase()}>{task.priority}</span>
    {!task.done && <button className={task.started ? 'row-btn on' : 'row-btn'} title={task.started ? 'Stop' : 'Start'} onClick={start}><Play size={14} /></button>}
    <button className="row-btn" title="Edit task" onClick={edit}><Pencil size={14} /></button>
    <button className="row-btn" title="Delete task" onClick={remove}><Trash2 size={14} /></button>
  </div>;
}

function PageTitle({ eyebrow, title, sub, action }: { eyebrow: string; title: string; sub: string; action?: ReactNode }) {
  return <div className="page-title-row"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p className="subtext">{sub}</p></div>{action}</div>;
}

function AdminPanel() {
 const [stats, setStats] = useState<AdminStats | null>(null);
 const [students, setStudents] = useState<AdminStudent[]>([]);
 const [busy, setBusy] = useState(true);
 const [error, setError] = useState('');
 useEffect(() => {
  let live = true;
  (async () => {
   if (!supabase) { setError('Supabase is not configured.'); setBusy(false); return; }
   const [a, b] = await Promise.all([supabase.rpc('studyxl_admin_stats'), supabase.rpc('studyxl_admin_students')]);
   if (!live) return;
   if (a.error || b.error) setError(a.error?.message || b.error?.message || 'Could not load admin data');
   else { setStats(a.data as AdminStats); setStudents((b.data ?? []) as AdminStudent[]); }
   setBusy(false);
  })();
  return () => { live = false; };
 }, []);
 return <section className="content"><PageTitle eyebrow="CONTROL CENTRE" title="StudyXL administration" sub="Monitor the student community and platform activity."/><div className="stats-grid"><div className="stat-card"><div className="stat-head">Registered students</div><div className="stat-value">{stats?.students??'—'}</div><div className="stat-foot">All registered accounts</div></div><div className="stat-card"><div className="stat-head">Student workspaces</div><div className="stat-value">{stats?.workspaces??'—'}</div><div className="stat-foot">Cloud-synced profiles</div></div><div className="stat-card"><div className="stat-head">Tasks created</div><div className="stat-value">{stats?.tasks??'—'}</div><div className="stat-foot">Across all student accounts</div></div></div><div className="panel full-panel"><div className="panel-heading"><div><h2>Student directory</h2><p>Account overview. Private task content is not shown to admins.</p></div><GraduationCap/></div>{busy?<p>Loading student data…</p>:error?<p>{error}</p>:!students.length?<p>No students found.</p>:students.map(st=><div className="session-row" key={st.id}><div className="avatar">{(st.display_name||'S').slice(0,1).toUpperCase()}</div><div><b>{st.display_name||'Student'}</b><small>{st.email} · Joined {new Date(st.created_at).toLocaleDateString()}</small></div><strong>{st.role}</strong></div>)}</div></section>
}

function AuthScreen() {
 const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('signup');
 const [email, setEmail] = useState('');
 const [password, setPassword] = useState('');
 const [displayName, setDisplayName] = useState('');
 const [busy, setBusy] = useState(false);
 const [message, setMessage] = useState('');
 const switchMode = (next: 'login' | 'signup' | 'reset') => { setMode(next); setMessage(''); };

 const submit = async (e: FormEvent) => {
  e.preventDefault();
  if (!supabase) { setMessage('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your deployment environment, then redeploy.'); return; }
  setBusy(true);
  setMessage('');
  try {
   if (mode === 'signup') {
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: displayName.trim() } } });
    if (error) throw error;
    setMessage('Account created. Check your email to confirm your address, then sign in.');
    setMode('login');
   } else if (mode === 'login') {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
   } else {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    if (error) throw error;
    setMessage('Password reset link sent. Check your inbox.');
   }
  } catch (err) {
   setMessage(err instanceof Error ? err.message : 'Something went wrong.');
  } finally {
   setBusy(false);
  }
 };

  return <div className="auth-shell"><div className="auth-card"><div className="auth-brand"><div className="brand-mark"><GraduationCap size={24}/></div><div><b>StudyXL.in</b><small>Plan smarter. Study better.</small></div></div><span className="eyebrow">YOUR STUDY SPACE</span><h1>{mode==='signup'?'Build your best study routine.':mode==='login'?'Welcome back.':'Reset your password.'}</h1><p className="subtext">{mode==='signup'?'Create a free account and keep your tasks, exams and progress in sync.':'Sign in to continue to your personal workspace.'}</p><form onSubmit={submit}>{mode==='signup'&&<label>Your name<input required value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Your name"/></label>}<label>Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>{mode!=='reset'&&<label>Password<input type="password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>}<button className="add-btn auth-submit" disabled={busy}>{busy?'Please wait…':mode==='signup'?'Create free account':mode==='login'?'Sign in':'Send reset link'}</button></form>{message&&<p className="auth-message">{message}</p>}<div className="auth-links">{mode==='login'?<><button onClick={()=>switchMode('signup')}>Create account</button><button onClick={()=>switchMode('reset')}>Forgot password?</button></>:<button onClick={()=>switchMode('login')}>Already have an account? Sign in</button>}</div><small className="auth-legal">By continuing, you agree to use StudyXL responsibly. Keep your password private.</small></div></div>
}

function NewPasswordScreen({ onDone }: { onDone: () => void }) {
 const [password, setPassword] = useState('');
 const [busy, setBusy] = useState(false);
 const [message, setMessage] = useState('');
 const submit = async (e: FormEvent) => {
  e.preventDefault();
  if (!supabase) return;
  setBusy(true);
  setMessage('');
  const { error } = await supabase.auth.updateUser({ password });
  setBusy(false);
  if (error) setMessage(error.message);
  else onDone();
 };
 return <div className="auth-shell"><div className="auth-card"><span className="eyebrow">ACCOUNT RECOVERY</span><h1>Choose a new password.</h1><form onSubmit={submit}><label>New password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters"/></label><button className="add-btn auth-submit" disabled={busy}>{busy ? 'Please wait…' : 'Save password'}</button></form>{message && <p className="auth-message">{message}</p>}<div className="auth-links"><button onClick={onDone}>Skip for now</button></div></div></div>;
}

export default function App() {
 const [session, setSession] = useState<AuthSession | null>(null);
 const [profile, setProfile] = useState<UserProfile | null>(null);
 const [checking, setChecking] = useState(!!supabase);
 const [recovering, setRecovering] = useState(openedFromRecoveryLink);

 useEffect(() => {
  if (!supabase) return;
  let live = true;
  supabase.auth.getSession().then(({ data, error }) => {
   if (!live) return;
   if (error) console.error('Could not restore session:', error);
   setSession(data.session);
   setChecking(false);
  });
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
   if (event === 'PASSWORD_RECOVERY') setRecovering(true);
   setSession(next);
  });
  return () => { live = false; subscription.unsubscribe(); };
 }, []);

 // Depend on plain values so a token refresh does not refetch the profile.
 const userId = session?.user.id;
 const email = session?.user.email;
 const metaName = String(session?.user.user_metadata?.display_name ?? '');

 useEffect(() => {
  let live = true;
  (async () => {
   if (!userId || !supabase) { setProfile(null); return; }
   const { data, error } = await supabase.from('profiles').select('id,display_name,role').eq('id', userId).maybeSingle();
   if (!live) return;
   if (error) console.error('Could not load profile:', error);
   setProfile(data ? { ...(data as UserProfile), email } : { id: userId, display_name: metaName, role: 'student', email });
  })();
  return () => { live = false; };
 }, [userId, email, metaName]);

 const signOut = async () => {
  const { error } = (await supabase?.auth.signOut()) ?? { error: null };
  if (error) alert(`Could not sign out: ${error.message}`);
 };

 // profile.id must match, otherwise one account could briefly be shown with another's profile.
 if (checking || (session && profile?.id !== session.user.id)) return <div className="auth-shell"><div className="auth-card"><h1>Opening StudyXL.in…</h1></div></div>;
 if (!session || !profile) return <AuthScreen/>;
 if (recovering) return <NewPasswordScreen onDone={() => setRecovering(false)}/>;
 // key: a different account gets a completely fresh workspace state.
 return <StudentApp key={session.user.id} user={session.user} profile={profile} onSignOut={signOut}/>;
}
