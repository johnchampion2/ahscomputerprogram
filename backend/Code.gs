/**
 * ADVENTIST HEALTH SYSTEM SL – Computer Training Program
 * Google Apps Script backend
 *
 * 1) Create a Google Sheet, open Extensions > Apps Script, paste this file.
 * 2) Run setup() once and authorise. Then open the website and click "Register": the FIRST person to
 *    register (while the USERS sheet is empty) automatically becomes the Main Admin and is approved at once.
 * 3) Deploy > New deployment > Web app > Execute as: Me, Access: Anyone. Copy the URL into js/config.js.
 *    After ANY change to this file: Deploy > Manage deployments > Edit > New version > Deploy.
 *
 * If you already have student records from the old version, set LEGACY_YEAR below BEFORE the first
 * request. Records without a year are assigned to it automatically (one time only).
 */
const FULL = ["Microsoft Windows","Microsoft Word","Microsoft Excel","Microsoft Access","Microsoft PowerPoint","Microsoft Publisher","Internet"];
const SHORT = ["Windows","Word","Excel","Access","PowerPoint","Publisher","Internet"];
const USER_H = ["User ID","Full Name","Username","Password Hash","Role","Account Status","Registration Date","Approved By","Approval Date","Profile Picture","Profile Updated","Responsibilities"];
const STU_H = (function(){const h=["Student ID","Student Name"];SHORT.forEach((s,i)=>{h.push(FULL[i],s+" Interpretation")});return h.concat(["Final Grade","Final Interpretation","Access PIN","Year"]);})();
const YEAR_H = ["Year","Course Period","Issue Date","Signatory 1 Name","Signatory 1 Title","Signatory 2 Name","Signatory 2 Title","Certificate Template"];
const STAFF = ["Main Admin","Admin","Tutor"];
const RESP_ALLOWED = ["Enter Grades"];   // responsibilities the Main Admin can assign
const LEGACY_YEAR = "";            // e.g. "2023". Leave empty to use the current year.
const PASS_MARK = 50;               // a certificate needs all 7 grades AND a final grade at or above this mark
const NCOL = 20;                    // columns used in the STUDENTS sheet (A..T)
const MIN_YEAR = 2026;
const MAX_YEAR = 2060;

const SS=()=>SpreadsheetApp.getActiveSpreadsheet();
function ensure(name,h){
  let sh=SS().getSheetByName(name)||SS().insertSheet(name);
  const cur=sh.getRange(1,1,1,h.length).getValues()[0];
  if(cur.join("|")!==h.join("|")){sh.getRange(1,1,1,h.length).setValues([h]).setFontWeight("bold").setBackground("#0b2a5b").setFontColor("#fff");sh.setFrozenRows(1);}
  return sh;
}
function setup(){
  ensure("USERS",USER_H);
  const st=ensure("STUDENTS",STU_H);
  const yr=ensure("YEARS",YEAR_H);
  ensure("SETTINGS",["Key","Value"]);
  st.getRange("A:A").setNumberFormat("@"); st.getRange("S:T").setNumberFormat("@");
  yr.getRange("A:H").setNumberFormat("@");
  if(yr.getLastRow()<2){
    const current=Number(new Date().getFullYear());
    const y=String(current>=MIN_YEAR&&current<=MAX_YEAR?current:MIN_YEAR);
    yr.appendRow([y,"January to December, "+y,"","","Chief Medical Officer","","Program Director","1"]);
  }
  migrate_();
}
/* one-time upgrade: give old records (no year) a year */
function migrate_(){
  const p=PropertiesService.getScriptProperties();
  if(p.getProperty("v2")) return;
  const current=Number(new Date().getFullYear());
  const y=String(LEGACY_YEAR|| (current>=MIN_YEAR&&current<=MAX_YEAR?current:MIN_YEAR)),sh=SS().getSheetByName("STUDENTS"),n=sh.getLastRow();
  if(n>1){
    const rng=sh.getRange(2,20,n-1,1),v=rng.getValues();let used=false;
    rng.setValues(v.map(r=>{if(String(r[0])===""){used=true;return [y];}return r;}));
    if(used&&!years_().some(o=>o.year===y)) SS().getSheetByName("YEARS").appendRow([y,"January to December, "+y,"","","Chief Medical Officer","","Program Director","1"]);
  }
  p.setProperty("v2","1");
}
function out(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);}
/* run setup() at most once every 6 hours instead of on every request */
function ensureReady_(){const c=CacheService.getScriptCache();if(c.get("ready"))return;setup();c.put("ready","1",21600);}
function doGet(){return out({ok:true,data:"AHS API running"});}
function doPost(e){
  try{
    const r=JSON.parse(e.postData.contents); ensureReady_();
    const f=ROUTES[r.action]; if(!f) throw new Error("Unknown action.");
    return out({ok:true,data:f(r)});
  }catch(err){return out({ok:false,error:err.message});}
}
const ROUTES={login,register,firstRun,studentResult,yearList,yearsFull,saveYear,deleteYear,stats,users,approve,deleteUser,saveResponsibilities,students,saveGrade,deleteStudent,profile,certificateTemplate,saveCertificateTemplate,gradingStatus,setGradingStatus,reportData};

