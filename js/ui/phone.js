/* phone.js — 폰 껍데기의 움직임 (v0.6): 시계·날짜, 홈 화면 상태(스토리/알림/평소), 앱 열기·닫기, 뒤로 가기, 장식 앱.
   규칙 계산 없음. 게임 진행(무엇을 언제 여는가)은 main.js가 정하고, 여기는 화면만 바꾼다. */
import { STRINGS } from '../../data/strings.js';

const $ = id => document.getElementById(id);
// 스피커 권한이나 저장소가 없어도 화면 알림은 계속 표시한다.
const soundKey = 'luna.notificationSound';
let sound = true, audio;
try { sound = localStorage.getItem(soundKey) !== 'off'; } catch {}
export const soundEnabled = () => sound;
function unlockSound() {
  if (!sound || audio?.state === 'running') return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!audio || audio.state === 'closed') audio = new Audio();
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch {}
}
export function setSound(on) {
  sound = on;
  try { localStorage.setItem(soundKey, on ? 'on' : 'off'); } catch {}
  if (on) unlockSound();
}
let lastBubble = -Infinity;
export function chime(app) {
  if (!sound || document.hidden) return;
  if (!audio || audio.state === 'closed') unlockSound();
  if (!audio) return;
  const ctx = audio;
  const play = () => {
    if (!sound || document.hidden || ctx.state !== 'running') return;
    const bubble = app === 'bubble';
    if (bubble && performance.now() - lastBubble < 350) return;
    if (bubble) lastBubble = performance.now();
    const notes = bubble ? [880] : app === 'ourlog' ? [659.25, 830.61, 987.77] : [783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      const at = now + i * (app === 'ourlog' ? .085 : .12);
      osc.frequency.value = hz;
      if (bubble) osc.frequency.exponentialRampToValueAtTime(620, at + .085);
      const peak = bubble ? .105 : .21;
      const end = at + (bubble ? .13 : .36);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(peak, at + .009);
      gain.gain.linearRampToValueAtTime(peak * .55, at + (bubble ? .035 : .08));
      gain.gain.exponentialRampToValueAtTime(.0001, end);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(end + .01);
    });
  };
  if (ctx.state === 'running') play();
  else {
    const deadline = performance.now() + 1200;
    ctx.resume().then(() => { if (performance.now() < deadline) play(); }).catch(() => {});
  }
}
const LAYER = { messenger: 'phoneWrap', notes: 'appNotes', settings: 'appSettings', ourlog: 'appOurlog' };
const DOCK = { messenger: 'dockMsg', notes: 'dockNotes', settings: 'dockSettings', ourlog: 'homeOurlog' };

/* ── 시계·날짜: 분이 바뀔 때마다 ── */
export function startClock() {
  const d = new Date();
  const hm = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  $('phoneTime').textContent = hm;
  $('lockClock').textContent = hm;
  $('lockDate').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
  $('calDow').textContent = '일월화수목금토'[d.getDay()];
  $('calDay').textContent = d.getDate();
  setTimeout(startClock, (60 - d.getSeconds()) * 1000 + 50);
}

/* ── 홈 화면 상태 ── story: 스토리 카드가 덮고 앱은 안 눌림 / notify: 알림 대기 / idle: 평소 */
export function setHome(state) {
  $('scr-ep').dataset.home = state;
  sync();
}
const homeState = () => $('scr-ep').dataset.home;

export function showNotify({ room, preview }) {
  const b = $('notifBanner');
  b.querySelector('.nb-room').textContent = room;
  b.querySelector('.nb-preview').textContent = preview;
  b.querySelector('.nb-time').textContent = STRINGS.ui.lockNow;
  $('homeHint').textContent = STRINGS.ui.notifyHint;
  setHome('notify');
  placeNotify();
  b.classList.add('in');
  chime('messenger');
}

/* 알림 배너는 점수 카드(EP 제목·수치) 바로 아래에 띄운다(2026-11-24 플레이테스트 [8] — 상단에 떠서 카드를 가렸다).
   카드 높이는 편마다 다르다(EP1은 점수 설명 한 줄이 더 있다). 레이아웃 좌표(offset)로 재서 기기 틀의 scale()과 무관하다 */
function placeNotify() {
  const b = $('notifBanner'), w = document.querySelector('#homeScreen .home-widget'), home = $('homeScreen');
  if (!w || !home) return;
  let top = 0;
  for (let el = w; el && el !== b.offsetParent; el = el.offsetParent) top += el.offsetTop;
  top += w.offsetHeight - home.scrollTop + 8;
  b.style.top = top > 0 ? top + 'px' : '';
}

export function clearNotify() {
  $('notifBanner').classList.remove('in');
  $('homeHint').textContent = '';
  if (homeState() === 'notify') setHome('idle');
}

/* ── 앱 층 ── stack의 맨 뒤가 맨 위에 열린 앱 */
const stack = [];
let armed = false, locked = false, held = false;
let sheetCloser = null;

export const topApp = () => stack[stack.length - 1] || null;
export const isOpen = name => stack.includes(name);

/* 가려진 층은 키보드·읽어 주기에도 닿지 않게 */
function sync() {
  const top = topApp();
  $('homeScreen').inert = homeState() === 'story' || stack.length > 0;
  Object.keys(LAYER).forEach(n => {
    $(LAYER[n]).inert = isOpen(n) && n !== top;
    $(LAYER[n]).style.zIndex = isOpen(n) ? String(10 + stack.indexOf(n)) : '';   // 나중에 연 앱이 위(문서 순서와 무관하게)
  });
  $('scr-ep').dataset.msgopen = isOpen('messenger') ? '1' : '';
}

