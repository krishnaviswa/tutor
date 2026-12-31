import base64

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.v1.deps import ports_dep, require_roles
from app.db import get_db
from app.models.tables import ContentItem, Topic
from app.ports.mocks import MockPorts
from app.services.auth import Principal
from app.services.internal_v2 import meta_of, put_meta
from app.services import library as library_svc
from app.services.progress import content_out
from app.services.slides import slides_from_pptx

router = APIRouter()


class ContentIn(BaseModel):
    title: str
    body: str = ""
    topic_id: str | None = None
    storage_path: str = ""
    kind: str | None = None
    playlist_ids: list[str] | None = None
    drip_at: str | None = None
    file_kind: str | None = None
    board: str | None = None
    subject: str | None = None
    unit: str | None = None
    board_topic_id: str | None = None
    subject_topic_id: str | None = None
    unit_topic_id: str | None = None
    session_id: str | None = None
    filename: str | None = None
    mime: str | None = None
    data_base64: str | None = None


def _out(row: ContentItem, db: Session | None = None, *, lesson: bool = False) -> dict:
    return content_out(row, db, lesson=lesson)


@router.get("/content")
def list_content(
    db: Session = Depends(get_db, scope="function"),
    principal: Principal = Depends(require_roles("owner", "teacher", "assistant", "student")),
):
    rows = db.query(ContentItem).filter(ContentItem.workspace_id == principal.workspace_id).all()
    return [_out(r, db) for r in rows]


@router.post("/content")
def create_content(
    body: ContentIn,
    db: Session = Depends(get_db, scope="function"),
    ports: MockPorts = Depends(ports_dep),
    principal: Principal = Depends(require_roles("owner", "teacher")),
):
    if body.file_kind or body.data_base64 or body.filename:
        row = library_svc.file_material(
            db,
            ports,
            principal,
            title=body.title,
            body=body.body,
            file_kind=body.file_kind or "",
            storage_name=body.storage_path,
            board=body.board,
            subject=body.subject,
            unit=body.unit,
            board_topic_id=body.board_topic_id,
            subject_topic_id=body.subject_topic_id,
            unit_topic_id=body.unit_topic_id,
            session_id=body.session_id,
            filename=body.filename,
            mime=body.mime,
            data_base64=body.data_base64,
        )
        return _out(row, db)
    if body.topic_id:
        topic = (
            db.query(Topic)
            .filter(Topic.id == body.topic_id, Topic.workspace_id == principal.workspace_id)
            .first()
        )
        if not topic:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "topic")
    path = body.storage_path or f"local/{principal.workspace_id}/{body.title}"
    stored = ports.local_put(path)
    row = ContentItem(
        workspace_id=principal.workspace_id,
        topic_id=body.topic_id,
        title=body.title,
        body=body.body,
        storage_path=stored,
        created_by=principal.user_id,
    )
    db.add(row)
    db.flush()
    put_meta(row, kind=body.kind, playlist_ids=body.playlist_ids, drip_at=body.drip_at, views=0)
    return _out(row, db)


@router.get("/content/{content_id}")
def get_content(
    content_id: str,
    db: Session = Depends(get_db, scope="function"),
    principal: Principal = Depends(require_roles("owner", "teacher", "assistant", "student")),
):
    row = (
        db.query(ContentItem)
        .filter(ContentItem.id == content_id, ContentItem.workspace_id == principal.workspace_id)
        .first()
    )
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "content")
    return _out(row, db, lesson=True)


@router.get("/content/{content_id}/slides")
def content_slides(
    content_id: str,
    db: Session = Depends(get_db, scope="function"),
    principal: Principal = Depends(require_roles("owner", "teacher", "assistant", "student")),
):
    row = (
        db.query(ContentItem)
        .filter(ContentItem.id == content_id, ContentItem.workspace_id == principal.workspace_id)
        .first()
    )
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "content")
    raw = str(meta_of(row).get("data_base64") or "")
    if not raw:
        return {"slides": []}
    try:
        blob = base64.b64decode(raw)
    except Exception:
        return {"slides": []}
    return {"slides": slides_from_pptx(blob)}
