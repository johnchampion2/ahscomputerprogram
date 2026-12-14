const P=["Microsoft Windows","Microsoft Word","Microsoft Excel","Microsoft Access","Microsoft PowerPoint","Microsoft Publisher","Internet"];
const SH=["Windows","Word","Excel","Access","PowerPoint","Publisher","Internet"];
const PASS_MARK=50;
const $=i=>document.getElementById(i);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const interp=s=>s===null||s===""||s===undefined?"Incomplete Grade":s>=75?"Distinction":s>=65?"Credit":s>=50?"Pass":"Fail";
const badge=t=>`<span class="b ${String(t).split(" ")[0]}">${esc(t)}</span>`;
const isDone=st=>st.final!=="Incomplete";
const failedPrograms=st=>P.filter((p,i)=>st.scores[i]!==null&&Number(st.scores[i])<PASS_MARK);
const isIncomplete=st=>!isDone(st)||failedPrograms(st).length>0;
const isEligible=st=>isDone(st)&&Number(st.final)>=PASS_MARK&&!failedPrograms(st).length;   // every program must be graded and pass
let S=JSON.parse(sessionStorage.getItem("ahs")||"null"),students=[],YR=[],cur=null,page="home",yfInit=false,yearsLoaded=false,isFirst=false,gradingOpen=true;

/* ---------- loader, API, dialogs ---------- */
let loadCount=0;
function loading(d){loadCount=Math.max(0,loadCount+d);$("loader").classList.toggle("on",loadCount>0);}
async function api(action,data={}){
  if(!CONFIG.API_URL||CONFIG.API_URL.includes("PASTE")) throw new Error("Set your Apps Script URL in js/config.js first.");
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),45000);
  loading(1);
  try{
    let r;
    try{r=await fetch(CONFIG.API_URL,{method:"POST",body:JSON.stringify({action,token:S&&S.token,...data}),signal:ctl.signal});}
    catch(e){throw new Error(navigator.onLine===false?"You are offline. Please check your internet connection and try again.":e.name==="AbortError"?"The server took too long to respond. Please try again.":"Could not reach the server. Please check your internet connection and try again.");}
    let j;try{j=await r.json();}catch(e){throw new Error("The server sent an unexpected response. Please try again.");}
    if(!j.ok) throw new Error(j.error||"Request failed.");
    return j.data;
  }finally{clearTimeout(timer);loading(-1);}
}
async function busy(btn,fn){const t=btn.textContent;btn.disabled=true;btn.textContent="Please wait…";try{return await fn();}finally{btn.disabled=false;btn.textContent=t;}}

/* Dialog boxes: type = success | error | warning | info. Returns a promise that resolves with the clicked button's value. */
const DLG={success:{icon:"✓",title:"Success"},error:{icon:"✕",title:"Error"},warning:{icon:"!",title:"Please confirm"},info:{icon:"i",title:"Notice"}};
let dlgResolve=null,dlgClose=null,dlgSeq=0,dlgTimer=null,dlgKey="",dlgFocus=null;
function dialog(o){
  const type=DLG[o.type]?o.type:"info",key=type+"|"+o.message;
  if(!o.buttons&&dlgResolve&&dlgKey===key) return Promise.resolve(true);   // same message already on screen
  if(dlgResolve){const r=dlgResolve;dlgResolve=null;r(false);}
  clearTimeout(dlgTimer);
  const seq=++dlgSeq;dlgKey=key;
  const btns=o.buttons||[{label:"OK",value:true,cls:type==="error"?"btn red":type==="success"?"btn ok":"btn"}];
  const box=$("dlgBox");
  box.className="dlgbox "+type;
  box.innerHTML=`<div class="dlg-icon">${DLG[type].icon}</div><h3 id="dlgTitle">${esc(o.title||DLG[type].title)}</h3><p id="dlgMsg">${esc(o.message||"")}</p><div class="dlg-actions">${btns.map((b,i)=>`<button type="button" class="${b.cls||"btn"}" data-i="${i}">${esc(b.label)}</button>`).join("")}</div>${o.auto?`<div class="dlg-timer"><i style="animation-duration:${o.auto}ms"></i></div>`:""}`;
  if(!dlgFocus)dlgFocus=document.activeElement;
  $("dlg").classList.remove("hidden");
  return new Promise(resolve=>{
    dlgResolve=resolve;
    dlgClose=v=>{
      if(seq!==dlgSeq||!dlgResolve)return;
      clearTimeout(dlgTimer);dlgResolve=null;dlgKey="";$("dlg").classList.add("hidden");
      const f=dlgFocus;dlgFocus=null;try{if(f&&f.focus&&document.contains(f))f.focus();}catch(e){}
      resolve(v);
    };
    box.querySelectorAll("button").forEach(b=>b.onclick=()=>dlgClose(btns[+b.dataset.i].value));
    if(o.auto)dlgTimer=setTimeout(()=>dlgClose(true),o.auto);
    const last=box.querySelector("button:last-of-type");if(last)last.focus();
  });
}
$("dlg").onclick=e=>{if(e.target===$("dlg")&&dlgClose&&$("dlgBox").querySelectorAll("button").length===1)dlgClose(true);};
addEventListener("keydown",e=>{
  if(e.key!=="Escape")return;
  if(dlgResolve&&dlgClose)dlgClose(false);
  else if(!$("modal").classList.contains("hidden"))closeModal();
});
function toast(m,bad,ms=2600){return dialog({type:bad?"error":"success",message:m,auto:bad?0:ms});}
function fail(id,x){const el=$(id);if(el)el.textContent=x.message;dialog({type:"error",message:x.message});}
function ask(message,o={}){return dialog({type:o.type||"warning",title:o.title,message,buttons:[{label:o.no||"Cancel",value:false,cls:"btn ghost"},{label:o.yes||"Yes, continue",value:true,cls:o.danger===false?"btn":"btn red"}]});}
const lockScroll=()=>document.body.classList.toggle("noscroll",!!document.querySelector(".modal:not(.hidden)"));
["modal","certModal","dlg"].forEach(id=>new MutationObserver(lockScroll).observe($(id),{attributes:true,attributeFilter:["class"]}));
addEventListener("offline",()=>dialog({type:"warning",title:"You are offline",message:"Your internet connection was lost. Saving and loading data will not work until you are back online."}));
addEventListener("online",()=>toast("You are back online."));

function view(id){document.querySelectorAll(".view").forEach(v=>v.classList.add("hidden"));$(id).classList.remove("hidden");window.scrollTo(0,0);id==="v-landing"?Slides.start():Slides.stop();if(id==="v-login")AuthSlides.start("loginSlides");else AuthSlides.stop("loginSlides");if(id==="v-register")AuthSlides.start("registerSlides");else AuthSlides.stop("registerSlides");if(id==="v-student")AuthSlides.start("studentSlides");else AuthSlides.stop("studentSlides");AuthSlides.stop("appSlides");}
function modal(html,className=""){
  $("mbox").className="mbox"+(className?" "+className:"");
  $("mbox").innerHTML=`<div class="mhead"><img class="mlogo" src="${esc(CONFIG.LOGO)}" alt="" onerror="this.style.display='none'"><div><b>${esc(CONFIG.SCHOOL)}</b><small>${esc(CONFIG.PROGRAM)}</small></div><button type="button" class="modal-close" id="modalClose" aria-label="Close">×</button></div><div class="mbody">${html}</div>`;
  $("mbox").scrollTop=0;$("modal").classList.remove("hidden");$("modalClose").onclick=closeModal;
}
function closeModal(){$("modal").classList.add("hidden");}
$("mbox").onkeydown=e=>{   // Enter submits the form
  const t=e.target;
  if(e.key!=="Enter"||t.tagName!=="INPUT"||["file","checkbox","radio","button"].includes(t.type))return;
  const p=$("mbox").querySelector(".row .btn:not(.ghost)");
  if(p&&!p.disabled){e.preventDefault();p.click();}
};
function confirmBox(msg,yes){ask(msg,{title:"Please confirm"}).then(v=>{if(v)yes();});}
const ord=n=>{const v=n%100;return n+(v>=11&&v<=13?"th":({1:"st",2:"nd",3:"rd"}[n%10]||"th"));};
function fmtLong(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso||"");if(!m)return"";const mon=new Date(Date.UTC(+m[1],+m[2]-1,+m[3])).toLocaleString("en-GB",{month:"long",timeZone:"UTC"});return `${ord(+m[3])} ${mon}, ${m[1]}`;}
const todayLong=()=>{const d=new Date();return `${ord(d.getDate())} ${d.toLocaleString("en-GB",{month:"long"})}, ${d.getFullYear()}`;};

/* ---------- landing slideshow: zoom in for N seconds, then zoom out while the next picture fades in ---------- */
const Slides=(()=>{
  let timer=null,i=-1,els=[],chips=[],built=false;
  function build(){
    if(built)return;built=true;const box=$("slides");
    CONFIG.SLIDES.forEach(s=>{const d=document.createElement("div");d.className="sl";d.style.backgroundImage=`url("${s.src}")`;box.appendChild(d);els.push(d);});
    $("chips").innerHTML=CONFIG.SLIDES.map(s=>`<span>${esc(s.label)}</span>`).join("");chips=[...$("chips").children];
  }
  function step(){
    const prev=els[i];i=(i+1)%els.length;const next=els[i];
    if(prev&&prev!==next)prev.classList.remove("zin","on");         // previous picture zooms out and fades away
    next.classList.add("on");
    requestAnimationFrame(()=>requestAnimationFrame(()=>next.classList.add("zin")));   // next picture starts zooming in
    chips.forEach((c,k)=>c.classList.toggle("act",k===i));
    timer=setTimeout(step,(CONFIG.SLIDE_SECONDS||5)*1000);
  }
  return{
    start(){build();if(timer||!els.length)return;i=-1;els.forEach(e=>e.classList.remove("on","zin"));step();},
    stop(){clearTimeout(timer);timer=null;}
  };
})();

