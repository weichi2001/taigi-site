/* 街仔路 裝置綁定同步（Firebase 匿名登入 + Firestore）
 * 綁定的裝置共用同一份學習資料；每一項各自記最後修改時間，刪除留墓碑，以最後修改者為準。
 * 這支檔案只在「已綁定」或使用者進設定頁操作時才會載入 Firebase。 */
(function () {
  'use strict';
  if (window.TGSY) return;

  var CFG = {
    apiKey: 'AIzaSyBHPWqhe6SX-WDUuqr1zqTJ_9adYdvAlCE',
    authDomain: 'taigi-site.firebaseapp.com',
    projectId: 'taigi-site',
    storageBucket: 'taigi-site.firebasestorage.app',
    messagingSenderId: '566906882311',
    appId: '1:566906882311:web:998a71ccd54dae25315da2'
  };
  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  // 同步哪些資料（主題、字級、音量這類個人外觀設定不同步）
  var KEYS = {
    'tg700': 'map', 'tgani': 'map', 'tgep': 'map', 'tgbk': 'one', 'tg700last': 'one',
    'taigi-ktv-fav': 'set', 'taigi-ktv-pl': 'list', 'taigi-ktv-recent': 'one', 'tgnote': 'set', 'tgnotest': 'map'
  };
  var ST = 'tgsy', MT = 'tgsy-m', SNAPDAY = 'tgsy-snap';
  var CH = 'abcdefghjkmnpqrstuvwxyz23456789';

  var _set = Storage.prototype.setItem, _rm = Storage.prototype.removeItem, _get = Storage.prototype.getItem;
  var rawGet = function (k) { try { return _get.call(localStorage, k); } catch (e) { return null; } };
  var rawSet = function (k, v) { try { _set.call(localStorage, k, v); } catch (e) { } };
  var rawRm = function (k) { try { _rm.call(localStorage, k); } catch (e) { } };
  var P = function (s) { try { return JSON.parse(s); } catch (e) { return null; } };

  var S = P(rawGet(ST)) || null;            // {g, name, pending}
  var META = P(rawGet(MT)) || {};           // {key:{item:{t,d?,v?}}}
  var listeners = [];
  var info = { ready: false, online: true, uid: '', me: null, members: [], approval: false, error: '', busy: false };
  var FB = null, eng = null, applying = false;

  var emit = function () { listeners.forEach(function (f) { try { f(); } catch (e) { } }); };
  var saveS = function () { if (S) rawSet(ST, JSON.stringify(S)); else rawRm(ST); };
  var saveM = function () { rawSet(MT, JSON.stringify(META)); };
  var rand = function (n) {
    var a = new Uint32Array(n), s = ''; crypto.getRandomValues(a);
    for (var i = 0; i < n; i++) s += CH[a[i] % CH.length]; return s;
  };

  // ---------- 裝置名稱 ----------
  function devName() {
    var u = navigator.userAgent, os = 'Web', br = '瀏覽器';
    if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) os = 'iPad';
    else if (/iPhone|iPod/.test(u)) os = 'iPhone';
    else if (/Android/.test(u)) os = 'Android';
    else if (/Windows/.test(u)) os = 'Windows';
    else if (/Mac OS X/.test(u)) os = 'Mac';
    else if (/CrOS/.test(u)) os = 'Chromebook';
    else if (/Linux/.test(u)) os = 'Linux';
    if (/EdgA?\/|Edg\//.test(u)) br = 'Edge';
    else if (/OPR\/|Opera/.test(u)) br = 'Opera';
    else if (/Firefox|FxiOS/.test(u)) br = 'Firefox';
    else if (/CriOS|Chrome\//.test(u)) br = 'Chrome';
    else if (/Safari\//.test(u)) br = 'Safari';
    return os + ' ' + br;
  }

  // ---------- 資料轉換 ----------
  var okItem = function (i) { return i && !/^__.*__$/.test(i) && i.indexOf('/') < 0 && i.length < 400; };
  function items(key, raw) {
    var t = KEYS[key], o = {}, v;
    if (raw == null) return o;
    if (t === 'one') { o._ = raw; return o; }
    v = P(raw); if (v == null) return o;
    if (t === 'map') { if (typeof v === 'object' && !Array.isArray(v)) for (var k in v) if (okItem(k)) o[k] = JSON.stringify(v[k]); }
    else if (t === 'set') { if (Array.isArray(v)) v.forEach(function (x) { if (typeof x === 'string' && okItem(x)) o[x] = '1'; }); }
    else if (t === 'list') { if (Array.isArray(v)) v.forEach(function (x) { if (x && typeof x.id === 'string' && okItem(x.id)) o[x.id] = JSON.stringify(x); }); }
    return o;
  }
  // 以 META 的有效項目重組成本機的值，順序沿用本機現有的
  function project(key) {
    var t = KEYS[key], m = META[key] || {}, live = [], i;
    for (i in m) if (!m[i].d) live.push(i);
    applying = true;
    try {
      if (t === 'one') {
        var e = m._;
        if (e && !e.d) { if (rawGet(key) !== e.v) rawSet(key, e.v); } else if (rawGet(key) != null) rawRm(key);
      } else if (t === 'map') {
        var obj = {}; live.forEach(function (k) { obj[k] = P(m[k].v); });
        rawSet(key, JSON.stringify(obj));
      } else {
        var cur = P(rawGet(key)); cur = Array.isArray(cur) ? cur : [];
        var idOf = t === 'set' ? function (x) { return x; } : function (x) { return x && x.id; };
        var out = [], seen = {};
        cur.forEach(function (x) { var id = idOf(x); if (id != null && m[id] && !m[id].d && !seen[id]) { seen[id] = 1; out.push(t === 'set' ? id : P(m[id].v)); } });
        live.sort(function (a, b) { return m[a].t - m[b].t; }).forEach(function (id) { if (!seen[id]) { seen[id] = 1; out.push(t === 'set' ? id : P(m[id].v)); } });
        rawSet(key, JSON.stringify(out));
      }
    } finally { applying = false; }
    saveM();
    try { if (TGSY.onChange) TGSY.onChange(key); } catch (e) { }
  }

  // ---------- 本機變動 -> META ----------
  var pending = {}, flushT = 0;
  function onLocal(key) {
    if (!S || S.pending || !eng || applying) return;
    var cur = items(key, rawGet(key)), m = META[key] || (META[key] = {}), now = Date.now(), n = 0, i;
    var bump = function (e) { return Math.max(now, (e && e.t || 0) + 1); };
    for (i in cur) { var e = m[i]; if (!e || e.d || e.v !== cur[i]) { m[i] = { t: bump(e), v: cur[i] }; (pending[key] = pending[key] || {})[i] = m[i]; n++; } }
    for (i in m) if (!m[i].d && !(i in cur)) { m[i] = { t: bump(m[i]), d: 1 }; (pending[key] = pending[key] || {})[i] = m[i]; n++; }
    if (n) { saveM(); clearTimeout(flushT); flushT = setTimeout(flush, 500); }
  }
  function flush() {
    clearTimeout(flushT);
    if (!eng) return;
    var p = pending; pending = {};
    Object.keys(p).forEach(function (k) { eng.write(k, p[k]); });
  }

  // 攔截本機寫入
  Storage.prototype.setItem = function (k, v) {
    _set.call(this, k, v);
    if (this === localStorage && KEYS[k] && !applying) onLocal(k);
  };
  Storage.prototype.removeItem = function (k) {
    _rm.call(this, k);
    if (this === localStorage && KEYS[k] && !applying) onLocal(k);
  };
  // 別的分頁／歌廳 iframe 的寫入
  addEventListener('storage', function (e) {
    if (e.storageArea !== localStorage || !KEYS[e.key]) return;
    if (eng) onLocal(e.key);
    try { if (TGSY.onChange) TGSY.onChange(e.key, true); } catch (x) { }
  });
  addEventListener('pagehide', function () { if (eng) flush(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && eng) flush(); });

  // ---------- Firebase ----------
  function loadFb() {
    if (FB) return FB;
    FB = Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]).then(async function (a) {
      var A = a[0], Au = a[1], F = a[2];
      var app = A.initializeApp(CFG), auth = Au.getAuth(app), db;
      try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
      catch (e) { db = F.getFirestore(app); }
      await auth.authStateReady();
      if (!auth.currentUser) await Au.signInAnonymously(auth);
      info.uid = auth.currentUser.uid;
      return { F: F, db: db, uid: auth.currentUser.uid };
    });
    FB.catch(function () { FB = null; });
    return FB;
  }

  function gref(c, path) { return c.F.doc.apply(null, [c.db, 'groups', S.g].concat(path)); }

  async function startEngine() {
    if (eng || !S || S.pending) return;
    var c = await loadFb(), F = c.F, db = c.db, g = S.g, uid = c.uid, off = [];
    var dref = function () { return F.doc.apply(null, [db, 'groups', g].concat([].slice.call(arguments))); };
    var cref = function () { return F.collection.apply(null, [db, 'groups', g].concat([].slice.call(arguments))); };
    var seenFirst = false;

    eng = {
      c: c,
      write: function (key, ch) {
        var o = {}, fields = []; for (var i in ch) { o[i] = ch[i].d ? { t: ch[i].t, d: 1 } : { t: ch[i].t, v: ch[i].v }; fields.push(new F.FieldPath('items', i)); }
        return F.setDoc(dref('data', key), { items: o }, { mergeFields: fields }).catch(function (e) { info.error = e && e.code || 'write'; emit(); });
      },
      stop: function () { off.forEach(function (f) { try { f(); } catch (e) { } }); eng = null; }
    };

    // 先把「沒有經過 setItem」的本機差異（例如只開過歌廳）補進來
    Object.keys(KEYS).forEach(function (k) { onLocal(k); });

    function onDoc(key, data) {
      var cloud = (data && data.items) || {}, m = META[key] || (META[key] = {}), ch = false, push = {}, i, e, c2;
      for (i in cloud) {
        c2 = cloud[i]; e = m[i];
        if (!e || c2.t > e.t) { m[i] = c2.d ? { t: c2.t, d: 1 } : { t: c2.t, v: c2.v }; ch = true; }
        else if (e.t > c2.t) push[i] = e;
      }
      for (i in m) if (!(i in cloud)) push[i] = m[i];
      if (ch) project(key);
      if (Object.keys(push).length) eng && eng.write(key, push);
    }

    // 自己的成員資料：被移除、被同意、角色變動
    off.push(F.onSnapshot(dref('members', uid), function (s) {
      if (!s.exists()) {
        if (s.metadata.fromCache) return;
        unbindLocal('removed'); return;
      }
      var d = s.data(); info.me = { uid: uid, name: d.name, role: d.role, status: d.status }; emit();
    }, function () { }));
    off.push(F.onSnapshot(dref(), function (s) { if (s.exists()) { info.approval = !!s.data().approval; emit(); } }, function () { }));
    off.push(F.onSnapshot(cref('members'), function (s) {
      info.members = s.docs.map(function (d) { var x = d.data(); x.uid = d.id; return x; });
      info.online = navigator.onLine; info.ready = true; emit();
      dedupeName();
    }, function () { }));
    off.push(F.onSnapshot(cref('data'), function (s) {
      var got = {};
      s.docChanges().forEach(function (ch) { got[ch.doc.id] = 1; if (KEYS[ch.doc.id]) onDoc(ch.doc.id, ch.doc.data()); });
      if (!seenFirst) { seenFirst = true; Object.keys(KEYS).forEach(function (k) { if (!got[k] && META[k] && Object.keys(META[k]).length) onDoc(k, null); }); daily(); }
      info.error = ''; emit();
    }, function (e) { info.error = e && e.code || 'listen'; emit(); }));

    // 上線時間
    var seen = function () { F.updateDoc(dref('members', uid), { lastSeen: F.serverTimestamp() }).catch(function () { }); };
    seen(); var seenT = setInterval(seen, 20 * 60 * 1000); off.push(function () { clearInterval(seenT); });
    addEventListener('online', function () { info.online = true; emit(); });
    addEventListener('offline', function () { info.online = false; emit(); });
  }

  function dedupeName() {
    if (!info.me || !info.members.length) return;
    var mine = info.me.name, same = info.members.filter(function (m) { return m.name === mine && m.uid !== info.uid; });
    if (!same.length) return;
    // 後加入的那台加上編號
    var mm = info.members.filter(function (m) { return m.uid === info.uid; })[0];
    var older = same.some(function (m) { var a = m.joinedAt && m.joinedAt.toMillis ? m.joinedAt.toMillis() : 0, b = mm && mm.joinedAt && mm.joinedAt.toMillis ? mm.joinedAt.toMillis() : 0; return a < b || (a === b && m.uid < info.uid); });
    if (!older) return;
    var n = 2, names = info.members.map(function (m) { return m.name; });
    while (names.indexOf(mine + ' ' + n) >= 0) n++;
    TGSY.rename(mine + ' ' + n);
  }

  function unbindLocal(why) {
    if (eng) eng.stop();
    S = null; META = {}; saveS(); rawRm(MT);
    info.ready = false; info.me = null; info.members = []; info.error = why === 'removed' ? 'removed' : '';
    emit();
  }

  // ---------- 每日雲端備份 ----------
  async function daily() {
    if (!eng || !info.online) return;
    var day = new Date(); var id = day.getFullYear() + ('0' + (day.getMonth() + 1)).slice(-2) + ('0' + day.getDate()).slice(-2);
    if (rawGet(SNAPDAY) === id) return;
    var c = eng.c, F = c.F, snapshot = {};
    Object.keys(META).forEach(function (k) { snapshot[k] = {}; for (var i in META[k]) if (!META[k][i].d) snapshot[k][i] = META[k][i].v; });
    var str = JSON.stringify(snapshot);
    if (str.length > 800000) return;
    try {
      await F.setDoc(F.doc(c.db, 'groups', S.g, 'snaps', id), { t: Date.now(), by: info.uid, d: str });
      rawSet(SNAPDAY, id);
    } catch (e) { rawSet(SNAPDAY, id); }   // 當天已有備份（不能覆寫）
    try {
      var all = await F.getDocs(F.collection(c.db, 'groups', S.g, 'snaps'));
      var ids = all.docs.map(function (d) { return d.id; }).sort();
      for (var j = 0; j < ids.length - 7; j++) await F.deleteDoc(F.doc(c.db, 'groups', S.g, 'snaps', ids[j]));
    } catch (e) { }
  }

  // ---------- 對外 API ----------
  var fmtCode = function (g, s) { var t = g + s; return t.replace(/(.{4})/g, '$1-').replace(/-$/, ''); };
  var parseCode = function (t) {
    t = String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (t.length !== 20 || /[^abcdefghjkmnpqrstuvwxyz23456789]/.test(t)) return null;
    return { g: t.slice(0, 8), s: t.slice(8) };
  };

  function seedMeta(t) {
    META = {};
    Object.keys(KEYS).forEach(function (k) {
      var cur = items(k, rawGet(k)), m = META[k] = {};
      for (var i in cur) m[i] = { t: t, v: cur[i] };
    });
    saveM();
  }

  var TGSY = {
    KEYS: KEYS,
    onChange: null,
    on: function (f) { listeners.push(f); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; },
    bound: function () { return !!S; },
    state: function () {
      var me = info.me, admins = info.members.filter(function (m) { return m.role === 'admin' && m.status === 'active'; });
      return {
        bound: !!S, pending: !!(S && S.pending), ready: info.ready, online: info.online, error: info.error,
        uid: info.uid, me: me, members: info.members, approval: info.approval, busy: info.busy,
        isAdmin: !!(me && me.role === 'admin' && me.status === 'active'),
        soleAdmin: !!(me && me.role === 'admin' && admins.length === 1 && info.members.filter(function (m) { return m.status === 'active'; }).length > 1)
      };
    },
    clearError: function () { info.error = ''; emit(); },
    codeOf: parseCode,

    async create() {
      info.busy = true; emit();
      try {
        var c = await loadFb(), F = c.F, g = rand(8), code = rand(12), name = devName();
        var b = F.writeBatch(c.db);
        b.set(F.doc(c.db, 'groups', g), { creator: c.uid, approval: false, createdAt: F.serverTimestamp() });
        b.set(F.doc(c.db, 'groups', g, 'secret', 's'), { code: code });
        b.set(F.doc(c.db, 'groups', g, 'members', c.uid), { name: name, ua: name, role: 'admin', status: 'active', joinedAt: F.serverTimestamp(), lastSeen: F.serverTimestamp() });
        await b.commit();
        S = { g: g, name: name }; saveS(); seedMeta(Date.now());
        await startEngine();
        // 把本機全部資料推上去
        Object.keys(KEYS).forEach(function (k) { var m = META[k]; if (m && Object.keys(m).length) eng.write(k, m); });
        info.busy = false; emit();
        return fmtCode(g, code);
      } catch (e) { info.busy = false; info.error = e && e.code || 'create'; emit(); throw e; }
    },

    async join(text) {
      var pc = parseCode(text); if (!pc) { var er = new Error('format'); er.code = 'format'; throw er; }
      info.busy = true; info.error = ''; emit();
      try {
        var c = await loadFb(), F = c.F, name = devName(), g = pc.g;
        await F.setDoc(F.doc(c.db, 'groups', g, 'joins', c.uid), { c: pc.s, name: name, ua: name });
        var done = null;
        for (var i = 0, sts = ['active', 'pending']; i < sts.length; i++) {
          try {
            await F.setDoc(F.doc(c.db, 'groups', g, 'members', c.uid), { name: name, ua: name, role: 'member', status: sts[i], joinedAt: F.serverTimestamp(), lastSeen: F.serverTimestamp() });
            done = sts[i]; break;
          } catch (e) { }
        }
        F.deleteDoc(F.doc(c.db, 'groups', g, 'joins', c.uid)).catch(function () { });
        if (!done) { var e2 = new Error('code'); e2.code = 'code'; throw e2; }
        S = { g: g, name: name, pending: done === 'pending' }; saveS();
        if (S.pending) { watchPending(c); info.busy = false; emit(); return 'pending'; }
        await finishJoin();
        info.busy = false; emit();
        return 'ok';
      } catch (e) { info.busy = false; info.error = e && e.code || 'join'; emit(); throw e; }
    },

    async leave() {
      var c = await loadFb(), F = c.F, g = S.g;
      var st = TGSY.state();
      if (st.soleAdmin) { var e = new Error('sole'); e.code = 'sole'; throw e; }
      if (eng) eng.stop();
      var alone = info.members.filter(function (m) { return m.status === 'active'; }).length <= 1;
      if (alone) { try { await F.deleteDoc(F.doc(c.db, 'groups', g)); } catch (e) { } }
      await F.deleteDoc(F.doc(c.db, 'groups', g, 'members', c.uid));
      S = null; META = {}; saveS(); rawRm(MT); info.ready = false; info.me = null; info.members = []; emit();
    },

    async rename(name) {
      name = String(name || '').trim().slice(0, 30); if (!name || !S) return;
      var c = await loadFb(), F = c.F;
      await F.updateDoc(F.doc(c.db, 'groups', S.g, 'members', c.uid), { name: name });
    },
    async setRole(uid, role) { var c = await loadFb(), F = c.F; await F.updateDoc(F.doc(c.db, 'groups', S.g, 'members', uid), { role: role }); },
    async kick(uid) { var c = await loadFb(), F = c.F; await F.deleteDoc(F.doc(c.db, 'groups', S.g, 'members', uid)); },
    async approve(uid, ok) {
      var c = await loadFb(), F = c.F, r = F.doc(c.db, 'groups', S.g, 'members', uid);
      if (ok) await F.updateDoc(r, { status: 'active' }); else await F.deleteDoc(r);
    },
    async setApproval(v) { var c = await loadFb(), F = c.F; await F.updateDoc(F.doc(c.db, 'groups', S.g), { approval: !!v }); },
    async getCode() {
      var c = await loadFb(), F = c.F, s = await F.getDoc(F.doc(c.db, 'groups', S.g, 'secret', 's'));
      return s.exists() ? fmtCode(S.g, s.data().code) : '';
    },
    async regen() {
      var c = await loadFb(), F = c.F, code = rand(12);
      await F.setDoc(F.doc(c.db, 'groups', S.g, 'secret', 's'), { code: code });
      return fmtCode(S.g, code);
    },
    async snaps() {
      var c = await loadFb(), F = c.F, a = await F.getDocs(F.collection(c.db, 'groups', S.g, 'snaps'));
      return a.docs.map(function (d) { return { id: d.id, t: d.data().t }; }).sort(function (x, y) { return y.id < x.id ? -1 : 1; });
    },
    async restore(id) {
      var c = await loadFb(), F = c.F, s = await F.getDoc(F.doc(c.db, 'groups', S.g, 'snaps', id));
      if (!s.exists()) return;
      var snap = P(s.data().d) || {}, now = Date.now();
      Object.keys(KEYS).forEach(function (k) {
        var m = META[k] || (META[k] = {}), want = snap[k] || {}, ch = {}, i;
        for (i in want) if (!m[i] || m[i].d || m[i].v !== want[i]) { m[i] = { t: Math.max(now, (m[i] && m[i].t || 0) + 1), v: want[i] }; ch[i] = m[i]; }
        for (i in m) if (!m[i].d && !(i in want)) { m[i] = { t: Math.max(now, m[i].t + 1), d: 1 }; ch[i] = m[i]; }
        if (Object.keys(ch).length) { project(k); eng.write(k, ch); }
      });
    },
    // 重新整理資料前先把待送出的推出去
    flush: flush,
    deviceName: devName
  };
  window.TGSY = TGSY;

  // 待核准期間：等管理者同意
  var pendOff = null;
  function watchPending(c) {
    if (pendOff) pendOff();
    var F = c.F;
    pendOff = F.onSnapshot(F.doc(c.db, 'groups', S.g, 'members', c.uid), function (s) {
      if (!s.exists()) { if (pendOff) pendOff(); pendOff = null; S = null; saveS(); info.error = 'rejected'; emit(); return; }
      if (s.data().status === 'active') { if (pendOff) pendOff(); pendOff = null; finishJoin().then(emit); }
    }, function () { });
  }
  // 第一次綁定：本機資料與群組資料合併（同一項以群組為準；只有本機有的會補上去）
  async function finishJoin() {
    var c = await loadFb(), F = c.F;
    seedMeta(1);
    var snap = await F.getDocs(F.collection(c.db, 'groups', S.g, 'data'));
    var now = Date.now();
    snap.docs.forEach(function (d) {
      var key = d.id; if (!KEYS[key]) return;
      var cloud = d.data().items || {}, m = META[key] || (META[key] = {}), i;
      for (i in cloud) {
        var e = m[i], x = cloud[i];
        if (x.d) { if (e && !e.d) m[i] = { t: now, v: e.v }; else m[i] = { t: x.t, d: 1 }; }   // 對方刪過、本機還有 -> 保留本機的
        else m[i] = { t: x.t, v: x.v };
      }
    });
    Object.keys(KEYS).forEach(function (k) {
      var m = META[k] || {}; for (var i in m) if (m[i].t === 1) m[i].t = now;   // 本機獨有的項目，以加入當下的時間補上去
      project(k);
    });
    S.pending = false; delete S.pending; saveS();
    await startEngine();
    try { if (TGSY.onChange) TGSY.onChange('*'); } catch (e) { }
  }

  // ---------- 啟動 ----------
  function boot() {
    if (!S) return;
    if (S.pending) { loadFb().then(watchPending).catch(function () { }); return; }
    startEngine().catch(function (e) { info.error = e && e.code || 'boot'; emit(); });
  }
  if (window !== window.top) return;     // 歌廳在 iframe 裡，由外層頁面代為同步
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

})();
