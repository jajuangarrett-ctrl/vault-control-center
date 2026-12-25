"""Run against the installed fixture build only. Requires python-docx and reportlab."""
import base64
import io
import json
from pathlib import Path
import subprocess

from docx import Document
from reportlab.pdfgen import canvas

pdf = io.BytesIO()
sheet = canvas.Canvas(pdf)
sheet.drawString(48, 700, "Synthetic form")
sheet.save()
word = io.BytesIO()
letter = Document()
letter.add_paragraph("Synthetic letter")
letter.save(word)
samples = {
    "Form.pdf": base64.b64encode(pdf.getvalue()).decode(),
    "Letter.docx": base64.b64encode(word.getvalue()).decode(),
}
script = Path(__file__).with_suffix(".js").read_text()
assert "/* fixture-binaries */{}" in script
script = script.replace("/* fixture-binaries */{}", json.dumps(samples))
result = subprocess.run(
    ["obsidian", "vault=obsidian-books-test", "eval", "code=" + script],
    capture_output=True, text=True, timeout=120, check=True,
)
print(result.stdout)
if '"pass":true' not in result.stdout:
    raise SystemExit("Homepage fixture failed")