/* Shared image slideshow for the splash and staff authentication screens */
const AuthSlides=(()=>{
  const timers=new Map();
  function build(id){
    const box=$(id);if(!box||box.dataset.ready)return;
    box.dataset.ready="1";
    CONFIG.SLIDES.forEach(s=>{
      const el=document.createElement("div");
      el.className="sl";
      el.style.backgroundImage=`url("${s.src}")`;
      box.appendChild(el);
    });
  }
  function start(id){
    build(id);
    if(timers.has(id))return;
    const els=[...$(id).querySelectorAll(".sl")];if(!els.length)return;
    let i=-1;
    const step=()=>{
      if(i>=0)els[i].classList.remove("on","zin");
      i=(i+1)%els.length;
      els[i].classList.add("on");
      requestAnimationFrame(()=>requestAnimationFrame(()=>els[i].classList.add("zin")));
      const timer=timers.get(id);
      if(timer)clearTimeout(timer);
    };
    step();
    const schedule=()=>{timers.set(id,setTimeout(()=>{step();schedule();},(CONFIG.SLIDE_SECONDS||5)*1000));};
    schedule();
  }
  function stop(id){const t=timers.get(id);if(t){clearTimeout(t);timers.delete(id);}}
  return{start,stop};
})();

/* ---------- boot ---------- */
$("sProg").innerHTML=["All Programs",...P].map(p=>`<option>${p}</option>`).join("");
$("yr").textContent=new Date().getFullYear();
function boot(){checkFirst();$("splash").style.opacity=0;setTimeout(()=>$("splash").classList.add("hidden"),500);S?enterApp():view("v-landing");roleChange();}
AuthSlides.start("splashSlides");
setTimeout(()=>{AuthSlides.stop("splashSlides");boot();},3000);

/* ---------- landing / login ---------- */
function goLogin(role){$("lRole").value=role;roleChange();view("v-login");}
$("lpStudent").onclick=$("lpStudentTop").onclick=()=>goLogin("Student");
$("lpLogin").onclick=$("lpStaff").onclick=e=>{e.preventDefault();goLogin("Main Admin");};
$("loginClose").onclick=()=>view("v-landing");
async function loadYearOptions(){
  const sel=$("sYear");
  try{const y=await api("yearList");sel.innerHTML=y.length?y.map(v=>`<option>${esc(v)}</option>`).join(""):`<option value="">No year available yet</option>`;yearsLoaded=y.length>0;}
  catch(x){sel.innerHTML=`<option value="">Could not load years</option>`;}
}
function roleChange(){
  const role=$("lRole").value,st=role==="Student";
  $("lStaff").classList.toggle("hidden",st);$("lStud").classList.toggle("hidden",!st);
  $("regLink").classList.toggle("hidden",st);$("lErr").textContent="";
  $("lTitle").textContent=st?"Check Student Result":"Staff Login";
  $("lSub").textContent=st?"Enter the Student ID, year and program":"Enter your username and password";
  $("lBtn").textContent=st?"Check Result":"Login";
  $("lBtn").className=st?"btn gold":"btn";
  if(st&&!yearsLoaded)loadYearOptions();
}
$("lRole").onchange=roleChange;
$("sYear").addEventListener("focus",()=>{if(!yearsLoaded)loadYearOptions();});
$("sId").addEventListener("input",()=>{const digits=$("sId").value.replace(/^CS/i,"").replace(/\D/g,"");$("sId").value="CS"+digits;});
$("sId").addEventListener("keydown",e=>{if($("sId").selectionStart<2&&(e.key==="Backspace"||e.key==="Delete"))e.preventDefault();});
async function checkFirst(){try{isFirst=await api("firstRun");}catch(x){isFirst=false;}roleChange();}
function regMode(){   // the very first account becomes the Main Admin
  $("rTitle").textContent=isFirst?"Create Main Admin Account":"Staff Registration";
  $("rSub").textContent=isFirst?"No account exists yet. The first person to register becomes the Main Admin and is approved automatically.":"Admin and Tutor accounts require approval.";
  $("rRoleBox").classList.toggle("hidden",isFirst);$("rBtn").textContent=isFirst?"Create Main Admin Account":"Register";
}
$("goReg").onclick=e=>{e.preventDefault();regMode();$("rMsg").textContent="";view("v-register");};
$("registerClose").onclick=()=>view("v-login");
$("regLogin").onclick=e=>{e.preventDefault();view("v-login");roleChange();};
$("loginForm").onsubmit=async e=>{
  e.preventDefault();$("lErr").textContent="";const role=$("lRole").value;
  await busy($("lBtn"),async()=>{try{
    if(role==="Student"){
      const id=$("sId").value.trim(),year=$("sYear").value;
      if(!id) throw new Error("Enter your Student ID.");
      if(!year) throw new Error("Please select the year.");
      const st=await api("studentResult",{id,year});showStudent(st,$("sProg").value);
    }else{
      if(!$("lUser").value.trim()||!$("lPass").value) throw new Error("Enter your username and password.");
      S=await api("login",{role,username:$("lUser").value.trim(),password:$("lPass").value});
      sessionStorage.setItem("ahs",JSON.stringify(S));$("lPass").value="";enterApp();
    }}catch(x){fail("lErr",x);}});
};
$("regForm").onsubmit=async e=>{
  e.preventDefault();$("rMsg").className="err";$("rMsg").textContent="";
  await busy($("rBtn"),async()=>{try{
    const m=await api("register",{fullName:$("rName").value,username:$("rUser").value,password:$("rPass").value,role:$("rRole").value});
    $("rMsg").className="err";$("rMsg").style.color="var(--ok)";$("rMsg").textContent=m;$("regForm").reset();dialog({type:"success",message:m});
    if(isFirst){isFirst=false;regMode();roleChange();}
  }catch(x){$("rMsg").style.color="";fail("rMsg",x);}});
};

/* ---------- student view ---------- */
function showStudent(st,prog){
  const yr=st.cert||{year:st.year},done=isDone(st),ok=!!st.cert,n=st.scores.filter(x=>x!==null).length,failed=failedPrograms(st),incomplete=isIncomplete(st);
  let h=`<div class="rcard"><h3>${esc(st.name)}</h3><div class="muted">Student ID: <b>${esc(st.id)}</b> &nbsp;·&nbsp; Year: <b>${esc(st.year)}</b></div></div>`;
  if(prog!=="All Programs"){
    const i=P.indexOf(prog),s=st.scores[i];
    h+=`<div class="rcard"><h3>${esc(prog)}</h3>`+(s===null?`<div class="q">?</div><p>No grade has been entered for this program yet. Please check back later.</p>`:`<p style="font-size:2rem;margin:6px 0"><b class="${s<PASS_MARK?"score-fail":""}">${s}</b> ${badge(interp(s))}</p>`)+`</div>`;
  }else{
    const rows=P.map((p,i)=>st.scores[i]===null?"":`<tr><td>${p}</td><td class="c ${st.scores[i]<PASS_MARK?"score-fail":""}">${st.scores[i]}</td><td>${badge(interp(st.scores[i]))}</td></tr>`).join("");
    h+=`<div class="rcard"><h3>All Recorded Results</h3>`+(rows?`<div class="tablewrap"><table class="tbl" style="min-width:0"><thead><tr><th>Program</th><th class="c">Score</th><th>Interpretation</th></tr></thead><tbody>${rows}</tbody></table></div>`:`<p>No grades have been entered yet.</p>`)+`</div>`;
  }
  h+=`<div class="rcard"><h3>Final Grade</h3><p style="margin:4px 0"><b>${esc(incomplete?"INCOMPLETE":st.final)}</b> ${badge(incomplete?"Incomplete Grade":st.finalInterp)}</p></div>`;
  if(failed.length){
    h+=`<div class="rcard cert-wait"><h3>Reference Examination Required</h3><p>You are required to take a reference examination in: <b>${failed.map(p=>esc(p)).join(", ")}</b>.</p></div>`;
  }
  if(ok){
    h+=`<div class="rcard cert-ok"><h3>🎓 Your Certificate is Ready</h3><p>Congratulations! You have completed the Computer Training Program for ${esc(st.year)}.</p><div class="btnrow"><button class="btn" id="stCert">View Certificate</button><button class="btn ghost" id="stStmt">Statement of Result</button></div></div>`;
  }else{
    const why=done?`Your final grade is below the pass mark, so a certificate cannot be issued for ${esc(st.year)}. Please speak to the school office.`:`Your certificate will be available after all 7 programs have been graded.`;
    h+=`<div class="rcard cert-wait"><h3>🔒 Certificate Not Yet Available</h3><p>${why}</p>`+(done?"":`<div class="prog"><i style="width:${Math.round(n/7*100)}%"></i></div><p class="muted" style="margin:6px 0 0">${n} of 7 programs graded</p>`)+`<div class="btnrow"><button class="btn ghost" id="stStmt">Statement of Result</button></div></div>`;
  }
  $("stBody").innerHTML=h;
  if($("stCert"))$("stCert").onclick=()=>openDoc(st,yr,"cert");
  $("stStmt").onclick=()=>openDoc(st,yr,"stmt");
  view("v-student");
}
$("stBack").onclick=()=>{$("sId").value="";view("v-login");};

function setupPasswordToggles(root=document){
  root.querySelectorAll("[data-toggle-password]").forEach(button=>{
    button.onclick=()=>{
      const input=$(button.dataset.togglePassword);
      if(!input)return;
      input.type=input.type==="password"?"text":"password";
      button.textContent=input.type==="password"?"👁":"🙈";
      button.setAttribute("aria-label",input.type==="password"?"Show password":"Hide password");
    };
  });
}
setupPasswordToggles();