/* ---------- helpers ---------- */
const hex=s=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(b=>("0"+(b&255).toString(16)).slice(-2)).join("");
function makeHash(pw){const salt=Utilities.getUuid();return salt+"$"+hex(salt+pw);}
function checkHash(pw,stored){const p=String(stored).split("$");return p.length===2&&hex(p[0]+pw)===p[1];}
function interp(s){return s===""||s===null?"Incomplete Grade":s>=75?"Distinction":s>=65?"Credit":s>=50?"Pass":"Fail";}
function users_(){const v=SS().getSheetByName("USERS").getDataRange().getValues();v.shift();return v;}
function findUser(u){const x=String(u||"").trim().toLowerCase();return users_().map((r,i)=>({r,row:i+2})).filter(o=>String(o.r[2]).toLowerCase()===x)[0]||null;}
function auth(r,roles){
  const c=CacheService.getScriptCache().get("t_"+r.token);
  if(!r.token||!c) throw new Error("Session expired. Please log in again.");
  const s=JSON.parse(c);
  const u=findUser(s.username); if(!u||u.r[5]!=="Approved") throw new Error("Account not active.");
  if(roles.indexOf(s.role)<0) throw new Error("Access denied.");
  return s;
}
function responsibilities_(u){
  return String(u&&u[11]||"").split(",").map(x=>x.trim()).filter(x=>RESP_ALLOWED.indexOf(x)>=0);
}
function hasPermission_(s,permission){
  if(s.role==="Main Admin") return true;
  const u=findUser(s.username);
  return u&&responsibilities_(u.r).indexOf(permission)>=0;
}
function setting_(key,fallback){
  const sh=SS().getSheetByName("SETTINGS");if(!sh)return fallback;
  const v=sh.getDataRange().getValues();const row=v.find(x=>String(x[0])===key);
  return row?String(row[1]):fallback;
}
function setSetting_(key,value){
  const sh=SS().getSheetByName("SETTINGS"),v=sh.getDataRange().getValues();
  const idx=v.findIndex((x,i)=>i>0&&String(x[0])===key);
  if(idx<0) sh.appendRow([key,String(value)]);else sh.getRange(idx+1,1,1,2).setValues([[key,String(value)]]);
}
function obj(r,withPin){
  const o={id:String(r[0]),name:r[1],year:String(r[19]||""),scores:SHORT.map((_,i)=>r[2+2*i]===""?null:Number(r[2+2*i])),final:r[16]===""?"Incomplete":r[16],finalInterp:r[17]||"Incomplete Grade"};
  return o;
}
/* a certificate exists only when all 7 grades are in and every grade reaches the pass mark */
function eligible_(o){return o.final!=="Incomplete"&&Number(o.final)>=PASS_MARK&&o.scores.every(s=>s!==null&&Number(s)>=PASS_MARK);}
function stuRows(){const v=SS().getSheetByName("STUDENTS").getDataRange().getValues();v.shift();return v.filter(x=>String(x[0])!=="");}
function recompute(row){
  let sum=0,all=true,hasFail=false;
  SHORT.forEach((_,i)=>{const s=row[2+2*i];row[3+2*i]=interp(s);if(s==="")all=false;else {const n=Number(s);sum+=n;if(n<PASS_MARK)hasFail=true;}});
  const avg=Math.round(sum/7*100)/100;
  const complete=all&&!hasFail&&avg>=PASS_MARK;
  row[16]=complete?avg:"Incomplete";row[17]=complete?interp(avg):"Incomplete Grade";
}
const same_=(a,b)=>String(a).trim().toLowerCase()===String(b).trim().toLowerCase();

