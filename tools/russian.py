"""Add Russian to a Slop Sans style: underlined Cyrillic letters and the phrases in phrases-ru.txt.

The Latin glyphs and the English rules stay as they are; everything here is appended after them.
"""
import re
from bisect import insort
from copy import deepcopy
from itertools import groupby, product
from pathlib import Path

from fontTools.otlLib.builder import buildCoverage, buildLookup
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables import otTables as ot

LETTERS = "абвгдежзийклмнопрстуфхцчшщъыьэюя"
MARKS = " ,.-?!"
MAX_GAP = 32
MAX_RULE = 64  # HarfBuzz ignores longer contexts
RULES_PER_TABLE = 90  # keeps every offset inside 16 bits

# "Это не просто X, а Y": opening, ways to carry on, and what must follow.
CONTRASTS = [
    ("это не просто ", [", а", " — а", " — это", ", это", ". это"]),
    ("не просто ", [" — это", ". это"]),
    ("это не про ", [", а про", ", это про", " — это про", ". это про"]),
    ("дело не в ", [". дело в", " — дело в"]),
]


def phrases():
    for line in (Path(__file__).parent / "phrases-ru.txt").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            for choice in product(*(part.split("|") for part in re.split(r"[{}]", line))):
                yield "".join(choice).strip()


def add_russian(font):
    """Return the new glyphs that phrases can contain, and those that can carry on a new sentence."""
    cmap = font.getBestCmap()
    groups = {c: [cmap[ord(c)], cmap[ord(c.upper())]] for c in LETTERS}
    groups["е"] += [cmap[ord("ё")], cmap[ord("Ё")]]
    groups |= {c: [cmap[ord(c)]] for c in MARKS}
    groups["—"] = [cmap[ord("—")], cmap[ord("–")]]
    letters = {g for c in LETTERS for g in groups[c]}
    added = sorted(letters | {cmap[ord("–")]}, key=font.getGlyphID)

    add_underlines(font, added)
    match_kerning(font, added)
    lookups = font["GSUB"].table.LookupList.Lookup
    lookups[0].SubTable[0].mapping.update({g: g + ".flag" for g in added})
    letters |= {g + ".flag" for g in letters}
    calt = next(r.Feature for r in font["GSUB"].table.FeatureList.FeatureRecord if r.FeatureTag == "calt")
    for lookup in (contrast_lookup(font, groups, letters), phrase_lookup(font, groups, letters)):
        calt.LookupListIndex.insert(-1, len(lookups))  # the last one must stay last, see make_styles.py
        lookups.append(lookup)
    font["GSUB"].table.LookupList.LookupCount = len(lookups)
    calt.LookupCount = len(calt.LookupListIndex)

    carry_on = {tail[2] for _, tails in CONTRASTS for tail in tails if tail[0] == "."}
    return set(added), {g for c in carry_on for g in groups[c]}


def add_underlines(font, names):
    """Give each glyph the ".line" and ".flag" partners that the Latin letters already have."""
    glyf, hmtx, colors = font["glyf"], font["hmtx"], font["COLR"].ColorLayers
    lines = [g for g in font.getGlyphOrder() if g.endswith(".line")]
    for name in names:
        width, bearing = hmtx[name]
        # Stretch the squiggle whose width is closest. All of them join up at the edges.
        source = min(lines, key=lambda g: abs(hmtx[g][0] - width))
        line, flag = name + ".line", name + ".flag"
        pen = TTGlyphPen(None)
        glyf[source].draw(TransformPen(pen, (width / hmtx[source][0], 0, 0, 1, 0, 0)), glyf)
        glyf[line] = pen.glyph()
        hmtx[line] = (width, 0)
        pen = TTGlyphPen(glyf)
        pen.addComponent(name, (1, 0, 0, 1, 0, 0))
        pen.addComponent(line, (1, 0, 0, 1, 0, 0))
        glyf[flag] = pen.glyph()
        glyf[flag].recalcBounds(glyf)
        hmtx[flag] = (width, glyf[flag].xMin)
        colors[flag] = deepcopy(colors["a.flag"])
        colors[flag][0].name, colors[flag][1].name = name, line
        classes = font["GDEF"].table.GlyphClassDef.classDefs
        if name in classes:
            classes[flag] = classes[name]
    font.getReverseGlyphMap(rebuild=True)


