// A rigid six-position rotor. Scrolling changes the inspection
// camera and indexes the complete assembly; tube poses never change locally.
import * as THREE from "./vendor/three/three.module.js";

export const SLOT_COUNT = 6;
export const SLOT_RADIUS = 2.8;
export const RESEARCH_SLOTS = [1, 2, 4];
export const EDUCATION_SLOTS = [0, 3];
export const EXPERIENCE_SLOTS = [0, 1, 2, 3, 4];
export const RESEARCH_STOPS = [.2016, .2856, .3696, .4536, .5376];
export const SAMPLE_SLOT = 5;
export const SAMPLE_PARTICLE_RADIUS = .008;
export const CAP_TOP = 1.781;
export const OPENING_END = .08;
export const OPENING_SPEED = 3;
export const OPENING_SECTOR = Math.PI / 3;

const tau = Math.PI * 2;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
// Join the reading passes with continuous speed and acceleration, easing only
// into the first pass and out of the last. Pausing the scroll still pauses it.
const enterReading = t => t * t * t * (6 + t * (-8 + 3 * t));

// Negative rotation about +Y is clockwise through the overhead camera.
// The six identical overhead caps repeat every 60 degrees. Align to the next
// equivalent sector instead of waiting for a whole revolution, never rewind.
export function createOpeningSpin() {
  let angle = 0, alignment = 0, speed = OPENING_SPEED, mode = "idle", start = 0, elapsed = 0, duration = 0, destination = 0;
  const snapshot = () => ({ angle, renderAngle: angle - alignment, speed, mode });
  function align() {
    angle = Math.floor(angle / OPENING_SECTOR) * OPENING_SECTOR; alignment = angle; speed = 0; mode = "settled";
    return snapshot();
  }
  function update(seconds, progress) {
    if (progress < .0005) {
      mode = "idle"; speed = OPENING_SPEED; angle -= speed * seconds;
    } else {
      if (mode === "idle") {
        start = angle; elapsed = 0;
        destination = Math.floor((angle - OPENING_SPEED * .10) / OPENING_SECTOR) * OPENING_SECTOR;
        alignment = destination;
        duration = 2 * (start - destination) / OPENING_SPEED;
        mode = "braking";
      }
      if (mode === "braking") {
        elapsed = Math.min(duration, elapsed + seconds);
        angle = start - OPENING_SPEED * elapsed + OPENING_SPEED * elapsed ** 2 / (2 * duration);
        speed = OPENING_SPEED * (1 - elapsed / duration);
        if (elapsed >= duration) { angle = destination; speed = 0; mode = "settled"; }
      }
    }
    return snapshot();
  }
  return { update, align, snapshot };
}

export function molecularPose(progress) {
  return {
    particles: smooth((progress - .90) / .015),
    unfold: smooth((progress - .915) / .06),
    bases: smooth((progress - .93) / .055),
    ribosome: smooth((progress - .935) / .06),
    labels: smooth((progress - .97) / .03),
    background: smooth((progress - .91) / .06),
  };
}

export function sampleParticle(index) {
  const radius = .25 * Math.sqrt((index + .5) / 100), angle = index * 2.39996323;
  // A suspended volume inside the liquid, rather than a sedimented pellet.
  const depth = (index * .61803398875) % 1;
  return { x: Math.cos(angle) * radius, y: -.72 - .18 * depth, z: Math.sin(angle) * radius };
}

export function unfoldPoint(origin, target, amount) {
  const t = clamp(amount);
  const arc = Math.sin(Math.PI * t) * Math.min(60, Math.hypot(target.x - origin.x, target.y - origin.y) * .08);
  return { x: origin.x + (target.x - origin.x) * t, y: origin.y + (target.y - origin.y) * t - arc };
}

// Each visible component owns a different grain throughout the transition.
export function molecularOwners(nodeCount) {
  let next = 0;
  const take = count => Array.from({ length: count }, () => next++ * 37 % 100);
  const owners = { sugars: take(nodeCount), phosphates: take(nodeCount - 1), bases: take(nodeCount), stems: take(nodeCount), bonds: take(2 * (nodeCount - 1)), subunits: take(2), labels: take(4) };
  if (next > 100) throw new Error("Molecular components exceed the available sample particles");
  return owners;
}

