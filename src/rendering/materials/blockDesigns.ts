import type { PiecePalette } from '../../config/palette';
import type { BlockGeometryId } from '../board/blockLibrary';
import type { BlockPresetId } from './blockPresets';

/** A named block design: a surface preset on a block shape. Players pick these for any world. */
export interface BlockDesign {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly material: BlockPresetId;
  readonly geometry: BlockGeometryId;
  /**
   * The design's own piece colours. Most designs take the colours of the world they are used in;
   * a design with a palette brings its own (a single colour family, say), kept apart by hue and
   * lightness. High contrast still replaces any palette.
   */
  readonly palette?: PiecePalette;
}

/** One family of blues, from pale ice to deep indigo, with teal and violet at its ends. */
const AZURE_PALETTE: PiecePalette = { I: '#6fe6ff', O: '#e6f7ff', T: '#a45cff', S: '#22c9a8', Z: '#2a3cc0', J: '#2f86ff', L: '#a9c6ff' };
/** Embers: cream and gold through orange, burnt amber and red to rose and deep wine. */
const EMBER_PALETTE: PiecePalette = { I: '#fff3c9', O: '#ffcf33', T: '#d0406a', S: '#b8621a', Z: '#ff3a26', J: '#8c1f3c', L: '#ff8a1f' };
/** A terminal's phosphors: mint, lime, cyan, amber and a magenta marker. */
const PHOSPHOR_PALETTE: PiecePalette = { I: '#5cf2ff', O: '#f2ff6a', T: '#ff5cf0', S: '#54ff8a', Z: '#ff6a5c', J: '#5c8cff', L: '#ffb84a' };

/**
 * The block design library: the library designs first, then the designs the worlds use. Ids are
 * stored in settings and custom levels, so keep them stable.
 */
