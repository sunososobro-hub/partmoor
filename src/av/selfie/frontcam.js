/* The front camera, opened on a press and never left on. Every way out stops every track: close(), a hidden tab, a page that is left,
 * a camera that the phone takes back. Nothing is asked before open(). Needs no three.js, sends nothing anywhere.
 *
 *   const cam = Partmoor.createFrontCam({ onClose: why => ui.cameraOff(why) });
 *   button.onclick = async () => { const got = await cam.open({ width: 640 }); if (!got.ok) say(WORDS[got.why]); else step(cam.video); };
 *   cam.close();
 */

/** Names of browsers that live inside another app, where a camera is often refused */
const INSIDE = /\bLine\/|FBA[NV]|FB_IAB|Instagram|Barcelona|Threads|MicroMessenger|Twitter|TikTok|musical_ly|BytedanceWebview|; wv\)/;

/** Is this the browser inside LINE, Threads and the like? */
export const isInsideApp = (agent = globalThis.navigator?.userAgent ?? '') => INSIDE.test(agent);

/** Why a camera cannot be had, as one word; '' while nothing speaks against it. Asks nobody and opens nothing.
 *  'insecure' not https · 'missing' this browser has none to give */
export function cameraTrouble({ navigator: nav = globalThis.navigator, secure = globalThis.isSecureContext } = {}) {
  if (typeof nav?.mediaDevices?.getUserMedia === 'function') return '';
  return secure === false ? 'insecure' : 'missing';
}

/** What a refused getUserMedia means: 'denied' | 'none' (no such camera) | 'busy' (another app has it) | 'framed' (shown inside another site) | 'inside' (browser of another app) | 'failed' */
export function readRefusal(error, { framed = false, inside = false } = {}) {
  const name = error?.name ?? '';
  if (/^(NotFound|DevicesNotFound|OverconstrainedError|ConstraintNotSatisfied)/.test(name)) return 'none';
  if (/^(NotReadable|TrackStart|Abort)/.test(name)) return 'busy';
  if (framed) return 'framed';
  if (inside) return 'inside';
  return /^(NotAllowed|PermissionDenied|Security)/.test(name) ? 'denied' : 'failed';
}

const isFramed = () => { try { return window.self !== window.top; } catch { return true; } };

/**
 * @param {object} o
 *   onClose(why)   the camera went off: 'closed' | 'hidden' | 'left' | 'ended' (taken away by the phone)
 *   video          a <video> of the game's own; otherwise one of 2 x 2 px is put into the page (an iPhone draws no frames of one that is not in it)
 * @returns {{ open, close, live, opening, video, destroy }}
 *   open({ width, height, facing = 'user' }) -> { ok: true } or { ok: false, why }: the words of readRefusal and cameraTrouble, and 'closed' when close() came first
 */
export function createFrontCam({ onClose = () => {}, video = null } = {}) {
  let stream = null, turn = 0, opening = false, own = false;
  const halt = s => { for (const t of s?.getTracks?.() ?? []) try { t.stop(); } catch { /* gone already */ } };
  const close = (why = 'closed') => {
    const was = stream || opening;
    turn++; opening = false;
    halt(stream); stream = null;
    if (video) { try { video.pause(); } catch { /* never played */ } video.srcObject = null; }
    if (was) onClose(why);
  };
  const hidden = () => { if (document.hidden) close('hidden'); }, left = () => close('left');
  // in the capture phase: a game that stops these events must not keep the camera on
  document.addEventListener('visibilitychange', hidden, true); window.addEventListener('pagehide', left, true);

  const api = {
    get live() { return !!stream; }, get opening() { return opening; }, get video() { return video; },
    async open({ width = 640, height = 0, facing = 'user' } = {}) {
      const trouble = cameraTrouble();
      if (trouble) return { ok: false, why: isInsideApp() ? 'inside' : trouble };
      if (stream) return { ok: true };
      const mine = ++turn; opening = true;
      let got;
      // without a height the camera keeps its own shape; either way it is read back from the video
      try { got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: width }, ...(height ? { height: { ideal: height } } : {}) } }); }
      catch (e) { if (mine !== turn) return { ok: false, why: 'closed' }; opening = false; return { ok: false, why: readRefusal(e, { framed: isFramed(), inside: isInsideApp() }) }; }
      // closed, left or hidden while the browser was still asking: the camera that came too late goes straight off
      if (mine !== turn || document.hidden) { halt(got); if (mine === turn) opening = false; return { ok: false, why: 'closed' }; }
      stream = got; opening = false;
      if (!video) { video = document.createElement('video'); own = true; video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none'; document.body.append(video); }
      video.muted = video.playsInline = video.autoplay = true; video.setAttribute('playsinline', '');
      video.srcObject = got;
      for (const t of got.getTracks()) t.addEventListener?.('ended', () => { if (stream === got) close('ended'); });
      try { await video.play(); } catch { /* it plays by itself, or with the next touch */ }
      return mine === turn ? { ok: true } : { ok: false, why: 'closed' };
    },
    close: () => close(),
    destroy() { close(); document.removeEventListener('visibilitychange', hidden, true); window.removeEventListener('pagehide', left, true); if (own) video.remove(); },
  };
  return api;
}
