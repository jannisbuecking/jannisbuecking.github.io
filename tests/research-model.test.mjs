import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import { createResearchBench, isPortraitBench, researchOverviewHeight } from "../research-bench.js";
import { createCentrifuge, inspectionPose, createOpeningSpin, OPENING_END, OPENING_SPEED, OPENING_SECTOR, molecularPose, molecularOwners, sampleParticle, SAMPLE_PARTICLE_RADIUS, unfoldPoint, samplePolygon, circleToShape, EXPERIENCE_SLOTS, SAMPLE_SLOT, RESEARCH_STOPS } from "../research-model.js";

const colors = { metal: "#d9ded5", rim: "#586359", paper: "#fdfcf8", accent: "#28694b", balance: "#e7eae3" };

test("replacing a reading label releases its old texture and canvas", () => {
  const model = createCentrifuge(colors, () => new THREE.Texture());
  const previous = model.tubeGroups[0].getObjectByName("tube-label").material.map;
  previous.image = { width: 2048, height: 3072, getContext() {} };
  let oldDisposals = 0, newDisposals = 0;
  previous.addEventListener("dispose", () => oldDisposals++);
  const replacement = new THREE.Texture(); replacement.addEventListener("dispose", () => newDisposals++);
  model.setLabelTexture(0, replacement);
  assert.equal(oldDisposals, 1);
  assert.equal(previous.image.width, 1);
  assert.equal(previous.image.height, 1);
  assert.equal(model.tubeGroups[0].getObjectByName("tube-label").material.map, replacement);
  model.dispose();
  assert.equal(oldDisposals, 1);
  assert.equal(newDisposals, 1);
});

test("prepared reading labels can be reused and evicted without disposing the fallback", () => {
  const model = createCentrifuge(colors, () => new THREE.Texture());
  const fallback = model.tubeGroups[0].getObjectByName("tube-label").material.map;
  const prepared = new THREE.Texture(); prepared.image = { width: 2048, height: 3072, getContext() {} };
  let fallbackDisposals = 0, preparedDisposals = 0;
  fallback.addEventListener("dispose", () => fallbackDisposals++);
  prepared.addEventListener("dispose", () => preparedDisposals++);
  for (let pass = 0; pass < 3; pass++) {
    model.setLabelTexture(0, prepared, { retainPrevious: true });
    model.setLabelTexture(0, fallback, { retainPrevious: true });
  }
  assert.equal(fallbackDisposals + preparedDisposals, 0);
  model.releaseLabelTexture(prepared);
  assert.equal(preparedDisposals, 1);
  assert.equal(prepared.image.width, 1);
  assert.equal(model.tubeGroups[0].getObjectByName("tube-label").material.map, fallback);
  model.dispose();
  assert.equal(fallbackDisposals, 1);
  assert.equal(preparedDisposals, 1);
});

test("every molecular component owns a distinct suspended particle and preserves its shape at both endpoints", () => {
  const owners = molecularOwners(13), ids = Object.values(owners).flat();
  assert.equal(ids.length, 81);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(index => Number.isInteger(index) && index >= 0 && index < 100));
  assert.throws(() => molecularOwners(17), /exceed/);
  const origin = { x: 215, y: 340, r: 19 };
  const target = samplePolygon([{ x: 700, y: 500 }, { x: 800, y: 500 }, { x: 800, y: 650 }, { x: 700, y: 650 }]);
  const first = circleToShape(origin, target, 0), last = circleToShape(origin, target, 1);
  first.forEach(point => assert.ok(Math.abs(Math.hypot(point.x - origin.x, point.y - origin.y) - origin.r) < 1e-9));
  last.forEach((point, index) => assert.ok(Math.hypot(point.x - target[index].x, point.y - target[index].y) < 1e-9));
  for (const amount of [0, .2, .5, .8, 1]) {
    const a = circleToShape(origin, target, amount), b = circleToShape(origin, target, Math.min(1, amount + 1e-6));
    assert.ok(a.every((point, index) => Math.hypot(point.x - b[index].x, point.y - b[index].y) < .002), "the contour has no sudden geometry changes");
  }
});