export function samplePolygon(vertices, count = 64) {
  const lengths = vertices.map((point, index) => Math.hypot(point.x - vertices[(index + 1) % vertices.length].x, point.y - vertices[(index + 1) % vertices.length].y));
  const perimeter = lengths.reduce((sum, length) => sum + length, 0);
  return Array.from({ length: count }, (_, index) => {
    let remaining = index / count * perimeter, edge = 0;
    while (edge < lengths.length - 1 && remaining > lengths[edge]) remaining -= lengths[edge++];
    const a = vertices[edge], b = vertices[(edge + 1) % vertices.length], t = remaining / (lengths[edge] || 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

export function circleToShape(origin, target, amount) {
  const center = target.reduce((sum, point) => ({ x: sum.x + point.x / target.length, y: sum.y + point.y / target.length }), { x: 0, y: 0 });
  const area = target.reduce((sum, point, index) => {
    const next = target[(index + 1) % target.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
  const startAngle = Math.atan2(target[0].y - center.y, target[0].x - center.x);
  const position = unfoldPoint(origin, center, amount);
  return target.map((point, index) => {
    const angle = startAngle + (area < 0 ? -1 : 1) * index / target.length * tau;
    return { x: position.x + Math.cos(angle) * origin.r * (1 - amount) + (point.x - center.x) * amount,
      y: position.y + Math.sin(angle) * origin.r * (1 - amount) + (point.y - center.y) * amount };
  });
}

export function inspectionPose(progress) {
  const reading = progress / .56;
  const rise = smooth((progress - .56) / .12);
  const select = smooth((progress - .68) / .06);
  const opening = smooth((progress - .74) / .06);
  const dive = smooth((progress - .80) / .12);
  const molecules = smooth((progress - .89) / .07);
  const handoff = smooth((progress - .94) / .06);
  const tilt = smooth((progress - OPENING_END) / (.1792 - OPENING_END)) * (1 - rise);
  let index = 0;
  while (index < RESEARCH_STOPS.length - 2 && progress > RESEARCH_STOPS[index + 1]) index++;
  const fraction = clamp((progress - RESEARCH_STOPS[index]) / (RESEARCH_STOPS[index + 1] - RESEARCH_STOPS[index]));
  const between = index === 0 ? enterReading(fraction)
    : index === RESEARCH_STOPS.length - 2 ? 1 - enterReading(1 - fraction) : fraction;
  const slot = EXPERIENCE_SLOTS[index] + (EXPERIENCE_SLOTS[index + 1] - EXPERIENCE_SLOTS[index]) * between;
  const rotorAngle = -tau / 6 * (slot + (SAMPLE_SLOT - EXPERIENCE_SLOTS.at(-1)) * select);
  const closeUp = smooth((reading - .26) / .1) * (1 - rise);
  const readingSpread = Math.sin(Math.PI * between) ** 4;
  const focus = smooth((progress - .72) / .08);
  const phase = progress < .56 ? (tilt < .02 ? "top" : tilt < .98 ? "turning" : "side")
    : progress < .68 ? "return" : progress < .74 ? "sample" : progress < .80 ? "opening"
    : progress < .92 ? "diving" : progress < .96 ? "molecular" : "ribosome";
  return { progress, tilt, cameraAngle: tilt * Math.PI / 2, rotorAngle, closeUp, readingSpread, focus, opening, dive, molecules, handoff, phase };
}

export function createCentrifuge(colors, textureFactory = () => null) {
  const assembly = new THREE.Group();
  assembly.name = "six-position-rotor";
  const tubeGroups = [];
  const textures = new Set();
  const materials = [];
  const standard = options => {
    const material = new THREE.MeshStandardMaterial({ roughness: .5, metalness: .12, ...options });
    materials.push(material);
    return material;
  };
  const metal = standard({ color: colors.metal, metalness: .55, roughness: .38 });
  const edge = standard({ color: colors.rim, metalness: .45, roughness: .3 });
  // The front wall is a single translucent shell. Its depth masks the rear
  // tubes, keeping their liquid levels from showing through the nearer labels.
  const plastic = standard({ color: colors.paper, metalness: 0, roughness: .32, transparent: true, opacity: .28, depthWrite: true, side: THREE.FrontSide });
  const researchCap = standard({ color: colors.accent, roughness: .7, metalness: 0 });
  const researchLiquid = standard({ color: new THREE.Color(colors.accent).lerp(new THREE.Color(colors.paper), .22), transparent: true, opacity: .94, metalness: 0, roughness: .52, depthWrite: true });
  const capBevels = [];
  const rotorTint = colors.rotor ?? {};
  const metalColor = new THREE.Color(colors.metal), capColor = new THREE.Color(colors.accent);
  const mount = (parent, geometry, material, x = 0, y = 0, z = 0, name = "") => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  };

  // The rotor plate has six real holes. It does not intersect the tubes.
  const plateShape = new THREE.Shape();
  plateShape.absarc(0, 0, 3.65, 0, tau, false);
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    const theta = slot * tau / SLOT_COUNT;
    const hole = new THREE.Path();
    hole.absarc(Math.sin(theta) * SLOT_RADIUS, -Math.cos(theta) * SLOT_RADIUS, .66, 0, tau, true);
    plateShape.holes.push(hole);
  }
  const plate = mount(assembly, new THREE.ExtrudeGeometry(plateShape, { depth: .16, bevelEnabled: true, bevelThickness: .025, bevelSize: .025, bevelSegments: 2, curveSegments: 48 }), metal, 0, 1.04, 0, "perforated-rotor-plate");
  plate.rotation.x = -Math.PI / 2;
  const mobileRim = mount(assembly, new THREE.TorusGeometry(3.64, .025, 12, 144), standard({ color: rotorTint.highlight ?? '#b4c4b9', metalness: .65, roughness: .3, transparent: true, opacity: .55 }), 0, 1.228, 0, 'mobile-rotor-rim');
  mobileRim.rotation.x = -Math.PI / 2; mobileRim.visible = false;
  mount(assembly, new THREE.CylinderGeometry(.38, .38, .23, 48), edge, 0, 1.37, 0, "hub-nut");
  mount(assembly, new THREE.CylinderGeometry(.2, .2, 3.25, 32), edge, 0, -.43, 0, "spindle");

  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    const theta = slot * tau / SLOT_COUNT;
    const researchIndex = EXPERIENCE_SLOTS.indexOf(slot);
    const tube = new THREE.Group();
    tube.name = `tube-${slot + 1}`;
    tube.userData = { slot, researchIndex, kind: RESEARCH_SLOTS.includes(slot) ? "research" : EDUCATION_SLOTS.includes(slot) ? "education" : "projects" };
    tube.position.set(Math.sin(theta) * SLOT_RADIUS, 0, Math.cos(theta) * SLOT_RADIUS);
    tube.rotation.y = theta;
    assembly.add(tube);
    tubeGroups.push(tube);
    const capMaterial = researchCap;
    const liquidMaterial = researchLiquid;
    // Every tube has the same cap and filling; only the Projects tube contains particles.
    const profile = points => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 96);
    // One continuous profile for each shell and fill: no overlapping cone and
    // cylinder passes, and no split seam or extra material at the shoulder.
    const wall = mount(tube, profile([[0, -1.7], [.055, -1.7], [.478, -.995], [.48, -.975], [.48, 1.19], [.49, 1.21], [.49, 1.51]]), plastic, 0, 0, 0, "tube-wall");
    wall.renderOrder = 3;
    const liquid = mount(tube, profile([[0, -1.62], [.05, -1.62], [.423, -.992], [.43, -.968], [.43, -.56]]), liquidMaterial, 0, 0, 0, "liquid-column");
    liquid.renderOrder = 1;
    const surface = mount(tube, new THREE.CircleGeometry(.43, 96), standard({ color: colors.accent, transparent: true, opacity: .18, metalness: 0, depthWrite: false, side: THREE.DoubleSide }), 0, -.56, 0, "liquid-surface");
    surface.rotation.x = -Math.PI / 2;
    surface.renderOrder = 2;
    const collar = mount(tube, new THREE.TorusGeometry(.59, .06, 12, 48), edge, 0, 1.25, 0, "support-collar");
    collar.rotation.x = Math.PI / 2;
    const cap = new THREE.Group();
    cap.name = "removable-cap";
    tube.add(cap);
    mount(cap, new THREE.CylinderGeometry(.625, .625, .27, 64), capMaterial, 0, 1.645, 0, "cap");
    const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(.035, .22, .025), capMaterial, 32);
    ribs.name = "cap-rib";
    const ribPose = new THREE.Object3D();
    for (let ridge = 0; ridge < 32; ridge++) {
      const phi = ridge * tau / 32;
      ribPose.position.set(Math.sin(phi) * .627, 1.645, Math.cos(phi) * .627);
      ribPose.rotation.y = phi; ribPose.updateMatrix();
      ribs.setMatrixAt(ridge, ribPose.matrix);
    }
    cap.add(ribs);
    const top = mount(cap, new THREE.CircleGeometry(.605, 64), capMaterial, 0, CAP_TOP, 0, "cap-top");
    top.rotation.x = -Math.PI / 2;
    const bevel = mount(cap, new THREE.TorusGeometry(.57, .035, 12, 64), capMaterial, 0, CAP_TOP + .003, 0, 'cap-bevel');
    bevel.rotation.x = -Math.PI / 2; bevel.visible = false; capBevels.push(bevel);
    if (slot === SAMPLE_SLOT) {
      // Flat green circles match the projected circles used by the RNA renderer.
      const particleMaterial = new THREE.MeshBasicMaterial({ color: colors.accent, toneMapped: false, transparent: true, opacity: 0 });
      materials.push(particleMaterial);
      const particles = new THREE.InstancedMesh(new THREE.SphereGeometry(SAMPLE_PARTICLE_RADIUS, 12, 8), particleMaterial, 100);
      particles.name = "sample-particles";
      particles.visible = false;
      particles.renderOrder = 4;
      const matrix = new THREE.Matrix4();
      for (let n = 0; n < 100; n++) {
        const point = sampleParticle(n);
        matrix.makeTranslation(point.x, point.y, point.z);
        particles.setMatrixAt(n, matrix);
      }
      tube.add(particles);
    }
    const labelTexture = textureFactory("label", slot, researchIndex);
    if (labelTexture) {
      textures.add(labelTexture);
      const labelMaterial = new THREE.MeshBasicMaterial({ map: labelTexture, toneMapped: false, side: THREE.FrontSide });
      materials.push(labelMaterial);
      // A curved label fixed to the outward-facing tube wall, never a billboard.
      mount(tube, new THREE.CylinderGeometry(.487, .487, 1.9, 48, 1, true, -Math.PI * .43, Math.PI * .86), labelMaterial, 0, .02, 0, "tube-label");
    }
  }
  const base = new THREE.Group();
  base.name = "stationary-stand";
  mount(base, new THREE.CylinderGeometry(3.9, 3.9, .3, 96), metal, 0, -2.13, 0, "base");
  mount(base, new THREE.CylinderGeometry(3.92, 3.92, .07, 96), edge, 0, -2.29, 0, "base-rim");
  const contact = new THREE.Group(); contact.name = 'mobile-contact-shadow'; base.add(contact); contact.visible = false;
  for (let layer = 0; layer < 5; layer++) {
    const shade = mount(contact, new THREE.CircleGeometry(4.01 + layer * .04, 96), new THREE.MeshBasicMaterial({ color: rotorTint.shadow ?? '#08170f', transparent: true, opacity: .028, depthWrite: false }), 0, -2.34 - layer * .001, 0);
    shade.rotation.x = -Math.PI / 2; materials.push(shade.material);
  }

  function setMobilePresentation(enabled) {
    mobileRim.visible = contact.visible = enabled;
    capBevels.forEach(bevel => { bevel.visible = enabled; });
    metal.color.copy(metalColor); researchCap.color.copy(capColor);
    if (enabled) { metal.color.lerp(new THREE.Color(rotorTint.metalTint ?? '#718b7c'), .14); researchCap.color.lerp(new THREE.Color(rotorTint.capTint ?? '#2c7356'), .25); }
    researchCap.roughness = enabled ? .43 : .7;
    researchCap.metalness = enabled ? .04 : 0;
  }

  function dispose() {
    assembly.traverse(object => object.geometry?.dispose());
    base.traverse(object => object.geometry?.dispose());
    materials.forEach(material => material.dispose());
    [...textures].forEach(releaseLabelTexture);
  }
  function openSample(amount) {
    const cap = tubeGroups[SAMPLE_SLOT].getObjectByName("removable-cap");
    cap.position.set(smooth((amount - .3) / .7) * 1.4, amount * 1.6, 0);
    cap.rotation.y = amount * Math.PI * .8;
  }
  function sortTranslucentTubes(camera) {
    // Nearest shell writes depth before farther tubes blend. Sorting entire
    // tubes, not their individual transparent pieces, removes ghost levels.
    const point = new THREE.Vector3();
    const depths = tubeGroups.map(tube => ({ tube, z: point.setFromMatrixPosition(tube.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z }));
    depths.sort((a, b) => b.z - a.z);
    depths.forEach(({ tube }, index) => { tube.renderOrder = 10 + index; });
  }
  function immerseSample(cameraY, molecularAmount, dive) {
    const sample = tubeGroups[SAMPLE_SLOT];
    // The surface loses its reflection continuously as the lens enters the liquid.
    sample.getObjectByName("liquid-surface").material.opacity = .18 * smooth((cameraY + .56) / .18);
    // Keep the source circles solid until their exact projected copies cover them.
    // Reshaping starts after this transfer, avoiding dimming or duplicate trails.
    const particles = sample.getObjectByName("sample-particles");
    // Reveal the particles during the dive, before the molecular handoff begins.
    particles.material.opacity = molecularAmount < 1 ? smooth((dive - .12) / .55) : 0;
    particles.visible = particles.material.opacity > 0;
  }
  function releaseLabelTexture(texture) {
    if (!textures.delete(texture)) return;
    texture.dispose();
    if (texture.image?.getContext) { texture.image.width = 1; texture.image.height = 1; }
  }
  function setLabelTexture(slot, texture, { retainPrevious = false } = {}) {
    const material = tubeGroups[slot].getObjectByName("tube-label").material;
    const previous = material.map;
    if (previous === texture) return;
    if (!retainPrevious) releaseLabelTexture(previous);
    material.map = texture;
    textures.add(texture);
  }
  return { assembly, base, tubeGroups, openSample, sortTranslucentTubes, immerseSample, setLabelTexture, releaseLabelTexture, setMobilePresentation, dispose };
}
