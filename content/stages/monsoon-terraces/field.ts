/**
 * How a step is parted along its length into fields, each planted in its own time: the radians (seen
 * from the eye) a field spans, and turns that put neighbours and levels out of step. Small whole
 * numbers times these, less their whole part, come out the same in TypeScript and in the shaders, as
 * a hash of sines would not. `bend` slants the line between two fields: by what share of a field, how
 * fast with the distance from the eye (radians a unit), and how it differs from step to step. Without
 * it every field would end in a line that points at the viewer, upright in the picture.
 */
export const FIELD = { span: 0.21, step: 0.618034, turn: 0.7548777, lift: 0.5698403, bend: [0.34, 0.43, 2.1] } as const;
