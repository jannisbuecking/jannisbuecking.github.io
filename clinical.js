import * as THREE from './vendor/three/three.module.js';
import { siteTheme } from './site-theme.js?v=visual-previews';
import './projects.js?v=green-particles';
import { createClinicalRoom, READING_STOPS, CLINICAL_FRACTION, CLINICAL_SCROLL_LENGTH, PHONE_STOP, clinicalScrollOffset, clinicalProgressAtScroll, smooth, createClinicalPlayback, constrainClinicalScroll, createMonitorReturnGate } from './previews/clinical-room-model.js?v=monitor-release';
import { createClinicalTextures } from './previews/clinical-textures.js?v=visual-previews';
import { captureRNAScene } from './clinical-snapshot.js?v=monitor-fit';
import { experiences } from './previews/clinical-data.js?v=five-clinical';
import { createDeskPhone } from './desk-phone.js?v=visual-previews';

const section = document.getElementById('clinical');
const projects = document.getElementById('projects');
const sourceScene = projects.querySelector('.rna-scene');
const journey = section.querySelector('.clinical-journey');
const scene = section.querySelector('.clinical-scene');
const container = section.querySelector('.clinical-canvas');
const heading = section.querySelector('.clinical-heading');
const caption = section.querySelector('.clinical-caption');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const previewTheme = siteTheme();
const phone = createDeskPhone(document.getElementById('contact'));
const entries = [...section.querySelectorAll('.clinical-records .experience-list > li')].map((item, index) => {
  const [role, location] = item.querySelector('.entry-role').textContent.trim().split(' · ');
  return { ...experiences[index], id: item.id, year: item.querySelector('.entry-year').textContent.trim(), institution: item.querySelector('h4').textContent.trim(), role, location, topic: item.querySelector('p:last-child').textContent.trim() };
});
const sizeReference = document.createElement('div'); sizeReference.className = 'clinical-size-reference'; scene.append(sizeReference);
const clamp = value => Math.max(0, Math.min(1, value));
let enabled = false, unavailable = false, queued = false, layoutQueued = false;
let renderer, world, camera, room, textures;
let width = 0, height = 0, distance = 0, current = 0, lastTime = 0, ready = false;
let snapshotReady = false, capturePending = false, frozen = false;
let renderedProgress = null;
let resizeProgress = null;
const playback = createClinicalPlayback();
const monitorReturn = createMonitorReturnGate();
let pauseTimer;
let lastNativeY = scrollY;

function resetPlayback() { clearTimeout(pauseTimer); playback.reset(); }

