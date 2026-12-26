/* ROKARO: optional analytics. Basic Consent Mode, no Google tag before opt-in. */
(function(){
'use strict';
const ID='G-KPXWTR4GPV', KEY='rokaro.analytics.consent.v1', TTL=180*86400000, DISABLE='ga-disable-'+ID;
const DENIED={analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'};
const GRANTED=Object.assign({},DENIED,{analytics_storage:'granted'});
let active=false,started=false,choice=null,banner,manage,focusBefore;
window[DISABLE]=true;
function readChoice(){
 try{const x=JSON.parse(localStorage.getItem(KEY)||'null');
 if(x&&['granted','denied'].includes(x.value)&&Number.isFinite(x.expires)&&x.expires>Date.now())return x.value;
 if(x)localStorage.removeItem(KEY);}catch(_){}
 return null;
}
function save(value){try{localStorage.setItem(KEY,JSON.stringify({value,expires:Date.now()+TTL}));}catch(_){}}
function clearCookies(){
 const paths=new Set(['/','/rokaro/','/rokaro',location.pathname,location.pathname.replace(/\/[^/]*$/,'/')]);
 for(const n of ['_ga','_ga_'+ID.slice(2)])for(const p of paths)for(const d of ['','; Domain='+location.hostname,'; Domain=.'+location.hostname])
 document.cookie=n+'=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path='+p+d+'; SameSite=Lax; Secure';
}
function path(p){return p.replace(/\/index\.html$/,'/').replace(/^\/rokaro$/,'/rokaro/');}
function page(){return location.origin+path(location.pathname);}
function referrer(){try{if(!document.referrer)return '';const r=new URL(document.referrer);return r.origin===location.origin?r.origin+path(r.pathname):r.origin+'/';}catch(_){return '';}}
function send(name,params){
 if(!active||window[DISABLE]||typeof window.gtag!=='function')return;
 window.gtag('event',name,Object.assign({send_to:ID,page_location:page(),page_referrer:referrer()},params||{}));
}
function start(){
 if(started||choice!=='granted')return;
 started=active=true;window[DISABLE]=false;
 window.dataLayer=window.dataLayer||[];
 window.gtag=function(){window.dataLayer.push(arguments);};
 window.gtag('consent','default',DENIED);
 window.gtag('consent','update',GRANTED);
 window.gtag('js',new Date());
 window.gtag('config',ID,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,allow_interest_groups:false,cookie_domain:location.hostname,cookie_path:'/rokaro/',cookie_expires:15552000,cookie_update:false,cookie_flags:'SameSite=Lax;Secure',page_location:page(),page_referrer:referrer()});
 send('page_view');
 const s=document.createElement('script');s.async=true;s.id='rokaro-google-analytics';s.src='https://www.googletagmanager.com/gtag/js?id='+ID;document.head.appendChild(s);
}
function stop(){
 active=false;window[DISABLE]=true;
 if(started&&typeof window.gtag==='function')window.gtag('consent','update',DENIED);
 clearCookies();if(started)location.reload();
}
function close(){banner.hidden=true;banner.classList.remove('rokaro-consent-floating');document.body.classList.remove('rokaro-consent-open');if(focusBefore&&focusBefore.isConnected)focusBefore.focus();focusBefore=null;manage.setAttribute('aria-expanded','false');}
function show(focus){focusBefore=focus?document.activeElement:null;banner.classList.toggle('rokaro-consent-floating',!!focus);banner.hidden=false;document.body.classList.add('rokaro-consent-open');manage.setAttribute('aria-expanded','true');if(focus)banner.querySelector('button').focus();}
function choose(v){choice=v;save(v);if(v==='granted')start();else stop();close();}
function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;}
function ui(){
 banner=el('aside','rokaro-consent');banner.id='rokaro-consent-panel';banner.hidden=true;banner.setAttribute('aria-label','Postavke privatnosti');
 const h=el('h2','','Postavke privatnosti'),p=el('p','','Uz vašu privolu TWISTEDBIKE koristi Google Analytics za mjerenje posjeta i interakcija na ROKARO stranicama. Analitički kolačići nisu nužni; možete ih odbiti bez ograničenja korištenja weba. Ne koristimo ih za personalizirano oglašavanje.');
 const link=el('a','rokaro-consent-privacy','Politika privatnosti');link.href='/rokaro/privatnost/#web';
 const actions=el('div','rokaro-consent-actions'),reject=el('button','','Odbij analitiku'),accept=el('button','','Prihvati analitiku');
 reject.type=accept.type='button';reject.addEventListener('click',()=>choose('denied'));accept.addEventListener('click',()=>choose('granted'));
 actions.append(reject,accept);banner.append(h,p,link,actions);const hero=document.querySelector(".qr-conversion main .hero");if(hero)hero.after(banner);else document.body.appendChild(banner);
 manage=el('button','rokaro-privacy-settings','Postavke privatnosti');manage.type='button';manage.setAttribute('aria-controls',banner.id);manage.setAttribute('aria-expanded','false');manage.addEventListener('click',()=>show(true));
 const f=document.querySelector('footer');(f&&(f.querySelector('.footer-legal')||f.querySelector('nav[aria-label="Poveznice i pravne informacije"]')||f.querySelector('.container')||f)||document.body).appendChild(manage);
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>document.documentElement.style.setProperty('--rokaro-consent-height',banner.hidden?'0px':Math.ceil(banner.getBoundingClientRect().height)+'px')).observe(banner);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!banner.hidden&&choice!==null)close();});
}
function position(a){
 if(['mobile-menu','header','hero-primary','hero-secondary','hero-messenger','hero-price','hero-shortcut','pdf-download','mobile-sticky'].includes(a.dataset.cta))return a.dataset.cta;
 for(const [s,n] of [['footer','footer'],['header','header'],['#kontakt','contact'],['.hero','hero'],['.package','birthday_package'],['#suradnja','partnership'],['#format','format'],['#dogadanja','events']])if(a.closest(s))return n;
 return 'content';
}
function trackLink(e){
 if(!active||window[DISABLE])return;
 const a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;
 const raw=a.getAttribute('href')||'',p={cta_position:position(a)};
 if(/^mailto:/i.test(raw))return send('email_click',p);
 if(/^tel:/i.test(raw))return send('phone_click',p);
 let u;try{u=new URL(raw,location.href);}catch(_){return;}
 if(u.origin==='https://m.me'&&u.pathname==='/rokaro.info')return send('messenger_click',p);
 if(u.origin!==location.origin)return;
 if(a.dataset.cta==='hero-shortcut'&&['rodendani','family_day','agencije'].includes(a.dataset.service)){p.service_name=a.dataset.service;return send('service_shortcut_click',p);}
 if(a.dataset.cta==='hero-price')return send('birthday_price_click',p);
 if(/\/ROKARO_B2B_Prezentacija\.pdf$/i.test(u.pathname))return send('b2b_pdf_click',p);
 const card=a.closest('.package');
 if(card&&path(location.pathname)==='/rokaro/rodendani/'&&u.hash==='#kontakt'){
 const name=((card.querySelector('.tag')||{}).textContent||'').trim().toLowerCase();
 if(['standard','premium','ultimate'].includes(name))p.package_name=name;
 return send('birthday_package_click',p);}
 if(u.hash==='#kontakt')send('contact_click',p);
}
function trackVideo(){
 const v=document.getElementById('rokaro-video');if(!v)return;
 let announced=false,complete=false,fromStart=false,last=0;
 function observe(){
 if(!active||window[DISABLE]||v.paused||v.seeking||!Number.isFinite(v.duration))return;
 const t=v.currentTime,wrapped=last>v.duration*0.9&&t<1;
 if(!announced){announced=true;send('video_start',{video_name:'rokaro_hero'});}
 if(!complete&&fromStart&&(wrapped||t>=Math.max(0,v.duration-0.2))){complete=true;send('video_complete',{video_name:'rokaro_hero'});}
 if(t<=1||wrapped)fromStart=true;last=t;
 }
 v.addEventListener('playing',observe);v.addEventListener('timeupdate',observe);
 v.addEventListener('ended',()=>{if(active&&!window[DISABLE]&&fromStart&&!complete){complete=true;send('video_complete',{video_name:'rokaro_hero'});}});
 v.addEventListener('seeking',()=>{fromStart=false;});
}
function init(){
 choice=readChoice();ui();document.addEventListener('click',trackLink,true);trackVideo();
 if(choice==='granted')start();else{clearCookies();if(choice===null)show(false);}
 window.addEventListener('storage',e=>{if(e.key!==KEY&&e.key!==null)return;const next=readChoice();if(next===choice)return;choice=next;if(next==='granted'){start();close();}else{stop();if(next===null)show(false);else close();}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&choice==='granted'&&readChoice()!=='granted'){choice=null;stop();show(false);}});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();