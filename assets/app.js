"use strict";
{
const $=s=>document.querySelector(s);
const esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const WINES=[
 {id:"w1",name:"Ridgeback Cabernet",type:"red",varietal:"Cabernet Sauvignon",region:"Napa Valley, CA",vintage:2021,abv:14.5,score:8.4,cola:"24117001000231",colaOk:true,batch:"B-2408"},
 {id:"w2",name:"Lowfield Pinot Noir",type:"red",varietal:"Pinot Noir",region:"Willamette Valley, OR",vintage:2022,abv:13.2,score:7.9,cola:"24131001000418",colaOk:true,batch:"B-2411"},
 {id:"w3",name:"Glasshouse Riesling",type:"white",varietal:"Dry Riesling",region:"Finger Lakes, NY",vintage:2023,abv:11.8,score:7.6,cola:"24160001000552",colaOk:true,batch:"B-2415"},
 {id:"w4",name:"Coastline Chardonnay",type:"white",varietal:"Chardonnay",region:"Sonoma Coast, CA",vintage:2022,abv:13.6,score:8.1,cola:"24102001000127",colaOk:true,batch:"B-2403"},
 {id:"w5",name:"Paso Garnacha Rosé",type:"rose",varietal:"Grenache Rosé",region:"Paso Robles, CA",vintage:2024,abv:12.5,score:7.2,cola:"Pending review",colaOk:false,batch:"B-2420"},
 {id:"w6",name:"Basalt Brut",type:"spark",varietal:"Sparkling Blanc de Blancs",region:"Columbia Valley, WA",vintage:2020,abv:12,score:8.6,cola:"24088001000309",colaOk:true,batch:"B-2399"}];
const RULES={
 CA:{name:"California",winery:true,retail:true,cap:null,note:"Permit required"},
 NY:{name:"New York",winery:true,retail:false,cap:null,note:"Permit required"},
 TX:{name:"Texas",winery:true,retail:false,cap:null,note:"Permit required"},
 FL:{name:"Florida",winery:true,retail:false,cap:null,note:"Permit required"},
 AL:{name:"Alabama",winery:true,retail:false,cap:null,note:"Direct Wine Shipper License"},
 IN:{name:"Indiana",winery:true,retail:false,cap:24,note:"Not if winery uses wholesale"},
 MN:{name:"Minnesota",winery:true,retail:false,cap:2,note:"Tight annual cap"},
 DE:{name:"Delaware",winery:false,retail:false,cap:null,note:"DTC treated as blocked"},
 UT:{name:"Utah",winery:false,retail:false,cap:null,note:"DTC prohibited"}};
const PERMITS=[["Direct Shipper","CA","2027-06-30"],["Direct Shipper","NY","2027-02-28"],["Direct Shipper","TX","2026-12-31"],["Direct Shipper","FL","2027-09-30"],["Direct Wine Shipper License","AL","2026-11-30"],["Direct Shipper","MN","2027-04-30"]];
const permitFor=st=>PERMITS.find(p=>p[1]===st);
const today=(()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate())})();
const parseD=s=>{const[y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)};
const daysTo=s=>Math.round((parseD(s)-today)/864e5);

/* ---------- routing ---------- */
const VIEWS=["home","compliance","quality","batches","admin"];
function route(){const h=location.hash.slice(1);const v=VIEWS.includes(h)?h:"home";
 VIEWS.forEach(x=>$("#v-"+x).classList.toggle("on",x===v));
 document.querySelectorAll("#nav a").forEach(a=>a.setAttribute("aria-current",a.getAttribute("href")==="#"+v?"page":"false"));
 if(v==="admin")renderAdmin();}
window.addEventListener("hashchange",route);

/* ---------- order check ---------- */
let seller="winery";const orders=[];
function check(st,sel,w,nBottles,ytdCases){const r=RULES[st];const out=[];
 const allowed=sel==="winery"?r.winery:r.retail;
 out.push({s:"ok",t:"Buyer age verified (21+) by ID service"});
 out.push(w.colaOk?{s:"ok",t:`${w.name} has an approved federal label (COLA)`}:{s:"bad",t:`${w.name} has no approved COLA yet`});
 out.push({s:allowed?"ok":"bad",t:allowed?`${r.name} accepts ${sel} direct shipments`:`${r.name} does not allow ${sel} direct shipments`});
 if(allowed){const p=permitFor(st);const dl=p?daysTo(p[2]):-1;
  out.push(!p?{s:"bad",t:`No shipping permit on file for ${st}`}:dl<0?{s:"bad",t:`${st} permit expired ${-dl} days ago`}:dl<45?{s:"warn",t:`${st} permit valid, renews in ${dl} days`}:{s:"ok",t:`${st} permit valid until ${p[2]}`});
  if(r.cap){const after=ytdCases+nBottles/12;out.push(after>r.cap?{s:"bad",t:`Exceeds ${r.cap}-case annual cap (${after.toFixed(1)} cases after this order)`}:{s:"ok",t:`Within ${r.cap}-case annual cap (${after.toFixed(1)} after order)`});}
 }
 if(nBottles<1)out.push({s:"bad",t:"Order has no bottles"});
 out.push({s:"ok",t:"Carrier will require an adult signature"});
 return out;}