test("molecular particles originate at the modeled liquid particles and arrive exactly on their destinations", () => {
  const model = createCentrifuge(colors);
  try {
    const grains = model.tubeGroups[SAMPLE_SLOT].getObjectByName("sample-particles"), matrix = new THREE.Matrix4();
    for (let index = 0; index < 100; index++) {
      grains.getMatrixAt(index, matrix);
      const position = new THREE.Vector3().setFromMatrixPosition(matrix), origin = sampleParticle(index);
      assert.ok(position.distanceTo(new THREE.Vector3(origin.x, origin.y, origin.z)) < 1e-6);
      assert.ok(Math.hypot(position.x, position.z) + SAMPLE_PARTICLE_RADIUS < .43, "particles are inside the liquid column");
      assert.ok(position.y - SAMPLE_PARTICLE_RADIUS > -.98 && position.y + SAMPLE_PARTICLE_RADIUS < -.56, "particles float below the surface and above the cone");
    }
    const origin = { x: 313, y: 298 }, target = { x: 728, y: 607 };
    assert.deepEqual(unfoldPoint(origin, target, 0), origin);
    const final = unfoldPoint(origin, target, 1);
    assert.ok(Math.hypot(final.x - target.x, final.y - target.y) < 1e-9);
    for (let step = 0; step < 100; step++) {
      const a = molecularPose(.90 + step / 1000), b = molecularPose(.90 + (step + 1) / 1000);
      for (const key of Object.keys(a)) assert.ok(b[key] >= a[key] && b[key] <= 1);
      if (a.particles < 1) assert.equal(a.unfold + a.bases + a.ribosome + a.labels, 0, "particles finish transferring before any component reshapes");
      if (a.labels > 0) assert.ok(a.unfold > .95, "project information appears after the strand is formed");
    }
    assert.ok(Object.values(molecularPose(1)).every(value => value === 1));
  } finally { model.dispose(); }
});

test("research, education, and projects follow the requested six-tube sequence", () => {
  const model = createCentrifuge(colors);
  try {
    assert.equal(model.tubeGroups.length, 6);
    assert.equal(model.tubeGroups.filter(tube => tube.userData.kind === "research").length, 3);
    assert.equal(model.tubeGroups.filter(tube => tube.userData.kind === "education").length, 2);
    assert.equal(model.tubeGroups.filter(tube => tube.userData.kind === "projects").length, 1);
    assert.deepEqual(model.tubeGroups.map(tube => tube.userData.kind), ["education", "research", "research", "education", "research", "projects"]);
    assert.ok(model.tubeGroups.every(tube => tube.getObjectByName("cap-top").material.map === null), "caps are plain geometry with no printed labels");
    assert.deepEqual(EXPERIENCE_SLOTS.map(slot => model.tubeGroups[slot].userData.researchIndex), [0, 1, 2, 3, 4]);
    for (let index = 0; index < 6; index++) {
      const tube = model.tubeGroups[index];
      const next = model.tubeGroups[(index + 1) % 6];
      const opposite = model.tubeGroups[(index + 3) % 6];
      const cosine = tube.position.dot(next.position) / (tube.position.length() * next.position.length());
      assert.ok(Math.abs(Math.acos(cosine) - Math.PI / 3) < 1e-9);
      assert.ok(tube.position.clone().add(opposite.position).length() < 1e-9);
      assert.deepEqual(tube.getObjectByName("tube-wall").geometry.parameters, opposite.getObjectByName("tube-wall").geometry.parameters);
      assert.deepEqual(tube.getObjectByName("liquid-column").geometry.parameters, opposite.getObjectByName("liquid-column").geometry.parameters);
      for (const name of ["cap", "cap-top", "cap-rib", "liquid-column", "tube-wall"]) {
        assert.equal(tube.getObjectByName(name).material, next.getObjectByName(name).material, "all six tubes share the same cap and filling materials");
        assert.ok(tube.getObjectByName(name).visible);
      }
      assert.equal(tube.getObjectByName("liquid-cone"), undefined, "the liquid is one continuous mesh");
      assert.equal(tube.getObjectByName("conical-tip"), undefined, "the shell is one continuous mesh");
      const particles = tube.getObjectByName("sample-particles");
      if (index === SAMPLE_SLOT) { assert.equal(particles.count, 100); assert.equal(particles.visible, false); }
      else assert.equal(particles, undefined);
      assert.equal(tube.getObjectByName("cap-rib").count, 32, "instancing preserves all cap ridges");
      assert.equal(tube.getObjectByName("sample-pellet"), undefined);
    }
  } finally { model.dispose(); }
});

