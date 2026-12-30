"""Reading and writing the pipeline's files (the site reads several of them at build time)."""
import json
import math
import os
from contextlib import contextmanager


def read_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def jsonable(v):
    """pandas marks missing values as NaN, which is not valid JSON and breaks the site build."""
    if isinstance(v, float) and math.isnan(v):
        return None
    if isinstance(v, dict):
        return {k: jsonable(x) for k, x in v.items()}
    if isinstance(v, list | tuple):
        return [jsonable(x) for x in v]
    return v


@contextmanager
def whole(path):
    """A temporary name to write to. It takes the place of `path` only once complete, so a run that is stopped halfway
    leaves the old file, never half of a new one."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    try:
        yield tmp
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def write_bytes(path, data: bytes):
    with whole(path) as tmp, open(tmp, "wb") as f:
        f.write(data)


def write_json(path, obj):
    with whole(path) as tmp, open(tmp, "w", encoding="utf-8") as f:
        json.dump(jsonable(obj), f, ensure_ascii=False, indent=1, default=str, allow_nan=False)
