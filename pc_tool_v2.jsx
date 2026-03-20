import { useState, useCallback, useEffect, useRef, useMemo } from "react";

// ── Constants ─────────────────────────────────────────────────────────────────
const THEMES = [
  "Lax Lending Standards","Retail Investor Exposure","Redemption / Liquidity Risk",
  "Fraud / Collateral Abuse","Valuation Opacity","Regulatory Scrutiny",
  "AI / Software Sector Risk","Systemic / Contagion Risk","Bank Competition",
  "Fee Criticism","Default / Bankruptcy","Fund Structure Risk",
  "Earnings / Performance","Market Expansion","Executive Commentary",
];
const SENTIMENT = {
  1:{label:"Very Negative",  desc:"Strongly critical",               color:"#cc2200"},
  2:{label:"Negative",       desc:"Clearly skeptical or damaging",   color:"#e03a00"},
  3:{label:"Somewhat Neg",   desc:"Cautionary or mildly critical",   color:"#e8500a"},
  4:{label:"Neutral",        desc:"Balanced or purely factual",      color:"#b08000"},
  5:{label:"Somewhat Pos",   desc:"Constructive or mildly favorable",color:"#2a8a3e"},
  6:{label:"Positive",       desc:"Favorable coverage",              color:"#1a7a4a"},
  7:{label:"Very Positive",  desc:"Strongly supportive or promotional",color:"#0d6b3d"},
};
const REPORTER_STATUS = ["No Action","Watching","Pending Outreach","Engaged","Do Not Contact"];
const STATUS_COLORS = {"No Action":"#6b7f94","Watching":"#b08000","Pending Outreach":"#0057b8","Engaged":"#1a7a4a","Do Not Contact":"#cc2200"};
const C = {navy:"#002855",navyMid:"#003087",navyLt:"#ccd9ea",blue:"#0057b8",blueLt:"#0096d6",white:"#ffffff",offWhite:"#f0f5fb",muted:"#4a6080",orange:"#e8500a",border:"#b8cce0",green:"#1a7a4a",red:"#cc2200",text:"#1a2e45"};
const STORAGE_KEY = "pc_media_v5";
const ALIAS_KEY   = "pc_media_aliases_v1";
const STATUS_KEY  = "pc_reporter_status_v1";
const DELIM_RE    = /\n\s*\*{3,}\s*\n/;
const LS = {fontSize:9,letterSpacing:2,color:C.muted,textTransform:"uppercase",marginBottom:3,fontFamily:"Calibri,Arial,sans-serif"};
const CARD = {background:C.white,border:"1px solid "+C.border,borderRadius:3,overflow:"hidden"};
const STANCE_COL = {positive:C.green,bullish:C.green,negative:C.red,bearish:C.red,neutral:C.muted,cautious:C.orange};
const STANCE_BG  = {positive:"#f0faf4",bullish:"#f0faf4",negative:"#fff0ee",bearish:"#fff0ee",neutral:"#f8f9fb",cautious:"#fff8f0"};
const P_COL = {Critical:"#7b0000",High:C.red,Monitor:C.orange,Neutral:C.muted,Cultivate:C.green};
const P_BG  = {Critical:"#fff0ee",High:"#fff3f0",Monitor:"#fff8f0",Neutral:"#f8f9fb",Cultivate:"#f0faf4"};
const ENGAGE_CAPS = {Critical:5,High:5,Monitor:999,Neutral:999,Cultivate:999};
const ENGAGE_ORDER = ["Critical","High","Monitor","Cultivate","Neutral"];

const SYS = [
  "You are a financial media analyst specializing in private credit coverage.",
  "Analyze the provided article and return ONLY a JSON object:",
  "{",
  '  "reporter": "Semicolon-separated author names, or Unknown",',
  '  "outlet": "Publication name, or Unknown",',
  '  "headline": "Article headline or first sentence",',
  '  "pub_date": "YYYY-MM-DD if found, or null",',
  '  "url": "Article URL if present in the text, or null",',
  '  "sentiment": 4,',
  '  "firm_sentiments": { "Firm Name": 4 },',
  '  "sentiment_rationale": "One sentence explaining the score",',
  '  "firms_mentioned": ["firm names"],',
  '  "themes": ["only from: Lax Lending Standards, Retail Investor Exposure, Redemption / Liquidity Risk, Fraud / Collateral Abuse, Valuation Opacity, Regulatory Scrutiny, AI / Software Sector Risk, Systemic / Contagion Risk, Bank Competition, Fee Criticism, Default / Bankruptcy, Fund Structure Risk, Earnings / Performance, Market Expansion, Executive Commentary"],',
  '  "institutional_investors": "Commentary on pension funds, endowments, insurers, sovereign wealth, asset managers. None mentioned if absent.",',
  '  "institutional_investor_quotes": [{ "source": "Person name and institution", "quote": "Paraphrased or direct quote", "stance": "bullish|bearish|neutral|cautious" }],',
  '  "external_quotes": [{ "source": "Person name and affiliation", "role": "regulator|academic|politician|rating_agency|trade_group|journalist|other", "quote": "Direct or paraphrased quote", "stance": "positive|neutral|negative" }],',
  '  "industry_quotes": [{ "source": "Person name and firm", "role": "executive|fund_manager|lender|advisor|other", "quote": "Direct or paraphrased quote", "stance": "positive|neutral|negative" }],',
  '  "key_takeaway": "One sentence summary"',
  "}",
  "sentiment and firm_sentiments: integers 1-7.",
  "firm_sentiments must include every firm in firms_mentioned.",
  "institutional_investor_quotes: named people at pension/endowment/insurer/SWF/asset manager. Empty array if none.",
  "external_quotes: non-private-credit-industry voices — regulators, academics, politicians, rating agencies, trade groups, journalists as commentators. DO NOT include people who work at private credit firms. Empty array if none.",
  "industry_quotes: named executives or professionals at private credit firms, direct lenders, BDCs, or credit-focused asset managers commenting on the industry. Empty array if none.",
  "Return ONLY valid JSON. No markdown, no preamble.",
].join("\n");

// ── Utilities ─────────────────────────────────────────────────────────────────
const sentColor = v => v<=2?"#cc2200":v<=3?"#e8500a":v<=4?"#b08000":v<=5?"#2a8a3e":v<=6?"#1a7a4a":"#0d6b3d";
const normName = s => s.trim().toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
const splitReporters = r => (r||"Unknown").split(/;|,| and /i).map(normName).filter(Boolean);
const normStr = s => (s||"").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,60);
const isDupe = (p,existing) => existing.some(r=>normStr(r.headline)===normStr(p.headline)&&normStr(r.reporter)===normStr(p.reporter)&&normStr(r.headline).length>10);
const srt = (arr,key,field="avg") => {const[f,d]=key.split("_");return[...arr].sort((a,b)=>{const va=f==="count"?a.count:parseFloat(a[field]||0);const vb=f==="count"?b.count:parseFloat(b[field]||0);return d==="asc"?va-vb:vb-va;});};

const normalize = arr => arr.map(r=>({
  ...r,
  themes: Array.isArray(r.themes)?r.themes:[],
  firms_mentioned: Array.isArray(r.firms_mentioned)?r.firms_mentioned:[],
  firm_sentiments: (r.firm_sentiments&&typeof r.firm_sentiments==="object"&&!Array.isArray(r.firm_sentiments))?r.firm_sentiments:{},
  institutional_investor_quotes: Array.isArray(r.institutional_investor_quotes)?r.institutional_investor_quotes:[],
  external_quotes: Array.isArray(r.external_quotes)?r.external_quotes:[],
  industry_quotes: Array.isArray(r.industry_quotes)?r.industry_quotes:[],
  sentiment: (typeof r.sentiment==="number"&&r.sentiment>=1&&r.sentiment<=7)?r.sentiment:4,
  pub_date: r.pub_date||null, url: r.url||null, factiva_id: r.factiva_id||null,
}));

const parseArticle = (raw, originalText) => {
  const p = JSON.parse(raw.replace(/```json|```/g,"").trim());
  if(p.reporter&&p.reporter!=="Unknown") p.reporter=p.reporter.split(";").map(normName).join("; ");
  const docMatch = originalText?originalText.match(/\bDocument\s+([A-Z0-9]{10,})/i):null;
  const urlMatch = !p.url&&originalText?originalText.match(/https?:\/\/[^\s\n"'<>]+/i):null;
  return {
    id:Date.now()+Math.random(),...p,
    themes:Array.isArray(p.themes)?p.themes:[],
    firms_mentioned:Array.isArray(p.firms_mentioned)?p.firms_mentioned:[],
    firm_sentiments:p.firm_sentiments||{},
    institutional_investor_quotes:Array.isArray(p.institutional_investor_quotes)?p.institutional_investor_quotes:[],
    external_quotes:Array.isArray(p.external_quotes)?p.external_quotes:[],
    pub_date:p.pub_date||null,
    url:p.url||(urlMatch?urlMatch[0]:null)||null,
    factiva_id:docMatch?docMatch[1]:null,
  };
};

const splitArticles = text => {
  const explicit=text.split(DELIM_RE).map(s=>s.trim()).filter(s=>s.length>50);
  if(explicit.length>1) return explicit;
  const DOC="\nDocument ";
  const chunks=[];let pos=0,nxt=text.indexOf(DOC,pos);
  while(nxt!==-1){const le=text.indexOf("\n",nxt+DOC.length);const end=le===-1?text.length:le+1;const chunk=text.slice(pos,end).trim();if(chunk.length>50)chunks.push(chunk);pos=end;while(pos<text.length&&text[pos]==="\n")pos++;nxt=text.indexOf(DOC,pos);}
  const tail=text.slice(pos).trim();if(tail.length>50)chunks.push(tail);
  if(chunks.length>1) return chunks;
  const byBlank=text.split(/\n{3,}/).map(s=>s.trim()).filter(s=>s.length>50);
  return byBlank.length>1?byBlank:[text.trim()];
};

const callAPI = async text => {
  const res=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:1500,system:SYS,messages:[{role:"user",content:text.trim()}]})});
  const d=await res.json();if(d.error)throw new Error(d.error.message);return d.content?.[0]?.text||"";
};

const loadXLSX = () => new Promise((resolve,reject)=>{
  if(window.XLSX)return resolve(window.XLSX);
  const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
  s.onload=()=>resolve(window.XLSX);s.onerror=reject;document.head.appendChild(s);
});

// ── Module-level components ───────────────────────────────────────────────────
function Bar({avg}) {
  const v=parseFloat(avg),p=((v-1)/6)*100,cl=sentColor(v);
  return <div style={{display:"flex",alignItems:"center",gap:6}}>
    <div style={{flex:1,height:5,background:C.navyLt,borderRadius:2,overflow:"hidden"}}>
      <div style={{width:p+"%",height:"100%",background:cl,borderRadius:2}}/>
    </div>
    <span style={{fontSize:10,fontWeight:700,color:cl,minWidth:24,textAlign:"right"}}>{v.toFixed(1)}</span>
  </div>;
}

function SentBadge({val,size}) {
  const s=SENTIMENT[val]||{};const sz=size||24;
  return <div style={{width:sz,height:sz,background:(s.color||"#ccc")+"18",border:"2px solid "+(s.color||"#ccc"),display:"flex",alignItems:"center",justifyContent:"center",fontSize:sz*0.5,fontWeight:700,color:s.color||C.muted,borderRadius:2,flexShrink:0}}>{val}</div>;
}

function Sel({value,options,onChange,width}) {
  return <select value={value} onChange={e=>onChange(e.target.value)} style={{background:C.white,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"4px 6px",fontFamily:"Calibri,Arial,sans-serif",borderRadius:2,outline:"none",width:width||"auto"}}>
    {options.map(o=><option key={o} value={o}>{o}</option>)}
  </select>;
}

function Sb({label,active,onClick,color}) {
  const bg=active?(color||C.blue):C.white;
  return <button onClick={onClick} style={{padding:"3px 9px",background:bg,border:"1px solid "+(active?(color||C.blue):C.border),color:active?C.white:C.muted,fontSize:9,cursor:"pointer",fontFamily:"Calibri,Arial,sans-serif",borderRadius:2,fontWeight:active?600:400}}>{label}</button>;
}

function Si({s}) {
  if(s==="done") return <span style={{color:C.green,fontSize:10}}>✓</span>;
  if(s==="duplicate") return <span style={{color:C.muted,fontSize:10}}>⊘</span>;
  if(s==="error") return <span style={{color:C.red,fontSize:10}}>✕</span>;
  if(s==="processing") return <span style={{color:C.orange,fontSize:10}}>⟳</span>;
  return <span style={{color:C.muted,fontSize:10}}>·</span>;
}