test("the continuous liquid and tube shell render in depth order as the rotor turns", () => {
  const model = createCentrifuge(colors);
  try {
    const camera = new THREE.OrthographicCamera(-8, 8, 5, -5, .005, 100);
    for (const angle of [0, .4, 1.1, 2, 3]) {
      model.assembly.rotation.y = angle; model.assembly.updateMatrixWorld(true);
      camera.position.set(0, 4, 18); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
      model.sortTranslucentTubes(camera);
      const ordered = [...model.tubeGroups].sort((a,b) => a.renderOrder - b.renderOrder);
      const depth = tube => tube.getWorldPosition(new THREE.Vector3()).applyMatrix4(camera.matrixWorldInverse).z;
      ordered.forEach((tube, index) => {
        if (index) assert.ok(depth(ordered[index - 1]) >= depth(tube));
        const wall = tube.getObjectByName("tube-wall"), liquid = tube.getObjectByName("liquid-column"), surface = tube.getObjectByName("liquid-surface");
        assert.equal(wall.geometry.type, "LatheGeometry"); assert.equal(liquid.geometry.type, "LatheGeometry");
        assert.ok(liquid.renderOrder < surface.renderOrder && surface.renderOrder < wall.renderOrder);
        assert.ok(wall.material.depthWrite && liquid.material.depthWrite);
        assert.equal(wall.material.side, THREE.FrontSide);
        assert.equal(liquid.geometry.parameters.points.at(-1).y, surface.position.y);
      });
    }
  } finally { model.dispose(); }
});

test("continuous scrolling brings all five research and education labels forward", () => {
  const model = createCentrifuge(colors);
  try {
    RESEARCH_STOPS.forEach((progress, index) => {
      const pose = inspectionPose(progress);
      model.assembly.rotation.y = pose.rotorAngle;
      model.assembly.updateMatrixWorld(true);
      const position = model.tubeGroups[EXPERIENCE_SLOTS[index]].getWorldPosition(new THREE.Vector3());
      assert.ok(Math.abs(position.x) < 1e-9);
      assert.ok(position.z > 0);
      assert.ok(Math.abs(pose.closeUp - 1) < 1e-9);
    });
    for (let progress = RESEARCH_STOPS[0] + .01; progress < RESEARCH_STOPS.at(-1) - .01; progress += .01) {
      assert.ok(inspectionPose(progress + .005).rotorAngle < inspectionPose(progress).rotorAngle);
    }
  } finally { model.dispose(); }
});

test("side-view passes keep their reading distance and join without stop-start motion", () => {
  const first = RESEARCH_STOPS[0], last = RESEARCH_STOPS.at(-1);
  for (let progress = first; progress <= last; progress += .001) {
    assert.equal(inspectionPose(progress).closeUp, 1, "reading zoom does not pulse between tubes");
  }
  const step = 1e-6;
  const velocity = (from, to) => (inspectionPose(to).rotorAngle - inspectionPose(from).rotorAngle) / (to - from);
  for (const stop of RESEARCH_STOPS.slice(1, -1)) {
    const before = velocity(stop - step, stop), after = velocity(stop, stop + step);
    assert.ok(before < -1 && after < -1, "crossing a label does not stop the rotor");
    assert.ok(Math.abs(before - after) < 1e-5, "angular velocity matches on both sides of each label");
  }
  assert.ok(Math.abs(velocity(first, first + step)) < 1e-6, "rotation eases in after the first reading");
  assert.ok(Math.abs(velocity(last - step, last)) < 1e-6, "rotation eases out before returning overhead");
});

