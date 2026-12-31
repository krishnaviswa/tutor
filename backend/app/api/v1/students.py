from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.v1.deps import require_roles
from app.db import get_db
from app.models.tables import Identity, Student, User
from app.services.auth import Principal

router = APIRouter()


class StudentIn(BaseModel):
    display_name: str
    phone: str | None = None
    email: str | None = None


class ImportIn(BaseModel):
    rows: list[StudentIn]


def _joined_at(when: datetime | None) -> str | None:
    return when.isoformat() if when else None


def _out(s: Student, joined_at: datetime | None = None) -> dict:
    return {
        "id": s.id,
        "workspace_id": s.workspace_id,
        "user_id": s.user_id,
        "display_name": s.display_name,
        "joined_at": _joined_at(joined_at),
    }


def _joined_by_user(db: Session, rows: list[Student]) -> dict[str, datetime | None]:
    ids = [s.user_id for s in rows if s.user_id]
    if not ids:
        return {}
    people = db.query(User).filter(User.id.in_(ids)).all()
    return {person.id: person.created_at for person in people}


def _add_student(db: Session, workspace_id: str, body: StudentIn) -> tuple[Student, datetime | None]:
    user = User(display_name=body.display_name)
    db.add(user)
    db.flush()
    st = Student(workspace_id=workspace_id, user_id=user.id, display_name=body.display_name)
    db.add(st)
    db.flush()
    if body.phone:
        db.add(Identity(workspace_id=workspace_id, user_id=user.id, kind="phone", value=body.phone))
    if body.email:
        db.add(Identity(workspace_id=workspace_id, user_id=user.id, kind="email", value=body.email))
    return st, user.created_at


@router.get("/students")
def list_students(
    db: Session = Depends(get_db, scope="function"),
    principal: Principal = Depends(require_roles("owner", "teacher", "assistant")),
):
    rows = db.query(Student).filter(Student.workspace_id == principal.workspace_id).all()
    joined = _joined_by_user(db, rows)
    return [_out(s, joined.get(s.user_id)) for s in rows]


@router.post("/students")
def create_student(
    body: StudentIn,
    db: Session = Depends(get_db, scope="function"),
    principal: Principal = Depends(require_roles("owner", "teacher", "assistant")),
):
    created, joined_at = _add_student(db, principal.workspace_id, body)
    return _out(created, joined_at)


@router.post("/students/import")
def import_students(
    body: ImportIn,
    db: Session = Depends(get_db, scope="function"),
    principal: Principal = Depends(require_roles("owner", "teacher", "assistant")),
):
    created = []
    for row in body.rows:
        student, joined_at = _add_student(db, principal.workspace_id, row)
        created.append(_out(student, joined_at))
    return {"created": created}


@router.get("/students/{student_id}/timeline")
def student_timeline(
    student_id: str,
    event_type: str | None = Query(default=None),
    export: int = Query(default=0),
    db: Session = Depends(get_db, scope="function"),
    principal: Principal = Depends(require_roles("owner", "teacher", "assistant", "student", "parent")),
):
    from app.models.tables import ParentLink, TimelineEvent

    st = (
        db.query(Student)
        .filter(Student.id == student_id, Student.workspace_id == principal.workspace_id)
        .first()
    )
    if not st:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "student")
    if principal.role == "student" and st.user_id != principal.user_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "not your timeline")
    if principal.role == "parent":
        link = (
            db.query(ParentLink)
            .filter(
                ParentLink.workspace_id == principal.workspace_id,
                ParentLink.parent_user_id == principal.user_id,
                ParentLink.student_id == student_id,
                ParentLink.accepted_at.isnot(None),
            )
            .first()
        )
        if not link:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "not linked")
    events = (
        db.query(TimelineEvent)
        .filter(
            TimelineEvent.workspace_id == principal.workspace_id,
            TimelineEvent.student_id == student_id,
        )
        .order_by(TimelineEvent.created_at.desc())
        .all()
    )
    if event_type:
        events = [e for e in events if e.event_type == event_type]
    rows = [
        {
            "id": e.id,
            "event_type": e.event_type,
            "body": e.body,
            "created_at": e.created_at.isoformat() if e.created_at else None,
            "dispute": None,
        }
        for e in events
    ]
    if export:
        return {"export": True, "student_id": student_id, "events": rows}
    return rows
