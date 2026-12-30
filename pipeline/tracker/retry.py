"""Asking again after a wait: the free services we read refuse bursts, and a connection drops now and then."""
import time
from collections.abc import Callable, Iterable

from pystac_client.exceptions import APIError

LOST = (OSError, APIError)  # a dropped connection, or Earth Search refusing (rasterio's and requests' errors are OSErrors)


def patient(fn: Callable, waits: Iterable[float], errors: tuple = LOST, tell: Callable[[Exception], None] | None = None):
    """fn(), tried again after each of `waits` (seconds). The last failure is raised. `tell` hears of each one before it."""
    for wait in (*waits, None):
        try:
            return fn()
        except errors as e:
            if wait is None:
                raise
            if tell:
                tell(e)
            time.sleep(wait)
