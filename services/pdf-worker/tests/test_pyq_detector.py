from app.detectors.pyq_detector import PageTextInput, detect_pyq_sections


def test_biology_33_page_pyq_detection_without_hardcoding():
    """
    Simulate the 33-page Biology educational PDF test case described in Section 11:
    - Theory pages (e.g. Page 2 Menstrual cycle theory, Page 6 Contraception theory)
    - PYQ pages with heading variations on pages 3,4,5,8,10,11,12,14,15,17,18,22,23,25,30
    - Plus verify cross-page continuation detection when a question spans onto the next page.
    """
    expected_pyq_pages = {3, 4, 5, 8, 10, 11, 12, 14, 15, 17, 18, 22, 23, 25, 30}
    heading_variants = {
        3: "Previous Years Questions",
        4: "Previous Year Questions",
        5: "Previous Year Questions",
        8: "Previous Year Questions",
        10: "Previous Years Questions",
        11: "Previous Years Questions",
        12: "Previous Years Questions",
        14: "Previous Years Questions",
        15: "Previous Year Questions",
        17: "Previous Years Questions",
        18: "Previous Years Questions",
        22: "Previous Years Questions",
        23: "Previous Years Questions",
        25: "Previous Year Questions",
        30: "Previous Years Questions",
    }

    pages = []
    for p in range(1, 34):
        if p in expected_pyq_pages:
            heading = heading_variants[p]
            text = (
                f"{heading}\n"
                f"1. Which hormone triggers ovulation during the menstrual cycle? [NEET 2020]\n"
                f"(a) FSH\n(b) LH\n(c) Estrogen\n(d) Progesterone.\n"
            )
        elif p == 2:
            text = "Chapter 3: Human Reproduction\nMenstrual cycle theory.\nThe reproductive cycle in female primates is called menstrual cycle."
        elif p == 6:
            text = "Contraception theory\nBarrier methods, IUDs, oral pills, and surgical methods prevent conception."
        else:
            text = f"Topic Notes Page {p}\nDetailed biology explanation and diagrams for revision."

        pages.append(PageTextInput(page_number=p, text=text))

    segments = detect_pyq_sections(pages)
    detected_pages = {seg.page_number for seg in segments}

    assert detected_pages == expected_pyq_pages
    assert 2 not in detected_pages
    assert 6 not in detected_pages


def test_continuation_page_without_heading_is_captured():
    pages = [
        PageTextInput(
            page_number=1,
            text=(
                "Previous Year Questions\n"
                "1. Which of the following is a hormone-releasing IUD? [NEET 2021]\n"
                "(a) Lippes loop\n"
                "(b) Cu7"
            ),
        ),
        PageTextInput(
            page_number=2,
            text=(
                "(c) LNG-20\n"
                "(d) Multiload 375.\n"
                "2. In vitro fertilization involves transfer of which stage? [AIIMS 2018]\n"
                "(a) Zygote (b) Blastocyst (c) Both (a) and (b) (d) None."
            ),
        ),
        PageTextInput(
            page_number=3,
            text="Theory: Sexually Transmitted Infections\nSTIs are infections transmitted through sexual contact.",
        ),
    ]

    segments = detect_pyq_sections(pages)
    assert [s.page_number for s in segments] == [1, 2]
    assert segments[1].detection_reason == "continuation"
    assert segments[1].has_continuation_from_previous is True


def test_ocr_tolerant_heading_matching():
    pages = [
        PageTextInput(
            page_number=1,
            text="Previ0us Years Quest1ons\n1. Test question?\n(a) Yes (b) No.",
            used_ocr=True,
            ocr_confidence=0.88,
        )
    ]
    segments = detect_pyq_sections(pages)
    assert len(segments) == 1
    assert segments[0].page_number == 1


def test_all_mcqs_and_practice_classification():
    pages = [
        PageTextInput(
            page_number=1,
            text="Theory Notes\nMenstruation is part of the reproductive cycle in primates.",
        ),
        PageTextInput(
            page_number=2,
            text=(
                "Practice Questions\n"
                "A car slows down from 30 m/s to 10 m/s in 5 seconds. Find acceleration?\n"
                "A. -4 m/s2\nB. 4 m/s2\nC. -2 m/s2\nD. 2 m/s2"
            ),
        ),
        PageTextInput(
            page_number=3,
            text=(
                "Chemical Reaction\n"
                "The reactions in which exchange of ions take place are called?\n"
                "RRB Group-D - 05/09/2022 (Shift-I)\n"
                "A. Exchange Reactions\nB. Displacement\nC. Precipitation\nD. Double displacement"
            ),
        ),
        PageTextInput(
            page_number=4,
            text=(
                "Life Cycle of Frog\n"
                "1. Egg: Female frog lays eggs in water.\n"
                "2. Tadpole: Tadpoles hatch from eggs.\n"
                "3. Adult Frog: Tail disappears."
            ),
        ),
    ]

    # Strict PYQ-only skips Practice and chapter-named slides
    pyq_only = detect_pyq_sections(pages, extraction_mode="pyq_only")
    assert pyq_only == []

    # Smart All-MCQs detects Practice (p.2 -> PRACTICE) and Chemical Reaction (p.3 -> PYQ because of RRB tag)
    # while skipping theory (p.1) and numbered table (p.4)
    all_mcqs = detect_pyq_sections(pages, extraction_mode="all_mcqs")
    assert [(s.page_number, s.section_category, s.source_section) for s in all_mcqs] == [
        (2, "PRACTICE", "Practice Questions"),
        (3, "PYQ", "Chemical Reaction"),
    ]
