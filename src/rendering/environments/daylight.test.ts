import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicNodeMaterial, MeshStandardMaterial, MeshStandardNodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import { DAYLIGHT, daylightShown, daylightTarget, easeDaylight, installDaylight } from './daylight';

describe('daylight: every run begins at night', () => {
  it('is night at the start of a run, full light well before its end, and day whenever nobody is playing', () => {
    expect(daylightTarget(0, true)).toBe(0);
    expect(daylightTarget(DAYLIGHT.fullAt, true)).toBe(1);
    expect(daylightTarget(1, true)).toBe(1);
    expect(daylightTarget(DAYLIGHT.fullAt / 2, true)).toBeCloseTo(0.5);
    // It only ever rises with progress.
    let last = -1;
    for (let p = 0; p <= 1.0001; p += 0.05) {
      const d = daylightTarget(p, true);
      expect(d).toBeGreaterThanOrEqual(last);
      last = d;
    }
    // A long or endless run brings the light up with its first lines, whatever its goal.
    expect(daylightTarget(0.05, true, DAYLIGHT.fullLines)).toBe(1);
    expect(daylightTarget(0.05, true, DAYLIGHT.fullLines / 2)).toBeCloseTo(0.5);
    expect(daylightTarget(0.3, true, 0)).toBeCloseTo(0.5);
    // A run that clears nothing (practice, a slow start) is not left in the dark for good.
    expect(daylightTarget(0, true, 0, DAYLIGHT.fullSeconds)).toBe(1);
    expect(daylightTarget(0, true, 0, DAYLIGHT.fullSeconds / 2)).toBeCloseTo(0.5);
    expect(daylightTarget(0, true, 3, 20)).toBeCloseTo(daylightTarget(0, true, 3, 0));
    // Menus, previews, the world select: the worlds show as authored.
    expect(daylightTarget(0, false)).toBe(1);
  });

  it('comes up slowly and never steps; a new run falls to night more quickly', () => {
    const up = easeDaylight(0, 1, 1 / 60);
    expect(up).toBeGreaterThan(0);
    expect(up).toBeLessThan(0.01);
    expect(easeDaylight(0, 1, DAYLIGHT.ease)).toBeCloseTo(1 - Math.exp(-1));
    expect(1 - easeDaylight(1, 0, 1)).toBeGreaterThan(easeDaylight(0, 1, 1) * 2);
    expect(easeDaylight(0.4, 0.4, 3)).toBe(0.4);
  });

  it('lets a moment of play lift the night, never past full light', () => {
    expect(daylightShown(0, 1)).toBeCloseTo(DAYLIGHT.kickLift);
    expect(daylightShown(0.5, 1)).toBeCloseTo(0.5 + DAYLIGHT.kickLift * 0.5);
    expect(daylightShown(1, 1.2)).toBe(1);
    expect(daylightShown(0.3, 0)).toBe(0.3);
  });

  it('grades every material of a world once: node materials and the classic ones models bring', () => {
    const root = new Group();
    const a = new MeshBasicNodeMaterial();
    const b = new SpriteNodeMaterial();
    // What a loaded model keeps: the renderer copies every property of it, outputNode included,
    // into the node material it builds (NodeLibrary.fromMaterial).
    const classic = new MeshStandardMaterial();
    root.add(new Mesh(new BoxGeometry(), a), new Mesh(new BoxGeometry(), [b, classic]), new Mesh(new BoxGeometry(), a), new Group());
    expect(a.outputNode).toBeNull();
    expect(installDaylight(root)).toBe(3);
    expect(a.outputNode).not.toBeNull();
    expect(b.outputNode).not.toBeNull();
    expect((classic as unknown as { outputNode?: unknown }).outputNode).toBeTruthy();
    expect(Object.keys(classic)).toContain('outputNode');
    const first = a.outputNode;
    // A second pass (objects added later are picked up the same way) changes nothing already graded.
    const late = new MeshBasicNodeMaterial();
    root.add(new Mesh(new BoxGeometry(), late));
    expect(installDaylight(root)).toBe(1);
    expect(a.outputNode).toBe(first);
    expect(late.outputNode).not.toBeNull();
  });

  it('leaves alone what works out its own night', () => {
    const root = new Group();
    const own = new MeshBasicNodeMaterial();
    own.userData.ownNight = true;
    const other = new MeshBasicNodeMaterial();
    root.add(new Mesh(new BoxGeometry(), own), new Mesh(new BoxGeometry(), other));
    expect(installDaylight(root)).toBe(1);
    expect(own.outputNode).toBeNull();
    expect(other.outputNode).not.toBeNull();
  });

  it('never grades twice: a copy of a graded material already carries its night', () => {
    const root = new Group();
    const a = new MeshStandardNodeMaterial();
    root.add(new Mesh(new BoxGeometry(), a));
    expect(installDaylight(root)).toBe(1);
    // A node material's copy takes the output node with it; a classic material's copy does not.
    const copy = a.clone();
    expect(copy.outputNode).toBe(a.outputNode);
    const classic = new MeshStandardMaterial();
    root.add(new Mesh(new BoxGeometry(), classic));
    expect(installDaylight(root)).toBe(1);
    const classicCopy = classic.clone() as MeshStandardMaterial & { outputNode?: unknown };
    expect(classicCopy.outputNode).toBeUndefined();
    root.add(new Mesh(new BoxGeometry(), copy), new Mesh(new BoxGeometry(), classicCopy));
    expect(installDaylight(root)).toBe(1);
    expect(copy.outputNode).toBe(a.outputNode);
    expect(classicCopy.outputNode).toBeTruthy();
  });
});