export const BLOCK_DESIGNS: readonly BlockDesign[] = [
  { id: 'glass', name: 'Lit glass', description: 'Clear dark glass with a lit rim; it fills with light as it falls and locks, then the light drains away.', material: 'litGlass', geometry: 'soft' },
  { id: 'prism', name: 'Prism', description: 'Polished glass with a softly lit core.', material: 'prism', geometry: 'framed' },
  { id: 'lumen', name: 'Lumen', description: 'Dark smoked tiles, each outlined by one crisp lit line.', material: 'lumenFrame', geometry: 'chamfer' },
  { id: 'dichroic', name: 'Dichroic', description: 'Glass with a thin-film sheen that shifts hue as you look across it.', material: 'dichroicGlass', geometry: 'chamfer' },
  { id: 'ingot', name: 'Ingot', description: 'Polished anodised metal with a brushed grain and an engraved panel.', material: 'polishedIngot', geometry: 'chamfer' },
  { id: 'ribbon', name: 'Ribbon', description: 'Candy glass banded with diagonal ribbons of colour.', material: 'ribbonGlass', geometry: 'soft' },
  { id: 'gel', name: 'Gel', description: 'Deep jelly cubes that squash and rebound as they land.', material: 'jellyGel', geometry: 'pillow' },
  { id: 'jelly', name: 'Lit jelly', description: 'Soft, rounded cubes of the lit glass that wobble as they land.', material: 'litJelly', geometry: 'pillow' },
  { id: 'rosette', name: 'Rosette', description: 'Lacquered tiles pressed with a gilded eight-petal rosette.', material: 'rosetteLacquer', geometry: 'soft' },
  { id: 'marble', name: 'Marble', description: 'Glass marbles with a twist of colour inside.', material: 'glassMarble', geometry: 'orb' },
  { id: 'lantern', name: 'Lantern', description: 'Paper lanterns on bamboo ribs, lit warmly from inside.', material: 'paperLantern', geometry: 'soft' },
  { id: 'azure', name: 'Azure', description: 'Deep lit glass in one family of blues: a bright line inside every edge and a second square further in, as if a smaller cube sat inside.', material: 'azureGlass', geometry: 'chamfer', palette: AZURE_PALETTE },
  { id: 'lit-glass', name: 'Lit glass', description: 'The Azure glass in the colours of the world you play in.', material: 'azureGlass', geometry: 'chamfer' },
  { id: 'ember-glass', name: 'Ember glass', description: 'The same lit glass in embers: pale gold through orange and red to deep wine.', material: 'azureGlass', geometry: 'chamfer', palette: EMBER_PALETTE },
  { id: 'hologram', name: 'Hologram', description: 'Projected blocks: dark glass with drifting scan lines, a lit frame and a band of interference rolling through.', material: 'hologramGlass', geometry: 'chamfer', palette: PHOSPHOR_PALETTE },
  { id: 'gem', name: 'Cut gem', description: 'A table and eight crown facets on every face, each catching the light at its own angle.', material: 'cutGem', geometry: 'faceted' },
  { id: 'plasma', name: 'Plasma', description: 'Dark glass holding slow, twisting filaments of energy that the music stirs.', material: 'plasmaGlass', geometry: 'soft' },
  { id: 'enamel', name: 'Enamel', description: 'Glossy fired enamel inside a polished gold rim, with a fine gold wire and a small star.', material: 'firedEnamel', geometry: 'soft' },
  { id: 'circuit', name: 'Circuit', description: 'Dark laminate with copper traces and solder pads; pulses of light run along the traces with the music.', material: 'printedCircuit', geometry: 'chamfer' },
  { id: 'honeycomb', name: 'Honeycomb', description: 'Hexagonal cells of glass, each its own depth of colour, with softly lit walls.', material: 'honeyGlass', geometry: 'soft' },
  { id: 'pixel', name: 'Pixel', description: 'Six-by-six pixel tiles, lit from the top left and shaded to the bottom right. Flat, crisp colour.', material: 'pixelTile', geometry: 'tile' },
  { id: 'carbon', name: 'Carbon', description: 'A twill carbon weave under a coloured clear coat, with a fine pinstripe inside the edge.', material: 'carbonWeave', geometry: 'chamfer' },
  { id: 'stained', name: 'Stained glass', description: 'Leaded panes of hand-made glass in slightly different tints, lit from behind.', material: 'stainedGlass', geometry: 'chamfer' },
  { id: 'opal', name: 'Opal', description: 'Milky stone with patches of fire that change hue as you look across them.', material: 'fireOpal', geometry: 'pillow' },
  { id: 'mosaic', name: 'Mosaic', description: 'Small glazed tiles set in pale grout, no two quite the same shade.', material: 'glazedMosaic', geometry: 'chamfer' },
  { id: 'ink', name: 'Ink wash', description: 'Handmade paper with one brush stroke of colour across each face and a small vermilion seal.', material: 'inkWash', geometry: 'chamfer' },
  { id: 'chrome', name: 'Liquid chrome', description: 'A tinted mirror whose reflections bend into slow bands, as if the metal were still moving.', material: 'liquidChrome', geometry: 'pillow' },
  { id: 'pearl', name: 'Pearl', description: 'Smooth pearl glass (Luminous Tide).', material: 'pearlGlass', geometry: 'soft' },
  { id: 'frost', name: 'Frost', description: 'Frosted ice with fractures lit from within (Frozen Kingdom).', material: 'frozenCrystal', geometry: 'faceted' },
  { id: 'wood', name: 'Carved wood', description: 'Ringed grain with a carved inset line (Ancient Garden).', material: 'carvedWood', geometry: 'chamfer' },
  { id: 'sandstone', name: 'Sandstone', description: 'Wind-laid strata with the odd golden glint (Moving Sands).', material: 'desertSandstone', geometry: 'chamfer' },
  { id: 'cosmic', name: 'Cosmic', description: 'A drifting nebula and stars inside each block (Deep Cosmos).', material: 'cosmicCrystal', geometry: 'faceted' },
  { id: 'stone', name: 'Alpine stone', description: 'Polished stone with flowing veins (Alpine Horizon).', material: 'alpineStone', geometry: 'chamfer' },
  { id: 'ocean', name: 'Ocean glass', description: 'Water glass with rising bubbles and caustics (The Abyss).', material: 'oceanGlass', geometry: 'soft' },
  { id: 'emerald', name: 'Emerald', description: 'Faceted crystal with organic veins (Enchanted Wilderness).', material: 'forestEmerald', geometry: 'faceted' },
  { id: 'obsidian', name: 'Obsidian', description: 'Black volcanic glass with glowing cracks (Ember Core).', material: 'volcanicObsidian', geometry: 'faceted' },
  { id: 'aurora', name: 'Aurora', description: 'Crystal whose inner light drifts between hues (Northern Lights).', material: 'auroraCrystal', geometry: 'faceted' },
  { id: 'neon', name: 'Neon', description: 'Smoked glass with a fine lit grid (Future Nights).', material: 'neonGlass', geometry: 'framed' },
  { id: 'forged', name: 'Forged metal', description: 'Hammered metal with hot seams (Ember Foundry).', material: 'forgedMetal', geometry: 'chamfer' },
  { id: 'washi', name: 'Washi', description: 'Soft fibrous paper (Folded Sky).', material: 'washiSheet', geometry: 'chamfer' },
  { id: 'basalt', name: 'Basalt', description: "Dark volcanic stone veined with molten light, on iron-dark edges (The Warden's Spire).", material: 'wardenBasalt', geometry: 'chamfer' },
  { id: 'veil', name: 'Veil glass', description: 'Smoked glass holding a slow drift of mist, each edge traced by a fine lit line (The Veil).', material: 'smokedVeil', geometry: 'chamfer' },
  { id: 'jade', name: 'Carved jade', description: 'Polished jade with a carved border, a thin gold inlay and a faint inner light (The Lost Kingdom).', material: 'carvedJade', geometry: 'chamfer' },
  { id: 'gunmetal', name: 'Gunmetal', description: 'Machined dark metal in the piece colour: bright chamfers, an engraved red-lit line and a small corner lamp (Red Horizon).', material: 'machinedGunmetal', geometry: 'chamfer' },
  { id: 'frontier', name: 'Frontier timber', description: 'Painted oak planks worn back to bare wood, with forged-iron corner straps and brass rivets (The Last Frontier).', material: 'frontierTimber', geometry: 'chamfer' },
  { id: 'storm', name: 'Storm crystal', description: 'Deep polished crystal over graphite with faint charge filaments inside, fine silver edges and beads of rain on the faces (Dark Storm).', material: 'stormCrystal', geometry: 'chamfer' },
  { id: 'silk', name: 'Silk obsidian', description: 'Jewel-toned obsidian under smoky glass, with an orb web engraved in silver-violet silk on every face (The Web).', material: 'silkObsidian', geometry: 'chamfer' },
];

export function getBlockDesign(id: string): BlockDesign | null {
  return BLOCK_DESIGNS.find((d) => d.id === id) ?? null;
}
