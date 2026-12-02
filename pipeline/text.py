"""Text normalization and an approximate fuzzy-collision check.

``normalize_title`` mirrors ``normalizeTitle`` in
supabase/functions/_shared/matcher.ts. Track B owns that
function; tests/test_text.py checks parity against it when node is available; the importer re-normalizes everything with the real
one, so a drift here only affects the pipeline's own warnings.

``find_fuzzy_collisions`` is a deliberately simple approximation of the
authoritative ``findFuzzyCollisions`` (TypeScript, track B): two spellings
collide when they differ by one edit (insert, delete, substitute, or swap of
two adjacent letters) inside a single word of at least 6 letters with no
digits and the same first letter. The importer re-checks every list with the
real TypeScript helper, so this list only has to be good enough for review.
"""
from __future__ import annotations

import re
import unicodedata
from itertools import combinations
from typing import Dict, Iterable, List, Sequence, Tuple

MIN_FUZZY_WORD = 6


# Letters that Unicode decomposition does not fold to plain Latin (same table as matcher.ts).
_LETTER_FOLDS = {
    "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "ł": "l",
    "đ": "d", "ð": "d", "þ": "th", "ı": "i", "ħ": "h",
}


def normalize_title(text: str) -> str:
    """Mirror of normalizeTitle in matcher.ts. Keep the two in step.

    Latin accents fold (é -> e) but marks other scripts need, such as Japanese
    dakuten, are kept; hyphens, dashes, slashes and underscores become spaces.
    """
    s = unicodedata.normalize("NFKD", text).lower()
    s = "".join(ch for ch in s if not ("\u0300" <= ch <= "\u036f"))
    s = "".join(_LETTER_FOLDS.get(ch, ch) for ch in s)
    s = unicodedata.normalize("NFC", s)
    s = s.replace("&", " and ")
    s = "".join(" " if (unicodedata.category(ch) == "Pd" or ch in "/_\\") else ch for ch in s)
    s = "".join(ch if (ch.isspace() or unicodedata.category(ch)[0] in "LMN") else "" for ch in s)
    s = re.sub(r"\s+", " ", s).strip()
    if s.startswith("the "):
        s = s[4:]
    return s


def spelling_key(text: str) -> str:
    """What the matcher compares: the normalized title with spaces removed
    (compactTitle in matcher.ts), so "Spider Man" and "Spiderman" are one spelling."""
    return normalize_title(text).replace(" ", "")


def within_one_edit(a: str, b: str) -> bool:
    """True when a and b differ by exactly one insert/delete/substitute/adjacent swap."""
    if a == b:
        return False
    la, lb = len(a), len(b)
    if abs(la - lb) > 1:
        return False
    if la == lb:
        diffs = [i for i in range(la) if a[i] != b[i]]
        if len(diffs) == 1:
            return True
        if len(diffs) == 2:
            i, j = diffs
            return j == i + 1 and a[i] == b[j] and a[j] == b[i]
        return False
    if la > lb:
        a, b = b, a
    # b is one longer: deleting one char of b must give a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i:] == b[i + 1 :]


def _fuzzy_pair(a: str, b: str) -> bool:
    wa, wb = a.split(" "), b.split(" ")
    if len(wa) != len(wb):
        return False
    differing = [(x, y) for x, y in zip(wa, wb) if x != y]
    if len(differing) != 1:
        return False
    x, y = differing[0]
    if max(len(x), len(y)) < MIN_FUZZY_WORD:
        return False
    if any(ch.isdigit() for ch in x + y):
        return False
    if x[0] != y[0]:
        return False
    return within_one_edit(x, y)


def find_fuzzy_collisions(entries: Sequence[Tuple[str, Iterable[str]]]) -> List[List[str]]:
    """Pairs of entry titles where some spelling of one is one typo from the other's.

    ``entries`` is ``[(title, aliases), ...]``. Returns ``[[title_a, title_b], ...]``
    in list order, each pair once.
    """
    spellings: List[Tuple[str, List[str]]] = []
    for title, aliases in entries:
        forms = {normalize_title(title)}
        forms.update(normalize_title(a) for a in aliases)
        forms.discard("")
        spellings.append((title, sorted(forms)))

    found: Dict[Tuple[int, int], None] = {}
    for (i, (_, fa)), (j, (_, fb)) in combinations(enumerate(spellings), 2):
        if any(_fuzzy_pair(x, y) for x in fa for y in fb):
            found[(i, j)] = None
    return [[spellings[i][0], spellings[j][0]] for i, j in found]