function TBreak({themes,total}) {
  const s=Object.entries(themes).sort((a,b)=>b[1]-a[1]).slice(0,6);
  if(!s.length) return <span style={{fontSize:10,color:C.muted}}>None</span>;
  return <div style={{display:"flex",flexDirection:"column",gap:3}}>
    {s.map(([t,c])=><div key={t} style={{display:"flex",alignItems:"center",gap:6}}>
      <div style={{width:115,fontSize:9,color:C.muted,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",flexShrink:0}}>{t}</div>
      <div style={{flex:1,height:4,background:C.navyLt,borderRadius:2,overflow:"hidden"}}>
        <div style={{width:((c/total)*100)+"%",height:"100%",background:C.orange+"bb",borderRadius:2}}/>
      </div>
      <span style={{fontSize:9,color:C.orange,minWidth:14,textAlign:"right"}}>{c}</span>
    </div>)}
  </div>;
}

function ArtList({articles,outletAlias}) {
  return <div style={{display:"flex",flexDirection:"column",gap:4}}>
    {articles.map(a=>{
      const sc=SENTIMENT[a.sentiment]||{};
      const outlet=outletAlias?outletAlias(a.outlet||""):a.outlet||"";
      return <div key={a.id} style={{display:"flex",alignItems:"flex-start",gap:7,padding:"5px 8px",background:C.white,border:"1px solid "+C.border,borderRadius:2}}>
        <div style={{width:20,height:20,background:(sc.color||"#ccc")+"18",border:"1.5px solid "+(sc.color||"#ccc"),display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700,color:sc.color||C.muted,borderRadius:2,flexShrink:0,marginTop:1}}>{a.sentiment}</div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontSize:10,fontWeight:600,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.headline||"No headline"}</div>
          <div style={{fontSize:9,color:C.muted,marginTop:1}}>
            <span style={{color:C.blue}}>{outlet}</span>
            {a.pub_date?" · "+a.pub_date:""}
            {a.url&&<a href={a.url} target="_blank" rel="noreferrer" style={{color:C.blue,marginLeft:5,fontSize:8}}>↗</a>}
          </div>
        </div>
      </div>;
    })}
  </div>;
}

function TrendChart({trend}) {
  if(!trend||!trend.length) return <div style={{textAlign:"center",padding:"20px",color:C.navyLt,fontSize:10,letterSpacing:2,textTransform:"uppercase"}}>No dated articles yet</div>;
  const maxC=Math.max(...trend.map(t=>t.count),1);
  const W=500,H=100,pad=10;
  const span=Math.max(trend.length-1,1);
  const bw=Math.max(8,(W-pad*2)/Math.max(trend.length,1)-2);
  const xOf=i=>trend.length===1?(W/2):(pad+(i/span)*(W-pad*2));
  return <svg width="100%" viewBox={"0 0 "+W+" "+H} style={{display:"block"}}>
    {[1,4,7].map(v=>{const y=H-pad-((v-1)/6)*(H-pad*2);return <line key={v} x1={pad} x2={W-pad} y1={y} y2={y} stroke={C.navyLt} strokeWidth={0.5}/>;})}
    {trend.map((t,i)=>{
      const x=xOf(i);
      const bh=Math.max(2,(t.count/maxC)*(H-pad*2-10));
      const by=H-pad-bh;
      const col=sentColor(t.avg);
      const ly=H-pad-((t.avg-1)/6)*(H-pad*2);
      return <g key={t.month}>
        <rect x={x-bw/2} y={by} width={bw} height={bh} fill={col+"33"} rx={1}/>
        <circle cx={x} cy={ly} r={3} fill={col}/>
        <text x={x} y={H-1} textAnchor="middle" fontSize={6} fill={C.muted}>{t.month.slice(5)}</text>
      </g>;
    })}
    {trend.length>1&&<polyline points={trend.map((t,i)=>{const x=xOf(i);const y=H-pad-((t.avg-1)/6)*(H-pad*2);return x+","+y;}).join(" ")} fill="none" stroke={C.blue} strokeWidth={1.5} strokeDasharray="2 2"/>}
  </svg>;
}

function SH({title,sorts,sortState,setSortState}) {
  return <div style={{padding:"7px 10px",borderBottom:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:5,background:C.navy,borderRadius:"3px 3px 0 0"}}>
    <div style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>{title}</div>
    <div style={{display:"flex",gap:3}}>{sorts.map(([l,k])=><Sb key={k} label={l} active={sortState===k} onClick={()=>setSortState(k)}/>)}</div>
  </div>;
}

function MinFilter({minMentions,setMinMentions}) {
  return <div style={{display:"flex",alignItems:"center",gap:5,padding:"5px 10px",background:C.offWhite,borderBottom:"1px solid "+C.border}}>
    <span style={{fontSize:9,color:C.muted,letterSpacing:1,textTransform:"uppercase"}}>Min mentions:</span>
    {[1,2,3,5,10].map(n=><button key={n} onClick={()=>setMinMentions(n)} style={{padding:"2px 7px",background:minMentions===n?C.navyMid:C.white,border:"1px solid "+(minMentions===n?C.navyMid:C.border),color:minMentions===n?C.white:C.muted,fontSize:9,cursor:"pointer",borderRadius:2,fontFamily:"Calibri,Arial,sans-serif"}}>{n}+</button>)}
  </div>;
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const [results,setResults]         = useState([]);
  const [aliases,setAliases]         = useState({firms:{},outlets:{}});
  const [reporterStatus,setReporterStatus] = useState({});
  const [tab,setTab]                 = useState("articles");
  const [status,setStatus]           = useState("");
  const [confirmClear,setConfirmClear] = useState(false);
  const [showBackup,setShowBackup]   = useState(false);
  const [text,setText]               = useState("");
  const [bulk,setBulk]               = useState(false);
  const [queue,setQueue]             = useState([]);
  const [running,setRunning]         = useState(false);
  const [editing,setEditing]         = useState(null);
  const [expCard,setExpCard]         = useState(null);
  const cancelRef = useRef(false);

  const [artFilters,setArtFilters] = useState({search:"",reporter:"All",outlet:"All",theme:"All",firm:"All",sentMin:1,sentMax:7,dateFrom:"",dateTo:""});
  const [aView,setAView]           = useState("dashboard");
  const [rSort,setRSort]           = useState("avg_asc");
  const [oSort,setOSort]           = useState("avg_asc");
  const [fSort,setFSort]           = useState("avg_asc");
  const [tSort,setTSort]           = useState("avg_asc");
  const [minMentions,setMinMentions] = useState(1);
  const [expReporter,setExpReporter] = useState(null);
  const [expOutlet,setExpOutlet]   = useState(null);
  const [expEngageArts,setExpEngageArts] = useState({});
  const [qFilter,setQFilter]       = useState("");
  const [qStance,setQStance]       = useState("All");
  const [qSort,setQSort]           = useState("date_desc");
  const [qType,setQType]           = useState("All");
  const [aliasInput,setAliasInput] = useState({type:"firms",from:"",to:""});
  const [dismissedSuggestions,setDismissedSuggestions] = useState({});
  const [dashFilter,setDashFilter] = useState({reporter:"All",outlet:"All",firm:"All",theme:"All",dateFrom:"",dateTo:""});

  // ── Storage ────────────────────────────────────────────────────────────────
  useEffect(()=>{
    (async()=>{
      try{const r=await window.storage.get(STORAGE_KEY);if(r?.value){const p=JSON.parse(r.value);if(Array.isArray(p)&&p.length){const n=normalize(p);setResults(n);setStatus("Loaded "+n.length+" articles");setTimeout(()=>setStatus(""),3000);}}}catch(e){}
      try{const a=await window.storage.get(ALIAS_KEY);if(a?.value)setAliases(JSON.parse(a.value));}catch(e){}
      try{const s=await window.storage.get(STATUS_KEY);if(s?.value)setReporterStatus(JSON.parse(s.value));}catch(e){}
    })();
  },[]);

  const save = useCallback(async data=>{
    try{await window.storage.set(STORAGE_KEY,JSON.stringify(data));setStatus(data.length+" saved");setTimeout(()=>setStatus(""),2000);}
    catch(e){setStatus("Save failed");}
  },[]);
  const saveAliases = useCallback(async data=>{try{await window.storage.set(ALIAS_KEY,JSON.stringify(data));}catch(e){}},[]); 
  const saveStatus  = useCallback(async data=>{try{await window.storage.set(STATUS_KEY,JSON.stringify(data));}catch(e){}},[]); 
  const upd = useCallback(fn=>{setResults(prev=>{const next=typeof fn==="function"?fn(prev):fn;save(next);return next;});},[save]);

  const applyFirmAlias   = useCallback(f=>(aliases.firms||{})[f]||f,[aliases]);
  const applyOutletAlias = useCallback(o=>(aliases.outlets||{})[o]||o,[aliases]);

  // ── Analytics ──────────────────────────────────────────────────────────────
  const repStats = useMemo(()=>{
    const m={};
    results.forEach(r=>{splitReporters(r.reporter).forEach(n=>{
      if(!m[n])m[n]={count:0,total:0,themes:{},articles:[]};
      m[n].count++;m[n].total+=(r.sentiment||4);
      (r.themes||[]).forEach(t=>{m[n].themes[t]=(m[n].themes[t]||0)+1;});
      m[n].articles.push(r);
    });});
    return Object.entries(m).map(([name,d])=>({name,count:d.count,avg:(d.total/d.count).toFixed(2),themes:d.themes,articles:d.articles.sort((a,b)=>(b.pub_date||"").localeCompare(a.pub_date||""))}));
  },[results]);

  const outStats = useMemo(()=>{
    const m={};
    results.forEach(r=>{
      const o=applyOutletAlias(r.outlet||"Unknown");
      if(!m[o])m[o]={count:0,total:0,themes:{},reps:new Set()};
      m[o].count++;m[o].total+=(r.sentiment||4);
      (r.themes||[]).forEach(t=>{m[o].themes[t]=(m[o].themes[t]||0)+1;});
      splitReporters(r.reporter).forEach(n=>m[o].reps.add(n));
    });
    return Object.entries(m).map(([name,d])=>({name,count:d.count,avg:(d.total/d.count).toFixed(2),themes:d.themes,repCount:d.reps.size}));
  },[results,applyOutletAlias]);

  const firmStats = useMemo(()=>{
    const m={};
    results.forEach(r=>{(r.firms_mentioned||[]).forEach(f=>{
      const fn=applyFirmAlias(f);
      if(!m[fn])m[fn]={count:0,total:0,ft:0,fc:0};
      m[fn].count++;m[fn].total+=(r.sentiment||4);
      const fs=r.firm_sentiments?.[f];if(fs){m[fn].ft+=fs;m[fn].fc++;}
    });});
    return Object.entries(m).map(([name,d])=>({name,count:d.count,avgO:(d.total/d.count).toFixed(2),avgF:d.fc?(d.ft/d.fc).toFixed(2):null}));
  },[results,applyFirmAlias]);

  const themStats = useMemo(()=>{
    const m={};
    results.forEach(r=>{(r.themes||[]).forEach(t=>{if(!m[t])m[t]={count:0,total:0};m[t].count++;m[t].total+=(r.sentiment||4);});});
    return Object.entries(m).map(([name,d])=>({name,count:d.count,avg:(d.total/d.count).toFixed(2)}));
  },[results]);

  const engageList = useMemo(()=>{
    return repStats.map(rep=>{
      const avg=parseFloat(rep.avg);
      const arts=rep.articles;
      const outlets=[...new Set(arts.map(r=>applyOutletAlias(r.outlet||"Unknown")))];
      const recent=arts.filter(r=>r.pub_date).sort((a,b)=>b.pub_date.localeCompare(a.pub_date)).slice(0,3);
      const recentAvg=recent.length?recent.reduce((s,r)=>s+(r.sentiment||4),0)/recent.length:avg;
      const trend=recentAvg-avg;
      const topThemes=Object.entries(rep.themes).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([t])=>t);
      const score=(8-avg)*2+rep.count*0.5+(trend<0?Math.abs(trend)*2:0);
      const priority=avg<=2||score>=14?"Critical":avg<=3||score>=11?"High":(avg<=4&&rep.count>=3)||score>=8?"Monitor":avg>=5.5&&rep.count>=2?"Cultivate":"Neutral";
      const rationale=priority==="Critical"?"Strongly negative — immediate proactive outreach needed":priority==="High"?"Consistently negative — proactive outreach warranted":priority==="Monitor"?trend<-0.5?"Sentiment declining — watch closely":"High volume mixed-to-neutral — relationship investment opportunity":priority==="Cultivate"?"Favorable — reinforce and deepen relationship":"Low volume or neutral — track and identify inroads";
      const rp=arts.filter(a=>splitReporters(a.reporter||"")[0]===rep.name).sort((a,b)=>(b.headline||"").length-(a.headline||"").length).slice(0,3);
      const repPieces=rp.length>=3?rp:[...rp,...arts.filter(a=>!rp.includes(a)).sort((a,b)=>(b.pub_date||"").localeCompare(a.pub_date||""))].slice(0,3);
      return{name:rep.name,avg,count:rep.count,outlets,trend,recentAvg,topThemes,score,priority,rationale,articles:arts,repPieces};
    }).sort((a,b)=>b.score-a.score);
  },[repStats,applyOutletAlias]);

  const allReporters = useMemo(()=>["All",...Array.from(new Set(results.flatMap(r=>splitReporters(r.reporter)))).sort()],[results]);
  const allOutlets   = useMemo(()=>["All",...Array.from(new Set(results.map(r=>applyOutletAlias(r.outlet||"Unknown")))).sort()],[results,applyOutletAlias]);
  const allFirms     = useMemo(()=>["All",...Array.from(new Set(results.flatMap(r=>(r.firms_mentioned||[]).map(f=>applyFirmAlias(f))))).sort()],[results,applyFirmAlias]);
  const allThemes    = useMemo(()=>["All",...THEMES],[]);

  const filteredArticles = useMemo(()=>results.filter(r=>{
    const f=artFilters;
    if(f.search&&!((r.headline||"").toLowerCase().includes(f.search.toLowerCase())||(r.reporter||"").toLowerCase().includes(f.search.toLowerCase())||(r.key_takeaway||"").toLowerCase().includes(f.search.toLowerCase()))) return false;
    if(f.reporter!=="All"&&!splitReporters(r.reporter).includes(f.reporter)) return false;
    if(f.outlet!=="All"&&applyOutletAlias(r.outlet||"Unknown")!==f.outlet) return false;
    if(f.theme!=="All"&&!(r.themes||[]).includes(f.theme)) return false;
    if(f.firm!=="All"&&!(r.firms_mentioned||[]).map(f2=>applyFirmAlias(f2)).includes(f.firm)) return false;
    if((r.sentiment||4)<f.sentMin||(r.sentiment||4)>f.sentMax) return false;
    if(f.dateFrom&&r.pub_date&&r.pub_date<f.dateFrom) return false;
    if(f.dateTo&&r.pub_date&&r.pub_date>f.dateTo) return false;
    return true;
  }),[results,artFilters,applyOutletAlias,applyFirmAlias]);

  const dashData = useMemo(()=>{
    const df=dashFilter;
    const filtered=results.filter(r=>{
      if(df.reporter!=="All"&&!splitReporters(r.reporter).includes(df.reporter)) return false;
      if(df.outlet!=="All"&&applyOutletAlias(r.outlet||"Unknown")!==df.outlet) return false;
      if(df.firm!=="All"&&!(r.firms_mentioned||[]).map(f=>applyFirmAlias(f)).includes(df.firm)) return false;
      if(df.theme!=="All"&&!(r.themes||[]).includes(df.theme)) return false;
      if(df.dateFrom&&r.pub_date&&r.pub_date<df.dateFrom) return false;
      if(df.dateTo&&r.pub_date&&r.pub_date>df.dateTo) return false;
      return true;
    });
    const byMonth={};
    filtered.forEach(r=>{if(!r.pub_date)return;const mo=r.pub_date.slice(0,7);if(!byMonth[mo])byMonth[mo]={count:0,total:0};byMonth[mo].count++;byMonth[mo].total+=(r.sentiment||4);});
    const months=Object.keys(byMonth).sort();
    const trend=months.map(m=>({month:m,count:byMonth[m].count,avg:byMonth[m].total/byMonth[m].count}));
    const totalSent=filtered.reduce((s,r)=>s+(r.sentiment||4),0);
    const avgSent=filtered.length?totalSent/filtered.length:0;
    const repCounts={};filtered.forEach(r=>splitReporters(r.reporter).forEach(n=>{repCounts[n]=(repCounts[n]||0)+1;}));
    const topRep=Object.entries(repCounts).sort((a,b)=>b[1]-a[1])[0]||null;
    const themCounts={};filtered.forEach(r=>(r.themes||[]).forEach(t=>{themCounts[t]=(themCounts[t]||0)+1;}));
    const topTheme=Object.entries(themCounts).sort((a,b)=>b[1]-a[1])[0]||null;
    const negCount=filtered.filter(r=>(r.sentiment||4)<=3).length;
    return{filtered,trend,avgSent,topRep,topTheme,negCount,total:filtered.length};
  },[results,dashFilter,applyOutletAlias,applyFirmAlias]);

  const allQuotes = useMemo(()=>{
    const qs=[];
    results.forEach(r=>{
      (r.institutional_investor_quotes||[]).forEach(q=>{
        qs.push({...q,type:"institutional",effectiveType:"institutional",article:r,stanceNorm:q.stance==="bullish"?"positive":q.stance==="bearish"?"negative":q.stance==="cautious"?"negative":"neutral"});
      });
      (r.external_quotes||[]).forEach(q=>{
        const role=q.role||"other";
        const effectiveType=role==="regulator"?"regulator":role==="rating_agency"?"analyst":"external";
        qs.push({...q,type:"external",effectiveType,article:r,stanceNorm:q.stance||"neutral"});
      });
      (r.industry_quotes||[]).forEach(q=>{
        qs.push({...q,type:"industry",effectiveType:"industry",article:r,stanceNorm:q.stance||"neutral"});
      });
    });
    return qs;
  },[results]);

  const speakerStats = useMemo(()=>{
    const m={};
    allQuotes.forEach(q=>{
      const k=(q.source||"Unknown").trim();
      if(!m[k])m[k]={source:k,type:q.type,effectiveType:q.effectiveType,role:q.role||"",count:0,positive:0,neutral:0,negative:0};
      m[k].count++;m[k][q.stanceNorm]=(m[k][q.stanceNorm]||0)+1;
    });
    return Object.values(m).sort((a,b)=>b.count-a.count);
  },[allQuotes]);

  // ── Alias auto-suggestions (fuzzy prefix matching) ────────────────────────
  const aliasSuggestions = useMemo(()=>{
    const suggest=(names,existingAliases)=>{
      const raw=[...new Set(names.map(n=>n.trim()).filter(Boolean))];
      // normalize for comparison: lowercase, strip punctuation/legal suffixes
      const strip=s=>s.toLowerCase().replace(/\b(inc|llc|lp|ltd|corp|group|capital|management|credit|partners|advisors|fund|co|plc|the)\b/g,"").replace(/[^a-z0-9\s]/g,"").replace(/\s+/g," ").trim();
      const pairs=[];
      for(let i=0;i<raw.length;i++){
        for(let j=i+1;j<raw.length;j++){
          const a=raw[i],b=raw[j];
          // skip if already aliased to same canonical
          if((existingAliases[a]||a)===(existingAliases[b]||b)) continue;
          const sa=strip(a),sb=strip(b);
          if(!sa||!sb) continue;
          // one is prefix of the other (min 4 chars overlap)
          const shorter=sa.length<sb.length?sa:sb;
          const longer=sa.length<sb.length?sb:sa;
          const rawShorter=sa.length<sb.length?a:b;
          const rawLonger=sa.length<sb.length?b:a;
          if(shorter.length>=4&&longer.startsWith(shorter)){
            pairs.push({variant:rawShorter,canonical:rawLonger,confidence:"high"});
          } else {
            // levenshtein distance <= 2 for short strings
            const maxLen=Math.max(sa.length,sb.length);
            if(maxLen<=6) continue;
            let dp=Array.from({length:sa.length+1},(_,i)=>i);
            for(let r=1;r<=sb.length;r++){
              const prev=[...dp];dp[0]=r;
              for(let c=1;c<=sa.length;c++) dp[c]=sb[r-1]===sa[c-1]?prev[c-1]:1+Math.min(prev[c],dp[c-1],prev[c-1]);
            }
            if(dp[sa.length]<=2&&shorter.length>=5) pairs.push({variant:rawShorter,canonical:rawLonger,confidence:"medium"});
          }
        }
      }
      // dedupe: keep highest confidence per variant
      const seen={};
      return pairs.filter(p=>{if(seen[p.variant+"|"+p.canonical])return false;seen[p.variant+"|"+p.canonical]=true;return true;});
    };
    const allFirmNames=results.flatMap(r=>(r.firms_mentioned||[]));
    const allOutletNames=results.map(r=>r.outlet||"").filter(Boolean);
    return{
      firms:suggest(allFirmNames,aliases.firms||{}),
      outlets:suggest(allOutletNames,aliases.outlets||{}),
    };
  },[results,aliases]);

  const pendingSuggestions = useMemo(()=>{
    const filter=(list,type)=>list.filter(s=>!dismissedSuggestions[type+"|"+s.variant+"|"+s.canonical]&&!(aliases[type]||{})[s.variant]);
    return{firms:filter(aliasSuggestions.firms,"firms"),outlets:filter(aliasSuggestions.outlets,"outlets"),total:0};
  },[aliasSuggestions,dismissedSuggestions,aliases]);
  pendingSuggestions.total=pendingSuggestions.firms.length+pendingSuggestions.outlets.length;

  const acceptSuggestion=(type,variant,canonical)=>{
    const next={...aliases,[type]:{...aliases[type],[variant]:canonical}};
    setAliases(next);saveAliases(next);
  };
  const dismissSuggestion=(type,variant,canonical)=>{
    setDismissedSuggestions(p=>({...p,[type+"|"+variant+"|"+canonical]:true}));
  };
  const analyzeSingle = useCallback(async()=>{
    if(!text.trim())return;setRunning(true);
    try{
      const raw=await callAPI(text.trim());const art=parseArticle(raw,text.trim());
      setResults(prev=>{if(isDupe(art,prev)){setStatus("Duplicate — skipped");setTimeout(()=>setStatus(""),3000);return prev;}const next=[art,...prev];save(next);return next;});
      setText("");
    }catch(e){setStatus("Failed: "+e.message);setTimeout(()=>setStatus(""),4000);}
    finally{setRunning(false);}
  },[text,save]);

  const stageBulk = useCallback(()=>{
    const chunks=splitArticles(text);
    if(!chunks.length||chunks[0].length<50){setStatus("No articles detected");setTimeout(()=>setStatus(""),3000);return;}
    setQueue(chunks.map((t,i)=>({id:i+"_"+Date.now(),text:t,status:"pending"})));setText("");
  },[text]);

  const runQueue = useCallback(async q=>{
    cancelRef.current=false;setRunning(true);let cur=[...q];
    for(let i=0;i<cur.length;i++){
      if(cancelRef.current)break;if(cur[i].status!=="pending")continue;
      cur=cur.map((x,j)=>j===i?{...x,status:"processing"}:x);setQueue([...cur]);
      try{
        const raw=await callAPI(cur[i].text);const art=parseArticle(raw,cur[i].text);
        let skipped=false;
        setResults(prev=>{if(isDupe(art,prev)){skipped=true;return prev;}const next=[art,...prev];save(next);return next;});
        cur=cur.map((x,j)=>j===i?{...x,status:skipped?"duplicate":"done"}:x);
      }catch(e){cur=cur.map((x,j)=>j===i?{...x,status:"error",error:e.message}:x);}
      setQueue([...cur]);if(i<cur.length-1&&!cancelRef.current)await new Promise(r=>setTimeout(r,500));
    }
    setRunning(false);
  },[save]);

  const retryFailed=()=>{const r=queue.map(x=>x.status==="error"?{...x,status:"pending",error:undefined}:x);setQueue(r);runQueue(r);};
  const clearQueue=()=>{cancelRef.current=true;setQueue([]);setBulk(false);};
  const doneN=queue.filter(x=>x.status==="done").length;
  const dupN=queue.filter(x=>x.status==="duplicate").length;
  const errN=queue.filter(x=>x.status==="error").length;
  const pendN=queue.filter(x=>x.status==="pending"||x.status==="processing").length;

  const updateReporterStatus=(name,field,value)=>{const next={...reporterStatus,[name]:{...(reporterStatus[name]||{}),[field]:value}};setReporterStatus(next);saveStatus(next);};

  const addAlias=()=>{
    const{type,from,to}=aliasInput;if(!from.trim()||!to.trim())return;
    const next={...aliases,[type]:{...aliases[type],[from.trim()]:to.trim()}};
    setAliases(next);saveAliases(next);setAliasInput(p=>({...p,from:"",to:""}));
  };
  const removeAlias=(type,from)=>{const next={...aliases,[type]:{...aliases[type]}};delete next[type][from];setAliases(next);saveAliases(next);};

  const toggleTheme=(id,theme)=>upd(prev=>prev.map(r=>r.id!==id?r:{...r,themes:r.themes.includes(theme)?r.themes.filter(t=>t!==theme):[...r.themes,theme]}));
  const updField=(id,field,val)=>upd(prev=>prev.map(r=>r.id===id?{...r,[field]:val}:r));
  const remove=id=>upd(prev=>prev.filter(r=>r.id!==id));

  const exportXLSX=async()=>{
    if(!results.length)return;setStatus("Preparing...");
    const XL=await loadXLSX();const date=new Date().toISOString().slice(0,10);const wb=XL.utils.book_new();
    const add=(name,rows)=>XL.utils.book_append_sheet(wb,XL.utils.json_to_sheet(rows.length?rows:[{" ":"No data"}]),name);
    add("Articles",results.map(r=>({Date:r.pub_date||"",Reporter:r.reporter||"",Outlet:applyOutletAlias(r.outlet||""),Headline:r.headline||"",URL:r.url||"","Sentiment (1-7)":r.sentiment||"","Sentiment Label":SENTIMENT[r.sentiment]?.label||"",Rationale:r.sentiment_rationale||"","Firms Mentioned":(r.firms_mentioned||[]).map(f=>applyFirmAlias(f)).join("; "),"Themes":(r.themes||[]).join("; "),"Key Takeaway":r.key_takeaway||"","Factiva ID":r.factiva_id||""})));
    add("Reporters",repStats.map(r=>({Reporter:r.name,"Article Count":r.count,"Avg Sentiment":parseFloat(r.avg).toFixed(2),Status:(reporterStatus[r.name]||{}).status||"No Action",Notes:(reporterStatus[r.name]||{}).notes||"",Outlets:[...new Set(r.articles.map(a=>applyOutletAlias(a.outlet||"")))].join("; ")})));
    const qRows=[];
    results.forEach(r=>{(r.institutional_investor_quotes||[]).forEach(q=>{qRows.push({Type:"Institutional",Date:r.pub_date||"",Reporter:r.reporter||"",Outlet:applyOutletAlias(r.outlet||""),Source:q.source||"",Role:"",Stance:q.stance||"",Quote:q.quote||"",Headline:r.headline||"",URL:r.url||""});});(r.external_quotes||[]).forEach(q=>{qRows.push({Type:"External",Date:r.pub_date||"",Reporter:r.reporter||"",Outlet:applyOutletAlias(r.outlet||""),Source:q.source||"",Role:q.role||"",Stance:q.stance||"",Quote:q.quote||"",Headline:r.headline||"",URL:r.url||""});});});
    if(qRows.length)add("Quotes",qRows);
    XL.writeFile(wb,"pc_media_"+date+".xlsx");setStatus("Export complete");setTimeout(()=>setStatus(""),2000);
  };

  const exportJSON=()=>{const blob=new Blob([JSON.stringify(results,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="pc_media_"+new Date().toISOString().slice(0,10)+".json";document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(url);};

  const importJSON=e=>{
    const file=e.target.files?.[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=ev=>{try{const raw=JSON.parse(ev.target.result);if(!Array.isArray(raw))throw new Error("Invalid format");const parsed=normalize(raw);const merged=[...parsed];results.forEach(r=>{if(!merged.find(m=>m.id===r.id))merged.push(r);});upd(merged);setStatus("Imported "+parsed.length);setTimeout(()=>setStatus(""),3000);}catch(err){setStatus("Import failed: "+err.message);setTimeout(()=>setStatus(""),4000);}};
    reader.readAsText(file);e.target.value="";
  };

  const clearAll=async()=>{upd([]);cancelRef.current=true;setQueue([]);setBulk(false);try{await window.storage.delete(STORAGE_KEY);}catch(e){}setConfirmClear(false);setStatus("Cleared");setTimeout(()=>setStatus(""),2000);};

  // ── RENDER ─────────────────────────────────────────────────────────────────
  const aSubTabs=[{k:"dashboard",l:"Dashboard"},{k:"reporters",l:"Reporters"},{k:"outlets",l:"Outlets"},{k:"firms",l:"Firms"},{k:"themes",l:"Themes"},{k:"engage",l:"Engage"},{k:"quotes",l:"Quotes"},{k:"aliases",l:"Aliases",badge:pendingSuggestions.total}];

  return (
    <div style={{minHeight:"100vh",background:C.offWhite,fontFamily:"Calibri,Arial,sans-serif",color:C.text,fontSize:12}}>

      {/* Header */}
      <div style={{background:C.navy,borderBottom:"3px solid "+C.orange,padding:"10px 14px"}}>
        <div style={{fontSize:8,letterSpacing:3,color:"#7aaed6",textTransform:"uppercase",marginBottom:3}}>FTI Consulting — Financial Services</div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
          <div style={{fontSize:14,fontWeight:700,color:C.white}}>Private Credit Media Intelligence</div>
          <div style={{display:"flex",gap:7,alignItems:"center",flexShrink:0}}>
            {status&&<span style={{fontSize:9,color:"#7aaed6"}}>● {status}</span>}
            {results.length>0&&<span style={{fontSize:10,color:"#7aaed6"}}>{results.length} art.</span>}
            <button onClick={()=>setShowBackup(b=>!b)} style={{padding:"3px 8px",background:"transparent",color:"#7aaed6",border:"1px solid #1a4a7a",fontSize:9,cursor:"pointer",borderRadius:2}}>Backup</button>
            {results.length>0&&(confirmClear
              ?<><span style={{fontSize:10,color:"#aac"}}>Clear all?</span><button onClick={clearAll} style={{padding:"3px 8px",background:C.red,color:C.white,border:"none",fontSize:9,cursor:"pointer",borderRadius:2}}>Yes</button><button onClick={()=>setConfirmClear(false)} style={{padding:"3px 8px",background:"#1a3a5c",color:"#aac",border:"none",fontSize:9,cursor:"pointer",borderRadius:2}}>No</button></>
              :<button onClick={()=>setConfirmClear(true)} style={{padding:"3px 8px",background:"transparent",color:"#7aaed6",border:"1px solid #1a4a7a",fontSize:9,cursor:"pointer",borderRadius:2}}>Clear</button>
            )}
            <button onClick={exportXLSX} disabled={!results.length} style={{padding:"5px 12px",background:results.length?C.orange:"#1a3a5c",color:results.length?C.white:"#4a6a8a",border:"none",fontSize:9,letterSpacing:1,textTransform:"uppercase",cursor:results.length?"pointer":"not-allowed",fontWeight:700,borderRadius:2}}>↓ Excel</button>
          </div>
        </div>
        {showBackup&&<div style={{marginTop:10,padding:"10px 12px",background:"#001833",borderRadius:3,border:"1px solid #1a4a7a",display:"flex",flexWrap:"wrap",gap:8,alignItems:"center"}}>
          <span style={{fontSize:9,color:"#7aaed6",letterSpacing:2,textTransform:"uppercase"}}>Backup & Restore</span>
          <button onClick={exportJSON} disabled={!results.length} style={{padding:"4px 12px",background:results.length?C.blue:"#1a3a5c",color:results.length?C.white:"#4a6a8a",border:"none",fontSize:9,cursor:results.length?"pointer":"not-allowed",borderRadius:2}}>↓ JSON</button>
          <label style={{padding:"4px 12px",background:"#1a4a7a",color:"#7aaed6",border:"1px solid #2a5a8a",fontSize:9,cursor:"pointer",borderRadius:2}}>↑ Restore JSON<input type="file" accept=".json" onChange={importJSON} style={{display:"none"}}/></label>
          <span style={{fontSize:9,color:"#4a6a8a"}}>JSON is lossless. Use Excel for tabular backup.</span>
        </div>}
      </div>

      {/* Main tabs */}
      <div style={{background:C.navyMid,display:"flex",padding:"0 14px"}}>
        {["articles","analytics"].map(t=><button key={t} onClick={()=>setTab(t)} style={{padding:"9px 16px",background:"none",border:"none",borderBottom:"3px solid "+(tab===t?C.orange:"transparent"),color:tab===t?C.white:"#7aaed6",fontSize:10,letterSpacing:1,textTransform:"uppercase",cursor:"pointer",fontWeight:tab===t?700:400}}>{t}{t==="analytics"&&results.length>0?" ("+results.length+")":""}</button>)}
      </div>

      <div style={{padding:"12px 14px"}}>

        {/* ══ ARTICLES TAB ══ */}
        {tab==="articles"&&<>
          {/* Input */}
          <div style={{...CARD,marginBottom:10}}>
            <div style={{padding:"6px 10px",borderBottom:"1px solid "+C.border,display:"flex",gap:5,alignItems:"center",background:C.offWhite}}>
              {[["Single",false],["Bulk",true]].map(([l,v])=><button key={l} onClick={()=>{setBulk(v);if(!v)setQueue([]);}} style={{padding:"3px 10px",background:bulk===v?C.navyMid:C.white,border:"1px solid "+(bulk===v?C.navyMid:C.border),color:bulk===v?C.white:C.muted,fontSize:9,cursor:"pointer",borderRadius:2,fontWeight:bulk===v?600:400}}>{l}</button>)}
              {bulk&&<span style={{fontSize:9,color:C.muted}}>Factiva auto-detected, or separate with <code style={{background:C.navyLt,padding:"0 4px",borderRadius:2,color:C.navy}}>***</code></span>}
            </div>
            <textarea value={text} onChange={e=>setText(e.target.value)} placeholder={bulk?"Paste articles (Factiva export, or separated by ***)...":"Paste article text — headline, byline, body, URL..."} style={{width:"100%",height:bulk?110:85,background:C.white,border:"none",outline:"none",resize:"vertical",padding:"10px",fontSize:11,color:C.text,lineHeight:1.5,boxSizing:"border-box"}}/>
            <div style={{padding:"6px 10px",borderTop:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"center",background:C.offWhite}}>
              <div style={{fontSize:9,color:C.blue,fontWeight:600}}>{bulk&&text.trim()&&splitArticles(text).length>1?splitArticles(text).length+" detected":""}</div>
              {!bulk
                ?<button onClick={analyzeSingle} disabled={running||!text.trim()} style={{padding:"5px 16px",background:running||!text.trim()?C.navyLt:C.navyMid,color:running||!text.trim()?C.muted:C.white,border:"none",fontSize:10,cursor:running||!text.trim()?"not-allowed":"pointer",fontWeight:600,borderRadius:2}}>{running?"Analyzing...":"Analyze"}</button>
                :<button onClick={stageBulk} disabled={!text.trim()} style={{padding:"5px 16px",background:!text.trim()?C.navyLt:C.orange,color:!text.trim()?C.muted:C.white,border:"none",fontSize:10,cursor:!text.trim()?"not-allowed":"pointer",fontWeight:700,borderRadius:2}}>Stage →</button>
              }
            </div>
          </div>

          {/* Queue */}
          {queue.length>0&&<div style={{...CARD,marginBottom:10}}>
            <div style={{padding:"7px 10px",borderBottom:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"center",background:C.offWhite}}>
              <div style={{display:"flex",gap:10,alignItems:"center"}}>
                <span style={{fontSize:9,letterSpacing:2,color:C.navyMid,textTransform:"uppercase",fontWeight:700}}>Queue</span>
                <span style={{fontSize:10,color:C.green,fontWeight:600}}>{doneN}✓</span>
                {dupN>0&&<span style={{fontSize:10,color:C.muted}}>{dupN} dup</span>}
                {errN>0&&<span style={{fontSize:10,color:C.red}}>{errN}✕</span>}
                {pendN>0&&<span style={{fontSize:10,color:C.muted}}>{pendN} left</span>}
              </div>
              <div style={{display:"flex",gap:5}}>
                {errN>0&&!running&&<button onClick={retryFailed} style={{padding:"3px 8px",background:C.white,border:"1px solid "+C.border,color:C.orange,fontSize:9,cursor:"pointer",borderRadius:2}}>Retry</button>}
                {!running&&pendN>0&&<button onClick={()=>runQueue(queue)} style={{padding:"3px 10px",background:C.navyMid,border:"none",color:C.white,fontSize:9,cursor:"pointer",fontWeight:700,borderRadius:2}}>▶ Run</button>}
                {running&&<button onClick={()=>{cancelRef.current=true;}} style={{padding:"3px 8px",background:C.white,border:"1px solid "+C.red,color:C.red,fontSize:9,cursor:"pointer",borderRadius:2}}>■ Stop</button>}
                {!running&&<button onClick={clearQueue} style={{padding:"3px 8px",background:C.white,border:"1px solid "+C.border,color:C.muted,fontSize:9,cursor:"pointer",borderRadius:2}}>Clear</button>}
              </div>
            </div>
            <div style={{height:3,background:C.navyLt}}><div style={{height:"100%",background:C.green,width:((doneN/queue.length)*100)+"%",transition:"width 0.3s"}}/></div>
            <div style={{maxHeight:130,overflowY:"auto"}}>
              {queue.map(item=><div key={item.id} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 10px",background:item.status==="processing"?"#e8f4fb":C.white,borderBottom:"1px solid "+C.border}}>
                <Si s={item.status}/>
                <div style={{flex:1,fontSize:10,color:item.status==="error"?C.red:C.muted,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.status==="error"?"Error: "+(item.error||"?"):item.text.slice(0,80)+"..."}</div>
                <div style={{fontSize:9,color:C.muted,textTransform:"uppercase",letterSpacing:1,flexShrink:0}}>{item.status}</div>
              </div>)}
            </div>
          </div>}

          {/* Filters */}
          {results.length>0&&<div style={{...CARD,marginBottom:10}}>
            <div style={{padding:"7px 10px",background:C.navy,borderRadius:"3px 3px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Filter Articles</span>
              <button onClick={()=>setArtFilters({search:"",reporter:"All",outlet:"All",theme:"All",firm:"All",sentMin:1,sentMax:7,dateFrom:"",dateTo:""})} style={{fontSize:9,color:"#7aaed6",background:"none",border:"none",cursor:"pointer"}}>Clear all</button>
            </div>
            <div style={{padding:"8px 10px",display:"flex",flexWrap:"wrap",gap:7,alignItems:"center",background:C.offWhite,borderBottom:"1px solid "+C.border}}>
              <input value={artFilters.search} onChange={e=>setArtFilters(p=>({...p,search:e.target.value}))} placeholder="Search headline, reporter, takeaway..." style={{background:C.white,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"4px 8px",borderRadius:2,outline:"none",width:200}}/>
              <Sel value={artFilters.reporter} options={allReporters} onChange={v=>setArtFilters(p=>({...p,reporter:v}))} width={130}/>
              <Sel value={artFilters.outlet}   options={allOutlets}   onChange={v=>setArtFilters(p=>({...p,outlet:v}))}   width={120}/>
              <Sel value={artFilters.firm}     options={allFirms}     onChange={v=>setArtFilters(p=>({...p,firm:v}))}     width={120}/>
              <Sel value={artFilters.theme}    options={allThemes}    onChange={v=>setArtFilters(p=>({...p,theme:v}))}    width={150}/>
            </div>
            <div style={{padding:"6px 10px",display:"flex",flexWrap:"wrap",gap:8,alignItems:"center",background:C.offWhite}}>
              <div style={{display:"flex",alignItems:"center",gap:5}}>
                <span style={{fontSize:9,color:C.muted,textTransform:"uppercase",letterSpacing:1}}>Sentiment:</span>
                <Sel value={artFilters.sentMin} options={[1,2,3,4,5,6,7]} onChange={v=>setArtFilters(p=>({...p,sentMin:Number(v)}))}/>
                <span style={{fontSize:9,color:C.muted}}>–</span>
                <Sel value={artFilters.sentMax} options={[1,2,3,4,5,6,7]} onChange={v=>setArtFilters(p=>({...p,sentMax:Number(v)}))}/>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:5}}>
                <span style={{fontSize:9,color:C.muted,textTransform:"uppercase",letterSpacing:1}}>Date:</span>
                <input type="date" value={artFilters.dateFrom} onChange={e=>setArtFilters(p=>({...p,dateFrom:e.target.value}))} style={{background:C.white,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"3px 6px",borderRadius:2,outline:"none"}}/>
                <span style={{fontSize:9,color:C.muted}}>–</span>
                <input type="date" value={artFilters.dateTo}   onChange={e=>setArtFilters(p=>({...p,dateTo:e.target.value}))}   style={{background:C.white,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"3px 6px",borderRadius:2,outline:"none"}}/>
              </div>
              <span style={{fontSize:9,color:C.muted,marginLeft:"auto"}}>{filteredArticles.length} of {results.length}</span>
            </div>
          </div>}

          {filteredArticles.length===0&&results.length===0&&queue.length===0&&<div style={{textAlign:"center",padding:"40px 0",color:C.navyLt,fontSize:11,letterSpacing:2,textTransform:"uppercase"}}>No articles yet</div>}
          {filteredArticles.length===0&&results.length>0&&<div style={{textAlign:"center",padding:"30px",color:C.muted,fontSize:11}}>No articles match current filters</div>}

          {/* Article cards */}
          <div style={{display:"flex",flexDirection:"column",gap:7}}>
            {filteredArticles.map(r=>{
              const s=SENTIMENT[r.sentiment]||{};const isExp=expCard===r.id;
              return <div key={r.id} style={{...CARD}}>
                <div onClick={()=>setExpCard(prev=>prev===r.id?null:r.id)} style={{padding:"9px 10px",display:"flex",alignItems:"flex-start",gap:8,cursor:"pointer",userSelect:"none",background:isExp?"#eef4fb":C.white,borderBottom:isExp?"1px solid "+C.border:"none"}}>
                  <SentBadge val={r.sentiment} size={26}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:11,fontWeight:600,color:C.text,lineHeight:1.3,marginBottom:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.headline||"No headline"}</div>
                    <div style={{fontSize:9,color:C.muted,display:"flex",gap:5,flexWrap:"wrap",alignItems:"center"}}>
                      <span style={{color:C.text,fontWeight:600}}>{!r.reporter||r.reporter==="Unknown"?<span style={{color:"#b08000"}}>Unknown reporter</span>:r.reporter}</span>
                      <span>·</span>
                      {(!r.outlet||r.outlet==="Unknown")?<span style={{color:"#b08000"}}>Unknown outlet</span>:<span style={{color:C.blue}}>{applyOutletAlias(r.outlet)}</span>}
                      {r.pub_date?<><span>·</span><span>{r.pub_date}</span></>:<span style={{color:"#b08000"}}> · No date</span>}
                      {r.url&&<a href={r.url} target="_blank" rel="noreferrer" style={{color:C.blue,fontSize:8}} onClick={e=>e.stopPropagation()}>↗</a>}
                    </div>
                  </div>
                  <div style={{display:"flex",gap:3,flexWrap:"wrap",maxWidth:180,justifyContent:"flex-end"}}>
                    {(r.themes||[]).slice(0,2).map(t=><span key={t} style={{padding:"1px 5px",background:"#fff3ec",border:"1px solid "+C.orange+"44",fontSize:8,color:C.orange,borderRadius:2,whiteSpace:"nowrap"}}>{t}</span>)}
                  </div>
                  <button onClick={e=>{e.stopPropagation();remove(r.id);}} style={{background:"none",border:"1px solid "+C.border,color:C.muted,cursor:"pointer",fontSize:9,borderRadius:2,padding:"2px 5px",flexShrink:0}}>✕</button>
                  <div style={{fontSize:10,color:C.blue,flexShrink:0,fontWeight:700}}>{isExp?"▲":"▼"}</div>
                </div>
                {isExp&&<div>
                  <div style={{padding:"8px 10px",display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,background:C.white}}>
                    <div>
                      <div style={LS}>Reporter</div>
                      {(editing===r.id||!r.reporter||r.reporter==="Unknown")
                        ?<input value={r.reporter==="Unknown"?"":r.reporter||""} onChange={e=>updField(r.id,"reporter",e.target.value)} onBlur={e=>{if(!e.target.value.trim())updField(r.id,"reporter","Unknown");}} placeholder="Reporter name..." style={{background:"#fffbe6",border:"1px solid #e6c84a",outline:"none",color:C.text,fontSize:11,width:"100%",padding:"2px 5px",borderRadius:2,boxSizing:"border-box"}}/>
                        :<div style={{fontSize:11,color:C.text,fontWeight:600}}>{r.reporter}</div>}
                    </div>
                    <div>
                      <div style={LS}>Outlet</div>
                      {(editing===r.id||!r.outlet||r.outlet==="Unknown")
                        ?<input value={r.outlet==="Unknown"?"":r.outlet||""} onChange={e=>updField(r.id,"outlet",e.target.value)} onBlur={e=>{if(!e.target.value.trim())updField(r.id,"outlet","Unknown");}} placeholder="Outlet name..." style={{background:"#fffbe6",border:"1px solid #e6c84a",outline:"none",color:C.text,fontSize:11,width:"100%",padding:"2px 5px",borderRadius:2,boxSizing:"border-box"}}/>
                        :<div style={{fontSize:11,color:C.blue}}>{applyOutletAlias(r.outlet)}</div>}
                    </div>
                    <div><div style={LS}>Sentiment</div><div style={{fontSize:10,fontWeight:700,color:s.color||C.muted}}>{s.label} <span style={{fontWeight:400,color:C.muted}}>— {s.desc}</span></div></div>
                    <div><div style={LS}>Date</div><input type="date" value={r.pub_date||""} onChange={e=>updField(r.id,"pub_date",e.target.value||null)} style={{background:r.pub_date?C.offWhite:"#fffbe6",border:"1px solid "+(r.pub_date?C.border:"#e6c84a"),color:C.text,fontSize:10,padding:"2px 5px",borderRadius:2,outline:"none",width:"100%",boxSizing:"border-box"}}/></div>
                    <div style={{gridColumn:"1/-1"}}><div style={LS}>URL</div><input value={r.url||""} onChange={e=>updField(r.id,"url",e.target.value||null)} placeholder="https://..." style={{background:C.offWhite,border:"1px solid "+C.border,outline:"none",color:C.blue,fontSize:10,width:"100%",padding:"2px 5px",borderRadius:2,boxSizing:"border-box"}}/></div>
                  </div>
                  {Object.keys(r.firm_sentiments||{}).length>0&&<div style={{borderTop:"1px solid "+C.border,padding:"7px 10px",background:C.offWhite}}>
                    <div style={LS}>Firm-Level Sentiment</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:4}}>{Object.entries(r.firm_sentiments).map(([firm,score])=>{const fc=SENTIMENT[score]?.color||"#aaa";return <div key={firm} style={{display:"flex",alignItems:"center",gap:4,padding:"2px 7px",background:C.white,border:"1px solid "+C.border,borderRadius:2}}><span style={{fontSize:10}}>{applyFirmAlias(firm)}</span><div style={{width:18,height:18,background:fc+"18",border:"1.5px solid "+fc,display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700,color:fc,borderRadius:2}}>{score}</div></div>;})}
                    </div>
                  </div>}
                  <div style={{borderTop:"1px solid "+C.border,padding:"7px 10px",display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,background:C.white}}>
                    <div><div style={LS}>Firms Mentioned</div><div style={{display:"flex",flexWrap:"wrap",gap:3}}>{(r.firms_mentioned||[]).length>0?r.firms_mentioned.map(f=><span key={f} style={{padding:"1px 7px",background:"#e0f0fa",border:"1px solid "+C.border,fontSize:9,color:C.blueLt,borderRadius:10,fontWeight:600}}>{applyFirmAlias(f)}</span>):<span style={{fontSize:10,color:C.muted}}>None</span>}</div></div>
                    <div><div style={LS}>Institutional Investors</div><div style={{fontSize:10,color:C.text,lineHeight:1.5}}>{r.institutional_investors||"None mentioned"}</div></div>
                  </div>
                  {(r.institutional_investor_quotes||[]).length>0&&<div style={{borderTop:"1px solid "+C.border,padding:"7px 10px",background:"#f7fafd"}}>
                    <div style={LS}>Institutional Investor Quotes</div>
                    {(r.institutional_investor_quotes||[]).map((q,i)=>{const sc=STANCE_COL[q.stance]||C.muted;return <div key={i} style={{padding:"5px 9px",background:C.white,border:"1px solid "+C.border,borderLeft:"3px solid "+sc,borderRadius:2,marginTop:4}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:2}}><div style={{fontSize:10,fontWeight:700,color:C.text}}>{q.source}</div>{q.stance&&<span style={{padding:"1px 6px",background:sc+"18",border:"1px solid "+sc+"44",fontSize:8,color:sc,borderRadius:2,textTransform:"uppercase",letterSpacing:1}}>{q.stance}</span>}</div><div style={{fontSize:10,color:C.text,lineHeight:1.5,fontStyle:"italic"}}>{q.quote}</div></div>;})}
                  </div>}
                  {(r.external_quotes||[]).length>0&&<div style={{borderTop:"1px solid "+C.border,padding:"7px 10px",background:"#f5f8fd"}}>
                    <div style={LS}>External Stakeholder Quotes</div>
                    {(r.external_quotes||[]).map((q,i)=>{const sc=STANCE_COL[q.stance]||C.muted;return <div key={i} style={{padding:"5px 9px",background:C.white,border:"1px solid "+C.border,borderLeft:"3px solid "+sc,borderRadius:2,marginTop:4}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:2}}><div><div style={{fontSize:10,fontWeight:700,color:C.text}}>{q.source}</div>{q.role&&<div style={{fontSize:8,color:C.muted,textTransform:"uppercase",letterSpacing:1}}>{q.role.replace(/_/g," ")}</div>}</div>{q.stance&&<span style={{padding:"1px 6px",background:sc+"18",border:"1px solid "+sc+"44",fontSize:8,color:sc,borderRadius:2,textTransform:"uppercase",letterSpacing:1}}>{q.stance}</span>}</div><div style={{fontSize:10,color:C.text,lineHeight:1.5,fontStyle:"italic"}}>{q.quote}</div></div>;})}
                  </div>}
                  {(r.industry_quotes||[]).length>0&&<div style={{borderTop:"1px solid "+C.border,padding:"7px 10px",background:"#f5fbf8"}}>
                    <div style={LS}>Industry Quotes</div>
                    {(r.industry_quotes||[]).map((q,i)=>{const sc=STANCE_COL[q.stance]||C.muted;return <div key={i} style={{padding:"5px 9px",background:C.white,border:"1px solid "+C.border,borderLeft:"3px solid "+sc,borderRadius:2,marginTop:4}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:2}}><div><div style={{fontSize:10,fontWeight:700,color:C.text}}>{q.source}</div>{q.role&&<div style={{fontSize:8,color:C.muted,textTransform:"uppercase",letterSpacing:1}}>{q.role.replace(/_/g," ")}</div>}</div>{q.stance&&<span style={{padding:"1px 6px",background:sc+"18",border:"1px solid "+sc+"44",fontSize:8,color:sc,borderRadius:2,textTransform:"uppercase",letterSpacing:1}}>{q.stance}</span>}</div><div style={{fontSize:10,color:C.text,lineHeight:1.5,fontStyle:"italic"}}>{q.quote}</div></div>;})}
                  </div>}
                  <div style={{borderTop:"1px solid "+C.border,padding:"7px 10px",background:C.offWhite}}>
                    <div style={LS}>Themes — click to toggle</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:3}}>{THEMES.map(theme=>{const active=(r.themes||[]).includes(theme);return <button key={theme} onClick={e=>{e.stopPropagation();toggleTheme(r.id,theme);}} style={{padding:"2px 7px",background:active?"#fff3ec":C.white,border:"1px solid "+(active?C.orange:C.border),fontSize:9,color:active?C.orange:C.muted,cursor:"pointer",borderRadius:2,fontWeight:active?600:400}}>{theme}</button>;})}</div>
                  </div>
                  <div style={{borderTop:"1px solid "+C.border,padding:"7px 10px",background:C.white,display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                    <div><div style={LS}>Rationale</div><div style={{fontSize:10,color:C.muted,fontStyle:"italic",lineHeight:1.5}}>{r.sentiment_rationale}</div></div>
                    <div><div style={LS}>Key Takeaway</div><div style={{fontSize:10,color:C.text,lineHeight:1.5}}>{r.key_takeaway}</div></div>
                  </div>
                  <div style={{borderTop:"1px solid "+C.border,padding:"6px 10px",display:"flex",gap:12,alignItems:"center",background:"#fafcff"}}>
                    <button onClick={e=>{e.stopPropagation();setEditing(editing===r.id?null:r.id);}} style={{background:"none",border:"none",color:C.blue,cursor:"pointer",fontSize:10,fontWeight:600,padding:0}}>{editing===r.id?"Done Editing":"Edit Fields"}</button>
                    <span style={{color:C.border}}>|</span>
                    <button onClick={e=>{e.stopPropagation();remove(r.id);}} style={{background:"none",border:"none",color:C.red,cursor:"pointer",fontSize:10,padding:0}}>Delete</button>
                  </div>
                </div>}
              </div>;
            })}
          </div>
        </>}

        {/* ══ ANALYTICS TAB ══ */}
        {tab==="analytics"&&<>
          {results.length===0&&aView!=="aliases"
            ?<div style={{textAlign:"center",padding:"40px 0",color:C.navyLt,fontSize:11,letterSpacing:2,textTransform:"uppercase"}}>No data yet</div>
            :<>
              <div style={{display:"flex",gap:3,marginBottom:12,flexWrap:"wrap"}}>
                {aSubTabs.map(({k,l,badge})=><button key={k} onClick={()=>setAView(k)} style={{padding:"5px 11px",background:aView===k?C.navyMid:C.white,border:"1px solid "+(aView===k?C.navyMid:C.border),color:aView===k?C.white:C.muted,fontSize:9,letterSpacing:1,textTransform:"uppercase",cursor:"pointer",borderRadius:2,fontWeight:aView===k?700:400,display:"flex",alignItems:"center",gap:5}}>
                  {l}
                  {badge>0&&<span style={{padding:"1px 5px",background:C.green,color:C.white,borderRadius:8,fontSize:8,fontWeight:700,letterSpacing:0}}>{badge}</span>}
                </button>)}
              </div>

              {/* ── DASHBOARD ── */}
              {aView==="dashboard"&&<>
                <div style={{...CARD,marginBottom:12}}>
                  <div style={{padding:"7px 10px",background:C.navy,borderRadius:"3px 3px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Filter Dashboard</span>
                    <button onClick={()=>setDashFilter({reporter:"All",outlet:"All",firm:"All",theme:"All",dateFrom:"",dateTo:""})} style={{fontSize:9,color:"#7aaed6",background:"none",border:"none",cursor:"pointer"}}>Clear</button>
                  </div>
                  <div style={{padding:"8px 10px",display:"flex",flexWrap:"wrap",gap:7,alignItems:"center",background:C.offWhite}}>
                    <Sel value={dashFilter.reporter} options={allReporters} onChange={v=>setDashFilter(p=>({...p,reporter:v}))} width={130}/>
                    <Sel value={dashFilter.outlet}   options={allOutlets}   onChange={v=>setDashFilter(p=>({...p,outlet:v}))}   width={120}/>
                    <Sel value={dashFilter.firm}     options={allFirms}     onChange={v=>setDashFilter(p=>({...p,firm:v}))}     width={120}/>
                    <Sel value={dashFilter.theme}    options={allThemes}    onChange={v=>setDashFilter(p=>({...p,theme:v}))}    width={150}/>
                    <div style={{display:"flex",alignItems:"center",gap:5}}>
                      <span style={{fontSize:9,color:C.muted}}>Date:</span>
                      <input type="date" value={dashFilter.dateFrom} onChange={e=>setDashFilter(p=>({...p,dateFrom:e.target.value}))} style={{background:C.white,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"3px 5px",borderRadius:2,outline:"none"}}/>
                      <span style={{fontSize:9,color:C.muted}}>–</span>
                      <input type="date" value={dashFilter.dateTo}   onChange={e=>setDashFilter(p=>({...p,dateTo:e.target.value}))}   style={{background:C.white,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"3px 5px",borderRadius:2,outline:"none"}}/>
                    </div>
                  </div>
                </div>

                <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:8,marginBottom:12}}>
                  {[
                    {label:"Articles",      val:dashData.total,                                                                  sub:"in scope"},
                    {label:"Avg Sentiment", val:dashData.avgSent>0?dashData.avgSent.toFixed(2):"—",                             sub:dashData.avgSent>0?(SENTIMENT[Math.round(dashData.avgSent)]?.label||""):"", color:dashData.avgSent>0?sentColor(dashData.avgSent):C.muted},
                    {label:"Negative Share",val:dashData.total?Math.round((dashData.negCount/dashData.total)*100)+"%":"—",       sub:"scored ≤ 3", color:(dashData.negCount/Math.max(dashData.total,1))>0.5?C.red:C.muted},
                    {label:"Top Reporter",  val:dashData.topRep?dashData.topRep[0]:"—",                                         sub:dashData.topRep?dashData.topRep[1]+" articles":""},
                    {label:"Top Theme",     val:dashData.topTheme?dashData.topTheme[0]:"—",                                     sub:dashData.topTheme?dashData.topTheme[1]+" articles":"", small:true},
                  ].map(k=><div key={k.label} style={{...CARD,padding:"10px 12px"}}>
                    <div style={{fontSize:8,letterSpacing:2,color:C.muted,textTransform:"uppercase",marginBottom:4}}>{k.label}</div>
                    <div style={{fontSize:k.small?11:15,fontWeight:700,color:k.color||C.navy,lineHeight:1.2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{k.val}</div>
                    <div style={{fontSize:9,color:C.muted,marginTop:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{k.sub}</div>
                  </div>)}
                </div>

                <div style={{...CARD,marginBottom:12}}>
                  <div style={{padding:"7px 10px",borderBottom:"1px solid "+C.border,background:C.navy,borderRadius:"3px 3px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Coverage Trend — Monthly Volume & Avg Sentiment</span>
                    <div style={{display:"flex",gap:10,fontSize:9,color:"#7aaed6"}}>
                      <span>Bars = volume</span><span>Line = avg sentiment</span>
                      <span style={{color:C.green}}>≥5 pos</span><span style={{color:C.orange}}>3–4 neutral</span><span style={{color:C.red}}>≤2 neg</span>
                    </div>
                  </div>
                  <div style={{padding:"10px 12px",background:C.white}}><TrendChart trend={dashData.trend}/></div>
                </div>

                <div style={{...CARD,marginBottom:12}}>
                  <div style={{padding:"7px 10px",borderBottom:"1px solid "+C.border,background:C.navy,borderRadius:"3px 3px 0 0"}}><span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Most Recent ({Math.min(10,dashData.filtered.length)})</span></div>
                  <div style={{padding:"8px 10px"}}><ArtList articles={dashData.filtered.filter(r=>r.pub_date).sort((a,b)=>b.pub_date.localeCompare(a.pub_date)).slice(0,10)} outletAlias={applyOutletAlias}/></div>
                </div>

                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
                  <div style={{...CARD}}>
                    <div style={{padding:"7px 10px",borderBottom:"1px solid "+C.border,background:C.navy,borderRadius:"3px 3px 0 0"}}><span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Theme Breakdown</span></div>
                    <div style={{padding:"10px 12px"}}>
                      {(()=>{const m={};dashData.filtered.forEach(r=>(r.themes||[]).forEach(t=>{if(!m[t])m[t]={count:0,total:0};m[t].count++;m[t].total+=(r.sentiment||4);}));return Object.entries(m).sort((a,b)=>b[1].count-a[1].count).map(([t,d])=><div key={t} style={{display:"grid",gridTemplateColumns:"145px 1fr 28px",alignItems:"center",gap:6,marginBottom:5}}><div style={{fontSize:10,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t}</div><Bar avg={(d.total/d.count).toFixed(2)}/><div style={{fontSize:9,color:C.muted,textAlign:"right"}}>{d.count}</div></div>);})()}
                    </div>
                  </div>
                  <div style={{...CARD}}>
                    <div style={{padding:"7px 10px",borderBottom:"1px solid "+C.border,background:C.navy,borderRadius:"3px 3px 0 0"}}><span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Sentiment Distribution</span></div>
                    <div style={{padding:"10px 12px"}}>
                      {[1,2,3,4,5,6,7].map(v=>{const count=dashData.filtered.filter(r=>(r.sentiment||4)===v).length;const pct=dashData.total?count/dashData.total:0;return <div key={v} style={{display:"grid",gridTemplateColumns:"95px 1fr 28px",alignItems:"center",gap:6,marginBottom:5}}><div style={{fontSize:10,color:SENTIMENT[v]?.color||C.muted,fontWeight:600}}>{v} — {SENTIMENT[v]?.label}</div><div style={{height:8,background:C.navyLt,borderRadius:2,overflow:"hidden"}}><div style={{width:(pct*100)+"%",height:"100%",background:SENTIMENT[v]?.color||C.muted,borderRadius:2}}/></div><div style={{fontSize:9,color:C.muted,textAlign:"right"}}>{count}</div></div>;})}
                    </div>
                  </div>
                </div>
              </>}

              {/* ── REPORTERS ── */}
              {aView==="reporters"&&<div style={{...CARD}}>
                <SH title="Reporters" sorts={[["Avg ↑","avg_asc"],["Avg ↓","avg_desc"],["Count ↓","count_desc"]]} sortState={rSort} setSortState={setRSort}/>
                <MinFilter minMentions={minMentions} setMinMentions={setMinMentions}/>
                <div>
                  {srt(repStats.filter(r=>r.count>=minMentions),rSort).map(r=>{
                    const rs=reporterStatus[r.name]||{};const stCol=STATUS_COLORS[rs.status||"No Action"];
                    return <div key={r.name}>
                      <div onClick={()=>setExpReporter(expReporter===r.name?null:r.name)} style={{display:"grid",gridTemplateColumns:"140px 1fr 90px 36px 14px",alignItems:"center",gap:8,padding:"7px 10px",borderBottom:"1px solid "+C.border,cursor:"pointer",background:expReporter===r.name?C.offWhite:C.white}}>
                        <div style={{fontSize:11,color:C.text,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.name}</div>
                        <Bar avg={r.avg}/>
                        <div style={{display:"flex",alignItems:"center",gap:4}}><div style={{width:7,height:7,borderRadius:"50%",background:stCol,flexShrink:0}}/><span style={{fontSize:8,color:stCol,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{rs.status||"No Action"}</span></div>
                        <div style={{fontSize:9,color:C.muted,textAlign:"right"}}>{r.count}</div>
                        <div style={{fontSize:9,color:C.muted}}>{expReporter===r.name?"▲":"▼"}</div>
                      </div>
                      {expReporter===r.name&&<div style={{background:"#f7fafd",borderBottom:"1px solid "+C.border}}>
                        <div style={{padding:"8px 10px",borderBottom:"1px solid "+C.border,background:C.offWhite,display:"flex",gap:10,alignItems:"flex-start",flexWrap:"wrap"}}>
                          <div>
                            <div style={LS}>Engagement Status</div>
                            <select value={rs.status||"No Action"} onChange={e=>updateReporterStatus(r.name,"status",e.target.value)} onClick={e=>e.stopPropagation()} style={{background:C.white,border:"1px solid "+stCol+"66",color:stCol,fontSize:10,padding:"4px 8px",borderRadius:2,outline:"none",fontWeight:600}}>
                              {REPORTER_STATUS.map(s=><option key={s} value={s}>{s}</option>)}
                            </select>
                          </div>
                          <div style={{flex:1,minWidth:180}}>
                            <div style={LS}>Notes</div>
                            <textarea value={rs.notes||""} onChange={e=>updateReporterStatus(r.name,"notes",e.target.value)} onClick={e=>e.stopPropagation()} placeholder="Outreach notes, relationship context..." style={{width:"100%",background:C.white,border:"1px solid "+C.border,outline:"none",color:C.text,fontSize:10,padding:"4px 6px",borderRadius:2,resize:"vertical",minHeight:46,boxSizing:"border-box",lineHeight:1.4}}/>
                          </div>
                        </div>
                        <div style={{padding:"8px 10px",display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                          <div style={{paddingLeft:148}}><div style={{...LS,marginBottom:6}}>Themes</div><TBreak themes={r.themes} total={r.count}/></div>
                          <div><div style={LS}>Outlets</div><div style={{fontSize:10,color:C.text}}>{[...new Set(r.articles.map(a=>applyOutletAlias(a.outlet||"Unknown")))].join(", ")}</div></div>
                        </div>
                        <div style={{padding:"6px 10px 4px",display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                          <div>
                            <div style={LS}>Top Firms</div>
                            {(()=>{const fm={};r.articles.forEach(a=>(a.firms_mentioned||[]).forEach(f=>{const fn=applyFirmAlias(f);fm[fn]=(fm[fn]||0)+1;}));return Object.entries(fm).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([f,c])=><div key={f} style={{display:"flex",justifyContent:"space-between",padding:"2px 6px",background:C.white,border:"1px solid "+C.border,borderRadius:2,marginBottom:2}}><span style={{fontSize:10,color:C.text}}>{f}</span><span style={{fontSize:9,color:C.muted,fontWeight:600}}>{c}x</span></div>);})()}
                          </div>
                          <div>
                            <div style={LS}>Representative Pieces</div>
                            {(()=>{const rp=r.articles.filter(a=>splitReporters(a.reporter||"")[0]===r.name).sort((a,b)=>(b.headline||"").length-(a.headline||"").length).slice(0,3);const fp=rp.length>=3?rp:[...rp,...r.articles.filter(a=>!rp.includes(a)).sort((a,b)=>(b.pub_date||"").localeCompare(a.pub_date||""))].slice(0,3);return fp.map(a=>{const sc=SENTIMENT[a.sentiment]||{};return <div key={a.id} style={{padding:"4px 7px",background:C.white,border:"1px solid "+C.border,borderRadius:2,marginBottom:2}}><div style={{display:"flex",alignItems:"center",gap:5}}><div style={{fontSize:10,fontWeight:600,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1}}>{a.headline||"No headline"}</div>{a.url&&<a href={a.url} target="_blank" rel="noreferrer" style={{color:C.blue,fontSize:8,flexShrink:0}} onClick={e=>e.stopPropagation()}>↗</a>}</div><div style={{fontSize:9,color:C.muted,marginTop:1,display:"flex",gap:5}}><span style={{color:C.blue}}>{applyOutletAlias(a.outlet||"")}</span>{a.pub_date&&<span>{a.pub_date}</span>}<span style={{color:sc.color,fontWeight:600}}>{a.sentiment}</span></div></div>;});})()}
                          </div>
                        </div>
                        <div style={{padding:"8px 10px"}}><div style={LS}>All Articles ({r.articles.length})</div><div style={{marginTop:4}}><ArtList articles={r.articles} outletAlias={applyOutletAlias}/></div></div>
                      </div>}
                    </div>;
                  })}
                </div>
              </div>}

              {/* ── OUTLETS ── */}
              {aView==="outlets"&&<div style={{...CARD}}>
                <SH title="Outlets" sorts={[["Avg ↑","avg_asc"],["Avg ↓","avg_desc"],["Count ↓","count_desc"]]} sortState={oSort} setSortState={setOSort}/>
                <MinFilter minMentions={minMentions} setMinMentions={setMinMentions}/>
                <div>
                  {srt(outStats.filter(o=>o.count>=minMentions),oSort).map(o=><div key={o.name}>
                    <div onClick={()=>setExpOutlet(expOutlet===o.name?null:o.name)} style={{display:"grid",gridTemplateColumns:"130px 1fr 40px 50px 14px",alignItems:"center",gap:8,padding:"7px 10px",borderBottom:"1px solid "+C.border,cursor:"pointer",background:expOutlet===o.name?C.offWhite:C.white}}>
                      <div style={{fontSize:11,color:C.text,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{o.name}</div>
                      <Bar avg={o.avg}/>
                      <div style={{fontSize:9,color:C.muted,textAlign:"right"}}>{o.count} art.</div>
                      <div style={{fontSize:9,color:C.muted,textAlign:"right"}}>{o.repCount} rep.</div>
                      <div style={{fontSize:9,color:C.muted}}>{expOutlet===o.name?"▲":"▼"}</div>
                    </div>
                    {expOutlet===o.name&&<div style={{padding:"10px 10px 10px 148px",background:"#f7fafd",borderBottom:"1px solid "+C.border}}>
                      <div style={{...LS,marginBottom:6}}>Themes</div><TBreak themes={o.themes} total={o.count}/>
                      <div style={{marginTop:10}}><div style={LS}>Reporters</div><div style={{fontSize:10,color:C.text,marginTop:4}}>{(()=>{const m={};results.filter(r=>applyOutletAlias(r.outlet||"Unknown")===o.name).forEach(r=>splitReporters(r.reporter).forEach(n=>{m[n]=(m[n]||0)+1;}));return Object.entries(m).sort((a,b)=>b[1]-a[1]).map(([n,c])=>n+" ("+c+")").join(", ");})()}</div></div>
                    </div>}
                  </div>)}
                </div>
              </div>}

              {/* ── FIRMS ── */}
              {aView==="firms"&&<div style={{...CARD}}>
                <SH title="Firms" sorts={[["Firm Sent ↑","avg_asc"],["Firm Sent ↓","avg_desc"],["Count ↓","count_desc"]]} sortState={fSort} setSortState={setFSort}/>
                <MinFilter minMentions={minMentions} setMinMentions={setMinMentions}/>
                <div style={{display:"grid",gridTemplateColumns:"120px 1fr 1fr 36px",padding:"4px 10px",borderBottom:"1px solid "+C.border,background:C.offWhite}}>
                  {["Firm","Overall Sentiment","Firm-Specific","N"].map(h=><div key={h} style={{...LS,marginBottom:0}}>{h}</div>)}
                </div>
                <div>{srt(firmStats.filter(f=>f.count>=minMentions),fSort,"avgF").map(f=><div key={f.name} style={{display:"grid",gridTemplateColumns:"120px 1fr 1fr 36px",alignItems:"center",gap:8,padding:"6px 10px",borderBottom:"1px solid "+C.border,background:C.white}}><div style={{fontSize:11,color:C.text,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{f.name}</div><Bar avg={f.avgO}/>{f.avgF?<Bar avg={f.avgF}/>:<div style={{fontSize:10,color:C.muted}}>—</div>}<div style={{fontSize:9,color:C.muted,textAlign:"right"}}>{f.count}</div></div>)}</div>
              </div>}

              {/* ── THEMES ── */}
              {aView==="themes"&&<div style={{...CARD}}>
                <SH title="Themes" sorts={[["Avg ↑","avg_asc"],["Avg ↓","avg_desc"],["Count ↓","count_desc"]]} sortState={tSort} setSortState={setTSort}/>
                <MinFilter minMentions={minMentions} setMinMentions={setMinMentions}/>
                <div>{srt(themStats.filter(t=>t.count>=minMentions),tSort).map(t=><div key={t.name} style={{display:"grid",gridTemplateColumns:"180px 1fr 36px",alignItems:"center",gap:8,padding:"6px 10px",borderBottom:"1px solid "+C.border,background:C.white}}><div style={{fontSize:10,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.name}</div><Bar avg={t.avg}/><div style={{fontSize:9,color:C.muted,textAlign:"right"}}>{t.count}</div></div>)}</div>
              </div>}

              {/* ── ENGAGE ── */}
              {aView==="engage"&&(()=>{
                const tLabel=t=>t>0.3?"↑ Improving":t<-0.3?"↓ Declining":"→ Stable";
                const tCol=t=>t>0.3?C.green:t<-0.3?C.red:C.muted;
                const grouped={Critical:[],High:[],Monitor:[],Neutral:[],Cultivate:[]};
                engageList.filter(r=>r.count>=minMentions).forEach(r=>{if(grouped[r.priority]&&grouped[r.priority].length<(ENGAGE_CAPS[r.priority]||999))grouped[r.priority].push(r);});
                const topPriority=[...grouped.Critical,...grouped.High].slice(0,5);
                return <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  {topPriority.length>0&&<div style={{...CARD}}>
                    <div style={{padding:"8px 10px",background:C.navy,borderRadius:"3px 3px 0 0"}}><span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Top Priority Summary</span></div>
                    <div style={{padding:"10px 12px",background:"#fffaf8",borderBottom:"1px solid "+C.border,display:"flex",flexDirection:"column",gap:7}}>
                      {topPriority.map(rep=><div key={rep.name} style={{display:"flex",gap:10,alignItems:"flex-start",padding:"7px 10px",background:C.white,border:"1px solid "+C.border,borderLeft:"3px solid "+P_COL[rep.priority],borderRadius:2}}>
                        <div style={{flexShrink:0}}><div style={{padding:"2px 8px",background:P_COL[rep.priority],color:C.white,fontSize:8,fontWeight:700,borderRadius:2,textTransform:"uppercase",letterSpacing:1,whiteSpace:"nowrap"}}>{rep.priority}</div></div>
                        <div style={{flex:1,minWidth:0}}>
                          <span style={{fontSize:11,fontWeight:700,color:C.text}}>{rep.name}</span>
                          <span style={{fontSize:10,color:C.muted}}> · {rep.outlets.join(", ")} · Avg {rep.avg.toFixed?rep.avg.toFixed(1):rep.avg} · {rep.count} art.</span>
                          <div style={{fontSize:10,color:C.text,marginTop:2,lineHeight:1.5}}>{rep.rationale}{rep.topThemes.length>0&&<span style={{color:C.muted}}> Covers: {rep.topThemes.join(", ")}.</span>}</div>
                        </div>
                      </div>)}
                    </div>
                  </div>}
                  <div style={{padding:"7px 10px",background:C.white,border:"1px solid "+C.border,borderRadius:3,fontSize:9,color:C.muted,display:"flex",flexWrap:"wrap",gap:8}}>
                    {[["Critical","#7b0000","immediate outreach (top 5)"],["High",C.red,"proactive engagement (top 5)"],["Monitor",C.orange,"watch closely"],["Cultivate",C.green,"reinforce"],["Neutral",C.muted,"track"]].map(([p,cl,d])=><span key={p}><span style={{fontWeight:700,color:cl}}>{p}</span> — {d}</span>)}
                  </div>
                  <MinFilter minMentions={minMentions} setMinMentions={setMinMentions}/>
                  {ENGAGE_ORDER.map(priority=>{
                    const group=grouped[priority];if(!group||!group.length)return null;
                    const total=engageList.filter(r=>r.count>=minMentions&&r.priority===priority).length;
                    return <div key={priority}>
                      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
                        <div style={{padding:"2px 12px",background:P_COL[priority],color:C.white,fontSize:9,fontWeight:700,borderRadius:2,textTransform:"uppercase",letterSpacing:1}}>{priority}</div>
                        <span style={{fontSize:9,color:C.muted}}>{group.length} reporter{group.length!==1?"s":""}{total>group.length?" (top "+group.length+" of "+total+")":""}</span>
                      </div>
                      {group.map(rep=>{
                        const artOpen=expEngageArts[rep.name];
                        const rs=reporterStatus[rep.name]||{};const stCol=STATUS_COLORS[rs.status||"No Action"];
                        const fm={};rep.articles.forEach(a=>(a.firms_mentioned||[]).forEach(f=>{const fn=applyFirmAlias(f);fm[fn]=(fm[fn]||0)+1;}));
                        const topFirms=Object.entries(fm).sort((a,b)=>b[1]-a[1]).slice(0,3);
                        return <div key={rep.name} style={{background:C.white,border:"1px solid "+C.border,borderLeft:"3px solid "+(P_COL[rep.priority]||C.muted),borderRadius:3,overflow:"hidden",marginBottom:6}}>
                          <div style={{padding:"8px 10px",background:P_BG[rep.priority]||"#f8f9fb",borderBottom:"1px solid "+C.border,display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                            <div style={{flex:1,minWidth:0}}>
                              <div style={{display:"flex",alignItems:"center",gap:8}}>
                                <div style={{fontSize:12,fontWeight:700,color:C.text}}>{rep.name}</div>
                                <div style={{display:"flex",alignItems:"center",gap:4}}><div style={{width:6,height:6,borderRadius:"50%",background:stCol}}/><span style={{fontSize:8,color:stCol,fontWeight:600}}>{rs.status||"No Action"}</span></div>
                              </div>
                              <div style={{fontSize:9,color:C.muted,marginTop:1}}>{rep.outlets.join(", ")}</div>
                            </div>
                            <div style={{display:"flex",gap:8,flexShrink:0}}>
                              {[["Avg",rep.avg.toFixed?rep.avg.toFixed(1):rep.avg,sentColor(rep.avg)],["Arts",rep.count,C.navy],["Trend",tLabel(rep.trend),tCol(rep.trend)]].map(([lbl,val,col])=><div key={lbl} style={{textAlign:"center"}}><div style={{fontSize:8,color:C.muted,textTransform:"uppercase",letterSpacing:1}}>{lbl}</div><div style={{fontSize:11,fontWeight:700,color:col}}>{val}</div></div>)}
                            </div>
                          </div>
                          <div style={{padding:"8px 10px",background:C.white,display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                            <div><div style={LS}>Recommendation</div><div style={{fontSize:10,color:C.text,lineHeight:1.5}}>{rep.rationale}</div></div>
                            <div><div style={LS}>Top Themes</div><div style={{display:"flex",flexWrap:"wrap",gap:3}}>{rep.topThemes.map(t=><span key={t} style={{padding:"1px 6px",background:"#fff3ec",border:"1px solid "+C.orange+"44",fontSize:9,color:C.orange,borderRadius:2}}>{t}</span>)}</div></div>
                            <div><div style={LS}>Top Firms</div><div style={{display:"flex",flexWrap:"wrap",gap:3}}>{topFirms.map(([f,c])=><span key={f} style={{padding:"1px 6px",background:"#e0f0fa",border:"1px solid "+C.border,fontSize:9,color:C.blueLt,borderRadius:10,fontWeight:600}}>{f} ({c}x)</span>)}</div></div>
                            <div><div style={LS}>Recent Sentiment</div><Bar avg={rep.recentAvg.toFixed?rep.recentAvg.toFixed(2):rep.recentAvg}/></div>
                          </div>
                          {rep.repPieces&&rep.repPieces.length>0&&<div style={{borderTop:"1px solid "+C.border,padding:"7px 10px",background:C.offWhite}}>
                            <div style={LS}>Representative Pieces</div>
                            {rep.repPieces.map(a=>{const sc=SENTIMENT[a.sentiment]||{};return <div key={a.id} style={{padding:"4px 7px",background:C.white,border:"1px solid "+C.border,borderRadius:2,marginBottom:3}}><div style={{display:"flex",alignItems:"center",gap:5}}><div style={{fontSize:10,fontWeight:600,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1}}>{a.headline}</div>{a.url&&<a href={a.url} target="_blank" rel="noreferrer" style={{color:C.blue,fontSize:8,flexShrink:0}}>↗</a>}</div><div style={{fontSize:9,color:C.muted,marginTop:1,display:"flex",gap:5}}><span style={{color:C.blue}}>{applyOutletAlias(a.outlet||"")}</span>{a.pub_date&&<span>{a.pub_date}</span>}<span style={{color:sc.color,fontWeight:600}}>{a.sentiment}</span></div></div>;})}
                          </div>}
                          <div style={{borderTop:"1px solid "+C.border,background:"#fafcff"}}>
                            <button onClick={()=>setExpEngageArts(prev=>({...prev,[rep.name]:!prev[rep.name]}))} style={{width:"100%",padding:"6px 10px",background:"none",border:"none",cursor:"pointer",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                              <span style={{fontSize:9,letterSpacing:2,color:C.muted,textTransform:"uppercase"}}>All Articles ({rep.articles.length})</span>
                              <span style={{fontSize:10,color:C.blue,fontWeight:700}}>{artOpen?"▲":"▼"}</span>
                            </button>
                            {artOpen&&<div style={{padding:"0 10px 10px"}}><ArtList articles={rep.articles} outletAlias={applyOutletAlias}/></div>}
                          </div>
                        </div>;
                      })}
                    </div>;
                  })}
                </div>;
              })()}

              {/* ── QUOTES ── */}
              {aView==="quotes"&&(()=>{
                if(!allQuotes.length) return <div style={{textAlign:"center",padding:"40px 0",color:C.navyLt,fontSize:11,letterSpacing:2,textTransform:"uppercase"}}>No quotes captured yet</div>;
                // qType now filters on effectiveType: All / institutional / external / industry / regulator / analyst
                const filtQ=allQuotes
                  .filter(q=>qType==="All"||q.effectiveType===qType)
                  .filter(q=>qStance==="All"||q.stanceNorm===qStance)
                  .filter(q=>!qFilter||(q.source||"").toLowerCase().includes(qFilter.toLowerCase())||(q.quote||"").toLowerCase().includes(qFilter.toLowerCase())||(q.article?.outlet||"").toLowerCase().includes(qFilter.toLowerCase()))
                  .sort((a,b)=>{
                    if(qSort==="date_asc") return (a.article?.pub_date||"").localeCompare(b.article?.pub_date||"");
                    if(qSort==="stance") return (a.stanceNorm||"").localeCompare(b.stanceNorm||"");
                    return (b.article?.pub_date||"").localeCompare(a.article?.pub_date||"");
                  });
                const topSpeakers=speakerStats.filter(s=>qType==="All"||s.effectiveType===qType).slice(0,15);
                const TYPE_LABELS={"All":"All","institutional":"Institutional","external":"External","industry":"Industry","regulator":"Regulator","analyst":"Analyst"};
                const TYPE_COLS={"All":C.blue,"institutional":"#0057b8","external":"#6b4fa0","industry":C.green,"regulator":"#7b5800","analyst":"#006080"};
                return <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  <div style={{...CARD}}>
                    <div style={{padding:"7px 10px",background:C.navy,borderRadius:"3px 3px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:5}}>
                      <span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Speaker Tracker ({speakerStats.filter(s=>qType==="All"||s.effectiveType===qType).length})</span>
                      <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
                        {Object.keys(TYPE_LABELS).map(t=>{const col=TYPE_COLS[t]||C.blue;const cnt=t==="All"?allQuotes.length:allQuotes.filter(q=>q.effectiveType===t).length;if(t!=="All"&&cnt===0)return null;return <button key={t} onClick={()=>setQType(t)} style={{padding:"2px 8px",background:qType===t?col:C.white,border:"1px solid "+(qType===t?col:C.border),color:qType===t?C.white:C.muted,fontSize:9,cursor:"pointer",borderRadius:2}}>{TYPE_LABELS[t]}{t!=="All"?" ("+cnt+")":""}</button>;})}
                      </div>
                    </div>
                    <div>
                      {topSpeakers.map(s=>{
                        const typeCol=TYPE_COLS[s.effectiveType]||C.muted;
                        return <div key={s.source} style={{display:"grid",gridTemplateColumns:"170px 1fr 50px 50px 50px",alignItems:"center",gap:8,padding:"6px 12px",borderBottom:"1px solid "+C.border,background:C.white}}>
                          <div>
                            <div style={{fontSize:10,fontWeight:700,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.source}</div>
                            <div style={{display:"flex",alignItems:"center",gap:4,marginTop:1}}>
                              <span style={{padding:"1px 5px",background:typeCol+"18",border:"1px solid "+typeCol+"44",fontSize:7,color:typeCol,borderRadius:2,textTransform:"uppercase",letterSpacing:0.5,fontWeight:700}}>{TYPE_LABELS[s.effectiveType]||s.effectiveType}</span>
                              {s.role&&<span style={{fontSize:8,color:C.muted}}>{s.role.replace(/_/g," ")}</span>}
                            </div>
                          </div>
                          <div style={{display:"flex",height:10,borderRadius:2,overflow:"hidden"}}>
                            {s.negative>0&&<div style={{flex:s.negative,background:C.red,opacity:0.75}} title={"Neg: "+s.negative}/>}
                            {s.neutral>0&&<div style={{flex:s.neutral,background:C.muted,opacity:0.4}} title={"Neutral: "+s.neutral}/>}
                            {s.positive>0&&<div style={{flex:s.positive,background:C.green,opacity:0.75}} title={"Pos: "+s.positive}/>}
                          </div>
                          <div style={{textAlign:"center"}}>{s.negative>0&&<span style={{fontSize:9,color:C.red,fontWeight:600}}>{s.negative}✕</span>}</div>
                          <div style={{textAlign:"center"}}>{s.neutral>0&&<span style={{fontSize:9,color:C.muted,fontWeight:600}}>{s.neutral}–</span>}</div>
                          <div style={{textAlign:"center"}}>{s.positive>0&&<span style={{fontSize:9,color:C.green,fontWeight:600}}>{s.positive}✓</span>}</div>
                        </div>;
                      })}
                      {topSpeakers.length===0&&<div style={{padding:"16px",textAlign:"center",color:C.muted,fontSize:10}}>No speakers in this category</div>}
                    </div>
                  </div>
                  <div style={{...CARD}}>
                    <div style={{padding:"7px 10px",background:C.navy,borderRadius:"3px 3px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:5}}>
                      <span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>All Quotes ({filtQ.length})</span>
                      <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
                        {["All","positive","neutral","negative"].map(s=>{const col=s==="positive"?C.green:s==="negative"?C.red:s==="neutral"?C.muted:C.blue;return <button key={s} onClick={()=>setQStance(s)} style={{padding:"2px 8px",background:qStance===s?col:C.white,border:"1px solid "+(qStance===s?col:C.border),color:qStance===s?C.white:(s==="All"?C.muted:col),fontSize:9,cursor:"pointer",borderRadius:2,textTransform:"capitalize"}}>{s}</button>;})}
                        <span style={{color:"#1a4a7a"}}>|</span>
                        {[["date_desc","Newest"],["date_asc","Oldest"],["stance","By Stance"]].map(([k,l])=><button key={k} onClick={()=>setQSort(k)} style={{padding:"2px 8px",background:qSort===k?C.blue:C.white,border:"1px solid "+(qSort===k?C.blue:C.border),color:qSort===k?C.white:C.muted,fontSize:9,cursor:"pointer",borderRadius:2}}>{l}</button>)}
                      </div>
                    </div>
                    <div style={{padding:"7px 10px",background:C.offWhite,borderBottom:"1px solid "+C.border,display:"flex",gap:7,alignItems:"center",flexWrap:"wrap"}}>
                      <input value={qFilter} onChange={e=>setQFilter(e.target.value)} placeholder="Search speaker, quote, outlet..." style={{background:C.white,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"4px 8px",borderRadius:2,outline:"none",width:220}}/>
                      <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
                        {Object.keys(TYPE_LABELS).map(t=>{const col=TYPE_COLS[t]||C.blue;const cnt=t==="All"?allQuotes.length:allQuotes.filter(q=>q.effectiveType===t).length;if(t!=="All"&&cnt===0)return null;return <button key={t} onClick={()=>setQType(t)} style={{padding:"2px 8px",background:qType===t?col:C.white,border:"1px solid "+(qType===t?col:C.border),color:qType===t?C.white:C.muted,fontSize:9,cursor:"pointer",borderRadius:2}}>{TYPE_LABELS[t]}</button>;})}
                      </div>
                    </div>
                    <div>
                      {filtQ.map((q,i)=>{
                        const sc=STANCE_COL[q.stanceNorm]||C.muted;
                        const sb=STANCE_BG[q.stanceNorm]||"#f8f9fb";
                        const typeCol=TYPE_COLS[q.effectiveType]||C.muted;
                        return <div key={i} style={{padding:"8px 12px",borderBottom:"1px solid "+C.border,borderLeft:"3px solid "+sc,background:i%2===0?C.white:C.offWhite}}>
                          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8,marginBottom:4}}>
                            <div style={{flex:1,minWidth:0}}>
                              <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                                <div style={{fontSize:11,fontWeight:700,color:C.text}}>{q.source||"Unknown"}</div>
                                {q.role&&<span style={{padding:"1px 5px",background:C.navyLt,border:"1px solid "+C.border,fontSize:8,color:C.navy,borderRadius:2,textTransform:"uppercase",letterSpacing:0.5}}>{q.role.replace(/_/g," ")}</span>}
                                <span style={{padding:"1px 5px",background:typeCol+"18",border:"1px solid "+typeCol+"44",fontSize:8,color:typeCol,borderRadius:2,fontWeight:600}}>{TYPE_LABELS[q.effectiveType]||q.effectiveType}</span>
                              </div>
                              <div style={{fontSize:9,color:C.muted,marginTop:1}}><span style={{color:C.blue}}>{applyOutletAlias(q.article?.outlet||"")}</span>{q.article?.pub_date&&<span> · {q.article.pub_date}</span>}<span> · {q.article?.reporter}</span></div>
                            </div>
                            {q.stanceNorm&&<span style={{padding:"2px 9px",background:sc+"18",border:"1px solid "+sc+"44",fontSize:8,color:sc,borderRadius:2,textTransform:"uppercase",letterSpacing:1,fontWeight:700,flexShrink:0}}>{q.stanceNorm}</span>}
                          </div>
                          <div style={{fontSize:10,color:C.text,lineHeight:1.6,fontStyle:"italic",background:sb,padding:"5px 8px",borderRadius:2,border:"1px solid "+sc+"22",marginBottom:3}}>{q.quote}</div>
                          <div style={{fontSize:9,color:C.muted,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>From: {q.article?.headline}{q.article?.url&&<a href={q.article.url} target="_blank" rel="noreferrer" style={{color:C.blue,marginLeft:6,fontSize:8}}>↗</a>}</div>
                        </div>;
                      })}
                      {filtQ.length===0&&<div style={{textAlign:"center",padding:"20px",color:C.muted,fontSize:10}}>No quotes match current filters</div>}
                    </div>
                  </div>
                </div>;
              })()}

              {/* ── ALIASES ── */}
              {aView==="aliases"&&<div style={{display:"flex",flexDirection:"column",gap:12}}>
                {/* Auto-suggestions */}
                {pendingSuggestions.total>0&&<div style={{...CARD}}>
                  <div style={{padding:"7px 10px",background:"#003a1a",borderRadius:"3px 3px 0 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <span style={{fontSize:9,letterSpacing:2,color:"#7ad6a0",textTransform:"uppercase",fontWeight:700}}>Auto-detected Variants ({pendingSuggestions.total})</span>
                    <span style={{fontSize:9,color:"#7ad6a0"}}>Accept to merge · Dismiss to ignore</span>
                  </div>
                  {["firms","outlets"].map(type=>{
                    const list=pendingSuggestions[type];if(!list.length)return null;
                    return <div key={type}>
                      <div style={{padding:"5px 12px",background:"#f0faf5",borderBottom:"1px solid "+C.border,fontSize:9,letterSpacing:2,color:"#1a7a4a",textTransform:"uppercase",fontWeight:600}}>{type} — {list.length} suggestion{list.length!==1?"s":""}</div>
                      {list.map(s=><div key={s.variant+s.canonical} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",borderBottom:"1px solid "+C.border,background:C.white}}>
                        <div style={{flex:1,display:"flex",alignItems:"center",gap:8,minWidth:0}}>
                          <span style={{fontSize:11,color:C.text,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.variant}</span>
                          <span style={{fontSize:10,color:C.muted,flexShrink:0}}>→</span>
                          <span style={{fontSize:11,color:C.blue,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.canonical}</span>
                        </div>
                        <span style={{padding:"1px 6px",background:s.confidence==="high"?"#e8f7ee":"#fdf8ec",border:"1px solid "+(s.confidence==="high"?C.green+"44":"#e6c84a"),fontSize:8,color:s.confidence==="high"?C.green:"#b08000",borderRadius:2,textTransform:"uppercase",letterSpacing:0.5,fontWeight:700,flexShrink:0}}>{s.confidence}</span>
                        <button onClick={()=>acceptSuggestion(type,s.variant,s.canonical)} style={{padding:"3px 10px",background:C.green,color:C.white,border:"none",fontSize:9,cursor:"pointer",borderRadius:2,fontWeight:600,flexShrink:0}}>Accept</button>
                        <button onClick={()=>dismissSuggestion(type,s.variant,s.canonical)} style={{padding:"3px 8px",background:C.white,color:C.muted,border:"1px solid "+C.border,fontSize:9,cursor:"pointer",borderRadius:2,flexShrink:0}}>Dismiss</button>
                      </div>)}
                    </div>;
                  })}
                </div>}
                {pendingSuggestions.total===0&&results.length>0&&<div style={{...CARD,padding:"14px 16px",fontSize:10,color:C.muted}}>No variant names detected. Suggestions appear automatically when similar firm or outlet names are found across articles.</div>}

                {/* Manual entry */}
                <div style={{...CARD}}>
                  <div style={{padding:"7px 10px",borderBottom:"1px solid "+C.border,background:C.navy,borderRadius:"3px 3px 0 0"}}><span style={{fontSize:9,letterSpacing:2,color:"#7aaed6",textTransform:"uppercase",fontWeight:700}}>Manual Aliases</span></div>
                  <div style={{padding:"9px 12px",background:C.offWhite,borderBottom:"1px solid "+C.border,fontSize:9,color:C.muted,lineHeight:1.7}}>Map a variant name to a canonical form. Applied in all analytics views and Excel export without modifying stored article data.</div>
                  <div style={{padding:"10px 12px",background:C.white,borderBottom:"1px solid "+C.border}}>
                    <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
                      <select value={aliasInput.type} onChange={e=>setAliasInput(p=>({...p,type:e.target.value}))} style={{background:C.offWhite,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"4px 8px",borderRadius:2,outline:"none"}}>
                        <option value="firms">Firm</option><option value="outlets">Outlet</option>
                      </select>
                      <input value={aliasInput.from} onChange={e=>setAliasInput(p=>({...p,from:e.target.value}))} placeholder="Variant name..." onKeyDown={e=>e.key==="Enter"&&addAlias()} style={{background:C.offWhite,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"4px 8px",borderRadius:2,outline:"none",width:160}}/>
                      <span style={{fontSize:11,color:C.muted}}>→</span>
                      <input value={aliasInput.to} onChange={e=>setAliasInput(p=>({...p,to:e.target.value}))} placeholder="Canonical name..." onKeyDown={e=>e.key==="Enter"&&addAlias()} style={{background:C.offWhite,border:"1px solid "+C.border,color:C.text,fontSize:10,padding:"4px 8px",borderRadius:2,outline:"none",width:185}}/>
                      <button onClick={addAlias} disabled={!aliasInput.from.trim()||!aliasInput.to.trim()} style={{padding:"4px 14px",background:aliasInput.from.trim()&&aliasInput.to.trim()?C.navyMid:"#ccc",color:C.white,border:"none",fontSize:10,cursor:aliasInput.from.trim()&&aliasInput.to.trim()?"pointer":"not-allowed",fontWeight:600,borderRadius:2}}>Add</button>
                    </div>
                  </div>
                  {Object.keys(aliases.firms||{}).length===0&&Object.keys(aliases.outlets||{}).length===0
                    ?<div style={{padding:"20px",textAlign:"center",color:C.muted,fontSize:10}}>No aliases defined yet</div>
                    :["firms","outlets"].map(type=>{const entries=Object.entries(aliases[type]||{});if(!entries.length)return null;return <div key={type}><div style={{padding:"6px 12px",background:C.offWhite,borderBottom:"1px solid "+C.border,fontSize:9,letterSpacing:2,color:C.muted,textTransform:"uppercase"}}>{type}</div>{entries.map(([from,to])=><div key={from} style={{display:"flex",alignItems:"center",gap:10,padding:"7px 12px",borderBottom:"1px solid "+C.border,background:C.white}}><span style={{fontSize:11,color:C.text,minWidth:140}}>{from}</span><span style={{fontSize:11,color:C.muted}}>→</span><span style={{fontSize:11,color:C.blue,fontWeight:600,flex:1}}>{to}</span><button onClick={()=>removeAlias(type,from)} style={{background:"none",border:"1px solid "+C.border,color:C.muted,cursor:"pointer",fontSize:9,borderRadius:2,padding:"2px 7px"}}>Remove</button></div>)}</div>;})}
                </div>
              </div>}

            </>
          }
        </>}

      </div>
    </div>
  );
}
