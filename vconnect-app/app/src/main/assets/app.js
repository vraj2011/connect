import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, doc, setDoc, deleteDoc,
  query, orderBy, where, limit, onSnapshot, Timestamp,
  writeBatch, getDocs, updateDoc, getDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getAuth, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

/* ══════════════════════════════════════════════════
   FIREBASE INIT
══════════════════════════════════════════════════ */
const app = initializeApp({
  apiKey: "AIzaSyDaMfJo9wdh9NLeon8HJrIgGrWtyFt5u2U",
  authDomain: "ff-connect-77241.firebaseapp.com",
  projectId: "ff-connect-77241",
  storageBucket: "ff-connect-77241.firebasestorage.app",
  messagingSenderId: "466798563242",
  appId: "1:466798563242:web:cacf7d676de212a2fd25d3",
  measurementId: "G-GQ3PD0577X"
});
const db = getFirestore(app);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();

/* ══════════════════════════════════════════════════
   CONSTANTS
══════════════════════════════════════════════════ */
const ROOM_TTL    = 12 * 60 * 1000;   // 12 min
const MSG_TTL     = 200 * 1000;        // 200 s
const COOLDOWN    = 60 * 1000;         // 60 s create cooldown
const HEARTBEAT   = 20 * 1000;         // 20 s heartbeat interval
const STALE       = 50 * 1000;         // 50 s stale threshold

// ── Global Presence ──
const PRESENCE_TTL  = 30 * 1000;      // user online window: 30 s
const PRESENCE_PING = 17 * 1000;      // ping Firestore every 17 s

const CK_UID  = 'vconnect_uid';
const CK_NAME = 'vconnect_username';
const CK_RANK = 'vconnect_rank';
const CK_CD   = 'vconnect_last_create';

/* ══════════════════════════════════════════════════
   SMART PLAYER LIMITS (auto maxPlayers by game+mode)
══════════════════════════════════════════════════ */
const PLAYER_LIMITS = {
  FF:   { CS: 4, BR: 4, LW: 2, Craftland: 12, Custom: 12 },
  BGMI: { Classic: 4, TDM: 4, Arcade: 4, Custom: 12 },
  CODM: { Multiplayer: 5, BR: 4, Zombies: 4, Custom: 12 },
  MC:   { Survival: 8, Creative: 8, Bedwars: 8, SkyWars: 8, Servers: 20, Minigames: 8, Custom: 20 }
};

function getMaxPlayers(game, mode) {
  return (PLAYER_LIMITS[game] && PLAYER_LIMITS[game][mode]) || 4;
}

/* ══════════════════════════════════════════════════
   GAME DATA
══════════════════════════════════════════════════ */
const GAMES = {
  FF: { label: 'Free Fire', emoji: '🔥', createTitle: '🔥 Create a Free Fire Room', modes: [
    { value: 'CS',        label: '⚔ Clash Squad (CS)',              short: 'CS',        badgeCls: 'badge-ff-cs',     cardCls: 'mc-ff-cs',     isCustom: false },
    { value: 'BR',        label: '🌿 Battle Royale (BR)',            short: 'BR',        badgeCls: 'badge-ff-br',     cardCls: 'mc-ff-br',     isCustom: false },
    { value: 'LW',        label: '🐺 Lone Wolf (LW)',                short: 'LONE WOLF', badgeCls: 'badge-ff-lw',     cardCls: 'mc-ff-lw',     isCustom: false },
    { value: 'Craftland', label: '🏡 Craftland',                    short: 'CRAFT',     badgeCls: 'badge-ff-craft',  cardCls: 'mc-ff-craft',  isCustom: false },
    { value: 'Custom',    label: '🎲 Custom Room',                   short: 'CUSTOM',    badgeCls: 'badge-ff-custom', cardCls: 'mc-ff-custom', isCustom: true  },
  ]},
  BGMI: { label: 'BGMI', emoji: '🪖', createTitle: '🪖 Create a BGMI Room', modes: [
    { value: 'Classic', label: '🗺 Classic (Erangel / Livik / Sanhok…)', short: 'CLASSIC', badgeCls: 'badge-bgmi-classic', cardCls: 'mc-bgmi-classic', isCustom: false },
    { value: 'TDM',     label: '⚔ Team Deathmatch (TDM / Arena)',        short: 'TDM',     badgeCls: 'badge-bgmi-tdm',     cardCls: 'mc-bgmi-tdm',     isCustom: false },
    { value: 'Arcade',  label: '🎯 Arcade / Quick Match',                 short: 'ARCADE',  badgeCls: 'badge-bgmi-arcade',  cardCls: 'mc-bgmi-arcade',  isCustom: false },
    { value: 'Custom',  label: '🎲 Custom Room',                          short: 'CUSTOM',  badgeCls: 'badge-bgmi-custom',  cardCls: 'mc-bgmi-custom',  isCustom: true  },
  ]},
  CODM: { label: 'COD Mobile', emoji: '💀', createTitle: '💀 Create a COD Mobile Room', modes: [
    { value: 'Multiplayer', label: '🎯 Multiplayer (TDM / Hardpoint / Dom…)', short: 'MP',      badgeCls: 'badge-cod-mp',      cardCls: 'mc-cod-mp',      isCustom: false },
    { value: 'BR',          label: '🌿 Battle Royale',                         short: 'BR',      badgeCls: 'badge-cod-br',      cardCls: 'mc-cod-br',      isCustom: false },
    { value: 'Zombies',     label: '🧟 Zombies',                               short: 'ZOMBIES', badgeCls: 'badge-cod-zombies', cardCls: 'mc-cod-zombies', isCustom: false },
    { value: 'Custom',      label: '🎲 Custom Room',                           short: 'CUSTOM',  badgeCls: 'badge-cod-custom',  cardCls: 'mc-cod-custom',  isCustom: true  },
  ]},
  MC: { label: 'Minecraft', emoji: '⛏', createTitle: '⛏ Create a Minecraft Room', modes: [
    { value: 'Survival',  label: '🌿 Survival',                   short: 'SURVIVAL',  badgeCls: 'badge-mc-survival',  cardCls: 'mc-mc-survival',  isCustom: false },
    { value: 'Creative',  label: '🎨 Creative',                   short: 'CREATIVE',  badgeCls: 'badge-mc-creative',  cardCls: 'mc-mc-creative',  isCustom: false },
    { value: 'Bedwars',   label: '🛏 Bedwars',                    short: 'BEDWARS',   badgeCls: 'badge-mc-bedwars',   cardCls: 'mc-mc-bedwars',   isCustom: false },
    { value: 'SkyWars',   label: '🌤 SkyWars',                    short: 'SKYWARS',   badgeCls: 'badge-mc-skywars',   cardCls: 'mc-mc-skywars',   isCustom: false },
    { value: 'Servers',   label: '🖥 Server / SMP (Share IP)',     short: 'SERVER',    badgeCls: 'badge-mc-servers',   cardCls: 'mc-mc-servers',   isCustom: true  },
    { value: 'Minigames', label: '🎯 Minigames / Mini-server',    short: 'MINIGAMES', badgeCls: 'badge-mc-minigames', cardCls: 'mc-mc-minigames', isCustom: false },
    { value: 'Custom',    label: '🎲 Custom Room',                 short: 'CUSTOM',    badgeCls: 'badge-mc-custom',    cardCls: 'mc-mc-custom',    isCustom: true  },
  ]}
};

