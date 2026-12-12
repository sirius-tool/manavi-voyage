const {neon}=require('@neondatabase/serverless');const c=require('crypto');
const sql=neon(process.env.DATABASE_URL),S=process.env.AUTH_SECRET;
const SUBJ=['国語','数学','英語','化学','生物','物理','歴史','地理','公共・政経','保健','家庭','その他','課題'];
const BAD=/ちんこ|ちんぽ|まんこ|おっぱい|セックス|エロ|えろ|殺|ころす|死ね|fuck|shit|sex|porn|kill/i;
const mac=p=>c.createHmac('sha256',S).update(p).digest('base64url');
const sign=u=>{const p=Buffer.from(JSON.stringify({u,e:Date.now()+2592e6})).toString('base64url');return p+'.'+mac(p)};
const ver=t=>{try{const[p,s]=t.split('.');if(s!==mac(p))return;const o=JSON.parse(Buffer.from(p,'base64url'));return o.e>Date.now()?o.u:null}catch{}};
const hash=(pw,s=c.randomBytes(16).toString('hex'))=>s+':'+c.scryptSync(pw,s,32).toString('hex');
const chk=(pw,h)=>{try{return c.timingSafeEqual(Buffer.from(hash(pw,h.split(':')[0])),Buffer.from(h))}catch{return false}};
const DAY=/^\d{4}-\d\d-\d\d$/;
module.exports=async(req,res)=>{
const b=req.body||{},a=b.a,ok=d=>res.status(200).json(d),ng=m=>res.status(400).json({error:m});
try{
if(a==='reg'){
 if(!/^\w{1,8}$/.test(b.id||''))return ng('IDは8文字以内の英数字と_のみです');
 if(!/^[\x21-\x7e]{6,64}$/.test(b.pw||''))return ng('パスワードは英数字・記号の6〜64文字です');
 const r=await sql`insert into users(id,pw) values(${b.id},${hash(b.pw)}) on conflict do nothing returning id`;
 return r.length?ok({token:sign(b.id)}):ng('このIDは既に使われています')}
if(a==='login'){
 const r=await sql`select pw from users where id=${b.id||''}`;
 return r.length&&chk(b.pw||'',r[0].pw)?ok({token:sign(b.id)}):ng('IDまたはパスワードが違います')}
const u=ver(b.t||'');if(!u)return res.status(401).json({error:'login'});
if(a==='me')return ok({me:(await sql`select id,coalesce(name,'') name,coalesce(bio,'') bio,goal from users where id=${u}`)[0]});
if(a==='prof'){const n=(b.name||'').trim(),bio=(b.bio||'').trim();
 if(!n||n.length>20)return ng('ユーザー名は1〜20文字です');if(bio.length>100)return ng('プロフィールは100字以内です');
 if(BAD.test((n+bio).replace(/\s/g,'')))return ng('不適切な語句が含まれています');
 await sql`update users set name=${n},bio=${bio} where id=${u}`;return ok({})}
if(a==='pw'){const r=await sql`select pw from users where id=${u}`;
 if(!chk(b.old||'',r[0].pw))return ng('現在のパスワードが違います');
 if(!/^[\x21-\x7e]{6,64}$/.test(b.new||''))return ng('パスワードは英数字・記号の6〜64文字です');
 await sql`update users set pw=${hash(b.new)} where id=${u}`;return ok({})}
if(a==='goal'){const g=Math.max(0,Math.min(10080,b.goal|0));await sql`update users set goal=${g} where id=${u}`;return ok({})}
if(a==='mats')return ok({mats:await sql`select subject,name from materials where uid=${u}`});
if(a==='addmat'){const n=(b.name||'').trim();
 if(!SUBJ.includes(b.subject)||b.subject==='課題'||!n||n.length>50)return ng('不正な入力です');
 await sql`insert into materials(uid,subject,name) values(${u},${b.subject},${n}) on conflict do nothing`;return ok({})}
if(a==='rec'){const m=b.minutes|0,mt=(b.material||'').slice(0,100);
 if(!SUBJ.includes(b.subject)||!DAY.test(b.day||'')||m<1||m>1440)return ng('不正な入力です');
 const s=await sql`select coalesce(sum(minutes),0)::int m from records where uid=${u} and day=${b.day}`;
 if(s[0].m+m>1440)return ng('1日の勉強時間が24時間を超えてしまいます');
 await sql`insert into records(uid,subject,material,minutes,day) values(${u},${b.subject},${mt},${m},${b.day})`;return ok({})}
if(a==='recs'){if(!DAY.test(b.from||''))return ng('bad');
 return ok({recs:await sql`select id,subject,material,minutes,day::text day from records where uid=${u} and day>=${b.from} order by day desc,id desc`})}
if(a==='del'){await sql`delete from records where id=${b.id|0} and uid=${u}`;return ok({})}
if(a==='tl')return ok({tl:await sql`select r.subject,r.material,r.minutes,r.day::text day,coalesce(nullif(u.name,''),u.id) name from records r join users u on u.id=r.uid order by r.id desc limit 50`});
if(a==='gcreate'){const r=await sql`insert into games(black) values(${u}) returning id`;return ok({id:r[0].id})}
if(a==='gjoin'){const id=b.id|0;await sql`update games set white=${u} where id=${id} and white is null and black<>${u}`;
 const r=await sql`select black,white from games where id=${id}`;
 return r.length&&(r[0].black===u||r[0].white===u)?ok({id}):ng('参加できません（部屋が無い／満員）')}
if(a==='gget'){const r=await sql`select g.black,g.white,g.moves,ub.name bn,uw.name wn from games g left join users ub on ub.id=g.black left join users uw on uw.id=g.white where g.id=${b.id|0}`;
 if(!r.length)return ng('部屋が見つかりません');const g=r[0];
 return ok({black:g.black,white:g.white,bn:g.bn||g.black,wn:g.white?(g.wn||g.white):'',moves:g.moves})}
if(a==='gmove'||a==='gundo'){const id=b.id|0,g=(await sql`select black,white,moves from games where id=${id}`)[0];
 if(!g)return ng('部屋が見つかりません');const n=g.moves.length;if(b.n!==n)return ng('盤面が更新されました');
 if(a==='gmove'){const x=b.x|0,y=b.y|0;
  if(!g.white||(n%2?g.white:g.black)!==u||x<0||x>14||y<0||y>14||g.moves.some(m=>m[0]===x&&m[1]===y))return ng('置けません');
  await sql`update games set moves=moves||${JSON.stringify([[x,y]])}::jsonb where id=${id} and jsonb_array_length(moves)=${n}`}
 else{if(!n||((n-1)%2?g.white:g.black)!==u)return ng('自分の直前の手だけ戻せます');
  await sql`update games set moves=moves-${n-1}::int where id=${id} and jsonb_array_length(moves)=${n}`}
 return ok({})}
return ng('unknown')}catch(e){console.error(e);res.status(500).json({error:'サーバーエラー'})}};
