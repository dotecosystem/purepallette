const config=window.PUREPALLETTE||{};
const menu=document.querySelector('.menu-toggle'),nav=document.querySelector('.nav');
if(menu&&nav){menu.addEventListener('click',()=>{nav.classList.toggle('open');menu.setAttribute('aria-expanded',nav.classList.contains('open'));});}
document.querySelectorAll('[data-year]').forEach(el=>el.textContent=new Date().getFullYear());
function fill(selector,value,fallback){document.querySelectorAll(selector).forEach(el=>{el.textContent=value||fallback;});}
fill('[data-phone]',config.phoneDisplay,'Business phone to be added');
document.querySelectorAll('[data-phone]').forEach(el=>{if(config.whatsapp)el.href='tel:+'+config.whatsapp;});fill('[data-email]',config.email,'Business email to be added');fill('[data-area]',config.serviceArea,'Service area to be confirmed');fill('[data-hours]',config.workingHours,'Business hours to be confirmed');fill('[data-footer-area]',config.serviceArea,'Service area to be updated');
document.querySelectorAll('[data-footer-phone]').forEach(el=>{if(config.phoneDisplay)el.textContent=config.phoneDisplay;});
document.querySelectorAll('[data-footer-email]').forEach(el=>{if(config.email){el.textContent=config.email;el.href='mailto:'+config.email;}});

/* Always-visible WhatsApp enquiry shortcut */
if(config.whatsapp){
  const wa=document.createElement('a');
  wa.className='whatsapp-float';
  wa.href='https://wa.me/'+config.whatsapp+'?text='+encodeURIComponent('Hello PurePallette, I would like to enquire about your cleaning services.');
  wa.target='_blank'; wa.rel='noopener';
  wa.setAttribute('aria-label','Enquire with PurePallette on WhatsApp');
  wa.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.3-4.7A8.5 8.5 0 1 1 20.5 11.8Z"/><path d="M8.7 8.1c.2-.4.4-.4.7-.4h.5c.2 0 .3.1.4.4l.7 1.7c.1.2 0 .4-.1.6l-.5.6c-.2.2-.2.4 0 .6.5.8 1.2 1.4 2 1.8.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.2.3.4 0 .3-.2 1.1-.7 1.5-.5.4-1.1.6-1.8.4-1-.2-2.2-.8-3.4-1.9-1-.9-1.8-2.1-2-3.1-.2-.8 0-1.6.4-2.1Z"/></svg><span>Enquire on WhatsApp</span>';
  document.body.appendChild(wa);
}
const instagramLink=document.querySelector('[data-instagram-link]');
if(instagramLink){
  if(config.instagram){instagramLink.href=config.instagram.startsWith('http')?config.instagram:'https://instagram.com/'+config.instagram.replace(/^@/,'');instagramLink.target='_blank';instagramLink.rel='noopener';}
  else instagramLink.addEventListener('click',e=>{e.preventDefault();});
}

const form=document.querySelector('#contactForm');
if(form){
 const preset=new URLSearchParams(location.search).get('service');if(preset){for(const o of form.elements.service.options){if(o.text.toLowerCase()===preset.toLowerCase()){o.selected=true;break;}}}
 const status=form.querySelector('.form-status');
 const btn=form.querySelector('button[type="submit"]');
 const sbReady=()=>!!(config.supabaseUrl&&config.supabaseAnonKey);
 const waReady=()=>!!(config.whatsapp&&/^\d{10,15}$/.test(config.whatsapp));
 async function saveToSupabase(row){
  const url=config.supabaseUrl.replace(/\/+$/,'')+'/rest/v1/'+(config.supabaseTable||'enquiries');
  const res=await fetch(url,{method:'POST',keepalive:true,headers:{'Content-Type':'application/json','apikey':config.supabaseAnonKey,'Authorization':'Bearer '+config.supabaseAnonKey,'Prefer':'return=minimal'},body:JSON.stringify(row)});
  if(!res.ok)throw new Error('Supabase '+res.status);
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const d=new FormData(form);
  if(d.get('website')){return;} /* honeypot: bots fill this hidden field */
  const clean=k=>String(d.get(k)||'').trim();
  const row={name:clean('name'),phone:clean('phone'),email:clean('email')||null,service:clean('service'),location:clean('location')||null,message:clean('message')||null,source_page:location.pathname.split('/').pop()||'index.html'};
  const lines=['Hello PurePallette, I would like to enquire about a cleaning service.','',`Name: ${row.name}`,`Phone: ${row.phone}`,`Email: ${row.email||'Not provided'}`,`Service: ${row.service}`,`Location: ${row.location||'Not provided'}`,`Details: ${row.message||'Not provided'}`];
  const wantWA=waReady()&&config.openWhatsappAfterSave!==false;
  /* open WhatsApp immediately (inside the tap) so mobile pop-up blockers allow it */
  if(wantWA){window.open('https://wa.me/'+config.whatsapp+'?text='+encodeURIComponent(lines.join('\n')),'_blank','noopener');}
  if(!sbReady()){
   status.textContent=wantWA?'WhatsApp opened with your enquiry. Review the message and press Send to complete it.':'Enquiry channel is not configured yet. Please call us directly.';
   return;
  }
  btn.disabled=true;status.textContent='Sending your enquiry…';
  try{
   await saveToSupabase(row);
   form.reset();
   status.textContent=wantWA?'Thank you! Your enquiry is saved. Press Send in WhatsApp to chat with us directly.':'Thank you! Your enquiry has been received. We will contact you shortly.';
  }catch(err){
   console.warn('Enquiry save failed',err);
   status.textContent=wantWA?'We could not save online, but WhatsApp is open — please press Send there.':'Sorry, something went wrong. Please call or WhatsApp us directly.';
  }finally{btn.disabled=false;}
 });
}

/* Home hero: automatic five-scene visual rotation */
const heroSlide=document.querySelector('[data-hero-slideshow]');
if(heroSlide){
 const slides=[
  'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=2200&q=90',
  'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=2200&q=90',
  'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=2200&q=90',
  'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=2200&q=90',
  'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=2200&q=90'
 ];
 let currentSlide=0;
 slides.forEach(url=>{const preload=new Image();preload.src=url;});
 const count=document.querySelector('[data-slide-count]');
 heroSlide.style.backgroundImage=`url("${slides[0]}")`;
 window.setInterval(()=>{
   currentSlide=(currentSlide+1)%slides.length;
   heroSlide.style.opacity='0.18';
   window.setTimeout(()=>{
     heroSlide.style.backgroundImage=`url("${slides[currentSlide]}")`;
     heroSlide.style.opacity='1';
     if(count)count.textContent=String(currentSlide+1).padStart(2,'0')+' / 05';
   },420);
 },5500);
}

const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('visible');observer.unobserve(entry.target);}}),{threshold:.12});
document.querySelectorAll('.reveal').forEach(el=>observer.observe(el));