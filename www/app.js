window.onunhandledrejection = e => console.error(e.reason);
window.onerror = m => alert('Error: ' + m);
let replying = null, editing = null;
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const urls = new Map();
let uid, cur, room, online = {}, typingTimer, lastTyping = 0;
const show = id => ['auth','home','chat'].forEach(s => $(s).hidden = s !== id);
const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
const check = ({data, error}) => { if (error) { alert(error.message); throw error; } return data; };
const status = () => { $('status').textContent = cur && online[cur.other_id] ? 'online' : 'offline'; };

$('login').onclick = async () => {
  try { check(await sb.auth.signInWithPassword({email:$('email').value.trim(), password:$('pass').value})); await start(); }
  catch (e) { console.error(e); }
};
$('register').onclick = async () => {
  const username = $('uname').value.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return alert('Username: 3-20, a-z 0-9 _');
  const {data, error} = await sb.auth.signUp({email:$('email').value, password:$('pass').value, options:{data:{username}}});
  if (error) return alert(error.message.includes('Database') ? 'Username shayad pehle se liya hua hai' : error.message);
  data.session ? start() : alert('Email confirm karke login karein');
};

async function start() {
  const {data:{session}} = await sb.auth.getSession();
  if (!session) return show('auth');
  uid = session.user.id;
  const p = check(await sb.from('profiles').select().eq('id', uid).single());
  $('me').textContent = '@' + p.username;
  await sb.realtime.setAuth();
  await sb.removeAllChannels();
  const presence = sb.channel('online', {config:{private:true, presence:{key:uid}}});
  presence.on('presence', {event:'sync'}, () => { online = presence.presenceState(); status(); })
    .subscribe(s => { if (s === 'SUBSCRIBED') presence.track({}); });
  sb.channel('db')
    .on('postgres_changes', {event:'*', schema:'public', table:'messages'}, refresh)
    .on('postgres_changes', {event:'*', schema:'public', table:'chat_members'}, ({new:r}) => { if (r.user_id !== uid) refresh(); })
    .subscribe(s => { if (s === 'SUBSCRIBED') refresh(); });
  show('home'); list();
}
const refresh = () => cur ? load() : list();

async function list() {
  if ($('search').value) return;
  const rows = check(await sb.rpc('my_chats'));
  $('chats').replaceChildren(...rows.map(c => {
    const b = el('button', `@${c.username}${c.unread ? ` (${c.unread})` : ''}\n${(c.last || '').slice(0,40)}`);
    b.style.whiteSpace = 'pre-line'; b.onclick = () => open(c); return b;
  }));
}
$('search').oninput = async () => {
  const q = $('search').value.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!$('search').value) return list();
  if (!q) return;
  const rows = check(await sb.from('profiles').select().ilike('username', q + '%').neq('id', uid).limit(20));
  $('chats').replaceChildren(...rows.map(p => {
    const b = el('button', `@${p.username} ${p.bio}`);
    b.onclick = async () => { const chat_id = check(await sb.rpc('start_chat', {other:p.id})); $('search').value = ''; open({chat_id, other_id:p.id, username:p.username}); };
    return b;
  }));
};

