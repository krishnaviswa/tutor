"""A write must be committed before the client is told it worked.

Since FastAPI 0.118 the code after `yield` in a dependency runs once the response has gone
out, unless the dependency is declared with scope="function". get_db commits there, so a
bare Depends(get_db) replies 200 first and loses the write if the commit then fails, and a
client that reads straight back can miss the row.
"""

import ast
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.helpers import auth, login

APP_DIR = Path(__file__).resolve().parents[1] / "app"
WS = "aaaaaaaa-0001-4000-8000-000000000001"
STUDENT_PHONE = "+9101s"


def test_write_route_returns_500_when_commit_fails(client, monkeypatch):
    token = login(client, STUDENT_PHONE, WS, "student")

    def failing_commit(self):
        raise RuntimeError("commit failed")

    monkeypatch.setattr(Session, "commit", failing_commit)
    # This route leaves the commit to get_db.
    caller = TestClient(client.app, raise_server_exceptions=False)
    r = caller.post("/api/v1/doubts", json={"body": "will not be saved"}, headers=auth(token))

    assert r.status_code == 500


def _name(node: ast.expr) -> str:
    if isinstance(node, ast.Attribute):
        return node.attr
    return node.id if isinstance(node, ast.Name) else ""


def _get_db_dependencies():
    """Yield (location, has function scope) for every Depends(get_db ...) under app/."""
    for path in sorted(APP_DIR.rglob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call) or _name(node.func) not in ("Depends", "Security"):
                continue
            targets = node.args[:1] + [k.value for k in node.keywords if k.arg == "dependency"]
            if not any(_name(t) == "get_db" for t in targets):
                continue
            scoped = any(
                k.arg == "scope" and isinstance(k.value, ast.Constant) and k.value.value == "function"
                for k in node.keywords
            )
            yield f"{path.relative_to(APP_DIR.parent).as_posix()}:{node.lineno}", scoped


def test_every_get_db_dependency_has_function_scope():
    found = list(_get_db_dependencies())
    assert found, "guard found no get_db dependency: has it been renamed?"
    bare = [where for where, scoped in found if not scoped]
    assert not bare, 'use Depends(get_db, scope="function") at: ' + ", ".join(bare)