/* ---------- app shell ---------- */
function enterApp(){
  $("uName").textContent=S.name;$("uRole").textContent=S.role;
  const avatar=S.picture||"assets/images/school-logo.png";
  ["uAvatar","topAvatar","pageAvatar"].forEach(id=>{$(id).src=avatar;});
  $("topUserName").textContent=S.name;$("pageUserName").textContent=S.name;$("pageUserRole").textContent=S.role;
  $("navAdmin").classList.toggle("hidden",S.role!=="Main Admin");
  const canReports=S.role==="Main Admin";
  $("navReports").classList.toggle("hidden",!canReports);
  $("welcome").textContent=`Welcome, ${S.name}, to Adventist Health System SL!`;
  $("qaAdmin").classList.toggle("hidden",S.role!=="Main Admin");$("today").textContent=new Date().toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"});view("v-app");nav("home");
  guard(()=>api("gradingStatus")).then(s=>{if(s){gradingOpen=s.open;renderPortal();if(page==="results")renderStudents();}});
  guard(()=>api("yearsFull")).then(y=>{if(y){YR=y;fillYearFilter();}});
}
function nav(p){
  page=p;["home","results","admin"].forEach(x=>$("p-"+x).classList.toggle("hidden",x!==p));
  ["reports"].forEach(x=>$("p-"+x).classList.toggle("hidden",x!==p));
  document.querySelectorAll("#sidebar nav a[data-p]").forEach(a=>a.classList.toggle("active",a.dataset.p===p));
  closeMenu();
  if(p==="home")loadStats();if(p==="results")loadStudents();if(p==="admin"){loadStats();loadYears();loadUsers();loadGradingStatus();}
  if(p==="reports")loadReports();
}
document.querySelectorAll("#sidebar nav a[data-p]").forEach(a=>a.onclick=()=>nav(a.dataset.p));
document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>nav(b.dataset.go));
function closeMenu(){$("sidebar").classList.remove("open");$("overlay").classList.remove("show");}
$("menuBtn").onclick=()=>{$("sidebar").classList.toggle("open");$("overlay").classList.toggle("show");};
$("overlay").onclick=closeMenu;
function doLogout(){S=null;YR=[];yfInit=false;sessionStorage.removeItem("ahs");$("lUser").value="";closeModal();$("certModal").classList.add("hidden");closeMenu();view("v-landing");}
$("logout").onclick=()=>ask("Are you sure you want to log out?",{title:"Log out",yes:"Log out",danger:false}).then(v=>{if(v)doLogout();});
$("profileBtn").onclick=()=>openProfile();
$("topProfileBtn").onclick=()=>openProfile();
$("pageProfileBtn").onclick=()=>openProfile();
async function openProfile(){
  const initial={name:S.name||"",username:S.username||"",picture:S.picture||"assets/images/school-logo.png"};
  modal(`<h3>My Profile</h3><div class="profile-edit"><img id="profilePreview" class="avatar large" src="${esc(initial.picture)}"><label>Profile picture</label><input id="profilePic" type="file" accept="image/*"><label>Full name</label><input id="profileName" value="${esc(initial.name)}"><label>Username</label><input id="profileUsername" value="${esc(initial.username)}"><label>Old password (required only to change password)</label><div class="password-field"><span class="field-icon">🔒</span><input id="profileOldPassword" type="password" autocomplete="current-password"><button type="button" class="password-toggle" data-toggle-password="profileOldPassword" aria-label="Show old password">👁</button></div><label>New password</label><div class="password-field"><span class="field-icon">🔒</span><input id="profilePassword" type="password" minlength="6" autocomplete="new-password"><button type="button" class="password-toggle" data-toggle-password="profilePassword" aria-label="Show new password">👁</button></div><label>Confirm new password</label><div class="password-field"><span class="field-icon">🔒</span><input id="profilePasswordConfirm" type="password" minlength="6" autocomplete="new-password"><button type="button" class="password-toggle" data-toggle-password="profilePasswordConfirm" aria-label="Show confirmation password">👁</button></div><p id="profileErr" class="err"></p><div class="row"><button class="btn ghost" id="profileCancel">Cancel</button><button class="btn" id="profileSave">Save Changes</button></div></div>`);
  setupPasswordToggles($("mbox"));
  let picture=initial.picture==="assets/images/school-logo.png"?"":initial.picture;
    $("profilePic").onchange=async e=>{
      const file=e.target.files&&e.target.files[0];if(!file)return;
      picture=await resizeProfileImage(file);$("profilePreview").src=picture;
    };
    $("profileCancel").onclick=closeModal;
    $("profileSave").onclick=()=>busy($("profileSave"),async()=>{try{
      const password=$("profilePassword").value,confirm=$("profilePasswordConfirm").value;
      if(password&&password.length<6)throw new Error("New password must be at least 6 characters.");
      if(password&&password!==confirm)throw new Error("New password and confirmation do not match.");
      if(password&&!$("profileOldPassword").value)throw new Error("Enter your old password to change password.");
      const updated=await api("profile",{profileUpdate:true,name:$("profileName").value,username:$("profileUsername").value,oldPassword:$("profileOldPassword").value,password,confirmPassword:confirm,picture});
      S={...S,name:updated.name,username:updated.username,picture:updated.picture};sessionStorage.setItem("ahs",JSON.stringify(S));
      $("uName").textContent=updated.name;["uAvatar","topAvatar","pageAvatar"].forEach(id=>{$(id).src=updated.picture||"assets/images/school-logo.png";});$("topUserName").textContent=updated.name;$("pageUserName").textContent=updated.name;$("welcome").textContent=`Welcome, ${updated.name}, to Adventist Health System SL!`;
      closeModal();toast("Profile updated.");
    }catch(x){fail("profileErr",x);}});
  guard(()=>api("profile")).then(p=>{
    if(!p||$("modal").classList.contains("hidden"))return;
    if($("profileName").value===initial.name)$("profileName").value=p.name||initial.name;
    if($("profileUsername").value===initial.username)$("profileUsername").value=p.username||initial.username;
    if(p.picture&&!picture){picture=p.picture;$("profilePreview").src=p.picture;}
  });
}
function resizeProfileImage(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>{
      const img=new Image();
      img.onload=()=>{
        const max=200,scale=Math.min(1,max/Math.max(img.width,img.height)),w=Math.round(img.width*scale),h=Math.round(img.height*scale);
        const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;canvas.getContext("2d").drawImage(img,0,0,w,h);
        resolve(canvas.toDataURL("image/jpeg",.7));
      };
      img.onerror=()=>reject(new Error("Could not read this image."));
      img.src=reader.result;
    };
    reader.onerror=()=>reject(new Error("Could not read this file."));
    reader.readAsDataURL(file);
  });
}
async function guard(fn){try{return await fn();}catch(x){toast(x.message,true,3500);if(/Session expired/.test(x.message))doLogout();}}

async function loadStats(){
  const s=await guard(()=>api("stats"));if(!s)return;
  const c=[["Total Students",s.students,"🎓"],["Recorded Results",s.results,"📝"]];
  $("stats").innerHTML=c.map(x=>`<div class="stat"><i>${x[2]}</i><div><b>${x[1]}</b><span>${x[0]}</span></div></div>`).join("");
  if(S.role==="Main Admin"&&$("adminStats")){
    const ac=[["Admin Accounts",s.admins,"🛡️"],["Tutor Accounts",s.tutors,"👩‍🏫"],["Pending Registrations",s.pending,"⏳"]];
    $("adminStats").innerHTML=ac.map(x=>`<div class="stat"><i>${x[2]}</i><div><b>${x[1]}</b><span>${x[0]}</span></div></div>`).join("");
  }
}

function renderPortal(){
  const b=$("gradingToggle");
  if(b){b.textContent=gradingOpen?"Close Grading Portal":"Open Grading Portal";b.className=gradingOpen?"btn red":"btn ok";}
  const p=$("portalStatus");
  if(p){p.textContent=gradingOpen?"● Portal is OPEN":"● Portal is CLOSED";p.className="status-pill "+(gradingOpen?"open":"closed");}
}
async function loadGradingStatus(){
  const s=await guard(()=>api("gradingStatus"));if(!s)return;gradingOpen=s.open;renderPortal();
  if(page==="results")renderStudents();
}
$("gradingToggle").onclick=async()=>{
  const closing=gradingOpen;
  const ok=await ask(closing?"Close the grading portal? Staff will not be able to add, edit or delete grades until you open it again.":"Open the grading portal? Staff with the Enter Grades responsibility will be able to add and edit grades.",{title:closing?"Close Grading Portal":"Open Grading Portal",yes:closing?"Close Portal":"Open Portal",danger:closing});
  if(!ok)return;
  const b=$("gradingToggle");b.disabled=true;b.textContent="Please wait…";
  try{await api("setGradingStatus",{open:!closing});gradingOpen=!closing;toast(closing?"Grading portal closed.":"Grading portal opened.");if(page==="results")renderStudents();}
  catch(x){dialog({type:"error",message:x.message});}
  finally{b.disabled=false;renderPortal();}
};

