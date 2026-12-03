import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/three.module.js';
import { createClinicalRoom, READING_STOPS, CLINICAL_FRACTION, PHONE_STOP } from '../previews/clinical-room-model.js';
import { phoneTransform } from '../phone-geometry.js';
import { contributionCalendarLayout } from '../contribution-data.js';
import { createDeskPhone } from '../desk-phone.js';

test('calendar month labels skip cramped partial months and never overlap week columns', () => {
  const makeDays = (start, count) => Array.from({ length: count }, (_, index) => ({ date: new Date(Date.parse(`${start}T00:00:00Z`) + index * 86400000).toISOString().slice(0, 10) }));
  const layout = contributionCalendarLayout(makeDays('2025-11-16', 365));
  assert.equal(layout.months[0].label, 'Dec', 'the short first November cannot push December onto a second row');
  for (const start of ['2025-11-16', '2025-12-31', '2024-02-28', '2026-01-01']) {
    const { offset, columns, months } = contributionCalendarLayout(makeDays(start, 371));
    assert.equal(offset, new Date(`${start}T00:00:00Z`).getUTCDay());
    assert.ok(columns >= 53 && columns <= 54);
    months.forEach((month, index) => {
      assert.ok(month.column >= 1 && month.column + month.span <= columns + 1);
      assert.ok(month.span >= 3);
      if (index) assert.ok(month.column >= months[index - 1].column + months[index - 1].span);
    });
  }
});

test('the activity widget reports an unavailable calendar when its request fails', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Network unavailable'); });
  const attributes = new Map();
  const elements = new Map([
    ['.desk-phone', {}],
    ['.phone-calendar', { setAttribute: (name, value) => attributes.set(name, value) }],
    ['.phone-calendar-message', { textContent: 'See my activity on GitHub.' }],
    ['.phone-contribution-total', { textContent: 'A year of building' }],
    ['.phone-contribution-updated', { textContent: 'Updated daily' }],
  ]);
  createDeskPhone({ querySelector: selector => elements.get(selector) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.get('.phone-contribution-updated').textContent, 'Calendar unavailable');
  assert.equal(elements.get('.phone-calendar-message').textContent, 'View my contributions on GitHub.');
  assert.match(attributes.get('aria-label'), /calendar unavailable/i);
});

test('the iPhone rests inside the existing desk and stays fixed while clipboard pages turn', () => {
  const room = createClinicalRoom('consultation', undefined, { includePhone: true });
  try {
    const desk = new THREE.Box3().setFromObject(room.group.getObjectByName('worktop'));
    const bounds = new THREE.Box3().setFromObject(room.phone.group);
    assert.ok(bounds.min.x >= desk.min.x && bounds.max.x <= desk.max.x);
    assert.ok(bounds.min.z >= desk.min.z && bounds.max.z <= desk.max.z);
    assert.ok(Math.abs(bounds.min.y - desk.max.y) < .001, 'the phone rests on the tabletop');
    const fixed = room.phone.object.matrixWorld.clone();
    for (const progress of [0, .5, .8, PHONE_STOP, .8, 0]) {
      room.update(progress); room.group.updateMatrixWorld(true);
      assert.ok(room.phone.object.matrixWorld.equals(fixed));
    }
    room.update(PHONE_STOP);
    assert.equal(room.clipboard.activePage, 4);
  } finally { room.dispose(); }
});

test('the phone chapter follows the same Clinic camera path', () => {
  const previous = createClinicalRoom('consultation', undefined, { matchEntrance: true });
  const room = createClinicalRoom('consultation', undefined, { matchEntrance: true, includePhone: true });
  try {
    for (const progress of [0, .035, .36, ...READING_STOPS, 1]) {
      const a = previous.pose(progress, 1.104), b = room.pose(progress * CLINICAL_FRACTION, 1.104);
      assert.ok(a.position.distanceTo(b.position) < 1e-9 && a.target.distanceTo(b.target) < 1e-9 && a.up.distanceTo(b.up) < 1e-9);
    }
  } finally { previous.dispose(); room.dispose(); }
});