const CATS = {
  All: [
    { filter: 'All',  icon: '🎮', label: 'All',        cls: 'ac-all', id: 'cat-all'  },
    { filter: 'FF',   icon: '🔥', label: 'Free Fire',  cls: 'ac-1',   id: 'cat-ff'   },
    { filter: 'BGMI', icon: '🪖', label: 'BGMI',       cls: 'ac-2',   id: 'cat-bgmi' },
    { filter: 'CODM', icon: '💀', label: 'COD Mobile', cls: 'ac-3',   id: 'cat-codm' },
    { filter: 'MC',   icon: '⛏', label: 'Minecraft',  cls: 'ac-mc',  id: 'cat-mc'   },
  ],
  FF: [
    { filter: 'All',          icon: '🎮', label: 'All FF',       cls: 'ac-all', id: 'cat-all' },
    { filter: 'FF_CS',        icon: '⚔',  label: 'Clash Squad',  cls: 'ac-2',   id: 'cat-m1'  },
    { filter: 'FF_BR',        icon: '🌿', label: 'Battle Royale',cls: 'ac-1',   id: 'cat-m2'  },
    { filter: 'FF_LW',        icon: '🐺', label: 'Lone Wolf',    cls: 'ac-5',   id: 'cat-m3'  },
    { filter: 'FF_Craftland', icon: '🏡', label: 'Craftland',    cls: 'ac-3',   id: 'cat-m4'  },
    { filter: 'FF_Custom',    icon: '🎲', label: 'Custom',       cls: 'ac-4',   id: 'cat-m5'  },
  ],
  BGMI: [
    { filter: 'All',          icon: '🎮', label: 'All BGMI', cls: 'ac-all', id: 'cat-all' },
    { filter: 'BGMI_Classic', icon: '🗺', label: 'Classic',  cls: 'ac-2',   id: 'cat-m1'  },
    { filter: 'BGMI_TDM',     icon: '⚔',  label: 'TDM',      cls: 'ac-2',   id: 'cat-m2'  },
    { filter: 'BGMI_Arcade',  icon: '🎯', label: 'Arcade',   cls: 'ac-3',   id: 'cat-m3'  },
    { filter: 'BGMI_Custom',  icon: '🎲', label: 'Custom',   cls: 'ac-4',   id: 'cat-m4'  },
  ],
  CODM: [
    { filter: 'All',               icon: '🎮', label: 'All CODM',    cls: 'ac-all', id: 'cat-all' },
    { filter: 'CODM_Multiplayer',  icon: '🎯', label: 'Multiplayer', cls: 'ac-1',   id: 'cat-m1'  },
    { filter: 'CODM_BR',           icon: '🌿', label: 'Battle Royale',cls: 'ac-2',  id: 'cat-m2'  },
    { filter: 'CODM_Zombies',      icon: '🧟', label: 'Zombies',     cls: 'ac-5',   id: 'cat-m3'  },
    { filter: 'CODM_Custom',       icon: '🎲', label: 'Custom',      cls: 'ac-4',   id: 'cat-m4'  },
  ],
  MC: [
    { filter: 'All',          icon: '🎮', label: 'All MC',    cls: 'ac-all', id: 'cat-all' },
    { filter: 'MC_Survival',  icon: '🌿', label: 'Survival',  cls: 'ac-1',   id: 'cat-m1'  },
    { filter: 'MC_Creative',  icon: '🎨', label: 'Creative',  cls: 'ac-3',   id: 'cat-m2'  },
    { filter: 'MC_Bedwars',   icon: '🛏', label: 'Bedwars',   cls: 'ac-2',   id: 'cat-m3'  },
    { filter: 'MC_SkyWars',   icon: '🌤', label: 'SkyWars',   cls: 'ac-3',   id: 'cat-m4'  },
    { filter: 'MC_Servers',   icon: '🖥', label: 'Servers',   cls: 'ac-4',   id: 'cat-m5'  },
    { filter: 'MC_Minigames', icon: '🎯', label: 'Minigames', cls: 'ac-5',   id: 'cat-m6'  },
    { filter: 'MC_Custom',    icon: '🎲', label: 'Custom',    cls: 'ac-4',   id: 'cat-m7'  },
  ]
};

/* ══════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════ */
function getModeObj(game, modeValue) {
  return (GAMES[game]?.modes || []).find(m => m.value === modeValue)
    || { short: modeValue, badgeCls: 'badge-ff-custom', cardCls: 'mc-ff-custom', isCustom: false };
}
function codeLabel(game, modeValue) {
  const m = getModeObj(game, modeValue);
  if (m.isCustom) return 'Room ID';
  if (game === 'BGMI') return 'Room Code';
  if (game === 'CODM') return 'Lobby Code';
  return 'Team Code';
}

const RI  = { Bronze:'🥉', Silver:'🥈', Gold:'🥇', Platinum:'💠', Diamond:'💎', Heroic:'🔥', Grandmaster:'👑' };
const RC  = { Bronze:'#cd7f32', Silver:'#c0c0c0', Gold:'#ffd700', Platinum:'#00d2ff', Diamond:'#b88fff', Heroic:'#ff8c00', Grandmaster:'#ff3355' };
const rIcon  = r => RI[r] || '';
const rColor = r => RC[r] || 'var(--text-mid)';

/* ══════════════════════════════════════════════════
   STATE
══════════════════════════════════════════════════ */
let uid = null;
let myName = '';
let myRank = localStorage.getItem(CK_RANK) || '';
let activeRoom   = null;   // room data object
let activeDocId  = null;   // firestore doc id of active room
let roomMsgUnsub = null;   // unsubscribe fn for room messages
let hbInt        = null;   // heartbeat interval handle
let roomsCache   = [];     // all live rooms from Firestore
let playersCache = {};     // { [docId]: [{uid, name, rank, lastSeen}] }
let pUnsubs      = {};     // { [docId]: unsubscribe fn }
let pendingRoom  = null;   // room waiting for join confirmation

let activeCreateGame = 'FF';
let activeLiveGame   = 'All';
let activeFilter     = 'All';
let searchQuery      = '';

