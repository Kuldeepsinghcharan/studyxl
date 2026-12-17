import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { createClient, type Session as AuthSession } from '@supabase/supabase-js';
import { Activity, ArrowUpRight, Bell, BookOpen, CalendarDays, Check, CheckCircle2, ChevronDown, Clock3, Download, Flame, GraduationCap, LayoutDashboard, ListTodo, Moon, MoreHorizontal, Plus, Search, Settings, Sparkles, Sun, Target, Timer, Trash2, TrendingUp, X } from 'lucide-react';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
// Read before createClient(), which consumes the URL hash of a password-reset link.
const openedFromRecoveryLink = window.location.hash.includes('type=recovery');
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

type UserProfile = { id: string; display_name: string; role: string; email?: string };
type Priority = 'Low' | 'Medium' | 'High' | 'Critical';
type Task = { id: string; title: string; subject: string; due: string; priority: Priority; minutes: number; done: boolean };
type Exam = { id: string; name: string; date: string; subject: string; progress: number };
type Session = { id: string; date: string; minutes: number; subject: string };
type Payload = { tasks: Task[]; exams: Exam[]; sessions: Session[]; name: string; goal: number; dark: boolean; updated_at: string };
type AdminStats = { students?: number; workspaces?: number; tasks?: number };
type AdminStudent = { id: string; display_name: string | null; email: string; role: string; created_at: string };

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Critical'];
const PRIORITY_ORDER: Priority[] = ['Critical', 'High', 'Medium', 'Low'];
const DEFAULT_SUBJECTS = ['General', 'Accountancy', 'Economics', 'Mathematics', 'Business Studies', 'English'];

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