async function loadReports(){
  if(S.role!=="Main Admin")return;
  if(!YR.length){const y=await guard(()=>api("yearsFull"));if(y){YR=y;}}
  const sel=$("reportYear"),old=sel.value;
  sel.innerHTML=YR.map(y=>`<option>${esc(y.year)}</option>`).join("")+(YR.length?`<option value="">All Years</option>`:"");
  sel.value=[...sel.options].some(o=>o.value===old)?old:(YR.find(y=>y.year===String(new Date().getFullYear()))?.year||YR[0]?.year||"");
  await renderReport();
}
async function renderReport(){
  const year=$("reportYear").value;
  const d=await guard(()=>api("reportData",{year}));
  if(!d)return;
  const pie=d.overallPass||0;
  const maxFrequency=Math.max(1,...d.programs.map(p=>p.pass));
  $("reportBody").innerHTML=`<div class="dashboard-title"><img class="rep-logo" src="${esc(CONFIG.LOGO)}" alt=""><div class="rep-title"><span class="chip dark">Academic Report</span><h2>${esc(d.year)}</h2><p>${esc(CONFIG.SCHOOL)} · ${esc(CONFIG.PROGRAM)}</p></div><div class="dashboard-mark">${pie}%<small>Overall Pass</small></div></div>
  <div class="kpi-grid">
    <div class="kpi"><span>🎓</span><div><small>Students</small><b>${d.totalStudents||0}</b></div></div>
    <div class="kpi paid"><span>✅</span><div><small>Certificate Eligible</small><b>${d.eligible||0}</b></div></div>
    <div class="kpi balance"><span>⏳</span><div><small>Not Yet Complete</small><b>${d.incomplete||0}</b></div></div>
    <div class="kpi fee"><span>📊</span><div><small>Overall Pass</small><b>${pie}%</b></div></div>
  </div>
  <div class="report-grid"><div class="report-card"><div class="report-card-head"><div><h3>Program Pass Percentage</h3><p>Pass mark: ${PASS_MARK}%</p></div><span>📊</span></div>${d.programs.map(p=>`<div class="bar-row"><span>${esc(p.short)}</span><div class="bar-track"><i style="--pct:${p.percentage}%;width:${p.percentage}%"></i></div><b>${p.percentage}%</b></div>`).join("")}<h3 class="frequency-title">Pass Frequency</h3><div class="frequency-chart">${d.programs.map(p=>`<div class="frequency-column"><span>${p.pass}</span><i style="height:${Math.round(p.pass/maxFrequency*130)}px"></i><small>${esc(p.short)}</small></div>`).join("")}</div><div class="print-program-list"><h3>Print Student Lists</h3>${d.programs.map(p=>`<button class="btn ghost print-program" data-program="${esc(p.short)}" title="Print ${esc(p.short)} list">🖨️ ${esc(p.short)} — ${p.percentage}% Pass</button>`).join("")}</div></div>
  <div class="report-side"><div class="report-card pie-card"><h3>Overall Pass Percentage</h3><div class="pie-wrap"><div class="pie-chart" style="--pass:${pie}%;background:conic-gradient(var(--ok) 0 ${pie}%,#dfe5ef ${pie}% 100%)"><span>${pie}%</span></div></div></div><div class="report-card"><h3>Best 3 Students</h3><div class="top-three">${d.top.map(s=>`<div class="rank-row"><span class="rank-badge">${s.rank}</span><span><b>${esc(s.name)}</b><br><small>${esc(s.id)} · Average ${esc(s.average)}</small></span></div>`).join("")||'<p class="muted">No completed students yet.</p>'}</div></div></div></div>`;
  document.querySelectorAll(".print-program").forEach(b=>b.onclick=()=>printProgramList(b.dataset.program,year));
}
$("reportYear").onchange=renderReport;
$("printReport").onclick=()=>{const w=window.open("","_blank","width=900,height=700");if(!w)return toast("Your browser blocked the print window. Please allow pop-ups for this site and try again.",true);w.document.write(`<html><head><title>AHS Report</title><base href="${esc(location.href)}"><link rel="stylesheet" href="css/style.css"><style>body{background:#fff!important;padding:24px;font-family:Segoe UI,Arial,sans-serif}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.print-program-list{display:none}.kpi,.report-card{break-inside:avoid}</style></head><body><div class="report-body" style="max-width:1000px;margin:auto">${$("reportBody").innerHTML}</div></body></html>`);w.document.close();setTimeout(()=>{w.focus();w.print();},700);};

async function printProgramList(short,year){
  const w=window.open("","_blank","width=900,height=700");
  if(!w)return toast("Your browser blocked the print window. Please allow pop-ups for this site and try again.",true);
  w.document.write("<p style='font-family:Arial;padding:24px'>Preparing list…</p>");
  if(!students.length){const d=await guard(()=>api("students"));if(d)students=d;}
  const list=students.filter(s=>(!year||s.year===year)&&s.scores[SH.indexOf(short)]!==null).map(s=>({name:s.name,id:s.id,score:s.scores[SH.indexOf(short)]}));
  const pass=list.filter(x=>Number(x.score)>=PASS_MARK).length,pct=list.length?Math.round(pass/list.length*100):0;
  w.document.open();
  w.document.write(`<html><head><title>${esc(short)} Student List</title><style>body{font-family:Segoe UI,Arial;padding:24px;background:#fff}h1{color:#0b2a5b}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd;padding:8px;text-align:left}th{background:#0b2a5b;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.fail{color:#b91c1c;font-weight:bold}</style></head><body><h1>${esc(CONFIG.SCHOOL)}</h1><h2>${esc(short)} — ${esc(year||"All Years")}</h2><p><b>Pass percentage:</b> ${pct}% (${pass} of ${list.length})</p><table><thead><tr><th>No.</th><th>Student ID</th><th>Name</th><th>Score</th><th>Result</th></tr></thead><tbody>${list.map((s,i)=>`<tr><td>${i+1}</td><td>${esc(s.id)}</td><td>${esc(s.name)}</td><td class="${Number(s.score)<PASS_MARK?"fail":""}">${esc(s.score)}</td><td>${Number(s.score)>=PASS_MARK?"Pass":"Fail"}</td></tr>`).join("")}</tbody></table></body></html>`);
  w.document.close();w.focus();w.print();
}

function performanceList(){
  const year=$("yearFilter").value;
  return students.filter(s=>!year||s.year===year).sort((a,b)=>Number(b.final==="Incomplete"?-1:b.final)-Number(a.final==="Incomplete"?-1:a.final)||a.name.localeCompare(b.name));
}
function buildPerformanceReport(){
  const year=$("yearFilter").value||"All Years";
  const list=performanceList();
  $("performanceReport").innerHTML=`<div class="report-head"><img src="${CONFIG.LOGO}" alt=""><div><h2>${esc(CONFIG.SCHOOL)}</h2><p>${esc(CONFIG.HOSPITAL)} · ${esc(CONFIG.PROGRAM)}</p><h3>STUDENT PERFORMANCE LIST — ${esc(year)}</h3></div></div><div class="tablewrap"><table class="tbl performance-table"><thead><tr><th>No.</th><th>Student Name</th><th>Student ID</th>${SH.map(s=>`<th>${s}</th>`).join("")}<th>Average</th><th>Remark</th></tr></thead><tbody>${list.map((s,i)=>`<tr><td>${i+1}</td><td>${esc(s.name)}</td><td>${esc(s.id)}</td>${s.scores.map(v=>`<td class="c ${v!==null&&v<PASS_MARK?"score-fail":""}">${v===null?"—":v}</td>`).join("")}<td class="c"><b>${esc(isIncomplete(s)?"INCOMPLETE":s.final)}</b></td><td>${badge(isIncomplete(s)?"Incomplete Grade":s.finalInterp)}</td></tr>`).join("")||`<tr><td colspan="13" class="center muted">No student results</td></tr>`}</tbody></table></div>`;
}
async function snapshotPerformance(){
  buildPerformanceReport();
  await document.fonts?.ready;
  return html2canvas($("performanceReport"),{scale:2,backgroundColor:"#ffffff",useCORS:true,width:$("performanceReport").scrollWidth,height:$("performanceReport").scrollHeight});
}
$("performanceImg").onclick=()=>busy($("performanceImg"),async()=>{try{const c=await snapshotPerformance(),a=document.createElement("a");a.href=c.toDataURL("image/png");a.download=`AHS_Performance_${$("yearFilter").value||"All_Years"}.png`;a.click();}catch(x){toast("Could not create image: "+x.message,true);}});
$("performancePdf").onclick=()=>busy($("performancePdf"),async()=>{try{const c=await snapshotPerformance(),d=new jspdf.jsPDF({unit:"mm",format:"a4",orientation:"landscape"}),w=297,h=210,scale=Math.min(w/c.width,h/c.height);d.addImage(c.toDataURL("image/jpeg",.95),"JPEG",(w-c.width*scale)/2,(h-c.height*scale)/2,c.width*scale,c.height*scale);d.save(`AHS_Performance_${$("yearFilter").value||"All_Years"}.pdf`);}catch(x){toast("Could not create PDF: "+x.message,true);}});

/* ---------- results table ---------- */
$("stuTbl").tHead.innerHTML=`<tr><th>No.</th><th>Student ID</th><th>Name</th>${SH.map(s=>`<th class="c">${s}</th>`).join("")}<th class="c">Average</th><th>Remark</th><th>Actions</th></tr>`;
function fillYearFilter(){
  const sel=$("yearFilter"),old=sel.value;
  sel.innerHTML=`<option value="">All Years</option>`+YR.map(y=>`<option>${esc(y.year)}</option>`).join("");
  sel.value=[...sel.options].some(o=>o.value===old)?old:"";
}
async function loadStudents(){
  const [y,d]=await Promise.all([guard(()=>api("yearsFull")),guard(()=>api("students"))]);
  if(y){YR=y;fillYearFilter();}
  if(d){students=d;
    if(!yfInit&&YR.length){
      const current=String(new Date().getFullYear());
      const initial=YR.find(y=>y.year===current)||YR.find(y=>y.year==="2026")||YR[0];
      $("yearFilter").value=initial.year;
      yfInit=true;
    }
    renderStudents();}
}
function renderStudents(){
  const q=$("search").value.trim().toLowerCase(),yf=$("yearFilter").value;
  const base=students.filter(s=>!yf||s.year===yf);let list=base.slice(),exact=null;
  if(q){exact=base.find(s=>s.id.toLowerCase()===q)||null;
    const m=s=>s===exact||s.name.toLowerCase().includes(q)||s.id.toLowerCase().includes(q);
    list=[...list.filter(m),...list.filter(s=>!m(s))];}
  const can=S.role==="Main Admin"||((S.responsibilities||[]).includes("Enter Grades")&&gradingOpen);
  const canDelete=S.role==="Main Admin"||(S.role!=="Tutor"&&(S.responsibilities||[]).includes("Enter Grades")&&gradingOpen);
  $("stuTbl").tBodies[0].innerHTML=list.map((s,k)=>{
    const key=`${esc(s.id)}|${esc(s.year)}`,hit=q&&s===exact;
    return `<tr class="${hit?"flash":""}"><td>${k+1}</td><td>${esc(s.id)}</td><td>${esc(s.name)}</td>${s.scores.map(x=>`<td class="c ${x!==null&&x<PASS_MARK?"score-fail":""}">${x===null?"—":x}</td>`).join("")}<td class="c"><b>${esc(isIncomplete(s)?"INCOMPLETE":s.final)}</b></td><td>${badge(isIncomplete(s)?"Incomplete Grade":s.finalInterp)}</td>
    <td><button class="ico" title="Statement of Result" data-a="v" data-k="${key}">👁️</button>${isEligible(s)?`<button class="ico" title="Certificate" data-a="c" data-k="${key}">🎓</button>`:""}${can?`<button class="ico" title="Edit" data-a="e" data-k="${key}">✏️</button>`:""}${canDelete?`<button class="ico" title="Delete" data-a="d" data-k="${key}">🗑️</button>`:""}</td></tr>`;
  }).join("")||`<tr><td colspan="13" class="center muted" style="padding:24px">No student records found.</td></tr>`;
}
$("search").oninput=renderStudents;$("yearFilter").onchange=renderStudents;
const yrRec=y=>YR.find(o=>o.year===y)||{year:y};
$("stuTbl").onclick=e=>{const b=e.target.closest("button");if(!b)return;const k=b.dataset.k,p=k.lastIndexOf("|"),id=k.slice(0,p),year=k.slice(p+1),s=students.find(x=>x.id===id&&x.year===year);if(!s)return;
  if(b.dataset.a==="v")openDoc(s,yrRec(s.year),"stmt");
  if(b.dataset.a==="c")openDoc(s,yrRec(s.year),"cert");
  if(b.dataset.a==="e")gradeForm(s);
  if(b.dataset.a==="d")confirmBox(`Delete all ${s.year} results for ${s.name} (${s.id})?`,()=>guard(async()=>{await api("deleteStudent",{id:s.id,year:s.year});toast("Student record deleted.");loadStudents();}));};
