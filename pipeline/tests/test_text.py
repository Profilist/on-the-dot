from pipeline.adapters.steam import clean_name
from pipeline.text import find_fuzzy_collisions, normalize_title, within_one_edit


def test_normalize_title_rules():
    assert normalize_title("Beyoncé") == "beyonce"
    assert normalize_title("Tom & Jerry") == "tom and jerry"
    assert normalize_title("The Witcher 3: Wild Hunt") == "witcher 3 wild hunt"
    assert normalize_title("  Spider-Man   Remastered ") == "spider man remastered"
    assert normalize_title("R.E.P.O.") == "repo"
    # Kana voicing marks are kept (ポ stays ポ), like the TS normalizeTitle.
    assert normalize_title("ポケモン") == "ポケモン"
    assert normalize_title("Marvel’s Spider-Man") == normalize_title("Marvel's Spider-Man")


def test_clean_name_drops_trademark_signs():
    # NFKD would otherwise turn ™ into "TM" and make "pubgtm".
    assert clean_name("PUBG™: BATTLEGROUNDS") == "PUBG: BATTLEGROUNDS"
    assert normalize_title(clean_name("Rocket League®")) == "rocket league"


def test_within_one_edit():
    assert within_one_edit("valorant", "valorent")  # substitute
    assert within_one_edit("valorant", "valorantt")  # insert
    assert within_one_edit("valorant", "valoant")  # delete
    assert within_one_edit("valorant", "valroant")  # adjacent swap
    assert not within_one_edit("valorant", "valorant")
    assert not within_one_edit("valorant", "vlaorentt")


def test_fuzzy_collisions_long_words_only():
    entries = [
        ("Fortnite", []),
        ("Fortnight", []),  # two edits: no collision
        ("Valorant", []),
        ("Valorent", []),  # one substitution, 8 letters: collides
        ("Iran", []),
        ("Iraq", []),  # short word: ignored
        ("Toy Story 3", []),
        ("Toy Story 4", []),  # digits: ignored
        ("Mason", []),
        ("Jason", []),  # short and different first letter
    ]
    assert find_fuzzy_collisions(entries) == [["Valorant", "Valorent"]]


def test_fuzzy_collisions_use_aliases_and_first_letter():
    entries = [("Alpha One", ["Palworlds"]), ("Palworld", []), ("Balworld", [])]
    # Palworlds~Palworld via alias; Palworld/Balworld differ in the first letter.
    assert find_fuzzy_collisions(entries) == [["Alpha One", "Palworld"]]


# --- Parity with the real matcher (supabase/functions/_shared/matcher.ts) ---

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from pipeline.text import normalize_title

_REPO = Path(__file__).resolve().parents[2]
_PARITY_SAMPLES = [
    "Beyoncé", "The Weeknd", "Spider-Man: No Way Home", "AC/DC", "Guns N' Roses",
    "Simon & Garfunkel", "Pokémon", "ポケモン", "ガンダム", "Straße", "Ørsted", "Łódź",
    "Ｆｕｌｌｗｉｄｔｈ", "ﬁnal", "Counter-Strike 2", "Grand Theft Auto V",
    "NieR:Automata™", "Tom Clancy's Rainbow Six® Siege", "  the   Office ", "Theodore",
    "鬼滅の刃", "방탄소년단", "Москва", "हिन्दी", "snake_case", "back\\slash", "em—dash",
]


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_normalize_title_matches_typescript():
    script = (
        "const m = await import(process.argv[1]);"
        "const xs = JSON.parse(process.argv[2]);"
        "console.log(JSON.stringify(xs.map(m.normalizeTitle)));"
    )
    matcher = (_REPO / "supabase/functions/_shared/matcher.ts").as_uri()
    out = subprocess.run(
        ["node", "--input-type=module", "-e", script, matcher, json.dumps(_PARITY_SAMPLES)],
        capture_output=True, text=True, check=True,
    ).stdout
    expected = json.loads(out)
    assert [normalize_title(s) for s in _PARITY_SAMPLES] == expected