test('the phone approach first frames both objects then stays clear as the camera glides in', () => {
  const room = createClinicalRoom('consultation', undefined, { includePhone: true });
  try {
    room.update(PHONE_STOP); room.group.updateMatrixWorld(true);
    const phone = room.phone, ray = new THREE.Raycaster();
    for (const aspect of [320 / 780, 390 / 844, 430 / 932, 1.104, 1512 / 982]) {
      const camera = new THREE.PerspectiveCamera(42, aspect, .05, 180);
      const project = point => point.project(camera);
      const setPose = t => {
        const view = room.pose(CLINICAL_FRACTION + (PHONE_STOP - CLINICAL_FRACTION) * t, aspect);
        camera.position.copy(view.position); camera.up.copy(view.up); camera.lookAt(view.target); camera.updateMatrixWorld(true);
        return view;
      };
      const start = setPose(0), wide = setPose(.40);
      assert.ok(wide.position.y > start.position.y);
      for (const [object, width, height] of [[room.clipboard.object, room.clipboard.width, room.clipboard.height], [phone.object, phone.width, phone.height]]) {
        for (const x of [-.5, .5]) for (const y of [-.5, .5]) {
          const p = project(object.localToWorld(new THREE.Vector3(x * width, y * height, 0)));
          assert.ok(Math.abs(p.x) < .95 && Math.abs(p.y) < .95, 'both clipboard and phone fit the pullback');
        }
      }
      for (let step = 6; step <= 20; step++) {
        setPose(step / 20);
        for (const [x,y] of [[0,0],[-.34,.34],[.34,.34],[.34,-.34],[-.34,-.34]]) {
          const point = phone.object.localToWorld(new THREE.Vector3(x * phone.width, y * phone.height, 0));
          ray.set(camera.position, point.sub(camera.position).normalize());
          assert.equal(ray.intersectObject(room.group, true)[0].object, phone.object, 'no occluder makes the screen flash');
        }
      }
      // The overlapping easing windows start and finish at rest, with no
      // discontinuity when the camera switches from rise to glide to descent.
      for (const t of [.08, .34, .46, .76]) {
        const a = setPose(t - 1e-5).position, b = setPose(t).position, c = setPose(t + 1e-5).position;
        assert.ok(b.clone().sub(a).distanceTo(c.clone().sub(b)) < 1e-6);
      }
    }
  } finally { room.dispose(); }
});

test('the phone is unobstructed and its real HTML screen matches the projected glass on desktop and mobile', () => {
  const room = createClinicalRoom('consultation', undefined, { includePhone: true });
  try {
    room.update(PHONE_STOP); room.group.updateMatrixWorld(true);
    const phone = room.phone, ray = new THREE.Raycaster();
    for (const aspect of [1.104, 1440 / 900, 1512 / 982, 1728 / 1117, 390 / 844, 342 / 844]) {
      const view = room.pose(PHONE_STOP, aspect), camera = new THREE.PerspectiveCamera(42, aspect, .01, 180);
      camera.position.copy(view.position); camera.up.copy(view.up); camera.lookAt(view.target); camera.updateMatrixWorld(true);
      const project = (x,y) => phone.object.localToWorld(new THREE.Vector3(x * phone.width, y * phone.height, 0)).project(camera);
      for (const [x,y] of [[0,0],[-.34,.34],[.34,.34],[.34,-.34],[-.34,-.34]]) {
        const point = phone.object.localToWorld(new THREE.Vector3(x * phone.width, y * phone.height, 0));
        ray.set(view.position, point.sub(view.position).normalize());
        assert.equal(ray.intersectObject(room.group, true)[0].object, phone.object, 'no clipboard or lamp covers the screen');
      }
      const size = { w: aspect * 844, h: 844 };
      const quad = [[-.5,.5],[.5,.5],[.5,-.5],[-.5,-.5]].map(([x,y]) => {
        const p = project(x,y); assert.ok(Math.abs(p.x) < .98 && Math.abs(p.y) < .98);
        return { x: (p.x + 1) * size.w / 2, y: (1 - p.y) * size.h / 2 };
      });
      assert.ok(Math.abs(quad[0].y - quad[1].y) < 1e-7 && Math.abs(quad[2].y - quad[3].y) < 1e-7, 'the phone has level horizontal edges');
      assert.ok(Math.abs(quad[0].x - quad[3].x) < 1e-7 && Math.abs(quad[1].x - quad[2].x) < 1e-7, 'the phone has straight vertical edges without perspective taper');
      assert.ok(quad[0].y < quad[3].y && quad[0].x < quad[1].x, 'the screen stays upright');
      const matrix = phoneTransform(quad, 360, 780);
      for (const [x,y] of [[0,0],[360,0],[360,780],[0,780],[180,390]]) {
        const divisor = matrix[3] * x + matrix[7] * y + 1;
        const actual = { x: (matrix[0]*x + matrix[4]*y + matrix[12]) / divisor, y: (matrix[1]*x + matrix[5]*y + matrix[13]) / divisor };
        const p = project(x / 360 - .5, .5 - y / 780);
        assert.ok(Math.hypot(actual.x - (p.x+1)*size.w/2, actual.y - (1-p.y)*size.h/2) < 1e-7, 'click targets stay aligned with the glass');
      }
    }
  } finally { room.dispose(); }
});

test('the screen projection rejects an edge-on or collapsed surface', () => {
  assert.equal(phoneTransform([{x:0,y:0},{x:1,y:0},{x:2,y:0},{x:3,y:0}],360,780),null);
});