$("addBtn").onclick=()=>{if(S.role!=="Main Admin"&&(!gradingOpen||(S.responsibilities||[]).includes("Enter Grades")===false))return toast("Grade entry is closed or you are not assigned to enter grades.",true);gradeForm(null);};

function gradeForm(s){
  const edit=!!s;
  if(!YR.length)return toast("No academic year found. The Main Admin must add a year first.",true,4000);
  const y0=edit?s.year:($("yearFilter").value||YR[0].year);
  modal(`<h3>${edit?"Edit Grade":"Add Grade"}</h3>
  <label>Year</label><select id="gYear" ${edit?"disabled":""}>${YR.map(y=>`<option ${y.year===y0?"selected":""}>${esc(y.year)}</option>`).join("")}</select>
  <label>Student ID Number</label><input id="gId" value="${edit?esc(s.id):"CS"}" ${edit?"readonly":""} inputmode="numeric" autocomplete="off">
  <label>Student Name</label><input id="gName" value="${edit?esc(s.name):""}">
  <label>Program</label><select id="gProg">${P.map(p=>`<option>${p}</option>`).join("")}</select>
  <label>Score (0 – 100)</label><input id="gScore" type="text" maxlength="3" inputmode="numeric" pattern="[0-9]{1,3}">
  <label>Description</label><input id="gDesc" readonly value="Incomplete Grade">
  <p class="err" id="gErr"></p>
  <div class="row"><button class="btn ghost" id="gClear">Clear</button><button class="btn ghost" id="gCancel">Cancel</button><button class="btn" id="gSave">Save</button></div>`);
  const cur_=()=>students.find(x=>x.id.toLowerCase()===$("gId").value.trim().toLowerCase()&&x.year===$("gYear").value);
  const desc=()=>{const v=$("gScore").value;$("gDesc").value=v===""?"Incomplete Grade":interp(Number(v));};
  const loadScore=()=>{const c=cur_();const v=c?c.scores[P.indexOf($("gProg").value)]:null;$("gScore").value=v===null||v===undefined?"":v;desc();};
  const loadStudent=()=>{const c=cur_();if(c)$("gName").value=c.name;loadScore();};
  if(!edit){
    $("gId").oninput=()=>{const digits=$("gId").value.replace(/^CS/i,"").replace(/\D/g,"");$("gId").value="CS"+digits;};
    $("gId").onkeydown=e=>{if($("gId").selectionStart<2&&(e.key==="Backspace"||e.key==="Delete"))e.preventDefault();};
  }
  $("gScore").onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||["Backspace","Delete","ArrowLeft","ArrowRight","Tab","Enter"].includes(e.key))return;
    if(!/^\d$/.test(e.key))e.preventDefault();
  };
  $("gScore").oninput=()=>{$("gScore").value=$("gScore").value.replace(/\D/g,"").slice(0,3);desc();};
  $("gProg").onchange=loadScore;$("gId").onchange=loadStudent;$("gYear").onchange=loadStudent;
  if(edit)loadStudent();
  $("gClear").onclick=()=>{if(!edit){$("gId").value="CS";$("gName").value="";}$("gScore").value="";desc();$("gErr").textContent="";};
  $("gCancel").onclick=closeModal;
  $("gSave").onclick=()=>busy($("gSave"),async()=>{
    const d={id:$("gId").value.trim(),name:$("gName").value.trim(),year:$("gYear").value,program:$("gProg").value,score:$("gScore").value,overwrite:edit};
    try{
      if(!edit&&!/^CS\d+$/.test(d.id))throw new Error("Student ID must start with CS and contain a number, for example CS100.");
      if(d.score!==""&&(!/^\d{1,3}$/.test(d.score)||Number(d.score)<0||Number(d.score)>100))throw new Error("Score must be a whole number between 0 and 100.");
      let r=await api("saveGrade",d);
      if(r.duplicate){
        const go=await ask("A grade for "+d.program+" already exists for this student in "+d.year+". Do you want to edit the existing grade?",{title:"Grade already exists",yes:"Edit it",no:"No",danger:false});
        if(!go)return;
        r=await api("saveGrade",{...d,overwrite:true});
      }
      closeModal();toast("Student grade saved successfully!");loadStudents();
    }catch(x){const g=$("gErr");if(g)g.textContent=x.message;dialog({type:"error",message:x.message});}
  });
}

/* ---------- admin panel: years & signatories ---------- */
async function loadYears(){
  const y=await guard(()=>api("yearsFull"));if(!y)return;YR=y;fillYearFilter();fillTplYears();
  $("yearBody").innerHTML=y.map(x=>`<tr><td><b>${esc(x.year)}</b></td><td>${esc(x.period)}</td><td>${esc(fmtLong(x.issued)||"— not set —")}</td>
    <td>${esc(x.s1Name||"— not set —")}<br><small class="muted">${esc(x.s1Title)}</small></td><td>${esc(x.s2Name||"— not set —")}<br><small class="muted">${esc(x.s2Title)}</small></td><td>${esc(tplLabel(x.template))}</td>
    <td><button class="ico" data-a="e" data-y="${esc(x.year)}">✏️ Edit</button><button class="ico" data-a="d" data-y="${esc(x.year)}">🗑️ Delete</button></td></tr>`).join("")||`<tr><td colspan="7" class="center muted" style="padding:22px">No years yet.</td></tr>`;
}
$("yearBody").onclick=e=>{const b=e.target.closest("button");if(!b)return;const y=YR.find(x=>x.year===b.dataset.y);if(!y)return;
  if(b.dataset.a==="e")yearForm(y);
  if(b.dataset.a==="d")confirmBox(`Delete the year ${y.year} and its certificate settings?`,()=>guard(async()=>{await api("deleteYear",{year:y.year});toast("Year deleted.");loadYears();}));};
$("addYear").onclick=()=>yearForm(null);
function yearForm(y){
  const edit=!!y,t=edit?y:{};
  const nextYear=edit?y.year:String(new Date().getFullYear());
  modal(`<h3>${edit?"Edit":"Add"} Year &amp; Certificate Settings</h3>
  <label>Year</label><input id="yY" value="${esc(nextYear)}" ${edit?"readonly":""} maxlength="4" inputmode="numeric" placeholder="Type year, e.g. 2027">
  <label>Course period (printed on the certificate)</label><input id="yP" value="${esc(edit?y.period:"January to December, "+nextYear)}">
  <label>Certificate issue date</label><input id="yD" type="date" value="${esc(edit?y.issued:"")}">
  <label>Signatory 1 – full name</label><input id="y1n" value="${esc(t.s1Name||"")}" placeholder="e.g. James Fernando MD">
  <label>Signatory 1 – title</label><input id="y1t" value="${esc(t.s1Title||"Chief Medical Officer")}">
  <label>Signatory 2 – full name</label><input id="y2n" value="${esc(t.s2Name||"")}" placeholder="e.g. Momoh James Koroma">
  <label>Signatory 2 – title</label><input id="y2t" value="${esc(t.s2Title||"Program Director")}">
  <label>Certificate Template</label><select id="yTemplate">${[1,2,3,4,5,6,7,8,9,10].map(n=>`<option value="${n}" ${Number(t.template||1)===n?"selected":""}>${n} — ${TPL_NAMES[n-1]}</option>`).join("")}</select>
  <p class="err" id="yErr"></p>
  <div class="row"><button class="btn ghost" id="yCancel">Cancel</button><button class="btn" id="ySave">Save</button></div>`);
  if(!edit)$("yY").oninput=()=>{const p=$("yP");if(/^January to December, \d{0,4}$/.test(p.value))p.value="January to December, "+$("yY").value;};
  $("yCancel").onclick=closeModal;
  $("ySave").onclick=()=>busy($("ySave"),async()=>{try{
    await api("saveYear",{year:$("yY").value.trim(),period:$("yP").value,issued:$("yD").value,s1Name:$("y1n").value,s1Title:$("y1t").value,s2Name:$("y2n").value,s2Title:$("y2t").value,template:$("yTemplate").value});
    closeModal();toast("Year settings saved.");loadYears();
  }catch(x){fail("yErr",x);}});
}

