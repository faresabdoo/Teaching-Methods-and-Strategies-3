/* ==========================================================================
   منطق التطبيق — طرق واستراتيجيات التدريس
   ========================================================================== */
const STORAGE_KEY = "tsd_v3_state";

const defaultState = {
  name: "",
  completed: {},   // lessonId -> {score, at}
  checks: {},      // questionKey -> true
  cardsSeen: {},   // flashcard index -> true
  examHistory: [], // {score,total,at}
  minutes: 0,
  lastDay: new Date().toDateString(),
  streak: 1
};

let state = loadState();
function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return structuredClone(defaultState);
    return Object.assign(structuredClone(defaultState), JSON.parse(raw));
  }catch{ return structuredClone(defaultState); }
}
function saveState(){
  const today = new Date().toDateString();
  if(state.lastDay !== today){
    const diff = Math.round((new Date(today) - new Date(state.lastDay)) / 86400000);
    state.streak = diff === 1 ? (state.streak||1)+1 : 1;
    state.lastDay = today;
  }
  try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }catch{}
}

/* ---------- أدوات ---------- */
const $ = (s,r=document)=>r.querySelector(s);
const $$ = (s,r=document)=>[...r.querySelectorAll(s)];
const esc = s => String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const lettersOf = s => String(s||"").split("·").map(x=>x.trim()).filter(Boolean);
const pairChips = (ls,ws,cls="") => {
  const L = lettersOf(ls);
  return (ws||[]).map((w,i)=>`<i class="${cls}"><b>${esc(L[i]||"•")}</b>${esc(w)}</i>`).join("");
};const app = $("#app");
const ar = n => String(n).replace(/[0-9]/g, d=>"٠١٢٣٤٥٦٧٨٩"[d]);