test("the opening spin is clockwise and brakes continuously without reversing", () => {
  for (const idleTime of [.01, .3, 1.5, 3, 7]) {
    const spin = createOpeningSpin();
    let previous = spin.update(idleTime, 0);
    assert.equal(previous.angle, -OPENING_SPEED * idleTime);
    let settled = false;
    for (let step = 0; step < 400; step++) {
      const state = spin.update(1 / 60, .03 + step / 1000);
      assert.ok(state.angle <= previous.angle + 1e-10, "rotation never rewinds during braking");
      assert.ok(state.speed <= previous.speed + 1e-10 && state.speed >= 0, "angular speed only decreases");
      assert.ok(previous.angle - state.angle <= OPENING_SPEED / 60 + 1e-9, "braking cannot produce a speed spike");
      if (state.mode === "braking") assert.equal(inspectionPose(OPENING_END).cameraAngle, 0);
      previous = state;
      if (state.mode === "settled") { settled = true; break; }
    }
    assert.ok(settled);
    assert.ok(Math.abs(Math.sin(previous.angle * 6)) < 1e-9);
    assert.equal(previous.renderAngle, 0);
    const resumed = spin.update(.1, 0);
    assert.ok(resumed.angle < previous.angle && resumed.speed === OPENING_SPEED);
  }
  // Through the overhead camera, clockwise carries the bottom tube to the left.
  const point = new THREE.Vector3(0, 0, 2.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), -.1);
  assert.ok(point.x < 0 && point.z > 0);
});

test("identical overhead caps permit a short, visually continuous opening brake", () => {
  const capCenters = angle => Array.from({ length: 6 }, (_, index) => ({
    x: Math.sin(angle + index * OPENING_SECTOR), z: Math.cos(angle + index * OPENING_SECTOR),
  }));
  for (let phase = .01; phase < 7; phase += .047) {
    const spin = createOpeningSpin(), before = spin.update(phase, 0);
    let after = spin.update(0, .1), elapsed = 0;
    const beforeCaps = capCenters(before.renderAngle), afterCaps = capCenters(after.renderAngle);
    assert.ok(beforeCaps.every(cap => afterCaps.some(next => Math.hypot(cap.x - next.x, cap.z - next.z) < 1e-9)), "rebasing preserves the six visible cap positions exactly");
    while (after.mode !== "settled" && elapsed < 2) { after = spin.update(1 / 120, .1); elapsed += 1 / 120; }
    assert.ok(elapsed >= .19 && elapsed < .91, "the camera never waits for a full revolution");
    assert.equal(after.renderAngle, 0);
  }
});

test("responsive workbench tools stay stationary, fit the viewport, and remain clear of the tubes", () => {
  const bench = createResearchBench(colors);
  try {
    for (const aspect of [1512 / 820, 390 / 756, 430 / 844, 320 / 480, 768 / 880, 1512 / 820]) {
      bench.update(aspect); bench.group.updateMatrixWorld(true);
      if (isPortraitBench(aspect)) {
        assert.equal(bench.lab.position.x, 0); assert.equal(bench.clinic.position.x, 0);
        assert.ok(bench.lab.position.z < -3.92 && bench.clinic.position.z > 3.92, "mobile tools occupy bands above and below the rotor");
        assert.ok(bench.lab.getObjectsByProperty("name", "micropipette").every(pipette => Math.abs(pipette.rotation.z - Math.PI / 2) < .03), "mobile pipettes lie horizontally");
      } else assert.ok(bench.lab.position.x < 0 && bench.clinic.position.x > 0);
      assert.equal(bench.lab.getObjectsByProperty("name", "micropipette").length, 3);
      assert.equal(bench.lab.getObjectsByProperty("name", "culture-well").length, 6);
      assert.equal(bench.lab.getObjectByName("plate-frame").geometry.parameters.shapes.holes.length, 6);
      assert.equal(bench.lab.getObjectByName("bacterial-colonies").count, 64);
      for (const name of ["neurology-reflex-hammer", "neurology-tuning-fork", "neurological-penlight", "stethoscope"]) assert.ok(bench.clinic.getObjectByName(name));
      const matrices = [bench.lab.matrix.clone(), bench.clinic.matrix.clone()];
      const height = researchOverviewHeight(aspect);
      if (aspect < .6) assert.ok(7.84 / (height * aspect) > .85 && 7.84 / (height * aspect) < .9, "the centrifuge fills 85–90% of a tall phone’s width");
      bench.group.traverse(object => {
        if (!object.geometry || object.geometry.type === "CircleGeometry") return;
        const positions = object.geometry.attributes.position;
        for (let instance = 0; instance < (object.isInstancedMesh ? object.count : 1); instance++) {
          const transform = object.matrixWorld.clone();
          if (object.isInstancedMesh) { const local = new THREE.Matrix4(); object.getMatrixAt(instance, local); transform.multiply(local); }
          for (let vertex = 0; vertex < positions.count; vertex++) {
            const point = new THREE.Vector3().fromBufferAttribute(positions, vertex).applyMatrix4(transform);
            assert.ok(Math.abs(point.x) < height * aspect / 2 && Math.abs(point.z) < height / 2, "tools fit the overhead framing");
            assert.ok(Math.hypot(point.x, point.z) > 3.92, "equipment does not overlap the rotor");
          }
        }
      });
      const opacity = new Map(); bench.group.traverse(object => { if (object.material) opacity.set(object.material, object.material.opacity); });
      bench.update(aspect); bench.group.updateMatrixWorld(true);
      assert.ok(bench.group.visible && bench.lab.visible && bench.clinic.visible, "equipment remains in the scene");
      assert.ok(bench.lab.matrix.equals(matrices[0]) && bench.clinic.matrix.equals(matrices[1]));
      for (const [material, original] of opacity) assert.equal(material.opacity, original, "camera framing never changes material opacity");
      for (const name of ["neurology-reflex-hammer", "neurology-tuning-fork", "neurological-penlight", "stethoscope"]) {
        bench.clinic.getObjectByName(name).traverse(object => { if (object.material) assert.equal(object.material.opacity, 1, "neurology instruments stay fully opaque"); });
      }
    }
  } finally { bench.dispose(); }
});