def match_kerning(font, names):
    """Space underlined letters like plain ones, so nothing moves when a squiggle appears."""
    gpos, gid = font["GPOS"].table, font.getGlyphID
    used = {i for r in gpos.FeatureList.FeatureRecord if r.FeatureTag in ("kern", "mark") for i in r.Feature.LookupListIndex}

    def extend(coverage, rows=None):
        rank = {g: i for i, g in enumerate(coverage.glyphs)}
        for name in names:  # new glyphs come last and in this order, so coverage stays sorted
            if name in rank:
                coverage.glyphs.append(name + ".flag")
                if rows is not None:
                    rows.append(rows[rank[name]])

    for i in used:
        for table in gpos.LookupList.Lookup[i].SubTable:
            table = getattr(table, "ExtSubTable", table)
            if isinstance(table, ot.MarkBasePos):
                extend(table.BaseCoverage, table.BaseArray.BaseRecord)
            elif isinstance(table, ot.PairPos) and table.Format == 1:
                for pairs in table.PairSet:
                    records = pairs.PairValueRecord
                    for record in [r for r in records if r.SecondGlyph in names]:
                        twin = deepcopy(record)
                        twin.SecondGlyph += ".flag"
                        insort(records, twin, key=lambda r: gid(r.SecondGlyph))
                extend(table.Coverage, table.PairSet)
            elif isinstance(table, ot.PairPos):
                for classes in (table.ClassDef1.classDefs, table.ClassDef2.classDefs):
                    classes.update({n + ".flag": classes[n] for n in names if n in classes})
                extend(table.Coverage)


def paint(count):
    records = []
    for i in range(count):
        record = ot.SubstLookupRecord()
        record.SequenceIndex, record.LookupListIndex = i, 0
        records.append(record)
    return records


def contrast_lookup(font, groups, letters):
    order = font.getReverseGlyphMap()
    gap = sorted(letters | {g for c in " -" for g in groups[c]})

    def table(before, run, after, records):
        t = ot.ChainContextSubst()
        t.Format = 3
        for kind, glyphs in (("Backtrack", before), ("Input", run), ("LookAhead", after)):
            setattr(t, kind + "Coverage", [buildCoverage(g, order) for g in glyphs])
            setattr(t, kind + "GlyphCount", len(glyphs))
        t.SubstLookupRecord, t.SubstCount = records, len(records)
        return t

    tables = [table([letters], [letters], [], [])]  # never start inside a word
    for head, tails in CONTRASTS:
        for tail in tails:
            for length in range(2, MAX_GAP + 1):
                run = [groups[c] for c in head] + [gap] * length + [groups[c] for c in tail]
                assert len(run) < MAX_RULE, (head, tail)
                tables.append(table([], run, [groups[" "]], paint(len(run))))
    return buildLookup(tables, table="GSUB", extension=True)


def phrase_lookup(font, groups, letters):
    # Classes let one rule cover both cases of a letter.
    codes = {c: i for i, c in enumerate(groups, 1)}
    order = font.getReverseGlyphMap()

    def classes(mapping):
        definition = ot.ClassDef()
        definition.classDefs = mapping
        return definition

    def rule(phrase, before=False, after=False):
        r = ot.ChainSubClassRule()
        r.Backtrack, r.LookAhead = [1] * before, [1] * after
        r.Input = [codes[c] for c in phrase[1:]]
        r.SubstLookupRecord = [] if before or after else paint(len(phrase))
        r.populateDefaults()  # fills in the counts, which the subsetter reads
        return r

    tables = []
    # The first rule that fits wins, so longer phrases go first.
    words = sorted(set(phrases()), key=lambda p: (p[0], -len(p), p))
    for first, same_start in groupby(words, key=lambda p: p[0]):
        same_start = list(same_start)
        for i in range(0, len(same_start), RULES_PER_TABLE):
            t = ot.ChainContextSubst()
            t.Format = 2
            t.Coverage = buildCoverage(groups[first], order)
            t.InputClassDef = classes({g: codes[c] for c, glyphs in groups.items() for g in glyphs})
            t.BacktrackClassDef = classes({g: 1 for g in letters})
            t.LookAheadClassDef = classes({g: 1 for g in letters})
            rules = ot.ChainSubClassSet()
            # A letter on either side means this is only part of a word: match, but paint nothing.
            rules.ChainSubClassRule = [rule(first, before=True)]
            for phrase in same_start[i : i + RULES_PER_TABLE]:
                assert len(phrase) < MAX_RULE, phrase
                rules.ChainSubClassRule += [rule(phrase, after=True), rule(phrase)]
            rules.populateDefaults()
            t.ChainSubClassSet = [rules if code == codes[first] else None for code in range(len(groups) + 1)]
            t.populateDefaults()
            tables.append(t)
    print(len(words), "Russian phrases")
    return buildLookup(tables, table="GSUB", extension=True)