/* ---------- academic years & certificate settings ---------- */
function dateText_(v){
  if(v instanceof Date) return Utilities.formatDate(v,Session.getScriptTimeZone(),"yyyy-MM-dd");
  return String(v||"").trim();
}
function years_(){
  const sh=SS().getSheetByName("YEARS");if(!sh)return [];
  const v=sh.getDataRange().getValues();v.shift();
  return v.filter(x=>String(x[0]).trim()!=="").map(x=>({year:String(x[0]).trim(),period:String(x[1]||""),issued:dateText_(x[2]),s1Name:String(x[3]||""),s1Title:String(x[4]||""),s2Name:String(x[5]||""),s2Title:String(x[6]||""),template:String(Number(x[7])>=1&&Number(x[7])<=10?Number(x[7]):1)}))
    .sort((a,b)=>b.year.localeCompare(a.year));
}
/* public: only the list of years, so students can choose one */
function yearList(){return years_().filter(y=>Number(y.year)>=MIN_YEAR&&Number(y.year)<=MAX_YEAR).map(y=>y.year);}
function yearsFull(r){auth(r,STAFF);return years_().filter(y=>Number(y.year)>=MIN_YEAR&&Number(y.year)<=MAX_YEAR);}
function clean_(v,max){return String(v||"").replace(/[\r\n\t]+/g," ").trim().slice(0,max);}
function saveYear(r){
  auth(r,["Main Admin"]);
  const y=clean_(r.year,4);
  if(!/^\d{4}$/.test(y)) throw new Error("Year must be 4 digits, for example 2024.");
  const yn=Number(y);
  if(yn<MIN_YEAR||yn>MAX_YEAR) throw new Error("Academic year must be between "+MIN_YEAR+" and "+MAX_YEAR+".");
  const issued=clean_(r.issued,10);
  if(issued&&!/^\d{4}-\d{2}-\d{2}$/.test(issued)) throw new Error("Invalid issue date.");
  const tn=Number(r.template);
  if(tn<1||tn>10) throw new Error("Choose a valid certificate template.");
  const row=[y,clean_(r.period,80)||("January to December, "+y),issued,clean_(r.s1Name,80),clean_(r.s1Title,80),clean_(r.s2Name,80),clean_(r.s2Title,80),String(tn)];
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const sh=SS().getSheetByName("YEARS"),v=sh.getDataRange().getValues();
    const idx=v.findIndex((x,i)=>i>0&&String(x[0]).trim()===y);
    if(idx<0) sh.appendRow(row); else sh.getRange(idx+1,1,1,8).setValues([row]);
  }finally{lock.releaseLock();}
  return true;
}
function deleteYear(r){
  auth(r,["Main Admin"]);
  const y=clean_(r.year,4);
  if(years_().length<2) throw new Error("At least one year must remain.");
  if(stuRows().some(x=>String(x[19])===y)) throw new Error("This year still has student records and cannot be deleted.");
  const sh=SS().getSheetByName("YEARS"),v=sh.getDataRange().getValues();
  const idx=v.findIndex((x,i)=>i>0&&String(x[0]).trim()===y);
  if(idx<0) throw new Error("Year not found.");
  sh.deleteRow(idx+1);return true;
}