function StudentApp({user,profile,onSignOut}:{user:AuthSession['user'],profile:UserProfile,onSignOut:()=>void}){
 const storeKey = `studyxl-${user.id}-`;
 const [hydrated, setHydrated] = useState(false);
 const [loadError, setLoadError] = useState('');
 const [syncError, setSyncError] = useState('');
 const [tasks, setTasks] = useState<Task[]>(() => toTasks(read(storeKey + 'tasks', [])));
 const [exams, setExams] = useState<Exam[]>(() => toExams(read(storeKey + 'exams', [])));
 const [sessions, setSessions] = useState<Session[]>(() => toSessions(read(storeKey + 'sessions', [])));
 const [page, setPage] = useState('Today');
 const [dark, setDark] = useState(() => read(storeKey + 'dark', true));
 const [name, setName] = useState(() => profile.display_name || user.email?.split('@')[0] || 'Student');
 const [goal, setGoal] = useState(() => read(storeKey + 'goal', 4));
 const [modal, setModal] = useState(false);
 const [search, setSearch] = useState('');
 const [filter, setFilter] = useState('All');
 const [subjectFilter, setSubjectFilter] = useState('');
 const searchRef = useRef<HTMLInputElement>(null);

 const [newTitle, setNewTitle] = useState('');
 const [newSubject, setNewSubject] = useState('General');
 const [newDue, setNewDue] = useState(today);
 const [newPriority, setNewPriority] = useState<Priority>('Medium');

 const [baseSubjects, setBaseSubjects] = useState<string[]>(DEFAULT_SUBJECTS);
 const [customSubjects, setCustomSubjects] = useState<string[]>([]);
 const [subjectLoading, setSubjectLoading] = useState(true);
 const [subjectLoadError, setSubjectLoadError] = useState('');
 const [customSubjectName, setCustomSubjectName] = useState('');
 const [showCustomSubject, setShowCustomSubject] = useState(false);
 const [subjectSaving, setSubjectSaving] = useState(false);
 const [subjectError, setSubjectError] = useState('');
 const savingSubjectRef = useRef(false);

 const [mode, setMode] = useState('Focus');
 const [duration, setDuration] = useState(25);
 const [seconds, setSeconds] = useState(25 * 60);
 const [running, setRunning] = useState(false);
 const [timerSubject, setTimerSubject] = useState('Accountancy');
 const endRef = useRef(0);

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
  const payload: Payload = { tasks, exams, sessions, name, goal, dark, updated_at: new Date().toISOString() };
  pendingRef.current = payload;
  try { localStorage.setItem(storeKey + 'backup', JSON.stringify(payload)); } catch (error) { console.warn('Local backup failed', error); }
  const timer = window.setTimeout(() => void flush(), 700);
  return () => clearTimeout(timer);
 }, [hydrated, loadError, tasks, exams, sessions, name, goal, dark, storeKey, flush]);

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
 useEffect(() => {
  let live = true;
  (async () => {
   if (!supabase) { setSubjectLoading(false); return; }
   const [globalResult, customResult] = await Promise.all([
    supabase.from('subjects').select('name').eq('is_active', true).order('sort_order'),
    supabase.from('custom_subjects').select('name').eq('user_id', user.id).order('created_at')
   ]);
   if (!live) return;
   if (globalResult.error) console.error('Could not load subjects:', globalResult.error);
   if (customResult.error) console.error('Could not load custom subjects:', customResult.error);
   if (globalResult.data?.length) setBaseSubjects(globalResult.data.map(x => String(x.name)));
   if (customResult.data) setCustomSubjects(prev => mergeSubjects(customResult.data.map(x => String(x.name)), prev));
   if (globalResult.error || customResult.error) setSubjectLoadError('Some subjects could not be loaded. Refresh to try again.');
   setSubjectLoading(false);
  })();
  return () => { live = false; };
 }, [user.id]);

 const subjects = useMemo(() => mergeSubjects(baseSubjects, customSubjects), [baseSubjects, customSubjects]);
 // Also includes subjects that only exist on saved tasks or sessions, so none of them disappear from view.
 const allSubjects = useMemo(() => mergeSubjects(subjects, tasks.map(t => t.subject), sessions.map(s => s.subject)), [subjects, tasks, sessions]);

 const addCustomSubject = async () => {
  const subjectName = customSubjectName.trim().replace(/\s+/g, ' ');
  if (!subjectName || savingSubjectRef.current) return;
  if (subjects.some(s => s.toLowerCase() === subjectName.toLowerCase())) { setSubjectError('This subject already exists.'); return; }
  if (!supabase) { setSubjectError('Supabase is not configured.'); return; }
  savingSubjectRef.current = true;
  setSubjectSaving(true);
  setSubjectError('');
  const { data, error } = await supabase.from('custom_subjects').insert({ user_id: user.id, name: subjectName }).select('name').single();
  if (error) {
   setSubjectError(error.code === '23505' ? 'This subject already exists.' : error.message);
  } else {
   const saved = String(data.name);
   setCustomSubjects(prev => mergeSubjects(prev, [saved]));
   setNewSubject(saved);
   setCustomSubjectName('');
   setShowCustomSubject(false);
  }
  savingSubjectRef.current = false;
  setSubjectSaving(false);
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
   if (mode === 'Focus') setSessions(s => [...s, { id: uid(), date: today(), minutes: duration, subject: timerSubject }]);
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
 const resetTimer = () => { setRunning(false); setSeconds(duration * 60); };
 const openFocus = () => {
  setPage('Focus');
  // Do not reset a session that is already running.
  if (!running) { setMode('Focus'); setDuration(25); setSeconds(25 * 60); }
 };
 const mmss = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

 // ----- Derived values -----
 const todayTasks = tasks.filter(t => t.due === today());
 const completed = todayTasks.filter(t => t.done).length;
 const openToday = todayTasks.filter(t => !t.done).sort((a, b) => PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority));
 const percent = todayTasks.length ? Math.round(completed / todayTasks.length * 100) : 0;
 const minutesOn = (date: string) => sessions.filter(s => s.date === date).reduce((a, s) => a + s.minutes, 0);
 const minutesToday = minutesOn(today());
 const totalMinutes = sessions.reduce((a, s) => a + s.minutes, 0);
 const recentMinutes = Array.from({ length: 12 }, (_, i) => minutesOn(daysAgo(11 - i)));
 const maxRecent = Math.max(...recentMinutes, 1);
 const mondayOffset = (new Date().getDay() + 6) % 7;
 const week = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => ({ label, active: i <= mondayOffset && minutesOn(daysAgo(mondayOffset - i)) > 0 }));
 const activeDays = week.filter(d => d.active).length;
 const upcoming = exams.filter(e => e.date >= today()).sort((a, b) => a.date.localeCompare(b.date));
 const nextExam = upcoming[0];
 const days = (d: string) => Math.round((new Date(d + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 86400000);
 const filtered = tasks.filter(t =>
  (filter === 'All' || (filter === 'Completed' ? t.done : filter === 'Pending' ? !t.done : t.priority === filter)) &&
  (!subjectFilter || t.subject.toLowerCase() === subjectFilter.toLowerCase()) &&
  `${t.title} ${t.subject}`.toLowerCase().includes(search.trim().toLowerCase()));
 const toggleTask = (id: string) => setTasks(ts => ts.map(x => x.id === id ? { ...x, done: !x.done } : x));
 const removeTask = (id: string) => setTasks(ts => ts.filter(x => x.id !== id));

 // ----- Task modal and shortcuts -----
 const openModal = () => { setNewDue(today()); setModal(true); };
 const closeModal = () => { setModal(false); setShowCustomSubject(false); setCustomSubjectName(''); setSubjectError(''); };
 const addTask = () => {
  if (!newTitle.trim() || !isRealDate(newDue)) return;
  setTasks(t => [{ id: uid(), title: newTitle.trim(), subject: newSubject, due: newDue, priority: newPriority, minutes: 45, done: false }, ...t]);
  setNewTitle('');
  closeModal();
 };
 useEffect(() => {
  const onKey = (e: KeyboardEvent) => {
   if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); }
   if (e.key === 'Escape') { setModal(false); setShowCustomSubject(false); setCustomSubjectName(''); setSubjectError(''); }
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
 }, []);

 const nav=[{name:'Today',icon:LayoutDashboard},{name:'Planner',icon:Sparkles},{name:'Focus',icon:Timer},{name:'Calendar',icon:CalendarDays},{name:'Progress',icon:TrendingUp}];
 const exportData=()=>{const blob=new Blob([JSON.stringify({tasks,exams,sessions,name,goal},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='studyxl-backup.json';a.click();URL.revokeObjectURL(a.href)};
 const importData = (file: File) => {
  const reader = new FileReader();
  reader.onload = () => {
   try {
    const d = JSON.parse(String(reader.result)) as Json;
    if (!Array.isArray(d.tasks) && !Array.isArray(d.exams) && !Array.isArray(d.sessions)) throw new Error('Not a StudyXL backup');
    if (Array.isArray(d.tasks)) setTasks(toTasks(d.tasks));
    if (Array.isArray(d.exams)) setExams(toExams(d.exams));
    if (Array.isArray(d.sessions)) setSessions(toSessions(d.sessions));
    if (typeof d.name === 'string') setName(d.name);
    if (typeof d.goal === 'number') setGoal(d.goal);
   } catch { alert('That backup file could not be read.'); }
  };
  reader.onerror = () => alert('That backup file could not be read.');
  reader.readAsText(file);
 };
 const addExam = () => {
  const examName = prompt('Examination name?')?.trim();
  if (!examName) return;
  const date = prompt('Date (YYYY-MM-DD)')?.trim();
  if (date === undefined) return;
  if (!isRealDate(date)) { alert('Please enter a real date as YYYY-MM-DD.'); return; }
  setExams(es => [...es, { id: uid(), name: examName, date, subject: 'Examination', progress: 0 }]);
 };
 if(loadError)return <div className="auth-shell"><div className="auth-card"><h1>We couldn't load your workspace.</h1><p>{loadError}</p><p>Please check your connection and refresh. Your saved cloud data has not been overwritten.</p><button className="add-btn" onClick={()=>window.location.reload()}>Try again</button></div></div>;
 if(!hydrated)return <div className="auth-shell"><div className="auth-card"><div className="brand-mark"><GraduationCap/></div><h1>Loading your StudyXL workspace…</h1><p>Your personal study data is syncing securely.</p></div></div>;
 return <div className={dark?'app dark':'app light'}><aside className="sidebar"><div className="brand"><div className="brand-mark"><GraduationCap size={22}/></div><span>StudyXL.in</span><span className="beta">STUDENT</span></div><div className="workspace"><div className="avatar">{name.slice(0,1).toUpperCase()}</div><div><b>{name}</b><small>Student workspace</small></div><ChevronDown size={15}/></div><div className="nav-label">WORKSPACE</div><nav>{nav.map(n=><button key={n.name} className={page===n.name?'nav-item active':'nav-item'} onClick={()=>setPage(n.name)}><n.icon size={18}/><span>{n.name}</span>{n.name==='Today'&&<em>{openToday.length}</em>}</button>)}</nav><div className="nav-label tools-label">YOUR SPACE</div><nav><button className={page==='Examinations'?'nav-item active':'nav-item'} onClick={()=>setPage('Examinations')}><GraduationCap size={18}/>Examinations</button><button className={page==='Tasks'?'nav-item active':'nav-item'} onClick={()=>setPage('Tasks')}><ListTodo size={18}/>All tasks</button><button className={page==='Subjects'?'nav-item active':'nav-item'} onClick={()=>setPage('Subjects')}><BookOpen size={18}/>Subjects</button></nav><div className="sidebar-bottom"><div className="streak-card"><div className="streak-top"><Flame size={16}/><span>Consistency</span><b>{activeDays}/7 days</b></div><div className="streak-dots">{week.map((d,i)=><span className={d.active?'filled':''} key={i}>{d.label}</span>)}</div><small>Small steps add up to big results.</small></div>{profile.role==='admin'&&<button className={page==='Admin'?'nav-item active':'nav-item'} onClick={()=>setPage('Admin')}><Activity size={18}/>Admin panel</button>}<button className="nav-item" onClick={()=>setPage('Settings')}><Settings size={18}/>Settings</button><button className="nav-item" onClick={signOut}><X size={18}/>Sign out</button><div className="profile-mini"><div className="avatar">{name.slice(0,1).toUpperCase()}</div><div><b>{name}</b><small>{profile.role==='admin'?'Administrator':'Student account'}</small></div><MoreHorizontal size={18}/></div></div></aside>
 <main className="main"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>{page}</b></div><div className="top-actions"><div className="searchbox"><Search size={16}/><input ref={searchRef} aria-label="Search tasks" placeholder="Search anything..." value={search} onChange={e=>{setSearch(e.target.value);if(e.target.value)setPage('Tasks')}}/><kbd>⌘ K</kbd></div><button className="icon-btn" onClick={()=>setDark(!dark)} title="Toggle theme">{dark?<Sun size={18}/>:<Moon size={18}/>}</button><button className="icon-btn" title="Notifications" onClick={askForNotifications}><Bell size={18}/></button><button className="add-btn" onClick={openModal}><Plus size={17}/> New task</button></div></header>
 {syncError&&<p className="auth-message" role="alert" style={{margin:'12px 24px'}}>Changes not synced: {syncError} <button className="text-btn" onClick={()=>void flush()}>Retry</button></p>}
 {page==='Today'&&<section className="content"><div className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> {new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div><h1>Make today <span>count.</span></h1><p className="subtext">A little progress each day adds up to big results.</p></div><button className="outline-btn" onClick={()=>setPage('Planner')}><Sparkles size={16}/> Plan my day</button></div>
 <div className="stats-grid"><div className="stat-card"><div className="stat-head"><span>Daily progress</span><div className="stat-icon purple"><Target size={17}/></div></div><div className="stat-value">{percent}<small>%</small></div><div className="progress-track"><div className="progress-fill purple-fill" style={{width:percent+'%'}}/></div><div className="stat-foot">{completed} of {todayTasks.length} tasks completed</div></div><div className="stat-card"><div className="stat-head"><span>Focus time today</span><div className="stat-icon blue"><Clock3 size={17}/></div></div><div className="stat-value">{Math.floor(minutesToday/60)}<small>h</small> {minutesToday%60}<small>m</small></div><div className="stat-foot">Daily goal: {goal} hours</div><div className="mini-bars">{recentMinutes.map((m,i)=><i key={i} title={m+' min'} style={{height:Math.max(4,m/maxRecent*100)+'%'}}/>)}</div></div><div className="stat-card"><div className="stat-head"><span>Next examination</span><div className="stat-icon orange"><GraduationCap size={17}/></div></div>{nextExam?<><div className="stat-value">{days(nextExam.date)}<small> days</small></div><div className="stat-foot exam-name">{nextExam.name}</div><div className="exam-mini-track"><div style={{width:nextExam.progress+'%'}}/></div></>:<div className="stat-empty">No upcoming exams <button onClick={()=>setPage('Examinations')}>Add one</button></div>}</div></div>
 <div className="section-grid"><div className="panel tasks-panel"><div className="panel-heading"><div><h2>Today's tasks</h2><p>Stay focused on what matters.</p></div><button className="text-btn" onClick={()=>setPage('Tasks')}>View all <ArrowUpRight size={14}/></button></div><div className="task-progress-line"><span>{completed}/{todayTasks.length} done</span><span>{percent}%</span></div><div className="progress-track thin"><div className="progress-fill purple-fill" style={{width:percent+'%'}}/></div><div className="task-list">{todayTasks.length?todayTasks.map(t=><TaskRow key={t.id} task={t} toggle={()=>toggleTask(t.id)} remove={()=>removeTask(t.id)}/>):<div className="empty-state"><CheckCircle2 size={26}/><b>Your day is wide open.</b><span>Add a task to get started.</span></div>}</div><button className="add-task-line" onClick={openModal}><Plus size={16}/> Add a task</button></div>
 <div className="right-stack"><div className="focus-card"><div className="focus-card-top"><div><span className="eyebrow">FOCUS MODE</span><h2>Find your flow.</h2><p>One thing at a time. You've got this.</p></div><div className="focus-orb"><Timer size={25}/></div></div><div className="focus-time">25<span>:00</span></div><div className="focus-card-bottom"><span><span className="live-dot"/> Ready when you are</span><button onClick={openFocus}>Start session <ArrowUpRight size={15}/></button></div></div><div className="panel exam-panel"><div className="panel-heading"><div><h2>On the horizon</h2><p>Your upcoming milestones.</p></div><button className="icon-btn small" onClick={()=>setPage('Examinations')}><ArrowUpRight size={16}/></button></div>{upcoming.slice(0,2).map(e=><div className="exam-row" key={e.id}><div className="exam-date"><b>{new Date(e.date+'T00:00:00').getDate()}</b><small>{new Date(e.date+'T00:00:00').toLocaleDateString('en-US',{month:'short'}).toUpperCase()}</small></div><div className="exam-info"><b>{e.name}</b><small>{e.subject}</small><div className="progress-track thin"><div className="progress-fill blue-fill" style={{width:e.progress+'%'}}/></div></div><span className="days-pill">{days(e.date)}d</span></div>)}{!upcoming.length&&<div className="muted">No upcoming examinations yet.</div>}</div></div></div>
 <div className="bottom-note"><Sparkles size={16}/><span><b>Remember:</b> You don't have to do everything today. Just the next right thing.</span><span className="note-right">STUDYXL DAILY</span></div></section>}
 {page==='Tasks'&&<section className="content"><PageTitle eyebrow="YOUR WORKSPACE" title="All tasks" sub="Every small step moves you forward." action={<button className="add-btn" onClick={openModal}><Plus size={16}/> New task</button>}/><div className="panel full-panel"><div className="filter-row">{['All','Pending','Completed','Critical','High','Medium','Low'].map(f=><button key={f} className={filter===f?'filter active-filter':'filter'} onClick={()=>setFilter(f)}>{f}</button>)}<select className="filter" aria-label="Filter by subject" value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)}><option value="">All subjects</option>{allSubjects.map(x=><option key={x} value={x}>{x}</option>)}</select></div>{filtered.map(t=><TaskRow key={t.id} task={t} toggle={()=>toggleTask(t.id)} remove={()=>removeTask(t.id)}/>)}{!filtered.length&&<div className="empty-state"><ListTodo size={28}/><b>No tasks found</b><span>Try another filter or create a new task.</span></div>}</div></section>}
 {page==='Examinations'&&<section className="content"><PageTitle eyebrow="STAY AHEAD" title="Examinations" sub="Keep every important date in sight." action={<button className="add-btn" onClick={addExam}><Plus size={16}/> Add exam</button>}/><div className="exam-cards">{exams.map(e=><div className="panel exam-big" key={e.id}><div className="exam-big-top"><div className="stat-icon orange"><GraduationCap size={18}/></div><button className="icon-btn small" onClick={()=>setExams(es=>es.filter(x=>x.id!==e.id))}><Trash2 size={15}/></button></div><span className="eyebrow">{e.subject}</span><h2>{e.name}</h2><div className="exam-count"><b>{Math.abs(days(e.date))}</b><span>{days(e.date)<0?'days ago':'days remaining'}</span></div><label>Preparation progress <b>{e.progress}%</b></label><input type="range" min="0" max="100" value={e.progress} onChange={ev=>setExams(es=>es.map(x=>x.id===e.id?{...x,progress:Number(ev.target.value)}:x))}/><div className="exam-date-label"><CalendarDays size={14}/>{new Date(e.date+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})}</div></div>)}{!exams.length&&<div className="panel empty-state"><GraduationCap size={28}/><b>No examinations yet</b><span>Add your first exam to start the countdown.</span></div>}</div></section>}
 {page==='Focus'&&<section className="content focus-page"><PageTitle eyebrow="DEEP WORK" title="Focus on one thing." sub="Protect your attention. Progress will follow."/><div className="timer-panel panel"><div className="timer-tabs">{['Focus','Short break','Long break'].map((m,i)=><button className={mode===m?'timer-tab selected':''} key={m} onClick={()=>{setRunning(false);setMode(m);const d=i===0?25:i===1?5:15;setDuration(d);setSeconds(d*60)}}>{m}</button>)}</div><div className="timer-ring" style={{'--progress':`${100-seconds/(duration*60)*100}%`} as CSSProperties}><div className="timer-inner"><span>{mode==='Focus'?'TIME TO FOCUS':'TAKE A BREATHER'}</span><strong>{mmss}</strong><small>{running?'Session in progress':'Ready when you are'}</small></div></div><div className="timer-controls"><button className="add-btn timer-start" onClick={running?()=>setRunning(false):startTimer}>{running?'Pause':seconds>0&&seconds<duration*60?'Resume':mode==='Focus'?'Start focus':'Start break'} {running?'Ⅱ':'▶'}</button><button className="outline-btn" onClick={resetTimer}>Reset</button></div><div className="timer-settings"><label>Session length<select value={duration} disabled={running} onChange={e=>{setDuration(Number(e.target.value));setSeconds(Number(e.target.value)*60)}}><option value={25}>25 minutes</option><option value={50}>50 minutes</option><option value={90}>90 minutes</option><option value={15}>15 minutes</option></select></label><label>Studying<select value={timerSubject} onChange={e=>setTimerSubject(e.target.value)}>{mergeSubjects(subjects,[timerSubject]).map(x=><option key={x} value={x}>{x}</option>)}</select></label></div></div><div className="focus-tip"><Sparkles size={18}/><div><b>Make it count</b><span>Put your phone away, close extra tabs, and give this one session your full attention.</span></div></div></section>}
 {page==='Planner'&&<section className="content"><PageTitle eyebrow="MAKE A PLAN" title="Your study planner" sub="A realistic plan beats a perfect plan you never follow."/><div className="planner-grid"><div className="panel"><div className="panel-heading"><div><h2>Today's priorities</h2><p>Start with the most meaningful work.</p></div><Target size={19}/></div>{openToday.map((t,i)=><div className="priority-row" key={t.id}><span className="priority-number">{String(i+1).padStart(2,'0')}</span><div><b>{t.title}</b><small>{t.subject} · {t.minutes} min</small></div><span className={'priority-dot '+t.priority.toLowerCase()}/></div>)}{!openToday.length&&<div className="empty-state"><CheckCircle2/><b>{todayTasks.length?'All caught up!':'Nothing planned yet'}</b><span>{todayTasks.length?"You've completed today's tasks.":'Add a task for today to start your plan.'}</span></div>}</div><div className="panel planner-goal"><div className="stat-icon purple"><Target size={18}/></div><h2>Set your daily goal</h2><p>Choose a study target that feels challenging but achievable.</p><div className="goal-number">{goal}<small> hours / day</small></div><input type="range" min="1" max="12" value={goal} onChange={e=>setGoal(Number(e.target.value))}/><div className="goal-range"><span>1 hour</span><span>12 hours</span></div><div className="goal-hint">Consistency matters more than intensity. You can adjust this anytime.</div></div></div></section>}
 {page==='Calendar'&&<section className="content"><PageTitle eyebrow="YOUR TIMELINE" title="Calendar" sub="A clear view of what's coming up."/><div className="panel calendar-panel"><div className="panel-heading"><div><h2>{new Date().toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2><p>Examinations and deadlines</p></div><CalendarDays size={20}/></div><div className="calendar-grid">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=><b key={x}>{x}</b>)}{Array.from({length:new Date(new Date().getFullYear(),new Date().getMonth(),1).getDay()},(_,i)=><span key={'e'+i}/>)}{Array.from({length:new Date(new Date().getFullYear(),new Date().getMonth()+1,0).getDate()},(_,i)=>{const d=i+1;const iso=`${today().slice(0,7)}-${String(d).padStart(2,'0')}`;const has=exams.some(e=>e.date===iso)||tasks.some(t=>t.due===iso);return <span className={(iso===today()?'cal-today ':'')+(has?'cal-event':'')} key={d}>{d}{has&&<i/>}</span>})}</div><div className="calendar-legend"><span><i className="legend-today"/>Today</span><span><i className="legend-event"/>Exam or task</span></div></div></section>}
 {page==='Progress'&&<section className="content"><PageTitle eyebrow="YOUR JOURNEY" title="Progress, not perfection." sub="Look back at how far you've come."/><div className="stats-grid"><div className="stat-card"><div className="stat-head">Total focus time <div className="stat-icon blue"><Clock3 size={17}/></div></div><div className="stat-value">{Math.floor(totalMinutes/60)}<small>h</small> {totalMinutes%60}<small>m</small></div><div className="stat-foot">Across {sessions.length} completed sessions</div></div><div className="stat-card"><div className="stat-head">Tasks completed <div className="stat-icon purple"><CheckCircle2 size={17}/></div></div><div className="stat-value">{tasks.filter(t=>t.done).length}</div><div className="stat-foot">Of {tasks.length} total tasks</div></div><div className="stat-card"><div className="stat-head">Exams tracked <div className="stat-icon orange"><GraduationCap size={17}/></div></div><div className="stat-value">{exams.length}</div><div className="stat-foot">Keep your milestones visible</div></div></div><div className="panel full-panel"><div className="panel-heading"><div><h2>Recent focus sessions</h2><p>Your completed sessions, synced to your account.</p></div><Activity size={18}/></div>{sessions.length?sessions.slice().reverse().slice(0,12).map(s=><div className="session-row" key={s.id}><div className="stat-icon blue"><Timer size={16}/></div><div><b>{s.subject}</b><small>{s.date}</small></div><strong>{s.minutes} min</strong></div>):<div className="empty-state"><Timer size={26}/><b>Your focus story starts here.</b><span>Complete a focus session to see your progress.</span><button className="text-btn" onClick={()=>setPage('Focus')}>Start a session <ArrowUpRight size={14}/></button></div>}</div></section>}
 {page==='Subjects'&&<section className="content"><PageTitle eyebrow="LEARNING SPACE" title="Your subjects" sub="Keep your learning organised."/><div className="subject-grid">{allSubjects.map((s,i)=><div className="panel subject-card" key={s}><div className={'subject-symbol s'+(i%6)}><BookOpen size={19}/></div><h3>{s}</h3><p>{tasks.filter(t=>t.subject===s).length} tasks · {sessions.filter(x=>x.subject===s).reduce((a,x)=>a+x.minutes,0)} focus min</p><button className="text-btn" onClick={()=>{setPage('Tasks');setFilter('All');setSearch('');setSubjectFilter(s)}}>View tasks <ArrowUpRight size={14}/></button></div>)}</div></section>}
 {page==='Admin'&&profile.role==='admin'&&<AdminPanel/>}
 {page==='Settings'&&<section className="content"><PageTitle eyebrow="MAKE IT YOURS" title="Settings" sub="A workspace that works the way you do."/><div className="panel settings-panel"><h2>Profile</h2><label>Your name<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Daily study goal<select value={goal} onChange={e=>setGoal(Number(e.target.value))}>{Array.from({length:12},(_,i)=><option value={i+1} key={i}>{i+1} hours</option>)}</select></label><div className="settings-divider"/><h2>Appearance</h2><button className="outline-btn" onClick={()=>setDark(!dark)}>{dark?<Sun size={16}/>:<Moon size={16}/>} Switch to {dark?'light':'dark'} mode</button><div className="settings-divider"/><h2>Your data</h2><p className="subtext">Your tasks and study progress sync to your StudyXL account. Export a backup regularly.</p><div className="settings-actions"><button className="outline-btn" onClick={exportData}><Download size={16}/> Export backup</button><label className="outline-btn upload-btn">Import backup<input type="file" accept="application/json" onChange={e=>{const file=e.target.files?.[0];if(file)importData(file);e.target.value=''}}/></label><button className="danger-btn" onClick={()=>{if(confirm('Delete all tasks, exams and focus sessions from your StudyXL account? This cannot be undone.')){setTasks([]);setExams([]);setSessions([])}}}><Trash2 size={15}/> Delete activity data</button></div></div><div className="about-line">StudyXL.in · Version 1.1.0 · Built for your next chapter.</div></section>}
 <footer className="site-footer">
  <span>Developed by <strong>Kuldeep Singh Charan</strong></span>
  <a
    href="https://www.instagram.com/kuldeepsinghh69/"
    target="_blank"
    rel="noopener noreferrer"
  >
    Instagram @kuldeepsinghh69 ↗
  </a>
</footer>
</main>

{modal&&<div className="modal-backdrop" onClick={()=>closeModal()}>
  <div className="modal" role="dialog" aria-modal="true" aria-label="Create a task" onClick={e=>e.stopPropagation()}>
    <div className="modal-head">
      <div>
        <span className="eyebrow">MAKE IT HAPPEN</span>
        <h2>Create a task</h2>
      </div>
      <button className="icon-btn" onClick={closeModal}>
        <X size={18}/>
      </button>
    </div>

    <label>Task name
      <input autoFocus placeholder="What needs to get done?" value={newTitle} onChange={e=>setNewTitle(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addTask()}/>
    </label>

    <div className="form-two">
      <div>
        <label>Subject
          <select value={newSubject} onChange={e=>setNewSubject(e.target.value)}>
            {subjects.map(s=><option key={s} value={s}>{s}</option>)}
          </select>
        </label>

        <button type="button" className="outline-btn" onClick={()=>{setShowCustomSubject(v=>!v);setSubjectError('')}}>
          <Plus size={14}/> Add custom subject
        </button>

        {subjectLoading&&<p className="muted">Loading your subjects…</p>}
        {subjectLoadError&&<p className="muted" role="alert">{subjectLoadError}</p>}

        {showCustomSubject&&<div style={{marginTop:10}}>
          <input placeholder="Enter subject name" value={customSubjectName} maxLength={60} onChange={e=>{setCustomSubjectName(e.target.value);setSubjectError('')}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void addCustomSubject()}}}/>
          <button type="button" className="add-btn" disabled={subjectSaving||!customSubjectName.trim()} onClick={addCustomSubject}>
            {subjectSaving?'Saving…':'Save subject'}
          </button>
          {subjectError&&<p style={{color:'red',fontSize:12}}>{subjectError}</p>}
        </div>}
      </div>

      <label>Due date
        <input type="date" value={newDue} onChange={e=>setNewDue(e.target.value)}/>
      </label>
    </div>

    <label>Priority
      <select value={newPriority} onChange={e=>setNewPriority(e.target.value as Priority)}>
        {PRIORITIES.map(p=><option key={p}>{p}</option>)}
      </select>
    </label>

    <div className="modal-actions">
      <button className="outline-btn" onClick={closeModal}>Cancel</button>
      <button className="add-btn" onClick={addTask} disabled={!newTitle.trim()||!newDue}>
        <Plus size={16}/> Create task
      </button>
    </div>
  </div>
</div>}
</div>;
}

function TaskRow({task,toggle,remove}:{task:Task,toggle:()=>void,remove:()=>void}){return <div className={'task-row '+(task.done?'task-done':'')}><button className={'check-circle '+(task.done?'checked':'')} onClick={toggle}>{task.done&&<Check size={13}/>}</button><div className="task-main"><b>{task.title}</b><div className="task-meta"><span>{task.subject}</span><i/> <span>{task.due===today()?'Today':new Date(task.due+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span><i/><span><Clock3 size={12}/>{task.minutes}m</span></div></div><span className={'priority-tag '+task.priority.toLowerCase()}>{task.priority}</span><button className="task-delete" onClick={remove} title="Delete task"><Trash2 size={15}/></button></div>}
function PageTitle({eyebrow,title,sub,action}:{eyebrow:string,title:string,sub:string,action?:ReactNode}){return <div className="page-title-row"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p className="subtext">{sub}</p></div>{action}</div>}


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