function freeze(active) {
  if (frozen === active) return;
  frozen = active; projects.dispatchEvent(new CustomEvent('clinicalfreeze', { detail: active }));
}
function initialize() {
  if (renderer) return true;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, width <= 760 ? 3 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
    container.append(renderer.domElement);
    const light = previewTheme.lighting ?? {};
    world = new THREE.Scene(); world.add(new THREE.HemisphereLight(light.sky ?? '#fffdf2', light.ground ?? '#b8c2b7', 2.5));
    const sun = new THREE.DirectionalLight(light.sun ?? '#fff5dd', 3.3); sun.position.set(-3, 10, 8); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 10, bottom: -10, near: .1, far: 35 });
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = .035; sun.shadow.bias = -.00015; world.add(sun);
    const fill = new THREE.DirectionalLight(light.fill ?? '#dbe8ee', 1.1); fill.position.set(7, 6, -2); world.add(fill);
    camera = new THREE.PerspectiveCamera(42, 1, .05, 180);
    // A 1.5× paper source comfortably covers native mobile pixels while
    // limiting texture memory. Desktop can use the full 2× source.
    textures = createClinicalTextures(renderer, entries, { paperScale: width <= 760 ? 1.5 : 2, palette: previewTheme.document });
    room = createClinicalRoom('consultation', textures.texture, { matchEntrance: true, includePhone: true, palette: previewTheme.room }); world.add(room.group);
    renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); unavailable = true; refresh(); });
    return true;
  } catch {
    renderer?.dispose(); renderer = null; unavailable = true; return false;
  }
}
function progress() { return distance ? clinicalProgressAtScroll(clamp(-journey.getBoundingClientRect().top / distance), distance) : 0; }
function request() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
function setNativeScroll(top) {
  scrollTo({ top, behavior: 'instant' });
  lastNativeY = scrollY;
}
function onScroll() {
  const y = scrollY, delta = y - lastNativeY;
  lastNativeY = y;
  if (enabled && ready && distance && Math.abs(delta) > .5) {
    const origin = y + journey.getBoundingClientRect().top;
    const offset = (y - origin) / distance;
    // Forward movement at the monitor cancels a deferred backward exit.
    if (current === 0 && delta > .5) monitorReturn.reset();
    const bounded = constrainClinicalScroll(current, offset, delta / distance);
    const constrained = monitorReturn.constrain(bounded, performance.now(), height * .25 / distance);
    const next = origin + constrained * distance;
    // Correct only excess momentum, keeping normal small movements native.
    if (Math.abs(next - y) > 1) setNativeScroll(next);
  }
  request();
}
function reset() {
  resetPlayback(); monitorReturn.reset();
  renderedProgress = null;
  enabled = false; freeze(false);
  section.classList.remove('is-enhanced', 'is-clinical-pinned'); projects.classList.remove('has-clinical-link', 'is-clinical-handoff');
  journey.style.removeProperty('height'); heading.style.removeProperty('opacity'); caption.style.removeProperty('opacity');
  projects.style.removeProperty('--clinical-viewport');
  phone.reset(section.querySelector('.clinical-records'));
  snapshotReady = false; section.dataset.snapshot = 'pending'; ready = false;
}
function layout() {
  const before = journey.getBoundingClientRect(), previous = resizeProgress ?? (ready ? current : progress());
  resizeProgress = null;
  const wasPinned = enabled && before.top <= 0 && before.top >= -distance;
  const wasAfter = enabled && before.bottom <= 0;
  reset(); width = section.clientWidth; height = sizeReference.getBoundingClientRect().height;
  if (motion.matches || height < 520 || !projects.classList.contains('is-enhanced') || unavailable || !initialize()) return;
  enabled = true; section.classList.add('is-enhanced'); projects.classList.add('has-clinical-link');
  phone.mount(scene);
  projects.style.setProperty('--clinical-viewport', `${height}px`);
  distance = Math.max(3600, height * (6.4 + Math.max(0, entries.length - 3))) / CLINICAL_FRACTION * CLINICAL_SCROLL_LENGTH;
  journey.style.height = `${height + distance}px`;
  // Keep the phone's native density throughout the room, page turns, and phone
  // approach. Only layout changes can resize the rendering buffer.
  const pixelRatio = Math.min(devicePixelRatio || 1, width <= 760 ? 3 : 2);
  if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true;
  section.dataset.pixelRatio = String(pixelRatio);
  const background = getComputedStyle(document.documentElement).getPropertyValue('--background').trim(); renderer.setClearColor(background);
  if (wasPinned) setNativeScroll(scrollY + journey.getBoundingClientRect().top + clinicalScrollOffset(previous) * distance);
  else if (wasAfter) setNativeScroll(scrollY + journey.getBoundingClientRect().bottom - before.bottom);
  lastNativeY = scrollY;
  request();
}
function scheduleLayout() {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => {
    layoutQueued = false;
    if (Math.abs(width - section.clientWidth) > 1 || Math.abs(height - sizeReference.getBoundingClientRect().height) > 1) layout();
    else request();
  });
}
function ensureSnapshot() {
  if (snapshotReady || capturePending) return;
  capturePending = true; freeze(true);
  // The RNA renderer completes its final frame before this canvas is painted.
  requestAnimationFrame(() => {
    capturePending = false;
    if (!enabled || journey.getBoundingClientRect().top > 1) return;
    try {
      const snapshot = captureRNAScene(sourceScene, { aspect: room.entrance.width / room.entrance.height });
      textures.setScreen(snapshot, getComputedStyle(document.documentElement).getPropertyValue('--background').trim());
      renderedProgress = null;
      snapshotReady = true; section.dataset.snapshot = 'ready'; request();
    } catch {
      unavailable = true; refresh();
    }
  });
}
function handoff(progress, top) {
  const entering = top <= 1;
  const reveal = snapshotReady && entering ? smooth(progress / .025) : 0;
  const rect = projects.getBoundingClientRect();
  section.style.setProperty('--clinical-reveal', String(reveal));
  projects.classList.toggle('is-clinical-handoff', entering && progress < .035);
  projects.style.setProperty('--clinical-left', `${rect.left}px`); projects.style.setProperty('--clinical-width', `${rect.width}px`);
  projects.style.setProperty('--clinical-source-opacity', String(1 - reveal));
  if (!entering) { freeze(false); snapshotReady = false; section.dataset.snapshot = 'pending'; }
}
function frame(time) {
  queued = false; if (!enabled) return;
  clearTimeout(pauseTimer);
  let bounds = journey.getBoundingClientRect();
  // Some browsers deliver momentum scroll asynchronously. Never discard a
  // visible pose merely because that native movement has crossed the entrance.
  if (ready && bounds.top > 1) {
    const offset = -bounds.top / distance;
    const bounded = constrainClinicalScroll(current, offset, -1);
    const constrained = monitorReturn.constrain(bounded, time, height * .25 / distance);
    if (Math.abs(constrained - offset) * distance > 1) {
      setNativeScroll(scrollY + bounds.top + constrained * distance);
      bounds = journey.getBoundingClientRect();
      if (constrained >= 0 && bounds.top > 1) { request(); return; }
    }
  }
  // Resume a backward gesture that arrived during the short monitor pause,
  // even when no more native scroll events are delivered.
  const exit = monitorReturn.release(time);
  if (exit.offset !== null && current === 0) {
    setNativeScroll(scrollY + bounds.top + exit.offset * distance);
    bounds = journey.getBoundingClientRect();
  }
  const target = progress();
  const dt = lastTime ? Math.min(200, time - lastTime) : 16; lastTime = time;
  if (bounds.top > 1) { section.classList.remove('is-clinical-pinned'); resetPlayback(); renderedProgress = null; current = 0; ready = true; handoff(0, bounds.top); phone.hide(); section.dataset.progress = '0.0000'; section.dataset.phase = 'handoff'; return; }
  section.classList.add('is-clinical-pinned');
  freeze(true);
  let wait = 0;
  const previous = current;
  if (!ready) current = target;
  else if (snapshotReady) ({ progress: current, wait } = playback.advance(current, target, time, dt));
  if (current > 0) monitorReturn.reset();
  else if (previous > 0) monitorReturn.arrive(time);
  ready = true;
  const clinicalProgress = Math.min(1, current / CLINICAL_FRACTION);
  ensureSnapshot(); handoff(clinicalProgress, bounds.top);
  const visible = bounds.bottom > 0 && !document.hidden;
  if (!visible) { section.classList.remove('is-clinical-pinned'); resetPlayback(); renderedProgress = null; current = target; ready = false; phone.hide(); return; }
  if (snapshotReady && current !== renderedProgress) {
    const pose = room.pose(current, camera.aspect); camera.position.copy(pose.position); camera.up.copy(pose.up); camera.lookAt(pose.target);
    if (room.update(current)) renderer.shadowMap.needsUpdate = true;
    renderer.render(world, camera);
    phone.update(room, camera, width, height, current, visible);
    renderedProgress = current;
  }
  const phase = current > CLINICAL_FRACTION ? 'phone' : clinicalProgress < .035 ? 'handoff' : clinicalProgress < .34 ? 'zoomout' : clinicalProgress < .42 ? 'room' : 'experience';
  const index = room?.clipboard?.activePage ?? READING_STOPS.reduce((active, stop, index) => clinicalProgress >= stop ? index : active, 0);
  heading.style.opacity = String(smooth((clinicalProgress - .10) / .15) * (1 - smooth((clinicalProgress - .40) / .04)));
  caption.style.opacity = String(smooth((clinicalProgress - .07) / .12));
  section.dataset.phase = phase; section.dataset.progress = current.toFixed(4); section.dataset.activeExperience = String(index);
  if (Math.abs(current - target) > .00002) {
    if (wait > 0) pauseTimer = setTimeout(request, wait);
    else request();
  } else if (exit.wait > 0) pauseTimer = setTimeout(request, exit.wait);
}
function refresh() {
  const before = section.getBoundingClientRect(), reading = before.top < innerHeight && before.bottom > 0;
  layout();
  if (!enabled) {
    if (reading) scrollTo({ top: scrollY + section.getBoundingClientRect().top, behavior: 'instant' });
    else if (before.bottom <= 0) scrollBy({ top: section.getBoundingClientRect().bottom - before.bottom, behavior: 'instant' });
  }
}
function routeHash() {
  if (!enabled) return;
  monitorReturn.reset();
  const index = entries.findIndex(item => `#${item.id}` === location.hash);
  const overview = ['#clinical', '#clinical-title'].includes(location.hash);
  const contact = ['#contact', '#phone-title'].includes(location.hash);
  if (index < 0 && !overview && !contact) {
    // A deliberate navigation link to another chapter bypasses the swipe cap.
    resetPlayback(); renderedProgress = null; current = 0; ready = false;
    section.classList.remove('is-clinical-pinned'); lastNativeY = scrollY;
    request(); return;
  }
  resetPlayback();
  current = contact ? PHONE_STOP : (overview ? .36 : READING_STOPS[index]) * CLINICAL_FRACTION; ready = true;
  setNativeScroll(scrollY + journey.getBoundingClientRect().top + clinicalScrollOffset(current) * distance); request();
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', () => { if (enabled && ready && resizeProgress === null) resizeProgress = current; scheduleLayout(); }, { passive: true });
window.addEventListener('hashchange', routeHash); window.addEventListener('load', () => requestAnimationFrame(routeHash), { once: true });
motion.addEventListener('change', refresh); document.addEventListener('visibilitychange', request);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (enabled) { snapshotReady = false; renderer.setClearColor(getComputedStyle(document.documentElement).getPropertyValue('--background').trim()); request(); } });
if (window.ResizeObserver) { const observer = new ResizeObserver(scheduleLayout); observer.observe(section); observer.observe(sizeReference); }
layout(); routeHash();