/* ══════════════════════════════════════════════════
   DOM REFS  (all unique IDs)
══════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);

const cMode    = $('c-mode');
const cRid     = $('c-rid');
const cPass    = $('c-pass');
const cDesc    = $('c-desc');
const cRankSel = $('c-rank');
const btnCreate  = $('btn-create');
const cdNotice   = $('cd-notice');
const passGrp    = $('pass-grp');
const cRidLbl    = $('c-rid-lbl');
const autoSquadVal = $('auto-squad-val');

const roomsGrid = $('rooms-grid');
const roomCnt   = $('room-cnt');
const sRooms = $('s-rooms');
const sFF    = $('s-ff');
const sBGMI  = $('s-bgmi');
const sCOD   = $('s-cod');
const sMC    = $('s-mc');

const catGrid     = $('cat-grid');
const createTitle = $('create-title');

const gMsgs    = $('global-msgs');
const gInp     = $('g-inp');
const gSend    = $('g-send');
const onlineCnt= $('online-cnt');

const sessOv       = $('sess-ov');
const sessTitle    = $('sess-title');
const sessRidLbl   = $('sess-rid-label');
const sessCodeLbl  = $('sess-code-lbl');
const sessModeBadge= $('sess-mode-badge');
const sIdBig       = $('s-id-big');
const sPassBig     = $('s-pass-big');
const sessIdLblBig = $('sess-id-lbl-big');
const sessPlayers  = $('sess-players');
const rMsgs  = $('room-msgs');
const rInp   = $('r-inp');
const rSend  = $('r-send');
const btnLeave = $('btn-leave');

const joinModal = $('join-modal');
const jmRname   = $('jm-rname');
const jmRid     = $('jm-rid');
const jmPass    = $('jm-pass');
const jmErr     = $('jm-err');
const jmCodeLbl = $('jm-code-lbl');
const btnCjoin  = $('btn-cjoin');
const jmForm    = $('jm-form');
const jmOk      = $('jm-ok');
const jmInfo    = $('jm-info');
const jmPgrp    = $('jm-pgrp');

const nameModal  = $('name-modal');
const nameInp    = $('name-inp');
const btnSetname = $('btn-setname');

const upillName    = $('upill-name');
const upill        = $('user-pill');
const notifEl      = $('notif');
const ntxt         = $('ntxt');
const searchInp    = $('search-inp');
const searchClear  = $('search-clear');
const playerBanner = $('player-banner');
const pbNameLbl    = $('pb-name-lbl');
const pbRankLbl    = $('pb-rank-lbl');
const pbEditBtn    = $('pb-edit-btn');
const cwName = $('cw-name');
const cwRank = $('cw-rank');

const authGate = $('auth-gate');
const btnGoogleSignIn = $('btn-google-signin');
const btnSignOut = $('btn-signout');

/* ══════════════════════════════════════════════════
   UTILITY FUNCTIONS
══════════════════════════════════════════════════ */
function genId(n = 8) {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += c[Math.floor(Math.random() * c.length)];
  return s;
}
function fmtMs(ms) {
  if (ms <= 0) return 'EXPIRED';
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
function tsMs(t) { return t instanceof Timestamp ? t.toDate().getTime() : Number(t) || 0; }
function fmtAge(ms) {
  const s = Math.floor((Date.now() - ms) / 1000);
  return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)}m ago`;
}
function esc(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }

window.copyToClipboard = text => navigator.clipboard.writeText(text).then(() => showToast('📋 Copied!'));
$('sess-copy').onclick = () => copyToClipboard(sIdBig.textContent);

function showToast(msg, d = 2500) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), d);
}
function showNotif(msg) {
  ntxt.textContent = msg;
  notifEl.classList.add('show');
  setTimeout(() => notifEl.classList.remove('show'), 3500);
}
function beep() {
  try {
    const ctx = new window.AudioContext();
    [[880,.15],[1100,.1],[660,.12]].forEach(([f, dur], i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.frequency.value = f; o.type = 'sine';
      const t = ctx.currentTime + i * .12;
      g.gain.setValueAtTime(.22, t);
      g.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.start(t); o.stop(t + dur + .05);
    });
  } catch(e) {}
}
function renderMention(text) {
  return text.replace(/@(\w+)/g, (m, u) => {
    const isMe = myName && u.toLowerCase() === myName.toLowerCase();
    return `<span class="${isMe ? 'mention-me' : 'mention'}">${esc(m)}</span>`;
  });
}
function isMentioned(text) { return myName && new RegExp(`@${myName}`, 'i').test(text); }

/* ══════════════════════════════════════════════════
   COOLDOWN
══════════════════════════════════════════════════ */
function cdRem() { const l = +localStorage.getItem(CK_CD) || 0; const r = COOLDOWN - (Date.now() - l); return r > 0 ? r : 0; }
function setCd() { localStorage.setItem(CK_CD, Date.now()); }
function updateCdUI() {
  const r = cdRem();
  if (r > 0) {
    btnCreate.disabled = true;
    cdNotice.style.display = 'block';
    cdNotice.textContent = `⏳ Wait ${Math.ceil(r / 1000)}s`;
    setTimeout(updateCdUI, 1000);
  } else {
    btnCreate.disabled = false;
    cdNotice.style.display = 'none';
  }
}

/* ══════════════════════════════════════════════════
   GAME TABS (Create panel)
══════════════════════════════════════════════════ */
window.populateModeSelect = function(game) {
  const modes = GAMES[game].modes;
  cMode.innerHTML = '';
  modes.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.value;
    opt.textContent = m.label;
    cMode.appendChild(opt);
  });
  onModeChange();
}

document.querySelectorAll('.gtab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.gtab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    activeCreateGame = tab.dataset.game;
    createTitle.textContent = GAMES[activeCreateGame].createTitle;
    populateModeSelect(activeCreateGame);
    buildCatGrid(activeCreateGame === 'All' ? 'All' : activeCreateGame);
    cRid.value = ''; cDesc.value = '';
    // Switch hero banner
    if(window.switchHero) window.switchHero(activeCreateGame);
    // Swap rank options for Minecraft (no traditional ranks)
    updateRankSelectForGame(activeCreateGame);
    showToast(`${GAMES[activeCreateGame].emoji} Switched to ${GAMES[activeCreateGame].label}`);
  });
});

function updateRankSelectForGame(game) {
  if (!cRankSel) return;
  cRankSel.innerHTML = '';
  const defaultOpt = document.createElement('option');
  defaultOpt.value = ''; defaultOpt.textContent = '— Select Rank —';
  cRankSel.appendChild(defaultOpt);
  if (game === 'MC') {
    const mcRanks = [
      ['Newcomer','🌱 Newcomer'],['Member','⛏ Member'],['Builder','🏗 Builder'],
      ['Veteran','🎖 Veteran'],['Expert','💎 Expert'],['Pro','🏆 Pro'],
      ['Legend','👑 Legend']
    ];
    mcRanks.forEach(([v,l]) => {
      const o = document.createElement('option'); o.value=v; o.textContent=l;
      cRankSel.appendChild(o);
    });
  } else {
    const ranks = [
      ['Bronze','🥉 Bronze'],['Silver','🥈 Silver'],['Gold','🥇 Gold'],
      ['Platinum','💠 Platinum'],['Diamond','💎 Diamond'],['Heroic','🔥 Heroic'],
      ['Grandmaster','👑 Grandmaster']
    ];
    ranks.forEach(([v,l]) => {
      const o = document.createElement('option'); o.value=v; o.textContent=l;
      cRankSel.appendChild(o);
    });
  }
}

/* ══════════════════════════════════════════════════
   MODE CHANGE  →  auto update maxPlayers display
══════════════════════════════════════════════════ */
function onModeChange() {
  const m    = cMode.value;
  const mObj = getModeObj(activeCreateGame, m);
  const isCustom = mObj.isCustom;
  const lbl  = codeLabel(activeCreateGame, m);

  cRidLbl.textContent = lbl;
  cRidLbl.style.color = isCustom ? 'var(--gold)' : 'var(--text-mid)';
  passGrp.style.display = isCustom ? '' : 'none';
  if (!isCustom) cPass.value = '';

  // Update auto squad display
  const mp = getMaxPlayers(activeCreateGame, m);
  if (autoSquadVal) autoSquadVal.textContent = mp;
}
cMode.addEventListener('change', onModeChange);

/* ══════════════════════════════════════════════════
   CAT GRID BUILDER
══════════════════════════════════════════════════ */
window.buildCatGrid = function(gameKey) {
  const cats = CATS[gameKey] || CATS.All;
  catGrid.innerHTML = '';
  cats.forEach(cat => {
    const d = document.createElement('div');
    d.className = 'cat-card' + (cat.filter === 'All' ? ' ' + cat.cls : '');
    d.dataset.filter = cat.filter;
    d.dataset.cls    = cat.cls;
    d.dataset.cid    = cat.id;
    d.innerHTML = `<span class="cat-icon">${cat.icon}</span><span class="cat-lbl">${cat.label}</span><span class="cat-cnt" id="${cat.id}">0</span>`;
    d.addEventListener('click', () => {
      if (activeLiveGame === 'All' && cat.filter !== 'All') {
        const mainPill = document.querySelector(`.live-game-pill[data-lgame="${cat.filter}"]`);
        if (mainPill) { mainPill.click(); return; }
      }
      activeFilter = cat.filter;
      catGrid.querySelectorAll('.cat-card').forEach(c => { c.className = 'cat-card'; });
      d.classList.add(cat.cls);
      renderRooms();
    });
    catGrid.appendChild(d);
  });
  activeFilter = 'All';
}

/* ══════════════════════════════════════════════════
   LIVE GAME PILLS
══════════════════════════════════════════════════ */
document.querySelectorAll('.live-game-pill').forEach(pill => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.live-game-pill').forEach(p => p.className = 'live-game-pill');
    const g = pill.dataset.lgame;
    activeLiveGame = g;
    const ac = g === 'FF' ? 'active-ff' : g === 'BGMI' ? 'active-bgmi' : g === 'CODM' ? 'active-cod' : g === 'MC' ? 'active-mc' : 'active-all';
    pill.classList.add(ac);
    buildCatGrid(g); renderRooms(); updateStats();
  });
});

/* ══════════════════════════════════════════════════
   SEARCH
══════════════════════════════════════════════════ */
searchInp.addEventListener('input', () => {
  searchQuery = searchInp.value.trim().toLowerCase();
  searchClear.classList.toggle('show', !!searchQuery);
  renderRooms();
});
searchClear.addEventListener('click', () => {
  searchInp.value = ''; searchQuery = '';
  searchClear.classList.remove('show'); renderRooms();
});

/* ══════════════════════════════════════════════════
   CREATE ROOM
══════════════════════════════════════════════════ */
btnCreate.addEventListener('click', async () => {
  const name = myName.trim();
  if (!name) { showToast('⚠️ Set your name first'); upill.click(); return; }

  const game   = activeCreateGame;
  const mode   = cMode.value;
  const roomId = cRid.value.trim();
  const pass   = cPass.value.trim();
  const desc   = cDesc.value.trim();
  const rank   = cRankSel.value || myRank || '';

  if (!roomId) { showToast('⚠️ Enter the game code first!'); cRid.focus(); return; }

  const mObj = getModeObj(game, mode);
  if (mObj.isCustom && !pass) { showToast('⚠️ Custom rooms need a password'); cPass.focus(); return; }
  if (cdRem() > 0) { updateCdUI(); return; }
  if (rank && rank !== myRank) { myRank = rank; localStorage.setItem(CK_RANK, rank); updateNameUI(); }

  // Auto-determine maxPlayers from game + mode
  const maxPlayers = getMaxPlayers(game, mode);

  btnCreate.disabled = true;
  btnCreate.textContent = 'Creating…';
  try {
    const docRef = await addDoc(collection(db, 'rooms'), {
      name, roomId, password: pass, mode, game_name: game, rank,
      description: desc, maxPlayers,
      createdAt: Timestamp.now(),
      expiresAt: Timestamp.fromMillis(Date.now() + ROOM_TTL),
      creatorUid: uid
    });
    console.log('[v-connect:BGMI,FF,COD] Room created:', docRef.id, 'maxPlayers:', maxPlayers);
    setCd();
    cRid.value = ''; cDesc.value = '';
    showToast(`✅ ${GAMES[game].emoji} Room is live! Max ${maxPlayers} players`);
    
    // Trigger Native AdMob Interstitial if wrapper supports it
    if (window.AndroidAds && window.AndroidAds.showInterstitial) {
      window.AndroidAds.showInterstitial();
    }
  } catch(e) {
    console.error('[v-connect:BGMI,FF,COD] Create room error:', e);
    showToast('❌ Error — check Firestore rules');
    btnCreate.disabled = false;
  }
  btnCreate.textContent = '🚀 CREATE ROOM';
  updateCdUI();
});

/* ══════════════════════════════════════════════════
   NAME / RANK UI
══════════════════════════════════════════════════ */
window.updateNameUI = function() {
  upillName.textContent = myName || 'SET NAME';
  if (upill) upill.style.display = 'flex';
  if (btnSignOut) btnSignOut.classList.add('show');
  if (myName) {
    playerBanner.classList.add('show');
    pbNameLbl.textContent = myName;
    pbRankLbl.textContent  = myRank ? `${rIcon(myRank)} ${myRank}` : 'Not set';
    pbRankLbl.style.color  = myRank ? rColor(myRank) : 'var(--text-lo)';
  } else {
    playerBanner.classList.remove('show');
  }
  cwName.textContent  = myName || 'SET YOUR NAME FIRST';
  cwName.style.color  = myName ? 'var(--cyan)' : 'var(--red)';
  if (myRank) {
    cwRank.style.display = 'inline';
    cwRank.textContent   = `${rIcon(myRank)} ${myRank}`;
    cwRank.style.color   = rColor(myRank);
  } else {
    cwRank.style.display = 'none';
  }
  if (myRank && cRankSel) cRankSel.value = myRank;
}

function updateRankGrid(rank) {
  document.querySelectorAll('.rank-opt').forEach(el => el.classList.toggle('selected', el.dataset.rank === rank));
}
document.querySelectorAll('.rank-opt').forEach(el => el.addEventListener('click', () => updateRankGrid(el.dataset.rank)));

function showNamePrompt() {
  nameInp.value = myName;
  updateRankGrid(myRank);
  nameModal.classList.add('open');
  setTimeout(() => nameInp.focus(), 200);
}

upill.addEventListener('click', showNamePrompt);
pbEditBtn.addEventListener('click', showNamePrompt);

btnSetname.addEventListener('click', () => {
  const n = nameInp.value.trim();
  if (!n) { showToast('⚠️ Enter a name'); return; }
  const sel = document.querySelector('.rank-opt.selected');
  const r   = sel ? sel.dataset.rank : '';
  myName = n; myRank = r;
  localStorage.setItem(CK_NAME, n);
  r ? localStorage.setItem(CK_RANK, r) : localStorage.removeItem(CK_RANK);
  updateNameUI();
  nameModal.classList.remove('open');
  showToast('✅ Profile saved!');
});

nameInp.addEventListener('keydown', e => { if (e.key === 'Enter') btnSetname.click(); });
nameModal.addEventListener('click', e => { if (e.target === nameModal) nameModal.classList.remove('open'); });

/* ══════════════════════════════════════════════════
   GLOBAL CHAT
══════════════════════════════════════════════════ */
gSend.addEventListener('click', sendGlobal);
gInp.addEventListener('keydown', e => { if (e.key === 'Enter') sendGlobal(); });

async function sendGlobal() {
  const text = gInp.value.trim();
  if (!text) return;
  if (!myName) { showNamePrompt(); return; }
  gInp.value = '';
  try {
    await addDoc(collection(db, 'global_messages'), {
      text, author: myName, uid,
      createdAt: Timestamp.now(),
      expiresAt: Timestamp.fromMillis(Date.now() + MSG_TTL)
    });
  } catch(e) {
    console.error('[v-connect:BGMI,FF,COD] Chat send error:', e);
    showToast('❌ Send failed');
  }
}

window.listenGlobalChat = function() {
  const q = query(collection(db, 'global_messages'), orderBy('createdAt', 'desc'), limit(60));
  onSnapshot(q, snap => {
    const n = Date.now(), msgs = [];
    snap.forEach(d => {
      const data = { id: d.id, ...d.data() };
      if (tsMs(data.expiresAt) > n) msgs.push(data);
    });
    msgs.reverse();
    gMsgs.innerHTML = '';
    msgs.forEach(m => gMsgs.appendChild(buildMsg(m, false)));
    gMsgs.scrollTop = gMsgs.scrollHeight;
    // Note: online count is now updated by listenPresence() — not here.
  });
}

/* ══════════════════════════════════════════════════
   PRESENCE SYSTEM
   Collection: presence/{uid}
   Fields:     uid, name, lastActive (serverTimestamp)
   Online if:  Date.now() - lastActive < PRESENCE_TTL (30 s)
   Ping every: PRESENCE_PING (17 s)
══════════════════════════════════════════════════ */
let presencePingInt = null;

async function pingPresence() {
  if (!uid) return;
  try {
    await setDoc(
      doc(db, 'presence', uid),
      { uid, name: myName || '(anonymous)', lastActive: serverTimestamp() },
      { merge: true }
    );
  } catch (e) {
    console.warn('[GG Presence] Ping failed:', e);
  }
}

window.initPresence = function() {
  if (presencePingInt) clearInterval(presencePingInt);
  pingPresence();
  presencePingInt = setInterval(pingPresence, PRESENCE_PING);
  console.log('[GG Presence] Initialised. Ping every', PRESENCE_PING, 'ms');
}

window.listenPresence = function() {
  onSnapshot(collection(db, 'presence'), snap => {
    const now = Date.now();
    let active = 0;
    snap.forEach(d => {
      const lastMs = tsMs(d.data().lastActive);
      if (lastMs && now - lastMs < PRESENCE_TTL) active++;
    });
    onlineCnt.textContent = `● ${active} online`;
  });
}

function buildMsg(m, isRoom) {
  const div = document.createElement('div');
  div.className = 'cmsg';
  const isMe = m.uid === uid;
  if (!isMe && isMentioned(m.text)) {
    beep();
    showNotif(`💬 @${myName} mentioned in ${isRoom ? 'room' : 'global'} chat`);
  }
  div.innerHTML = `
    <span class="cmsg-author ${isMe ? 'me-a' : ''}">${esc(m.author)}</span>
    <span class="cmsg-text">${renderMention(esc(m.text))}</span>
    <span class="cmsg-time">${fmtAge(tsMs(m.createdAt))}</span>`;
  return div;
}

/* ══════════════════════════════════════════════════
   ROOMS LISTENER (onSnapshot)
══════════════════════════════════════════════════ */
window.listenRooms = function() {
  const q = query(collection(db, 'rooms'), orderBy('createdAt', 'desc'));
  onSnapshot(q, snap => {
    const n = Date.now();
    roomsCache = [];
    snap.forEach(d => {
      const data = { id: d.id, ...d.data() };
      if (tsMs(data.expiresAt) > n) roomsCache.push(data);
    });
    renderRooms();
    updateStats();
    updateTabCounts();

    // Attach player listeners for new rooms; clean up stale ones
    roomsCache.forEach(r => { if (!pUnsubs[r.id]) attachPlayerListener(r.id); });
    Object.keys(pUnsubs).forEach(id => {
      if (!roomsCache.find(r => r.id === id)) {
        pUnsubs[id](); delete pUnsubs[id]; delete playersCache[id];
      }
    });
  });
}

/* ══════════════════════════════════════════════════
   PLAYER LISTENER (subcollection per room)
══════════════════════════════════════════════════ */
function attachPlayerListener(docId) {
  console.log('[v-connect:BGMI,FF,COD] Attaching player listener for room:', docId);
  pUnsubs[docId] = onSnapshot(collection(db, 'rooms', docId, 'players'), snap => {
    const n = Date.now();
    playersCache[docId] = [];
    snap.forEach(d => {
      const p = { id: d.id, ...d.data() };
      // Only count players seen within STALE threshold
      if (tsMs(p.lastSeen) > n - STALE) playersCache[docId].push(p);
    });

    // Update the card in the grid (if visible)
    const card = document.querySelector(`.room-card[data-id="${docId}"]`);
    const room = roomsCache.find(r => r.id === docId);
    if (card && room) updateCardPlayers(card, docId, room.maxPlayers || 4);

    // Update session overlay if this is the active room
    if (activeDocId === docId) renderSessPlayers();
  });
}

/* ══════════════════════════════════════════════════
   FILTER & RENDER ROOMS
══════════════════════════════════════════════════ */
function getGameFromFilter(f) { if (f === 'All') return null; return f.split('_')[0]; }
function getModeFromFilter(f) { const p = f.split('_'); if (p.length < 2) return null; return p.slice(1).join('_'); }

function filterRooms() {
  return roomsCache.filter(r => {
    const rGame = (r.game_name || 'FF').toUpperCase();
    if (activeLiveGame !== 'All' && rGame !== activeLiveGame) return false;
    if (activeFilter !== 'All') {
      const fGame = getGameFromFilter(activeFilter);
      const fMode = getModeFromFilter(activeFilter);
      if (fGame && rGame !== fGame) return false;
      if (fMode && r.mode !== fMode) return false;
    }
    if (searchQuery) {
      const q = searchQuery;
      if (!(r.name || '').toLowerCase().includes(q) && !(r.roomId || '').toLowerCase().includes(q)) return false;
    }
    return true;
  });
}

window.renderRooms = function() {
  roomsGrid.innerHTML = '';
  const filtered = filterRooms();
  if (!filtered.length) {
    const e = document.createElement('div');
    e.className = 'empty-state';
    const s  = !!searchQuery;
    const gn = activeLiveGame !== 'All' ? GAMES[activeLiveGame]?.label : '';
    e.innerHTML = `<span class="empty-icon">${s ? '🔍' : '🎮'}</span>
      <h3>${s ? 'No Rooms Found' : gn ? `No ${gn} Rooms` : 'No Active Rooms'}</h3>
      <p>${s ? 'Try a different name or code' : gn ? `Create the first ${gn} room!` : 'Be the first to create one!'}</p>`;
    roomsGrid.appendChild(e);
  } else {
    filtered.forEach(r => roomsGrid.appendChild(buildCard(r)));
  }
  const t = filtered.length;
  roomCnt.textContent = `${t} room${t !== 1 ? 's' : ''}`;
  updateCatCounts();
}

function updateTabCounts() {
  ['FF', 'BGMI', 'CODM'].forEach(g => {
    const el = $(`tab-cnt-${g}`);
    if (el) el.textContent = roomsCache.filter(r => (r.game_name || 'FF').toUpperCase() === g).length;
  });
}
function updateStats() {
  sRooms.textContent = roomsCache.length;
  sFF.textContent    = roomsCache.filter(r => (r.game_name || 'FF').toUpperCase() === 'FF').length;
  sBGMI.textContent  = roomsCache.filter(r => (r.game_name || '').toUpperCase() === 'BGMI').length;
  sCOD.textContent   = roomsCache.filter(r => (r.game_name || '').toUpperCase() === 'CODM').length;
  if(sMC) sMC.textContent = roomsCache.filter(r => (r.game_name || '').toUpperCase() === 'MC').length;
}
function updateCatCounts() {
  const cats = CATS[activeLiveGame] || CATS.All;
  cats.forEach(cat => {
    const el = $(cat.id); if (!el) return;
    let cnt;
    if (cat.filter === 'All') {
      cnt = activeLiveGame === 'All'
        ? roomsCache.length
        : roomsCache.filter(r => (r.game_name || 'FF').toUpperCase() === activeLiveGame).length;
    } else {
      const fGame = getGameFromFilter(cat.filter), fMode = getModeFromFilter(cat.filter);
      cnt = roomsCache.filter(r => {
        const rGame = (r.game_name || 'FF').toUpperCase();
        if (fGame && rGame !== fGame) return false;
        if (fMode && r.mode !== fMode) return false;
        return true;
      }).length;
    }
    el.textContent = cnt;
  });
}

/* ══════════════════════════════════════════════════
   GAME TAG HELPER
══════════════════════════════════════════════════ */
function getGameTag(game) {
  const g = (game || 'FF').toUpperCase();
  if (g === 'BGMI') return `<span class="game-tag game-tag-bgmi">🪖 BGMI</span>`;
  if (g === 'CODM') return `<span class="game-tag game-tag-codm">💀 CODM</span>`;
  if (g === 'MC')   return `<span class="game-tag game-tag-mc">⛏ MC</span>`;
  return `<span class="game-tag game-tag-ff">🔥 FF</span>`;
}

/* ══════════════════════════════════════════════════
   BUILD CARD  (complete, no truncation)
══════════════════════════════════════════════════ */
function buildCard(room) {
  const game    = (room.game_name || 'FF').toUpperCase();
  const mObj    = getModeObj(game, room.mode);
  const card    = document.createElement('div');
  card.className = `room-card ${mObj.cardCls}`;
  card.dataset.id = room.id;

  const expMs    = tsMs(room.expiresAt);
  const lbl      = codeLabel(game, room.mode);
  const isCustom = mObj.isCustom;
  const showPass = isCustom && room.password;
  const rankStr  = room.rank
    ? `<span style="color:${rColor(room.rank)}">${rIcon(room.rank)} ${room.rank}</span>`
    : '';
  const descHtml = room.description
    ? `<div class="card-desc">${esc(room.description)}</div>`
    : '';
  const maxP = room.maxPlayers || 4;
  const isMe = room.creatorUid === uid;

  card.innerHTML = `
    <div class="card-accent"></div>
    <div class="card-body">
      <div class="card-top">
        <div class="creator-info">
          ${getGameTag(game)}
          <div class="creator-name">${esc(room.name)}${isMe ? ' <span style="color:var(--cyan);font-size:.45rem">(YOU)</span>' : ''}</div>
          <div class="creator-sub">${rankStr}</div>
        </div>
        <div class="card-badges">
          <span class="mode-badge ${mObj.badgeCls}">${mObj.short}</span>
          <span class="need-badge need-open" data-need="${room.id}">? / ${maxP}</span>
        </div>
      </div>
      ${descHtml}
      <div class="rid-box">
        <span class="rid-lbl">${lbl}</span>
        <span class="rid-val">${esc(room.roomId)}</span>
        <button class="copy-btn" onclick="copyToClipboard('${esc(room.roomId)}')">⧉</button>
      </div>
      <div class="squad-row">
        <div class="squad-pills" data-room="${room.id}"></div>
        <span class="squad-count" data-sc="${room.id}">0 / ${maxP}</span>
      </div>
      <div class="card-footer">
        <span class="timer" data-exp="${expMs}">${fmtMs(expMs - Date.now())}</span>
        <button class="btn btn-join" data-room-id="${room.id}" onclick="handleJoinClick('${room.id}')">
          ⚡ JOIN
        </button>
      </div>
    </div>`;

  // Inject live player data if already cached
  if (playersCache[room.id]) updateCardPlayers(card, room.id, maxP);

  // Kick off live timer
  startCardTimer(card, expMs);

  return card;
}

/* ══════════════════════════════════════════════════
   UPDATE CARD PLAYERS  (inject into existing card)
══════════════════════════════════════════════════ */
function updateCardPlayers(card, docId, maxP) {
  const players = playersCache[docId] || [];
  const pillsEl = card.querySelector(`.squad-pills[data-room="${docId}"]`);
  const countEl = card.querySelector(`.squad-count[data-sc="${docId}"]`);
  const needEl  = card.querySelector(`.need-badge[data-need="${docId}"]`);
  const joinBtn = card.querySelector(`button.btn-join[data-room-id="${docId}"]`);
  if (!pillsEl || !countEl) return;

  const count  = players.length;
  const isFull = count >= maxP;
  const amIn   = players.some(p => p.id === uid);

  // Render pills
  pillsEl.innerHTML = '';
  players.forEach(p => {
    const pill = document.createElement('div');
    const isMe = p.id === uid;
    pill.className = `ppill${isMe ? ' me-pill' : ''}`;
    pill.innerHTML = `<div class="pd"></div><span class="pn" title="${esc(p.name)}">${esc(p.name)}</span>`;
    pillsEl.appendChild(pill);
  });
  // Empty slots
  const empty = Math.max(0, maxP - count);
  for (let i = 0; i < Math.min(empty, 4); i++) {
    const slot = document.createElement('div');
    slot.className = 'empty-slot';
    pillsEl.appendChild(slot);
  }

  // Count badge
  countEl.textContent = `${count} / ${maxP}`;
  countEl.className   = `squad-count${isFull ? ' full' : ''}`;

  // Need badge
  if (needEl) {
    needEl.textContent  = `${count} / ${maxP}`;
    needEl.className    = `need-badge ${isFull ? 'need-full' : 'need-open'}`;
  }

  // Join button state
  if (joinBtn) {
    if (amIn) {
      joinBtn.textContent = '👁 VIEW';
      joinBtn.className   = 'btn btn-join';
      joinBtn.style.color = 'var(--cyan)';
      joinBtn.style.borderColor = 'rgba(0,210,255,.4)';
    } else if (isFull) {
      joinBtn.textContent = '🔒 FULL';
      joinBtn.disabled    = true;
      joinBtn.className   = 'btn btn-join';
      joinBtn.style.opacity = '.45';
    } else {
      joinBtn.textContent   = '⚡ JOIN';
      joinBtn.disabled      = false;
      joinBtn.className     = 'btn btn-join';
      joinBtn.style.opacity = '';
      joinBtn.style.color   = '';
      joinBtn.style.borderColor = '';
    }
  }
}

/* ══════════════════════════════════════════════════
   CARD TIMER  (live countdown)
══════════════════════════════════════════════════ */
function startCardTimer(card, expMs) {
  const timerEl = card.querySelector('.timer');
  if (!timerEl) return;
  const tick = () => {
    const rem = expMs - Date.now();
    timerEl.textContent = fmtMs(rem);
    timerEl.classList.toggle('urgent', rem < 120000);
    if (rem > 0) {
      setTimeout(() => {
        if (!card.isConnected) return; // card removed from DOM — stop
        tick();
      }, 1000);
    }
  };
  tick();
}

/* ══════════════════════════════════════════════════
   JOIN FLOW  (no password required — instant join)
══════════════════════════════════════════════════ */
window.handleJoinClick = function(docId) {
  if (!myName) { showNamePrompt(); return; }

  const room = roomsCache.find(r => r.id === docId);
  if (!room) { showToast('⚠️ Room not found'); return; }

  const players = playersCache[docId] || [];
  const amIn    = players.some(p => p.id === uid);

  // If already in — open session view directly
  if (amIn) { 
    openSession(room); 
    return; 
  }

  // Check if full
  const maxP = room.maxPlayers || 4;
  if (players.length >= maxP) { showToast('🔒 Room is full!'); return; }

  // Show join modal (no password for non-custom; show for custom)
  pendingRoom = room;
  const lbl   = codeLabel((room.game_name || 'FF').toUpperCase(), room.mode);
  jmRname.textContent     = esc(room.name);
  jmRid.value             = room.roomId;
  jmCodeLbl.textContent   = lbl;
  jmErr.style.display     = 'none';
  jmForm.style.display    = '';
  jmOk.style.display      = 'none';

  const isCustom = getModeObj((room.game_name || 'FF').toUpperCase(), room.mode).isCustom;
  jmPgrp.style.display = isCustom ? '' : 'none';
  if (jmPass) jmPass.value = '';

  joinModal.classList.add('open');
};

$('jm-close').addEventListener('click', () => {
  joinModal.classList.remove('open');
  pendingRoom = null;
});
joinModal.addEventListener('click', e => { if (e.target === joinModal) { joinModal.classList.remove('open'); pendingRoom = null; } });

btnCjoin.addEventListener('click', async () => {
  if (!pendingRoom) return;
  const room   = pendingRoom;
  const docId  = room.id;
  const players = playersCache[docId] || [];
  const maxP    = room.maxPlayers || 4;

  // Double-check capacity
  if (players.length >= maxP) {
    jmErr.textContent = '🔒 Room just filled up!';
    jmErr.style.display = 'block';
    return;
  }
  // Duplicate check
  if (players.some(p => p.id === uid)) {
    joinModal.classList.remove('open');
    openSession(room);
    return;
  }

  btnCjoin.disabled = true;
  btnCjoin.textContent = 'Joining…';
  try {
    // Use uid as doc ID — idempotent, prevents duplicates
    await setDoc(doc(db, 'rooms', docId, 'players', uid), {
      name: myName,
      rank: myRank || '',
      uid,
      lastSeen: Timestamp.now()
    });
    console.log('[v-connect:BGMI,FF,COD] Joined room:', docId);

    // Show success state
    jmForm.style.display = 'none';
    jmOk.style.display   = 'block';
    const game  = (room.game_name || 'FF').toUpperCase();
    const mObj  = getModeObj(game, room.mode);
    jmInfo.innerHTML = `
      <p>Host: <strong>${esc(room.name)}</strong></p>
      <p>Mode: <strong>${mObj.short}</strong></p>
      <p>${codeLabel(game, room.mode)}: <strong>${esc(room.roomId)}</strong></p>`;

    // Auto-open session after short delay
    setTimeout(() => {
      joinModal.classList.remove('open');
      openSession(room);
      pendingRoom = null;
      
      // Trigger Native AdMob Interstitial if wrapper supports it
      if (window.AndroidAds && window.AndroidAds.showInterstitial) {
        window.AndroidAds.showInterstitial();
      }
    }, 1500);

  } catch(e) {
    console.error('[v-connect:BGMI,FF,COD] Join error:', e);
    jmErr.textContent   = '❌ Join failed — try again';
    jmErr.style.display = 'block';
  }
  btnCjoin.disabled    = false;
  btnCjoin.textContent = '✅ JOIN NOW';
});

/* ══════════════════════════════════════════════════
   SESSION OVERLAY  (Room Lobby)
══════════════════════════════════════════════════ */
function openSession(room) {
  activeRoom  = room;
  activeDocId = room.id;

  const game  = (room.game_name || 'FF').toUpperCase();
  const mObj  = getModeObj(game, room.mode);
  const lbl   = codeLabel(game, room.mode);

  sessTitle.textContent       = `${esc(room.name)}'s Room`;
  sessRidLbl.textContent      = room.roomId;
  sessCodeLbl.textContent     = lbl;
  sessIdLblBig.textContent    = lbl;
  sIdBig.textContent          = room.roomId;
  sPassBig.textContent        = room.password || 'NONE';
  sessModeBadge.textContent   = mObj.short;
  sessModeBadge.className     = `mode-badge ${mObj.badgeCls}`;

  sessOv.classList.add('open');
  renderSessPlayers();
  listenRoomChat(room.id);
  startHeartbeat(room.id);
  showNotif(`🎮 Entered ${room.name}'s lobby`);
}

