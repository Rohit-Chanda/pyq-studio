import argparse
import json
from pathlib import Path

from app.generators.pdf_generator import (
    generate_answer_key_pdf,
    generate_question_paper_pdf,
)


def main():
    parser = argparse.ArgumentParser(description="PYQ Studio PDF Generator CLI")
    parser.add_argument("--type", required=True, choices=["paper", "key"])
    parser.add_argument("--input", required=True, help="Path to JSON payload")
    parser.add_argument("--output", required=True, help="Output PDF file path")
    args = parser.parse_args()

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    bank_meta = payload.get("bank", {})
    questions = payload.get("questions", [])
    include_unverified = bool(payload.get("include_unverified", True))

    out_path = Path(args.output)
    if args.type == "paper":
        generate_question_paper_pdf(out_path, bank_meta, questions)
    else:
        generate_answer_key_pdf(
            out_path, bank_meta, questions, include_unverified=include_unverified
        )
    print(json.dumps({"ok": True, "output": str(out_path)}))


if __name__ == "__main__":
    main()
