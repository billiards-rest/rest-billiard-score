/* REST 承認制：この端末がお店に承認されているかを確かめる（9ボール・3C 共通）
   - 端末ごとに Firebase の匿名ログインで番号（uid）を持ち、devices/{uid} に申請を書く
   - 管理者が承認（st:'ok'）した端末だけがデータを読み書きできる（守るのは Firestore のルール）
   - 管理者でログイン中の端末はそのまま使える（管理者のアドレスはページ側が window.REST_OWNER_EMAIL で渡す）
   - 匿名ログインがまだ有効でない・ルールが未公開のうちは、今まで通り使える（止めない） */
(function () {
  const CFG = {
    apiKey: "AIzaSyBCGbQ6fdNwbBZPE0kEVzluB_KeXEx8sGw",
    authDomain: "rest-billiards.firebaseapp.com",
    projectId: "rest-billiards",
    storageBucket: "rest-billiards.firebasestorage.app",
    messagingSenderId: "97108297064",
    appId: "1:97108297064:web:83c0fdb71bcf1a0063c2dd",
  };
  const OWNER = () => String(window.REST_OWNER_EMAIL || "").toLowerCase();
  const GATE_VER = "12/27-3";
  const APP = /3c(\.html)?$/i.test(location.pathname) ? "3C" : "9ボール";
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} },
  };
  const kind = () => {
    const u = navigator.userAgent || "";
    if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return "iPad";
    if (/iPhone/.test(u)) return "iPhone";
    if (/Android/.test(u)) return /Mobile/.test(u) ? "Android" : "Androidタブレット";
    if (/Windows/.test(u)) return "Windows";
    if (/Macintosh/.test(u)) return "Mac";
    return "その他";
  };
  const standalone = () => !!(window.navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches));

  if (!window.firebase || !firebase.auth) { window.restGate = { ready: Promise.resolve(true), state: "off", mountAdmin() {}, async prepareSignOut() {} }; return; }
  if (!firebase.apps.length) firebase.initializeApp(CFG);
  const auth = firebase.auth(), db = firebase.firestore();
  const isOwnerUser = (u) => !!(u && u.email && OWNER() && u.email.toLowerCase() === OWNER());
  const ts = () => firebase.firestore.FieldValue.serverTimestamp();

  /* ---------- 画面 ---------- */
  const css = `
#rgate{position:fixed;inset:0;z-index:2147483000;background:#0b3f8c;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:16px;padding:24px;font-family:"Hiragino Sans","Noto Sans JP",system-ui,sans-serif;overflow:auto}
#rgate[hidden]{display:none}
#rgate .rg-box{box-sizing:border-box;width:100%;max-width:420px;background:#fff;color:#14213d;border-radius:20px;padding:28px 24px;box-shadow:0 20px 60px rgba(0,0,0,.35);margin:0 auto}
#rgate h1{margin:0 0 4px;font-size:22px;font-weight:900;color:#0b3f8c}
#rgate .rg-app{font-size:13px;font-weight:800;color:#d9a000;margin:0 0 14px;letter-spacing:.08em}
#rgate p{margin:0 0 14px;font-size:15px;line-height:1.7}
#rgate input{width:100%;box-sizing:border-box;font-size:18px;padding:12px 14px;border:2px solid #c9d3e6;border-radius:12px;margin:0 0 12px;color:#14213d;background:#fff}
#rgate input:focus{outline:none;border-color:#0b3f8c}
#rgate button{width:100%;min-height:52px;border:0;border-radius:12px;font-size:17px;font-weight:900;cursor:pointer;font-family:inherit}
#rgate .rg-pri{background:#0b3f8c;color:#fff}
#rgate .rg-pri:disabled{opacity:.5}
#rgate .rg-link{background:none;color:#0b3f8c;min-height:40px;font-size:14px;font-weight:700;text-decoration:underline;margin-top:4px}
#rgate .rg-who{font-size:20px;font-weight:900;margin:2px 0 14px}
#rgate .rg-err{color:#d22;font-size:14px;font-weight:700;min-height:1em;margin:-4px 0 10px}
#rgate .rg-wait{display:flex;align-items:center;gap:10px;background:#eef3fb;border-radius:12px;padding:12px 14px;font-weight:800;margin:0 0 10px}
#rgate .rg-dot{width:10px;height:10px;border-radius:50%;background:#f5b700;animation:rgp 1.2s infinite}
@keyframes rgp{50%{opacity:.25}}
#rgate .rg-adm{border-top:1px solid #e3e8f2;margin-top:16px;padding-top:8px}
#rgate .rg-ent h2{margin:0 0 4px;font-size:20px;font-weight:900}
#rgate .rg-tag{display:inline-block;background:#2e9e5b;color:#fff;font-size:12px;font-weight:800;border-radius:999px;padding:3px 10px;margin:0 6px 8px 0}
#rgate .rg-tag.off{background:#8a93a8}
#rgate .rg-meta{font-size:14px;color:#44506a;margin:0 0 8px}
#rgate .rg-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 12px;padding:0;list-style:none}
#rgate .rg-chips li{background:#eef3fb;border-radius:999px;padding:5px 12px;font-weight:800;font-size:14px;display:flex;align-items:center;gap:6px}
#rgate .rg-chips li.mine{background:#ffe48a}
#rgate .rg-chips button{width:auto;min-height:0;background:none;color:#d22;font-size:13px;padding:0 2px}
#rgate .rg-small{font-size:12px;color:#66708a;margin:6px 0 0}
`;
  let el = null;
  function mount() {
    if (el) return el;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    el = document.createElement("div"); el.id = "rgate"; el.hidden = true;
    document.body.appendChild(el);
    return el;
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let shown = "";
  function show(key, html, after) {
    const go = () => {
      mount();
      if (shown !== key) {
        shown = key;
        el.innerHTML = `${key === "ng" ? "" : `<div class="rg-box rg-ent" id="rgEntry" hidden></div>`}<div class="rg-box"><h1>ビリヤードREST</h1><div class="rg-app">${APP === "3C" ? "REST 3C SCORE" : "REST BILLIARD SCORE"}</div>${html}${admHTML()}</div>`;
        wireAdm(); if (after) after(); startEntry(); drawEntry();
      }
      el.hidden = false;
    };
    if (document.body) go(); else document.addEventListener("DOMContentLoaded", go, { once: true });
  }
  function hide() { if (el) el.hidden = true; shown = ""; }

  /* 管理者パスワードで、この端末をその場で承認する（ログインは別の入れ物で行うので、この端末の番号はそのまま） */
  const admHTML = () => `<div class="rg-adm"><button class="rg-link" type="button" id="rgAdmT">お店の方：管理者パスワードでこの端末を承認</button>
    <div id="rgAdmBox" hidden>${OWNER() ? "" : `<input id="rgAdmMail" type="email" autocomplete="username" placeholder="管理者のメールアドレス">`}<input id="rgAdmPw" type="password" autocomplete="current-password" placeholder="管理者パスワード"><div class="rg-err" id="rgAdmErr"></div><button class="rg-pri" type="button" id="rgAdmOk">この端末を承認する</button></div></div>`;
  function wireAdm() {
    const t = document.getElementById("rgAdmT"); if (!t) return;
    t.onclick = () => { document.getElementById("rgAdmBox").hidden = false; t.hidden = true; (document.getElementById("rgAdmMail") || document.getElementById("rgAdmPw")).focus(); };
    document.getElementById("rgAdmOk").onclick = async () => {
      const pw = document.getElementById("rgAdmPw").value, er = document.getElementById("rgAdmErr"), b = document.getElementById("rgAdmOk");
      const mailIn = document.getElementById("rgAdmMail"), mail = OWNER() || (mailIn ? mailIn.value.trim() : "");
      if (!mail || !pw) { er.textContent = mailIn ? "メールアドレスとパスワードを入れてください" : "パスワードを入れてください"; return; }
      const u = auth.currentUser; if (!u) { er.textContent = "少し待ってからもう一度押してください"; return; }
      b.disabled = true; er.textContent = "";
      let a2 = null;
      try {
        a2 = firebase.initializeApp(CFG, "rgAdm" + Date.now());
        await a2.auth().signInWithEmailAndPassword(mail, pw);
        let p = document.getElementById("rgxSei") ? readPerson() : null;
        if (!p || !p.ok) p = { ok: true, name: LS.get("rgxName") || "お店の端末" };
        const d = p.sei || p.shop ? deviceDoc(p, "ok") : { name: p.name.slice(0, 30), app: APP, kind: kind(), at: ts(), st: "ok" };
        await a2.firestore().collection("devices").doc(u.uid).set(d);
        if (p.sei || p.shop) savePerson(p); else LS.set("rgxName", p.name);
        await a2.auth().signOut().catch(() => {});
      } catch (e) {
        const c = e && e.code;
        er.textContent = c === "auth/wrong-password" || c === "auth/invalid-credential" || c === "auth/invalid-login-credentials" || c === "auth/user-not-found" || c === "auth/invalid-email" ? "メールアドレスかパスワードが違います"
          : c === "auth/too-many-requests" ? "続けて間違えたので、少し時間をおいてください"
          : c === "permission-denied" ? "管理者のアカウントではありません" : "承認できませんでした（" + (c || "通信") + "）";
        b.disabled = false;
      } finally { if (a2) a2.delete().catch(() => {}); }
    };
  }

  /* 申請の名前：姓・名・よみ（ひらがな）を分けて集め、「姓 名」の形にそろえる。例外はお店の端末だけ */
  const toHira = (t) => String(t || "").replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s\u3000]+/g, "");
  const isHira = (t) => /^[\u3041-\u3096\u30fc]+$/.test(t);
  const clean = (t) => String(t || "").replace(/[\s\u3000]+/g, "");
  function readPerson() {
    const g = (id) => { const e = document.getElementById(id); return e ? e.value : ""; };
    const shopOn = document.getElementById("rgxShopBox") && !document.getElementById("rgxShopBox").hidden;
    if (shopOn) return { ok: true, name: "お店の端末", shop: "店" };
    const sei = clean(g("rgxSei")), mei = clean(g("rgxMei")), sy = toHira(g("rgxSeiY")), my = toHira(g("rgxMeiY"));
    if (!sei || !mei) return { ok: false, err: "姓と名を入れてください" };
    if (!sy || !my) return { ok: false, err: "よみ（ひらがな）を入れてください" };
    if (!isHira(sy) || !isHira(my)) return { ok: false, err: "よみはひらがなで入れてください" };
    return { ok: true, name: `${sei} ${mei}`, sei, mei, yomi: `${sy} ${my}` };
  }
  function savePerson(p) { LS.set("rgxName", p.name); if (!p.shop) { LS.set("rgxSei", p.sei); LS.set("rgxMei", p.mei); LS.set("rgxYomi", p.yomi); } }
  function deviceDoc(p, st) {
    const d = { name: p.name.slice(0, 30), app: APP, kind: kind() + (standalone() ? "・ホーム画面" : ""), at: ts(), st };
    if (p.shop) d.shop = p.shop; else { d.sei = p.sei.slice(0, 20); d.mei = p.mei.slice(0, 20); d.yomi = p.yomi.slice(0, 40); }
    return d;
  }
  /* 同じ人（姓・名・よみがすべて同じ）がすでに承認されていれば、アプリごとに2か所まで自動で承認する。
     people/{人の番号} に、承認された場所の数（9ボール c9・3C c3）を管理者の画面が書いておき、ルールがそれを見て判断する */
  const PER_APP = 2;
  const pidOf = (p) => [p.sei, p.mei, p.yomi].map((x) => String(x || "").replace(/[\s\u3000\/]+/g, "")).join("_");
  const cntKey = APP === "3C" ? "c3" : "c9";
  async function tryAuto(uid, p) {
    if (!p.sei || p.shop) return false;
    const pid = pidOf(p), pref = db.collection("people").doc(pid);
    /* 通信が悪いときに待ち続けないよう、4秒で見切って普通の申請にする */
    let cur = null; try { const d = await Promise.race([pref.get(), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 4000))]); cur = d.exists ? d.data() : null; } catch (e) { return false; }
    const n = cur ? +(cur[cntKey] || 0) : 0;
    if (!cur || n < 1 || n >= PER_APP || cur.sei !== p.sei || cur.mei !== p.mei || cur.yomi !== p.yomi) return false;
    const doc = deviceDoc(p, "ok"); doc.auto = true; doc.pid = pid;
    const b = db.batch(); b.set(db.collection("devices").doc(uid), doc); b.update(pref, { [cntKey]: n + 1 });
    /* 送信に時間がかかっているだけのときは、普通の申請で上書きしない（届けば自動で承認される） */
    try { await Promise.race([b.commit(), new Promise((ok) => setTimeout(ok, 8000))]); return true; } catch (e) { return false; }
  }
  /* ルールが新しい形（姓・名・よみ）をまだ受け付けないときは、名前だけで申請する */
  async function writeDevice(ref, p, st) {
    try { await ref.set(deviceDoc(p, st)); }
    catch (e) { if (e && e.code === "permission-denied") { const d = deviceDoc(p, st); delete d.sei; delete d.mei; delete d.yomi; delete d.shop; await ref.set(d); } else throw e; }
  }
  function formScreen() {
    const yo = (LS.get("rgxYomi") || "").split(" ");
    show("form", `<p>このアプリはビリヤードRESTのお客さん専用です。<br>お名前を入れて申請してください。お店で承認されると使えるようになります。</p>
      <div id="rgxPerson">
        <div style="display:flex;gap:8px"><input id="rgxSei" maxlength="20" autocomplete="family-name" placeholder="姓（例：鈴木）" value="${esc(LS.get("rgxSei") || "")}"><input id="rgxMei" maxlength="20" autocomplete="given-name" placeholder="名（例：太郎）" value="${esc(LS.get("rgxMei") || "")}"></div>
        <div style="display:flex;gap:8px"><input id="rgxSeiY" maxlength="20" placeholder="せい（すずき）" value="${esc(yo[0] || "")}"><input id="rgxMeiY" maxlength="20" placeholder="めい（たろう）" value="${esc(yo[1] || "")}"></div>
      </div>
      <div id="rgxShopBox" hidden><p style="font-weight:800;margin:0 0 12px">お店の端末として申請します（名前の入力はいりません）。</p></div>
      <div class="rg-err" id="rgErr"></div>
      <button class="rg-pri" type="button" id="rgSend">利用を申請する</button>
      <p class="rg-small">よみはひらがなで入れてください。トーナメントでは苗字だけが表示されます。<br>申請は最初の1回だけです。承認されると、この画面は出なくなります。<br><span style="opacity:.5">版 ${GATE_VER}</span></p>
      <button class="rg-link" type="button" id="rgxShopT">お店の端末として申請する</button>`, () => {
      const t = document.getElementById("rgxShopT");
      t.onclick = () => { const box = document.getElementById("rgxShopBox"), per = document.getElementById("rgxPerson"); const on = box.hidden; box.hidden = !on; per.hidden = on; t.textContent = on ? "お客さんの名前で申請する" : "お店の端末として申請する"; };
      const send = async () => {
        const er = document.getElementById("rgErr"), b = document.getElementById("rgSend");
        let p; try { p = readPerson(); } catch (e) { er.textContent = "入力を読めませんでした（" + (e && e.message) + "）"; return; }
        if (!p.ok) { er.textContent = p.err; return; }
        const u = auth.currentUser; if (!u) { er.textContent = "通信を確認して、もう一度押してください"; return; }
        b.disabled = true; b.textContent = "送信しています…"; er.textContent = ""; savePerson(p);
        try { if (!(await tryAuto(u.uid, p))) await writeDevice(db.collection("devices").doc(u.uid), p, "wait"); }
        catch (e) { er.textContent = "申請できませんでした（" + ((e && e.code) || "通信") + "）。通信を確認してもう一度押してください"; b.disabled = false; b.textContent = "利用を申請する"; }
      };
      document.getElementById("rgSend").onclick = send;
    });
  }
  const waitScreen = (d, pending) => show("wait:" + (d.name || "") + (pending ? ":p" : ""), pending
    ? `<p>申請をお店に送っています。<b>この画面のまま</b>、電波やWi-Fiのよい場所でお待ちください。</p>
    <div class="rg-who">${esc(d.name || "")} さん</div><div class="rg-wait"><span class="rg-dot"></span>まだお店に届いていません（送信中）</div>
    <p class="rg-small">しばらくたっても変わらないときは、LINEの中ではなくSafariやChromeでこのページを開いて申請してください。</p>`
    : `<p>申請しました。お店で承認されると、この画面のまま自動で使えるようになります。</p>
    <div class="rg-who">${esc(d.name || "")} さん</div><div class="rg-wait"><span class="rg-dot"></span>お店に届きました・承認を待っています</div>
    <p class="rg-small">お店のスタッフに「申請しました」と声をかけてください。</p>`);
  const ngScreen = () => show("ng", `<p>この端末ではご利用いただけません。<br>ご不明な点はビリヤードRESTまでお問い合わせください。</p>`);

  /* ---------- ハウストーナメントのエントリー（承認前でもできる） ---------- */
  const dec = (d) => { try { const x = d.data(); return x && typeof x.j === "string" ? JSON.parse(x.j) : x; } catch (e) { return null; } };
  let eCfg = null, eList = [], eOn = false;
  const mine = () => { try { return JSON.parse(LS.get("rgxEntries") || "[]"); } catch (e) { return []; } };
  function startEntry() {
    if (eOn) return; eOn = true;
    db.collection("config").doc("entry").onSnapshot((s) => { eCfg = s.exists ? dec(s) : null; drawEntry(); }, () => {});
    db.collection("entries").onSnapshot((q) => { eList = q.docs.map(dec).filter(Boolean); drawEntry(); }, () => {});
  }
  function drawEntry() {
    const box = document.getElementById("rgEntry"); if (!box) return;
    if (!eCfg || !eCfg.id || !eCfg.name || !eCfg.open) { box.hidden = true; return; }
    const L = eList.filter((e) => e && e.eid === eCfg.id && e.name && e.kind !== "team").sort((a, b) => (a.at || 0) - (b.at || 0));
    const full = !!eCfg.cap && L.length >= eCfg.cap, my = mine();
    box.hidden = false;
    box.innerHTML = `<span class="rg-tag ${full ? "off" : ""}">${full ? "定員に達しました" : "エントリー受付中"}</span><h2>${esc(eCfg.name)}</h2>
      <p class="rg-meta">${esc([eCfg.when, eCfg.fee && "参加費 " + eCfg.fee, eCfg.note].filter(Boolean).join(" ・ "))}</p>
      <p class="rg-meta"><b>エントリー ${L.length}人${eCfg.cap ? ` ／ 定員 ${eCfg.cap}人` : ""}</b></p>
      ${L.length ? `<ul class="rg-chips">${L.map((e) => `<li class="${my.includes(e.id) ? "mine" : ""}">${esc(e.name)}${my.includes(e.id) ? `<button type="button" data-rgcan="${esc(e.id)}">取消</button>` : ""}</li>`).join("")}</ul>` : ""}
      ${full ? "" : `<input id="rgxEnName" maxlength="20" placeholder="エントリーする人の名前（例：鈴木 太郎）" value="${esc(LS.get("rgxName") || "")}"><div class="rg-err" id="rgxEnErr"></div><button class="rg-pri" type="button" id="rgxEnOk">エントリーする</button>
      <p class="rg-small">フルネームのときは、苗字と名前の間にスペースを入れてください（例：鈴木 太郎）。トーナメントでは苗字だけが表示されます。<br>大会のエントリーは、アプリの承認を待たずにできます。</p>`}`;
    box.querySelectorAll("[data-rgcan]").forEach((b) => b.onclick = () => {
      if (!confirm("エントリーを取り消しますか？")) return;
      const id = b.dataset.rgcan;
      db.collection("entries").doc(id).delete().then(() => LS.set("rgxEntries", JSON.stringify(mine().filter((x) => x !== id)))).catch(() => alert("取り消せませんでした"));
    });
    const ok = document.getElementById("rgxEnOk"); if (!ok) return;
    ok.onclick = async () => {
      const n = document.getElementById("rgxEnName").value.trim(), er = document.getElementById("rgxEnErr");
      if (!n) { er.textContent = "名前を入れてください"; return; }
      if (L.some((e) => e.name === n)) { er.textContent = `${n} さんはエントリー済みです`; return; }
      if (!auth.currentUser) { er.textContent = "通信を確認して、もう一度押してください"; return; }
      ok.disabled = true;
      const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), eid: eCfg.id, name: n, team: "", at: Date.now(), uid: null, by: n };
      LS.set("rgxEntries", JSON.stringify([...mine(), rec.id])); if (!LS.get("rgxName")) LS.set("rgxName", n);
      try {
        await db.collection("entries").doc(rec.id).set({ j: JSON.stringify(rec) });
        alert(`${n} さんのエントリーを受け付けました`);
      } catch (e) { LS.set("rgxEntries", JSON.stringify(mine().filter((x) => x !== rec.id))); er.textContent = "エントリーできませんでした。通信を確認するか、お店に伝えてください"; ok.disabled = false; }
    };
  }

  /* ---------- 判定 ---------- */
  let resolveReady; const ready = new Promise((r) => (resolveReady = r));
  let unsub = null, wasBlocked = false;
  const open = (why) => { window.restGate.state = why; hide(); resolveReady(true); if (wasBlocked) { wasBlocked = false; location.reload(); return; }
 };

  auth.onAuthStateChanged(async (u) => {
    if (unsub) { unsub(); unsub = null; }
    if (!u) {
      try { await auth.signInAnonymously(); }
      catch (e) { open("noauth"); } /* 匿名ログインがまだ有効でない・通信なし：今まで通り */
      return;
    }
    if (isOwnerUser(u)) return open("owner");
    if (!u.isAnonymous) return open("other");
    const ref = db.collection("devices").doc(u.uid);
    /* 管理者がログアウトした端末：ログアウト前に出しておいた合い札で、新しい番号を自分で承認する */
    const pass = LS.get("rgPass");
    if (pass) {
      LS.set("rgPass", null);
      try {
        await ref.set({ name: (LS.get("rgxName") || "管理者の端末").slice(0, 30), app: APP, kind: kind(), at: ts(), st: "ok", pass });
        db.collection("passes").doc(pass).delete().catch(() => {});
      } catch (e) {}
    }
    unsub = ref.onSnapshot({ includeMetadataChanges: true }, (s) => {
      const d = s.exists ? s.data() : null;
      const pending = !!(s.metadata && s.metadata.hasPendingWrites);
      /* 自動承認は、お店（サーバー）に届いて確定してから開く。まだ送信中にページを読み直すと申請が消えてしまうため */
      if (d && d.st === "ok" && !pending) return open("ok");
      wasBlocked = true; window.restGate.state = "blocked"; resolveReady(false);
      if (!d) formScreen(); else if (d.st === "ng") ngScreen(); else waitScreen(d, pending);
    }, () => open("norules")); /* ルールがまだ公開されていない（devices を読めない）・通信なし：止めない */
  });

  /* ---------- 管理者用 ---------- */
  window.restGate = {
    ready, state: "checking", app: APP,
    /* 管理者がログアウトする前に呼ぶ：ログアウト後の新しい番号を自動で承認するための合い札 */
    async prepareSignOut() {
      if (!isOwnerUser(auth.currentUser)) return;
      const code = "p" + Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2);
      try { await db.collection("passes").doc(code).set({ at: ts() }); LS.set("rgPass", code); } catch (e) {}
    },
    /* 端末の承認リスト（管理者だけ）。box の中に描いて、変わるたびに描き直す */
    mountAdmin(box) {
      if (!box || box._rg) return; box._rg = true;
      let rows = [], filter = "wait", stale = false;
      /* the last list this admin device read is kept here and shown at once, then replaced when the server answers */
      const CK = "rg_admin_rows";
      try { const c = JSON.parse(localStorage.getItem(CK) || "null"); if (c && c.length) { rows = c; stale = true; } } catch (e) {}
      const fmt = (t) => { const d = t && t.toDate ? t.toDate() : t && t.seconds ? new Date(t.seconds * 1000) : null; return d ? `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : ""; };
      const fail = (e) => alert("変更できませんでした：" + ((e && (e.code || e.message)) || ""));
      const setSt = (id, st) => db.collection("devices").doc(id).update({ st }).catch(fail);
      const draw = () => {
        const cnt = { wait: 0, ok: 0, ng: 0 }; rows.forEach((r) => { cnt[r.st] = (cnt[r.st] || 0) + 1; });
        const byTime = (a, b) => (b.at ? b.at.seconds : 9e9) - (a.at ? a.at.seconds : 9e9);
        const byYomi = (a, b) => (a.shop ? 0 : 1) - (b.shop ? 0 : 1) || String(a.yomi || a.name || "").localeCompare(String(b.yomi || b.name || ""), "ja");
        const list = rows.filter((r) => r.st === filter).sort(filter === "ok" ? byYomi : byTime);
        const tab = (k, l) => `<button type="button" class="${filter === k ? "primary" : "ghost"}" data-rgf="${k}">${l}（${cnt[k] || 0}）</button>`;
        box.innerHTML = `<h2>端末の承認${stale ? ' <small style="font-size:12px;font-weight:700;opacity:.6">最新に更新中…</small>' : ""}</h2>
          <p class="hint">アプリを使えるのは、ここで承認した端末だけです。知らない名前は承認しないでください。ホーム画面に追加したアプリは、ブラウザとは別の端末として申請が来ます。</p>
          <div class="row" style="flex-wrap:wrap;gap:8px">${tab("wait", "申請中")}${tab("ok", "承認済み")}${tab("ng", "お断り")}</div>
          ${filter === "wait" && list.length > 1 ? `<div class="row"><button type="button" class="primary" data-rgall="1">申請中をまとめて承認（${list.length}件）</button></div>` : ""}
          ${filter === "ok" ? `<div class="row"><button type="button" class="ghost danger" data-rgreset="1">承認をすべてリセット（お店の端末は残す）</button></div>` : ""}
          <div style="display:flex;flex-direction:column;gap:8px">${list.length ? list.map((r) => `<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;flex-wrap:wrap">
            <div style="flex:1;min-width:160px"><b style="font-size:17px">${esc(r.name || "（名前なし）")}</b>${r.auto ? ` <span style="font-size:11px;font-weight:800;background:#2e9e5b;color:#fff;border-radius:999px;padding:2px 8px">自動承認</span>` : ""}${r.shop ? ` <span style="font-size:11px;font-weight:800;background:#0b3f8c;color:#fff;border-radius:999px;padding:2px 8px">お店の端末</span>` : r.yomi ? ` <small style="opacity:.7">（${esc(r.yomi)}）</small>` : ` <small style="color:#c2412d">よみなし</small>`}<div class="hint" style="margin:2px 0 0">${[r.app, r.kind, fmt(r.at)].filter(Boolean).map(esc).join("・")}</div></div>
            ${r.st !== "ok" ? `<button type="button" class="primary" data-rgok="${r.id}">承認</button>` : ""}
            ${r.st !== "ng" ? `<button type="button" class="ghost danger" data-rgng="${r.id}">${r.st === "ok" ? "取り消す" : "お断り"}</button>` : ""}
            ${r.st !== "wait" ? `<button type="button" class="ghost" data-rgdel="${r.id}">リストから消す</button>` : ""}
          </div>`).join("") : `<p class="hint">${filter === "wait" ? "申請はありません" : "ありません"}</p>`}</div>`;
      };
      box.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        const r = rows.find((x) => x.id === (b.dataset.rgng || b.dataset.rgdel));
        if (b.dataset.rgf) { filter = b.dataset.rgf; draw(); }
        else if (b.dataset.rgok) setSt(b.dataset.rgok, "ok");
        else if (b.dataset.rgng) { if (confirm(`${r ? r.name : ""}さんの端末を${r && r.st === "ok" ? "使えなくします" : "お断りします"}。よろしいですか？`)) setSt(b.dataset.rgng, "ng"); }
        else if (b.dataset.rgdel) { if (confirm(`${r ? r.name : ""}さんの端末をリストから消します。消すと、この端末はもう一度申請できるようになります。`)) db.collection("devices").doc(b.dataset.rgdel).delete().catch(fail); }
        else if (b.dataset.rgreset) {
          /* お客さんの承認・申請中をまとめて消す（お店の端末とお断りは残す）。消された端末は次に開いたとき申請画面に戻る */
          const isShop = (x) => !!x.shop || /お店の端末/.test(x.name || "");
          const del = rows.filter((x) => (x.st === "ok" || x.st === "wait") && !isShop(x));
          if (!del.length) { alert("リセットする承認はありません"); return; }
          if (confirm(`お客さんの承認と申請中、合わせて${del.length}件をすべてリセットします（お店の端末は残します）。\nリセットされた人は、次にアプリを開いたときにもう一度申請が必要になります。元には戻せません。よろしいですか？`)) {
            const chunks = []; for (let i = 0; i < del.length; i += 400) chunks.push(del.slice(i, i + 400));
            Promise.all(chunks.map((c) => { const bt = db.batch(); c.forEach((x) => bt.delete(db.collection("devices").doc(x.id))); return bt.commit(); }))
              .then(() => alert(`${del.length}件をリセットしました`)).catch(fail);
          }
        }
        else if (b.dataset.rgall) {
          const w = rows.filter((x) => x.st === "wait");
          if (confirm(`申請中の${w.length}件をすべて承認します。知らない名前がないか確かめましたか？`)) { const bt = db.batch(); w.forEach((x) => bt.update(db.collection("devices").doc(x.id), { st: "ok" })); bt.commit().catch(fail); }
        }
      });
      /* 読み込みが終わるまでは「読み込み中」と出す（空の一覧を「0人」と見せない） */
      if (rows.length) draw(); else box.innerHTML = `<h2>端末の承認</h2><p class="hint">承認リストを読み込んでいます…</p>`;
      /* 承認済みの人ごとに、アプリ別の承認された場所の数を people/ に書く（自動承認の判断に使う） */
      let lastPeople = "";
      const syncPeople = () => {
        const m = {};
        rows.filter((r) => r.st === "ok" && r.sei && r.mei && r.yomi && !r.shop).forEach((r) => {
          const pid = pidOf(r); const x = m[pid] || (m[pid] = { sei: r.sei, mei: r.mei, yomi: r.yomi, name: r.name, c9: 0, c3: 0 });
          if (r.app === "3C") x.c3++; else x.c9++; });
        const key = JSON.stringify(m); if (key === lastPeople) return; lastPeople = key;
        db.collection("people").get().then((q) => {
          const bt = db.batch(); let k = 0;
          q.docs.forEach((d) => { if (!m[d.id]) { bt.delete(d.ref); k++; } });
          Object.entries(m).forEach(([pid, x]) => { bt.set(db.collection("people").doc(pid), x); k++; });
          if (k) return bt.commit();
        }).catch(() => {});
      };
      const who = () => { const u = auth.currentUser; return u ? (u.isAnonymous ? "匿名（管理者としてログインしていません）" : `${u.email || "?"}${u.emailVerified ? "" : "（メール未確認）"}`) : "ログインしていません"; };
      db.collection("devices").onSnapshot({ includeMetadataChanges: true }, (q) => {
          const fromCache = !!(q.metadata && q.metadata.fromCache);
          if (fromCache && (!q.size || stale)) return;
          rows = q.docs.map((d) => Object.assign({ id: d.id }, d.data())); stale = fromCache; draw();
          if (!fromCache) { syncPeople(); try { localStorage.setItem(CK, JSON.stringify(rows.map((r) => Object.assign({}, r, { at: r.at && r.at.seconds ? { seconds: r.at.seconds } : null })))); } catch (e) {} } },
        (e) => { box.innerHTML = `<h2>端末の承認</h2><p class="hint" style="color:#c2412d"><b>承認リストを読めませんでした</b>（${esc((e && e.code) || "通信")}）。<br>この端末のログイン：${esc(who())}<br>管理者としてログインし直すと読めるようになります。承認のデータは消えていません。</p>`; });
    },
  };
})();
