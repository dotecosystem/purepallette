const year=document.getElementById("year");if(year)year.textContent=String(new Date().getFullYear());
const menu=document.getElementById("menu"),nav=document.getElementById("nav");
if(menu&&nav){menu.addEventListener("click",()=>{const open=nav.classList.toggle("open");menu.classList.toggle("open",open);menu.setAttribute("aria-expanded",String(open));menu.setAttribute("aria-label",open?"Close menu":"Open menu")});nav.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>{nav.classList.remove("open");menu.classList.remove("open");menu.setAttribute("aria-expanded","false")}))}
const progress=document.getElementById("progress"),header=document.querySelector(".header");
function scrollUI(){const y=window.scrollY,max=document.documentElement.scrollHeight-window.innerHeight;if(progress)progress.style.width=(max>0?y/max*100:0)+"%";if(header)header.classList.toggle("scrolled",y>25)}
window.addEventListener("scroll",scrollUI,{passive:true});scrollUI();
const items=document.querySelectorAll(".reveal");if("IntersectionObserver"in window){const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add("visible");io.unobserve(e.target)}}),{threshold:.1});items.forEach((el,i)=>{el.style.transitionDelay=Math.min(i%4*70,210)+"ms";io.observe(el)})}else items.forEach(el=>el.classList.add("visible"));
