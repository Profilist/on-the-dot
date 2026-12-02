from pipeline.adapters.steam import clean_name
from pipeline.text import find_fuzzy_collisions, normalize_title, within_one_edit


def test_normalize_title_matches_step0_rules():
    assert normalize_title("Beyoncé") == "beyonce"
    assert normalize_title("Tom & Jerry") == "tom and jerry"
    assert normalize_title("The Witcher 3: Wild Hunt") == "witcher 3 wild hunt"
    assert normalize_title("  Spider-Man   Remastered ") == "spiderman remastered"
    assert normalize_title("R.E.P.O.") == "repo"
    # Same as the TS normalizeTitle: NFKD + dropping marks strips kana voicing
    # marks (ポ -> ホ). Harmless for matching (both sides fold), noted for track B.
    assert normalize_title("ポケモン") == "ホケモン"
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
