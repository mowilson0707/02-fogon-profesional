'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const ROOT=__dirname, DATA=path.resolve(process.env.DATA_DIR||path.join(ROOT,'data')), DB=path.join(DATA,'restaurant.json'), UPLOAD=path.join(DATA,'uploads');
const password=process.env.ADMIN_PASSWORD||'', port=Number(process.env.PORT||3000), host=process.env.HOST||'127.0.0.1';
if(password.length<16||/change-me|replace-this/i.test(password)){console.error('Set ADMIN_PASSWORD (16+ characters, unique) in .env.');process.exit(1);}
const catalog=JSON.parse(fs.readFileSync(path.join(ROOT,'catalog.json'),'utf8'));
const menu=new Map(catalog.items.map(x=>[x.id,x]));
const settings=catalog.settings, types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png'};
fs.mkdirSync(UPLOAD,{recursive:true,mode:0o700});
if(!fs.existsSync(DB))fs.writeFileSync(DB,JSON.stringify({gallery:catalog.gallery,reservations:[],orders:[]},null,2),{mode:0o600});
const read=()=>JSON.parse(fs.readFileSync(DB,'utf8'));
function write(d){const tmp=DB+'.tmp';fs.writeFileSync(tmp,JSON.stringify(d,null,2),{mode:0o600});fs.renameSync(tmp,DB);}
function send(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
const error=(res,status,message)=>send(res,status,{error:message});
const hash=v=>crypto.createHash('sha256').update(v).digest();
const failures=new Map(), requests=new Map();
function limited(map,key,max,ms){const now=Date.now();for(const [k,v] of map)if(v.until<=now)map.delete(k);const entry=map.get(key);if(!entry&&map.size>=2000)return true;if(entry?.count>=max)return true;map.set(key,{count:(entry?.count||0)+1,until:entry?.until||now+ms});return false;}
function admin(req,res){const ip=req.socket.remoteAddress||'unknown';const auth=req.headers.authorization||'';if(limited(failures,ip,20,600000)){error(res,429,'Demasiados intentos. Intenta más tarde.');return false;}if(!auth.startsWith('Bearer ')||!crypto.timingSafeEqual(hash(auth.slice(7)),hash(password))){error(res,401,'Contraseña incorrecta.');return false;}failures.delete(ip);return true;}
function validText(v,max,min=1){return typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max;}
const txt=v=>typeof v==='string'?v.trim():'';
const maxImage=5*1024*1024,maxUpload=Math.ceil(maxImage*4/3)+8192;
async function body(req,limit=16384){if(!req.headers['content-type']?.startsWith('application/json'))throw Object.assign(Error('Se requiere JSON.'),{status:415});if(Number(req.headers['content-length']||0)>limit)throw Object.assign(Error('Solicitud demasiado grande.'),{status:413});const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>limit)throw Object.assign(Error('Solicitud demasiado grande.'),{status:413});chunks.push(chunk);}try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw Object.assign(Error('Solicitud inválida.'),{status:400});}}
function imageType(b){if(b.length>16&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';if(b.length>16&&b[0]===255&&b[1]===216&&b[2]===255)return 'jpg';if(b.length>16&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'webp';return null;}
function serve(res,file){const type=types[path.extname(file)];if(!type||!fs.existsSync(file)||!fs.statSync(file).isFile())return error(res,404,'No encontrado.');res.writeHead(200,{'Content-Type':type,'Cache-Control':type.startsWith('image/')?'public, max-age=3600':'no-cache'});fs.createReadStream(file).pipe(res);}
function todayBogota(){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function contact(d){return validText(d.name,90,2)&&validText(d.phone,32,7)&&/^[+()\d\s-]{7,32}$/.test(d.phone.trim())&&d.consent===true;}
function reference(){return crypto.randomUUID();}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
 try{
  const u=new URL(req.url,'http://localhost'), p=decodeURIComponent(u.pathname), method=req.method;
  if(method==='GET'&&p==='/api/health')return send(res,200,{ok:true});
  if(method==='GET'&&p==='/api/gallery')return send(res,200,read().gallery);
  if(method==='POST'&&p==='/api/gallery'){
   if(!admin(req,res))return;const v=await body(req,maxUpload);
   if(!validText(v.alt,180)||!validText(v.caption||' ',100,0)||typeof v.image!=='string'||! /^[A-Za-z0-9+/]+={0,2}$/.test(v.image))return error(res,400,'Añade una imagen y descripción alternativa válidas.');
   const b=Buffer.from(v.image,'base64'),ext=imageType(b);if(!ext||b.length>maxImage)return error(res,400,'Solo JPG, PNG o WebP de hasta 5 MB.');
   const d=read();if(d.gallery.length>=80)return error(res,409,'Máximo 80 fotos.');
   const id=reference(),file=id+'.'+ext,item={id,url:'/uploads/'+file,alt:txt(v.alt),caption:txt(v.caption)};
   fs.writeFileSync(path.join(UPLOAD,file),b,{flag:'wx',mode:0o600});try{d.gallery.unshift(item);write(d);}catch(e){fs.unlinkSync(path.join(UPLOAD,file));throw e;}return send(res,201,item);
  }
  if(/^\/api\/gallery\/[a-zA-Z0-9-]{1,80}$/.test(p)&&['DELETE','PATCH'].includes(method)){
   if(!admin(req,res))return;let v;if(method==='PATCH'){v=await body(req);if(!validText(v.alt,180)||!validText(v.caption||' ',100,0))return error(res,400,'Descripción inválida.');}
   const id=p.split('/').pop(),d=read(),item=d.gallery.find(x=>x.id===id);if(!item)return error(res,404,'Foto no encontrada.');
   if(method==='PATCH'){item.alt=txt(v.alt);item.caption=txt(v.caption);write(d);return send(res,200,item);}
   d.gallery=d.gallery.filter(x=>x.id!==id);write(d);if(item.url.startsWith('/uploads/'))fs.rmSync(path.join(UPLOAD,path.basename(item.url)),{force:true});return send(res,200,{ok:true});
  }
  if(method==='POST'&&['/api/reservations','/api/orders'].includes(p)){
   if(limited(requests,req.socket.remoteAddress||'unknown',30,600000))return error(res,429,'Demasiadas solicitudes. Intenta más tarde.');
   const v=await body(req);if(!contact(v))return error(res,400,'Nombre, teléfono y autorización requeridos.');
   const d=read(),key=p.endsWith('orders')?'orders':'reservations';if(d[key].length>=5000)return error(res,503,'Contacta al restaurante directamente.');
   const item={id:reference(),createdAt:new Date().toISOString(),status:'pending',name:txt(v.name),phone:txt(v.phone)};
   if(key==='reservations'){
    const g=Number(v.guests),date=txt(v.date),time=txt(v.time);
    const today=todayBogota(),max=new Date(today+'T12:00:00Z');max.setUTCDate(max.getUTCDate()+90);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date||date<today||date>max.toISOString().slice(0,10)||!settings.reservationTimes.includes(time)||!Number.isInteger(g)||g<1||g>12||!validText(v.notes||' ',300,0))return error(res,400,'Fecha, hora o número de personas no válido.');
    if(date===today){const now=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());if(time<=now)return error(res,400,'Selecciona una hora futura.');}
    Object.assign(item,{date,time,guests:g,notes:txt(v.notes)});
   } else {
    if(!['pickup','delivery'].includes(v.fulfillment)||!['cash','card_on_receipt','payment_link'].includes(v.payment)||!Array.isArray(v.items)||v.items.length===0||v.items.length>24||!validText(v.notes||' ',300,0))return error(res,400,'Pedido inválido.');
    if(v.fulfillment==='delivery'&&!validText(v.address,180,5))return error(res,400,'Indica una dirección de entrega.');
    const seen=new Set(),items=[];let subtotal=0;
    for(const row of v.items){if(!row||!menu.has(row.id)||seen.has(row.id)||!Number.isInteger(row.qty)||row.qty<1||row.qty>20)return error(res,400,'Producto o cantidad inválida.');const product=menu.get(row.id);if(product.alcohol)return error(res,400,'Las bebidas alcohólicas son solo para consumo en el local en esta demo.');seen.add(row.id);items.push({id:product.id,name:product.name,qty:row.qty,price:product.price});subtotal+=product.price*row.qty;}
    const delivery=v.fulfillment==='delivery'?settings.deliveryFee:0;
    Object.assign(item,{fulfillment:v.fulfillment,address:v.fulfillment==='delivery'?txt(v.address):'',payment:v.payment,items,subtotal,deliveryFee:delivery,total:subtotal+delivery,notes:txt(v.notes),paymentStatus:'pending'});
   }
   d[key].unshift(item);write(d);return send(res,201,{id:item.id,status:item.status,total:item.total,paymentStatus:item.paymentStatus});
  }
  if(method==='GET'&&p==='/api/admin'){if(!admin(req,res))return;return send(res,200,read());}
  const m=p.match(/^\/api\/admin\/(reservations|orders)\/([a-f0-9-]{36})$/);
  if(m&&['PATCH','DELETE'].includes(method)){
   if(!admin(req,res))return;let v;if(method==='PATCH'){v=await body(req);if(!['pending','confirmed','completed','cancelled'].includes(v.status))return error(res,400,'Estado inválido.');}
   const d=read(),item=d[m[1]].find(x=>x.id===m[2]);if(!item)return error(res,404,'Solicitud no encontrada.');
   if(method==='DELETE'){d[m[1]]=d[m[1]].filter(x=>x.id!==m[2]);write(d);return send(res,200,{ok:true});}
   item.status=v.status;if(m[1]==='orders'&&v.paymentStatus!==undefined){if(!['pending','paid','refunded'].includes(v.paymentStatus))return error(res,400,'Estado de pago inválido.');item.paymentStatus=v.paymentStatus;}write(d);return send(res,200,{ok:true});
  }
  if(method!=='GET')return error(res,405,'Método no permitido.');
  if(/^\/uploads\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(p))return serve(res,path.join(UPLOAD,path.basename(p)));
  const file=p==='/'?'index.html':p.slice(1);
  if(!/^(index\.html|privacy\.html|admin\.html|catalog\.json|css\/[a-z-]+\.css|js\/[a-z-]+\.js|assets\/[a-z0-9-]+\.(webp|png))$/.test(file))return error(res,404,'No encontrado.');
  return serve(res,path.join(ROOT,file));
 }catch(e){if(!res.headersSent){if(e.status)return error(res,e.status,e.message);console.error(e.message);error(res,500,'Error del servidor.');}else res.end();}
});
server.requestTimeout=30000;server.headersTimeout=15000;server.listen(port,host,()=>console.log('Website: http://localhost:'+port+'  Admin: /admin.html'));