function open(c) {
  cur = c; reset(); $('title').textContent = '@' + c.username; $('msgs').replaceChildren(); show('chat'); status();
  room = sb.channel('chat:' + c.chat_id, {config:{private:true}});
  room.on('broadcast', {event:'typing'}, () => { $('status').textContent = 'typing…'; clearTimeout(typingTimer); typingTimer = setTimeout(status, 2000); }).subscribe();
  load();
}
async function load() {
  const id = cur.chat_id;
  const msgs = check(await sb.from('messages').select().eq('chat_id', id).order('id', {ascending:false}).limit(200));
  const other = check(await sb.from('chat_members').select('last_read_at').eq('chat_id', id).eq('user_id', cur.other_id).single());
  const paths = msgs.map(m => m.file_path).filter(p => p && !(urls.get(p)?.until > Date.now()));
  if (paths.length) check(await sb.storage.from('media').createSignedUrls(paths, 3600))
    .forEach(f => f.signedUrl && urls.set(f.path, {url:f.signedUrl, until:Date.now() + 3000000}));
  if (cur?.chat_id !== id) return;
  $('msgs').replaceChildren(...msgs.reverse().map(m => {
    const mine = m.sender_id === uid, d = el('div', m.file_path ? '' : m.body, mine ? 'msg me' : 'msg');
    if (m.file_path) d.append(media(m));
    const t = new Date(m.created_at).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
    d.append(el('small', `  ${t}${mine ? (new Date(other.last_read_at) >= new Date(m.created_at) ? ' ✓✓' : ' ✓') : ''}`));
    if (m.edited_at) d.append(el('small', ' edited'));
    const r = Object.values(m.reactions || {}).join(' ');
    if (r) d.append(el('div', r));
    if (m.reply_to) { const q = msgs.find(x => x.id === m.reply_to); d.prepend(el('small', q ? q.body.slice(0,60) : 'Purana ya delete hua message', 'quote')); }
    d.onclick = e => { if (!['A','VIDEO','AUDIO'].includes(e.target.tagName)) actions(m); };
    return d;
  }));
  $('msgs').scrollTop = $('msgs').scrollHeight;
  if (!document.hidden) check(await sb.rpc('mark_read', {c:id}));
}
$('send').onsubmit = async e => {
  e.preventDefault(); const body = $('text').value.trim(); if (!body) return;
  $('text').value = '';
  const {error} = editing
    ? await sb.rpc('edit_message', {m:editing.id, t:body})
    : await sb.from('messages').insert({chat_id:cur.chat_id, body, reply_to:replying?.id ?? null});
  if (error) { $('text').value = body; alert(error.message); } else { reset(); load(); }
};
$('text').oninput = () => { if (Date.now() - lastTyping > 1500) { lastTyping = Date.now(); room.send({type:'broadcast', event:'typing', payload:{}}); } };
$('back').onclick = () => { sb.removeChannel(room); cur = null; show('home'); list(); };
$('bio').onclick = async () => { const bio = prompt('Aapka bio'); if (bio !== null) check(await sb.from('profiles').update({bio:bio.slice(0,200)}).eq('id', uid)); };
$('logout').onclick = async () => { await sb.removeAllChannels(); await sb.auth.signOut(); location.reload(); };
document.onvisibilitychange = () => { if (!document.hidden && uid) refresh(); };
start();

function media(m) {
  const url = urls.get(m.file_path)?.url;
  if (!url) return el('span', m.body + ' (file nahi mili)');
  const kind = (m.file_type || '').split('/')[0];
  const tag = {image:'img', video:'video', audio:'audio'}[kind] || 'a';
  const e = el(tag, tag === 'a' ? '📄 ' + m.body : '');
  if (tag === 'a') { e.href = url; e.target = '_blank'; } else { e.src = url; e.controls = true; e.alt = m.body; }
  return e;
}
$('attach').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0], chat_id = cur?.chat_id;
  $('file').value = '';
  if (!f || !chat_id) return;
  if (f.size > 10485760) return alert('10 MB tak ki file bhejein');
  $('attach').disabled = true;
  try {
    const path = `${chat_id}/${crypto.randomUUID()}`;
    check(await sb.storage.from('media').upload(path, f, {contentType:f.type || 'application/octet-stream'}));
    check(await sb.from('messages').insert({chat_id, body:f.name.slice(0,200) || 'file', file_path:path, file_type:f.type}));
    if (cur) load();
  } finally { $('attach').disabled = false; }
};
async function remove(m) {
  if (!confirm('Message sabke liye delete karein?')) return;
  if (m.file_path) check(await sb.storage.from('media').remove([m.file_path]));
  check(await sb.from('messages').delete().eq('id', m.id));
  load();
}

function reset() {
  if (editing) $('text').value = '';
  replying = editing = null; $('ctx').hidden = $('actions').hidden = true;
}
function context(label) { $('ctx').querySelector('small').textContent = label; $('ctx').hidden = false; $('text').focus(); }
$('ctx').querySelector('button').onclick = reset;
function actions(m) {
  const button = (label, fn) => { const b = el('button', label); b.onclick = async () => { $('actions').hidden = true; await fn(); }; return b; };
  const list = [button('↩ Reply', () => { reset(); replying = m; context('Reply: ' + m.body.slice(0,60)); })];
  for (const e of ['👍','❤️','😂']) list.push(button(e, async () => { check(await sb.rpc('react', {m:m.id, e})); load(); }));
  if (m.sender_id === uid) {
    if (!m.file_path) list.push(button('✏️ Edit', () => { reset(); editing = m; $('text').value = m.body; context('Edit message'); }));
    list.push(button('🗑 Delete', () => remove(m)));
  }
  list.push(button('✕', () => {}));
  $('actions').replaceChildren(...list); $('actions').hidden = false;
}

const tb = el('button', 'Network test');
tb.onclick = async () => {
  const test = async (url, opt) => {
    try { const r = await fetch(url, opt); return 'OK ' + r.status; }
    catch (e) { return 'FAIL ' + e.message; }
  };
  const g = await test('https://www.google.com/generate_204', {mode:'no-cors'});
  const s = await test(SUPABASE_URL + '/auth/v1/settings', {headers:{apikey:SUPABASE_KEY}});
  alert('Google: ' + g + '\nSupabase: ' + s + '\nOnline: ' + navigator.onLine + '\nOrigin: ' + location.origin);
};
$('auth').append(tb);