/* ---------- admin panel: users ---------- */
async function loadUsers(){
  const u=await guard(()=>api("users"));if(!u)return;window._u=u;
  $("userBody").innerHTML=u.map(x=>`<tr><td>${esc(x.id)}</td><td>${esc(x.name)}</td><td>${esc(x.username)}</td><td>${esc(x.role)}</td><td>${badge(x.status)}</td><td>${(x.responsibilities||[]).map(r=>`<span class="rchip">${esc(r)}</span>`).join("")||'<span class="muted">None</span>'}</td><td>${esc(x.date)}</td>
  <td><button class="ico" data-a="v" data-i="${esc(x.id)}">👁️ View</button><button class="ico" data-a="r" data-i="${esc(x.id)}">🧩 Assign</button>${x.status==="Pending"?`<button class="ico" data-a="a" data-i="${esc(x.id)}">✅ Approve</button>`:""}<button class="ico" data-a="d" data-i="${esc(x.id)}">🗑️ Delete</button></td></tr>`).join("")||`<tr><td colspan="8" class="center muted" style="padding:22px">No registered accounts yet.</td></tr>`;
}
$("userBody").onclick=e=>{const b=e.target.closest("button");if(!b)return;const u=window._u.find(x=>x.id===b.dataset.i);
  if(b.dataset.a==="v")modal(`<h3>${esc(u.name)}</h3><p>Username: <b>${esc(u.username)}</b><br>Role: ${esc(u.role)}<br>Status: ${esc(u.status)}<br>Registered: ${esc(u.date)}<br>Approved by: ${esc(u.by||"—")} ${esc(u.appr)}</p><button class="btn" onclick="closeModal()">Close</button>`);
  if(b.dataset.a==="r"){
    const selected=new Set(u.responsibilities||[]);
    const options=["Enter Grades"];
    modal(`<h3>Assign Responsibilities</h3><p class="muted">${esc(u.name)} · ${esc(u.role)}</p>${options.map(o=>`<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" class="responsibility" value="${esc(o)}" ${selected.has(o)?"checked":""}> ${esc(o)}</label>`).join("")}<p class="err" id="responsibilityErr"></p><div class="row"><button class="btn ghost" id="responsibilityCancel">Cancel</button><button class="btn" id="responsibilitySave">Save Responsibilities</button></div>`);
    $("responsibilityCancel").onclick=closeModal;$("responsibilitySave").onclick=()=>busy($("responsibilitySave"),async()=>{try{const responsibilities=[...document.querySelectorAll(".responsibility:checked")].map(i=>i.value);await api("saveResponsibilities",{id:u.id,responsibilities});closeModal();toast("Responsibilities saved.");loadUsers();}catch(x){fail("responsibilityErr",x);}});
  }
  if(b.dataset.a==="a")guard(async()=>{await api("approve",{id:u.id});toast("Account approved.");loadUsers();});
  if(b.dataset.a==="d")confirmBox(`Delete the account of ${u.name}?`,()=>guard(async()=>{await api("deleteUser",{id:u.id});toast("Account deleted.");loadUsers();}));};

/* ---------- admin panel: tabs & certificate templates ---------- */
const tplNum=t=>{t=Number(t);return t>=1&&t<=10?t:1;};
const tplLabel=t=>`${tplNum(t)} — ${TPL_NAMES[tplNum(t)-1]}`;
let tplSel=1;
function showAdminTab(t){
  document.querySelectorAll("#adminTabs .tab").forEach(b=>{const on=b.dataset.tab===t;b.classList.toggle("active",on);b.setAttribute("aria-selected",on);});
  document.querySelectorAll("#p-admin .tabpane").forEach(p=>p.classList.toggle("hidden",p.id!=="tab-"+t));
}
document.querySelectorAll("#adminTabs .tab").forEach(b=>b.onclick=()=>showAdminTab(b.dataset.tab));
function renderGallery(){
  $("tplGallery").innerHTML=TPL_NAMES.map((n,i)=>`<button type="button" class="tpl${tplSel===i+1?" sel":""}" data-t="${i+1}" aria-pressed="${tplSel===i+1}"><span class="tpl-thumb">${frameSVG(1122,793,i+1,"th")}<em>CERTIFICATE</em></span><b>${i+1}. ${esc(n)}</b>${tplSel===i+1?"<small>Selected</small>":""}</button>`).join("");
  $("tplGallery").querySelectorAll(".tpl").forEach(b=>b.onclick=()=>{tplSel=Number(b.dataset.t);renderGallery();});
}
function fillTplYears(){
  const sel=$("tplYear"),old=sel.value;
  sel.innerHTML=YR.map(y=>`<option>${esc(y.year)}</option>`).join("")||`<option value="">No year yet</option>`;
  sel.value=[...sel.options].some(o=>o.value===old)?old:(YR.find(y=>y.year===String(new Date().getFullYear()))?.year||YR[0]?.year||"");
  const y=YR.find(o=>o.year===sel.value);tplSel=tplNum(y&&y.template);renderGallery();
}
$("tplYear").onchange=()=>{const y=YR.find(o=>o.year===$("tplYear").value);tplSel=tplNum(y&&y.template);renderGallery();};
$("tplPreview").onclick=()=>{
  const y=YR.find(o=>o.year===$("tplYear").value)||{};
  const yr={year:y.year||"2026",period:y.period||"January to December, 2026",issued:y.issued||"2026-12-13",s1Name:y.s1Name||"Signatory One",s1Title:y.s1Title||"Chief Medical Officer",s2Name:y.s2Name||"Signatory Two",s2Title:y.s2Title||"Program Director",template:tplSel};
  const st={id:"AHS-DEMO",name:"Demo Student",year:yr.year,scores:[85,82,90,88,84,87,86],final:86,finalInterp:"Distinction"};
  openDoc(st,yr,"cert",true);
};
$("tplApply").onclick=()=>guard(async()=>{
  const y=YR.find(o=>o.year===$("tplYear").value);
  if(!y)return toast("Add an academic year first.",true);
  await api("saveYear",{year:y.year,period:y.period,issued:y.issued,s1Name:y.s1Name,s1Title:y.s1Title,s2Name:y.s2Name,s2Title:y.s2Title,template:tplSel});
  toast("Template "+tplSel+" ("+TPL_NAMES[tplSel-1]+") will now be used for "+y.year+" certificates.");
  await loadYears();
});

/* ---------- certificate & statement ---------- */
const LAPTOP=`<img class="pc laptop-icon" src="assets/images/computer-system.png" alt="Computer" onerror="this.style.display='none'">`;
function sealSVG(year){
  const n=28,R=54,r=47,pts=[];for(let i=0;i<n*2;i++){const a=Math.PI*i/n,d=i%2?r:R;pts.push((60+d*Math.cos(a)).toFixed(1)+","+(60+d*Math.sin(a)).toFixed(1));}
  return `<svg viewBox="0 0 120 120" width="118" height="118"><defs><radialGradient id="sg" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#fff2b0"/><stop offset=".55" stop-color="#e2a92b"/><stop offset="1" stop-color="#a8710f"/></radialGradient></defs><polygon points="${pts.join(" ")}" fill="url(#sg)" stroke="#8a5a0a" stroke-width="1"/><circle cx="60" cy="60" r="39" fill="none" stroke="#8a5a0a" stroke-width="1.6"/><circle cx="60" cy="60" r="34" fill="none" stroke="#fff6cf" stroke-width="1"/><text x="60" y="58" text-anchor="middle" font-family="Georgia,serif" font-weight="bold" font-size="21" fill="#5b3a06">${esc(year)}</text><text x="60" y="76" text-anchor="middle" font-family="Georgia,serif" font-weight="bold" font-size="12" letter-spacing="2" fill="#5b3a06">AWARD</text></svg>`;
}
/* ---------- certificate designs: ten different white-background A4 layouts ---------- */
const TPL_NAMES=["Classic Ribbon","Navy Gold","Medical Blue","Royal Purple","Emerald","Crimson Band","Minimal White","Midnight","Heritage","Modern Gradient"];
function frameSVG(W,H,t,p){
  t=Number(t)>=1&&Number(t)<=10?Number(t):1;p=p||"c";
  const thumb=p==="th";
  const R=(x,y,w,h,a)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" ${a}/>`;
  const bg=`<rect width="${W}" height="${H}" fill="#fff"/>`;
  const cc=(i,r)=>{const w=W-2*i,h=H-2*i;return `M${i+r} ${i}H${i+w-r}A${r} ${r} 0 0 0 ${i+w} ${i+r}V${i+h-r}A${r} ${r} 0 0 0 ${i+w-r} ${i+h}H${i+r}A${r} ${r} 0 0 0 ${i} ${i+h-r}V${i+r}A${r} ${r} 0 0 0 ${i+r} ${i}Z`;};
  const four=id=>`<use href="#${id}"/><use href="#${id}" transform="translate(${W},0) scale(-1,1)"/><use href="#${id}" transform="translate(0,${H}) scale(1,-1)"/><use href="#${id}" transform="translate(${W},${H}) scale(-1,-1)"/>`;
  let b="";
  switch(t){
  case 1:{
    const c=["#e58a1f","#f9c860","#a85510","#7a3a0c"];
    const arcs=`<path d="M52 150A98 98 0 0 1 150 52" fill="none" stroke="${c[0]}" stroke-width="7"/><path d="M52 128A76 76 0 0 1 128 52" fill="none" stroke="${c[1]}" stroke-width="3"/><path d="M52 176A124 124 0 0 1 176 52" fill="none" stroke="${c[2]}" stroke-width="2"/><circle cx="64" cy="64" r="7" fill="${c[0]}" stroke="${c[3]}" stroke-width="1.5"/>`;
    b=`<defs><pattern id="§rb" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="28" height="28" fill="${c[0]}"/><rect width="10" height="28" fill="${c[1]}"/><rect x="10" width="3" height="28" fill="${c[2]}"/><rect x="19" width="9" height="28" fill="${c[3]}" opacity=".65"/></pattern><g id="§cn">${arcs}</g></defs><rect width="${W}" height="${H}" fill="url(#§rb)"/>${R(34,34,W-68,H-68,'fill="#fff" stroke="#6b3209" stroke-width="3"')}${R(40,40,W-80,H-80,'fill="none" stroke="#f0b94a" stroke-width="2.5"')}${R(52,52,W-104,H-104,'fill="none" stroke="#1b2438" stroke-width="1.6"')}${four("§cn")}`;break;}
  case 2:
    b=`<defs><g id="§cn"><path d="M60 140V60H140" fill="none" stroke="#c9a227" stroke-width="4"/><path d="M68 120V68H120" fill="none" stroke="#0b2a5b" stroke-width="1.6"/><rect x="53" y="53" width="14" height="14" transform="rotate(45 60 60)" fill="#c9a227" stroke="#0b2a5b" stroke-width="1.5"/></g></defs>${bg}${R(22,22,W-44,H-44,'fill="none" stroke="#0b2a5b" stroke-width="9"')}${R(38,38,W-76,H-76,'fill="none" stroke="#c9a227" stroke-width="2.5"')}${R(48,48,W-96,H-96,'fill="none" stroke="#0b2a5b" stroke-width="1.2"')}${four("§cn")}`;break;
  case 3:{
    const wave=`<path d="M0 0H${W}V62C900 112 660 26 430 62S130 100 0 66Z" fill="url(#§wg)"/><path d="M0 0H${W}V36C880 80 650 8 410 38S120 74 0 44Z" fill="#005f73" opacity=".9"/>`;
    const plus=`<rect x="-14" y="-42" width="28" height="84" rx="5"/><rect x="-42" y="-14" width="84" height="28" rx="5"/>`;
    b=`<defs><linearGradient id="§wg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#168aad"/><stop offset="1" stop-color="#70d6ff"/></linearGradient></defs>${bg}${wave}<g transform="translate(${W} ${H}) rotate(180)">${wave}</g><g fill="#168aad" opacity=".09"><g transform="translate(66 ${H/2})">${plus}</g><g transform="translate(${W-66} ${H/2})">${plus}</g></g>`;break;}
  case 4:
    b=`<defs><g id="§cn"><circle cx="64" cy="64" r="24" fill="#4c1d95"/><circle cx="64" cy="64" r="17" fill="#fff"/><circle cx="64" cy="64" r="9" fill="#c9a227"/></g></defs>${bg}${R(24,24,W-48,H-48,'rx="28" fill="none" stroke="#4c1d95" stroke-width="10"')}${R(44,44,W-88,H-88,'rx="18" fill="none" stroke="#c9a227" stroke-width="5" stroke-dasharray="1 13" stroke-linecap="round"')}${R(58,58,W-116,H-116,'rx="10" fill="none" stroke="#6d28d9" stroke-width="1.6"')}${four("§cn")}`;break;
  case 5:
    b=`${bg}<path d="${cc(22,44)}" fill="none" stroke="#15803d" stroke-width="10"/><path d="${cc(40,32)}" fill="none" stroke="#c9a227" stroke-width="2.6"/><path d="${cc(50,26)}" fill="none" stroke="#166534" stroke-width="1.3"/><g fill="#c9a227"><path d="M${W/2} 12l14 14-14 14-14-14z"/><path d="M${W/2} ${H-40}l14 14-14 14-14-14z"/></g>`;break;
  case 6:
    b=`<defs><pattern id="§dp" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M17 4L30 17 17 30 4 17Z" fill="none" stroke="#fca5a5" stroke-width="1" opacity=".55"/></pattern></defs>${bg}<rect width="132" height="${H}" fill="#991b1b"/><rect width="132" height="${H}" fill="url(#§dp)"/><rect x="132" width="9" height="${H}" fill="#c9a227"/><rect x="141" width="3" height="${H}" fill="#991b1b"/><text transform="translate(80 ${H/2}) rotate(-90)" text-anchor="middle" font-family="Georgia,serif" font-weight="bold" font-size="30" letter-spacing="11" fill="#f9d57a">CERTIFICATE OF COMPLETION</text>${R(170,28,W-198,H-56,'fill="none" stroke="#991b1b" stroke-width="2.4"')}${R(178,36,W-214,H-72,'fill="none" stroke="#c9a227" stroke-width="1"')}`;break;
  case 7:
    b=`${bg}${R(30,30,W-60,H-60,'fill="none" stroke="#cbd5e1" stroke-width="1.6"')}${R(W/2-70,26,140,8,'fill="#0f172a"')}${R(W/2-70,H-34,140,8,'fill="#0f172a"')}<g fill="none" stroke="#0f172a" stroke-width="3"><path d="M30 78V30H78"/><path d="M${W-30} 78V30H${W-78}"/><path d="M30 ${H-78}V${H-30}H78"/><path d="M${W-30} ${H-78}V${H-30}H${W-78}"/></g>`;break;
  case 8:
    b=`${bg}<rect width="${W}" height="38" fill="#111827"/><rect y="38" width="${W}" height="5" fill="#60a5fa"/><polygon points="${W/2-150},0 ${W/2+150},0 ${W/2+118},38 ${W/2-118},38" fill="#1d4ed8"/><rect y="${H-38}" width="${W}" height="38" fill="#111827"/><rect y="${H-43}" width="${W}" height="5" fill="#60a5fa"/><polygon points="${W/2-150},${H} ${W/2+150},${H} ${W/2+118},${H-38} ${W/2-118},${H-38}" fill="#1d4ed8"/>${R(30,70,W-60,H-140,'fill="none" stroke="#cbd5e1" stroke-width="1.3"')}`;break;
  case 9:{
    const band=(x,y,w,h)=>`<svg x="${x}" y="${y}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="url(#§gk)"/></svg>`;
    b=`<defs><pattern id="§gk" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M2 24V2H24V18H10V10H18" fill="none" stroke="#78350f" stroke-width="2.4"/></pattern></defs>${bg}${R(22,22,W-44,H-44,'fill="none" stroke="#78350f" stroke-width="3.5"')}${R(32,32,W-64,H-64,'fill="none" stroke="#a16207" stroke-width="1.2"')}${band(40,40,W-80,26)}${band(40,H-66,W-80,26)}${band(40,66,26,H-132)}${band(W-66,66,26,H-132)}${R(76,76,W-152,H-152,'fill="none" stroke="#c9a227" stroke-width="2.2"')}${R(82,82,W-164,H-164,'fill="none" stroke="#78350f" stroke-width="1"')}`;break;}
  case 10:
    b=`<defs><linearGradient id="§mg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2563eb"/><stop offset=".55" stop-color="#7c3aed"/><stop offset="1" stop-color="#22d3ee"/></linearGradient><clipPath id="§cp"><rect x="30" y="30" width="${W-60}" height="${H-60}" rx="24"/></clipPath></defs>${bg}<g clip-path="url(#§cp)"><circle cx="${W-110}" cy="80" r="200" fill="url(#§mg)" opacity=".12"/><circle cx="110" cy="${H-80}" r="220" fill="url(#§mg)" opacity=".12"/></g>${R(30,30,W-60,H-60,'rx="24" fill="none" stroke="url(#§mg)" stroke-width="8"')}${R(46,46,W-92,H-92,'rx="14" fill="none" stroke="#e2e8f0" stroke-width="1.5"')}<polygon points="48,48 150,48 48,150" fill="url(#§mg)"/><polygon points="${W-48},${H-48} ${W-150},${H-48} ${W-48},${H-150}" fill="url(#§mg)"/>`;break;
  }
  return `<svg class="deco" viewBox="0 0 ${W} ${H}" ${thumb?'preserveAspectRatio="xMidYMid slice"':`width="${W}" height="${H}"`} xmlns="http://www.w3.org/2000/svg">${b}</svg>`.replace(/§/g,p);
}

function sigBlock(name,title){return `<div class="sgn"><div class="sline"></div><b>${esc(name||" ")}</b><span>${esc(title||"")}</span></div>`;}

function certHTML(st,yr){
  const grade=String(st.finalInterp||"").toUpperCase(),issued=fmtLong(yr.issued)||todayLong(),period=yr.period||("January to December, "+st.year);
  return `${frameSVG(1122,793,yr.template,"c")}<img class="wm" src="${CONFIG.LOGO}" onerror="this.style.display='none'" alt="">
  <div class="in">
    <div class="hd">${LAPTOP}<div class="mid"><h1>${esc(CONFIG.SCHOOL)}</h1><h3>${esc(CONFIG.HOSPITAL)}</h3><h2>${esc(CONFIG.PROGRAM)}</h2></div><img class="lg" src="${CONFIG.LOGO}" onerror="this.style.visibility='hidden'" alt=""></div>
    <div class="orn"><i></i><b>✦</b><i></i></div>
    <div class="ttl">This Certificate of Completion</div>
    <div class="sm">is proudly awarded to</div>
    <div class="nm">${esc(st.name.toUpperCase())}</div>
    <div class="body">For having successfully completed a one (1) year (${esc(period)}) training course in</div>
    <div class="prg">MICROSOFT OFFICE PACKAGE</div>
    <div class="sm">with</div>
    <div class="gr">${esc(grade)}</div>
    <div class="dt">On this day, ${esc(issued)}</div>
    <div class="ft">${sigBlock(yr.s1Name,yr.s1Title)}<div class="seal">${sealSVG(st.year)}</div>${sigBlock(yr.s2Name,yr.s2Title)}</div>
    <div class="cno">Certificate No. <b>AHS/${esc(st.year)}/${esc(st.id)}</b> &nbsp;·&nbsp; Any alteration of this certificate renders it invalid.</div>
  </div>`;
}
function stmtHTML(st,yr){
  const rows=P.map((p,i)=>st.scores[i]===null?"":`<tr><td>${p.toUpperCase()}</td><td class="c ${st.scores[i]<PASS_MARK?"score-fail":""}">${st.scores[i]}</td><td class="c">${interp(st.scores[i]).toUpperCase()}</td></tr>`).join("")||`<tr><td colspan="3" class="c">NO GRADES RECORDED YET</td></tr>`;
  const done=isDone(st),issued=fmtLong(yr.issued)||todayLong(),failed=failedPrograms(st),incomplete=isIncomplete(st);
  const reference=failed.length?`<div class="reference"><b>REFERENCE EXAMINATION REQUIRED</b><span>You are required to take a reference examination in: ${failed.map(p=>esc(p)).join(", ")}.</span></div>`:"";
  return `<div class="frame"></div><img class="wm" src="${CONFIG.LOGO}" onerror="this.style.display='none'" alt=""><div class="in">
  <div class="hd">${LAPTOP}<div class="mid"><h1>${esc(CONFIG.SCHOOL)}</h1><h3>${esc(CONFIG.HOSPITAL)}</h3><h2>${esc(CONFIG.PROGRAM)}</h2></div><img class="lg" src="${CONFIG.LOGO}" onerror="this.style.visibility='hidden'" alt=""></div>
  <div class="rule"></div><div class="title">STATEMENT OF RESULT</div><div class="exam">CERTIFICATE IN MICROSOFT OFFICE PACKAGE</div>
  <div class="info"><div><b>STUDENT ID:</b> ${esc(st.id)}</div><div><b>STUDENT NAME:</b> ${esc(st.name.toUpperCase())}</div><div><b>ACADEMIC YEAR:</b> ${esc(st.year)}</div></div>
  <table><thead><tr><th>MODULE TITLE</th><th class="c" style="width:110px">GRADE</th><th class="c" style="width:200px">INTERPRETATION</th></tr></thead><tbody>${rows}
  <tr class="fin"><td>FINAL GRADE</td><td class="c">${incomplete?"INCOMPLETE":esc(st.final)}</td><td class="c">${incomplete?"INCOMPLETE GRADE":String(st.finalInterp).toUpperCase()}</td></tr></tbody></table>
  ${reference}
  <div class="result">RESULT: ${incomplete?"INCOMPLETE":String(st.finalInterp).toUpperCase()}</div>
  <div class="foot"><div class="ft">${sigBlock(yr.s1Name,yr.s1Title)}<div class="dtb"><b>${esc(issued)}</b><span>DATE</span></div>${sigBlock(yr.s2Name,yr.s2Title)}</div>
  <div class="notice">ANY ALTERATION OF THIS STATEMENT RENDERS IT INVALID</div></div></div>`;
}
const DIMS={cert:{w:1122,h:793,page:"landscape"},stmt:{w:793,h:1122,page:"portrait"}};
let certZ=null;   // null = fit to screen, otherwise a zoom factor
function certScaleK(){const d=DIMS[cur.kind],narrow=innerWidth<=600,fitW=(Math.min(innerWidth,d.w+34)-(narrow?16:40))/d.w,fitH=(innerHeight-(narrow?190:185))/d.h,fit=Math.min(1,fitW,narrow?fitW:fitH);return{d,fit,k:certZ==null?fit:certZ};}
function fitCert(){
  const{d,k}=certScaleK();
  document.querySelector(".certwrap").style.maxWidth=(d.w+34)+"px";
  const sz=$("certSizer");sz.style.width=Math.round(d.w*k)+"px";sz.style.height=Math.round(d.h*k)+"px";
  const sc=$("certScale");sc.style.width=d.w+"px";sc.style.height=d.h+"px";sc.style.transform=`scale(${k})`;
  const maxH=Math.max(260,innerHeight-(innerWidth<=600?190:160));
  document.querySelector(".certview").style.height=Math.min(Math.round(d.h*k)+16,maxH)+"px";
  $("cZoomVal").textContent=certZ==null?"Fit":Math.round(k*100)+"%";
}
function certZoom(f){const{k}=certScaleK();certZ=Math.min(2,Math.max(.2,+(k*f).toFixed(3)));fitCert();}
$("cZoomIn").onclick=()=>certZoom(1.25);$("cZoomOut").onclick=()=>certZoom(.8);$("cFit").onclick=()=>{certZ=null;fitCert();};
function openDoc(st,yr,kind,preview=false){
  yr=yr||{year:st.year};
  if(kind==="cert"&&!isEligible(st))return toast("Certificate is available only after all 7 programs are completed with a Pass or better.",true,3500);
  cur={st,yr,kind,preview};
  $("cert").className=kind==="cert"?"land t"+tplNum(yr.template):"port";certZ=null;
  $("cert").innerHTML=kind==="cert"?certHTML(st,yr):stmtHTML(st,yr);
  const staff=!!S&&["Main Admin","Admin","Tutor"].includes(S.role);
  const studentCert=kind==="cert"&&!staff&&!preview;
  $("certModal").classList.toggle("screenshot-protected",studentCert);
  $("certModal").classList.toggle("certificate-preview",preview);
  $("cImg").classList.toggle("hidden",preview||studentCert);
  $("cPdf").classList.toggle("hidden",preview||studentCert);
  $("cPrint").classList.toggle("hidden",preview||studentCert);
  $("cSwitch").classList.toggle("hidden",preview||studentCert||!isEligible(st));
  $("pageStyle").textContent=`@page{size:A4 ${DIMS[kind].page};margin:0}`;
  const sw=$("cSwitch");sw.classList.toggle("hidden",!isEligible(st));sw.textContent=kind==="cert"?"📋 Statement of Result":"🎓 Certificate";
  if(preview||studentCert)$("cSwitch").classList.add("hidden");
  $("certModal").classList.remove("hidden");fitCert();
}
addEventListener("resize",()=>{if(!$("certModal").classList.contains("hidden"))fitCert();});
$("certModal").addEventListener("contextmenu",e=>{
  if($("certModal").classList.contains("screenshot-protected"))e.preventDefault();
});
addEventListener("keydown",e=>{
  if($("certModal").classList.contains("screenshot-protected")&&(e.key==="PrintScreen"||e.key==="Meta"||e.key==="Control"))e.preventDefault();
});
$("cSwitch").onclick=()=>openDoc(cur.st,cur.yr,cur.kind==="cert"?"stmt":"cert");
$("cClose").onclick=()=>$("certModal").classList.add("hidden");
$("cPrint").onclick=()=>{$("certScale").style.transform="none";document.querySelector(".certview").style.height="auto";print();setTimeout(fitCert,300);};
async function snap(){
  const el=$("cert"),w=$("certScale"),t=w.style.transform;w.style.transform="none";
  await Promise.all([...el.querySelectorAll("img")].map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r;})));
  try{return await html2canvas(el,{scale:/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)?2:3,backgroundColor:"#ffffff",useCORS:true});}finally{w.style.transform=t;}
}
const fname=()=>(cur.kind==="cert"?"Certificate_":"Statement_")+String(cur.st.id).replace(/[^\w-]/g,"_")+"_"+cur.st.year;
$("cImg").onclick=()=>busy($("cImg"),async()=>{try{const c=await snap(),a=document.createElement("a");a.href=c.toDataURL("image/png");a.download=fname()+".png";a.click();}catch(x){toast("Could not create image: "+x.message,true);}});
$("cPdf").onclick=()=>busy($("cPdf"),async()=>{try{
  const c=await snap(),land=cur.kind==="cert",d=new jspdf.jsPDF({unit:"mm",format:"a4",orientation:land?"landscape":"portrait"});
  d.addImage(c.toDataURL("image/jpeg",.95),"JPEG",0,0,land?297:210,land?210:297);d.save(fname()+".pdf");
}catch(x){toast("Could not create PDF: "+x.message,true);}});

