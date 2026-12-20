from io import BytesIO

from reportlab.pdfgen.canvas import Canvas

from ..schemas.booking import Reservation


def render_ticket(r: Reservation) -> bytes:
    pdf = BytesIO()
    page = Canvas(pdf)
    page.setFont("Helvetica-Bold", 18)
    page.drawString(50, 780, "BookMyBus | Demo ticket")
    page.setFont("Helvetica", 12)
    t = r.trip
    for i, line in enumerate(
        [
            f"PNR {r.pnr}",
            f"{t.origin} to {t.destination}",
            f"{t.date} at {t.departure} IST",
            t.operator,
            "Boarding: " + (r.boarding_point or t.origin),
            "Drop: " + (r.dropping_point or t.destination),
            r.passenger,
            "Seats: " + ", ".join(map(str, r.seats)),
            f"INR {r.total_paise / 100:.2f}",
        ]
    ):
        page.drawString(50, 735 - i * 24, line)
    page.save()
    return pdf.getvalue()