function renderSessPlayers() {
  if (!activeDocId) return;
  const players = playersCache[activeDocId] || [];
  const room    = roomsCache.find(r => r.id === activeDocId) || activeRoom;
  const maxP    = room?.maxPlayers || 4;

  sessPlayers.innerHTML = '';
  players.forEach(p => {
    const row  = document.createElement('div');
    const isMe = p.id === uid;
    row.className = 'prow';
    row.innerHTML = `
      <div class="pd"></div>
      <span class="pn2">${esc(p.name)}</span>
      ${p.rank ? `<span style="color:${rColor(p.rank)};font-size:.6rem">${rIcon(p.rank)}</span>` : ''}
      ${isMe ? '<span class="me-tag">YOU</span>' : ''}`;
    sessPlayers.appendChild(row);
  });
  // Empty slots
  const empty = Math.max(0, maxP - players.length);
  for (let i = 0; i < empty; i++) {
    const row = document.createElement('div');
    row.className = 'prow empty';
    row.innerHTML = `<div class="pd"></div><span class="pn2">Empty Slot</span>`;
    sessPlayers.appendChild(row);
  }
}

/* ══════════════════════════════════════════════════
   LEAVE ROOM
══════════════════════════════════════════════════ */
btnLeave.addEventListener('click', async () => {
  if (!activeDocId) { sessOv.classList.remove('open'); return; }

  try {
    await deleteDoc(doc(db, 'rooms', activeDocId, 'players', uid));
    console.log('[v-connect:BGMI,FF,COD] Left room:', activeDocId);
  } catch(e) {
    console.error('[v-connect:BGMI,FF,COD] Leave error:', e);
  }

  stopHeartbeat();
  if (roomMsgUnsub) { roomMsgUnsub(); roomMsgUnsub = null; }
  rMsgs.innerHTML = '';
  activeRoom  = null;
  activeDocId = null;
  sessOv.classList.remove('open');
  showToast('👋 Left the room');
});

