"""The clock of a throwaway board started with `start_board.py start --clock`: a file holding the seconds the board adds
to the real time (debug builds of the server only)."""
import datetime, os
from pathlib import Path

def forward(clock_file, hours: float) -> datetime.datetime:
    """Moves the board's time `hours` on and returns the time it now says it is."""
    f = Path(clock_file)
    seconds = int(f.read_text().strip() or 0) + round(hours * 3600)
    # written beside the file and moved over it, so the server never reads half a number
    nxt = f.with_name(f.name + ".next")
    nxt.write_text(str(seconds)); os.replace(nxt, f)
    return datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=seconds)
