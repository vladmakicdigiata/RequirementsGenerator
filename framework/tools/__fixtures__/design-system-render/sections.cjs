'use strict';
// Test helper: cuts each placeholder's rendered section out of a design-system
// page by the template markup around it, whitespace-normalised. Used by
// design-system-render.test.cjs and by the (uncommitted) fixture builder that
// produced vitality.expected-sections.json from the Vitality example files.

const CUTS = {
  ATTRIBUTION_PARAGRAPH: ['<blockquote class="attribution">', '</blockquote>'],
  COLOUR_SWATCHES: ['<ul class="swatch-list">', '</ul>'],
  TYPE_FAMILY_SPECIMENS: ['<h3>Families</h3>', '<h3>Sizes</h3>'],
  TYPE_SIZE_SPECIMENS: ['<h3>Sizes</h3>', '<h3>Line heights</h3>'],
  TYPE_LH_SPECIMENS: ['<h3>Line heights</h3>', '<p class="back-to-top">'],
  // The grid wrapper's own closing tag sits between the section and its close marker.
  SHADOW_SPECIMENS: ['<div class="shadow-grid">', '<h3>Motion</h3>', '</div>'],
  MOTION_SPECIMENS: ['<h3>Motion</h3>', '<p class="back-to-top">'],
  CONTRAST_PAIRS: ['<div class="contrast-grid">', '<p class="contrast-adjustments">', '</div>'],
  CONTRAST_ADJUSTMENTS: ['<strong>Adjustments:</strong>', '</p>'],
};

const norm = (s) => s.replace(/\s+/g, ' ').trim();

function cutSections(html) {
  const out = {};
  for (const [name, [open, close, wrapperClose]] of Object.entries(CUTS)) {
    const a = html.indexOf(open);
    if (a === -1) throw new Error(`section ${name}: ${open} not found`);
    const b = html.indexOf(close, a + open.length);
    if (b === -1) throw new Error(`section ${name}: ${close} not found`);
    let s = norm(html.slice(a + open.length, b));
    if (wrapperClose) {
      if (!s.endsWith(wrapperClose)) throw new Error(`section ${name}: expected trailing ${wrapperClose}`);
      s = s.slice(0, -wrapperClose.length).trim();
    }
    out[name] = s;
  }
  return out;
}

module.exports = { cutSections, norm, CUTS };
