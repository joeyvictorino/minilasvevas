// The pointer finds the nearest thing its ray meets.
import { describe, expect, it } from 'vitest';
import { identity, rotationY, translation, compose } from './mat4';
import { MeshBuilder } from './mesh';
import { createPicker, rayBox } from './pick';

const box = (): ReturnType<MeshBuilder['build']> => new MeshBuilder({ ink: 'box' }).box([-1, 0, -1], [1, 2, 1]).build();

describe('picking', () => {
  const picker = createPicker([
    { what: 'near', pieces: [{ mesh: box(), matrix: translation(0, 0, 5) }] },
    { what: 'far', pieces: [{ mesh: box(), matrix: translation(0, 0, -5) }] },
    { what: 'turned', pieces: [{ mesh: box(), matrix: compose(translation(20, 0, 0), rotationY(Math.PI / 4)) }] },
  ]);

  it('takes the nearer of two things on one ray', () => {
    const hit = picker.pick([0, 1, 30], [0, 0, -1]);
    expect(hit?.what).toBe('near');
    expect(hit?.distance).toBeCloseTo(24, 5);
    expect(hit?.point[2]).toBeCloseTo(6, 5);
    expect(picker.pick([0, 1, -30], [0, 0, 1])?.what).toBe('far');
  });

  it('misses what it misses', () => {
    expect(picker.pick([5, 1, 30], [0, 0, -1])).toBeNull();
    expect(picker.pick([0, 9, 30], [0, 0, -1])).toBeNull();
  });

  it('finds a thing that has been moved and turned', () => {
    // A box turned an eighth of a turn shows a corner along x: it reaches out to the root of two.
    const hit = picker.pick([40, 1, 0], [-1, 0, 0]);
    expect(hit?.what).toBe('turned');
    expect(hit?.point[0]).toBeCloseTo(20 + Math.SQRT2, 4);
  });

  it('measures distance in the world whatever the length of the direction given', () => {
    expect(picker.pick([0, 1, 30], [0, 0, -7])?.distance).toBeCloseTo(24, 5);
  });

  it('knows where a ray enters a box', () => {
    expect(rayBox([0, 0, 10], [0, 0, -1], [-1, -1, -1], [1, 1, 1])).toBeCloseTo(9, 6);
    expect(rayBox([5, 0, 10], [0, 0, -1], [-1, -1, -1], [1, 1, 1])).toBe(Infinity);
    expect(rayBox([0, 0, 0], [0, 0, -1], [-1, -1, -1], [1, 1, 1])).toBe(0);
  });

  it('has nothing to find among nothing', () => {
    expect(createPicker<string>([]).pick([0, 0, 0], [0, 0, 1])).toBeNull();
    expect(createPicker([{ what: 1, pieces: [{ mesh: new MeshBuilder().build(), matrix: identity() }] }]).pick([0, 0, 0], [0, 0, 1])).toBeNull();
  });
});
