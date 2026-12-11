export const shorthands = undefined;

// Decision 0019, founder decision 4 (2026-12-11): the seam opens for a viewer
// who borrows the mic, and the recording shows it.
//
// - 'sides-seam-v1': YapArena's recording page (/recording-template/) as in
//   'sides-v1', side A's camera on the left and side B's on the right, except
//   that during a mic's exchange the two halves give the middle 28 percent of
//   the width to the asker's camera. Only a debate started with
//   NOIR_UI_ENABLED and the mic on records with it.
//
// Existing rows keep their layout. A web or jobs version that predates this
// value never writes it.

export const up = (pgm) => {
  pgm.sql(`
    ALTER TABLE yaparena.debate_media
      DROP CONSTRAINT debate_media_composite_layout,
      ADD CONSTRAINT debate_media_composite_layout
        CHECK (composite_layout IN ('livekit-grid', 'sides-v1', 'sides-seam-v1'));
  `);
};

// Only while no recording uses the new layout: the constraint would refuse
// those rows, so the migration back fails instead of rewriting them.
export const down = (pgm) => {
  pgm.sql(`
    ALTER TABLE yaparena.debate_media
      DROP CONSTRAINT debate_media_composite_layout,
      ADD CONSTRAINT debate_media_composite_layout
        CHECK (composite_layout IN ('livekit-grid', 'sides-v1'));
  `);
};
