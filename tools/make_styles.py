"""Build the four Slop Sans styles: Inter's shapes for that style + Slop Sans's phrase rules.

Slop Sans ships only a Regular, and Chrome can't fake bold or italic on a colour font.
Usage: make_styles.py SlopSans.ttf Inter-Bold.ttf SlopSans-Bold.woff2
Regular uses source/inter-regular.ttf from the Slop Sans repo; the rest use Inter 4.1.
"""
import sys

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

slop_path, inter_path, out_path = sys.argv[1:]
font, inter = TTFont(slop_path), TTFont(inter_path)
glyf, hmtx = font["glyf"], font["hmtx"]
regular_width = {g: hmtx[g][0] for g in font.getGlyphOrder()}

inter_shapes = inter.getGlyphSet()
for g in font.getGlyphOrder():
    if g in inter["glyf"].glyphs:
        # Flatten accented letters: some are built from parts Slop Sans doesn't carry.
        flat, pen = DecomposingRecordingPen(inter_shapes), TTGlyphPen(None)
        inter_shapes[g].draw(flat)
        flat.replay(pen)
        glyf[g] = pen.glyph()
        hmtx[g] = inter["hmtx"][g]

# Stretch each letter's piece of squiggle to the new letter width so the wave stays joined.
for g in font.getGlyphOrder():
    base, _, kind = g.rpartition(".")
    if kind == "line":
        width = hmtx[base][0]
        pen = TTGlyphPen(glyf)
        glyf[g].draw(TransformPen(pen, (width / regular_width[base], 0, 0, 1, 0, 0)), glyf)
        glyf[g] = pen.glyph()
        hmtx[g] = (width, 0)
for g in font.getGlyphOrder():
    base, _, kind = g.rpartition(".")
    if kind == "flag":
        glyf[g].recalcBounds(glyf)
        hmtx[g] = (hmtx[base][0], glyf[g].xMin)

# Rich text editors insert non-breaking spaces while you type; let phrases match across them.
for table in font["cmap"].tables:
    if 0xA0 in table.cmap:
        table.cmap[0xA0] = table.cmap[0x20]

# Drop hinting made for Regular, and the passage-scoring tables the extension doesn't use.
options = subset.Options(layout_features=["calt", "kern", "mark", "mkmk"], hinting=False,
                         glyph_names=False, notdef_outline=True, name_IDs=["*"])
options.flavor = "woff2"
s = subset.Subsetter(options)
s.populate(glyphs=font.getGlyphOrder())
s.subset(font)
for table, field in (("OS/2", "usWeightClass"), ("OS/2", "fsSelection"), ("head", "macStyle")):
    setattr(font[table], field, getattr(inter[table], field))
font.flavor = "woff2"
font.save(out_path)
