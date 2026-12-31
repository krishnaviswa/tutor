"""Students see, and get timeline rows for, only workspace-wide and own-class announcements."""

import pytest

from app.services.seed import WS_EXAM, cid
from tests.helpers import auth, login

EVENING = cid("0001", 21)  # holds the first two students
WEEKEND = cid("0001", 67)  # seeded empty; the third student joins it here
FIRST = cid("0001", 20)
SECOND = cid("0001", 40)
THIRD = cid("0001", 66)


@pytest.fixture
def people(client):
    who = {
        name: auth(login(client, phone, WS_EXAM, role))
        for name, phone, role in (
            ("teacher", "+9101t", "teacher"),
            ("owner", "+9101o", "owner"),
            ("first", "+9101s", "student"),
            ("third", "+9101s3", "student"),
        )
    }
    moved = client.patch(f"/api/v1/cohorts/{WEEKEND}", headers=who["teacher"], json={"student_ids": [THIRD]})
    assert moved.status_code == 200, moved.text
    return who


def _post(client, people, title: str, cohort_id: str | None = None) -> None:
    r = client.post(
        "/api/v1/announcements",
        headers=people["teacher"],
        json={"title": title, "cohort_id": cohort_id},
    )
    assert r.status_code == 200, r.text


def _listed(client, who: dict) -> set[str]:
    r = client.get("/api/v1/announcements", headers=who)
    assert r.status_code == 200, r.text
    return {a["title"] for a in r.json()}


def _ledger(client, people, student_id: str) -> set[str]:
    r = client.get(
        f"/api/v1/students/{student_id}/timeline",
        headers=people["teacher"],
        params={"event_type": "announcement"},
    )
    assert r.status_code == 200, r.text
    return {row["body"] for row in r.json()}


def _post_three(client, people) -> None:
    _post(client, people, "For everyone")
    _post(client, people, "For evening", EVENING)
    _post(client, people, "For weekend", WEEKEND)


def test_student_lists_only_workspace_wide_and_own_class(client, people):
    _post_three(client, people)
    ours = {"For everyone", "For evening", "For weekend"}

    assert _listed(client, people["first"]) & ours == {"For everyone", "For evening"}
    assert _listed(client, people["third"]) & ours == {"For everyone", "For weekend"}
    for staff in ("teacher", "owner"):
        assert ours <= _listed(client, people[staff])


def test_class_announcement_writes_the_timeline_of_that_class_only(client, people):
    _post_three(client, people)
    everyone, evening, weekend = (f"Announcement: For {who}" for who in ("everyone", "evening", "weekend"))
    ours = {everyone, evening, weekend}

    for student_id in (FIRST, SECOND):
        assert _ledger(client, people, student_id) & ours == {everyone, evening}
    assert _ledger(client, people, THIRD) & ours == {everyone, weekend}


def test_canceled_enrollment_no_longer_reaches_the_student(client, people):
    canceled = client.post(f"/api/v1/cohorts/{EVENING}/enrollments/{FIRST}/cancel", headers=people["owner"])
    assert canceled.status_code == 200, canceled.text

    _post(client, people, "After leaving", EVENING)

    assert "After leaving" not in _listed(client, people["first"])
    assert "Announcement: After leaving" not in _ledger(client, people, FIRST)
    assert "Announcement: After leaving" in _ledger(client, people, SECOND)