async function bulkDocumentPdf(kind){
  const yf=$("yearFilter").value;
  let list=students.filter(s=>!yf||s.year===yf);
  if(kind==="cert"){list=list.filter(s=>isEligible(s));if(!list.length)return toast("No eligible certificates for the selected year.",true);}
  if(!list.length)return toast("No documents for the selected year.",true);
  const land=kind==="cert";
  const d=new jspdf.jsPDF({orientation:land?"landscape":"portrait",unit:"mm",format:"a4"});
  try{
    for(let i=0;i<list.length;i++){
      const s=list[i];
      openDoc(s,yrRec(s.year),kind);
      await new Promise(r=>setTimeout(r,80));
      const c=await snap();
      if(i>0)d.addPage("a4",land?"landscape":"portrait");
      const pageW=d.internal.pageSize.getWidth(),pageH=d.internal.pageSize.getHeight();
      d.addImage(c.toDataURL("image/jpeg",.92),"JPEG",0,0,pageW,pageH);
    }
  }finally{$("certModal").classList.add("hidden");}
  d.save(`AHS_${kind==="cert"?"Certificates":"Statements"}_${yf||"All_Years"}.pdf`);
}
$("bulkStatements").onclick=()=>busy($("bulkStatements"),()=>bulkDocumentPdf("stmt"));
$("bulkCertificates").onclick=()=>busy($("bulkCertificates"),()=>bulkDocumentPdf("cert"));

/* ---------- install as app (PWA) ---------- */
let deferred=null;
const standalone=matchMedia("(display-mode: standalone)").matches||navigator.standalone;
if("serviceWorker" in navigator&&location.protocol!=="file:")addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferred=e;});
addEventListener("appinstalled",()=>{deferred=null;document.querySelectorAll(".installBtn").forEach(b=>b.classList.add("hidden"));toast("AHS app installed!");});
if(!standalone)document.querySelectorAll(".installBtn").forEach(b=>{b.classList.remove("hidden");b.onclick=async e=>{
  e.preventDefault();closeMenu();
  if(deferred){deferred.prompt();await deferred.userChoice;deferred=null;return;}
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  modal(`<h3>📲 Install Adventist Health System SL</h3><p>${ios?"On iPhone/iPad (Safari): tap the <b>Share</b> button, then choose <b>Add to Home Screen</b>.":"Open your browser menu (⋮) and tap <b>Install app</b> or <b>Add to Home screen</b>."}</p><p class="muted" style="font-size:.85rem">The app uses the school logo and opens like a normal app.</p><button class="btn" onclick="closeModal()">OK</button>`);
};});
