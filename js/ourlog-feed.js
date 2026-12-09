/* [ourlog 피드 계산] 배지 → 갈래, 댓글 목록, 좋아요·팔로워 숫자(팔로워는 내레이션도 여기 값을 쓴다). DOM 없음 — verify가 검산한다.
   점수·배지·엔딩에는 영향을 주지 않는다(보기만 하는 연출). 설계 docs/superpowers/specs/2026-11-20-ourlog-design.md */

const VARIANT = { full: 'right', half: 'half', none: 'wrong' };

export const variantOf = badge => VARIANT[badge] || null;

/* right·wrong은 목록 그대로, half는 right 목록에 post.comments.half를 at 위치에 끼운 새 배열 */
export function commentsFor(post, variant) {
  const c = post.comments;
  if (variant !== 'half') return c[variant].slice();
  const list = c.right.slice();
  [...c.half].sort((a, b) => a.at - b.at).forEach(h => list.splice(h.at, 0, { who: h.who, text: h.text }));
  return list;
}

/* half는 right 그림 */
export const imageKey = (post, variant) => post.img[variant === 'half' ? 'right' : variant];

/* 캡션: half 글이 없으면 right 글. 값이 문자열이 아니면 빈 글 — 화면에 undefined·null이 나오지 않게(2026-11-24 플레이테스트 [1]) */
export function captionFor(post, variant) {
  const c = post && post.caption ? post.caption : {};
  const v = variant === 'half' && typeof c.half !== 'string' ? 'right' : variant;
  return typeof c[v] === 'string' ? c[v] : '';
}

/* 게시물을 올린 때의 📈를 그 편에 적어 둔다(알림 카드가 뜨는 순간 = 게시물이 올라온 순간). 지난 게시물 좋아요가 지금 📈로 다시 계산되지 않게(플레이테스트 [7]) */
export function recordPost(state, ep) {
  if (!state || !state.stats || !Number.isInteger(state.stats.fame)) return;
  state.postFame = { ...(state.postFame || {}), [ep]: state.stats.fame };
}

/* 그 게시물의 📈: 적어 둔 값, 없으면(옛 저장·아직 안 올린 편) 지금 📈 */
export function fameAt(state, ep) {
  const v = state && state.postFame ? state.postFame[ep] : undefined;
  if (Number.isInteger(v)) return v;
  return state && state.stats && Number.isInteger(state.stats.fame) ? state.stats.fame : 0;
}

/* ── 팔로워 수의 단일 원천(2026-12-09 플레이테스트 [1]) ──
   내레이션은 "10만"·"50만"인데 ourlog 프로필은 3.2만·4만이던 것. 이제 둘 다 여기서 나온다.
   FOLLOWER_BASE[편] = 그 편 내레이션이 말하는 숫자(인트로·EP1 10만, EP3 50만 — 글에는 {팔로워} 토큰으로 적는다).
   ourlog 프로필 = 기준값 + 📈에 따른 덤(0~15%). 기준값보다 작아지지 않고, 📈가 오르면 늘고 내리면 준다.
   편이 넘어가도 줄지 않게 덤(15%)은 다음 편 기준값과의 차이보다 작게 둔다(verify가 지킨다) */
export const FOLLOWER_BASE = { 1: 100000, 2: 250000, 3: 500000, 4: 600000, 5: 750000, 6: 900000 };
export const FOLLOWER_BONUS = 0.15;
const epOf = ep => (Object.hasOwn(FOLLOWER_BASE, ep) ? ep : 1);

export const followerBase = ep => FOLLOWER_BASE[epOf(ep)];

/* 편 + 📈 0~100 → 팔로워(100 단위) */
export function followersFor(ep, fame) {
  const f = Math.max(0, Math.min(100, Math.round(Number(fame) || 0)));
  return Math.round(followerBase(ep) * (1 + FOLLOWER_BONUS * f / 100) / 100) * 100;
}

/* 내레이션 글의 {팔로워} → 그 편 기준값("10만"). 인트로는 ep 1 */
export const withFollowers = (text, ep) => String(text).replace(/\{팔로워\}/g, fmtCount(followerBase(ep)));

/* 좋아요 = 그 게시물을 올린 편의 팔로워 × 12% × 갈래 배율(live: 막 올렸을 때 / later: 나중에 다시 볼 때).
   ep·fame 모두 게시물에 붙은 값이라 편이 지나도 숫자가 바뀌지 않는다 */
export function likesFor(post, variant, fame, mode, ep) {
  return Math.round(followersFor(ep, fame) * 0.12 * post.likes[mode][variant]);
}

/* 게시물 시간 표시: 이번 편(state.ep) 글만 '방금', 지난 편 글은 편 이름(2026-12-09 플레이테스트 [6] —
   예전엔 피드 맨 위 글이 늘 '방금'이라 EP3을 하는 중에도 EP2 글이 '방금'이었다) */
export const isCurrentPost = (state, ep) => !!state && state.ep === ep;

/* 배지가 있는 EP만, 최신(큰 ep) 먼저 */
export function feedOf(state) {
  return state.badges
    .map((b, i) => ({ ep: i + 1, variant: variantOf(b) }))
    .filter(x => x.variant !== null)
    .reverse();
}

/* 1만 미만 1,234 / 1만 이상 2.4만(.0 생략) */
export function fmtCount(n) {
  if (n < 10000) return n.toLocaleString('en-US');
  return String(Math.round(n / 1000) / 10) + '만';
}