/* ══════════════════════════════════════════════════
   HEARTBEAT  (keeps player presence alive)
══════════════════════════════════════════════════ */
function startHeartbeat(docId) {
  stopHeartbeat();
  const beat = async () => {
    if (!activeDocId || activeDocId !== docId) return;
    try {
      await setDoc(doc(db, 'rooms', docId, 'players', uid), {
        name: myName, rank: myRank || '', uid,
        lastSeen: Timestamp.now()
      }, { merge: true });
    } catch(e) { console.warn('[v-connect:BGMI,FF,COD] Heartbeat error:', e); }
  };
  beat(); // immediate
  hbInt = setInterval(beat, HEARTBEAT);
}
function stopHeartbeat() {
  if (hbInt) { clearInterval(hbInt); hbInt = null; }
}

/* ══════════════════════════════════════════════════
   ROOM CHAT
══════════════════════════════════════════════════ */
function listenRoomChat(docId) {
  if (roomMsgUnsub) { roomMsgUnsub(); roomMsgUnsub = null; }
  rMsgs.innerHTML = '';
  const q = query(collection(db, 'rooms', docId, 'messages'), orderBy('createdAt', 'asc'), limit(100));
  roomMsgUnsub = onSnapshot(q, snap => {
    snap.docChanges().forEach(change => {
      if (change.type === 'added') {
        const m = { id: change.doc.id, ...change.doc.data() };
        rMsgs.appendChild(buildMsg(m, true));
        rMsgs.scrollTop = rMsgs.scrollHeight;
      }
    });
  });
}

