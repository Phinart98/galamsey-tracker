import pytest
from pystac_client.exceptions import APIError

from tracker import retry


def failing(times: int, error: Exception):
    calls = []

    def fn():
        calls.append(1)
        if len(calls) <= times:
            raise error
        return "got it"
    return fn, calls


def test_it_waits_and_asks_again_until_the_answer_comes(monkeypatch):
    slept, told = [], []
    monkeypatch.setattr(retry.time, "sleep", slept.append)
    fn, calls = failing(2, APIError("429"))
    assert retry.patient(fn, (3, 10, 25), tell=told.append) == "got it"
    assert (len(calls), slept, len(told)) == (3, [3, 10], 2)


def test_the_last_failure_is_raised_and_other_errors_at_once(monkeypatch):
    monkeypatch.setattr(retry.time, "sleep", lambda s: None)
    fn, calls = failing(9, ConnectionError("dropped"))
    with pytest.raises(ConnectionError):
        retry.patient(fn, (1, 1))
    assert len(calls) == 3
    fn, calls = failing(9, ValueError("a mistake of ours"))
    with pytest.raises(ValueError):
        retry.patient(fn, (1, 1))
    assert len(calls) == 1
