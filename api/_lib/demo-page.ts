// The demo tour: one self-contained page. Every person, photo, event and detail here is made up.
// Keep it that way: never paste real classmates, venues, payment details or photos into this file.

const HEAD = (title: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${title}</title><link rel="icon" href="/favicon.png">
<link href="https://api.fontshare.com/v2/css?f[]=boska@500,600&f[]=switzer@400,500,600&display=swap" rel="stylesheet">
<style>
:root{--bg:hsl(42 30% 96%);--fg:hsl(30 14% 13%);--card:hsl(43 40% 99%);--line:hsl(40 13% 83%);--muted:hsl(30 8% 36%);--green:hsl(156 30% 25%);--on:hsl(42 38% 98%);--soft:hsl(38 34% 89%);--gold:#c08a1e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 Switzer,system-ui,sans-serif}
h1,h2,h3{font-family:Boska,Georgia,serif;line-height:1.2;margin:0 0 10px}h1{font-size:clamp(28px,4.5vw,42px)}h2{font-size:27px}h3{font-size:19px}
p{margin:0 0 14px;max-width:66ch}button,input,select,textarea{font:inherit;color:inherit}a{color:var(--green)}
:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
.btn{display:inline-block;border:1px solid var(--green);background:var(--green);color:var(--on);border-radius:8px;padding:9px 18px;font-weight:600;cursor:pointer;min-height:44px}
.btn.alt{background:transparent;color:var(--green)}.muted{color:var(--muted);font-size:14px}
input,select,textarea{border:1px solid var(--line);background:var(--card);border-radius:8px;padding:9px 12px;min-height:44px;max-width:100%}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px}
`;

export function renderGate(message: string | null): string {
  return `${HEAD("Class site demo")}
main{max-width:460px;margin:12vh auto;padding:0 20px}form{display:grid;gap:12px;margin:20px 0}input{font-size:20px;letter-spacing:.08em;text-transform:uppercase;width:100%}
.msg{border:1px solid var(--gold);background:var(--soft);border-radius:8px;padding:10px 14px}
</style></head><body><main><h1>Look around a class reunion site</h1>
<p>This demo shows the site the Balboa High School Class of 1987 built, filled with a made-up class. Enter the access code you were given.</p>
${message ? `<p class="msg" role="alert">${message}</p>` : ""}
<form method="post" action="/demo"><label for="code">Access code</label><input id="code" name="code" required maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false">
<button class="btn">Open the demo</button></form>
<p class="muted">No code, or it ended? Ask the '87 classmate who told you about this.</p></main></body></html>`;
}

const NAV: [string, string][] = [["welcome", "Welcome"], ["planner", "Reunion planner"], ["yearbook", "Yearbook"], ["directory", "Directory"], ["media", "Media"], ["memory", "In Memory"], ["organizers", "Organizer tools"], ["build", "Build your own"]];