/* ---------- auth & users ---------- */
function login(r){
  const cache=CacheService.getScriptCache(),k="f_"+String(r.username).toLowerCase(),fails=Number(cache.get(k)||0);
  if(fails>=5) throw new Error("Too many failed attempts. Try again in 10 minutes.");
  const u=findUser(r.username);
  let ok=false;
  if(u&&u.r[4]==="Main Admin"&&String(u.r[3]).indexOf("$")<0){
    // Main Admin typed manually in the sheet: accept plain password once, then store it hashed
    ok=String(u.r[3])===String(r.password);
    if(ok) SS().getSheetByName("USERS").getRange(u.row,4).setValue(makeHash(String(r.password)));
  }else if(u){ ok=checkHash(r.password,u.r[3]); }
  if(!u||!ok||u.r[4]!==r.role){cache.put(k,String(fails+1),600);throw new Error("Invalid username, password or role.");}
  if(u.r[5]==="Pending") throw new Error("Your account is awaiting approval from the Main Admin.");
  if(u.r[5]!=="Approved") throw new Error("Your account is not active.");
  const token=Utilities.getUuid();
  cache.put("t_"+token,JSON.stringify({username:u.r[2],role:u.r[4],name:u.r[1]}),21600);
  cache.remove(k);
  return {token,name:u.r[1],role:u.r[4],username:u.r[2],picture:String(u.r[9]||""),responsibilities:responsibilities_(u.r)};
}
/* true while nobody has registered yet: the next registration becomes the Main Admin */
function firstRun(){return users_().length===0;}
function register(r){
  const name=String(r.fullName||"").trim(),un=String(r.username||"").trim(),pw=String(r.password||"");
  if(!name||!un||pw.length<6) throw new Error("Please complete all fields (password min 6 characters).");
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const first=users_().length===0;                       // checked inside the lock so two people cannot both become Main Admin
    if(!first&&["Admin","Tutor"].indexOf(r.role)<0) throw new Error("Invalid role.");
    if(findUser(un)) throw new Error("This username is already taken.");
    const sh=SS().getSheetByName("USERS"),now=new Date();
    if(first) sh.appendRow(["U-"+Date.now(),name,un,makeHash(pw),"Main Admin","Approved",now,"System",now]);
    else sh.appendRow(["U-"+Date.now(),name,un,makeHash(pw),r.role,"Pending",now,"",""]);
    return first?"Main Admin account created successfully! You can now sign in.":"Registration successful! Your account is awaiting approval from the Main Admin.";
  }finally{lock.releaseLock();}
}
function users(r){
  auth(r,["Main Admin"]);
  return users_().filter(x=>x[4]!=="Main Admin").map(x=>({id:x[0],name:x[1],username:x[2],role:x[4],status:x[5],date:x[6]?Utilities.formatDate(new Date(x[6]),"UTC","yyyy-MM-dd"):"",by:x[7],appr:x[8]?Utilities.formatDate(new Date(x[8]),"UTC","yyyy-MM-dd"):"",responsibilities:responsibilities_(x)}));
}
function saveResponsibilities(r){
  auth(r,["Main Admin"]);
  const o=users_().map((x,i)=>({x,row:i+2})).filter(o=>o.x[0]===r.id)[0];
  if(!o||o.x[4]==="Main Admin") throw new Error("User not found.");
  const allowed=RESP_ALLOWED;
  const selected=(r.responsibilities||[]).filter(x=>allowed.indexOf(x)>=0);
  SS().getSheetByName("USERS").getRange(o.row,12).setValue(selected.join(", "));
  return true;
}
function profile(r){
  const s=auth(r,STAFF),u=findUser(s.username);
  if(!u) throw new Error("Account not found.");
  if(r.profileUpdate){
    const name=clean_(r.name,100),username=clean_(r.username,80);
    if(!name||!username) throw new Error("Name and username are required.");
    const existing=findUser(username);
    if(existing&&existing.row!==u.row) throw new Error("This username is already taken.");
    if(r.password){
      if(!r.oldPassword) throw new Error("Enter your old password to change password.");
      if(String(r.password).length<6) throw new Error("Password must be at least 6 characters.");
      if(String(r.password)!==String(r.confirmPassword||r.password)) throw new Error("New password and confirmation do not match.");
      const stored=String(u.r[3]);
      let oldValid=false;
      if(stored.indexOf("$")<0) oldValid=stored===String(r.oldPassword);
      else oldValid=checkHash(String(r.oldPassword),stored);
      if(!oldValid) throw new Error("Old password is incorrect.");
    }
    const sh=SS().getSheetByName("USERS");
    sh.getRange(u.row,2).setValue(name);
    sh.getRange(u.row,3).setValue(username);
    if(r.password){
      if(String(r.password).length<6) throw new Error("Password must be at least 6 characters.");
      sh.getRange(u.row,4).setValue(makeHash(String(r.password)));
    }
    if(r.picture!==undefined){
      if(String(r.picture||"").length>45000) throw new Error("Profile picture is too large. Please choose a smaller image.");
      sh.getRange(u.row,10).setValue(String(r.picture||""));
      sh.getRange(u.row,11).setValue(new Date());
    }
    const cache=CacheService.getScriptCache();
    cache.put("t_"+r.token,JSON.stringify({username:username,role:s.role,name:name}),21600);
    return {name:name,username:username,role:s.role,picture:String(r.picture!==undefined?r.picture:u.r[9]||"")};
  }
  return {name:u.r[1],username:u.r[2],role:u.r[4],picture:String(u.r[9]||"")};
}
function certificateTemplate(r){
  if(r&&r.token) auth(r,STAFF);
  const sh=SS().getSheetByName("SETTINGS");
  if(!sh)return {template:"1"};
  const v=sh.getDataRange().getValues();const row=v.find(x=>String(x[0])==="CertificateTemplate");
  const n=Number(row&&row[1]||1);
  return {template:String(n>=1&&n<=10?n:1)};
}
function saveCertificateTemplate(r){
  auth(r,["Main Admin"]);
  const n=Number(r.template);
  if(n<1||n>10) throw new Error("Choose a valid certificate template.");
  const sh=SS().getSheetByName("SETTINGS"),v=sh.getDataRange().getValues();
  const idx=v.findIndex((x,i)=>i>0&&String(x[0])==="CertificateTemplate");
  if(idx<0) sh.appendRow(["CertificateTemplate",String(n)]);
  else sh.getRange(idx+1,1,1,2).setValues([["CertificateTemplate",String(n)]]);
  return {template:String(n)};
}
function approve(r){
  const s=auth(r,STAFF);
  if(s.role!=="Main Admin"&&!hasPermission_(s,"Manage Users")) throw new Error("You are not assigned to manage users.");
  const o=users_().map((x,i)=>({x,row:i+2})).filter(o=>o.x[0]===r.id)[0];
  if(!o||o.x[4]==="Main Admin") throw new Error("User not found.");
  if(o.x[5]!=="Pending") throw new Error("Only pending accounts can be approved.");
  SS().getSheetByName("USERS").getRange(o.row,6,1,4).setValues([["Approved",o.x[6],s.name,new Date()]]);
  return true;
}
function deleteUser(r){
  const s=auth(r,STAFF);
  if(s.role!=="Main Admin"&&!hasPermission_(s,"Manage Users")) throw new Error("You are not assigned to manage users.");
  const o=users_().map((x,i)=>({x,row:i+2})).filter(o=>o.x[0]===r.id)[0];
  if(!o) throw new Error("User not found.");
  if(o.x[4]==="Main Admin") throw new Error("The Main Admin account cannot be deleted.");
  SS().getSheetByName("USERS").deleteRow(o.row);return true;
}
function stats(r){
  const s=auth(r,STAFF),st=stuRows(),u=users_();
  const ids={};st.forEach(x=>ids[String(x[0]).toLowerCase()]=1);
  const o={students:Object.keys(ids).length,results:st.reduce((a,x)=>a+SHORT.filter((_,i)=>x[2+2*i]!=="").length,0)};
  if(s.role==="Main Admin"){o.admins=u.filter(x=>x[4]==="Admin").length;o.tutors=u.filter(x=>x[4]==="Tutor").length;o.pending=u.filter(x=>x[5]==="Pending").length;}
  return o;
}