rSend.addEventListener('click', sendRoomMsg);
rInp.addEventListener('keydown', e => { if (e.key === 'Enter') sendRoomMsg(); });

async function sendRoomMsg() {
  const text = rInp.value.trim();
  if (!text || !activeDocId) return;
  if (!myName) { showNamePrompt(); return; }
  rInp.value = '';
  try {
    await addDoc(collection(db, 'rooms', activeDocId, 'messages'), {
      text, author: myName, uid,
      createdAt: Timestamp.now()
    });
  } catch(e) {
    console.error('[v-connect:BGMI,FF,COD] Room chat send error:', e);
    showToast('❌ Message failed');
  }
}

/* ══════════════════════════════════════════════════
   AUTH AND INIT
══════════════════════════════════════════════════ */
onAuthStateChanged(auth, user => {
  if (user) {
    if (authGate) authGate.classList.add('hidden');
    uid = user.uid;
    myName = user.displayName;
    updateNameUI();

    // Check if we need to set them in localStorage for compatibility
    localStorage.setItem(CK_UID, uid);
    localStorage.setItem(CK_NAME, myName);

    // Initialise systems now that we have a user
    populateModeSelect(activeCreateGame);
    buildCatGrid('All');
    updateCdUI();
    listenRooms();
    listenGlobalChat();
    initPresence();
    listenPresence();
  } else {
    // If not user hide content and show login gate
    if (authGate) authGate.classList.remove('hidden');
    playerBanner.classList.remove('show');
    // clear listeners
    if (presencePingInt) clearInterval(presencePingInt);
    roomsCache = [];
    renderRooms();
  }
});

if (btnGoogleSignIn) {
  btnGoogleSignIn.addEventListener('click', () => {
    if (window.location.protocol === 'file:') {
      showToast('❌ Google Auth blocks file:// protocol. Please use a local server (e.g. VS Code Live Server).', 5000);
      return;
    }
    signInWithPopup(auth, provider).catch(err => {
      console.error('Login error', err);
      showToast('❌ Login Failed: ' + err.message);
    });
  });
}

if (btnSignOut) {
  btnSignOut.addEventListener('click', () => {
    signOut(auth);
  });
}

console.log('[v-connect:BGMI,FF,COD] App initialized');