const ICON={ok:"✓",warn:"!",bad:"✕"};
function runCheck(){const st=$("#state").value,w=WINES.find(x=>x.id===$("#wine").value);
 const nb=Math.max(0,Math.floor(+$("#nb").value||0)),ytd=Math.max(0,+$("#ytd").value||0);
 const res=check(st,seller,w,nb,ytd);
 $("#verdict").innerHTML=res.map(x=>`<li class="${x.s}"><b>${ICON[x.s]}</b><span style="color:var(--ink)">${esc(x.t)}</span></li>`).join("");
 const blocked=res.some(x=>x.s==="bad");
 $("#msg").innerHTML=blocked?`<span class="bad">This shipment would be blocked.</span>`:"";
 return{blocked,st,nb};}
$("#state").innerHTML=Object.entries(RULES).map(([k,r])=>`<option value="${k}">${esc(r.name)} (${k})</option>`).join("");
$("#wine").innerHTML=WINES.map(w=>`<option value="${w.id}">${esc(w.name)}</option>`).join("");
$("#seller").addEventListener("click",e=>{const v=e.target.dataset.v;if(!v)return;seller=v;$("#seller").querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.v===v));runCheck();});
["#state","#ytd","#nb","#wine"].forEach(s=>$(s).addEventListener("input",runCheck));
$("#checkout").addEventListener("click",()=>{const r=runCheck();const id="CL-"+(10236+orders.length);
 orders.unshift({id,st:r.st,b:r.nb,ok:!r.blocked});
 $("#msg").innerHTML=r.blocked?`<span class="bad">Shipment ${id} blocked and logged for audit.</span>`:`<span class="ok">Shipment ${id} passed and logged. See it in Admin.</span>`;});
[["CL-10236","CA",6,true],["CL-10237","UT",2,false],["CL-10238","NY",3,true],["CL-10239","MN",36,false],["CL-10240","TX",4,true]].forEach(o=>orders.unshift({id:o[0],st:o[1],b:o[2],ok:o[3]}));

/* ---------- compliance view ---------- */
function renderCompliance(){
 $("#rules").innerHTML=Object.entries(RULES).map(([k,r])=>`<tr><td data-l="State">${esc(r.name)}</td><td data-l="Winery DTC" class="${r.winery?"ok":"bad"}">${r.winery?"Allowed":"Blocked"}</td><td data-l="Retailer DTC" class="${r.retail?"ok":"bad"}">${r.retail?"Allowed":"Blocked"}</td><td data-l="Annual cap" class="n">${r.cap?r.cap+" cases":"None"}</td><td data-l="Note">${esc(r.note)}</td></tr>`).join("");
 $("#permits").innerHTML=PERMITS.map(p=>{const d=daysTo(p[2]);const c=d<0?["bad","Expired"]:d<45?["warn","Renew soon"]:["ok","Active"];return `<tr><td data-l="Permit">${esc(p[0])}</td><td data-l="State">${p[1]}</td><td data-l="Expires" class="n">${p[2]}</td><td data-l="Status"><span class="pill ${c[0]}">${c[1]}</span></td></tr>`}).join("");
 $("#colas").innerHTML=WINES.map(w=>`<tr><td data-l="Wine">${esc(w.name)}</td><td data-l="COLA ID" style="font-variant-numeric:tabular-nums">${esc(w.cola)}</td><td data-l="Status"><span class="pill ${w.colaOk?"ok":"warn"}">${w.colaOk?"Approved":"Pending"}</span></td></tr>`).join("");
 const exp=PERMITS.filter(p=>daysTo(p[2])<45).length;
 $("#ckpi").innerHTML=[[Object.values(RULES).filter(r=>r.winery).length+" / "+Object.keys(RULES).length,"states open to winery DTC"],[PERMITS.length,"permits on file"],[exp,"permits expired or due in 45 days"],[WINES.filter(w=>!w.colaOk).length,"label awaiting COLA"]].map(k=>`<div class="kpi"><b>${k[0]}</b><span class="small">${k[1]}</span></div>`).join("");}