test("mobile depth details preserve tube poses and restore the desktop materials", () => {
  const model = createCentrifuge(colors);
  try {
    const cap = model.tubeGroups[0].getObjectByName("cap-top").material;
    const color = cap.color.clone(), roughness = cap.roughness;
    const positions = model.tubeGroups.map(tube => tube.position.clone());
    model.setMobilePresentation(true);
    assert.ok(model.base.getObjectByName("mobile-contact-shadow").visible);
    assert.ok(model.assembly.getObjectByName("mobile-rotor-rim").visible);
    model.tubeGroups.forEach((tube, index) => {
      assert.ok(tube.position.equals(positions[index]));
      assert.ok(tube.getObjectByName("cap-bevel").visible);
      assert.equal(tube.getObjectByName("cap-top").material, cap);
    });
    model.setMobilePresentation(false);
    assert.ok(cap.color.equals(color)); assert.equal(cap.roughness, roughness);
    assert.ok(!model.base.getObjectByName("mobile-contact-shadow").visible);
    assert.ok(model.tubeGroups.every(tube => !tube.getObjectByName("cap-bevel").visible));
  } finally { model.dispose(); }
});

test("camera tilt never rotates the rotor and subsequent indexing preserves all tube poses", () => {
  const model = createCentrifuge(colors);
  try {
    model.assembly.updateMatrixWorld(true);
    const local = model.tubeGroups.map(tube => tube.matrix.clone());
    for (let step = 0; step <= 100; step++) {
      const pose = inspectionPose(step / 100);
      if (step <= 17) assert.ok(Math.abs(pose.rotorAngle) < 1e-12);
      assert.ok(pose.cameraAngle >= 0 && pose.cameraAngle <= Math.PI / 2);
      assert.ok(pose.closeUp >= 0 && pose.closeUp <= 1);
      model.assembly.rotation.y = pose.rotorAngle;
      model.assembly.updateMatrixWorld(true);
      model.tubeGroups.forEach((tube, index) => {
        assert.ok(tube.matrix.equals(local[index]));
        const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(tube.getWorldQuaternion(new THREE.Quaternion()));
        assert.ok(axis.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-9);
      });
    }
  } finally { model.dispose(); }
});

test("an overhead ray sees the cap before any wall or label at every tube position", () => {
  const model = createCentrifuge(colors, () => new THREE.Texture());
  try {
    model.assembly.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    for (const tube of model.tubeGroups) {
      for (const radius of [0, .25, .47]) {
        for (let sample = 0; sample < 8; sample++) {
          const angle = sample * Math.PI / 4;
          ray.set(new THREE.Vector3(tube.position.x + Math.sin(angle) * radius, 20, tube.position.z + Math.cos(angle) * radius), new THREE.Vector3(0, -1, 0));
          const hits = ray.intersectObject(model.assembly, true);
          assert.ok(hits.length > 0);
          // Rays exactly on a triangle seam may hit the closed cap beneath
          // its texture disc; both are the same opaque physical cap surface.
          assert.ok(["cap-top", "cap"].includes(hits[0].object.name));
          assert.equal(hits[0].object.parent.parent, tube);
        }
      }
    }
  } finally { model.dispose(); }
});