/* ---------- students & grades ---------- */
function students(r){auth(r,STAFF);return stuRows().map(x=>obj(x,true));}
function studentResult(r){
  let id=String(r.id||"").trim().toUpperCase(),year=String(r.year||"").trim();
  if(!id) throw new Error("Enter your Student ID.");
  if(!/^CS\d+$/.test(id)) throw new Error("Student ID must start with CS and contain a number.");
  if(!year) throw new Error("Please select the year.");
  const yn=Number(year);
  if(yn<MIN_YEAR||yn>MAX_YEAR) throw new Error("Academic year must be between "+MIN_YEAR+" and "+MAX_YEAR+".");
  const mine=stuRows().filter(x=>same_(x[0],id));
  if(!mine.length) throw new Error("This Student ID Number does not exist in the system. Please check your ID Number and try again.");
  const row=mine.filter(x=>String(x[19])===year)[0];
  if(!row) throw new Error("No result has been published for this Student ID in "+year+". Please check the year and try again.");
  const o=obj(row,false);
  if(eligible_(o)){o.cert=years_().filter(y=>y.year===year)[0]||null;}   // certificate data is sent only when the student qualifies
  return o;
}
function saveGrade(r){
  const s=auth(r,STAFF);
  if(s.role!=="Main Admin"&&!hasPermission_(s,"Enter Grades")) throw new Error("You are not assigned to enter grades.");
  if(s.role!=="Main Admin"&&setting_("GradingOpen","Open")!=="Open") throw new Error("The grading portal is currently closed.");
  let id=String(r.id||"").trim().toUpperCase(),name=String(r.name||"").trim(),year=String(r.year||"").trim(),pi=FULL.indexOf(r.program);
  if(!id) throw new Error("Student ID is required.");
  if(!/^CS\d+$/.test(id)) throw new Error("Student ID must start with CS and contain a number, for example CS100.");
  if(!year||!years_().some(y=>y.year===year)) throw new Error("Please select a valid year.");
  const yn=Number(year);
  if(yn<MIN_YEAR||yn>MAX_YEAR) throw new Error("Academic year must be between "+MIN_YEAR+" and "+MAX_YEAR+".");
  if(pi<0) throw new Error("Please select a program.");
  const clear=r.score===""||r.score===null||r.score===undefined;
  if(!clear){
    const text=String(r.score).trim();
    if(!/^\d{1,3}$/.test(text)) throw new Error("Score must be a whole number between 0 and 100.");
    const n=Number(text);if(n<0||n>100) throw new Error("Score must be between 0 and 100.");
  }
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const sh=SS().getSheetByName("STUDENTS"),v=sh.getDataRange().getValues();
    const idx=v.findIndex((x,i)=>i>0&&same_(x[0],id)&&String(x[19])===year);
    let row;
    if(idx<0){
      if(!name) throw new Error("Student name is required for a new student.");
      if(clear) throw new Error("Please enter a score.");
      row=new Array(NCOL).fill("");row[0]=id;row[1]=name;row[19]=year;
    }else{
      row=v[idx];while(row.length<NCOL)row.push("");
      if(!r.overwrite&&!clear&&row[2+2*pi]!=="") return {duplicate:true};
      if(name) row[1]=name;
    }
    row[2+2*pi]=clear?"":Number(r.score);recompute(row);
    if(idx<0) sh.appendRow(row); else sh.getRange(idx+1,1,1,NCOL).setValues([row]);
    return {saved:true};
  }finally{lock.releaseLock();}
}
function deleteStudent(r){
  const s=auth(r,STAFF);
  if(s.role==="Tutor") throw new Error("Tutors cannot delete student records.");
  if(s.role!=="Main Admin"&&!hasPermission_(s,"Enter Grades")) throw new Error("You are not assigned to enter or delete grades.");
  if(s.role!=="Main Admin"&&setting_("GradingOpen","Open")!=="Open") throw new Error("The grading portal is currently closed.");
  const sh=SS().getSheetByName("STUDENTS"),v=sh.getDataRange().getValues();
  const idx=v.findIndex((x,i)=>i>0&&same_(x[0],r.id)&&String(x[19])===String(r.year));
  if(idx<0) throw new Error("Record not found.");
  sh.deleteRow(idx+1);return true;
}