export function renderTour(): string {
  return `${HEAD("Demo: Sample High School, Class of 1988")}
.bar{background:var(--green);color:var(--on);padding:8px 20px;font-size:14px;text-align:center}
.shell{display:grid;grid-template-columns:210px minmax(0,1fr);max-width:1160px;margin:0 auto;min-height:92vh}
nav{border-right:1px solid var(--line);padding:24px 14px 24px 20px}nav b{font-family:Boska,Georgia,serif;font-size:19px;display:block;line-height:1.2;margin-bottom:16px}
nav button{display:block;width:100%;text-align:left;border:0;background:none;padding:9px 12px;border-radius:8px;cursor:pointer;min-height:42px;white-space:nowrap}
nav button:hover{background:var(--soft)}nav button[aria-current=page]{background:var(--green);color:var(--on);font-weight:600}
main{padding:32px 36px 60px;min-width:0}section[hidden]{display:none}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:18px;margin:18px 0}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:0 0 16px}
.why{border-top:1px solid var(--line);margin-top:28px;padding-top:16px}
.chip{border:1px solid var(--line);background:var(--card);border-radius:8px;padding:8px 14px;cursor:pointer;min-height:42px}.chip[aria-pressed=true]{background:var(--green);color:var(--on);border-color:var(--green)}
.days{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:12px 0}.day{border:1px solid var(--line);background:var(--card);border-radius:8px;padding:10px 4px;text-align:center;cursor:pointer}.day strong{display:block}.day[aria-pressed=true]{background:var(--green);color:var(--on)}
.ev{display:flex;gap:12px;justify-content:space-between;align-items:center;border-top:1px solid var(--line);padding:12px 0}.ev p{margin:0}.ev button{flex:none}
.book{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:16px;background:#fffdf6;color:#2b2723;border:1px solid var(--line);padding:22px;border-radius:4px}
.por{border:0;background:none;padding:0;cursor:pointer;text-align:center;font-size:14px;position:relative}.por svg{width:100%;display:block}.stamp{position:absolute;right:4px;top:6px;background:var(--gold);color:#201500;font-size:12px;font-weight:600;padding:1px 6px;transform:rotate(-6deg)}
.old svg{filter:grayscale(1)}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px 12px 10px 0;border-bottom:1px solid var(--line);vertical-align:top}.scroll{overflow-x:auto}
.media{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}.media figure{margin:0}.media svg{width:100%;display:block;border-radius:6px}figcaption{font-size:14px;margin-top:4px}
blockquote{margin:0 0 14px;padding:0 0 14px;border-bottom:1px solid var(--line)}blockquote p{margin:0}
.toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:var(--fg);color:var(--bg);padding:10px 18px;border-radius:8px;opacity:0;transition:opacity .2s;pointer-events:none;width:max-content;max-width:92vw}.toast.on{opacity:1}
li{margin-bottom:8px;max-width:66ch}ol,ul{padding-left:22px}
@media(max-width:760px){.shell{display:block}nav{border:0;border-bottom:1px solid var(--line);padding:14px 16px 8px;position:sticky;top:0;background:var(--bg);z-index:2}nav b{margin-bottom:8px}nav div{display:flex;overflow-x:auto;gap:4px}nav button{width:auto;flex:none}main{padding:24px 18px 50px}.book{padding:14px;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}}
@media(prefers-reduced-motion:reduce){.toast{transition:none}}
</style></head><body>
<div class="bar">Demo. Everyone here is made up, and nothing you do is saved.</div>
<div class="shell"><nav aria-label="Demo screens"><b>Sample High School<br>Class of 1988</b><div>${NAV.map(([id, label]) => `<button data-go="${id}">${label}</button>`).join("")}</div></nav>
<main tabindex="-1">

<section id="welcome"><h1>One home for your class</h1>
<p>The Balboa High School Class of 1987 built a site to find classmates, plan a 40th reunion and keep the yearbook alive. This is the same idea with a pretend class, so you can try it and decide if you'd like one for yours.</p>
<p><button class="btn" data-go="planner">Start the tour</button></p>
<div class="cols"><div><h3>Find each other</h3><p>Classmates sign in by claiming their name from the class list. The directory shows contact details only to classmates who are signed in.</p></div>
<div><h3>Plan together</h3><p>Everyone marks the days they're in town and the events they like. The site shows which days suit the most people.</p></div>
<div><h3>Remember</h3><p>The yearbook, reunion photos and In Memory pages live in one place, long after the reunion weekend.</p></div>
<div><h3>Share the work</h3><p>A few organizers approve photos, answer requests and hand events to volunteer leads.</p></div></div></section>

<section id="planner" hidden><h2>Reunion planner</h2><p>Pick the days you'd be in town, then the events you'd join. The totals change as you go.</p>
<h3>Which days are you there?</h3><div class="days" id="days"></div><p id="best" aria-live="polite"></p>
<div class="card" id="events"></div>
<div class="why"><h3>Why it helps</h3><p>Organizers stop chasing answers by email. They can see the best day, who's coming and which event still needs a lead.</p></div></section>

<section id="yearbook" hidden><h2>Yearbook</h2><p>Flip between the 1988 portraits and a later reunion. Tap a classmate for their card.</p>
<div class="row"><button class="chip" data-book="old" aria-pressed="true">1988 yearbook</button><button class="chip" data-book="new" aria-pressed="false">30th reunion</button><button class="chip" id="stamps" aria-pressed="true">Show who's coming</button></div>
<div class="book old" id="book"></div><div id="pcard" aria-live="polite" style="margin-top:16px"></div>
<div class="why"><h3>Why it helps</h3><p>People recognize a face from school faster than a married name on a list. Your own scanned yearbook pages go here.</p></div></section>

<section id="directory" hidden><h2>Class directory</h2><p>Only signed-in classmates see this. Each person edits their own entry and can hide their phone or hometown.</p>
<div class="row"><label for="find">Find a classmate</label><input id="find" type="search" placeholder="Name or town"></div>
<div class="scroll"><table><thead><tr><th>Name</th><th>Lives in</th><th>Email</th><th>Phone</th></tr></thead><tbody id="dir"></tbody></table></div></section>

<section id="media" hidden><h2>Media</h2><p>Classmates send in old photos and video links. Nothing shows until an organizer approves it.</p>
<div class="row" id="albums"></div><div class="media" id="grid"></div>
<p style="margin-top:20px"><button class="btn" id="send">Send in a sample photo</button></p></section>

<section id="memory" hidden><h2>In Memory</h2><p>Each classmate who has passed away has a page with a portrait, photos and words from friends. Organizers approve every post first.</p>
<div class="cols"><div class="card"><div id="memp" style="max-width:190px"></div><h3 style="margin-top:12px">Orrin Tamsworth</h3><p class="muted">Class of 1988. A made-up classmate.</p></div>
<div><h3>Words from classmates</h3><blockquote><p>He saved me a seat on the bus every morning for three years.</p><span class="muted">Junia P.</span></blockquote><blockquote><p>Best trumpet in the band, and he knew it.</p><span class="muted">Cassius B.</span></blockquote>
<p class="muted">Signed-in classmates can add their own words and photos.</p></div></div></section>

<section id="organizers" hidden><h2>Organizer tools</h2><p>What a small team sees after signing in. Try approving something.</p>
<div class="cols"><div class="card"><h3>Waiting for approval</h3><div id="queue"></div></div><div class="card"><h3>Event leads</h3><div id="leads"></div></div></div>
<div class="card"><h3>Recent changes</h3><ul id="log"><li>Junia Pell marked Leopold Vance attending</li><li>Cassius Bray approved a photo in Media</li></ul></div>
<div class="why"><h3>Why it helps</h3><p>Every change is logged, so organizers can share the work without stepping on each other.</p></div></section>

<section id="build" hidden><h2>Build your own</h2><p>Your class would run its own copy, with its own data. Nothing is shared with the '87 site.</p>
<h3>What you'd need</h3><ul><li><strong>Someone comfortable with websites,</strong> or an AI assistant and some patience, to set it up and look after it.</li><li><strong>Hosting and a database.</strong> We use Vercel and Supabase. Both have free plans, which may be enough for one class. Check their current limits and terms.</li><li><strong>Your own web address,</strong> usually a yearly fee.</li><li><strong>A class list</strong> to check names against, and two or three organizers.</li><li><strong>Yearbook scans and photos</strong> you have permission to use.</li></ul>
<h3>How it would go</h3><ol><li>Agree on organizers and what you want first. The class list and planner are a good start.</li><li>Set up your own hosting, database and address.</li><li>Put in your school, colors, dates and class list.</li><li>Test it with a few classmates before you invite everyone.</li></ol>
<h3>Protect your classmates</h3><p>Keep contact details behind sign-in, let people hide what they don't want shown, and never put the class list in public code.</p>
<div class="card"><h3>Interested?</h3><p style="margin:0">Talk to the '87 classmate who gave you your access code. They can tell you how we did it and what we'd do differently.</p></div></section>
</main></div><div class="toast" role="status" id="toast"></div>
<script>
(function(){
var P=[["Junia Pell","Tacoma, WA",1],["Cassius Bray","Mobile, AL",1],["Leopold Vance","Boise, ID",1],["Marisol Quill","San Antonio, TX",0],["Desmond Farrow","Toledo, OH",1],["Wilhelmina Oake","Portland, ME",0],["Tobias Lark","Reno, NV",1],["Odette Marsh","Savannah, GA",1],["Rufus Penhallow","Duluth, MN",0]];
var SKIN=["#f0c9a4","#c98f62","#8d5a3a","#e3b081","#6f4530"],HAIR=["#2c211b","#6b3f22","#b98a45","#171515","#8a4b2c"],BACK=["#9db7c4","#c5b48f","#a9bb9c","#c3a4a0"];
function $(i){return document.getElementById(i)}
function face(i,later){var s=SKIN[i%5],h=later&&i%2?"#a8a39c":HAIR[(i*3+1)%5],b=BACK[i%4],c=later?"#4f6f8f":"#26384d",big=i%3===0,long=[0,3,5,7].indexOf(i)>=0;
return '<svg viewBox="0 0 120 150" role="img" aria-label="Drawn portrait"><rect width="120" height="150" fill="'+b+'"/>'+(long?'<path d="M27 62Q27 22 60 22T93 62V108H27Z" fill="'+h+'"/>':'')+'<path d="M10 150Q14 112 60 110T110 150Z" fill="'+c+'"/><path d="M49 92h22v22q-11 10-22 0z" fill="'+s+'"/><ellipse cx="60" cy="70" rx="25" ry="31" fill="'+s+'"/><path d="M34 64Q'+(big?'28 24 60 26':'36 32 60 32')+'T86 64Q80 46 60 47T34 64Z" fill="'+h+'"/><circle cx="51" cy="70" r="2.6" fill="#231a15"/><circle cx="69" cy="70" r="2.6" fill="#231a15"/><path d="M51 84Q60 92 69 84" fill="none" stroke="#231a15" stroke-width="2.4" stroke-linecap="round"/></svg>'}
var tt;function toast(m){$("toast").textContent=m;$("toast").classList.add("on");clearTimeout(tt);tt=setTimeout(function(){$("toast").classList.remove("on")},2600)}
function email(n){return n.split(" ")[0].toLowerCase()+"@example.com"}
function phone(i){return "555-010"+i}

function check(s){fetch("/demo?check="+s,{cache:"no-store"}).then(function(r){return r.ok?r.json():null}).then(function(j){if(j&&!j.ok)location.reload()}).catch(function(){})}
var ids=[].map.call(document.querySelectorAll("main>section"),function(s){return s.id}),cur="welcome";
function show(id,first){if(ids.indexOf(id)<0)id="welcome";cur=id;ids.forEach(function(x){$(x).hidden=x!==id});
document.querySelectorAll("nav button").forEach(function(b){if(b.dataset.go===id){b.setAttribute("aria-current","page");if(innerWidth<=760)b.parentNode.scrollLeft=b.offsetLeft-40}else b.removeAttribute("aria-current")});
if(!first){scrollTo(0,0);document.querySelector("main").focus({preventScroll:true})}if(!first||id!=="welcome")check(id)}
document.addEventListener("click",function(e){var b=e.target.closest("[data-go]");if(b){if(location.hash.slice(1)===b.dataset.go)show(b.dataset.go);else location.hash=b.dataset.go}});
addEventListener("hashchange",function(){show(location.hash.slice(1))});
setInterval(function(){if(!document.hidden)check(cur)},60000);

var D=[["Wed","14",3],["Thu","15",5],["Fri","16",7],["Sat","17",7],["Sun","18",4]],mine={};
function days(){$("days").innerHTML=D.map(function(d,i){return '<button class="day" aria-pressed="'+!!mine[i]+'" data-day="'+i+'">'+d[0]+'<strong>Jun '+d[1]+'</strong>'+(d[2]+(mine[i]?1:0))+' here</button>'}).join("");
var t=D.map(function(d,i){return d[2]+(mine[i]?1:0)}),m=Math.max.apply(0,t),b=D.filter(function(d,i){return t[i]===m}).map(function(d){return d[0]});$("best").innerHTML="<strong>Best for the group: "+b.join(" and ")+"</strong>, with "+m+" classmates in town."}
$("days").onclick=function(e){var b=e.target.closest("[data-day]");if(b){var i=b.dataset.day;mine[i]=!mine[i];days();$("days").children[i].focus()}};
var E=[["Welcome picnic","Thu, noon",6,"Odette Marsh"],["Class dinner and dance","Sat, 7 PM",8,"Cassius Bray"],["Morning hike","Sun, 8 AM",3,null]],join={};
function events(){$("events").innerHTML="<h3>Events</h3>"+E.map(function(v,i){return '<div class="ev"><p><strong>'+v[0]+'</strong><br><span class="muted">'+v[1]+". "+(v[2]+(join[i]?1:0))+" going. "+(v[3]?"Lead: "+v[3]:"Needs a lead")+'</span></p><button class="chip" data-ev="'+i+'" aria-pressed="'+!!join[i]+'">'+(join[i]?"You're in":"Join")+"</button></div>"}).join("")}
$("events").onclick=function(e){var b=e.target.closest("[data-ev]");if(b){var i=b.dataset.ev;join[i]=!join[i];events();document.querySelector('[data-ev="'+i+'"]').focus()}};

var book="old",st=true;
function draw(){$("book").className="book "+book;$("book").innerHTML=P.map(function(p,i){return '<button class="por" data-p="'+i+'">'+face(i,book==="new")+(st&&p[2]?'<span class="stamp">Coming</span>':"")+p[0]+"</button>"}).join("")}
document.querySelectorAll("[data-book]").forEach(function(b){b.onclick=function(){book=b.dataset.book;document.querySelectorAll("[data-book]").forEach(function(x){x.setAttribute("aria-pressed",x===b)});draw()}});
$("stamps").onclick=function(){st=!st;this.setAttribute("aria-pressed",st);draw()};
$("book").onclick=function(e){var b=e.target.closest("[data-p]");if(b){var i=+b.dataset.p,p=P[i];$("pcard").innerHTML='<div class="card"><h3>'+p[0]+'</h3><p style="margin:0">'+p[1]+"<br>"+email(p[0])+"<br>"+(p[2]?"Coming to the reunion":"Hasn't answered yet")+"</p></div>";$("pcard").scrollIntoView({block:"nearest"})}};

function dir(){var q=$("find").value.trim().toLowerCase(),r=P.map(function(p,i){return[p,i]}).filter(function(x){return(x[0][0]+" "+x[0][1]).toLowerCase().indexOf(q)>=0});$("dir").innerHTML=r.map(function(x){return "<tr><td><strong>"+x[0][0]+"</strong></td><td>"+x[0][1]+"</td><td>"+email(x[0][0])+"</td><td>"+(x[1]%4===3?'<span class="muted">Hidden</span>':phone(x[1]))+"</td></tr>"}).join("")||'<tr><td colspan="4">No classmate matches that.</td></tr>'}
$("find").oninput=dir;

var A=["All","School days","Graduation","Reunions"],alb="All",M=[["Pep rally, fall 1987","School days"],["Beach day","School days"],["Caps in the air","Graduation"],["Procession","Graduation"],["20th reunion picnic","Reunions"],["30th reunion dinner","Reunions"]];
function scene(i){var s=["#e0a458","#7fb2c9","#8c9fc4","#c98a7a","#93b58b","#59527d"][i%6],g=["#8a5a3a","#ead9a8","#45614f","#5b4a45","#5f8357","#2f2b45"][i%6],o="";for(var k=0;k<5;k++){var x=30+k*35,y=84-(k*7+i*5)%16;o+='<circle cx="'+x+'" cy="'+y+'" r="9" fill="'+SKIN[(k+i)%5]+'"/><path d="M'+(x-14)+" 128q0-32 14-32t14 32z\\" fill=\\""+["#26384d","#9b3d36","#e8dfc9","#3f6b57"][(k+i)%4]+'"/>';if(i%6===2)o+='<path d="M'+(x-13)+" "+(y-38)+"l13-6 13 6-13 6z\\" fill=\\"#1d2a3a\\"/>"}return '<svg viewBox="0 0 200 128" role="img" aria-label="Drawn sample photo"><rect width="200" height="128" fill="'+s+'"/><rect y="98" width="200" height="30" fill="'+g+'"/>'+o+"</svg>"}
function media(){$("albums").innerHTML=A.map(function(a){return '<button class="chip" data-a="'+a+'" aria-pressed="'+(a===alb)+'">'+a+"</button>"}).join("");$("grid").innerHTML=M.map(function(m,i){return[m,i]}).filter(function(x){return alb==="All"||x[0][1]===alb}).map(function(x){return "<figure>"+scene(x[1])+"<figcaption>"+x[0][0]+"</figcaption></figure>"}).join("")}
$("albums").onclick=function(e){var b=e.target.closest("[data-a]");if(b){alb=b.dataset.a;media();document.querySelector('[data-a="'+alb+'"]').focus()}};

var Q=[["Photo for Media","Homecoming float, from Tobias Lark",["Homecoming float","School days"]],["New name","Philippa Stroud asks to join the class list",null]],sent=false;
function queue(){$("queue").innerHTML=Q.map(function(q,i){return '<div class="ev" style="display:block"><p><strong>'+q[0]+'</strong><br><span class="muted">'+q[1]+'</span></p><div class="row" style="margin:10px 0 0"><button class="chip" data-ok="'+i+'">Approve</button><button class="chip" data-no="'+i+'">Turn down</button></div></div>'}).join("")||"<p>All done. Nothing is waiting.</p>"}
$("queue").onclick=function(e){var b=e.target.closest("[data-ok],[data-no]");if(!b)return;var ok="ok" in b.dataset,q=Q.splice(+(ok?b.dataset.ok:b.dataset.no),1)[0];if(ok&&q[2]){M.push(q[2]);media()}var l=document.createElement("li");l.textContent="You "+(ok?"approved":"turned down")+": "+q[1];$("log").prepend(l);queue();toast(ok&&q[2]?"Approved. It now shows in Media.":ok?"Approved":"Turned down")};
$("send").onclick=function(){if(sent){toast("Your sample photo was already sent");return}sent=true;Q.push(["Photo for Media","Your sample photo",["Your sample photo","School days"]]);queue();toast("Sent. Approve it in Organizer tools.")};
$("leads").innerHTML=E.map(function(v){return '<div class="ev"><p><strong>'+v[0]+'</strong><br><span class="muted">'+(v[3]||"No lead yet")+"</span></p></div>"}).join("");
$("memp").innerHTML='<div style="filter:grayscale(1)">'+face(12,false)+"</div>";
days();events();draw();dir();media();queue();show(location.hash.slice(1)||"welcome",true);
})();
</script></body></html>`;
}