function toast(msg){
  const t = $("#toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._t); t._t = setTimeout(()=>t.classList.remove("show"), 2200);
}

/* ---------- دمج الخطّافات والأسئلة الإضافية ---------- */
function mergeExtras(){
  if(typeof NEW_UNITS !== "undefined") UNITS.push(...NEW_UNITS);
  if(typeof EXTRA_FLASHCARDS !== "undefined") FLASHCARDS.push(...EXTRA_FLASHCARDS);
  if(typeof EXTRA_EXAM !== "undefined") EXAM_BANK.push(...EXTRA_EXAM);
  UNITS.forEach((u,i)=>{
    if(!u.n) u.n = ar(i + 1);
    if(typeof UNIT_ACCENTS !== "undefined" && UNIT_ACCENTS[u.id]) u.accent = UNIT_ACCENTS[u.id];
    u.color = u.accent || "#2a9d8f";
    if(typeof UNIT_HOOKS !== "undefined" && UNIT_HOOKS[u.id]) u.hook = UNIT_HOOKS[u.id];
    if(typeof COMPARISONS !== "undefined") u.compare = COMPARISONS.filter(c=>c.unit===u.id);
    u.lessons.forEach(l=>{
      if(typeof LESSON_HOOKS !== "undefined" && LESSON_HOOKS[l.id]) l.hook = LESSON_HOOKS[l.id];
      if(typeof LESSON_CHECKS !== "undefined" && LESSON_CHECKS[l.id]) l.checks = LESSON_CHECKS[l.id];
      if(typeof LESSON_PAGES !== "undefined" && LESSON_PAGES[l.id]) l.pages = LESSON_PAGES[l.id];
    });
  });
}

/* ---------- بحث سريع ---------- */
function allLessons(){
  return UNITS.flatMap(u=>u.lessons.map(l=>({unit:u, lesson:l})));
}
function findLesson(id){
  for(const u of UNITS){
    const l = u.lessons.find(x=>x.id===id);
    if(l) return {unit:u, lesson:l};
  }
  return null;
}
function unitById(id){ return UNITS.find(u=>u.id===id); }

function progressPct(){
  const total = allLessons().length;
  const done = Object.keys(state.completed).length;
  return total ? Math.round(done/total*100) : 0;
}

/* ---------- خطّاف ---------- */
function hookHtml(h,{master=false}={}){
  if(!h) return "";
  const L = lettersOf(h.letters);
  return `<div class="${master?"master-hook":"hook"}">
    <div class="lab">${master?"الخطّاف الرئيسي للوحدة · جملة ليها معنى":"خطّاف الحفظ · جملة ليها معنى"}</div>
    ${h.story?`<div class="story">${h.story}</div>`:""}
    <div class="letters">${L.map(x=>`<b>${esc(x)}</b>`).join("")}</div>
    ${h.words?`<div class="pairs">${pairChips(h.letters,h.words)}</div>`:""}
    <div class="link">${esc(h.line)}</div>
    ${h.trap?`<div class="trap"><b>خد بالك:</b> ${esc(h.trap)}</div>`:""}
  </div>`;
}

/* ---------- محتوى الدرس ---------- */
function renderContent(blocks){
  return (blocks||[]).map(b=>{
    switch(b.t){
      case "h": return `<h3>${b.text}</h3>`;
      case "p": return `<p>${b.text}</p>`;
      case "ul": return `<ul>${b.items.map(i=>`<li>${i}</li>`).join("")}</ul>`;
      case "ol": return `<ol>${b.items.map(i=>`<li>${i}</li>`).join("")}</ol>`;
      case "note": return `<div class="note ${b.kind||"info"}">${b.text}</div>`;
      case "cards": return `<div class="mini-cards">${b.items.map(c=>`<div class="mini-card"><b>${esc(c.title)}</b>${c.text?`<span>${esc(c.text)}</span>`:""}</div>`).join("")}</div>`;
      case "table": return `<div class="table-wrap"><table style="min-width:${Math.max(340, b.head.length*135)}px"><thead><tr>${b.head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${b.rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
      default: return "";
    }
  }).join("");
}

/* ---------- خلط الاختيارات ---------- */
function shuffleQ(q){
  const idx = q.options.map((_,i)=>i);
  for(let i=idx.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [idx[i],idx[j]]=[idx[j],idx[i]]; }
  return { q:q.q, options: idx.map(i=>q.options[i]), a: idx.indexOf(q.a), why:q.why };
}

/* ---------- وقفة تثبيت ---------- */
let checkSeq = 0;
function checkHtml(raw, key){
  const q = shuffleQ(raw);
  const id = `chk-${key}-${checkSeq++}`;
  return `<div class="check" data-key="${esc(key)}" id="${id}">
    <div class="lab">وقفة تثبيت</div>
    <div class="q">${esc(q.q)}</div>
    <div class="opts">
      ${q.options.map((o,i)=>`<button class="opt" type="button" data-i="${i}" data-a="${q.a}">${esc(o)}</button>`).join("")}
    </div>
    <div class="why">${esc(q.why||"")}</div>
  </div>`;
}
function bindChecks(root, onAnswer){
  $$(".check",root).forEach(box=>{
    const key = box.dataset.key;
    if(state.checks[key]) box.classList.add("answered");
    $$(".opt",box).forEach(btn=>{
      btn.addEventListener("click",()=>{
        if(box.classList.contains("answered")) return;
        const i = +btn.dataset.i, a = +btn.dataset.a;
        $$(".opt",box).forEach((b,j)=>{
          if(j===a) b.classList.add("right");
          else if(j===i) b.classList.add("wrong");
        });
        box.classList.add("answered");
        state.checks[key] = true; saveState();
        if(onAnswer) onAnswer(i===a);
      });
    });
  });
}

/* ---------- اختبار قصير ---------- */
function quizHtml(rawQuestions, prefix){
  return rawQuestions.map(shuffleQ).map((q,qi)=>`
    <div class="quiz-block" data-a="${q.a}">
      <div class="quiz-q">${qi+1}. ${esc(q.q)}</div>
      <div class="quiz-opts">
        ${q.options.map((o,oi)=>`<button class="quiz-opt" type="button" data-i="${oi}">${esc(o)}</button>`).join("")}
      </div>
      <div class="quiz-why">${esc(q.why||"")}</div>
    </div>`).join("");
}
function bindQuiz(root, onDone){
  const blocks = $$(".quiz-block",root);
  let answered = 0, correct = 0;
  blocks.forEach(block=>{
    const a = +block.dataset.a;
    let locked = false;
    $$(".quiz-opt",block).forEach(btn=>{
      btn.addEventListener("click",()=>{
        if(locked) return; locked = true;
        const i = +btn.dataset.i;
        $$(".quiz-opt",block).forEach((b,j)=>{
          if(j===a) b.classList.add("right");
          else if(j===i) b.classList.add("wrong");
        });
        block.querySelector(".quiz-why").classList.add("show");
        answered++; if(i===a) correct++;
        if(answered===blocks.length){
          const res = root.querySelector(".result");
          if(res){
            res.classList.add("show");
            res.textContent = `نتيجتك: ${correct} من ${blocks.length}`;
          }
          if(onDone) onDone(correct, blocks.length);
        }
      });
    });
  });
}

/* ---------- مطابقة ---------- */
function bindMatch(root, pairs, onDone){
  const left = $$(".match-item[data-side='l']",root);
  const right = $$(".match-item[data-side='r']",root);
  let sel = null, matched = 0;
  const done = ()=> matched===pairs.length && onDone && onDone();
  [...left,...right].forEach(el=>{
    el.addEventListener("click",()=>{
      if(el.classList.contains("matched")) return;
      if(!sel){ sel = el; el.classList.add("sel"); return; }
      if(sel===el){ el.classList.remove("sel"); sel=null; return; }
      const sameSide = sel.dataset.side===el.dataset.side;
      if(sameSide){ sel.classList.remove("sel"); sel=el; el.classList.add("sel"); return; }
      const a = sel.dataset.pair, b = el.dataset.pair;
      if(a===b){
        sel.classList.remove("sel"); sel.classList.add("matched"); el.classList.add("matched");
        matched++; sel=null; toast("صح ✔");
        done();
      }else{
        el.classList.add("wrong"); sel.classList.remove("sel");
        const prev = el; setTimeout(()=>prev.classList.remove("wrong"),600);
        sel=null; toast("مش دي — جرّب تاني");
      }
    });
  });
}

/* ---------- سحب/تصنيف ---------- */
function bindDrag(root, activity, onDone){
  const cats = activity.categories;
  const items = $$(".drag-item",root);
  const zones = $$(".drop-zone",root);
  let placed = 0;
  const sel = {el:null};
  items.forEach(it=>{
    it.addEventListener("click",()=>{
      if(it.classList.contains("placed")) return;
      $$(".drag-item",root).forEach(x=>x.classList.remove("sel"));
      it.classList.add("sel"); sel.el = it;
    });
  });
  zones.forEach(z=>{
    z.addEventListener("click",()=>{
      if(!sel.el) return;
      const cat = +z.dataset.cat;
      const want = +sel.el.dataset.cat;
      if(cat===want){
        sel.el.classList.remove("sel"); sel.el.classList.add("placed");
        z.querySelector(".drop-list").appendChild(sel.el);
        placed++; sel.el=null; toast("صح ✔");
        if(placed===items.length && onDone) onDone();
      }else{
        z.classList.add("wrong"); setTimeout(()=>z.classList.remove("wrong"),600);
        toast("مش الفئة الصح");
      }
    });
  });
}

/* ==========================================================================
   الشاشات
   ========================================================================== */

function viewHome(){
  const totalLessons = allLessons().length;
  app.innerHTML = `
  <section class="hero">
    <span class="kicker">مذاكرة بخطّافات ليها معنى</span>
    <h2>طرق واستراتيجيات التدريس — في ٨ وحدات</h2>
    <p>كل وحدة فيها خطّاف رئيسي، وكل درس فيه خطّاف صغير: جملة قصيرة ليها معنى، وحروفها الأولى هي أول حروف الكلمات اللي محتاج تحفظها. وأسئلة تثبيت جوّه الشرح، وقسم مراجعة واحد يجمع الخطّافات والبطاقات والاختبار.</p>
    <div class="chips">
      <div class="chip"><b>${ar(UNITS.length)}</b> وحدات</div>
      <div class="chip"><b>${ar(totalLessons)}</b> درس</div>
      <div class="chip"><b>${ar(Object.keys(UNIT_HOOKS||{}).length)}</b> خطّاف رئيسي</div>
      <div class="chip"><b>${ar(EXAM_BANK.length)}</b> سؤال اختبار</div>
    </div>
    <div class="btn-row">
      <a class="btn btn-primary" href="#/course">ابدأ من المقرر</a>
      <a class="btn btn-ghost" href="#/review">المراجعة في الآخر</a>
    </div>
  </section>

  <div class="section-title"><h3>الخطّافات في سطر واحد</h3><div class="rule"></div></div>
  <div class="hook-grid">
    ${UNITS.map(u=>u.hook?`<a class="hook-card" href="#/unit/${u.id}" style="color:inherit">
      <div class="ref">الوحدة ${u.n||""} · ${esc(u.title.replace(/^الوحدة \S+:\s*/,""))}</div>
      <div class="story">${u.hook.story||esc(u.hook.line)}</div>
      <div class="letters">${lettersOf(u.hook.letters).map(l=>`<b>${esc(l)}</b>`).join("")}</div>
    </a>`:"").join("")}
  </div>

  <div class="section-title"><h3>الوحدات</h3><div class="rule"></div></div>
  <div class="units">
    ${UNITS.map(u=>{
      const done = u.lessons.filter(l=>state.completed[l.id]).length;
      return `<a class="unit-card" href="#/unit/${u.id}" style="--uc:${u.accent||"#2a9d8f"}">
        <div class="u-top"><div class="u-num">${u.n||""}</div><h4>${esc(u.title.replace(/^الوحدة \S+:\s*/,""))}</h4></div>
        <div class="u-desc">${esc(u.intro||"")}</div>
        ${u.hook?`<div class="u-hook">${u.hook.story||esc(u.hook.line)}</div>`:""}
        <div class="u-meta"><span>${ar(u.lessons.length)} دروس</span><span>خلصت ${ar(done)}</span></div>
      </a>`;
    }).join("")}
  </div>`;
}

function viewCourse(){
  app.innerHTML = `
  <div class="crumb"><a href="#/home">الرئيسية</a> / المقرر</div>
  <div class="page-head">
    <h2>${esc(COURSE.title)}</h2>
    <p>${esc(COURSE.subtitle)} · ${esc(COURSE.description)}</p>
  </div>
  <div class="stats">
    <div class="stat"><b>${ar(progressPct())}٪</b><span>تقدمك</span></div>
    <div class="stat"><b>${ar(UNITS.length)}</b><span>وحدات</span></div>
    <div class="stat"><b>${ar(allLessons().length)}</b><span>دروس</span></div>
    <div class="stat"><b>${ar(state.streak)}</b><span>يوم متتابع</span></div>
  </div>
  ${UNITS.map(u=>`
    <div class="section-title"><h3>${esc(u.title)}</h3><div class="rule"></div></div>
    ${u.hook?`<div class="u-hook" style="background:var(--soft);border-radius:10px;padding:8px 12px;font-size:.83rem;font-weight:900">
      ${u.hook.story||esc(u.hook.line)}
    </div>`:""}
    <div class="lesson-list">
      ${u.lessons.map((l,i)=>{
        const done = !!state.completed[l.id];
        return `<a class="lesson-item ${done?"done":""}" href="#/lesson/${l.id}">
          <div class="n">${done?"✔":ar(i+1)}</div>
          <div class="t"><b>${esc(l.title)}</b><span>${esc(l.hook?l.hook.letters:"")} ${l.hook?"·":""} ${ar(l.duration||5)} دقيقة</span></div>
          <div class="go">افتح ←</div>
        </a>`;
      }).join("")}
    </div>`).join("")}`;
}

function viewUnit(id){
  const u = unitById(id);
  if(!u){ location.hash="#/course"; return; }
  app.innerHTML = `
  <div class="crumb"><a href="#/home">الرئيسية</a> / <a href="#/course">المقرر</a> / ${esc(u.title)}</div>
  <div class="page-head">
    <h2>${esc(u.title)}</h2>
    <p>${esc(u.intro||"")}</p>
  </div>
  ${hookHtml(u.hook,{master:true})}
  <div class="lesson-list">
    ${u.lessons.map((l,i)=>{
      const done = !!state.completed[l.id];
      return `<a class="lesson-item ${done?"done":""}" href="#/lesson/${l.id}">
        <div class="n">${done?"✔":ar(i+1)}</div>
        <div class="t"><b>${esc(l.title)}</b><span>${esc(l.objective||"")}${l.pages?` · ${esc(l.pages)}`:""}</span></div>
        <div class="go">افتح ←</div>
      </a>`;
    }).join("")}
  </div>
  ${u.compare&&u.compare.length?`
  <div class="section-title"><h3>مقارنات الوحدة</h3><div class="rule"></div></div>
  <p class="small muted" style="margin:-6px 0 10px">الجداول العريضة اسحبها أفقيًا على الموبايل.</p>
  ${u.compare.map(c=>`<div class="activity">
    <h3>${esc(c.title)}</h3>
    <div class="instr">${esc(c.pages||"")}</div>
    <div class="table-wrap"><table style="min-width:${Math.max(340, c.head.length*135)}px"><thead><tr>${c.head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead>
    <tbody>${c.rows.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <div class="note tip" style="margin-bottom:0"><b>مفتاح المقارنة:</b> ${esc(c.key||"")}</div>
  </div>`).join("")}`:""}
  ${u.essays&&u.essays.length?`
  <div class="section-title"><h3>أسئلة مقالية متوقعة</h3><div class="rule"></div></div>
  ${u.essays.map(e=>`<div class="activity">
    <div class="quiz-q">${esc(e.q)}</div>
    <div class="instr">نقاط الإجابة اللي تكسبك الدرجة:</div>
    <ul style="margin:0;padding-inline-start:20px">${e.outline.map(o=>`<li style="font-size:.88rem">${esc(o)}</li>`).join("")}</ul>
  </div>`).join("")}`:""}
  ${u.examTip?`<div class="summary"><h3>طريقة الحفظ والتذكّر في الامتحان</h3><p style="margin:0;color:rgba(255,255,255,.95);font-size:.9rem">${esc(u.examTip)}</p></div>`:""}
  <div class="btn-row"><a class="btn btn-ghost" href="#/review">روح للمراجعة</a></div>`;
}

function viewLesson(id){
  const found = findLesson(id);
  if(!found){ location.hash="#/course"; return; }
  const {unit:u, lesson:l} = found;
  const flat = allLessons();
  const idx = flat.findIndex(x=>x.lesson.id===id);
  const prev = flat[idx-1], next = flat[idx+1];
  const blocks = l.content||[];
  const half = Math.ceil(blocks.length/2);
  const checks = l.checks||[];
  const firstChecks = checks.slice(0,1);
  const restChecks = checks.slice(1);

  let actHtml = "";
  if(l.activity){
    const a = l.activity;
    if(a.type==="quiz"){
      actHtml = `<div class="activity">
        <h3>اختبر نفسك</h3><div class="instr">${esc(a.instruction||"")}</div>
        ${quizHtml(a.questions,"act")}
        <div class="result"></div>
      </div>`;
    }else if(a.type==="match"){
      const L = a.pairs.map((p,i)=>`<button class="match-item" type="button" data-side="l" data-pair="${i}">${esc(p.left)}</button>`).join("");
      const R = a.pairs.map((p,i)=>`<button class="match-item" type="button" data-side="r" data-pair="${i}">${esc(p.right)}</button>`).join("");
      actHtml = `<div class="activity">
        <h3>وصّل</h3><div class="instr">${esc(a.instruction||"")}</div>
        <div class="match-grid"><div class="match-col">${L}</div><div class="match-col">${R}</div></div>
      </div>`;
    }else if(a.type==="drag"){
      actHtml = `<div class="activity">
        <h3>صنّف</h3><div class="instr">${esc(a.instruction||"")} — اضغط العنصر بعدين اضغط الفئة.</div>
        <div class="mini-cards">${a.items.map((it,i)=>`<button class="drag-item match-item" type="button" data-cat="${it.cat}">${esc(it.text)}</button>`).join("")}</div>
        <div class="mini-cards">${a.categories.map((c,i)=>`<div class="drop-zone" data-cat="${i}" style="border:2px dashed var(--line);border-radius:10px;padding:10px;min-height:70px">
          <b style="font-size:.85rem;color:var(--acc)">${esc(c)}</b><div class="drop-list"></div></div>`).join("")}</div>
      </div>`;
    }
  }
  const quizArr = l.quiz && l.quiz.length ? `<div class="activity">
      <h3>أسئلة على الدرس</h3><div class="instr">جاوب وشوف التفسير فورًا.</div>
      ${quizHtml(l.quiz,"lq")}<div class="result"></div>
    </div>` : "";

  app.innerHTML = `
  <div class="crumb"><a href="#/course">المقرر</a> / <a href="#/unit/${u.id}">${esc(u.title)}</a></div>
  <div class="lesson-head">
    <h2>${esc(l.title)}</h2>
    <div class="obj">${esc(l.objective||"")}${l.pages?` <span style="color:var(--acc);font-weight:900">· من الملف: ${esc(l.pages)}</span>`:""}</div>
  </div>
  <div class="lesson-body">
    ${hookHtml(l.hook)}
    ${renderContent(blocks.slice(0,half))}
    ${firstChecks.map((q,i)=>checkHtml(q,`${l.id}-a${i}`)).join("")}
    ${renderContent(blocks.slice(half))}
    ${restChecks.map((q,i)=>checkHtml(q,`${l.id}-b${i}`)).join("")}
    ${actHtml}
    ${quizArr}
    ${l.summary?`<div class="summary"><h3>خلاصة الدرس</h3><ul>${l.summary.map(s=>`<li>${esc(s)}</li>`).join("")}</ul></div>`:""}
  </div>
  <div class="lesson-nav">
    ${prev?`<a class="btn btn-ghost" href="#/lesson/${prev.lesson.id}">→ السابق</a>`:"<span></span>"}
    ${next?`<a class="btn btn-primary" href="#/lesson/${next.lesson.id}">التالي ←</a>`:`<a class="btn btn-primary" href="#/review">المراجعة</a>`}
  </div>`;

  bindChecks(app, ok=>{ if(!ok) toast("راجع الخطّاف فوق"); });
  $$(".activity",app).forEach((root,i)=>{
    const q = root.querySelector(".quiz-block");
    if(q) bindQuiz(root, (c,t)=>{
      if(!state.completed[l.id] || (state.completed[l.id].score||0) < c){
        state.completed[l.id] = {score:c, total:t, at:Date.now()};
        saveState();
      }
      if(c===t) toast("تمام — الدرس اتقفل ✔");
    });
    const m = root.querySelector(".match-grid");
    if(m) bindMatch(root, l.activity.pairs, ()=>{
      state.completed[l.id] = {score:1,total:1,at:Date.now()}; saveState(); toast("الدرس اتقفل ✔");
    });
    const d = root.querySelector(".drag-item");
    if(d) bindDrag(root, l.activity, ()=>{
      state.completed[l.id] = {score:1,total:1,at:Date.now()}; saveState(); toast("الدرس اتقفل ✔");
    });
  });
  const lq = $$(".activity",app).find(x=>x.querySelector(".quiz-block") && !x.querySelector(".instr")?.textContent.includes("اختبر"));
  if(l.quiz && l.quiz.length){
    const box = $$(".activity",app).find(x=>x.querySelector(".quiz-block"));
  }
  updateTopBar();
  window.scrollTo(0,0);
}

/* ==========================================================================
   المراجعة · تقدّمي · الموجّه
   ========================================================================== */

let reviewTab = "hooks";

function viewReview(tab){
  reviewTab = tab || reviewTab;
  app.innerHTML = `
  <div class="crumb"><a href="#/home">الرئيسية</a> / المراجعة</div>
  <div class="page-head">
    <h2>المراجعة</h2>
    <p>كل الخطّافات في مكان واحد، وبطاقات المراجعة، والاختبار الشامل. ابدأ بالخطّافات، اختبر نفسك، وبعدها امتحن.</p>
  </div>
  <div class="tabs">
    <button class="tab ${reviewTab==="hooks"?"active":""}" data-tab="hooks">الخطّافات</button>
    <button class="tab ${reviewTab==="cards"?"active":""}" data-tab="cards">البطاقات</button>
    <button class="tab ${reviewTab==="exam"?"active":""}" data-tab="exam">الاختبار</button>
    <button class="tab ${reviewTab==="compare"?"active":""}" data-tab="compare">المقارنات</button>
    <button class="tab ${reviewTab==="method"?"active":""}" data-tab="method">منهجية الحفظ</button>
  </div>
  <div class="review-sec ${reviewTab==="hooks"?"active":""}" id="sec-hooks"></div>
  <div class="review-sec ${reviewTab==="cards"?"active":""}" id="sec-cards"></div>
  <div class="review-sec ${reviewTab==="exam"?"active":""}" id="sec-exam"></div>
  <div class="review-sec ${reviewTab==="compare"?"active":""}" id="sec-compare"></div>
  <div class="review-sec ${reviewTab==="method"?"active":""}" id="sec-method"></div>`;

  $$(".tab",app).forEach(t=>t.addEventListener("click",()=>{
    reviewTab = t.dataset.tab;
    $$(".tab",app).forEach(x=>x.classList.toggle("active",x===t));
    $$(".review-sec",app).forEach(s=>s.classList.toggle("active",s.id==="sec-"+reviewTab));
  }));

  renderHooksSec();
  renderCardsSec();
  renderExamSec();
  renderCompareSec();
  renderMethodSec();
}

function renderHooksSec(){
  const box = $("#sec-hooks",app);
  box.innerHTML = `
    <div class="exam-bar">
      <div class="t">${ar(UNITS.length)} وحدات · ${ar(allLessons().filter(l=>l.lesson.hook).length)} خطّاف درس</div>
      <button class="btn btn-sun" id="testToggle" type="button">وضع الاختبار</button>
    </div>
    ${UNITS.map(u=>`
      <div class="section-title"><h3>${esc(u.title)}</h3><div class="rule"></div></div>
      ${u.hook?`<div class="hook-card" style="margin-bottom:10px">
        <div class="ref">الخطّاف الرئيسي · ${esc(u.pages||"")}</div>
        <div class="story">${u.hook.story||esc(u.hook.line)}</div>
        <div class="letters">${lettersOf(u.hook.letters).map(l=>`<b>${esc(l)}</b>`).join("")}</div>
        <div class="pairs">${pairChips(u.hook.letters,u.hook.words)}</div>
        <div class="link">${esc(u.hook.line)}</div>
      </div>`:""}
      <div class="hook-grid">
        ${u.lessons.filter(l=>l.hook).map(l=>`<div class="hook-card">
          <div class="ref">${esc(l.title)}</div>
          <div class="story">${l.hook.story||esc(l.hook.line)}</div>
          <div class="letters">${lettersOf(l.hook.letters).map(x=>`<b>${esc(x)}</b>`).join("")}</div>
          <div class="pairs">${pairChips(l.hook.letters,l.hook.words)}</div>
          <div class="link">${esc(l.hook.line)}</div>
          ${l.hook.trap?`<div class="trap"><b>خد بالك:</b> ${esc(l.hook.trap)}</div>`:""}
        </div>`).join("")}
      </div>`).join("")}`;

  $("#testToggle",box).addEventListener("click",()=>{
    const on = document.body.classList.toggle("review-test");
    $("#testToggle",box).textContent = on ? "إظهار الكلمات" : "وضع الاختبار";
    $$(".hook-card",box).forEach(c=>c.classList.remove("open"));
  });
  $$(".hook-card",box).forEach(c=>c.addEventListener("click",()=>{
    if(document.body.classList.contains("review-test")) c.classList.toggle("open");
  }));
}

let cardIdx = 0, cardFilter = "all", cardFlipped = false;
function cardDeck(){
  return cardFilter==="all" ? FLASHCARDS : FLASHCARDS.filter(c=>c.unit===cardFilter);
}
function renderCardsSec(){
  const box = $("#sec-cards",app);
  const deck = cardDeck();
  if(cardIdx >= deck.length) cardIdx = 0;
  const c = deck[cardIdx];
  box.innerHTML = `
    <div class="tabs" style="margin-top:0">
      <button class="tab ${cardFilter==="all"?"active":""}" data-f="all">الكل (${FLASHCARDS.length})</button>
      ${UNITS.map(u=>`<button class="tab ${cardFilter===u.id?"active":""}" data-f="${u.id}">${esc(u.title.replace(/^الوحدة \S+:\s*/,""))} (${FLASHCARDS.filter(f=>f.unit===u.id).length})</button>`).join("")}
    </div>
    ${deck.length?`
    <div class="flash" id="flashCard">
      <div>
        <div class="term">${esc(c.term)}</div>
        <div class="def" id="flashDef" style="display:none">${esc(c.def)}</div>
        <div class="small muted mt-2">${cardFlipped?"":"اضغط لعرض التعريف"}</div>
      </div>
    </div>
    <div class="flash-ctrl">
      <button class="btn btn-ghost" id="prevCard" type="button">→ السابق</button>
      <button class="btn btn-primary" id="flipCard" type="button">اقلب البطاقة</button>
      <button class="btn btn-ghost" id="nextCard" type="button">التالي ←</button>
    </div>
    <div class="bar mt-2"><i style="width:${Math.round(Object.keys(state.cardsSeen).length/FLASHCARDS.length*100)}%"></i></div>
    <p class="small muted">راجعت ${Object.keys(state.cardsSeen).length} من ${FLASHCARDS.length} بطاقة · البطاقة ${cardIdx+1}/${deck.length}</p>
    `:`<p class="muted">مفيش بطاقات في الوحدة دي.</p>`}`;

  $$(".tab",box).forEach(t=>t.addEventListener("click",()=>{
    cardFilter = t.dataset.f; cardIdx = 0; cardFlipped = false; renderCardsSec();
  }));
  const flash = $("#flashCard",box);
  if(flash){
    if(cardFlipped) $("#flashDef",box).style.display="block";
    flash.addEventListener("click",()=>{
      cardFlipped = !cardFlipped;
      $("#flashDef",box).style.display = cardFlipped?"block":"none";
      state.cardsSeen[FLASHCARDS.indexOf(c)] = true; saveState();
    });
    $("#nextCard",box).addEventListener("click",()=>{cardIdx=(cardIdx+1)%deck.length;cardFlipped=false;state.cardsSeen[FLASHCARDS.indexOf(c)]=true;saveState();renderCardsSec();});
    $("#prevCard",box).addEventListener("click",()=>{cardIdx=(cardIdx-1+deck.length)%deck.length;cardFlipped=false;renderCardsSec();});
    $("#flipCard",box).addEventListener("click",()=>{cardFlipped=!cardFlipped;$("#flashDef",box).style.display=cardFlipped?"block":"none";});
  }
}

let examTimer = null;
function renderExamSec(){
  const box = $("#sec-exam",app);
  const best = state.examHistory.reduce((a,b)=>Math.max(a,b.score),0);
  box.innerHTML = `
    <div class="exam-bar">
      <div class="t">بنك الأسئلة: <b>${ar(EXAM_BANK.length)}</b> سؤال · أحسن نتيجة: <b>${best?ar(best):"—"}</b></div>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="timer" id="examTimer" style="display:none">00:00</span>
        <button class="btn btn-primary" id="startExam" type="button">ابدأ اختبار ٢٠ سؤال</button>
      </div>
    </div>
    <div id="examBody"></div>`;
  $("#startExam",box).addEventListener("click",()=>startExam(box));
}

function startExam(box){
  clearInterval(examTimer);
  const pool = [...EXAM_BANK].sort(()=>Math.random()-0.5).slice(0,20).map(shuffleQ);
  let answers = new Array(pool.length).fill(-1);
  let remaining = 20*60;
  const body = $("#examBody",box);
  const timerEl = $("#examTimer",box);
  timerEl.style.display="inline-block";
  $("#startExam",box).textContent = "اختبار جديد";
  body.innerHTML = `
    ${pool.map((q,i)=>`<div class="activity" data-q="${i}">
      <div class="quiz-q">${i+1}. ${esc(q.q)}</div>
      <div class="quiz-opts">${q.options.map((o,j)=>`<button class="quiz-opt" type="button" data-i="${j}">${esc(o)}</button>`).join("")}</div>
    </div>`).join("")}
    <div class="btn-row"><button class="btn btn-dark" id="submitExam" type="button">سلّم الاختبار</button></div>
    <div id="examResult"></div>`;
  $$(".activity",body).forEach(act=>{
    const qi = +act.dataset.q;
    $$(".quiz-opt",act).forEach(btn=>{
      btn.addEventListener("click",()=>{
        answers[qi] = +btn.dataset.i;
        $$(".quiz-opt",act).forEach(b=>b.style.borderColor="");
        btn.style.borderColor = "var(--acc)";
      });
    });
  });
  const tick = ()=>{
    remaining--;
    const m = String(Math.floor(remaining/60)).padStart(2,"0"), s = String(remaining%60).padStart(2,"0");
    timerEl.textContent = `${m}:${s}`;
    if(remaining<=0){ clearInterval(examTimer); submit(true); }
  };
  examTimer = setInterval(tick,1000);
  timerEl.textContent = "20:00";
  function submit(timeout){
    clearInterval(examTimer);
    let score = 0;
    $$(".activity",body).forEach(act=>{
      const qi = +act.dataset.q, a = pool[qi].a, chosen = answers[qi];
      $$(".quiz-opt",act).forEach((b,j)=>{
        if(j===a) b.classList.add("right");
        else if(j===chosen) b.classList.add("wrong");
      });
      if(chosen===a) score++;
    });
    state.examHistory.push({score, total:pool.length, at:Date.now()});
    saveState();
    $("#examResult",body).innerHTML = `<div class="summary"><h3>النتيجة</h3>
      <p style="font-size:1.4rem;font-weight:900;margin:0">${score} من ${pool.length} ${timeout?"(انتهى الوقت)":""}</p>
      <p style="margin:6px 0 0;color:rgba(255,255,255,.85)">${score>=pool.length*0.6?"عدّي — راجع اللي غلطت فيه":"راجع الخطّافات ورجّع الاختبار"}</p></div>`;
    $("#submitExam",body).style.display="none";
    window.scrollTo({top:0,behavior:"smooth"});
  }
  $("#submitExam",body).addEventListener("click",()=>submit(false));
}

function renderCompareSec(){
  const box = $("#sec-compare",app);
  if(!box) return;
  box.innerHTML = `
    <div class="note info">كل جدول هنا فرق راسمه المحاضرات نفسه — مفيش مقارنة من برّه الملف. الجداول العريضة على الموبايل اسحبها أفقيًا.</div>
    ${COMPARISONS.map(c=>{
      const u = unitById(c.unit);
      return `<div class="activity">
        <h3>${esc(c.title)}</h3>
        <div class="instr">${esc(u?u.title.replace(/^الوحدة \S+:\s*/,""):"")} · ${esc(c.pages||"")}</div>
        <div class="table-wrap"><table style="min-width:${Math.max(340, c.head.length*135)}px"><thead><tr>${c.head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${c.rows.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <div class="note tip" style="margin-bottom:0"><b>مفتاح المقارنة:</b> ${esc(c.key||"")}</div>
      </div>`;
    }).join("")}
    <div class="section-title"><h3>${esc(STRATEGY_TABLE.title)}</h3><div class="rule"></div></div>
    <div class="activity">
      <div class="instr">${esc(STRATEGY_TABLE.pages)} — كل خلية من صفحة الوحدة نفسها.</div>
      <div class="table-wrap"><table style="min-width:${Math.max(340, STRATEGY_TABLE.head.length*135)}px"><thead><tr>${STRATEGY_TABLE.head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${STRATEGY_TABLE.rows.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="note tip" style="margin-bottom:0"><b>مفتاح المقارنة:</b> ${esc(STRATEGY_TABLE.key)}</div>
    </div>`;
}

function renderMethodSec(){
  const box = $("#sec-method",app);
  box.innerHTML = `
    <div class="summary"><h3>خطة الحفظ والتذكّر</h3>
      <ul>
        <li><b>١.</b> اقرأ الخطّاف الرئيسي للوحدة أول حاجة — الحروف بس.</li>
        <li><b>٢.</b> افتح الدرس، اقرأ الكلمات اللي جنب كل حرف، وقولهم بصوتك مرة.</li>
        <li><b>٣.</b> اقفل الصفحة واكتب الحروف على ورقة، وجرّب تفكّ الكلمات لوحدك.</li>
        <li><b>٤.</b> جاوب وقفة التثبيت وأسئلة الدرس — الغلط يوديك للخطّاف تاني.</li>
        <li><b>٥.</b> قبل الامتحان بساعة: قسم المراجعة ← الخطّافات ← وضع الاختبار، ولف على الوحدات كلها.</li>
      </ul>
    </div>
    ${UNITS.filter(u=>u.examTip).map(u=>`<div class="note tip"><b>${esc(u.title.replace(/^الوحدة \S+:\s*/,""))}:</b> ${esc(u.examTip)}</div>`).join("")}
    ${UNITS.filter(u=>u.essays&&u.essays.length).map(u=>`
      <div class="section-title"><h3>مقالي متوقع · ${esc(u.title.replace(/^الوحدة \S+:\s*/,""))}</h3><div class="rule"></div></div>
      ${u.essays.map(e=>`<div class="activity">
        <div class="quiz-q">${esc(e.q)}</div>
        <ul style="margin:8px 0 0;padding-inline-start:20px">${e.outline.map(o=>`<li style="font-size:.86rem">${esc(o)}</li>`).join("")}</ul>
      </div>`).join("")}`).join("")}`;
}

function viewDashboard(){
  const flat = allLessons();
  const done = flat.filter(x=>state.completed[x.lesson.id]).length;
  app.innerHTML = `
  <div class="crumb"><a href="#/home">الرئيسية</a> / تقدّمي</div>
  <div class="page-head"><h2>تقدّمي</h2><p>كل حاجة محفوظة على الجهاز ده.</p></div>
  <div class="stats">
    <div class="stat"><b>${ar(progressPct())}٪</b><span>نسبة الإنجاز</span></div>
    <div class="stat"><b>${ar(done)}/${ar(flat.length)}</b><span>دروس مكتملة</span></div>
    <div class="stat"><b>${ar(Object.keys(state.checks).length)}</b><span>وقفات تثبيت</span></div>
    <div class="stat"><b>${ar(state.streak)}</b><span>يوم متتابع</span></div>
  </div>
  <div class="section-title"><h3>الوحدات</h3><div class="rule"></div></div>
  ${UNITS.map(u=>{
    const d = u.lessons.filter(l=>state.completed[l.id]).length;
    const pct = Math.round(d/u.lessons.length*100);
    return `<div class="stat" style="margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <span style="font-size:.88rem;font-weight:900;color:var(--ink)">${esc(u.title.replace(/^الوحدة \S+:\s*/,""))}</span>
        <span class="small muted">${d}/${u.lessons.length}</span>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
    </div>`;
  }).join("")}
  <div class="section-title"><h3>آخر الاختبارات</h3><div class="rule"></div></div>
  ${state.examHistory.length?`<div class="mini-cards">${state.examHistory.slice(-6).reverse().map(e=>`<div class="mini-card"><b>${e.score} / ${e.total}</b><span>${new Date(e.at).toLocaleString("ar-EG")}</span></div>`).join("")}</div>`:`<p class="muted small">لسه مفيش اختبارات.</p>`}
  <div class="btn-row"><button class="btn btn-ghost" id="resetBtn" type="button">تصفير التقدم</button></div>`;
  $("#resetBtn",app).addEventListener("click",()=>{
    if(confirm("هتمسح كل التقدم؟")){ state = structuredClone(defaultState); saveState(); viewDashboard(); updateTopBar(); }
  });
}

function updateTopBar(){
  const bar = $("#topProgress");
  if(bar) bar.style.width = progressPct()+"%";
  $$(".main-nav a, .bottom-nav a").forEach(a=>{
    const r = a.dataset.nav;
    const active = (location.hash.startsWith("#/"+r)) || (r==="review" && /#\/(review|cards|exam)/.test(location.hash));
    a.classList.toggle("active", active);
  });
}

function router(){
  const hash = location.hash || "#/home";
  const parts = hash.replace(/^#\/?/,"").split("/");
  const route = parts[0] || "home";
  const arg = parts[1];
  window.scrollTo(0,0);
  switch(route){
    case "course": viewCourse(); break;
    case "unit": viewUnit(arg); break;
    case "lesson": viewLesson(arg); break;
    case "review": viewReview(arg); break;
    case "cards": viewReview("cards"); break;
    case "exam": viewReview("exam"); break;
    case "dashboard": viewDashboard(); break;
    default: viewHome();
  }
  updateTopBar();
}

mergeExtras();
window.addEventListener("hashchange", router);
router();
