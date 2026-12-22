'use strict';
(() => {
 document.documentElement.classList.add('js');
 const cfg=window.RESTAURANT_CONFIG, $=id=>document.getElementById(id), money=n=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(n);
 const state=new Map(); let server=false;const phone=String(cfg.whatsapp||'').replace(/\D/g,'');
 const wa=(message)=>phone?('https://wa.me/'+phone+'?text='+encodeURIComponent(message)):null;
 document.querySelectorAll('[data-whatsapp]').forEach(a=>{const link=wa(a.dataset.whatsapp);if(link)a.href=link;else{a.href='#contacto';a.textContent=a.dataset.demoLabel||'Ver contacto';}});
 document.querySelectorAll('[data-map]').forEach(a=>{try{const u=new URL(cfg.mapUrl);if(u.protocol==='https:')a.href=u.href;}catch{}});
 const nav=$('nav-toggle'), links=$('nav-links');
 nav?.addEventListener('click',()=>{const expand=nav.getAttribute('aria-expanded')!=='true';nav.setAttribute('aria-expanded',String(expand));links.classList.toggle('open',expand);});
 links?.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav?.setAttribute('aria-expanded','false');links.classList.remove('open');}));
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav?.getAttribute('aria-expanded')==='true'){nav.setAttribute('aria-expanded','false');links.classList.remove('open');nav.focus();}});
 if(!$('order-form'))return;
 const status=$('connection-status'), products=new Map([...document.querySelectorAll('[data-add]')].map(b=>[b.dataset.add,{name:b.dataset.name,price:Number(b.dataset.price)}]));
 function announce(node,msg){node.textContent=msg;}
 function update(){
  const cart=$('cart-items'),total=$('total'),fulfillment=$('fulfillment').value;cart.replaceChildren();let sub=0;
  for(const [id,qty] of state){const prod=products.get(id),li=document.createElement('li'),label=document.createElement('span'),group=document.createElement('div');
   label.textContent=prod.name+' × '+qty+' — '+money(prod.price*qty);group.className='quantity';sub+=prod.price*qty;
   for(const [delta,symbol] of [[-1,'−'],[1,'+']]){const b=document.createElement('button');b.type='button';b.textContent=symbol;b.className='qty';b.setAttribute('aria-label',(delta<0?'Quitar ':'Añadir ')+prod.name);b.disabled=delta>0&&qty>=20;
     b.addEventListener('click',()=>{const n=qty+delta;if(n<=0)state.delete(id);else state.set(id,n);update();const selector='[data-add="'+id+'"]';const replacement=document.querySelector('[data-cart-id="'+id+'"][data-delta="'+delta+'"]');(replacement&&!replacement.disabled?replacement:document.querySelector(selector))?.focus();});b.dataset.cartId=id;b.dataset.delta=String(delta);group.append(b);}
   li.append(label,group);cart.append(li);
  }
  if(!state.size){const li=document.createElement('li');li.textContent='Tu pedido está vacío. Añade algo del menú.';cart.append(li);}
  const count=[...state.values()].reduce((n,q)=>n+q,0);if($('menu-cart-count'))$('menu-cart-count').textContent=count?count+' producto(s) en tu pedido':'Tu pedido está vacío';
  const fee=fulfillment==='delivery'&&state.size?cfg.deliveryFee:0;$('subtotal').textContent=money(sub);$('delivery-fee').textContent=money(fee);total.textContent=money(sub+fee);
  $('address-wrap').hidden=fulfillment!=='delivery';$('address').required=fulfillment==='delivery';
 }
 document.querySelectorAll('[data-add]').forEach(b=>b.addEventListener('click',()=>{const n=state.get(b.dataset.add)||0;if(n>=20){announce($('cart-status'),'Máximo 20 unidades por producto.');return;}state.set(b.dataset.add,n+1);update();announce($('cart-status'),b.dataset.name+' añadido al pedido.');}));
 $('fulfillment').addEventListener('change',update);update();
 const date=$('date');const bogota=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());date.min=bogota;const max=new Date(bogota+'T12:00:00Z');max.setUTCDate(max.getUTCDate()+90);date.max=max.toISOString().slice(0,10);
 async function request(endpoint,data){const r=await fetch('./api/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await r.json();if(!r.ok)throw Error(result.error||'No se pudo registrar.');return result;}
 async function connect(){try{const r=await fetch('./api/health',{cache:'no-store',signal:AbortSignal.timeout(3500)});server=r.ok&&(await r.json()).ok===true;}catch{server=false;}
  status.textContent=server?'Solicitudes recibidas por el restaurante; confirmación manual.':phone?'Pedidos y reservas por WhatsApp; confirmación manual.':'Modo demostración: no se envían ni se almacenan solicitudes en el sitio estático.';
  if(server)refreshGallery();return server;
 }
 const labelPayment={cash:'Efectivo al recibir o recoger',card_on_receipt:'Tarjeta al recibir o recoger (por confirmar)',payment_link:'Solicitar enlace de pago seguro'};
 function staticSend(node,msg){const url=wa(msg);if(!url){announce(node,'Demostración: solicitud preparada. No se envió, no se reservó y no se cobró.');return;}node.replaceChildren(document.createTextNode('Solicitud preparada. '));const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Enviar por WhatsApp';node.append(a);}
 $('reservation-form').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget, out=$('reservation-status'), btn=f.querySelector('[type=submit]'), v=Object.fromEntries(new FormData(f));v.guests=Number(v.guests);v.consent=v.consent==='on';
  btn.disabled=true;try{if(server){const r=await request('reservations',v);announce(out,'Solicitud recibida: '+r.id.slice(0,8)+'. El restaurante te contactará para confirmar disponibilidad.');f.reset();}
   else staticSend(out,'Hola, quisiera solicitar una reserva en '+cfg.name+'. Fecha: '+v.date+' '+v.time+'; personas: '+v.guests+'; nombre: '+v.name+'; teléfono: '+v.phone+'; notas: '+(v.notes||'—'));
  }catch(err){announce(out,'No se pudo registrar: '+err.message+' Intenta de nuevo o contacta al restaurante.');}finally{btn.disabled=false;}
 });
 $('order-form').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget,out=$('order-status'),btn=f.querySelector('[type=submit]');if(!state.size){announce(out,'Añade al menos un producto del menú.');return;}
  const v=Object.fromEntries(new FormData(f));v.consent=v.consent==='on';v.items=[...state].map(([id,qty])=>({id,qty}));btn.disabled=true;
  try{if(server){const r=await request('orders',v);announce(out,'Pedido recibido: '+r.id.slice(0,8)+'. Total estimado: '+money(r.total)+'. Pendiente de confirmación. No se ha cobrado.');state.clear();f.reset();update();}
   else staticSend(out,'Hola, quisiera pedir en '+cfg.name+': '+[...state].map(([id,q])=>q+' × '+products.get(id).name).join(', ')+'. '+(v.fulfillment==='delivery'?'Domicilio a '+v.address:'Recoger en el local')+'; pago: '+labelPayment[v.payment]+'; nombre: '+v.name+'; teléfono: '+v.phone+'; notas: '+(v.notes||'—')+'. Total estimado: '+$('total').textContent);
  }catch(err){announce(out,'No se pudo registrar: '+err.message+' Intenta de nuevo o contacta al restaurante.');}finally{btn.disabled=false;}
 });
 let gallerySignature=null;
 async function refreshGallery(){try{const r=await fetch('./api/gallery',{cache:'no-store'});if(!r.ok)return;const data=await r.json(),s=JSON.stringify(data);if(s===gallerySignature)return;gallerySignature=s;const container=$('gallery-grid');container.replaceChildren();for(const photo of data){const fig=document.createElement('figure'),img=document.createElement('img');img.src=photo.url.startsWith('/uploads/')?photo.url:photo.url;img.alt=photo.alt;img.loading='lazy';fig.append(img);if(photo.caption){const cap=document.createElement('figcaption');cap.textContent=photo.caption;fig.append(cap);}container.append(fig);}if(!data.length){const p=document.createElement('p');p.textContent='Pronto compartiremos nuevas fotos.';container.append(p);}}catch{}}
 if(location.protocol!=='file:')connect().then(on=>{if(on)setInterval(refreshGallery,10000);}).finally(()=>{document.querySelectorAll('#reservation-form button[type=submit],#order-form button[type=submit]').forEach(b=>b.disabled=false);});else {status.textContent='Vista local: no se envían solicitudes. Abre con Live Server o Node.js.';document.querySelectorAll('#reservation-form button[type=submit],#order-form button[type=submit]').forEach(b=>b.disabled=false);}
})();