test("the camera returns overhead before tube six opens and the molecular handoff begins", () => {
  const model = createCentrifuge(colors);
  try {
    assert.equal(inspectionPose(.68).cameraAngle, 0);
    assert.equal(inspectionPose(.68).opening, 0);
    const aligned = inspectionPose(.74);
    assert.ok(Math.abs(aligned.rotorAngle + 5 * Math.PI / 3) < 1e-9);
    model.assembly.rotation.y = aligned.rotorAngle;
    model.assembly.updateMatrixWorld(true);
    const sample = model.tubeGroups[SAMPLE_SLOT];
    const position = sample.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(position.x) < 1e-9 && position.z > 0);
    const fixed = model.tubeGroups.map(tube => tube.position.clone());
    for (const amount of [0, .25, .5, 1, .5, 0]) {
      model.openSample(amount);
      model.tubeGroups.forEach((tube, index) => assert.ok(tube.position.equals(fixed[index])));
      assert.equal(sample.getObjectByName("removable-cap").position.y, amount * 1.6);
      assert.equal(model.tubeGroups[0].getObjectByName("removable-cap").position.y, 0);
    }
    assert.equal(inspectionPose(.8).opening, 1);
    assert.equal(inspectionPose(.8).dive, 0);
    assert.equal(inspectionPose(.94).dive, 1);
    assert.equal(inspectionPose(.94).handoff, 0);
    assert.equal(inspectionPose(1).handoff, 1);
    assert.equal(inspectionPose(1).phase, "ribosome");
    const particles = sample.getObjectByName("sample-particles");
    for (const progress of [0, ...RESEARCH_STOPS, .68, .74, .8, .85, .9, .907, .92, .97, .9, .85, .8, .5376]) {
      const pose = inspectionPose(progress), transfer = molecularPose(progress).particles;
      model.immerseSample(1, transfer, pose.dive);
      if (progress <= .8 || transfer === 1) assert.equal(particles.visible, false);
      else if (progress >= .9) assert.equal(particles.material.opacity, 1);
      else assert.ok(particles.visible && particles.material.opacity > 0 && particles.material.opacity < 1);
    }
    for (const amount of [.85, .94, .96, 1, .85]) {
      model.openSample(amount);
      model.immerseSample(1, 0, 1);
      model.assembly.updateMatrixWorld(true);
      for (let index = 0; index < 100; index++) {
        const local = sampleParticle(index), point = sample.localToWorld(new THREE.Vector3(local.x, local.y, local.z));
        const ray = new THREE.Raycaster(new THREE.Vector3(point.x, 18, point.z), new THREE.Vector3(0, -1, 0));
        const visibleHits = ray.intersectObject(model.assembly, true).filter(hit => hit.object.visible && hit.object.material.opacity >= .99);
        assert.equal(visibleHits[0].object.name, "sample-particles", "each particle is clear of opaque caps, rims, and internal layers");
      }
    }
    const surface = sample.getObjectByName("liquid-surface");
    for (const cameraY of [1, -.45, -.56, -.62, -.45, 1]) {
      model.immerseSample(cameraY, .4, 1);
      assert.ok(surface.material.opacity >= 0 && surface.material.opacity <= .18);
      if (cameraY <= -.56) assert.equal(surface.material.opacity, 0, "no surface obstructs the immersed view");
      assert.equal(sample.getObjectByName("sample-particles").material.opacity, 1, "source circles stay solid during the matched handoff");
      assert.equal(model.tubeGroups[0].getObjectByName("liquid-surface").material.opacity, .18);
      assert.equal(model.tubeGroups[0].getObjectByName("sample-particles"), undefined);
    }
    model.immerseSample(-.62, 1, 1);
    assert.equal(sample.getObjectByName("sample-particles").material.opacity, 0);
    model.immerseSample(1, 0, 1);
    assert.equal(sample.getObjectByName("sample-particles").material.opacity, 1, "reverse scrolling restores the source particles");
    model.immerseSample(1, 0, 0);
    assert.equal(sample.getObjectByName("sample-particles").visible, false, "reverse scrolling out of the dive conceals particles again");
  } finally { model.dispose(); }
});