/* ---------- quality lab ---------- */
const FEATS=[
 {k:"alc",l:"Alcohol",u:"% vol",min:8,max:15,st:.1,base:10.4,w:.30,v:13.8},
 {k:"va",l:"Volatile acidity",u:"g/L",min:.1,max:1.6,st:.01,base:.53,w:-1.9,v:.36},
 {k:"cit",l:"Citric acid",u:"g/L",min:0,max:1,st:.01,base:.27,w:.4,v:.34},
 {k:"rs",l:"Residual sugar",u:"g/L",min:.5,max:15,st:.1,base:2.5,w:.01,v:2.1},
 {k:"chl",l:"Chlorides",u:"g/L",min:.01,max:.3,st:.001,base:.087,w:-3,v:.072},
 {k:"tso2",l:"Total SO₂",u:"mg/L",min:5,max:400,st:1,base:46,w:-.004,v:58},
 {k:"ph",l:"pH",u:"",min:2.8,max:4,st:.01,base:3.31,w:-.3,v:3.42},
 {k:"sul",l:"Sulphates",u:"g/L",min:.3,max:1.5,st:.01,base:.66,w:1.1,v:.95}];
let wtype="red";const vals={};FEATS.forEach(f=>vals[f.k]=f.v);
const dec=f=>f.st<.01?3:f.st<.1?2:f.st<1?1:0;
function renderSliders(){$("#sliders").innerHTML=FEATS.map(f=>`<div class="sl"><label for="f-${f.k}">${f.l}</label><output id="o-${f.k}">${vals[f.k].toFixed(dec(f))} ${f.u}</output><input type="range" id="f-${f.k}" min="${f.min}" max="${f.max}" step="${f.st}" value="${vals[f.k]}"></div>`).join("");}
function renderQuality(){
 const parts=FEATS.map(f=>({l:f.l,c:f.w*(vals[f.k]-f.base)}));
 const s=Math.max(0,Math.min(10,6.7+parts.reduce((a,p)=>a+p.c,0)));
 const a0=Math.PI,a=Math.PI*(1-s/10),R=110,cx=150,cy=150;
 const pt=t=>[cx+R*Math.cos(t),cy-R*Math.sin(t)];const[x1,y1]=pt(a0),[x2,y2]=pt(a);
 const col=s>=7?"var(--vine)":s>=5.5?"var(--amber)":"var(--red)";
 const grade=s>=8?"Reserve grade":s>=7?"Premium":s>=5.5?"Standard":"Below spec";
 $("#gauge").innerHTML=`<path d="M40 150A110 110 0 0 1 260 150" fill="none" stroke="var(--wine2)" stroke-width="22" stroke-linecap="round"/>
 <path d="M${x1} ${y1}A110 110 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${col}" stroke-width="22" stroke-linecap="round"/>
 <text x="150" y="128" text-anchor="middle" font-family="Cormorant Garamond,serif" font-weight="700" font-size="56" fill="var(--ink)">${s.toFixed(1)}</text>
 <text x="150" y="152" text-anchor="middle" font-family="Inter,sans-serif" font-size="14" fill="var(--mute)">${grade} · out of 10</text>`;
 const mx=Math.max(.4,...parts.map(p=>Math.abs(p.c)));
 $("#contrib").innerHTML=parts.map(p=>{const w=Math.abs(p.c)/mx*50;return `<div class="contrib"><span>${p.l}</span><span class="bar"><i style="${p.c>=0?`left:50%;width:${w}%;background:var(--vine)`:`right:50%;width:${w}%;background:var(--red)`}"></i></span><span class="score" style="text-align:right">${p.c>=0?"+":"−"}${Math.abs(p.c).toFixed(2)}</span></div>`}).join("");
 const vaLim=wtype==="red"?1.4:1.2;const fl=[
  vals.tso2>350?["bad",`Total SO₂ ${vals.tso2} mg/L is above the 350 mg/L federal limit`]:vals.tso2>250?["warn",`Total SO₂ ${vals.tso2} mg/L is near the 350 mg/L limit`]:["ok",`Total SO₂ within the 350 mg/L limit`],
  vals.va>vaLim?["bad",`Volatile acidity ${vals.va.toFixed(2)} g/L is above the ${vaLim} g/L limit for ${wtype} wine`]:["ok",`Volatile acidity within the ${vaLim} g/L limit for ${wtype} wine`],
  vals.alc<7?["warn","Below 7% ABV: falls outside COLA requirements"]:["ok",`${vals.alc.toFixed(1)}% ABV: label needs a COLA`],
  vals.ph>3.8?["warn","pH above 3.8: microbial stability risk, review before bottling"]:["ok","pH in stable range"]];
 $("#flags").innerHTML=fl.map(f=>`<li class="${f[0]}"><b>${ICON[f[0]]}</b> <span style="color:var(--ink)">${f[1]}</span></li>`).join("");}
