"""A new student doubt reaches the bell of teachers and the owner. Mock ports only."""

from app.services.seed import WS_EXAM, WS_LANG
from tests.helpers import auth, login


def _bell(client, who: dict) -> list[dict]:
    r = client.get("/api/v1/notifications/inbox", headers=who)
    assert r.status_code == 200, r.text
    return r.json()


def test_new_doubt_notifies_teachers_and_owner_only(client):
    student = auth(login(client, "+9101s", WS_EXAM, "student"))
    teacher = auth(login(client, "+9101t", WS_EXAM, "teacher"))
    owner = auth(login(client, "+9101o", WS_EXAM, "owner"))
    assistant = auth(login(client, "+9101a", WS_EXAM, "assistant"))
    classmate = auth(login(client, "+9101s3", WS_EXAM, "student"))
    parent = auth(login(client, "+9101p", WS_EXAM, "parent"))
    other_workspace = auth(login(client, "+9102t", WS_LANG, "teacher"))

    opened = client.post("/api/v1/doubts", headers=student, json={"body": "Why does the normal force change?"})
    assert opened.status_code == 200, opened.text
    note = "Doubt opened: Why does the normal force change?"

    for who in (teacher, owner):
        assert [n["body"] for n in _bell(client, who)].count(note) == 1
    for who in (student, assistant, classmate, parent, other_workspace):
        assert note not in [n["body"] for n in _bell(client, who)]


def test_each_doubt_gets_its_own_notice(client):
    student = auth(login(client, "+9101s", WS_EXAM, "student"))
    teacher = auth(login(client, "+9101t", WS_EXAM, "teacher"))

    for _ in range(2):
        assert client.post("/api/v1/doubts", headers=student, json={"body": "Same question"}).status_code == 200

    assert [n["body"] for n in _bell(client, teacher)].count("Doubt opened: Same question") == 2
