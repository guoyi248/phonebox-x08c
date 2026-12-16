// Appended to widgets/basic.js at build time. Other media cards keep the stock renderer.
import { runShortcut as runQQShortcut, idle as panelIdle66, nightOn as panelNight66 } from '../main.js';
import { lyricAt as findQQLine } from './lyrics.js';

const standardMedia66 = W.media.create;
W.media.create = function (box, ctx) {
  if (ctx.o.qqMusic !== true) return standardMedia66.call(this, box, ctx);
  return createQQMusic66(box, ctx);
};

// Chromium 66 has no String.matchAll, so repeat timestamps using RegExp.exec.
function qqLines66(raw) {
  const timed = [], plain = [];
  let offset = 0, remaining = 49152;
  for (const row of String(raw || '').split(/\r?\n/).slice(0, 1200)) {
    const meta = row.match(/^\s*\[offset:([+-]?\d+)\]/i);
    if (meta) { offset = Math.min(30000, Math.max(-30000, Number(meta[1]))); continue; }
    const lead = row.match(/^\s*(?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+/);
    if (!lead) { if (row.trim() && !/^\s*\[/.test(row)) plain.push(row.trim()); continue; }
    const re = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
    const text = row.slice(lead[0].length).trim();
    let stamp;
    while ((stamp = re.exec(lead[0])) && timed.length < 1500) {
      if (text.length > remaining) break;
      remaining -= text.length;
      const ms = Math.round((Number(stamp[1]) * 60 + Number(stamp[2].replace(':', '.'))) * 1000);
      timed.push({ ms, text });
    }
  }
  for (const item of timed) item.ms -= offset;
  return { timed: timed.sort((a, b) => a.ms - b.ms), plain };
}

const qqLyricsNotice66 = {
  disabled: '电脑上没有同名 LRC，联网匹配未开启',
  metadata: '歌名或歌手信息不足，无法匹配歌词',
  missing: '未找到匹配的歌词，可在电脑添加同名 LRC',
  searching: '正在匹配歌词…',
  instrumental: '纯音乐',
  error: '暂时无法连接歌词库，稍后自动重试',
  offline: '暂时无法从电脑读取歌词'
};

function createQQMusic66(box, { page, w, o }) {
  const query = '?qq=1&widget=' + encodeURIComponent(page.id + '/' + w.id);
  const q = s => box.querySelector(s);
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const session = () => {
    const m = resolveMedia('pc').media;
    return m && !m.phone && m.app === 'QQ 音乐' ? m : null;
  };
  const songKey = m => m ? [m.title, m.artist, m.album, m.durMs].join('\n') : '';
  const onPage = () => !document.hidden && pages[curPage] && pages[curPage].id === page.id;
  box.classList.add('qq66');
  // The stock transport and icons keep their original touch targets and ARIA roles.
  box.innerHTML = mediaHtml();
  q('.m-top').remove();
  q('.m-swap').remove();
  const controls = q('.m-controls'), progress = q('.m-progress'), vol = q('.vol');
  const bar = q('.bar'), fill = q('.fill'), pos = q('.m-pos'), dur = q('.m-dur'), tip = q('.scrub-tip');
  const previous = q('[data-media=prev]'), play = q('[data-media=playpause]'), next = q('[data-media=next]');
  const volume = q('.volr'), level = q('.vol-val'), mute = q('.mute');
  const btn = h('button', 'qq66-open', '打开 QQ 音乐');
  const badge = h('div', 'qq66-brand', h('span', 'qq66-note', '♫'), 'QQ 音乐');
  const title = h('h1', 'qq66-title', 'QQ 音乐');
  const artist = h('div', 'qq66-artist');
  const status = h('div', 'qq66-state');
  const lyrics = h('div', 'qq66-lyrics');
  const note = h('div', 'qq66-lyrics-note');
  const clockButton = h('button', 'qq66-clock', '暂停跟随');
  const browseButton = h('button', 'qq66-browse', '重新对时');
  const syncTools = h('div', 'qq66-calibrate', clockButton, browseButton);
  syncTools.hidden = true;
  const label = h('div', 'qq66-label', h('span', 'qq66-emblem', '♫'), h('span', 'qq66-caption', 'QQ 音乐'));
  const cover = h('img', 'qq66-cover'); cover.alt = ''; cover.hidden = true;
  const rotor = h('div', 'qq66-rotor', label, cover);
  const disc = h('div', 'qq66-disc', h('div', 'qq66-press', rotor));
  disc.setAttribute('aria-hidden', 'true');
  box.append(disc, badge, h('div', 'qq66-info', title, artist), lyrics, note, btn, status, vol, syncTools);
  previous.setAttribute('aria-label', '上一首'); play.setAttribute('aria-label', '播放或暂停');
  next.setAttribute('aria-label', '下一首'); mute.setAttribute('aria-label', 'QQ 音乐静音');
  volume.setAttribute('aria-label', 'QQ 音乐音量'); bar.setAttribute('aria-label', '播放进度');
  let local = null, lastKey = '', art = '', rawLyrics = '', lines = [], follow = false, line = -2;
  let due = 0, loading = false, dead = false, active = false, heardAt = 0, lastSec = -1, hasWords = false;
  let dragging = null, adjusting = false, quietUntil = 0, volumeTimer = 0, busy = false;
  let estimate = null, sampledAt = 0, epoch = 0, retryArtAt = 0, artFailures = 0;
  const timedSession = m => !!(m && m.durMs > 0 && m.title);
  const lyricPosition = () => estimate ? estimate.pos + (estimate.running ? performance.now() - estimate.at : 0) : 0;
  const stack = h('div', 'qq66-stack');
  const rows = Array.from({length:6}, () => h('div', 'qq66-line'));
  rows.forEach(r => stack.appendChild(r));
  const live = () => session() || local || {};
  const stats = () => session() && D.state?.mediaAudio || local?.audio;
  const available = () => !!stats() && stats().canControl !== false;
  // One revolution in 45 seconds. Cap paints on this WebView and never accumulate
  // missed frames. The same transform drives the album and the no-art label.
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let spinning = false, spinTimer = 0, spinFrame = 0, since = 0, angle = 0;
  const audible = m => m ? !!m.playing : !!heardAt && Date.now() - heardAt < 6000;
  const shouldSpin = () => !dead && active && !panelIdle66() && !panelNight66 &&
    onPage() && online !== false && !reduced.matches && audible(session());
  function stopDisc() {
    if (!spinning) return;
    spinning = false;
    clearTimeout(spinTimer); cancelAnimationFrame(spinFrame);
    spinTimer = spinFrame = 0;
    rotor.classList.remove('turning');
  }
  function turnDisc() {
    if (!spinning || !shouldSpin()) { stopDisc(); return; }
    const now = performance.now();
    angle = (angle + Math.min(200, now - since) * 360 / 45000) % 360;
    since = now;
    rotor.style.transform = 'rotate(' + angle.toFixed(3) + 'deg)';
    spinTimer = setTimeout(() => { spinFrame = requestAnimationFrame(turnDisc); }, 64);
  }
  function syncDisc() {
    if (!shouldSpin()) { stopDisc(); return; }
    if (spinning) return;
    spinning = true; since = performance.now();
    rotor.classList.add('turning');
    spinFrame = requestAnimationFrame(turnDisc);
  }
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await runQQShortcut(btn, o.shortcut || 'qqmusic');
      if (btn.classList.contains('err')) toast('电脑未能打开 QQ 音乐');
      due = 0;
    } finally { btn.disabled = false; }
  });
  cover.onload = () => {
    if (art && cover.naturalWidth) { cover.hidden = false; artFailures = retryArtAt = 0; }
  };
  cover.onerror = () => {
    cover.hidden = true;
    if (art && ++artFailures < 3) retryArtAt = Date.now() + 2200;
  };
  function paintCover(m) {
    // Never use a stale session ID (e.g. from the browser) or query another player's art.
    const file = String(local?.coverId || '');
    const id = m?.artId ? String(m.artId) : file.indexOf('local-') === 0 ? file : '';
    if (art !== id) {
      art = id; cover.hidden = true; artFailures = retryArtAt = 0;
      if (!id) { cover.removeAttribute('src'); return; }
    } else if (!retryArtAt || Date.now() < retryArtAt) return;
    retryArtAt = 0;
    cover.src = API + '/art' + query + '&id=' + encodeURIComponent(id) + '&attempt=' + artFailures;
  }

  function showLines(m, ms) {
    if (!follow) return;
    const i = findQQLine(lines, ms);
    if (line === i) return;
    const step = line >= 1 && i === line + 1;
    line = i;
    rows.forEach((row,k) => {
      const j = Math.max(0, i - 1) + k, entry = lines[j];
      row.hidden = !entry;
      row.className = 'qq66-line' + (j === i ? ' current' : j < i ? ' previous' : '');
      setText(row, entry ? entry.text || '· · ·' : '');
      if (entry && m?.canSeek) row.dataset.ms = String(entry.ms);
      else row.removeAttribute('data-ms');
    });
    // Animate one line change, never the whole page or a continuously rotating layer.
    if (step && active && !dragging && stack.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      stack.animate([{transform:'translateY(5.4vh)'}, {transform:'translateY(0)'}], {duration:230,easing:'ease-out'});
  }
  function showSheet(data) {
    if (follow) { lyrics.appendChild(stack); return; }
    if (!lines.length) { lyrics.textContent = data.plain.join('\n'); return; }
    const fragment = document.createDocumentFragment();
    for (const l of lines.slice(0,500)) {
      if (!l.text) continue;
      const cue = h('div', 'qq66-cue', l.text);
      cue.dataset.ms = String(l.ms);
      fragment.appendChild(cue);
    }
    lyrics.appendChild(fragment);
  }
  function metadata(m) {
    const details = live(), name = details.title || local?.title || '';
    const who = details.artist || local?.artist || '';
    const visibleName = name || (local?.source === 'window' ? '等待播放' : 'QQ 音乐');
    setText(title, visibleName);
    title.classList.toggle('long',visibleName.length > 13);
    setText(artist, [who, details.album || local?.albumName].filter(Boolean).join('  ·  ') ||
      (name ? '' : online === false ? '电脑未连接' : '在电脑端播放歌曲，歌名会同步到这里'));
    paintCover(m);
    const lrc = local?.lrc || '';
    const timed = timedSession(m);
    if (timed || online === false) estimate = null;
    const mode = timed ? 'session' : estimate ? 'estimate' : 'browse';
    if (rawLyrics !== lrc || lyrics.dataset.timed !== mode) {
      lyrics.dataset.timed = mode;
      rawLyrics = lrc; line = -2;
      const data = qqLines66(lrc);
      lines = data.timed.some(l => l.text) ? data.timed : [];
      follow = (timed || !!estimate) && lines.length > 0;
      hasWords = lines.length > 0 || data.plain.length > 0;
      lyrics.classList.toggle('plain', !follow && hasWords);
      lyrics.replaceChildren();
      lyrics.scrollTop = 0;
      if (hasWords) showSheet(data);
    }
    const origin = local?.lyricStatus === 'lrclib' ? 'LRCLIB' : '本地 LRC';
    const tip = follow ? (timed ? '逐句同步' : estimate.running ? '估算跟随' : '估算已暂停') :
      lines.length ? '点正在唱的一句，开始估算跟随' : '上下滑动查看歌词';
    setText(note, !name ? '' : hasWords ?
      (tip + '  ·  ' + origin) :
      (qqLyricsNotice66[local?.lyricStatus] || (local ? '未读取到有效歌词' : '正在读取歌词…')));
    note.classList.toggle('no-words', !hasWords);
    syncTools.hidden = !estimate || !follow;
    setText(clockButton, estimate?.running ? '暂停跟随' : '继续跟随');
    const streaming = audible(m);
    const canPlay = !!m;
    box.classList.toggle('playing', !!m?.playing);
    box.classList.toggle('qq66-moving', !!(streaming && active));
    syncDisc();
    box.classList.toggle('qq66-session', canPlay);
    box.classList.toggle('qq66-has-text', !!name);
    controls.hidden = !canPlay; progress.hidden = !timed;
    btn.hidden = canPlay || !!name;
    setText(status, m ? (m.playing ? '正在播放' : '已暂停') :
      name ? (streaming ? '电脑端播放中' : '电脑端曲目') : '电脑端');
    if (timed) {
      setText(dur, fmtTime(m.durMs));
      bar.setAttribute('aria-valuemax', String(Math.round(m.durMs / 1000)));
      bar.setAttribute('aria-disabled', String(!m.canSeek));
    }
    const audio = stats();
    vol.hidden = !available();
    if (audio && !adjusting && Date.now() >= quietUntil) paintVolume(audio.volume, audio.muted);
  }
  function paintPosition(m, ms) {
    if (!timedSession(m)) {
      if (estimate && follow) showLines(null, lyricPosition());
      return;
    }
    const ratio = Math.max(0, Math.min(1, ms / m.durMs));
    if (dragging || Math.floor(ms / 1000) !== lastSec) fill.style.width = ratio * 100 + '%';
    if (dragging) { bar.style.setProperty('--tip', ratio * 100 + '%'); setText(tip, fmtTime(ms)); }
    const sec = Math.floor(ms / 1000);
    if (sec !== lastSec) {
      lastSec = sec; setText(pos, fmtTime(ms));
      bar.setAttribute('aria-valuenow', String(sec)); bar.setAttribute('aria-valuetext', fmtTime(ms));
    }
    showLines(m, ms);
  }
  function refresh() {
    if (dead) return;
    const m = session();
    metadata(m);
    if (!dragging) paintPosition(m, mediaPosMs(m));
  }
  async function readLocal(key) {
    if (loading || !active || online === false || Date.now() < due) return;
    loading = true;
    const previous = local, generation = epoch;
    try {
      const revision = previous?.rev ? '&lyricsRev=' + encodeURIComponent(previous.rev) : '';
      const reading = await api('/lyrics' + query + revision);
      const m = session();
      if (dead || generation !== epoch || key !== songKey(m) || !onPage()) return;
      if (!reading || (key && (reading.source !== 'session' || (m.title && reading.title !== m.title)
        || (m.artist && reading.artist !== m.artist)))) {
        due = Date.now() + 2500; return;
      }
      const now = performance.now(), gap = now - sampledAt;
      const changed = reading.title !== previous?.title || reading.artist !== previous?.artist;
      if (changed) {
        heardAt = 0; resetBar(); line = -2; lyrics.scrollTop = 0;
        // A recently observed track boundary can serve as zero. On first entry mid-song
        // the only honest fallback is to let the listener tap the line they hear.
        estimate = !timedSession(m) && previous?.title && reading.title && reading.signal && sampledAt && gap < 4000
          ? {pos:0, at:now - gap / 2, running:true} : null;
      }
      sampledAt = now;
      if (reading.rev && reading.rev === previous?.rev && !reading.lrc) reading.lrc = previous.lrc;
      local = reading;
      due = Date.now() + (reading.lyricStatus === 'searching' ? 1400 : m?.title ? 30000 : 2500);
      if (local?.signal) heardAt = Date.now();
      refresh();
    } catch (_) {
      if (dead || generation !== epoch || key !== songKey(session()) || !onPage()) return;
      sampledAt = 0; estimate = null;
      due = Date.now() + 5000;
      if (!local?.lrc) local = { ...local, lyricStatus: 'offline' };
      refresh();
    } finally { loading = false; }
  }

  // The agent rejects these requests if the session changed to another program.
  async function control(action, ms) {
    const m = session();
    if (!m || busy || (action === 'seek' && !m.canSeek)) return;
    haptic(); busy = true;
    const hold = action === 'playpause' ? tapPlayPause(m) : 0;
    if (action === 'seek') seekMedia(ms, m);
    refresh();
    try {
      const r = await api('/media/' + action + query + (action === 'seek' ? '&ms=' + ms : ''), 'POST');
      if (r && 'media' in r) setMediaState(r.media);
      due = 0;
    } catch (_) { endPlayHold(hold); toast('QQ 音乐未响应此操作'); }
    finally { busy = false; refresh(); }
  }
  [previous, play, next].forEach(b => b.addEventListener('click', () => control(b.dataset.media)));
  lyrics.addEventListener('click', e => {
    const row = e.target.closest('[data-ms]'), m = session();
    if (!row || !active || online === false) return;
    if (!timedSession(m) && row.classList.contains('qq66-cue')) {
      estimate = {pos:Math.max(0, Number(row.dataset.ms)), at:performance.now(), running:true};
      refresh();
    } else if (m?.canSeek && follow) control('seek', Math.max(0, Math.min(m.durMs, Number(row.dataset.ms))));
  });
  clockButton.addEventListener('click', () => {
    if (!estimate) return;
    estimate = {pos:lyricPosition(), at:performance.now(), running:!estimate.running};
    refresh();
  });
  browseButton.addEventListener('click', () => {
    if (!estimate) return;
    const point = lyricPosition();
    estimate = null; refresh();
    const current = findQQLine(lines, point);
    const cue = lines[current] && lyrics.querySelector('[data-ms="' + lines[current].ms + '"]');
    if (cue) lyrics.scrollTop = Math.max(0, cue.offsetTop - 52);
  });
  function scrub(x) {
    const m = session();
    if (!m?.canSeek || !(m.durMs > 0)) return false;
    const r = bar.getBoundingClientRect();
    dragging = { key: songKey(m), ms: Math.round(m.durMs * Math.max(0, Math.min(1, (x - r.left) / r.width))) };
    bar.classList.add('scrubbing'); paintPosition(m, dragging.ms);
  }
  const resetBar = () => { dragging = null; bar.classList.remove('scrubbing'); };
  const dropBar = holdDrag(bar, {
    start: scrub, move: scrub, cancel: resetBar,
    end() {
      const chosen = dragging; resetBar();
      if (chosen && chosen.key === songKey(session())) control('seek', chosen.ms);
    }
  });
  function paintVolume(n, muted) {
    volume.value = String(n); setText(level, n + '%');
    volume.style.setProperty('--p', n + '%'); box.classList.toggle('muted-on', !!muted);
  }
  async function adjust(value) {
    if (!available()) return;
    quietUntil = Date.now() + 1300;
    try {
      const res = await api('/media/volume' + query + '&' + value, 'POST');
      if (dead) return;
      if (res && !adjusting) paintVolume(res.volume, res.muted);
      due = 0;
    } catch (_) { toast('QQ 音乐音量暂不可用'); }
  }
  const atVolume = x => {
    const r = volume.getBoundingClientRect();
    paintVolume(Math.round(100 * Math.min(1, Math.max(0, (x - r.left) / r.width))), false);
  };
  const dropVolume = holdDrag(q('.vol-guard'), {
    instant: true,
    start(x) { if (!available()) return false; adjusting = true; atVolume(x); },
    move: atVolume,
    end() { adjusting = false; adjust('level=' + volume.value); },
    cancel() { adjusting = false; }
  });
  volume.addEventListener('input', () => {
    clearTimeout(volumeTimer);
    paintVolume(volume.value, false);
    volumeTimer = setTimeout(() => adjust('level=' + volume.value), 150);
  });
  mute.addEventListener('click', () => adjust('op=mute'));
  function visibility() {
    const shown = onPage();
    if (active === shown) return;
    active = shown;
    epoch++; sampledAt = 0; estimate = null;
    if (!shown) { stopDisc(); box.classList.remove('qq66-moving'); resetBar(); return; }
    due = 0; lastSec = -1; refresh();
  }
  const observer = window.IntersectionObserver ? new IntersectionObserver(visibility, { threshold: [0, .5] }) : null;
  if (observer) observer.observe(box);
  document.addEventListener('visibilitychange', visibility);
  refresh();
  return {
    update(kind) {
      visibility();
      if (!active) return;
      const m = session(), key = songKey(m);
      if (key !== lastKey) {
        epoch++; estimate = null; sampledAt = 0;
        lastKey = key; local = null; heardAt = 0; due = 0; lastSec = -1;
        resetBar(); refresh();
      }
      if (kind !== 'fast') refresh();
      else {
        syncDisc();
        if (!dragging) paintPosition(m, mediaPosMs(m));
      }
      readLocal(key);
    },
    destroy() {
      dead = true; stopDisc(); clearTimeout(volumeTimer); dropBar(); dropVolume();
      if (observer) observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
    }
  };
}