/* 앱이 닫힐 때 한 번 부를 것(ourlog 실시간 → 정산). 열려 있는 앱에만 걸린다 — 열리지 않은 앱에 건 콜백이
   나중에 상관없는 닫기에서 불리지 않게(2026-11-20). 걸렸으면 true */
const closedOnce = {};
export function onceClosed(name, fn) {
  if (!isOpen(name)) return false;
  closedOnce[name] = fn;
  return true;
}

export function openApp(name) {
  if (!LAYER[name] || isOpen(name)) return;
  delete closedOnce[name];                         // 새로 여는 앱에 남아 있던 옛 콜백은 버린다
  stack.push(name);
  $(LAYER[name]).classList.add('on');
  sync();
  arm();
  const back = $(LAYER[name]).querySelector('.app-back');
  if (back && !locked) back.focus({ preventScroll: true });
}

export function closeApp(name, restoreFocus = true) {
  const n = name || topApp();
  const i = stack.indexOf(n);
  if (i < 0) return;
  stack.splice(i, 1);
  $(LAYER[n]).classList.remove('on');
  sync();
  if (restoreFocus && !stack.length) $(DOCK[n]).focus({ preventScroll: true });
  const f = closedOnce[n]; delete closedOnce[n];   // 한 번만 부르고 지운다(‹·뒤로 가기 모두 closeApp을 지난다)
  if (f) f();
}

/* 잠깐 붙잡기(답장을 보낸 뒤 결과가 오기까지): 뒤로 버튼·뒤로 가기를 무시하되 화면은 그대로 둔다 */
export function holdApps(on) { held = on; }
export function onSheetBack(fn) { sheetCloser = fn; }

/* 적기 단계처럼 "끝내야 나갈 수 있는" 동안: 뒤로 버튼을 숨기고 뒤로 가기를 무시 */
export function lockApps(on) {
  locked = on;
  $('app').toggleAttribute('data-locked', on);
}

/* ── 뒤로 가기 ── 방문 기록을 한 칸만 쓴다. 프로그램이 history.back()을 부르지 않는다(경합 방지).
   앱이 닫힌 뒤 한 칸이 남아 있으면 홈에서의 첫 뒤로 가기가 한 번 헛돌 수 있다 — 감수한다. */
export function armBack() { arm(); }
function arm() {
  if (armed) return;
  if (history.state && history.state.lunaApp) { armed = true; return; }   // 새로 고침 뒤에도 그 칸이 남아 있다 — 또 쌓지 않는다
  try { history.pushState({ lunaApp: 1 }, ''); armed = true; } catch (e) { /* 일부 환경에서 막혀도 게임은 계속 */ }
}

function onPopState() {
  armed = false;                                   // 방금 그 한 칸을 썼다
  const popup = $('popup').classList.contains('show') || !$('olNotice').hidden;   // ourlog 알림 카드도 팝업처럼(뒤 메신저가 닫히지 않게)
  const sheet = $('productSheet');                 // 산출물 층(앱 스택 밖 — 엔딩 화면에서도 열린다)
  if (locked || held || popup) { if (stack.length || sheet.classList.contains('on')) arm(); return; }   // 무시하고 한 칸 되채움
  if (sheet.classList.contains('on')) { if (sheetCloser) sheetCloser(); else sheet.classList.remove('on'); if (stack.length) arm(); return; }
  if (stack.length) { closeApp(); if (stack.length) arm(); }
}

/* ── 초기화 ── 독 아이콘 클릭을 거는 곳은 여기 하나뿐 */
export function initPhone({ onMessenger, onNotes, onSettings, onOurlog }) {
  for (const type of ['click','keydown','touchend']) document.addEventListener(type,unlockSound,{capture:true,passive:true});
  const A = STRINGS.ui.apps;
  const label = { homeOurlog: A.ourlog, appCal: A.cal, dockCall: A.call, dockMsg: A.msg, dockNotes: A.notes, dockSettings: A.settings };
  Object.keys(label).forEach(id => {
    const el = $(id);
    el.querySelector('.app-name').textContent = label[id];
    // 장식 앱은 div + aria-hidden(2026-11-20) — 읽어 주기·Tab에서 빠진다. 눌러도 흔들리기만
  });
  document.querySelectorAll('.app-back').forEach(b => b.setAttribute('aria-label', STRINGS.ui.back));

  const guarded = fn => () => { if (homeState() !== 'story' && !held) fn(); };
  $('notifBanner').onclick = guarded(onMessenger);
  $('dockMsg').onclick = guarded(onMessenger);
  $('dockNotes').onclick = guarded(onNotes || (() => openApp('notes')));
  $('homeOurlog').onclick = guarded(onOurlog || (() => openApp('ourlog')));
  $('dockSettings').onclick = guarded(onSettings || (() => openApp('settings')));

  document.querySelectorAll('.app-back').forEach(b => { b.onclick = () => { if (!locked && !held) closeApp(); }; });
  document.querySelectorAll('.app-decor').forEach(a => {     // 장식 앱: 살짝 흔들리고 끝
    a.onclick = () => { a.classList.remove('nope'); void a.offsetWidth; a.classList.add('nope'); };
  });
  window.addEventListener('popstate', onPopState);
  window.addEventListener('resize', () => { if ($('notifBanner').classList.contains('in')) placeNotify(); });   // 창 크기가 바뀌면 카드 높이도 바뀐다
  sync();
}