function gradingStatus(r){
  auth(r,STAFF);
  return {open:setting_("GradingOpen","Open")==="Open"};
}
function setGradingStatus(r){
  auth(r,["Main Admin"]);
  setSetting_("GradingOpen",r.open?"Open":"Closed");
  return {open:r.open===true};
}
function reportData(r){
  auth(r,["Main Admin"]);
  const year=String(r.year||"");
  const rows=stuRows().filter(x=>!year||String(x[19])===year);
  const programs=FULL.map((name,i)=>{
    const scores=rows.map(x=>x[2+2*i]).filter(x=>x!==""&&x!==null&&x!==undefined);
    const pass=scores.filter(x=>Number(x)>=PASS_MARK).length;
    return {name:name,short:SHORT[i],total:scores.length,pass:pass,failed:scores.length-pass,percentage:scores.length?Math.round(pass/scores.length*100):0};
  });
  const all=rows.map(x=>obj(x,false));
  const completed=all.filter(o=>o.final!=="Incomplete");
  const eligible=all.filter(o=>eligible_(o));
  const top=completed.slice().sort((a,b)=>Number(b.final)-Number(a.final)||a.name.localeCompare(b.name)).slice(0,3).map((s,i)=>({rank:i+1,id:s.id,name:s.name,average:Number(s.final)}));
  return {year:year||"All Years",programs:programs,totalStudents:all.length,eligible:eligible.length,incomplete:all.length-eligible.length,top:top,overallPass:all.length?Math.round(eligible.length/all.length*100):0};
}