$("#sliders").addEventListener("input",e=>{const k=e.target.id.slice(2);const f=FEATS.find(x=>x.k===k);if(!f)return;vals[k]=+e.target.value;$("#o-"+k).textContent=vals[k].toFixed(dec(f))+" "+f.u;renderQuality();});
$("#reset").addEventListener("click",()=>{FEATS.forEach(f=>vals[f.k]=f.v);renderSliders();renderQuality();});
$("#wtype").addEventListener("click",e=>{const v=e.target.dataset.v;if(!v)return;wtype=v;$("#wtype").querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.v===v));renderQuality();});

/* ---------- traceability ---------- */
const STAGES=w=>[
 ["2021-09-18","Harvest",`Hand-picked, Block 7 · ${w.region} · Brix 25.1`],
 ["2021-09-20","Crush & ferment","Stainless steel, 14 days at 27°C"],
 ["2021-10-15","Barrel ageing","French oak, 30% new · 22 months"],
 ["2023-08-02","Lab release",`Quality score ${w.score.toFixed(1)} · SO₂ and acidity checks passed`],
 ["2023-08-20","Label approved",`COLA ${w.cola}`],
 ["2023-09-05","Bottled","4,800 bottles · lot "+w.batch],
 ["2023-09-20","Released","Cleared for sale in permitted states"]];
$("#bsel").innerHTML=WINES.filter(w=>w.colaOk).map(w=>`<option value="${w.id}">${w.batch} · ${esc(w.name)}</option>`).join("");
function renderTrace(){const w=WINES.find(x=>x.id===$("#bsel").value);const off=w.vintage-2021;
 $("#timeline").innerHTML=STAGES(w).map((s,i)=>{const d=(+s[0].slice(0,4)+off)+s[0].slice(4);return `<li><span class="d">${d}</span><span class="dot"></span><div><h4>${s[1]}</h4><p>${esc(s[2])}</p></div></li>`}).join("");
 let seed=[...w.id].reduce((a,c)=>a+c.charCodeAt(0),7)*99991;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;let q="";
 const fin=(x,y)=>(x<7&&y<7)||(x>17&&y<7)||(x<7&&y>17);
 for(let y=0;y<25;y++)for(let x=0;x<25;x++){if(fin(x,y))continue;if(rnd()>.52)q+=`M${x} ${y}h1v1h-1z`;}
 const F=(x,y)=>`<rect x="${x+.5}" y="${y+.5}" width="6" height="6" fill="none" stroke="var(--ink)"/><rect x="${x+2}" y="${y+2}" width="3" height="3" fill="var(--ink)"/>`;
 $("#qr").innerHTML=`<rect width="25" height="25" fill="var(--bg)"/>${F(0,0)}${F(18,0)}${F(0,18)}<path d="${q}" fill="var(--ink)"/>`;
 $("#passport").innerHTML=[["Wine",w.name],["Varietal",w.varietal],["Vintage",w.vintage],["ABV",w.abv+"%"],["Quality",w.score.toFixed(1)+" / 10"]].map(r=>`<div class="row" style="border-bottom:1px solid var(--line);padding:4px 0"><span class="small">${r[0]}</span><strong>${esc(r[1])}</strong></div>`).join("");}
$("#bsel").addEventListener("change",renderTrace);

/* ---------- admin ---------- */
function renderAdmin(){const ok=orders.filter(o=>o.ok);
 $("#akpi").innerHTML=[[ok.length,"shipments passed"],[orders.length-ok.length,"shipments blocked by compliance"],[Object.keys(RULES).length,"states with rules on file"],[(WINES.reduce((a,w)=>a+w.score,0)/WINES.length).toFixed(1),"average catalogue quality score"]].map(k=>`<div class="kpi"><b>${k[0]}</b><span class="small">${k[1]}</span></div>`).join("");
 $("#orders").innerHTML=orders.map(o=>`<tr><td data-l="Shipment">${o.id}</td><td data-l="State">${o.st}</td><td data-l="Bottles" class="n">${o.b}</td><td data-l="Compliance"><span class="pill ${o.ok?"ok":"bad"}">${o.ok?"Passed":"Blocked"}</span></td></tr>`).join("");
 const by={};ok.forEach(o=>by[o.st]=(by[o.st]||0)+o.b);const arr=Object.entries(by).sort((a,b)=>b[1]-a[1]);const mx=Math.max(1,...arr.map(a=>a[1]));
 $("#bystate").innerHTML=arr.map(([s,n])=>`<div class="hb"><span>${s}</span><span class="bar"><i style="left:0;width:${n/mx*100}%;background:var(--wine)"></i></span><span class="score" style="text-align:right">${n}</span></div>`).join("");}

runCheck();renderCompliance();renderSliders();renderQuality();renderTrace();route();window.addEventListener("hashchange",()=>window.scrollTo(0,0));
}
