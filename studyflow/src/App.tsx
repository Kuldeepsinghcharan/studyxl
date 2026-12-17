import { useEffect, useMemo, useState } from 'react';
import { createClient, type Session as AuthSession } from '@supabase/supabase-js';
import { Activity, AlarmClock, ArrowDownRight, ArrowUpRight, Bell, BookOpen, CalendarDays, Check, CheckCircle2, ChevronDown, Circle, Clock3, Command, Download, Flame, GraduationCap, LayoutDashboard, ListTodo, Moon, MoreHorizontal, Plus, Search, Settings, Sparkles, Sun, Target, Timer, Trash2, TrendingUp, X } from 'lucide-react';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;
type UserProfile={id:string,display_name:string,role:string,email?:string};
type Task={id:string,title:string,subject:string,due:string,priority:'Low'|'Medium'|'High'|'Critical',minutes:number,done:boolean};
type Exam={id:string,name:string,date:string,subject:string,progress:number};
type Session={id:string,date:string,minutes:number,subject:string};
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}; const uid=()=>Math.random().toString(36).slice(2,10);
const seedTasks:Task[]=[{id:'t1',title:'Revise partnership accounts',subject:'Accountancy',due:today(),priority:'High',minutes:60,done:false},{id:'t2',title:'Complete chapter 4 practice questions',subject:'Business Studies',due:today(),priority:'Medium',minutes:45,done:false},{id:'t3',title:'Watch economics lecture',subject:'Economics',due:today(),priority:'Low',minutes:40,done:true},{id:'t4',title:'Prepare formula flashcards',subject:'Mathematics',due:today(),priority:'Medium',minutes:30,done:false}];
const seedExams:Exam[]=[{id:'e1',name:'CA Intermediate — Group 2',date:'2027-06-15',subject:'Professional examination',progress:32},{id:'e2',name:'B.Com Semester Examination',date:'2027-01-20',subject:'University',progress:68}];
function read<T>(key:string,fallback:T):T{try{const x=localStorage.getItem(key);return x?JSON.parse(x):fallback}catch{return fallback}}
function StudentApp({user,profile,onSignOut}:{user:AuthSession['user'],profile:UserProfile,onSignOut:()=>void}){
 const storeKey=`studyxl-${user.id}-`; const [hydrated,setHydrated]=useState(false); const [loadError,setLoadError]=useState(''); const [tasks,setTasks]=useState<Task[]>(()=>read(storeKey+'tasks',[])); const [exams,setExams]=useState<Exam[]>(()=>read(storeKey+'exams',[])); const [sessions,setSessions]=useState<Session[]>(()=>read(storeKey+'sessions',[])); const [page,setPage]=useState('Today'); const [dark,setDark]=useState(()=>read(storeKey+'dark',true)); const [name,setName]=useState(()=>profile.display_name||user.email?.split('@')[0]||'Student'); const [goal,setGoal]=useState(()=>read(storeKey+'goal',4)); const [modal,setModal]=useState(false); const [search,setSearch]=useState(''); const [filter,setFilter]=useState('All');
const [newTitle,setNewTitle]=useState('');
const [newSubject,setNewSubject]=useState('General');
const [newDue,setNewDue]=useState(today());
const [newPriority,setNewPriority]=useState<Task['priority']>('Medium');

const [subjects,setSubjects]=useState<string[]>([
  'General',
  'Accountancy',
  'Economics',
  'Mathematics',
  'Business Studies',
  'English'
]);
const [customSubjectName,setCustomSubjectName]=useState('');
const [showCustomSubject,setShowCustomSubject]=useState(false);
const [subjectSaving,setSubjectSaving]=useState(false);
const [subjectError,setSubjectError]=useState('');
 const [mode,setMode]=useState('Focus'); const [duration,setDuration]=useState(25); const [seconds,setSeconds]=useState(25*60); const [running,setRunning]=useState(false); const [timerSubject,setTimerSubject]=useState('Accountancy');
 useEffect(()=>{let live=true;(async()=>{if(!supabase){setHydrated(true);return;}const {data,error}=await supabase.from('student_data').select('data').eq('user_id',user.id).maybeSingle();if(!live)return;if(error){setLoadError(error.message);setHydrated(true);return;}if(data?.data){const d=data.data as any;setTasks(Array.isArray(d.tasks)?d.tasks:[]);setExams(Array.isArray(d.exams)?d.exams:[]);setSessions(Array.isArray(d.sessions)?d.sessions:[]);if(typeof d.name==='string')setName(d.name);if(typeof d.goal==='number')setGoal(d.goal);if(typeof d.dark==='boolean')setDark(d.dark);}setHydrated(true);})();return()=>{live=false}},[user.id]);
 useEffect(()=>{if(!hydrated||!supabase||loadError)return;const payload={tasks,exams,sessions,name,goal,dark,updated_at:new Date().toISOString()};localStorage.setItem(storeKey+'backup',JSON.stringify(payload));const timer=window.setTimeout(()=>{supabase.from('student_data').upsert({user_id:user.id,data:payload,updated_at:new Date().toISOString()},{onConflict:'user_id'}).then(({error})=>{if(error)console.error('StudyXL cloud sync failed',error)})},700);return()=>clearTimeout(timer)},[hydrated,loadError,tasks,exams,sessions,name,goal,dark,user.id]);
 useEffect(()=>{if(!running)return;const end=Date.now()+seconds*1000;const id=window.setInterval(()=>{const left=Math.max(0,Math.ceil((end-Date.now())/1000));setSeconds(left);if(left===0){setRunning(false);if(mode==='Focus')setSessions(s=>[...s,{id:uid(),date:today(),minutes:duration,subject:timerSubject}]);if('Notification'in window&&Notification.permission==='granted')new Notification('StudyXL.in',{body:mode==='Focus'?'Focus session complete. Take a well-earned break.':'Break finished. Ready to focus?'})}},250);return()=>clearInterval(id)},[running]); useEffect(()=>{
  let live=true;

  (async()=>{
    if(!supabase)return;

    const [globalResult,customResult]=await Promise.all([
      supabase.from('subjects').select('name').eq('is_active',true).order('sort_order'),
      supabase.from('custom_subjects').select('name').eq('user_id',user.id).order('created_at')
    ]);

    if(!live)return;

    if(globalResult.error) console.error('Could not load subjects:',globalResult.error);
    if(customResult.error) console.error('Could not load custom subjects:',customResult.error);

    const names=[...new Set([
      ...(globalResult.data||[]).map(x=>x.name),
      ...(customResult.data||[]).map(x=>x.name)
    ])];

    if(names.length)setSubjects(names);
  })();

  return()=>{live=false};
 },[user.id]);
 const completed=tasks.filter(t=>t.done&&t.due===today()).length;const todayTasks=tasks.filter(t=>t.due===today());const percent=todayTasks.length?Math.round(completed/todayTasks.length*100):0;const minutesToday=sessions.filter(s=>s.date===today()).reduce((a,s)=>a+s.minutes,0);const upcoming=[...exams].filter(e=>e.date>=today()).sort((a,b)=>a.date.localeCompare(b.date));const nextExam=upcoming[0];const days=(d:string)=>Math.ceil((new Date(d+'T00:00:00').getTime()-new Date(today()+'T00:00:00').getTime())/86400000);
 const filtered=useMemo(()=>tasks.filter(t=>(filter==='All'||(filter==='Completed'?t.done:filter==='Pending'?!t.done:t.priority===filter))&&t.title.toLowerCase().includes(search.toLowerCase())),[tasks,filter,search]);
 const addTask=()=>{if(!newTitle.trim())return;setTasks(t=>[{id:uid(),title:newTitle.trim(),subject:newSubject,due:newDue,priority:newPriority,minutes:45,done:false},...t]);setNewTitle('');setModal(false)};const addCustomSubject=async()=>{
  const name=customSubjectName.trim();

  if(!name)return;

  if(subjects.some(s=>s.toLowerCase()===name.toLowerCase())){
    setSubjectError('This subject already exists.');
    return;
  }

  if(!supabase){
    setSubjectError('Supabase is not configured.');
    return;
  }

  setSubjectSaving(true);
  setSubjectError('');

  const {data,error}=await supabase
    .from('custom_subjects')
    .insert({user_id:user.id,name})
    .select('name')
    .single();

  if(error){
    setSubjectError(error.code==='23505'?'This subject already exists.':error.message);
  }else{
    setSubjects(prev=>[...prev,data.name]);
    setNewSubject(data.name);
    setCustomSubjectName('');
    setShowCustomSubject(false);
  }

  setSubjectSaving(false);
};
 const startTimer=()=>{if(seconds<=0)setSeconds(duration*60);setRunning(true);if('Notification'in window&&Notification.permission==='default')Notification.requestPermission()};const resetTimer=()=>{setRunning(false);setSeconds(duration*60)};const mmss=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
 const nav=[{name:'Today',icon:LayoutDashboard},{name:'Planner',icon:Sparkles},{name:'Focus',icon:Timer},{name:'Calendar',icon:CalendarDays},{name:'Progress',icon:TrendingUp}];
 const exportData=()=>{const blob=new Blob([JSON.stringify({tasks,exams,sessions,name,goal},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='studyxl-backup.json';a.click();URL.revokeObjectURL(a.href)};
 const importData=(file:File)=>{const r=new FileReader();r.onload=()=>{try{const d=JSON.parse(String(r.result));if(Array.isArray(d.tasks))setTasks(d.tasks);if(Array.isArray(d.exams))setExams(d.exams);if(Array.isArray(d.sessions))setSessions(d.sessions);if(typeof d.name==='string')setName(d.name);if(typeof d.goal==='number')setGoal(d.goal)}catch{alert('That backup file could not be read.')}};r.readAsText(file)};
 if(loadError)return <div className="auth-shell"><div className="auth-card"><h1>We couldn't load your workspace.</h1><p>{loadError}</p><p>Please check your connection and refresh. Your saved cloud data has not been overwritten.</p><button className="add-btn" onClick={()=>window.location.reload()}>Try again</button></div></div>;
 if(!hydrated)return <div className="auth-shell"><div className="auth-card"><div className="brand-mark"><GraduationCap/></div><h1>Loading your StudyXL workspace…</h1><p>Your personal study data is syncing securely.</p></div></div>;
 return <div className={dark?'app dark':'app light'}><aside className="sidebar"><div className="brand"><div className="brand-mark"><GraduationCap size={22}/></div><span>StudyXL.in</span><span className="beta">STUDENT</span></div><div className="workspace"><div className="avatar">{name.slice(0,1).toUpperCase()}</div><div><b>{name}</b><small>Student workspace</small></div><ChevronDown size={15}/></div><div className="nav-label">WORKSPACE</div><nav>{nav.map(n=><button key={n.name} className={page===n.name?'nav-item active':'nav-item'} onClick={()=>setPage(n.name)}><n.icon size={18}/><span>{n.name}</span>{n.name==='Today'&&<em>{todayTasks.filter(t=>!t.done).length}</em>}</button>)}</nav><div className="nav-label tools-label">YOUR SPACE</div><nav><button className={page==='Examinations'?'nav-item active':'nav-item'} onClick={()=>setPage('Examinations')}><GraduationCap size={18}/>Examinations</button><button className={page==='Tasks'?'nav-item active':'nav-item'} onClick={()=>setPage('Tasks')}><ListTodo size={18}/>All tasks</button><button className={page==='Subjects'?'nav-item active':'nav-item'} onClick={()=>setPage('Subjects')}><BookOpen size={18}/>Subjects</button></nav><div className="sidebar-bottom"><div className="streak-card"><div className="streak-top"><Flame size={16}/><span>Consistency</span><b>Keep it up!</b></div><div className="streak-dots">{['M','T','W','T','F','S','S'].map((d,i)=><span className={i<4?'filled':''} key={i}>{d}</span>)}</div><small>Small steps add up to big results.</small></div>{profile.role==='admin'&&<button className={page==='Admin'?'nav-item active':'nav-item'} onClick={()=>setPage('Admin')}><Activity size={18}/>Admin panel</button>}<button className="nav-item" onClick={()=>setPage('Settings')}><Settings size={18}/>Settings</button><button className="nav-item" onClick={onSignOut}><X size={18}/>Sign out</button><div className="profile-mini"><div className="avatar">{name.slice(0,1).toUpperCase()}</div><div><b>{name}</b><small>{profile.role==='admin'?'Administrator':'Student account'}</small></div><MoreHorizontal size={18}/></div></div></aside>
 <main className="main"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>{page}</b></div><div className="top-actions"><div className="searchbox"><Search size={16}/><input placeholder="Search anything..." value={search} onChange={e=>{setSearch(e.target.value);if(e.target.value)setPage('Tasks')}}/><kbd>⌘ K</kbd></div><button className="icon-btn" onClick={()=>setDark(!dark)} title="Toggle theme">{dark?<Sun size={18}/>:<Moon size={18}/>}</button><button className="icon-btn" title="Notifications" onClick={()=>('Notification'in window?Notification.requestPermission():null)}><Bell size={18}/></button><button className="add-btn" onClick={()=>setModal(true)}><Plus size={17}/> New task</button></div></header>
 {page==='Today'&&<section className="content"><div className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> {new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div><h1>Make today <span>count.</span></h1><p className="subtext">A little progress each day adds up to big results.</p></div><button className="outline-btn" onClick={()=>setPage('Planner')}><Sparkles size={16}/> Plan my day</button></div>
 <div className="stats-grid"><div className="stat-card"><div className="stat-head"><span>Daily progress</span><div className="stat-icon purple"><Target size={17}/></div></div><div className="stat-value">{percent}<small>%</small></div><div className="progress-track"><div className="progress-fill purple-fill" style={{width:percent+'%'}}/></div><div className="stat-foot">{completed} of {todayTasks.length} tasks completed</div></div><div className="stat-card"><div className="stat-head"><span>Focus time today</span><div className="stat-icon blue"><Clock3 size={17}/></div></div><div className="stat-value">{Math.floor(minutesToday/60)}<small>h</small> {minutesToday%60}<small>m</small></div><div className="stat-foot">Daily goal: {goal} hours</div><div className="mini-bars">{[28,42,32,65,45,80,54,38,70,50,90,62].map((h,i)=><i key={i} style={{height:h+'%'}}/>)}</div></div><div className="stat-card"><div className="stat-head"><span>Next examination</span><div className="stat-icon orange"><GraduationCap size={17}/></div></div>{nextExam?<><div className="stat-value">{days(nextExam.date)}<small> days</small></div><div className="stat-foot exam-name">{nextExam.name}</div><div className="exam-mini-track"><div style={{width:nextExam.progress+'%'}}/></div></>:<div className="stat-empty">No upcoming exams <button onClick={()=>setPage('Examinations')}>Add one</button></div>}</div></div>
 <div className="section-grid"><div className="panel tasks-panel"><div className="panel-heading"><div><h2>Today's tasks</h2><p>Stay focused on what matters.</p></div><button className="text-btn" onClick={()=>setPage('Tasks')}>View all <ArrowUpRight size={14}/></button></div><div className="task-progress-line"><span>{completed}/{todayTasks.length} done</span><span>{percent}%</span></div><div className="progress-track thin"><div className="progress-fill purple-fill" style={{width:percent+'%'}}/></div><div className="task-list">{todayTasks.length?todayTasks.map(t=><TaskRow key={t.id} task={t} toggle={()=>setTasks(ts=>ts.map(x=>x.id===t.id?{...x,done:!x.done}:x))} remove={()=>setTasks(ts=>ts.filter(x=>x.id!==t.id))}/>):<div className="empty-state"><CheckCircle2 size={26}/><b>Your day is wide open.</b><span>Add a task to get started.</span></div>}</div><button className="add-task-line" onClick={()=>setModal(true)}><Plus size={16}/> Add a task</button></div>
 <div className="right-stack"><div className="focus-card"><div className="focus-card-top"><div><span className="eyebrow">FOCUS MODE</span><h2>Find your flow.</h2><p>One thing at a time. You've got this.</p></div><div className="focus-orb"><Timer size={25}/></div></div><div className="focus-time">25<span>:00</span></div><div className="focus-card-bottom"><span><span className="live-dot"/> Ready when you are</span><button onClick={()=>{setPage('Focus');setMode('Focus');setDuration(25);setSeconds(1500)}}>Start session <ArrowUpRight size={15}/></button></div></div><div className="panel exam-panel"><div className="panel-heading"><div><h2>On the horizon</h2><p>Your upcoming milestones.</p></div><button className="icon-btn small" onClick={()=>setPage('Examinations')}><ArrowUpRight size={16}/></button></div>{upcoming.slice(0,2).map(e=><div className="exam-row" key={e.id}><div className="exam-date"><b>{new Date(e.date+'T00:00:00').getDate()}</b><small>{new Date(e.date+'T00:00:00').toLocaleDateString('en-US',{month:'short'}).toUpperCase()}</small></div><div className="exam-info"><b>{e.name}</b><small>{e.subject}</small><div className="progress-track thin"><div className="progress-fill blue-fill" style={{width:e.progress+'%'}}/></div></div><span className="days-pill">{days(e.date)}d</span></div>)}{!upcoming.length&&<div className="muted">No upcoming examinations yet.</div>}</div></div></div>
 <div className="bottom-note"><Sparkles size={16}/><span><b>Remember:</b> You don't have to do everything today. Just the next right thing.</span><span className="note-right">STUDYXL DAILY</span></div></section>}
 {page==='Tasks'&&<section className="content"><PageTitle eyebrow="YOUR WORKSPACE" title="All tasks" sub="Every small step moves you forward." action={<button className="add-btn" onClick={()=>setModal(true)}><Plus size={16}/> New task</button>}/><div className="panel full-panel"><div className="filter-row">{['All','Pending','Completed','Critical','High','Medium','Low'].map(f=><button key={f} className={filter===f?'filter active-filter':'filter'} onClick={()=>setFilter(f)}>{f}</button>)}</div>{filtered.map(t=><TaskRow key={t.id} task={t} toggle={()=>setTasks(ts=>ts.map(x=>x.id===t.id?{...x,done:!x.done}:x))} remove={()=>setTasks(ts=>ts.filter(x=>x.id!==t.id))}/>)}{!filtered.length&&<div className="empty-state"><ListTodo size={28}/><b>No tasks found</b><span>Try another filter or create a new task.</span></div>}</div></section>}
 {page==='Examinations'&&<section className="content"><PageTitle eyebrow="STAY AHEAD" title="Examinations" sub="Keep every important date in sight." action={<button className="add-btn" onClick={()=>{const n=prompt('Examination name?');if(n){const d=prompt('Date (YYYY-MM-DD)');if(d&&/^\d{4}-\d{2}-\d{2}$/.test(d))setExams(es=>[...es,{id:uid(),name:n,date:d,subject:'Examination',progress:0}])}}}><Plus size={16}/> Add exam</button>}/><div className="exam-cards">{exams.map(e=><div className="panel exam-big" key={e.id}><div className="exam-big-top"><div className="stat-icon orange"><GraduationCap size={18}/></div><button className="icon-btn small" onClick={()=>setExams(es=>es.filter(x=>x.id!==e.id))}><Trash2 size={15}/></button></div><span className="eyebrow">{e.subject}</span><h2>{e.name}</h2><div className="exam-count"><b>{days(e.date)}</b><span>days remaining</span></div><label>Preparation progress <b>{e.progress}%</b></label><input type="range" min="0" max="100" value={e.progress} onChange={ev=>setExams(es=>es.map(x=>x.id===e.id?{...x,progress:Number(ev.target.value)}:x))}/><div className="exam-date-label"><CalendarDays size={14}/>{new Date(e.date+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})}</div></div>)}</div></section>}
 {page==='Focus'&&<section className="content focus-page"><PageTitle eyebrow="DEEP WORK" title="Focus on one thing." sub="Protect your attention. Progress will follow."/><div className="timer-panel panel"><div className="timer-tabs">{['Focus','Short break','Long break'].map((m,i)=><button className={mode===m?'timer-tab selected':''} key={m} onClick={()=>{setRunning(false);setMode(m);const d=i===0?25:i===1?5:15;setDuration(d);setSeconds(d*60)}}>{m}</button>)}</div><div className="timer-ring" style={{'--progress':`${100-seconds/(duration*60)*100}%`} as React.CSSProperties}><div className="timer-inner"><span>{mode==='Focus'?'TIME TO FOCUS':'TAKE A BREATHER'}</span><strong>{mmss}</strong><small>{running?'Session in progress':'Ready when you are'}</small></div></div><div className="timer-controls"><button className="add-btn timer-start" onClick={running?()=>setRunning(false):startTimer}>{running?'Pause':'Start focus'} {running?'Ⅱ':'▶'}</button><button className="outline-btn" onClick={resetTimer}>Reset</button></div><div className="timer-settings"><label>Session length<select value={duration} disabled={running} onChange={e=>{setDuration(Number(e.target.value));setSeconds(Number(e.target.value)*60)}}><option value={25}>25 minutes</option><option value={50}>50 minutes</option><option value={90}>90 minutes</option><option value={15}>15 minutes</option></select></label><label>Studying<select value={timerSubject} onChange={e=>setTimerSubject(e.target.value)}><option>Accountancy</option><option>Economics</option><option>Mathematics</option><option>Business Studies</option><option>General</option></select></label></div></div><div className="focus-tip"><Sparkles size={18}/><div><b>Make it count</b><span>Put your phone away, close extra tabs, and give this one session your full attention.</span></div></div></section>}
 {page==='Planner'&&<section className="content"><PageTitle eyebrow="MAKE A PLAN" title="Your study planner" sub="A realistic plan beats a perfect plan you never follow."/><div className="planner-grid"><div className="panel"><div className="panel-heading"><div><h2>Today's priorities</h2><p>Start with the most meaningful work.</p></div><Target size={19}/></div>{todayTasks.filter(t=>!t.done).sort((a,b)=>['Critical','High','Medium','Low'].indexOf(a.priority)-['Critical','High','Medium','Low'].indexOf(b.priority)).map((t,i)=><div className="priority-row" key={t.id}><span className="priority-number">0{i+1}</span><div><b>{t.title}</b><small>{t.subject} · {t.minutes} min</small></div><span className={'priority-dot '+t.priority.toLowerCase()}/></div>)}{!todayTasks.filter(t=>!t.done).length&&<div className="empty-state"><CheckCircle2/><b>All caught up!</b><span>You've completed today's tasks.</span></div>}</div><div className="panel planner-goal"><div className="stat-icon purple"><Target size={18}/></div><h2>Set your daily goal</h2><p>Choose a study target that feels challenging but achievable.</p><div className="goal-number">{goal}<small> hours / day</small></div><input type="range" min="1" max="12" value={goal} onChange={e=>setGoal(Number(e.target.value))}/><div className="goal-range"><span>1 hour</span><span>12 hours</span></div><div className="goal-hint">Consistency matters more than intensity. You can adjust this anytime.</div></div></div></section>}
 {page==='Calendar'&&<section className="content"><PageTitle eyebrow="YOUR TIMELINE" title="Calendar" sub="A clear view of what's coming up."/><div className="panel calendar-panel"><div className="panel-heading"><div><h2>{new Date().toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2><p>Examinations and deadlines</p></div><CalendarDays size={20}/></div><div className="calendar-grid">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=><b key={x}>{x}</b>)}{Array.from({length:new Date(new Date().getFullYear(),new Date().getMonth(),1).getDay()},(_,i)=><span key={'e'+i}/>)}{Array.from({length:new Date(new Date().getFullYear(),new Date().getMonth()+1,0).getDate()},(_,i)=>{const d=i+1;const iso=`${today().slice(0,7)}-${String(d).padStart(2,'0')}`;const has=exams.some(e=>e.date===iso)||tasks.some(t=>t.due===iso);return <span className={(iso===today()?'cal-today ':'')+(has?'cal-event':'')} key={d}>{d}{has&&<i/>}</span>})}</div><div className="calendar-legend"><span><i className="legend-today"/>Today</span><span><i className="legend-event"/>Exam or task</span></div></div></section>}
 {page==='Progress'&&<section className="content"><PageTitle eyebrow="YOUR JOURNEY" title="Progress, not perfection." sub="Look back at how far you've come."/><div className="stats-grid"><div className="stat-card"><div className="stat-head">Total focus time <div className="stat-icon blue"><Clock3 size={17}/></div></div><div className="stat-value">{Math.floor(sessions.reduce((a,s)=>a+s.minutes,0)/60)}<small>h</small> {sessions.reduce((a,s)=>a+s.minutes,0)%60}<small>m</small></div><div className="stat-foot">Across {sessions.length} completed sessions</div></div><div className="stat-card"><div className="stat-head">Tasks completed <div className="stat-icon purple"><CheckCircle2 size={17}/></div></div><div className="stat-value">{tasks.filter(t=>t.done).length}</div><div className="stat-foot">Of {tasks.length} total tasks</div></div><div className="stat-card"><div className="stat-head">Exams tracked <div className="stat-icon orange"><GraduationCap size={17}/></div></div><div className="stat-value">{exams.length}</div><div className="stat-foot">Keep your milestones visible</div></div></div><div className="panel full-panel"><div className="panel-heading"><div><h2>Recent focus sessions</h2><p>Your completed sessions, saved on this device.</p></div><Activity size={18}/></div>{sessions.length?sessions.slice().reverse().slice(0,12).map(s=><div className="session-row" key={s.id}><div className="stat-icon blue"><Timer size={16}/></div><div><b>{s.subject}</b><small>{s.date}</small></div><strong>{s.minutes} min</strong></div>):<div className="empty-state"><Timer size={26}/><b>Your focus story starts here.</b><span>Complete a focus session to see your progress.</span><button className="text-btn" onClick={()=>setPage('Focus')}>Start a session <ArrowUpRight size={14}/></button></div>}</div></section>}
 {page==='Subjects'&&<section className="content"><PageTitle eyebrow="LEARNING SPACE" title="Your subjects" sub="Keep your learning organised."/><div className="subject-grid">{['Accountancy','Economics','Business Studies','Mathematics','English','General'].map((s,i)=><div className="panel subject-card" key={s}><div className={'subject-symbol s'+i}><BookOpen size={19}/></div><h3>{s}</h3><p>{tasks.filter(t=>t.subject===s).length} tasks · {sessions.filter(x=>x.subject===s).reduce((a,x)=>a+x.minutes,0)} focus min</p><button className="text-btn" onClick={()=>{setPage('Tasks');setSearch(s)}}>View tasks <ArrowUpRight size={14}/></button></div>)}</div></section>}
 {page==='Admin'&&profile.role==='admin'&&<AdminPanel/>}
 {page==='Settings'&&<section className="content"><PageTitle eyebrow="MAKE IT YOURS" title="Settings" sub="A workspace that works the way you do."/><div className="panel settings-panel"><h2>Profile</h2><label>Your name<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Daily study goal<select value={goal} onChange={e=>setGoal(Number(e.target.value))}>{Array.from({length:12},(_,i)=><option value={i+1} key={i}>{i+1} hours</option>)}</select></label><div className="settings-divider"/><h2>Appearance</h2><button className="outline-btn" onClick={()=>setDark(!dark)}>{dark?<Sun size={16}/>:<Moon size={16}/>} Switch to {dark?'light':'dark'} mode</button><div className="settings-divider"/><h2>Your data</h2><p className="subtext">Your tasks and study progress sync to your StudyXL account. Export a backup regularly.</p><div className="settings-actions"><button className="outline-btn" onClick={exportData}><Download size={16}/> Export backup</button><label className="outline-btn upload-btn">Import backup<input type="file" accept="application/json" onChange={e=>e.target.files?.[0]&&importData(e.target.files[0])}/></label><button className="danger-btn" onClick={()=>{if(confirm('Delete all StudyXL data from this browser? This cannot be undone.')){setTasks([]);setExams([]);setSessions([])}}}><Trash2 size={15}/> Delete activity data</button></div></div><div className="about-line">StudyXL.in · Version 1.1.0 · Built for your next chapter.</div></section>}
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

{modal&&<div className="modal-backdrop" onClick={()=>setModal(false)}>
  <div className="modal" onClick={e=>e.stopPropagation()}>
    <div className="modal-head">
      <div>
        <span className="eyebrow">MAKE IT HAPPEN</span>
        <h2>Create a task</h2>
      </div>
      <button className="icon-btn" onClick={()=>setModal(false)}>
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

        {showCustomSubject&&<div style={{marginTop:10}}>
          <input placeholder="Enter subject name" value={customSubjectName} onChange={e=>setCustomSubjectName(e.target.value)}/>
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
      <select value={newPriority} onChange={e=>setNewPriority(e.target.value as Task['priority'])}>
        {['Low','Medium','High','Critical'].map(s=><option key={s}>{s}</option>)}
      </select>
    </label>

    <div className="modal-actions">
      <button className="outline-btn" onClick={()=>setModal(false)}>Cancel</button>
      <button className="add-btn" onClick={addTask}>
        <Plus size={16}/> Create task
      </button>
    </div>
  </div>
</div>}

}
function TaskRow({task,toggle,remove}:{task:Task,toggle:()=>void,remove:()=>void}){return <div className={'task-row '+(task.done?'task-done':'')}><button className={'check-circle '+(task.done?'checked':'')} onClick={toggle}>{task.done&&<Check size={13}/>}</button><div className="task-main"><b>{task.title}</b><div className="task-meta"><span>{task.subject}</span><i/> <span>{task.due===today()?'Today':new Date(task.due+'T00:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span><i/><span><Clock3 size={12}/>{task.minutes}m</span></div></div><span className={'priority-tag '+task.priority.toLowerCase()}>{task.priority}</span><button className="task-delete" onClick={remove} title="Delete task"><Trash2 size={15}/></button></div>}
function PageTitle({eyebrow,title,sub,action}:{eyebrow:string,title:string,sub:string,action?:React.ReactNode}){return <div className="page-title-row"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p className="subtext">{sub}</p></div>{action}</div>}


function AdminPanel(){
 const [stats,setStats]=useState<any>(null);const [students,setStudents]=useState<any[]>([]);const [busy,setBusy]=useState(true);const [error,setError]=useState('');
 useEffect(()=>{let live=true;(async()=>{if(!supabase)return;const [a,b]=await Promise.all([supabase.rpc('studyxl_admin_stats'),supabase.rpc('studyxl_admin_students')]);if(!live)return;if(a.error||b.error)setError(a.error?.message||b.error?.message||'Could not load admin data');else{setStats(a.data);setStudents(b.data||[])}setBusy(false)})();return()=>{live=false}},[]);
 return <section className="content"><PageTitle eyebrow="CONTROL CENTRE" title="StudyXL administration" sub="Monitor the student community and platform activity."/><div className="stats-grid"><div className="stat-card"><div className="stat-head">Registered students</div><div className="stat-value">{stats?.students??'—'}</div><div className="stat-foot">All registered accounts</div></div><div className="stat-card"><div className="stat-head">Student workspaces</div><div className="stat-value">{stats?.workspaces??'—'}</div><div className="stat-foot">Cloud-synced profiles</div></div><div className="stat-card"><div className="stat-head">Tasks created</div><div className="stat-value">{stats?.tasks??'—'}</div><div className="stat-foot">Across all student accounts</div></div></div><div className="panel full-panel"><div className="panel-heading"><div><h2>Student directory</h2><p>Account overview. Private task content is not shown to admins.</p></div><GraduationCap/></div>{busy?<p>Loading student data…</p>:error?<p>{error}</p>:students.map((st:any)=><div className="session-row" key={st.id}><div className="avatar">{(st.display_name||'S').slice(0,1).toUpperCase()}</div><div><b>{st.display_name||'Student'}</b><small>{st.email} · Joined {new Date(st.created_at).toLocaleDateString()}</small></div><strong>{st.role}</strong></div>)}</div></section>
}

function AuthScreen(){
 const [mode,setMode]=useState<'login'|'signup'|'reset'>('signup');const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [displayName,setDisplayName]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!supabase){setMessage('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your deployment environment, then redeploy.');return;}setBusy(true);setMessage('');try{if(mode==='signup'){const {error}=await supabase.auth.signUp({email,password,options:{data:{display_name:displayName}}});if(error)throw error;setMessage('Account created. Check your email to confirm your address, then sign in.');setMode('login')}else if(mode==='login'){const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;}else{const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin});if(error)throw error;setMessage('Password reset link sent. Check your inbox.')}}catch(err:any){setMessage(err.message||'Something went wrong.')}finally{setBusy(false)}};
 return <div className="auth-shell"><div className="auth-card"><div className="auth-brand"><div className="brand-mark"><GraduationCap size={24}/></div><div><b>StudyXL.in</b><small>Plan smarter. Study better.</small></div></div><span className="eyebrow">YOUR STUDY SPACE</span><h1>{mode==='signup'?'Build your best study routine.':mode==='login'?'Welcome back.':'Reset your password.'}</h1><p className="subtext">{mode==='signup'?'Create a free account and keep your tasks, exams and progress in sync.':'Sign in to continue to your personal workspace.'}</p><form onSubmit={submit}>{mode==='signup'&&<label>Your name<input required value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Your name"/></label>}<label>Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>{mode!=='reset'&&<label>Password<input type="password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>}<button className="add-btn auth-submit" disabled={busy}>{busy?'Please wait…':mode==='signup'?'Create free account':mode==='login'?'Sign in':'Send reset link'}</button></form>{message&&<p className="auth-message">{message}</p>}<div className="auth-links">{mode==='login'?<><button onClick={()=>setMode('signup')}>Create account</button><button onClick={()=>setMode('reset')}>Forgot password?</button></>:<button onClick={()=>setMode('login')}>Already have an account? Sign in</button>}</div><small className="auth-legal">By continuing, you agree to use StudyXL responsibly. Keep your password private.</small></div></div>
}

export default function App(){
 const [session,setSession]=useState<AuthSession|null>(null);const [profile,setProfile]=useState<UserProfile|null>(null);const [checking,setChecking]=useState(true);const [configMissing]=useState(!supabase);
 useEffect(()=>{if(!supabase){setChecking(false);return;}supabase.auth.getSession().then(({data})=>setSession(data.session));const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next));return()=>subscription.unsubscribe()},[]);
 useEffect(()=>{let live=true;(async()=>{if(!session||!supabase){setProfile(null);setChecking(false);return;}const {data,error}=await supabase.from('profiles').select('id,display_name,role').eq('id',session.user.id).single();if(!live)return;if(error){setProfile({id:session.user.id,display_name:session.user.user_metadata?.display_name||'',role:'student',email:session.user.email});}else setProfile({...data,email:session.user.email});setChecking(false)})();return()=>{live=false}},[session]);
 if(checking)return <div className="auth-shell"><div className="auth-card"><h1>Opening StudyXL.in…</h1></div></div>;
 if(!supabase||!session||!profile)return <AuthScreen/>;
 return <StudentApp user={session.user} profile={profile} onSignOut={()=>supabase?.auth.signOut()}/>;
}
