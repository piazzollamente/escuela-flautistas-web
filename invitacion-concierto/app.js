(() => {
  'use strict';
  const config = window.EDF_CONFIG;
  const $ = id => document.getElementById(id);
  const root = $('experience'), video = $('film'), player = $('player');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let started = false, revealed = false, frameId, lastMediaTime = 0, effectiveTime = 0;
  let filmVisible = false, openingTimer;
  const paperUrl = new URL('assets/paper-natural-v2.wav', document.baseURI).href;
  const paperSound = new Audio(paperUrl);
  paperSound.preload = 'auto'; paperSound.volume = 1;
  // Web Audio keeps the paper effect independent of the video's media session.
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  const paperContext = AudioEngine ? new AudioEngine() : null;
  let paperSource;
  const paperBuffer = paperContext
    ? fetch(paperUrl).then(response => {
      if (!response.ok) throw new Error('Paper audio unavailable');
      return response.arrayBuffer();
    }).then(data => paperContext.decodeAudioData(data)).catch(() => null)
    : Promise.resolve(null);
  function playPaper() {
    if (!paperContext) { paperSound.play().catch(() => {}); return; }
    // Resume synchronously from the explicit opening gesture (Safari/iOS).
    const activation = paperContext.resume();
    Promise.all([activation, paperBuffer]).then(([, buffer]) => {
      if (!started) return;
      if (!buffer) { paperSound.play().catch(() => {}); return; }
      paperSource = paperContext.createBufferSource();
      paperSource.buffer = buffer;
      const gain = paperContext.createGain(); gain.gain.value = 1.2;
      paperSource.connect(gain); gain.connect(paperContext.destination);
      paperSource.start();
    }).catch(() => paperSound.play().catch(() => {}));
  }
  // Fragment is local to the browser: no list of invitees, query logging or referrer leakage.
  function personalize() {
    const fragment = location.hash.slice(1);
    let guest;
    if (fragment.startsWith('para=')) {
      guest = new URLSearchParams(fragment).get('para');
    } else {
      try { guest = decodeURIComponent(fragment); }
      catch { guest = fragment; } // A malformed percent escape must not break playback.
    }
    const name = (guest || config.defaultGuest || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 90);
    document.querySelectorAll('[data-name]').forEach(el => el.textContent = name || 'ti');
    const greeting = document.querySelector('.letter-greeting');
    if (name) {
      const recipient = document.createElement('span');
      recipient.dataset.name = ''; recipient.textContent = name;
      greeting.replaceChildren('Hola, ', recipient, ':');
    } else greeting.textContent = 'Hola:';
  }
  personalize();
  window.addEventListener('hashchange', personalize);
  for (const key of ['date', 'time', 'venue', 'address']) {
    $(key).textContent = config.event[key] || ({address:'Dirección por confirmar',time:'Hora por confirmar',venue:'Lugar por confirmar'}[key] || '');
  }
  $('ticket').href = config.event.tickets;
  $('location').href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${config.event.venue}, ${config.event.address}, Chile`);
  if (config.logo) {
    const logo = document.createElement('img'); logo.src = config.logo; logo.alt = 'Escuela de Flautistas'; logo.style.cssText = 'max-width:160px;max-height:35px;object-fit:contain';
    document.querySelector('.masthead span').replaceChildren(logo);
  }
  video.src = config.video;
  function status(message) { $('status').textContent = message; }
  function dock() {
    if (!revealed) return;
    const rect = $('film-space').getBoundingClientRect();
    Object.assign(player.style, {top:`${rect.top}px`,left:`${rect.left}px`,width:`${rect.width}px`,height:`${rect.height}px`,transform:'none'});
  }
  function reveal() {
    if (revealed) return;
    revealed = true; root.classList.add('revealed'); $('invitation').inert = false;
    dock();
    // The opening control is about to disappear; put keyboard focus into the invitation.
    $('ticket').focus({preventScroll:true});
  }
  function sample(mediaTime) {
    if (!started || !filmVisible || video.paused || video.seeking) { lastMediaTime = mediaTime; return; }
    const delta = mediaTime - lastMediaTime;
    if (delta > 0) { effectiveTime += delta; lastMediaTime = mediaTime; }
    if (Number.isFinite(video.duration)) $('progress').style.width = `${mediaTime / video.duration * 100}%`;
    if (effectiveTime >= 4) reveal();
  }
  function watchFrames() {
    if ('requestVideoFrameCallback' in video) {
      if (frameId) video.cancelVideoFrameCallback(frameId);
      frameId = video.requestVideoFrameCallback((_, metadata) => { sample(metadata.mediaTime); if (!video.ended) watchFrames(); });
    }
  }
  video.addEventListener('timeupdate', () => sample(video.currentTime));
  video.addEventListener('seeking', () => { lastMediaTime = video.currentTime; });
  video.addEventListener('playing', () => { $('media-placeholder').hidden = true; $('media-controls').hidden = false; status(''); });
  function missing() {
    $('media-placeholder').hidden = false;
    $('media-controls').hidden = true;
    $('media-message').textContent = 'La interpretación aún no está disponible.';
    if (started) { reveal(); status('El video no está disponible. Tu invitación está abierta.'); }
  }
  video.addEventListener('error', missing);
  $('open').addEventListener('click', async () => {
    if (started) return;
    started = true; root.classList.add('opened'); $('curtain-stage').setAttribute('aria-hidden', 'true');
    $('open').disabled = true; lastMediaTime = video.currentTime; effectiveTime = 0;
    // Unlock this same media element in the gesture. Hold it on its first frame
    // while the paper opens, then resume once the video is actually visible.
    playPaper();
    const playback = video.play();
    try {
      await playback;
      if (!reduced.matches) video.pause();
      openingTimer = window.setTimeout(async () => {
        root.classList.add('film-visible'); filmVisible = true;
        effectiveTime = 0; lastMediaTime = video.currentTime;
        try { await video.play(); watchFrames(); }
        catch { reveal(); status('Pulsa Reproducir para escuchar el ensamble.'); }
        if (reduced.matches) reveal();
      }, reduced.matches ? 0 : 3750);
    } catch (error) {
      root.classList.add('film-visible'); filmVisible = true;
      if (video.error || error.name === 'NotSupportedError') missing();
      else { reveal(); $('media-controls').hidden = false; $('pause').textContent = 'Reproducir'; status('Pulsa Reproducir para escuchar el ensamble.'); }
    }
  });
  $('curtain-stage').style.pointerEvents = 'auto';
  $('curtain-stage').addEventListener('click', event => {
    if (!started && !event.target.closest('button')) $('open').click();
  });
  // Stop the overlay intercepting interaction as soon as the opening starts.
  $('open').addEventListener('click', () => { $('curtain-stage').style.pointerEvents = 'none'; });
  player.addEventListener('transitionend', event => {
    if (revealed && event.propertyName === 'width') player.style.transition = 'none';
  });
  $('pause').addEventListener('click', async () => {
    if (video.paused) { try { await video.play(); watchFrames(); } catch { status('No se pudo reproducir el video.'); } }
    else video.pause();
  });
  function updatePause() { const label = video.paused ? 'Reproducir' : 'Pausar'; $('pause').textContent = label; $('pause').setAttribute('aria-label', `${label} video`); }
  video.addEventListener('play',updatePause); video.addEventListener('pause',updatePause);
  $('mute').addEventListener('click', () => { video.muted = !video.muted; $('mute').textContent = video.muted ? 'Activar sonido' : 'Silenciar'; $('mute').setAttribute('aria-label',video.muted ? 'Activar sonido' : 'Silenciar video'); $('mute').setAttribute('aria-pressed',String(video.muted)); });
  video.addEventListener('ended', () => { reveal(); status('Gracias por escuchar. Nos vemos en el concierto.'); });
  $('replay').addEventListener('click', () => {
    clearTimeout(openingTimer); paperSound.pause(); paperSound.currentTime = 0;
    if (paperSource) { try { paperSource.stop(); } catch {} paperSource = null; }
    video.pause(); video.currentTime = 0;
    if (frameId && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(frameId);
    started = false; revealed = false; effectiveTime = 0; lastMediaTime = 0; filmVisible = false;
    root.classList.remove('opened','revealed','film-visible'); player.removeAttribute('style');
    $('curtain-stage').style.pointerEvents = 'auto';
    $('invitation').inert = true; $('curtain-stage').removeAttribute('aria-hidden');
    $('open').disabled = false; $('open').focus({preventScroll:true}); status('');
    window.scrollTo({top:0,behavior:'instant'});
  });
  window.addEventListener('resize',dock);
  window.addEventListener('scroll',dock,{passive:true});
  new ResizeObserver(dock).observe($('film-space'));
})();
